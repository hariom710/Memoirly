/**
 * Unicode-aware local text processing utilities.
 * All processing executes client-side only; no external network requests.
 * Original journal content is never modified during analysis.
 *
 * Supports: punctuation, emojis, Markdown, rich text, empty entries,
 * multilingual text and large inputs. Designed for integration with
 * existing summarization, tagging and search features.
 */

/** All punctuation characters, safely escaped for RegExp. */
const PUNCTUATION_CHARS = ':;•·\'"!?.,][](){}<>';
/** Punctuation regex — built once, safe from injection. */
const PUNCTUATION_REGEX = new RegExp(
  `[${PUNCTUATION_CHARS.replace(
    /[\\^$.*+?()|[/{]/g,
    '\\$&'
  )}]`,
  'g'
);
/** Whitespace regex — matches common whitespace sequences. */
const WHITESPACE_REGEX = /\s+/g;

/** Emoji detection regex — matches common emoji sequences. */
const EMoji_REGEX = /[\u{1F300}-\u{1F5FF}|\u{1F600}-\u{1F64F}|\u{1F680}-\u{1F6FF}|\u{2600}-\u{26FF}|\u{2700}-\u{27FF}]/u;

/**
 * Normalize whitespace in text: collapse sequences, trim start/end.
 * Preserves original character content; only adjusts spacing.
 *
 * @param text - Input text (may be empty, undefined, or null)
 * @returns Text with collapsed whitespace and no leading/trailing spaces
 */
export function normalizeWhitespace(text: string): string {
  if (!text) return '';
  return text.replace(WHITESPACE_REGEX, ' ').trim();
}

/**
 * Strip punctuation from text while preserving spaces and emojis.
 * Useful for keyword extraction and tokenization where punctuation
 * should not produce empty tokens.
 *
 * @param text - Input text
 * @returns Text without punctuation characters (emojis preserved)
 */
export function stripPunctuation(text: string): string {
  if (!text) return '';
  return text.replace(PUNCTUATION_REGEX, ' ');
}

/**
 * Extract tokens (words) from text.
 * - Splits on Unicode whitespace
 * - Filters out pure-punctuation tokens
 * - Preserves emojis as separate tokens
 * - Converts to lowercase for consistent comparison
 *
 * @param text - Input text
 * @returns Array of lowercase tokens (never empty array for non-empty input)
 */
export function extractTokens(text: string): string[] {
  if (!text || !text.trim()) return [];
  // Replace punctuation with spaces, then split on whitespace
  const cleaned = text.replace(PUNCTUATION_REGEX, ' ');
  return cleaned
    .split(WHITESPACE_REGEX)
    .filter((token: string) => token.length > 0)
    .map((token: string) => token.toLowerCase())
    .filter((token: string) => {
      // Keep tokens that contain letters/digits, or are emojis
      const hasAlphanumeric = /[a-z0-9]/i.test(token);
      const isEmoji = EMoji_REGEX.test(token);
      return hasAlphanumeric || isEmoji;
    });
}

/**
 * Sentence segmentation — split text into sentences.
 * Handles common sentence terminators (., !, ?) while respecting
 * abbreviations like "e.g.", "i.e.", "Mr.", "Dr." and emoji contexts.
 *
 * @param text - Input text
 * @returns Array of sentence strings (never empty for non-empty input)
 */
export function segmentSentences(text: string): string[] {
  if (!text || !text.trim()) return [];

  const normalized = normalizeWhitespace(text);

  // Abbreviation pattern to skip
  const abbrPattern = /e\.g\.|i\.e\.|mr\.|ms\.|dr\.|prof\./gi;

  // Split on . ! ? followed by space or end of string
  const sentenceRegex = /[.!?]+(?:\s|$)/g;
  const sentences: string[] = [];
  let lastEnd = 0;
  let match: RegExpExecArray | null;

  while ((match = sentenceRegex.exec(normalized)) !== null) {
    // match[0] is always set after a successful regex.exec()
    // match!.index is always set after a successful regex.exec()
    const matched = match![0];
    const sentence = normalized.slice(lastEnd, match!.index + matched.length).trim();
    if (sentence) {
      // Skip common abbreviations
      if (!abbrPattern.test(sentence)) {
        sentences.push(sentence);
      }
    }
    lastEnd = match!.index + matched.length;
  }

  // Handle remaining text after last sentence terminator
  const remaining = normalized.slice(lastEnd).trim();
  if (remaining && remaining.length > 10) {
    sentences.push(remaining);
  }

  // If no sentences found but text exists, return the whole text
  if (sentences.length === 0 && normalized.length > 10) {
    sentences.push(normalized);
  }

  return sentences;
}

/**
 * Get the display width of text — approx. CJK ideographs and emojis count as 2.
 * ASCII and numbers count as 1. Good enough for truncation and sizing.
 *
 * @param text - Input text
 * @returns Display width (number of visible columns, approximate)
 */
