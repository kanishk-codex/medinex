type SecurityHeader = { key: string; value: string };

function connectSources(supabaseUrl: string | undefined) {
  const sources = new Set(["'self'", "https://*.supabase.co", "wss://*.supabase.co"]);
  const raw = supabaseUrl?.trim();

  if (!raw) return sources;

  try {
    const url = new URL(raw);

    if (url.protocol !== "https:" && url.protocol !== "http:") return sources;

    sources.add(url.origin);
    sources.add(`${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`);
  } catch {
    // An unusable project URL still leaves the hosted Supabase wildcard in place.
  }

  return sources;
}

export function securityHeaders(options: {
  supabaseUrl?: string;
  development: boolean;
}): SecurityHeader[] {
  const script = options.development
    ? "'self' 'unsafe-inline' 'unsafe-eval'"
    : "'self' 'unsafe-inline'";

  const policy = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src ${script}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    `connect-src ${[...connectSources(options.supabaseUrl)].join(" ")}`,
  ].join("; ");

  return [
    { key: "Content-Security-Policy", value: policy },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
  ];
}
