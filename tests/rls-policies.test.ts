import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const sql = readFileSync(
  new URL("../supabase/migrations/202612160001_fix_policy_recursion.sql", import.meta.url),
  "utf8",
);

const policies = sql.split(/drop policy if exists/i).slice(1).join("\n");

test("hospital policies no longer read each other's tables", () => {
  for (const name of [
    "Doctors read joined hospitals",
    "Hospitals read their memberships",
    "Hospitals read member doctors",
    "Hospitals read member schedules",
  ]) {
    assert.match(sql, new RegExp(`drop policy if exists "${name}"`, "i"));
    assert.match(sql, new RegExp(`create policy "${name}"`, "i"));
  }

  assert.match(sql, /create schema if not exists private/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /language plpgsql/i);
  assert.match(sql, /set search_path = ''/i);
  assert.doesNotMatch(policies, /from public\.hospital_memberships/i);
  assert.doesNotMatch(policies, /from public\.hospitals/i);
  assert.match(policies, /private\.doctor_joined_hospital/i);
  assert.match(policies, /private\.caller_owns_hospital/i);
  assert.match(policies, /private\.hospital_lists_doctor/i);
  assert.match(policies, /private\.hospital_sees_schedule/i);
  assert.match(sql, /revoke all on function private\.doctor_joined_hospital\(uuid\) from public, anon/i);
  assert.match(sql, /grant execute on function private\.doctor_joined_hospital\(uuid\) to authenticated/i);
  assert.doesNotMatch(sql, /grant execute on function private\.\w+\(uuid\) to anon/i);
});
