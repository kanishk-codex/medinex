import { isUuid } from "./ids.ts";
import { isUpcomingSlot, isWithinHorizon } from "./schedule.ts";

export const appointmentStatuses = [
  "Scheduled",
  "Checked In",
  "In Progress",
  "Completed",
  "Cancelled",
  "No Show",
] as const;

export type AppointmentStatus = (typeof appointmentStatuses)[number];

export const APPOINTMENT_FIELDS = `
  id,
  patient_id,
  appointment_at,
  reason,
  status,
  created_at,
  patients(full_name)
`;

export const APPOINTMENT_JSON_LIMIT = 16_000;

const openStatuses: AppointmentStatus[] = ["Scheduled", "Checked In", "In Progress"];

export function isOpenStatus(status: string): status is AppointmentStatus {
  return openStatuses.includes(status as AppointmentStatus);
}

export function validateAppointmentTime(value: unknown, now: number) {
  const date = typeof value === "string" ? new Date(value) : new Date(NaN);

  if (!Number.isFinite(date.getTime())) {
    return { ok: false as const, error: "Invalid appointment information" };
  }

  if (!isUpcomingSlot(date, now)) {
    return { ok: false as const, error: "Choose a future date and time." };
  }

  if (!isWithinHorizon(date, now)) {
    return { ok: false as const, error: "Choose a time within the next two years." };
  }

  return { ok: true as const, iso: date.toISOString() };
}

function cleanReason(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function parseAppointmentCreate(body: unknown, now: number) {
  if (!body || typeof body !== "object") {
    return { ok: false as const, error: "Invalid appointment information" };
  }

  const record = body as Record<string, unknown>;
  const patient_id = record.patient_id;
  const reason = cleanReason(record.reason);
  const time = validateAppointmentTime(record.appointment_at, now);

  if (!isUuid(patient_id) || reason.length < 2 || reason.length > 500) {
    return { ok: false as const, error: "Invalid appointment information" };
  }

  if (!time.ok) return time;

  return {
    ok: true as const,
    value: { patient_id, reason, appointment_at: time.iso },
  };
}

export function parseAppointmentPatch(body: unknown, now: number) {
  if (!body || typeof body !== "object") {
    return { ok: false as const, error: "Invalid appointment information" };
  }

  const record = body as Record<string, unknown>;
  const hasStatus = record.status !== undefined;
  const hasTime = record.appointment_at !== undefined;
  const hasReason = record.reason !== undefined;

  if (!hasStatus && !hasTime && !hasReason) {
    return { ok: false as const, error: "Invalid appointment information" };
  }

  const update: {
    status?: AppointmentStatus;
    appointment_at?: string;
    reason?: string;
  } = {};

  if (hasStatus) {
    if (typeof record.status !== "string" || !appointmentStatuses.includes(record.status as AppointmentStatus)) {
      return { ok: false as const, error: "Invalid appointment status" };
    }

    update.status = record.status as AppointmentStatus;
  }

  if (hasTime) {
    const time = validateAppointmentTime(record.appointment_at, now);
    if (!time.ok) return time;
    update.appointment_at = time.iso;
  }

  if (hasReason) {
    const reason = cleanReason(record.reason);

    if (reason.length < 2 || reason.length > 500) {
      return { ok: false as const, error: "Invalid appointment information" };
    }

    update.reason = reason;
  }

  return { ok: true as const, update };
}
