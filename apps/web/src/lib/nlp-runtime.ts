/** Shared NLP runtime used by both local desktop and server web modes.
 *
 * All work is client-side and in memory. No network, no telemetry, no models.
 * Every entry point respects the feature settings and a session generation so
 * results from a previous vault/lock state are discarded.
 */
import { analyseSentiment } from './sentiment.js';
import { bm25Search, type Bm25Entry } from './bm25.js';
import { tfIdfSearch, type TfIdfEntry } from './tfidf.js';
import { tagSuggestions as rakeTagSuggestions } from './rake.js';
import { summarize } from './textrank.js';
import { detectLanguage } from './language.js';
import { extractTokens } from './text-processing.js';
import { checkSpelling, getSuggestions } from './spell-check.js';
import { isNlpEnabled, nlpGeneration, type NlpFeature } from './nlp-settings.js';

/** A journal-like record accepted by ranking functions. */
export interface NlpEntry {
  id: string;
  title?: string;
  content?: string;
  date?: string;
  kind?: string;
}

/** Only ordinary journal entries are eligible: no trash/capsules/collections. */
export function isEligibleEntry(entry: NlpEntry): boolean {
  if (!entry || !entry.id) return false;
  if (entry.kind && entry.kind !== 'entry' && entry.kind !== 'draft') return false;
  return Boolean(entry.content && entry.content.trim().length > 0);
}

/** A language gate. Returns 'unknown' when uncertain; never claims
 * Hindi/Marathi differentiation from Devanagari alone. */
export function nlpLanguage(text: string): 'en' | 'unknown' {
  if (!text || !text.trim()) return 'unknown';
  const raw = detectLanguage(text);
  // Devanagari and CJK are detected heuristically; we do not claim to
  // understand them, so we mark them unsupported rather than guessing.
  if (raw === 'hi' || raw === 'mr' || raw === 'zh' || raw === 'ja' || raw === 'ko') return 'unknown';
  // The heuristics cannot reliably distinguish es/fr/de from accented Latin.
  if (raw !== 'en') return 'unknown';
  // Only ASCII-Latin English text is safe for the English-only algorithms.
  const nonAscii = Array.from(text).some((char) => (char.codePointAt(0) ?? 0) > 127);
  return nonAscii ? 'unknown' : 'en';
}

/** Result object carrying the generation it was produced under. */
export interface NlpResult<T> {
  generation: number;
  value: T;
}

/** Wrap a value with the current session generation. */
export function withGeneration<T>(value: T): NlpResult<T> {
  return { generation: nlpGeneration(), value };
}

/** True when a result belongs to the current (unlocked, same-vault) session. */
export function isFresh(result: { generation: number }): boolean {
  return result.generation === nlpGeneration();
}

/** Ensure a feature is enabled before running. Returns null when disabled. */
function gate<T>(feature: NlpFeature, run: () => T): NlpResult<T> | null {
  if (!isNlpEnabled(feature)) return null;
  return withGeneration(run());
}

/** A spelling issue with exact offsets into the supplied plain text. */
export interface SpellingIssue {
  word: string;
  from: number;
  to: number;
  suggestions: string[];
}

