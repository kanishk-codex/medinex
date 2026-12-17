import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountWarnings, doctorGuard, readProfile } from "../lib/account.ts";
import {
  authPanels,
  effectiveRole,
  homeForRole,
  initials,
  isAuthScreen,
  navigationFor,
  ownerEmails,
  roleCanAccess,
  safeNextPath,
  signInDecision,
  signupRole,
} from "../lib/roles.ts";

function profileClient(result: {
  data: unknown;
  error: { code?: string; message?: string } | null;
}) {
  return {
    from() {
      return {
        select() {
          return {
            eq() {
              return { maybeSingle: async () => result };
            },
          };
        },
      };
    },
  } as unknown as SupabaseClient;
}

test("a failed hospital read is reported instead of an empty roster", () => {
  assert.deepEqual(accountWarnings({}), []);
  assert.deepEqual(accountWarnings({ membershipFailed: true }), [
    "Hospital memberships could not be loaded.",
  ]);
  assert.deepEqual(accountWarnings({ hospitalFailed: true }), [
    "Hospital details could not be loaded.",
  ]);
});

test("public sign-up cannot request the owner role", () => {
  assert.equal(signupRole("owner"), null);
  assert.equal(signupRole("admin"), null);
  assert.equal(signupRole("doctor"), "doctor");
  assert.equal(signupRole("hospital"), "hospital");
  assert.equal(signupRole("patient"), "patient");
  assert.equal(authPanels.find((panel) => panel.id === "owner")?.allowSignup, false);
  assert.equal(authPanels.filter((panel) => panel.allowSignup).length, 3);
});

test("each role has its own home and cannot open another role's pages", () => {
  assert.equal(homeForRole("doctor"), "/");
  assert.equal(homeForRole("hospital"), "/hospital");
  assert.equal(homeForRole("patient"), "/portal");
  assert.equal(homeForRole("owner"), "/owner");

  assert.equal(roleCanAccess("doctor", "/patients/abc"), true);
  assert.equal(roleCanAccess("doctor", "/scribe"), true);
  assert.equal(roleCanAccess("doctor", "/owner"), false);
  assert.equal(roleCanAccess("doctor", "/portal"), false);

  assert.equal(roleCanAccess("patient", "/portal"), true);
  assert.equal(roleCanAccess("patient", "/settings"), true);
  assert.equal(roleCanAccess("patient", "/"), false);
  assert.equal(roleCanAccess("patient", "/records"), false);
  assert.equal(roleCanAccess("patient", "/patients"), false);

  assert.equal(roleCanAccess("hospital", "/hospital"), true);
  assert.equal(roleCanAccess("hospital", "/appointments"), false);
  assert.equal(roleCanAccess("owner", "/owner"), true);
  assert.equal(roleCanAccess("owner", "/patients"), false);
  assert.equal(roleCanAccess("owner", "/settings"), true);

  assert.deepEqual(navigationFor("doctor").map((item) => item.path), [
    "/",
    "/patients",
    "/appointments",
    "/scribe",
    "/records",
    "/settings",
  ]);
  assert.equal(navigationFor("patient").some((item) => item.path === "/scribe"), false);
});

test("redirect targets stay on this site", () => {
  assert.equal(safeNextPath("/auth/reset"), "/auth/reset");
  assert.equal(safeNextPath("/owner"), "/owner");
  assert.equal(safeNextPath("//evil.example"), null);
  assert.equal(safeNextPath("https://evil.example"), null);
  assert.equal(safeNextPath("/login"), null);
  assert.equal(safeNextPath("/%2f%2fevil"), null);
  assert.equal(isAuthScreen("/login"), true);
  assert.equal(isAuthScreen("/auth/reset"), true);
  assert.equal(isAuthScreen("/patients"), false);
});

test("owner env lock is a list of emails and does not grant the role by itself", () => {
  assert.deepEqual(ownerEmails(" Owner@Clinic.test, nope, nurse@clinic.test "), [
    "owner@clinic.test",
    "nurse@clinic.test",
  ]);
  assert.deepEqual(ownerEmails(""), []);
});

