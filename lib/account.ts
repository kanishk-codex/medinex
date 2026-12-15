import type { SupabaseClient } from "@supabase/supabase-js";
import {
  homeForRole,
  isAccountRole,
  ownerEmails,
  type AccountRole,
  type AccountStatus,
} from "./roles.ts";

export type AccountSession = {
  role: AccountRole;
  status: AccountStatus;
  fullName: string;
  email: string;
  home: string;
  unavailable: boolean;
  blocked: boolean;
};

type ProfileError = { code?: string; message?: string } | null;

export function isMissingRelation(error: ProfileError) {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return code === "42P01"
    || code === "PGRST205"
    || message.includes("does not exist")
    || message.includes("could not find the table");
}

export function isMissingColumn(error: ProfileError) {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return code === "42703" || code === "PGRST204" || message.includes("column");
}

export function isMissingRpc(error: ProfileError) {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return code === "PGRST202" || message.includes("could not find the function");
}

function displayName(email: string | null | undefined) {
  const local = email?.split("@")[0]?.trim() ?? "";
  return local.length > 0 ? local.slice(0, 100) : "Account";
}

export function doctorGuard(account: AccountSession) {
  if (account.unavailable) return "allow" as const;
  return account.role === "doctor" ? "allow" as const : "deny" as const;
}

export async function readProfile(
  supabase: SupabaseClient,
  user: { id: string; email?: string | null },
  allowlist = ownerEmails(),
): Promise<AccountSession> {
  const fallbackEmail = (user.email ?? "").trim().toLowerCase();
  const { data, error } = await supabase
    .from("profiles")
    .select("role, status, full_name, email")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    if (isMissingRelation(error)) {
      return {
        role: "doctor",
        status: "active",
        fullName: displayName(user.email),
        email: fallbackEmail,
        home: "/",
        unavailable: true,
        blocked: false,
      };
    }
    throw error;
  }

  const row = data as {
    role?: unknown;
    status?: unknown;
    full_name?: unknown;
    email?: unknown;
  } | null;

  if (!row || !isAccountRole(row.role)) {
    return {
      role: "doctor",
      status: "active",
      fullName: displayName(user.email),
      email: fallbackEmail,
      home: homeForRole("doctor"),
      unavailable: false,
      blocked: false,
    };
  }

  const email = typeof row.email === "string" && row.email.includes("@")
    ? row.email.trim().toLowerCase()
    : fallbackEmail;
  const fullName = typeof row.full_name === "string" && row.full_name.trim()
    ? row.full_name.trim()
    : displayName(email);

  return {
    role: row.role,
    status: row.status === "pending" ? "pending" : "active",
    fullName,
    email,
    home: homeForRole(row.role),
    unavailable: false,
    blocked: row.role === "owner" && allowlist.length > 0 && !allowlist.includes(email),
  };
}
