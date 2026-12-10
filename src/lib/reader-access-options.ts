export const READER_VERIFY_MODES = [
  { value: "fpOrCard", label: "Fingerprint or card" },
  { value: "card", label: "Card only" },
  { value: "fp", label: "Fingerprint only" },
  { value: "cardAndPw", label: "Card and password" },
  { value: "fpAndCard", label: "Fingerprint and card" },
  { value: "fpAndPw", label: "Fingerprint and password" },
  { value: "fpAndCardAndPw", label: "Fingerprint, card and password" },
  { value: "cardOrFpOrPw", label: "Card, fingerprint or password" },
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
