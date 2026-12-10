/** TF-IDF - Term Frequency-Inverse Document Frequency, entirely client-side.
 * Computes term importance across a collection of journal entries for
 * "related memories" / similarity lookup. No external services, no
 * embeddings, no AI runtime.
 *
 * Implementation note: document frequencies are computed ONCE per search
 * (not once per document) so large collections stay fast and memory-bounded.
 */
import { extractTokens } from './text-processing';

export interface TfIdfEntry {
  id: string;
  title?: string;
  content?: string;
  date?: string;
}

/** Inverse document frequency (always non-negative). */
function idf(df: number, N: number): number {
  if (df === 0) return 0;
  return Math.log(1 + (N - df + 0.5) / (df + 0.5));
}

/** Cosine similarity between two sparse weight maps. */
function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const v of a.values()) normA += v * v;
  for (const v of b.values()) normB += v * v;
  if (normA === 0 || normB === 0) return 0;
  for (const [key, value] of a) {
    const other = b.get(key);
    if (other !== undefined) dot += value * other;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Build a short snippet around the best query-term match. */
function snippet(content: string, queryTerms: ReadonlySet<string>): string {
  if (!content) return '';
  const lower = content.toLowerCase();
  const width = 50;
  let bestStart = 0;
  let bestCount = -1;
  const step = 10;
  for (let start = 0; start < content.length; start += step) {
    const window = lower.slice(start, start + width);
    let count = 0;
    for (const term of queryTerms) if (window.includes(term)) count++;
    if (count > bestCount) { bestCount = count; bestStart = start; }
  }
  const end = Math.min(bestStart + width, content.length);
  return content.slice(bestStart, end) + (end < content.length ? '...' : '');
}

/** TF-IDF related memories search. */
export function tfIdfSearch(
  query: string,
  entries: TfIdfEntry[],
  numResults: number = 5,
  pretokenized?: string[][],
): Array<{ id: string; score: number; snippet: string }> {
  if (!query || !query.trim() || entries.length === 0) return [];

  const N = entries.length;
  const docTokens: string[][] = pretokenized ?? entries.map((entry) =>
    extractTokens(entry.content ?? '').map((token) => token.toLowerCase()),
  );

  // One pass over the collection builds both term frequencies and document frequencies.
  const termFrequency: Array<Map<string, number>> = [];
  const documentFrequency = new Map<string, number>();
  for (const tokens of docTokens) {
    const counts = new Map<string, number>();
    for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
    termFrequency.push(counts);
    for (const term of counts.keys()) documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
  }

  const weightsFor = (counts: Map<string, number>, length: number): Map<string, number> => {
    const weights = new Map<string, number>();
    if (length === 0) return weights;
    for (const [term, count] of counts) {
      weights.set(term, (count / length) * idf(documentFrequency.get(term) ?? 0, N));
    }
    return weights;
  };

  const queryTokens = extractTokens(query).map((token) => token.toLowerCase());
  const queryUnique = new Set(queryTokens);
  const queryCounts = new Map<string, number>();
  for (const token of queryTokens) queryCounts.set(token, (queryCounts.get(token) ?? 0) + 1);
  const queryWeights = weightsFor(queryCounts, queryTokens.length);

  const ranked: Array<{ id: string; score: number; index: number }> = [];
  for (let index = 0; index < N; index++) {
    const entry = entries[index];
    if (!entry) continue;
    const docWeights = weightsFor(termFrequency[index] ?? new Map(), docTokens[index]?.length ?? 0);
    ranked.push({ id: entry.id, score: cosineSimilarity(queryWeights, docWeights), index });
  }
  ranked.sort((a, b) => b.score - a.score);

  const results: Array<{ id: string; score: number; snippet: string }> = [];
  for (let i = 0; i < Math.min(ranked.length, numResults); i++) {
    const item = ranked[i];
    if (!item) continue;
    const entry = entries[item.index];
    if (!entry) continue;
    results.push({ id: item.id, score: item.score, snippet: snippet(entry.content ?? '', queryUnique) });
  }
  return results;
}
