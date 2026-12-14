// datetime-local values are minute precision, so the selected minute
// can begin up to 60 seconds before Date.now().
const SLOT_GRACE_MS = 60_000;

export function isUpcomingSlot(value: Date, now: number) {
  const time = value.getTime();
  return Number.isFinite(time) && time > now - SLOT_GRACE_MS;
}
