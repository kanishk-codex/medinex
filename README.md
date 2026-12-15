# Medinex

Medinex is a clinical workspace built with Next.js, Supabase Auth, and Supabase Postgres. Doctors keep their own patients, appointments, and notes, plus an AI scribe that transcribes audio and drafts SOAP notes for review. Hospitals see their doctors and the open schedule. Patients see visits and finalized notes linked to their login. The platform owner reviews hospitals and sees counts.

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

   The migrations create the application tables, indexes, user ownership policies, account roles, and the public operational health row. They do not create Auth users. People sign up in the app, or you create them in Supabase Auth. Add `http://localhost:3000/auth/callback` to the Supabase Auth redirect URLs so email confirmation and password reset can return to the app.
4. Set up the local AI tools described in [AI scribe setup](#ai-scribe-setup).
5. Start the app with `npm run dev` and visit `http://localhost:3000`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable/anon key used by browser and cookie-aware server clients |
| `MEDINEX_OWNER_EMAILS` | No | Optional comma-separated lock for the owner pages. It does not grant the owner role. Leave it empty to follow the database role from `grant_platform_owner`. |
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

`supabase/migrations/202612140001_initial_schema.sql` defines `patients`, `appointments`, `clinical_notes`, and `system_health`. `202612140002_note_lifecycle.sql` adds update timestamps, keeps finalized notes from being edited or deleted directly, and forces row level security. `202612150001_account_roles.sql` adds `profiles`, `hospitals`, `hospital_memberships`, and links a patient login to charts. Apply all three with `supabase db push`.

Doctor-owned rows still use `created_by = auth.uid()`. Composite foreign keys prevent an appointment or note from referring to another doctor's patient. Existing Auth users are backfilled as doctors. RLS is a second layer; the application also checks the session and the role.

Notes start as drafts. A draft can be edited, finalized, or deleted by the doctor who wrote it. A finalized note stays as written. A patient login can read finalized notes and appointments only after a doctor links that email to the chart. A hospital can read the open schedule of doctors who have joined and been accepted. The owner can read account and hospital rows and platform counts, not note text.

There is no public sign-up for the owner role. In the Supabase SQL editor:

```sql
select public.grant_platform_owner('you@example.com');
```

If that person already has an account, the role becomes owner. If they do not, the email is allowlisted and the next sign-up becomes the owner. Set `MEDINEX_OWNER_EMAILS` only when this server should refuse owner pages for any other address. That variable does not grant the role.

If an account that should be the owner still opens the doctor workspace, the profile row is still `doctor` (existing users were backfilled that way). In the SQL editor, with their email:

```sql
update public.profiles set role = 'owner', status = 'active' where lower(email) = lower('you@example.com');
```

Then sign in on the Owner panel. Apply `supabase/migrations/202612150002_owner_home.sql` with `supabase db push` as well. That migration repairs allowlisted rows and stops the app from treating a missing role as a doctor.

Hospital sign-up stays pending until an owner approves it. Doctor and patient sign-ups are active immediately. One account has one role.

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
