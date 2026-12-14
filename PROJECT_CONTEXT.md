# Medinex Project Handoff

Last updated: 2026-12-13

## Project overview

Medinex is a clinical workspace built with Next.js. It provides authenticated patient, appointment, and clinical-note workflows, plus an AI-assisted scribe that transcribes audio locally and drafts SOAP notes for clinician review.

## Stack and architecture

- Next.js 16 App Router, React 19, TypeScript, and Tailwind CSS 4.
- Supabase Auth and Postgres, accessed through `@supabase/ssr` and `@supabase/supabase-js`.
- `proxy.ts` refreshes Supabase sessions and redirects protected application pages to `/login` when no authenticated user is present.
- `lib/auth.ts` creates the browser auth client; `lib/server.ts` creates the cookie-aware server client; `lib/supabase.ts` creates the health-check client.
- API handlers live under `app/api/`. Authenticated data handlers filter records by `created_by` and the current user ID.
- Shared UI is in `components/`; SOAP fields and transcript limits are defined in `lib/soap.ts`.

## Main application routes

- `/login`: email/password sign-in and logout flow.
- `/`: dashboard counts for patients, appointments, clinical notes, and AI-assisted notes.
- `/patients` and `/patients/[id]`: patient list, registration, and patient details/updates.
- `/appointments`: appointment scheduling, status updates, and filtering.
- `/records`: manual clinical-note creation and record browsing.
- `/scribe`: consent-based audio recording or audio-file import, transcription, SOAP drafting, review, and save.
- `/settings`: placeholder account and organization settings; both are marked as pending.

## API routes and data

- `GET /api/health`: checks the `system_health` row with `id = 1`; this endpoint does not require a signed-in user.
- `GET /api/dashboard`: returns per-user counts from `patients`, `appointments`, and `clinical_notes`.
- `GET/POST /api/patients` and `GET/PATCH /api/patients/[id]`: patient list, registration, and updates.
- `GET/POST /api/appointments` and `PATCH /api/appointments/[id]`: appointments and status changes.
- `GET/POST /api/records` and `GET /api/records/[id]`: clinical-note list, creation, and detail.
- `POST /api/transcribe`: validates audio and runs local Whisper.cpp transcription.
- `POST /api/generate-soap`: sends a transcript to local Ollama and returns structured SOAP fields.
- Database tables referenced in the code are `patients`, `appointments`, `clinical_notes`, and `system_health`. There are no database migrations or schema definitions in this repository; table columns, constraints, indexes, and Row Level Security policies must be managed in the Supabase project.

## Local setup

1. Install a Node.js version supported by the locked Next.js version.
2. Install dependencies with `npm ci`.
3. Create a local `.env.local` containing values for these variable names only in your local environment:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
4. Configure Supabase Auth and the database tables/policies listed above.
5. Start the app with `npm run dev` and open `http://localhost:3000`.
6. Use `npm run lint` and `npm run build` for the configured static checks and production build.

`.env*`, `node_modules`, `.next`, and TypeScript build artifacts are ignored by `.gitignore`. Never add actual environment values, patient data, or credentials to this handoff or to Git.

## AI scribe requirements and workflow

- Audio transcription is local. `app/api/transcribe/route.ts` expects `/opt/homebrew/bin/ffmpeg`, `/opt/homebrew/bin/ffprobe`, and `/opt/homebrew/bin/whisper-cli`.
- The Whisper model is expected at `$HOME/MedinexAI/models/ggml-base.bin`.
- The UI supports English, Hindi, and automatic language selection. Audio is limited to 25 MB and five minutes; transcript length for SOAP generation is 20–6,000 characters.
- SOAP generation calls Ollama at `http://127.0.0.1:11434/api/generate` using model `qwen3:4b-instruct`.
- The clinician selects a patient and confirms consent, records or imports audio, reviews the transcript, generates and edits the SOAP sections, then explicitly confirms review before saving.
- Saved notes use source `AI Assisted` or `Manual` and start with status `Draft`.
- The transcription and SOAP handlers use in-memory busy flags. They serialize work only within a single running process; this does not coordinate multiple server instances.

## Known limitations

- The AI endpoints depend on local macOS/Homebrew paths and services. They will not work unchanged in a generic cloud deployment or on another developer's machine.
- No hosting provider configuration or production deployment is present. The verified deployment is the private GitHub source repository only.
- Settings are placeholders, and the root `README.md` is still the standard create-next-app starter document.
- No automated test script, test suite, or database migrations are included in `package.json` or the repository.
- The public health endpoint expects a `system_health` table with a row whose `id` is `1`.
- Supabase row ownership is filtered in the API code; confirm production Row Level Security policies and authorization rules directly in Supabase.

## GitHub deployment

- Repository: `https://github.com/kanishk-codex/medinex`
- Visibility: Private
- Remote: `origin`
- Branch: `main`
- Pushed commit: `736b09b6fabcc3c2623e2ecc72a41bb8df22bafc`
- The local handoff file is created after the push and is not part of the pushed commit.

## Suggested next steps

1. Add versioned Supabase migrations and document the required schema, constraints, and RLS policies.
2. Make transcription and Ollama configuration portable, and choose a supported deployment architecture for local-model workloads.
3. Replace the starter README with project setup, database, and AI-scribe instructions.
4. Implement account and organization settings.
5. Add tests for user-scoped API access, patient/appointment/record workflows, and AI-scribe failure paths.
6. Before hosting the app, configure environment variables in the hosting platform and validate the medical-data access model end to end.