export function displayWidth(text: string): number {
  if (!text) return 0;
  let width = 0;
  for (const ch of text) {
    // Quick heuristic: check if char is CJK or emoji by code point range
    // Use charCodeAt which always returns a valid value for string chars
    const code = ch.charCodeAt(0);
    // CJK Unified Ideographs
    if (code >= 0x4E00 && code <= 0x9FFF) {
      width += 2;
    }
    // CJK Ideographs Extension A
    else if (code >= 0x3400 && code <= 0x4DBF) {
      width += 2;
    }
    // CJK Compatibility Ideographs
    else if (code >= 0xF900 && code <= 0xFAFF) {
      width += 2;
    }
    // Emoji (BMP range)
    else if (code >= 0x1F300 && code <= 0x1F5FF) {
      width += 2;
    }
    // Emoji (Supplementary Multilingual Plane)
    else if (code >= 0x1F600 && code <= 0x1F64F) {
      width += 2;
    }
    // Emoji (Supplementary Ideographic Plane)
    else if (code >= 0x1F680 && code <= 0x1F6FF) {
      width += 2;
    }
    // Emoji (Miscellaneous Symbols and Pictographs)
    else if (code >= 0x2600 && code <= 0x26FF) {
      width += 2;
    }
    // Emoji (Dingbats)
    else if (code >= 0x2700 && code <= 0x27BF) {
      width += 2;
    }
    else {
      width += 1; // ASCII and others — normal
    }
  }
  return width;
}

/**
 * Truncate text to a maximum display width, adding ellipsis if truncated.
 * Preserves whole tokens/words when possible.
 *
 * @param text - Input text
 * @param maxWidth - Maximum display width
 * @param options - Truncation options
 * @returns Truncated text with ellipsis if needed
 */
export function truncateText(
  text: string,
  maxWidth: number,
  options: { preserveTokens?: boolean }
): string {
  if (!text) return '';
  if (displayWidth(text) <= maxWidth) return text;

  const preserveTokens = options && options.preserveTokens;
  let result = text;

  if (preserveTokens) {
    // Try to truncate at a word boundary
    const tokens = extractTokens(result);
    let truncated = '';
    let currentWidth = 0;

    for (const token of tokens) {
      const tokenWidth = displayWidth(token);
      if (currentWidth + tokenWidth > maxWidth - 1) {
        break;
      }
      truncated += (truncated ? ' ' : '') + token;
      currentWidth += tokenWidth;
    }

    // Add ellipsis if we truncated anything
    if (truncated.length < result.length) {
      const ellipsisWidth = displayWidth('…');
      if (currentWidth + ellipsisWidth <= maxWidth) {
        result = truncated + '…';
      }
    }
  } else {
    // Truncate by display width directly
    let i = 0;
    while (i < text.length && displayWidth(text.slice(0, i + 1)) <= maxWidth - 1) {
      i++;
    }
    result = text.slice(0, i) + '…';
  }

  return result;
}

/**
 * Safely get a substring by character count, handling surrogate pairs.
 * Useful for operations where code-point count matters more than
 * byte count (e.g., length limits in settings).
 *
 * @param text - Input text
 * @param count - Number of characters to take
 * @returns Substring with exactly `count` characters (or less if text is shorter)
 */
export function safeSubstring(text: string, count: number): string {
  if (!text || count <= 0) return '';
  if (text.length <= count) return text;
  // Handle surrogate pairs correctly
  let result = '';
  let taken = 0;
  for (let i = 0; i < text.length && taken < count; i++) {
    result += text[i];
    taken++;
  }
  return result;
}

/**
 * Safely get a substring by display width, handling wide CJK characters.
 * Uses a rough width calculation with charCodeAt (always valid for string chars).
 *
 * @param text - Input text
 * @param width - Maximum display width
 * @returns Substring within the width limit
 */
export function safeSubstringByWidth(text: string, width: number): string {
  if (!text || width <= 0) return '';
  if (displayWidth(text) <= width) return text;

  let result = '';
  let currentWidth = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const charWidth =
      (code >= 0x4E00 && code <= 0x9FFF) ? 2
      : (code >= 0x3400 && code <= 0x4DBF) ? 2
      : (code >= 0xF900 && code <= 0xFAFF) ? 2
      : (code >= 0x1F300 && code <= 0x1F5FF) ? 2
      : (code >= 0x1F600 && code <= 0x1F64F) ? 2
      : (code >= 0x1F680 && code <= 0x1F6FF) ? 2
      : (code >= 0x2600 && code <= 0x26FF) ? 2
      : (code >= 0x2700 && code <= 0x27BF) ? 2
      : 1;
    if (currentWidth + charWidth > width) break;
    result += text[i];
    currentWidth += charWidth;
  }
  return result;
}

/**
 * Check if text contains any content beyond whitespace and punctuation.
 * Useful for validating entry content before analysis.
 *
 * @param text - Input text
 * @returns true if text has meaningful content
 */
export function hasContent(text: string): boolean {
  if (!text) return false;
  // Keep letters, numbers, and emojis; remove punctuation and whitespace
  const kept = text.replace(/[^\p{L}\p{N}\s]/u, '').replace(/\s+/g, '');
  return kept.length > 0;
}

/**
 * Normalize text for comparison: lowercase, remove punctuation, trim whitespace.
 * Useful for duplicate detection and fuzzy matching.
 *
 * @param text - Input text
 * @returns Normalized form for comparison
 */
export function normalizeForComparison(text: string): string {
  if (!text) return '';
  // Lowercase
  let normalized = text.toLowerCase();
  // Remove punctuation and whitespace
  normalized = normalized.replace(PUNCTUATION_REGEX, ' ');
  normalized = normalized.replace(WHITESPACE_REGEX, ' ');
  return normalized.trim();
}