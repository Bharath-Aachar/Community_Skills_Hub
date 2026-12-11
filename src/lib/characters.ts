export type CharacterVariant = "female" | "male";

export const CHARACTER_COOKIE_NAME = "csh_character_variant";
export const CHARACTER_STORAGE_KEY = "csh_character_variant";
export const DEFAULT_CHARACTER_VARIANT: CharacterVariant = "female";

export interface CharacterOption {
  variant: CharacterVariant;
  label: string;
  shortLabel: string;
  accentLabel: string;
  imageSrc: string;
  alt: string;
  ringClass: string;
}

export const CHARACTER_OPTIONS: Record<CharacterVariant, CharacterOption> = {
  female: {
    variant: "female",
    label: "Female Companion",
    shortLabel: "Female",
    accentLabel: "Olive & Cream",
    imageSrc: "/characters/student-female.jpg",
    alt: "3D studio illustration of a female student working on a sleek silver laptop surrounded by cobalt blue shapes",
    ringClass: "ring-[#737B45]/40",
  },
  male: {
    variant: "male",
    label: "Male Companion",
    shortLabel: "Male",
    accentLabel: "Cobalt & Olive",
    imageSrc: "/characters/student-male.jpg",
    alt: "3D studio illustration of a male student working on a sleek silver laptop with cobalt blue sculptural accents",
    ringClass: "ring-[#173C91]/40",
  },
};

export const CHARACTER_LIST: readonly CharacterOption[] = [
  CHARACTER_OPTIONS.female,
  CHARACTER_OPTIONS.male,
];

/**
 * Validates any persisted character value strictly without inferring from names.
 */
export function parseCharacterVariant(raw: unknown): CharacterVariant | null {
  if (raw === "female" || raw === "male") {
    return raw;
  }
  return null;
}

export function resolveCharacterOption(raw?: unknown): CharacterOption {
  const variant = parseCharacterVariant(raw) ?? DEFAULT_CHARACTER_VARIANT;
  return CHARACTER_OPTIONS[variant];
}
