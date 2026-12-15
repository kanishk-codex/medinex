// datetime-local values are minute precision, so the selected minute
// can begin up to 60 seconds before Date.now().
const SLOT_GRACE_MS = 60_000;

// Two calendar years, including a leap day.
export const MAX_SLOT_HORIZON_MS = 731 * 24 * 60 * 60 * 1000;

export function isUpcomingSlot(value: Date, now: number) {
  const time = value.getTime();
  return Number.isFinite(time) && time > now - SLOT_GRACE_MS;
}

export function isWithinHorizon(value: Date, now: number) {
  const time = value.getTime();
  return Number.isFinite(time) && time <= now + MAX_SLOT_HORIZON_MS;
}

export function toDateTimeLocalValue(value: Date) {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
}
