import assert from "node:assert/strict";
import test from "node:test";
import { isCurrentSection } from "../lib/nav.ts";
import { isUpcomingSlot } from "../lib/schedule.ts";
import { isMissingBinary, resolveTool } from "../lib/tools.ts";

test("sidebar stays on the section for nested patient routes", () => {
  assert.equal(isCurrentSection("/", "/"), true);
  assert.equal(isCurrentSection("/patients", "/"), false);
  assert.equal(isCurrentSection("/patients", "/patients"), true);
  assert.equal(isCurrentSection("/patients/abc", "/patients"), true);
  assert.equal(isCurrentSection("/patients-archive", "/patients"), false);
  assert.equal(isCurrentSection("/records", "/patients"), false);
});

test("minute-precision appointments accept the current minute and reject the previous one", () => {
  const now = Date.parse("2026-12-14T19:00:30.000Z");
  assert.equal(isUpcomingSlot(new Date("2026-12-14T19:00:00.000Z"), now), true);
  assert.equal(isUpcomingSlot(new Date("2026-12-14T19:01:00.000Z"), now), true);
  assert.equal(isUpcomingSlot(new Date("2026-12-14T18:59:00.000Z"), now), false);
  assert.equal(isUpcomingSlot(new Date("not-a-date"), now), false);
});

test("local tools prefer an override, then a present binary, then PATH", () => {
  assert.equal(resolveTool("  /custom/ffmpeg  ", "/opt/homebrew/bin/ffmpeg", "ffmpeg", () => false), "/custom/ffmpeg");
  assert.equal(resolveTool(undefined, "/opt/homebrew/bin/ffmpeg", "ffmpeg", () => true), "/opt/homebrew/bin/ffmpeg");
  assert.equal(resolveTool("", "/opt/homebrew/bin/ffmpeg", "ffmpeg", () => false), "ffmpeg");
  assert.equal(isMissingBinary(Object.assign(new Error("spawn"), { code: "ENOENT" })), true);
  assert.equal(isMissingBinary(Object.assign(new Error("fail"), { code: 1 })), false);
});
