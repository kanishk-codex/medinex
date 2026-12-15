export type LimitedText =
  | { ok: true; text: string }
  | { ok: false; reason: "empty" | "too_large" | "unreadable" };

function concatBytes(chunks: Uint8Array[]) {
  const out = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0));
  let offset = 0;

  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return out;
}

export async function readLimitedText(
  request: Request,
  maxBytes: number,
): Promise<LimitedText> {
  const declared = Number(request.headers.get("content-length"));

  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, reason: "too_large" };
  }

  if (!request.body) return { ok: false, reason: "empty" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;

      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too_large" };
      }

      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "unreadable" };
  }

  if (total === 0) return { ok: false, reason: "empty" };

  return {
    ok: true,
    text: new TextDecoder("utf-8", { fatal: false }).decode(concatBytes(chunks)),
  };
}
