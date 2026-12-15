import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

function errorCode(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return "";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : "";
}

// Serializes local AI work across processes on this machine.
// A crashed holder is replaced after staleMs. This does not coordinate separate hosts.
export async function acquireFileLock(
  name: string,
  staleMs: number,
  directory = tmpdir(),
): Promise<(() => Promise<void>) | null> {
  if (!/^[a-z0-9-]{1,40}$/.test(name)) {
    throw new Error("Invalid lock name");
  }

  const folder = path.join(directory, `medinex-${name}.lock`);
  const marker = path.join(folder, "owner");
  const token = randomBytes(16).toString("hex");

  async function claim() {
    await mkdir(folder, { mode: 0o700 });

    try {
      await writeFile(marker, token, { encoding: "utf8", mode: 0o600, flag: "wx" });
    } catch (error) {
      await rm(folder, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }

    return async () => {
      const current = await readFile(marker, "utf8").catch(() => "");
      if (current === token) {
        await rm(folder, { recursive: true, force: true });
      }
    };
  }

  try {
    return await claim();
  } catch (error) {
    if (errorCode(error) !== "EEXIST") throw error;
  }

  try {
    const info = await stat(folder);
    if (Date.now() - info.mtimeMs <= staleMs) return null;
    await rm(folder, { recursive: true, force: true });
  } catch (error) {
    if (errorCode(error) !== "ENOENT") throw error;
  }

  try {
    return await claim();
  } catch (error) {
    if (errorCode(error) === "EEXIST") return null;
    throw error;
  }
}
