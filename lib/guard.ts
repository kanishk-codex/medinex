import type { SupabaseClient } from "@supabase/supabase-js";
import { readProfile, doctorGuard, type AccountSession } from "./account.ts";
import { jsonError } from "./http.ts";
import type { AccountRole } from "./roles.ts";
import { createServerSupabase } from "./server.ts";

type SessionUser = { id: string; email?: string | null };

export async function enforceDoctor(supabase: SupabaseClient, user: SessionUser) {
  const account = await readProfile(supabase, user);
  if (doctorGuard(account) === "deny") return jsonError("Not allowed", 403);
  return null;
}

export async function requireAccount(
  roles: AccountRole[],
  options?: { allowBlocked?: boolean },
) {
  const supabase = await createServerSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    return { ok: false as const, response: jsonError("Unauthorized", 401) };
  }

  let account: AccountSession;
  try {
    account = await readProfile(supabase, user);
  } catch {
    return { ok: false as const, response: jsonError("Unable to load the account", 500) };
  }

  if (account.unresolved || !account.role || !account.home) {
    return {
      ok: false as const,
      response: jsonError("The account role could not be read. You were not signed in as a doctor.", 409),
    };
  }

  if (account.unavailable) {
    return {
      ok: false as const,
      response: jsonError("Account profiles are unavailable. Apply the latest database migration.", 503),
    };
  }

  if (!roles.includes(account.role)) {
    return { ok: false as const, response: jsonError("Not allowed", 403) };
  }

  if (account.blocked && !options?.allowBlocked) {
    return {
      ok: false as const,
      response: jsonError("This owner account is not on the server allowlist.", 403),
    };
  }

  return { ok: true as const, supabase, user, account };
}
