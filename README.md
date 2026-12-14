# Medinex

Medinex is a single-user clinical workspace prototype built with Next.js, Supabase Auth, and Supabase Postgres. It includes patient, appointment, and clinical-note workflows, plus an AI scribe that transcribes audio and drafts SOAP notes for clinician review.

## Requirements

- Node.js compatible with the version of Next.js pinned in `package-lock.json`.
- A Supabase project with email/password authentication enabled.
- For the local AI scribe: macOS/Homebrew `ffmpeg`, `ffprobe`, and `whisper-cli`, a Whisper.cpp model, and Ollama with `qwen3:4b-instruct`.

## Local setup

1. Install dependencies: `npm ci`.
2. Copy `.env.example` to `.env.local` and set the Supabase project URL and publishable key.
3. Install and link the [Supabase CLI](https://supabase.com/docs/guides/cli), then apply the versioned schema to your project:

   ```sh
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```

   The migration creates the application tables, indexes, user ownership policies, and the public operational health row. It does not create Auth users; create those in Supabase Auth or through an approved signup flow.
4. Set up the local AI tools described in [AI scribe setup](#ai-scribe-setup).
5. Start the app with `npm run dev` and visit `http://localhost:3000`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable/anon key used by browser and cookie-aware server clients |
| `MEDINEX_WHISPER_MODEL_PATH` | Local transcription | Optional override for the Whisper.cpp model file |
| `MEDINEX_FFMPEG_PATH` | Local transcription | Optional override for `ffmpeg` executable |
| `MEDINEX_FFPROBE_PATH` | Local transcription | Optional override for `ffprobe` executable |
| `MEDINEX_WHISPER_PATH` | Local transcription | Optional override for `whisper-cli` executable |
| `MEDINEX_OLLAMA_URL` | Local SOAP drafting | Optional override for Ollama's `/api/generate` endpoint |
| `MEDINEX_OLLAMA_MODEL` | Local SOAP drafting | Optional override for the Ollama model name |

Never commit `.env.local`, credentials, or real patient information. The AI API routes currently run against local model tooling; they are not ready for Vercel-hosted inference. A future hosted AI worker must use authenticated service-to-service requests and a provider approved for the data being processed.

## AI scribe setup

The current transcription endpoint shells out to Whisper.cpp and FFmpeg. By default it expects:

- `/opt/homebrew/bin/ffmpeg`
- `/opt/homebrew/bin/ffprobe`
- `/opt/homebrew/bin/whisper-cli`
- `~/MedinexAI/models/ggml-base.bin`

Install Ollama and pull the default SOAP model with `ollama pull qwen3:4b-instruct`. SOAP generation calls `http://127.0.0.1:11434/api/generate` by default. These assumptions work only when the app server and local AI services run on the same machine. The endpoints limit audio to 25 MB/five minutes and require transcript review before saving AI-assisted notes. Ollama must be on this computer (`localhost`, `127.0.0.1`, or `::1`) unless `MEDINEX_OLLAMA_ALLOW_REMOTE=1`. Transcription and SOAP drafting use a lock in the temp directory so two app processes on the same machine do not run the local models at once. That lock does not coordinate separate servers.

## Database and access model

`supabase/migrations/202612140001_initial_schema.sql` defines `patients`, `appointments`, `clinical_notes`, and `system_health`. `202612140002_note_lifecycle.sql` adds update timestamps, keeps finalized notes from being edited or deleted directly, and forces row level security. Apply both with `supabase db push`. User-owned rows use `created_by = auth.uid()`. Composite foreign keys prevent an appointment or note from referring to another user's patient. RLS is a second layer; the application API also checks the session and scopes queries to the authenticated user.

Notes start as drafts. A draft can be edited, finalized, or deleted. A finalized note stays as written. Deleting a patient also deletes that patient's appointments and notes.

This schema is a personal workspace model. It does not implement shared clinics, organization membership, staff roles, invitations, audit events, retention rules, or multi-user patient sharing. Design and review those access rules before adding organization access.

## Deploying the web app

Deploy the Next.js app to Vercel and set the two Supabase variables in the Vercel project environment settings for each deployment environment. Apply Supabase migrations separately with the Supabase CLI. Vercel does not provide the local Homebrew binaries, model files, or Ollama daemon expected by the AI routes. Use a separate AI worker or hosted inference architecture before enabling AI actions in a cloud deployment.

## Useful commands

```sh
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
```

The app sends a content security policy and frame, content-type, and referrer protections. Review the deployment and access model with your organization's security and privacy requirements before using real patient data.
