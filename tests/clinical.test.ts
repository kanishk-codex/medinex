import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import test from "node:test";
import { parseAppointmentCreate, parseAppointmentPatch } from "../lib/appointments.ts";
import { readLimitedText } from "../lib/body.ts";
import { securityHeaders } from "../lib/headers.ts";
import { isUuid, optionalPatientId, sameOrigin } from "../lib/ids.ts";
import { acquireFileLock } from "../lib/lock.ts";
import { matchesSearch, parseNoteCreate, parseNotePatch } from "../lib/notes.ts";
import { isAllowedOllamaUrl, readSoapPayload } from "../lib/ollama.ts";
import { parsePatient } from "../lib/patients.ts";
import { asCount, embeddedName, listOf, postgresCode } from "../lib/rows.ts";

const now = Date.parse("2026-12-14T19:00:30.000Z");
const soon = new Date(now + 60 * 60 * 1000).toISOString();

test("patient input rejects partial and non-integer ages", () => {
  assert.deepEqual(parsePatient({ full_name: "Ada Lovelace", age: 36, gender: "Female" }), {
    full_name: "Ada Lovelace",
    age: 36,
    gender: "Female",
  });
  assert.equal(parsePatient({ full_name: " A ", age: 36, gender: "Female" }), null);
  assert.equal(parsePatient({ full_name: "Ada Lovelace", age: 36.5, gender: "Female" }), null);
  assert.equal(parsePatient({ full_name: "Ada Lovelace", age: "36", gender: "Female" }), null);
  assert.equal(parsePatient({ full_name: "Ada Lovelace", age: 36, gender: "Unknown" }), null);
});

test("manual notes need one section and AI notes need a review and id", () => {
  const manual = parseNoteCreate({
    patient_id: "11111111-1111-4111-8111-111111111111",
    title: "Visit",
    subjective: "Headache",
    objective: "",
    assessment: "",
    plan: "",
  });
  assert.equal(manual.ok, true);

  const empty = parseNoteCreate({
    patient_id: "11111111-1111-4111-8111-111111111111",
    title: "Visit",
    subjective: "   ",
    objective: "",
    assessment: "",
    plan: "",
  });
  assert.equal(empty.ok, false);

  const ai = parseNoteCreate({
    source: "AI Assisted",
    reviewed: true,
    id: "22222222-2222-4222-8222-222222222222",
    patient_id: "11111111-1111-4111-8111-111111111111",
    title: "Visit",
    subjective: "Headache",
    objective: "Alert",
    assessment: "Not documented",
    plan: "Not documented",
  });
  assert.equal(ai.ok, true);

  const unreviewed = parseNoteCreate({
    source: "AI Assisted",
    patient_id: "11111111-1111-4111-8111-111111111111",
    title: "Visit",
    subjective: "Headache",
    objective: "Alert",
    assessment: "Not documented",
    plan: "Not documented",
  });
  assert.equal(unreviewed.ok, false);
  if (!unreviewed.ok) assert.match(unreviewed.error, /Review/);
});

test("draft notes can be edited or finalized, and a draft status is not a change", () => {
  const finalize = parseNotePatch({ status: "Finalized" });
  assert.deepEqual(finalize, { ok: true, value: "finalize" });

  const edit = parseNotePatch({ title: "Visit", subjective: "Headache", objective: "", assessment: "", plan: "" });
  assert.equal(edit.ok, true);
  if (edit.ok && edit.value !== "finalize") assert.equal(edit.value.finalize, false);

  const both = parseNotePatch({
    status: "Finalized",
    title: "Visit",
    subjective: "Headache",
    objective: "",
    assessment: "",
    plan: "",
  });
  assert.equal(both.ok, true);
  if (both.ok && both.value !== "finalize") assert.equal(both.value.finalize, true);

  const draft = parseNotePatch({ status: "Draft" });
  assert.equal(draft.ok, false);
});

test("appointment times must be upcoming, owned, and inside two years", () => {
  const created = parseAppointmentCreate({
    patient_id: "11111111-1111-4111-8111-111111111111",
    appointment_at: soon,
    reason: "Follow up",
  }, now);
  assert.equal(created.ok, true);

  const past = parseAppointmentCreate({
    patient_id: "11111111-1111-4111-8111-111111111111",
    appointment_at: "2020-01-01T00:00:00.000Z",
    reason: "Follow up",
  }, now);
  assert.equal(past.ok, false);
  if (!past.ok) assert.match(past.error, /future/);

  const distant = parseAppointmentCreate({
    patient_id: "11111111-1111-4111-8111-111111111111",
    appointment_at: "2035-01-01T00:00:00.000Z",
    reason: "Follow up",
  }, now);
  assert.equal(distant.ok, false);

  const status = parseAppointmentPatch({ status: "Checked In" }, now);
  assert.equal(status.ok, true);
  const reschedule = parseAppointmentPatch({ appointment_at: soon, reason: "Labs" }, now);
  assert.equal(reschedule.ok, true);
  const unknown = parseAppointmentPatch({ status: "Arrived" }, now);
  assert.equal(unknown.ok, false);
});