/** Find misspelled words across a whole text, with offsets for precise replacement. */
export function spellingIssues(text: string): SpellingIssue[] {
  if (!text) return [];
  const issues: SpellingIssue[] = [];
  const pattern = /[\p{L}][\p{L}\p{N}'’-]*/gu;
  for (const match of text.matchAll(pattern)) {
    const word = match[0];
    if (!word || word.length < 2) continue;
    if (checkSpelling(word)) continue;
    issues.push({
      word,
      from: match.index ?? 0,
      to: (match.index ?? 0) + word.length,
      suggestions: getSuggestions(word),
    });
  }
  return issues;
}

/** Language compatibility result for display. Never guesses uncertain scripts. */
export interface LanguageResult {
  language: string;
  englishToolsAvailable: boolean;
  note: string;
}
export function languageCompatibility(text: string): NlpResult<LanguageResult> | null {
  return gate('language', () => {
    const language = nlpLanguage(text);
    return {
      language: language === 'en' ? 'English' : 'Unknown / unsupported',
      englishToolsAvailable: language === 'en',
      note: language === 'en'
        ? 'English detected. Spelling and tone may be used if you enabled them.'
        : 'Language could not be confidently identified as English. English-only spelling and tone were not applied; no Hindi/Marathi or Chinese/Japanese distinction is claimed.',
    };
  });
}

/** Emotional tone analysis. Disabled unless enabled AND language is English.
 * Returns uncertainty and limitation notes; never a diagnosis. */
export interface ToneResult {
  classification: 'positive' | 'neutral' | 'negative';
  compound: number;
  supported: boolean;
  note: string;
}
export function emotionalTone(text: string): NlpResult<ToneResult> | null {
  return gate('sentiment', () => {
    const language = nlpLanguage(text);
    if (language !== 'en') {
      return {
        classification: 'neutral',
        compound: 0,
        supported: false,
        note: 'Tone analysis is English-only and could not confidently identify English. No analysis was performed.',
      };
    }
    const result = analyseSentiment(text);
    return {
      classification: result.classification,
      compound: result.compound,
      supported: true,
      note: 'A rough, lexical estimate from word choices only. It is not a diagnosis, judgement or measure of you, and may be wrong about sarcasm, mixed feelings or unfamiliar words.',
    };
  });
}

/** On-demand extractive summary. The original text is never modified. */
export function entrySummary(text: string, sentences: number = 3): NlpResult<string> | null {
  return gate('summaries', () => summarize(text, sentences));
}

/** RAKE tag suggestions from actual content, excluding existing/duplicate tags. */
export function suggestedTags(content: string, existingTags: string[], limit: number = 5): NlpResult<string[]> | null {
  return gate('tags', () => {
    const existing = new Set(existingTags.map((tag) => tag.trim().toLowerCase()).filter(Boolean));
    const out: string[] = [];
    for (const candidate of rakeTagSuggestions(content, limit + existing.size + 5)) {
      const normalised = candidate.trim().toLowerCase();
      if (!normalised || existing.has(normalised) || out.includes(normalised)) continue;
      out.push(normalised);
      if (out.length >= limit) break;
    }
    return out;
  });
}

/** Vault-scoped in-memory ranking index. Holds only decrypted text while unlocked.
 * Documents are tokenized once at construction and reused by every search so
 * repeated queries over large collections never re-tokenize the whole vault.
 */
export class RankingIndex {
  private readonly entries: NlpEntry[];
  private readonly tokens: Map<string, string[]>;
  readonly generation: number;

  constructor(entries: NlpEntry[]) {
    this.entries = entries.filter(isEligibleEntry);
    this.tokens = new Map();
    for (const entry of this.entries) {
      this.tokens.set(entry.id, extractTokens(entry.content ?? '').map((token) => token.toLowerCase()));
    }
    this.generation = nlpGeneration();
  }

  /** Aligned token arrays for a subset of entries (order preserved). */
  private tokensFor(entries: NlpEntry[]): string[][] {
    return entries.map((entry) => this.tokens.get(entry.id) ?? []);
  }

  /** BM25 relevance-ranked search. Empty queries return no results. */
  rankedSearch(query: string, limit: number = 10): NlpResult<Array<{ id: string; score: number; snippet: string }>> | null {
    if (!isNlpEnabled('search')) return null;
    if (!query || !query.trim()) return withGeneration([]);
    const asBm25: Bm25Entry[] = this.entries.map((entry) => ({
      id: entry.id, title: entry.title, content: entry.content, date: entry.date,
    }));
    return withGeneration(bm25Search(query, asBm25, undefined, undefined, this.tokensFor(this.entries)).slice(0, limit));
  }

  /** TF-IDF related memories, excluding the current entry. */
  relatedMemories(currentId: string, limit: number = 5): NlpResult<Array<{ id: string; score: number; snippet: string }>> | null {
    if (!isNlpEnabled('related')) return null;
    const candidates = this.entries.filter((entry) => entry.id !== currentId);
    if (candidates.length === 0) return withGeneration([]);
    const asTfIdf: TfIdfEntry[] = candidates.map((entry) => ({
      id: entry.id, title: entry.title, content: entry.content, date: entry.date,
    }));
    const source = this.entries.find((entry) => entry.id === currentId);
    const query = [source?.title, source?.content].filter(Boolean).join(' ');
    if (!query.trim()) return withGeneration([]);
    return withGeneration(tfIdfSearch(query, asTfIdf, limit, this.tokensFor(candidates)));
  }

  /** Number of indexed entries (for diagnostics/benchmarks). */
  get size(): number { return this.entries.length; }
}
