# Medinex Project Handoff

Last updated: 2026-12-14

## Project overview

Medinex is a single-user clinical workspace. It provides authenticated patient, appointment, and clinical-note workflows, plus an AI scribe that transcribes audio locally and drafts SOAP notes for clinician review.

This file describes the Illtrapx/medinex fork. It is not an upstream deployment record.

## Stack and architecture

- Next.js 16 App Router, React 19, TypeScript, and Tailwind CSS 4.
- Supabase Auth and Postgres, accessed through `@supabase/ssr` and `@supabase/supabase-js`.
- `proxy.ts` refreshes Supabase sessions and redirects protected application pages to `/login` when no authenticated user is present. API routes check the session themselves.
- `lib/auth.ts` creates the browser auth client. `lib/server.ts` creates the cookie-aware server client and ignores cookie writes where the runtime is read-only. `lib/supabase.ts` creates the health-check client.
- API handlers live under `app/api/`. Authenticated data handlers filter records by `created_by` and the current user ID. Mutations also require the request origin to match the app.
- Shared UI is in `components/`. SOAP fields and transcript limits are defined in `lib/soap.ts`.
- Response headers include a content security policy, `X-Frame-Options`, `nosniff`, a referrer policy, and a microphone permission limited to this origin. `next dev` still allows `unsafe-eval` because the Next.js dev server needs it. Next.js reads those headers when it loads `next.config.ts`, so set `NEXT_PUBLIC_SUPABASE_URL` before `npm run build` if the project host should be listed exactly. `https://*.supabase.co` is always allowed.

## Main application routes

- `/login`: email/password sign-in.
- `/`: dashboard counts, plus the next open appointments.
- `/patients` and `/patients/[id]`: registration, profile edits, that patient's appointments and notes, and patient deletion.
- `/appointments`: scheduling, status updates, rescheduling, and filtering. `?patient=` preselects a patient.
- `/records`: manual clinical notes, draft edits, finalize, delete, and search across the SOAP text. `?record=` opens a saved note. `?patient=` preselects a patient.
- `/scribe`: consent, recording or audio import, transcription, SOAP drafting, review, and save. `?patient=` preselects a patient.
- `/settings`: signed-in email and password change. The current password is required. Organization settings are not part of this workspace.

## API routes and data

- `GET /api/health`: checks the `system_health` row with `id = 1`. This endpoint does not require a signed-in user and is not cached.
- `GET /api/dashboard`: per-user counts, plus up to five open appointments from the last 12 hours onward.
- `GET/POST /api/patients` and `GET/PATCH/DELETE /api/patients/[id]`.
- `GET/POST /api/appointments` and `PATCH /api/appointments/[id]`. GET accepts `patient_id`. PATCH can change status, time, and reason.
- `GET/POST /api/records` and `GET/PATCH/DELETE /api/records/[id]`. GET accepts `patient_id`. PATCH edits a draft or finalizes it. DELETE removes a draft only.
- `POST /api/transcribe`: validates audio and runs local Whisper.cpp transcription.
- `POST /api/generate-soap`: sends a transcript to local Ollama and returns structured SOAP fields.
- JSON mutations are limited by the number of bytes actually read. Audio is limited to 25 MB and five minutes.
- Database tables are `patients`, `appointments`, `clinical_notes`, and `system_health`. Schema, constraints, indexes, and row level security live in `supabase/migrations/`.

## Local setup

1. Install a Node.js version supported by the locked Next.js version.
2. Install dependencies with `npm ci`.
3. Copy `.env.example` to `.env.local` and set the Supabase URL and publishable key. Do not commit `.env.local`.
4. Apply `supabase/migrations/202612140001_initial_schema.sql` and `supabase/migrations/202612140002_note_lifecycle.sql` with the Supabase CLI (`supabase db push`).
5. For the scribe, install `ffmpeg`, `ffprobe`, `whisper-cli`, a Whisper.cpp model, and Ollama. Paths and the model can be overridden with the `MEDINEX_*` variables in `.env.example`.
6. Start the app with `npm run dev` and open `http://localhost:3000`.
7. Use `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before shipping a change.

`.env*`, `node_modules`, `.next`, and TypeScript build artifacts are ignored by `.gitignore`. Never add actual environment values, patient data, or credentials to this handoff or to Git.

## AI scribe requirements and workflow

- Audio transcription is local. The route resolves `ffmpeg`, `ffprobe`, and `whisper-cli` from an environment override, then `/opt/homebrew/bin`, then `PATH`.
- The Whisper model defaults to `$HOME/MedinexAI/models/ggml-base.bin`. A missing binary or model returns 503.
- The UI supports English, Hindi, and automatic language selection. Imported audio longer than five minutes is rejected when the browser can read its duration. The server checks duration again.
- Temp audio is written under the system temp directory with mode `0600` and removed after the request, including when cleanup itself fails.
- SOAP generation calls Ollama at `http://127.0.0.1:11434/api/generate` using model `qwen3:4b-instruct`, with a three-minute timeout. The URL must be loopback unless `MEDINEX_OLLAMA_ALLOW_REMOTE=1`. A timeout, a refused connection, an incomplete generation, and unreadable JSON are reported separately.
- The clinician selects a patient and confirms consent, records or imports audio, reviews the transcript, generates and edits the SOAP sections, then explicitly confirms review before saving.
- Saved notes use source `AI Assisted` or `Manual` and start as `Draft`. A repeated save of the same AI note id does not create a second row.
- Transcription and SOAP generation each use an in-memory busy flag and a temp-directory lock. Together they cover one machine. They do not coordinate multiple servers.

## Known limitations

- The AI endpoints depend on local binaries and Ollama. They are not a hosted inference design.
- The busy lock is per machine. A multi-server deployment can still run two transcriptions at once.
- Settings can show the signed-in email and change the password. They do not change email address, manage organizations, or invite staff.
- Prescriptions and a separate medical history are not in the schema.
- Patient, appointment, and note lists are not paginated.
- There is no audit-event table. Ownership changes are blocked for existing rows, but this is not a compliance audit log.
- HSTS is left to the host. Sending it from the app would force HTTPS for a local `next start` server.
- The dev dependency tree is patched for the current `cross-spawn` and `minimatch` advisories. New advisories need another lockfile review.
- No production hosting configuration is included. Set the Supabase variables in the host and apply the migrations separately. Do not enable the AI routes on a host that does not run the local tools.

## Suggested next steps

1. Add pagination once a workspace outgrows a single list response.
2. Choose a hosted inference design before exposing the scribe beyond the machine that runs Ollama and Whisper.
3. Design organization membership, staff roles, and sharing before adding clinic settings.
4. Add an audit log only with a retention policy and a reader that does not leak notes across accounts.