test("search includes SOAP text and patient names survive either join shape", () => {
  assert.equal(matchesSearch(["Visit", "Ada", "denies fever"], "fever"), true);
  assert.equal(matchesSearch(["Visit", "Ada"], "  "), true);
  assert.equal(matchesSearch(["Visit"], "fever"), false);
  assert.equal(embeddedName({ full_name: " Ada " }), "Ada");
  assert.equal(embeddedName([{ full_name: "Ada" }]), "Ada");
  assert.equal(embeddedName(null), "");
  assert.equal(postgresCode({ code: "23514" }), "23514");
  assert.equal(isUuid("11111111-1111-4111-8111-111111111111"), true);
  assert.equal(optionalPatientId(null).ok && optionalPatientId(null).id, null);
  assert.equal(optionalPatientId("nope").ok, false);
});

test("requests must share the page origin and stay under the byte cap", async () => {
  const request = new Request("https://clinic.example/api/records", {
    method: "POST",
    headers: { origin: "https://clinic.example" },
    body: "{\"title\":\"Visit\"}",
  });
  assert.equal(sameOrigin(request), true);
  assert.equal(sameOrigin(new Request("https://clinic.example/api/records")), false);

  const limited = await readLimitedText(request, 100);
  assert.equal(limited.ok, true);
  const huge = await readLimitedText(new Request("https://clinic.example", {
    method: "POST",
    body: "x".repeat(40),
  }), 8);
  assert.equal(huge.ok, false);
  if (!huge.ok) assert.equal(huge.reason, "too_large");
});

test("Ollama stays on this computer and malformed drafts are rejected", () => {
  assert.equal(isAllowedOllamaUrl("http://127.0.0.1:11434/api/generate", false), true);
  assert.equal(isAllowedOllamaUrl("http://[::1]:11434/api/generate", false), true);
  assert.equal(isAllowedOllamaUrl("http://localhost:11434/api/generate", false), true);
  assert.equal(isAllowedOllamaUrl("https://models.example/generate", false), false);
  assert.equal(isAllowedOllamaUrl("https://models.example/generate", true), true);
  assert.equal(isAllowedOllamaUrl("http://user:pass@127.0.0.1:11434/api/generate", false), false);
  assert.equal(isAllowedOllamaUrl("file:///tmp/model", true), false);

  const draft = readSoapPayload({
    response: JSON.stringify({
      subjective: " Headache ",
      objective: "Alert",
      assessment: "Not documented",
      plan: "Not documented",
      extra: "ignore",
    }),
  });
  assert.equal(draft.ok, true);
  if (draft.ok) assert.equal(draft.soap.subjective, "Headache");

  assert.equal(readSoapPayload({ done_reason: "length", response: "{}" }).ok, false);
  assert.equal(readSoapPayload({ response: "not json" }).ok, false);
  assert.equal(readSoapPayload({ response: JSON.stringify({ subjective: " " }) }).ok, false);
});

test("security headers keep frames, objects, and remote scripts out", () => {
  const production = securityHeaders({
    supabaseUrl: "https://example.supabase.co",
    development: false,
  });
  const policy = production.find((header) => header.key === "Content-Security-Policy")?.value ?? "";
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /script-src 'self' 'unsafe-inline'/);
  assert.doesNotMatch(policy, /unsafe-eval/);
  assert.match(policy, /https:\/\/example\.supabase\.co/);
  assert.match(policy, /wss:\/\/example\.supabase\.co/);
  assert.equal(production.find((header) => header.key === "X-Frame-Options")?.value, "DENY");
  assert.match(
    production.find((header) => header.key === "Permissions-Policy")?.value ?? "",
    /microphone=\(self\)/,
  );

  const development = securityHeaders({ development: true });
  assert.match(
    development.find((header) => header.key === "Content-Security-Policy")?.value ?? "",
    /unsafe-eval/,
  );
});

test("lists and counts stay usable when a response is empty or numeric text", () => {
  assert.deepEqual(listOf(null), []);
  assert.deepEqual(listOf({ patients: [] }), []);
  assert.deepEqual(listOf(["Ada"]), ["Ada"]);
  assert.equal(asCount(3), 3);
  assert.equal(asCount("4"), 4);
  assert.equal(asCount(" 12 "), 12);
  assert.equal(asCount(null), null);
  assert.equal(asCount(""), null);
  assert.equal(asCount("no"), null);
  assert.equal(asCount(1.5), null);
  assert.equal(asCount(-1), null);
});

test("a file lock is exclusive until release and can be replaced once stale", async () => {
  const directory = await mkdtemp(`${tmpdir()}/medinex-lock-`);

  try {
    const first = await acquireFileLock("transcribe", 60_000, directory);
    assert.ok(first);
    assert.equal(await acquireFileLock("transcribe", 60_000, directory), null);

    const replacement = await acquireFileLock("transcribe", -1, directory);
    assert.ok(replacement);
    await first();
    const third = await acquireFileLock("transcribe", 60_000, directory);
    assert.equal(third, null);
    await replacement();

    const fourth = await acquireFileLock("soap", 60_000, directory);
    assert.ok(fourth);
    await fourth();
    await assert.rejects(() => acquireFileLock("../escape", 1000, directory));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
