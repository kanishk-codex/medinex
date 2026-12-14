import { soapFields, type SoapNote } from "./soap.ts";

export function isAllowedOllamaUrl(value: string, allowRemote: boolean) {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.username || url.password || (url.protocol !== "http:" && url.protocol !== "https:")) {
    return false;
  }

  if (allowRemote) return true;

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export function readSoapPayload(payload: unknown): { ok: true; soap: SoapNote } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "The model returned a draft that could not be read. Try again." };
  }

  const result = payload as { response?: unknown; done_reason?: unknown };

  if (result.done_reason === "length") {
    return { ok: false, error: "The draft was cut short. Shorten the transcript and try again." };
  }

  if (typeof result.response !== "string" || !result.response.trim()) {
    return { ok: false, error: "The model returned a draft that could not be read. Try again." };
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(result.response);
  } catch {
    return { ok: false, error: "The model returned a draft that could not be read. Try again." };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "The model returned a draft that could not be read. Try again." };
  }

  const record = parsed as Record<string, unknown>;
  const soap = {} as SoapNote;

  for (const field of soapFields) {
    const value = record[field.key];

    if (typeof value !== "string" || !value.trim() || value.length > 10000) {
      return { ok: false, error: "The model returned an incomplete draft. Try again." };
    }

    soap[field.key] = value.trim();
  }

  return { ok: true, soap };
}

export function ollamaTransportMessage(error: unknown) {
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return "The model took too long to respond. Try again.";
  }

  return "AI generation failed. Check that Ollama is running.";
}