test("a missing or unreadable role does not open the doctor home", async () => {
  const missing = await readProfile(
    profileClient({ data: null, error: { code: "PGRST205", message: "Could not find the table public.profiles" } }),
    { id: "user-1", email: "ada@clinic.test" },
  );
  assert.equal(missing.unresolved, true);
  assert.equal(missing.role, null);
  assert.equal(missing.home, null);
  assert.equal(doctorGuard(missing), "deny");

  const backfill = await readProfile(
    profileClient({ data: null, error: null }),
    { id: "user-1", email: "ada@clinic.test" },
    [],
  );
  assert.equal(backfill.unresolved, true);
  assert.equal(backfill.home, null);
  assert.equal(doctorGuard(backfill), "deny");

  const owner = await readProfile(
    profileClient({
      data: { role: "owner", status: "active", full_name: "Ada", email: "ada@clinic.test" },
      error: null,
    }),
    { id: "user-1", email: "Ada@Clinic.test" },
    ["ada@clinic.test"],
  );
  assert.equal(owner.role, "owner");
  assert.equal(owner.blocked, false);
  assert.equal(owner.home, "/owner");
  assert.equal(roleCanAccess("owner", "/"), false);
  assert.equal(roleCanAccess("owner", "/patients"), false);
  assert.equal(roleCanAccess("owner", "/owner"), true);

  const lockedOut = await readProfile(
    profileClient({
      data: { role: "owner", status: "active", full_name: "Ada", email: "ada@clinic.test" },
      error: null,
    }),
    { id: "user-1", email: "ada@clinic.test" },
    ["other@clinic.test"],
  );
  assert.equal(lockedOut.role, "owner");
  assert.equal(lockedOut.home, "/owner");
  assert.equal(lockedOut.blocked, true);
  assert.equal(doctorGuard(lockedOut), "deny");

  const patient = await readProfile(
    profileClient({
      data: { role: "patient", status: "active", full_name: "Grace", email: "grace@clinic.test" },
      error: null,
    }),
    { id: "user-2", email: "grace@clinic.test" },
  );
  assert.equal(patient.role, "patient");
  assert.equal(doctorGuard(patient), "deny");
  assert.equal(roleCanAccess("patient", "/records"), false);
});

test("owners always redirect to /owner, including an allowlisted doctor row", () => {
  assert.equal(effectiveRole("doctor", true), "owner");
  assert.equal(effectiveRole(null, true), "owner");
  assert.equal(effectiveRole("doctor", false), "doctor");
  assert.equal(effectiveRole(null, false), null);

  assert.deepEqual(signInDecision("owner", { role: "owner", unresolved: false }), {
    type: "enter",
    home: "/owner",
  });
  assert.deepEqual(signInDecision("doctor", { role: "owner", unresolved: false }), {
    type: "enter",
    home: "/owner",
  });
  assert.deepEqual(signInDecision("hospital", { role: "owner", unresolved: false }), {
    type: "enter",
    home: "/owner",
  });

  const notOwner = signInDecision("owner", { role: "doctor", unresolved: false }, { email: "ada@clinic.test" });
  assert.equal(notOwner.type, "not-owner");
  if (notOwner.type === "not-owner") {
    assert.match(notOwner.message, /not an owner/);
    assert.match(notOwner.message, /ada@clinic\.test/);
    assert.equal("home" in notOwner, false);
  }

  const unresolved = signInDecision("owner", { role: null, unresolved: true });
  assert.equal(unresolved.type, "unresolved");
  if (unresolved.type === "unresolved") assert.match(unresolved.message, /not opened as a doctor/);

  const wrongPanel = signInDecision("hospital", { role: "doctor", unresolved: false });
  assert.equal(wrongPanel.type, "wrong-panel");
  if (wrongPanel.type === "wrong-panel") assert.equal(wrongPanel.role, "doctor");
});

test("the owner repair result is what sign-in follows", async () => {
  const client = {
    rpc: async () => ({
      data: {
        resolved: true,
        account_role: "owner",
        status: "active",
        full_name: "Ada",
        email: "ada@clinic.test",
        allowlisted: true,
      },
      error: null,
    }),
    from() {
      throw new Error("profile select should not run when the owner repair succeeds");
    },
  } as unknown as SupabaseClient;

  const account = await readProfile(client, { id: "user-1", email: "ada@clinic.test" });
  assert.equal(account.role, "owner");
  assert.equal(account.home, "/owner");
  assert.equal(account.unresolved, false);
  assert.equal(signInDecision("doctor", { role: account.role, unresolved: account.unresolved }).type, "enter");
  assert.equal(signInDecision("doctor", { role: account.role, unresolved: account.unresolved }).type === "enter"
    ? signInDecision("doctor", { role: account.role, unresolved: account.unresolved }).home
    : null, "/owner");
});

test("initials come from the name", () => {
  assert.equal(initials("Ada Lovelace"), "AL");
  assert.equal(initials("Ada"), "AD");
  assert.equal(initials("  "), "ME");
});
