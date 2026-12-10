/** VADER (Valence Aware Dictionary and sEntiment Reasoner) – lightweight
 * sentiment analysis entirely client-side.
 * No external files, no network requests, no model downloads.
 * Inline lexicon and rules only.
 */
import { extractTokens } from './text-processing';

/** Compound-score threshold for "positive" classification. */
const POSITIVE_THRESHOLD = 0.05;
/** Compound-score threshold for "negative" classification. */
const NEGATIVE_THRESHOLD = -0.05;

/** Lexicon of sentiment‑oriented words and their valence scores. */
const VADER_LEXICON: Record<string, number> = {
  // Strongly positive
  'absolutely': 3,
  'awesome': 3,
  'fantastic': 3,
  'great': 3,
  'perfect': 3,
  'wonderful': 3,
  'amazing': 3,
  'love': 3,
  'loved': 3,
  'loves': 3,
  'loving': 3,
  'best': 3,
  'greatest': 3,
  // Moderately positive
  'positive': 2,
  'sure': 2,
  'secure': 2,
  'confirm': 2,
  'confirmation': 2,
  'success': 2,
  'successful': 2,
  'win': 2,
  'winner': 2,
  'won': 2,
  // Slightly positive
  'mildly': 1,
  'slightly': 1,
  'somewhat': 1,
  'a bit': 1,
  'kind': 1,
  'nice': 1,
  'pleasant': 1,
  'enjoy': 1,
  'enjoyable': 1,
  // Slightly negative
  'sad': -1,
  'unhappy': -1,
  'down': -1,
  'blue': -1,
  'unfortunate': -1,
  'regret': -1,
  'regretted': -1,
  'regretting': -1,
  // Moderately negative
  'negative': -2,
  'problem': -2,
  'issues': -2,
  'concern': -2,
  'concerns': -2,
  'difficult': -2,
  'complaint': -2,
  'complained': -2,
  'complaining': -2,
  // Strongly negative
  'terrible': -3,
  'awful': -3,
  'horrible': -3,
  'hate': -3,
  'hated': -3,
  'hates': -3,
  'hating': -3,
  'worst': -3,
  'worse': -2,
};

/** Boost factor for caps lock emphasis (e.g., "I LOVE THIS"). */
const BOOST_FACTOR = 1.25;

/** Modifier factors for words that appear immediately before a sentiment word. */
const MODIFIER_MAP: Record<string, number> = {
  'very': 0.285,
  'extremely': 0.79,
  'highly': 0.57,
  'somewhat': 0.36,
  'significantly': 0.67,
  'barely': 0.16,
  'slightly': 0.16,
  'a bit': 0.16,
};

/** Check if a given word is a modifier key. */
function isModifier(word: string): boolean {
  return word in MODIFIER_MAP;
}

/** Get the modifier factor for a word. */
function getModifierFactor(word: string): number {
  const result = MODIFIER_MAP[word];
  return result !== undefined ? result : 1;
}

/** Check if a word is in ALL CAPS (potential emphasis marker). */
function isAllCaps(word: string): boolean {
  return word.length > 1 && word === word.toUpperCase();
}

/** Count the number of sentences. Used for normalising the compound score. */
function countSentences(text: string): number {
  if (!text?.trim()) return 1;
  const parts = text.split(/[.!?]+/);
  return Math.max(1, parts.length - 1);
}

/** Strip Twitter‑style emojis and emoticons, returning a sanitized text
 * string where each emoji is replaced by a space. This prevents double‑counting.
 * @param text - Input text
 * @returns Text with emojis replaced by spaces
 */
function stripEmojis(text: string): string {
  return text.replace(/[\u{1F300}-\u{1F5FF}|\u{1F600}-\u{1F64F}|\u{1F680}-\u{1F6FF}|\u{2600}-\u{26FF}|\u{2700}-\u{27FF}]/gu, ' ');
}

/** VADER sentiment analysis – entirely client-side, no network required. */
export function analyseSentiment(text: string): {
  compound: number;
  positive: number;
  negative: number;
  neutral: number;
  classification: 'positive' | 'neutral' | 'negative';
} {
  if (!text || !text.trim()) {
    return {
      compound: 0,
      positive: 0,
      negative: 0,
      neutral: 1,
      classification: 'neutral',
    };
  }

  // Strip emojis so they aren't double‑counted; count them separately
  const sanitized = stripEmojis(text);
  const tokens = extractTokens(sanitized);

  // Simple negation detector – flip sign if "not"/"no"/"never" precedes
  // a sentiment word. We track the last seen negation flag.
  let negation = false;
  let score = 0;
  let positiveCount = 0;
  let negativeCount = 0;

  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i] as string;
    let baseScore = 0;

    // Check lexicon
    if (word in VADER_LEXICON) {
      baseScore = VADER_LEXICON[word] as number;
    }

    // Apply modifier if the previous word is a known modifier
    let modifier = 1;
    if (i >= 1 && isModifier(tokens[i - 1] as string)) {
      modifier = getModifierFactor(tokens[i - 1] as string);
    }

    // Apply caps lock boost
    if (isAllCaps(word as string)) {
      modifier *= BOOST_FACTOR;
    }

    // Apply negation
    if (negation) {
      baseScore = -baseScore;
      negation = false; // reset after applying
    }

    // Check for negation words at current position
    if (word === 'not' || word === 'no' || word === 'never') {
      negation = true;
      continue; // skip adding score for the negation word itself
    }

    // Accumulate
    if (baseScore > 0) {
      positiveCount++;
      score += baseScore * modifier;
    } else if (baseScore < 0) {
      negativeCount++;
      score += baseScore * modifier;
    }
  }

  // Normalise by number of sentences
  const sentenceCount = countSentences(text);
  const compound = score / sentenceCount;

  // Clamp compound to [-1, 1]
  const compoundClamped = Math.max(-1, Math.min(1, compound));

  // Classification
  let classification: 'positive' | 'neutral' | 'negative';
  if (compoundClamped >= POSITIVE_THRESHOLD) {
    classification = 'positive';
  } else if (compoundClamped <= NEGATIVE_THRESHOLD) {
    classification = 'negative';
  } else {
    classification = 'neutral';
  }

  // Approximate neutral count – if we saw positive and negative words,
  // neutral is whatever's left to make the counts sum sensibly
  const neutral = Math.max(0, 1 - positiveCount - negativeCount);

  return {
    compound: compoundClamped,
    positive: positiveCount > 0 ? positiveCount : 0,
    negative: negativeCount > 0 ? negativeCount : 0,
    neutral,
    classification,
  };
}

/** Quick sentiment check – returns just the classification.
 * Used when only a rough sign is needed (e.g. UI toggle).
 * @param text - Input text
 * @returns 'positive' | 'neutral' | 'negative'
 */
export function sentimentClassify(text: string): 'positive' | 'neutral' | 'negative' {
  return analyseSentiment(text).classification;
}

/** Convenience: return true if the sentiment is positive. */
export function isPositive(text: string): boolean {
  return analyseSentiment(text).classification === 'positive';
}

/** Convenience: return true if the sentiment is negative. */
export function isNegative(text: string): boolean {
  return analyseSentiment(text).classification === 'negative';
}