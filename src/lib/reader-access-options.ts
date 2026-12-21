/** Lets the employee use any ONE enrolled credential: card, fingerprint, or password/PIN. */
export const DEFAULT_READER_VERIFY_MODE = "cardOrFpOrPw";

// "And" modes require every listed credential at the same time; the reader
// answers "Authentication failed" when only one is presented.
export const READER_VERIFY_MODES = [
  { value: "cardOrFpOrPw", label: "Any one: card, fingerprint or password/PIN (recommended)" },
  { value: "fpOrCard", label: "Any one: fingerprint or card" },
  { value: "fp", label: "Fingerprint only" },
  { value: "card", label: "Card only" },
  { value: "fpAndPw", label: "Fingerprint AND password (both required)" },
  { value: "fpAndCard", label: "Fingerprint AND card (both required)" },
  { value: "cardAndPw", label: "Card AND password (both required)" },
  { value: "fpAndCardAndPw", label: "Fingerprint AND card AND password (all required)" },
] as const;

export const READER_CREDENTIALS_BY_MODE: Readonly<Record<string, readonly ("Fingerprint" | "Card" | "Password")[]>> = {
  fpOrCard: ["Fingerprint", "Card"],
  card: ["Card"],
  fp: ["Fingerprint"],
  cardAndPw: ["Card", "Password"],
  fpAndCard: ["Fingerprint", "Card"],
  fpAndPw: ["Fingerprint", "Password"],
  fpAndCardAndPw: ["Fingerprint", "Card", "Password"],
  cardOrFpOrPw: ["Card", "Fingerprint", "Password"],
};

export const READER_FINGERS = ["Left", "Right"].flatMap((hand, side) =>
  ["Thumb", "Index", "Middle", "Ring", "Little"].map((finger, index) => ({
    value: String(side * 5 + index + 1),
    label: `${hand} ${finger.toLowerCase()}`,
  })),
);
