
import { NextResponse } from "next/server";
import { enforceDoctor } from "../../../lib/guard";
import { createServerSupabase } from "../../../lib/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdtemp,
  writeFile,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir, homedir } from "node:os";
import path from "node:path";
import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { acquireFileLock } from "../../../lib/lock";
import { isMissingBinary, resolveTool } from "../../../lib/tools";


const execute = promisify(execFile);

const MODEL_PATH = process.env.MEDINEX_WHISPER_MODEL_PATH || path.join(
  homedir(), "MedinexAI", "models", "ggml-base.bin"
);

const FFMPEG = resolveTool(process.env.MEDINEX_FFMPEG_PATH, "/opt/homebrew/bin/ffmpeg", "ffmpeg");
const FFPROBE = resolveTool(process.env.MEDINEX_FFPROBE_PATH, "/opt/homebrew/bin/ffprobe", "ffprobe");
const WHISPER = resolveTool(process.env.MEDINEX_WHISPER_PATH, "/opt/homebrew/bin/whisper-cli", "whisper-cli");

const headers = {
  "Cache-Control": "no-store",
};

let busy = false;

export async function POST(request: Request) {
  let folder = "";
  let acquired = false;
  let releaseLock: (() => Promise<void>) | null = null;

  try {
    const supabase = await createServerSupabase();

    const { data: { user }, error } =
      await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers }
      );
    }

    const denied = await enforceDoctor(supabase, user);
    if (denied) return denied;

    if (
      request.headers.get("origin") !==
      new URL(request.url).origin
    ) {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers }
      );
    }

    const length = Number(
      request.headers.get("content-length")
    );

    if (!length || length > 26 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Invalid or oversized request" },
        { status: 413, headers }
      );
    }

    const formData = await request.formData();

    const audio = formData.get("audio");
    const language = formData.get("language");

    if (
      !(audio instanceof File) ||
      audio.size === 0 ||
      audio.size > 25 * 1024 * 1024
    ) {
      return NextResponse.json(
        { error: "Invalid audio file" },
        { status: 400, headers }
      );
    }

    if (
      !["en", "hi", "auto"].includes(
        String(language)
      )
    ) {
      return NextResponse.json(
        { error: "Unsupported language" },
        { status: 400, headers }
      );
    }

    if (busy) {
      return NextResponse.json(
        { error: "Another transcription is running" },
        { status: 429, headers }
      );
    }

    busy = true;
    acquired = true;
    releaseLock = await acquireFileLock("transcribe", 8 * 60 * 1000);

    if (!releaseLock) {
      return NextResponse.json(
        { error: "Another transcription is running" },
        { status: 429, headers }
      );
    }

    try {
      await access(MODEL_PATH, constants.R_OK);
    } catch {
      return NextResponse.json(
        { error: "Local transcription is not available on this server." },
        { status: 503, headers }
      );
    }

    folder = await mkdtemp(
      path.join(tmpdir(), "medinex-")
    );

    const input = path.join(folder, "input");
    const wav = path.join(folder, "audio.wav");
    const output = path.join(folder, "transcript");

    await writeFile(
      input,
      Buffer.from(await audio.arrayBuffer()),
      { mode: 0o600 }
    );

    try {
      // Convert browser audio into Whisper format.
      await execute(
        FFMPEG,
        [
          "-nostdin",
          "-protocol_whitelist", "file,pipe",
          "-format_whitelist", "aac,aiff,caf,flac,matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,mp3,ogg,wav",
          "-y",
          "-i", input,
          "-t", "301",
          "-map", "0:a:0",
          "-vn",
          "-ar", "16000",
          "-ac", "1",
          "-c:a", "pcm_s16le",
          wav,
        ],
        {
          timeout: 60000,
          maxBuffer: 4 * 1024 * 1024,
        }
      );
    } catch (err) {
      if (isMissingBinary(err)) {
        return NextResponse.json(
          { error: "Local transcription is not available on this server." },
          { status: 503, headers }
        );
      }
      return NextResponse.json({ error: "Unable to read this audio. Try a WAV, MP3, M4A or WebM recording." }, { status: 422, headers });
    }

    let duration = "";
    try {
      const probed = await execute(FFPROBE, [
        "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", wav,
      ], { timeout: 10000 });
      duration = probed.stdout;
    } catch (err) {
      if (isMissingBinary(err)) {
        return NextResponse.json(
          { error: "Local transcription is not available on this server." },
          { status: 503, headers }
        );
      }
      throw err;
    }
    if (!Number.isFinite(Number(duration)) || Number(duration) <= 0 || Number(duration) > 300) {
      return NextResponse.json({ error: "Choose a recording of five minutes or less." }, { status: 422, headers });
    }

    try {
      await execute(
        WHISPER,
        [
          "-m", MODEL_PATH,
          "-f", wav,
          "-l", String(language),
          "-otxt",
          "-of", output,
        ],
        {
          timeout: 300000,
          maxBuffer: 8 * 1024 * 1024,
        }
      );
    } catch (err) {
      if (isMissingBinary(err)) {
        return NextResponse.json(
          { error: "Local transcription is not available on this server." },
          { status: 503, headers }
        );
      }
      throw err;
    }

    const transcript = (
      await readFile(output + ".txt", "utf8")
    ).trim();

    if (!transcript || /^(?:\s*\[(?:blank_audio|silence|music)\]\s*)+$/i.test(transcript)) {
      return NextResponse.json({ error: "No speech was detected. Try another recording." }, { status: 422, headers });
    }

    return NextResponse.json(
      {
        message: "Transcription completed",
        transcript,
        engine: "Whisper.cpp",
        model: "Base",
        processing: "Local",
      },
      { headers }
    );

  } catch {
    return NextResponse.json(
      { error: "Local transcription failed" },
      { status: 500, headers }
    );

  } finally {
    await releaseLock?.().catch(() => undefined);

    if (folder) {
      await rm(folder, {
        recursive: true,
        force: true,
      }).catch(() => undefined);
    }

    if (acquired) busy = false;
  }
}
