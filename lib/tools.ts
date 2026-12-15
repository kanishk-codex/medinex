import { accessSync, constants } from "node:fs";

function fileIsExecutable(filePath: string) {
  try {
    accessSync(filePath, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolveTool(
  envValue: string | undefined,
  preferredPath: string,
  pathCommand: string,
  canExecute: (filePath: string) => boolean = fileIsExecutable,
) {
  const override = envValue?.trim();
  if (override) return override;
  if (canExecute(preferredPath)) return preferredPath;
  return pathCommand;
}

export function isMissingBinary(error: unknown) {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT",
  );
}
