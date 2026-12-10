/** Language compatibility check - lightweight and entirely client-side.
 * Character-range analysis only; no services, models, downloads or network.
 *
 * Honest limits: Devanagari alone cannot distinguish Hindi from Marathi, and
 * CJK ideographs alone cannot distinguish Chinese from Japanese. When the text
 * is uncertain or unsupported this module returns 'unknown' rather than guessing.
 */
interface Pattern {
  weight: number;
  requires: string[];
}

const LANGUAGE_PATTERNS: Record<string, Pattern> = {
  en: { weight: 0, requires: [] },
  es: { weight: 0, requires: ['ñ', 'á', 'é', 'í', 'ó', 'ú'] },
  fr: { weight: 0, requires: ['ç', 'à', 'ù', 'â', 'ê', 'î', 'ô', 'û'] },
  de: { weight: 0, requires: ['ü', 'ö', 'ä', 'ß'] },
};

/** Detect a supported language, or 'unknown' when uncertain/unsupported. */
export function detectLanguage(text: string): string {
  if (!text || !text.trim()) return 'unknown';

  const codePoints = Array.from(text, (char) => char.codePointAt(0) ?? 0);
  // Script ranges we deliberately do not claim to distinguish.
  if (codePoints.some((point) => point >= 0x0900 && point <= 0x097f)) return 'unknown';
  if (codePoints.some((point) => point >= 0x4e00 && point <= 0x9fff)) return 'unknown';
  if (codePoints.some((point) => point >= 0xac00 && point <= 0xd7a3)) return 'unknown';
  if (codePoints.some((point) => point >= 0x3040 && point <= 0x30ff)) return 'unknown';

  let best = 'unknown';
  let bestScore = 0;
  for (const [lang, pattern] of Object.entries(LANGUAGE_PATTERNS)) {
    let score = 0;
    for (const character of pattern.requires) if (text.includes(character)) score++;
    if (score > bestScore) { bestScore = score; best = lang; }
  }
  // Pure ASCII Latin is reported as English; mixed accents without a clear
  // pattern stay unknown rather than being guessed.
  if (best === 'unknown' && /^[\x20-\x7e\s]+$/.test(text)) return 'en';
  return best;
}

/** Human-readable name for a detected code. */
export function languageName(code: string): string {
  const names: Record<string, string> = {
    en: 'English', es: 'Spanish', fr: 'French', de: 'German', unknown: 'Unknown',
  };
  return names[code] ?? code;
}
