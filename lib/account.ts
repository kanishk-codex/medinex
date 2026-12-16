import type { SupabaseClient } from "@supabase/supabase-js";
import {
  effectiveRole,
  homeForRole,
  normalizeRole,
  ownerEmails,
  type AccountRole,
  type AccountStatus,
} from "./roles.ts";

export type AccountSession = {
  role: AccountRole | null;
  status: AccountStatus;
  fullName: string;
  email: string;
  home: string | null;
  unavailable: boolean;
  blocked: boolean;
  unresolved: boolean;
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
  return code === "PGRST202"
    || code === "42883"
    || message.includes("could not find the function")
    || (message.includes("function") && message.includes("does not exist"));
}

function displayName(email: string | null | undefined) {
  const local = email?.split("@")[0]?.trim() ?? "";
  return local.length > 0 ? local.slice(0, 100) : "Account";
}

export function doctorGuard(account: AccountSession) {
  if (account.unresolved || account.unavailable || account.role !== "doctor") return "deny" as const;
  return "allow" as const;
}

export function accountWarnings(input: { membershipFailed?: boolean; hospitalFailed?: boolean }) {
  const warnings: string[] = [];
  if (input.membershipFailed) warnings.push("Hospital memberships could not be loaded.");
  if (input.hospitalFailed) warnings.push("Hospital details could not be loaded.");
  return warnings;
}

export function interpretProfile(input: {
  role?: unknown;
  status?: unknown;
  fullName?: unknown;
  email?: unknown;
  authEmail?: string | null;
  allowlisted?: boolean;
  envAllowlist?: string[];
  lookupFailed?: boolean;
}): AccountSession {
  const authEmail = (input.authEmail ?? "").trim().toLowerCase();
  const profileEmail = typeof input.email === "string" && input.email.includes("@")
    ? input.email.trim().toLowerCase()
    : "";
  const email = profileEmail || authEmail;
  const fullName = typeof input.fullName === "string" && input.fullName.trim()
    ? input.fullName.trim()
    : displayName(email);

  if (input.lookupFailed) {
    return {
      role: null,
      status: "active",
      fullName,
      email,
      home: null,
      unavailable: true,
      blocked: false,
      unresolved: true,
    };
  }

  const role = effectiveRole(normalizeRole(input.role), input.allowlisted === true);
  if (!role) {
    return {
      role: null,
      status: "active",
      fullName,
      email,
      home: null,
      unavailable: false,
      blocked: false,
      unresolved: true,
    };
  }

  const envAllowlist = input.envAllowlist ?? [];
  return {
    role,
    status: role === "owner" ? "active" : input.status === "pending" ? "pending" : "active",
    fullName,
    email,
    home: homeForRole(role),
    unavailable: false,
    blocked: role === "owner" && envAllowlist.length > 0 && !envAllowlist.includes(email),
    unresolved: false,
  };
}

type ProfilePayload = {
  resolved?: unknown;
  account_role?: unknown;
  role?: unknown;
  status?: unknown;
  full_name?: unknown;
  email?: unknown;
  allowlisted?: unknown;
};

function payloadAccount(payload: unknown, user: { email?: string | null }, allowlist: string[]) {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as ProfilePayload;
  if (record.resolved === false) return interpretProfile({ authEmail: user.email, lookupFailed: false, envAllowlist: allowlist });
  return interpretProfile({
    role: record.account_role ?? record.role,
    status: record.status,
    fullName: record.full_name,
    email: record.email,
    authEmail: user.email,
    allowlisted: record.allowlisted === true,
    envAllowlist: allowlist,
  });
}

export async function readProfile(
  supabase: SupabaseClient,
  user: { id: string; email?: string | null },
  allowlist = ownerEmails(),
): Promise<AccountSession> {
  const rpcClient = supabase as SupabaseClient & {
    rpc?: (fn: string) => Promise<{ data: unknown; error: ProfileError }>;
  };

  if (typeof rpcClient.rpc === "function") {
    const rpc = await rpcClient.rpc("ensure_owner_profile");
    if (!rpc.error) {
      const resolved = payloadAccount(rpc.data, user, allowlist);
      if (resolved) return resolved;
    } else if (!isMissingRpc(rpc.error)) {
      return interpretProfile({ authEmail: user.email, lookupFailed: true, envAllowlist: allowlist });
    }
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("role, status, full_name, email")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    return interpretProfile({
      authEmail: user.email,
      lookupFailed: true,
      envAllowlist: allowlist,
    });
  }

  const row = data as {
    role?: unknown;
    status?: unknown;
    full_name?: unknown;
    email?: unknown;
  } | null;

  return interpretProfile({
    role: row?.role,
    status: row?.status,
    fullName: row?.full_name,
    email: row?.email,
    authEmail: user.email,
    allowlisted: false,
    envAllowlist: allowlist,
  });
}
