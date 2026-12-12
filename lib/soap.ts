export const soapFields = [
  {
    key: "subjective",
    letter: "S",
    label: "Subjective",
    description: "Patient-reported symptoms and history",
  },
  {
    key: "objective",
    letter: "O",
    label: "Objective",
    description: "Clinical observations and examination findings",
  },
  {
    key: "assessment",
    letter: "A",
    label: "Assessment",
    description: "Clinician's assessment and impressions",
  },
  {
    key: "plan",
    letter: "P",
    label: "Plan",
    description: "Care plan and follow-up instructions",
  },
] as const;

export type SoapNote = Record<(typeof soapFields)[number]["key"], string>;

export const MIN_TRANSCRIPT_LENGTH = 20;
export const MAX_TRANSCRIPT_LENGTH = 6000;
export const AI_NOTE_SOURCE = "AI Assisted";
