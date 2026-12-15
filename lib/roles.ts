export const accountRoles = ["owner", "hospital", "doctor", "patient"] as const;

export type AccountRole = (typeof accountRoles)[number];

export type AccountStatus = "active" | "pending";

export type AuthMode = "signin" | "signup" | "forgot";

export type NavItem = {
  name: string;
  path: string;
  icon: "grid" | "people" | "calendar" | "scribe" | "notes" | "settings" | "hospital" | "care" | "platform";
};

const publicRoles = ["doctor", "hospital", "patient"] as const;

export type PublicRole = (typeof publicRoles)[number];

export const authPanels: {
  id: AccountRole;
  label: string;
  detail: string;
  signIn: string;
  signUp: string;
  allowSignup: boolean;
}[] = [
  {
    id: "doctor",
    label: "Doctor",
    detail: "Charts, schedule, and scribe",
    signIn: "Sign in to the chart, schedule, and scribe for your patients.",
    signUp: "Create the account you will use for your own patients. A hospital can include your schedule after you join it.",
    allowSignup: true,
  },
  {
    id: "hospital",
    label: "Hospital",
    detail: "Doctors and the shared schedule",
    signIn: "Sign in to see the doctors at your hospital and the appointments they still have open.",
    signUp: "Register a hospital or clinic. An owner reviews it before the shared schedule opens.",
    allowSignup: true,
  },
  {
    id: "patient",
    label: "Patient",
    detail: "Visits and finalized notes",
    signIn: "Sign in to see your visits and notes that a doctor has finalized.",
    signUp: "Create a patient login with the email your doctor has on file. The chart appears after they link it.",
    allowSignup: true,
  },
  {
    id: "owner",
    label: "Owner",
    detail: "Counts and hospital review",
    signIn: "Sign in to review hospitals and see platform counts. Owner accounts are issued separately.",
    signUp: "",
    allowSignup: false,
  },
];

export function isAccountRole(value: unknown): value is AccountRole {
  return typeof value === "string" && accountRoles.includes(value as AccountRole);
}

export function signupRole(value: unknown): PublicRole | null {
  if (typeof value === "string" && (publicRoles as readonly string[]).includes(value)) {
    return value as PublicRole;
  }
  return null;
}

export function authMode(value: unknown, role: AccountRole): AuthMode {
  if (value === "forgot") return "forgot";
  if (value === "signup" && role !== "owner") return "signup";
  return "signin";
}

export function roleLabel(role: AccountRole) {
  const panel = authPanels.find((item) => item.id === role);
  return panel?.label ?? "Doctor";
}

export function homeForRole(role: AccountRole) {
  switch (role) {
    case "owner":
      return "/owner";
    case "hospital":
      return "/hospital";
    case "patient":
      return "/portal";
    default:
      return "/";
  }
}

export function navigationFor(role: AccountRole): NavItem[] {
  switch (role) {
    case "owner":
      return [
        { name: "Platform", path: "/owner", icon: "platform" },
        { name: "Settings", path: "/settings", icon: "settings" },
      ];
    case "hospital":
      return [
        { name: "Hospital", path: "/hospital", icon: "hospital" },
        { name: "Settings", path: "/settings", icon: "settings" },
      ];
    case "patient":
      return [
        { name: "My care", path: "/portal", icon: "care" },
        { name: "Settings", path: "/settings", icon: "settings" },
      ];
    default:
      return [
        { name: "Dashboard", path: "/", icon: "grid" },
        { name: "Patients", path: "/patients", icon: "people" },
        { name: "Appointments", path: "/appointments", icon: "calendar" },
        { name: "AI Scribe", path: "/scribe", icon: "scribe" },
        { name: "Medical Records", path: "/records", icon: "notes" },
        { name: "Settings", path: "/settings", icon: "settings" },
      ];
  }
}

export function roleCanAccess(role: AccountRole, pathname: string) {
  const path = pathname.split("?")[0] || "/";
  return navigationFor(role).some((item) => (
    item.path === "/"
      ? path === "/"
      : path === item.path || path.startsWith(`${item.path}/`)
  ));
}

export function isAuthScreen(pathname: string) {
  return pathname === "/login" || pathname.startsWith("/auth/");
}

export function safeNextPath(value: string | null | undefined) {
  if (!value) return null;
  const lower = value.toLowerCase();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("://")) {
    return null;
  }
  if (lower.includes("%2f") || lower.includes("%5c")) return null;
  if (value.startsWith("/login")) return null;
  return value;
}

export function ownerEmails(raw = process.env.MEDINEX_OWNER_EMAILS) {
  return (raw ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.includes("@") && !item.includes(" "));
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ME";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export type WorkspaceMembership = {
  hospital_id: string;
  hospital_name: string;
  city: string | null;
  status: string;
};

export type WorkspaceHospital = {
  id: string;
  name: string;
  city: string | null;
  status: AccountStatus;
};

export type WorkspaceAccount = {
  role: AccountRole;
  status: AccountStatus;
  full_name: string;
  email: string;
  home: string;
  blocked: boolean;
  unavailable: boolean;
  memberships: WorkspaceMembership[];
  hospital: WorkspaceHospital | null;
};
