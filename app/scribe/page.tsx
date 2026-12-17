"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import ScribeDraft from "../../components/ScribeDraft";
import { listOf } from "../../lib/rows";
import { MAX_TRANSCRIPT_LENGTH, MIN_TRANSCRIPT_LENGTH, soapFields, type SoapNote } from "../../lib/soap";

type Patient = {
  id: string;
  full_name: string;
};
type RecordingState =
  | "idle"
  | "starting"
  | "recording"
  | "paused"
  | "stopping"
  | "completed";

export default function AIScribe() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientChoice, setPatientChoice] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);

  const [status, setStatus] =
    useState<RecordingState>("idle");

  const [seconds, setSeconds] = useState(0);
  const [audioUrl, setAudioUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [transcript, setTranscript] = useState("");
  const [transcribing, setTranscribing] = useState(false);
  const [language, setLanguage] = useState("en");
  const [transcribed, setTranscribed] = useState(false);
  const [soap, setSoap] = useState<SoapNote | null>(null);
  const [generatingSoap, setGeneratingSoap] = useState(false);
  const [soapError, setSoapError] = useState("");

  const [savingDraft, setSavingDraft] = useState(false);
  const [saved, setSaved] = useState(false);
  const [importedAudio, setImportedAudio] = useState(false);
  const [audioNote, setAudioNote] = useState("");
  const busy = transcribing || generatingSoap || savingDraft;
  const transcriptLength = transcript.trim().length;
  const validTranscript = transcriptLength >= MIN_TRANSCRIPT_LENGTH && transcriptLength <= MAX_TRANSCRIPT_LENGTH;
  const searchParams = useSearchParams();
  const requestedPatient = searchParams.get("patient") ?? "";
  const patientId = patientChoice ?? (
    patients.some((patient) => patient.id === requestedPatient) ? requestedPatient : ""
  );
  const selectedPatient = patients.find(patient => patient.id === patientId);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const urlRef = useRef("");
  const mountedRef = useRef(false);
  const failedRef = useRef(false);
  const statusRef = useRef(status);
  const transcriptRef = useRef(transcript);

  useEffect(() => {
    statusRef.current = status;
    transcriptRef.current = transcript;
  }, [status, transcript]);

  useEffect(() => {
    mountedRef.current = true;

    const phase = statusRef.current;
    if (phase === "starting" || phase === "recording" || phase === "paused" || phase === "stopping") {
      setStatus("idle");
      setSeconds(0);
      setError("Recording stopped because you left this page.");
    } else if (phase === "completed" && !urlRef.current) {
      setAudioUrl("");
      setImportedAudio(false);
      if (!transcriptRef.current.trim()) {
        setStatus("idle");
        setError("The consultation audio was cleared when you left this page.");
      } else {
        setAudioNote("Playback was cleared when you left this page. The transcript is still here.");
      }
    }

    let cancelled = false;

    async function loadPatients() {
      try {
        const response = await fetch("/api/patients", {
          cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error("Unable to load patients");
        }

        if (!cancelled && mountedRef.current) {
          setPatients(listOf<Patient>(data.patients));
        }
      } catch {
        if (!cancelled && mountedRef.current) {
          setError("Unable to load patient information.");
        }
      } finally {
        if (!cancelled && mountedRef.current) {
          setLoading(false);
        }
      }
    }

    loadPatients();

    return () => {
      cancelled = true;
      mountedRef.current = false;

      const recorder = recorderRef.current;

      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;

        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }

      recorderRef.current = null;

      streamRef.current?.getTracks().forEach(
        (track) => track.stop()
      );
      streamRef.current = null;

      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = "";
      }
    };
  }, []);

  useEffect(() => {
    if (status !== "recording") return;

    const timer = window.setInterval(() => {
      setSeconds((previous) => Math.min(previous + 1, 300));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [status]);

  useEffect(() => {
    const recorder = recorderRef.current;
    if (seconds >= 300 && status === "recording" && recorder?.state === "recording") {
      setStatus("stopping");
      recorder.stop();
    }
  }, [seconds, status]);

  function loadAudioFile(file: File | undefined) {
    if (!file || !patientId || !consent || status !== "idle") return;
    if (!file.size || file.size > 25 * 1024 * 1024) {
      setError("Choose a nonempty recording up to 25 MB.");
      return;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
    }
    const url = URL.createObjectURL(file);
    urlRef.current = url;
    setAudioUrl(url);
    setImportedAudio(true);
    setSeconds(0);
    setError("");
    setAudioNote("");
    setStatus("completed");

    const probe = document.createElement("audio");
    probe.preload = "metadata";
    probe.src = url;
    probe.onloadedmetadata = () => {
      if (!mountedRef.current || urlRef.current !== url) return;
      if (Number.isFinite(probe.duration) && probe.duration > 300) {
        URL.revokeObjectURL(url);
        urlRef.current = "";
        setAudioUrl("");
        setImportedAudio(false);
        setStatus("idle");
        setError("Choose a recording of five minutes or less.");
      }
    };
  }

  function releaseMicrophone() {
    streamRef.current?.getTracks().forEach(
      (track) => track.stop()
    );

    streamRef.current = null;
  }

  async function startRecording() {
    if (!patientId || !consent) {
      setError("Select a patient and confirm consent.");
      return;
    }

    if (status !== "idle") return;

    setError("");
    setStatus("starting");
    failedRef.current = false;

    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      ) {
        throw new Error(
          "Audio recording is unavailable in this browser."
        );
      }

      const stream =
        await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });

      if (!mountedRef.current) {
        stream.getTracks().forEach(
          (track) => track.stop()
        );
        return;
      }

      streamRef.current = stream;

      const formats = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/webm",
      ];

      const mimeType = formats.find((format) =>
        MediaRecorder.isTypeSupported(format)
      );

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        failedRef.current = true;
        releaseMicrophone();

        if (mountedRef.current) {
          setError("Recording failed. Please try again.");
          setStatus("idle");
        }
      };

      recorder.onstop = () => {
        releaseMicrophone();

        if (
          !mountedRef.current ||
          failedRef.current
        ) return;

        const audio = new Blob(chunksRef.current, {
          type:
            recorder.mimeType ||
            chunksRef.current[0]?.type ||
            "",
        });

        if (audio.size === 0) {
          setError("No audio was captured.");
          setStatus("idle");
          return;
        }

        if (urlRef.current) {
          URL.revokeObjectURL(urlRef.current);
        }

        const url = URL.createObjectURL(audio);

        urlRef.current = url;
        setAudioUrl(url);
        setStatus("completed");
        chunksRef.current = [];
      };

      setSeconds(0);
      recorder.start(1000);
      setStatus("recording");

    } catch (err) {
      releaseMicrophone();

      if (!mountedRef.current) return;

      setError(
        err instanceof Error
          ? err.message
          : "Unable to access microphone."
      );

      setStatus("idle");
    }
  }

  function pauseRecording() {
    const recorder = recorderRef.current;

    if (recorder?.state === "recording") {
      recorder.pause();
      setStatus("paused");
    }
  }

  function resumeRecording() {
    const recorder = recorderRef.current;

    if (recorder?.state === "paused") {
      recorder.resume();
      setStatus("recording");
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;

    if (recorder && recorder.state !== "inactive") {
      setStatus("stopping");
      recorder.stop();
    }
  }

  async function transcribeRecording() {
    if (!patientId || !consent || !audioUrl || busy || saved || status !== "completed") {
      return;
    }

    setTranscribing(true);
    setTranscribed(false);
    setError("");
    setTranscript("");
    setSoap(null);
    setSoapError("");

    try {
      const audioResponse = await fetch(audioUrl);
      const audioBlob = await audioResponse.blob();

      if (audioBlob.size > 25 * 1024 * 1024) {
        throw new Error("Recording exceeds the 25 MB limit.");
      }

      if (seconds > 300) {
        throw new Error("Please record for less than five minutes.");
      }

      const formData = new FormData();

      formData.append("audio", audioBlob, "consultation");
      formData.append("language", language);

      const response = await fetch("/api/transcribe", {
        method: "POST",
        body: formData,
      });
      
      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Transcription failed."
        );
      }

      if (
        typeof data.transcript !== "string" ||
        !data.transcript.trim()
      ) {
        throw new Error("No speech was detected.");
      }

      setTranscript(data.transcript);
      setTranscribed(true);

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to transcribe recording."
      );
    } finally {
      setTranscribing(false);
    }
  }

  async function generateSOAP() {
    if (
      !patientId ||
      !consent ||
      !transcribed ||
      status !== "completed" ||
      !validTranscript ||
      busy ||
      saved ||
      soap
    ) {
      return;
    }

    setGeneratingSoap(true);
    setSoapError("");
    setSoap(null);

    try {
      const response = await fetch("/api/generate-soap", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          transcript: transcript.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "AI generation failed."
        );
      }

      const note = data.soap;
      if (!note || soapFields.some(field => typeof note[field.key] !== "string" || !note[field.key].trim())) {
        throw new Error("The local model returned an incomplete draft. Try again.");
      }
      setSoap(note);

    } catch (err) {
      setSoapError(
        err instanceof Error
          ? err.message
          : "Unable to generate SOAP notes."
      );
    } finally {
      setGeneratingSoap(false);
    }
  }

  function discardRecording() {
    if (busy) return;

    setSaved(false);
    setImportedAudio(false);
    setAudioNote("");

    setSoap(null);
    setSoapError("");
    setTranscript("");
    setTranscribed(false);
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
    }

    urlRef.current = "";
    chunksRef.current = [];

    setAudioUrl("");
    setSeconds(0);
    setConsent(false);
    setPatientChoice("");
    setStatus("idle");
    setError("");
  }

  const minutes = Math.floor(seconds / 60);

  const duration =
    `${String(minutes).padStart(2, "0")}:` +
    `${String(seconds % 60).padStart(2, "0")}`;

  return (
    <section className="p-6">

      <h1 className="text-3xl font-bold">
        Medinex AI Scribe
      </h1>

      <p className="text-slate-500 mt-2">
        Record a fictional visit, check the transcript and prepare a SOAP draft.
      </p>

      <p className="mt-4 bg-amber-50 text-amber-800
        text-sm rounded-lg p-3">
        Development environment. Record fictional
        consultations only.
      </p>

      {/* Consultation setup */}

      <div className="bg-white rounded-xl p-6 mt-6 shadow-sm">

        <h2 className="text-xl font-semibold">
          Consultation Setup
        </h2>

        <label
          htmlFor="patient"
          className="block mt-6 mb-2"
        >
          Select Patient
        </label>

        <select
          id="patient"
          value={patientId}
          disabled={status !== "idle" || loading}
          onChange={(e) => {
            setPatientChoice(e.target.value);
            setConsent(false);
          }}
          className="w-full border border-slate-300
            rounded-lg p-3"
        >
          <option value="">
            Choose registered patient
          </option>

          {patients.map((patient) => (
            <option
              key={patient.id}
              value={patient.id}
            >
              {patient.full_name}
            </option>
          ))}
        </select>

        {!loading && !patients.length && !error && (
          <p className="mt-3 text-sm"><Link href="/patients" className="text-emerald-700 underline">Register a fictional patient</Link> to start a consultation.</p>
        )}
        {!loading && requestedPatient && patients.length > 0 && !patients.some((patient) => patient.id === requestedPatient) && (
          <p className="mt-3 text-sm text-slate-600">That patient is not in this workspace.</p>
        )}
        <label className="flex items-start gap-3 mt-6">

          <input
            type="checkbox"
            checked={consent}
            disabled={status !== "idle" || !patientId}
            onChange={(e) =>
              setConsent(e.target.checked)
            }
            className="mt-1"
          />

          <span className="text-sm text-slate-600">
            I confirm that all participants have
            consented to recording and processing this fictional consultation.
          </span>

        </label>

      </div>

      {/* Audio recording */}

      <div className="bg-slate-900 text-white
        rounded-xl p-8 mt-6 text-center">

        <p className="text-slate-300">
          Consultation Recorder
        </p>

        <div className={`mt-6 font-mono font-semibold tracking-tight ${
          importedAudio ? "text-4xl sm:text-5xl" : "text-5xl sm:text-6xl"
        }`}>
          {importedAudio ? "Audio ready" : duration}
        </div>

        <p
          role="status"
          className={`mt-5 capitalize ${
            status === "recording"
              ? "recording-live text-red-400"
              : "text-slate-300"
          }`}
        >
          {status === "idle"
            ? "Ready to record"
            : status}
        </p>

        {status === "idle" && <p className="mt-2 text-sm text-slate-300">Up to 5 minutes per consultation.</p>}
        <div className="flex flex-wrap items-center
          justify-center gap-3 mt-8">

          {status === "idle" && (
            <button
              type="button"
              onClick={startRecording}
              disabled={
                loading || !patientId || !consent
              }
              className="bg-red-600 hover:bg-red-700
                px-6 py-3 rounded-lg
                disabled:opacity-40"
            >
              Start Recording
            </button>
          )}

          {status === "idle" && (
            <label className="relative cursor-pointer overflow-hidden rounded-lg border border-slate-500 px-5 py-3 focus-within:outline-2 focus-within:outline-white has-disabled:opacity-40">
              Use an audio file
              <input type="file" aria-label="Use an audio file" accept="audio/*,.m4a,.webm,.wav,.mp3,.aiff"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                disabled={loading || !patientId || !consent}
                onChange={event => {
                  loadAudioFile(event.currentTarget.files?.[0]);
                  event.currentTarget.value = "";
                }} />
            </label>
          )}

          {status === "recording" && (
            <button
              type="button"
              onClick={pauseRecording}
              className="bg-amber-600 px-6 py-3
                rounded-lg"
            >
              Pause
            </button>
          )}

          {status === "paused" && (
            <button
              type="button"
              onClick={resumeRecording}
              className="bg-emerald-600 px-6 py-3
                rounded-lg"
            >
              Resume
            </button>
          )}

          {(status === "recording" ||
            status === "paused") && (
            <button
              type="button"
              onClick={stopRecording}
              className="bg-red-600 px-6 py-3
                rounded-lg"
            >
              Stop Recording
            </button>
          )}

        </div>

      </div>

      {error && (
        <p role="alert" className="mt-5 bg-red-50
          text-red-700 p-4 rounded-lg">
          {error}
        </p>
      )}

      {/* Audio playback */}

      {audioUrl && (
        <div className="bg-white rounded-xl p-6
          mt-6 shadow-sm">

          <h2 className="text-xl font-semibold">Consultation audio</h2>
          <p className="mt-2 text-sm text-slate-600">Audio is processed on this computer and cleared when you leave this page.</p>
          {audioNote && <p role="status" className="mt-2 text-sm text-slate-600">{audioNote}</p>}
          <audio controls src={audioUrl} className="mt-4 w-full" />
          <label htmlFor="language" className="mb-2 mt-5 block font-medium">Transcription language</label>
          <select id="language" value={language} disabled={busy || saved}
            onChange={event => setLanguage(event.target.value)}
            className="w-full rounded-lg border border-slate-300 p-3 sm:max-w-xs">
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="auto">Automatic detection</option>
          </select>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={transcribeRecording} disabled={busy || saved}
              className="rounded-lg bg-emerald-700 px-5 py-3 text-white disabled:opacity-50">
              {transcribing ? "Transcribing…" : transcribed ? "Transcribe again" : "Transcribe recording"}
            </button>
            <button type="button" onClick={discardRecording} disabled={busy}
              className="rounded-lg border border-slate-300 px-5 py-3 disabled:opacity-50">
              {saved ? "Start another consultation" : "Discard consultation"}
            </button>
          </div>
          {transcribing && <p role="status" className="mt-3 text-sm text-slate-600">Whisper is transcribing the audio on this computer.</p>}
        </div>
      )}

      <div className="mt-6 grid items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0 rounded-xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold"><label htmlFor="transcript">Consultation transcript</label></h2>
          <p id="transcript-help" className="mt-2 text-sm text-slate-600">
            {soap && !saved ? "Editing the transcript clears the current SOAP draft." : "Check Whisper’s wording against the recording before generating a draft."}
          </p>
          <textarea id="transcript" aria-describedby="transcript-help transcript-count"
            value={transcript} disabled={!transcribed || busy || saved}
            onChange={event => {
              setTranscript(event.target.value);
              setSoap(null);
              setSoapError("");
            }}
            rows={10} placeholder="Transcribe the consultation to review the text here."
            className="mt-4 w-full rounded-lg border border-slate-300 p-3 leading-relaxed disabled:bg-slate-50" />
          <p id="transcript-count" className="mt-2 text-sm text-slate-600">
            {transcribed ? `${transcriptLength.toLocaleString()} characters · ` : ""}
            Use {MIN_TRANSCRIPT_LENGTH} to {MAX_TRANSCRIPT_LENGTH.toLocaleString()} characters.
          </p>
        </div>

        <div className="min-w-0 rounded-xl bg-white p-6 shadow-sm" aria-busy={generatingSoap}>
          <h2 className="text-xl font-semibold">AI SOAP notes</h2>
          {!soap && (
            <>
              <p className="mt-2 text-sm text-slate-600">Generate a draft from the checked transcript. Review each section before saving to Medical Records.</p>
              <button type="button" onClick={generateSOAP}
                disabled={!patientId || !consent || !transcribed || !validTranscript || busy || status !== "completed"}
                className="mt-5 rounded-lg bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-50">
                {generatingSoap ? "Generating SOAP draft…" : "Generate AI SOAP notes"}
              </button>
            </>
          )}
          {generatingSoap && <p role="status" className="mt-3 text-sm text-slate-600">Qwen is preparing the draft on this computer.</p>}
          {soapError && <p role="alert" className="mt-3 text-sm text-red-700">{soapError}</p>}
          {soap && selectedPatient && <ScribeDraft patientId={patientId} patientName={selectedPatient.full_name}
            initialNote={soap} onSavingChange={setSavingDraft} onSaved={() => setSaved(true)} />}
        </div>
      </div>
    </section>
  );
}
