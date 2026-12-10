/** BM25 – Best Matching 25, relevance-ranked search entirely client-side.
 * Implements the BM25 ranking function using term frequency and inverse
 * document frequency (IDF) computed from a collection of journal entries.
 * No external services, no embeddings, no AI runtime.
 *
 * The BM25 score for a query q over document d is:
 *   score(q,d) = sum over terms t in q of:
 *     IDF(t) * (f(t,q) * (k1 + 1)) / (f(t,q) + k1 * (1 - b + b * |d|/avgdl))
 *
 * Where:
 *   - f(t,q) = term frequency of t in query q
 *   - |d| = document length (in tokens)
 *   - avgdl = average document length across the collection
 *   - k1 = term frequency saturation parameter (default 1.5)
 *   - b = length normalization parameter (default 0.75)
 */
import { extractTokens } from './text-processing';

/** BM25 parameters. */
const BM25_K1 = 1.5;
/** BM25 length normalization parameter. */
const BM25_B = 0.75;

/** Compute IDF for a term across a collection of documents. */
function idf(term: string, docs: string[][], N: number): number {
  // Count documents containing the term
  let df = 0;
  for (const doc of docs) {
    const tokens: string[] = doc;
    const hasTerm: boolean = tokens.some((t: string) => t.toLowerCase() === term.toLowerCase());
    if (hasTerm) df++;
  }
  // Okapi BM25 IDF (always non-negative): log(1 + (N - df + 0.5) / (df + 0.5))
  if (df === 0) return 0;
  return Math.log(1 + (N - df + 0.5) / (df + 0.5));
}

/** Tokenize a document into lowercased words. */
function tokenizeDoc(text: string): string[] {
  return extractTokens(text).map((t: string) => t.toLowerCase());
}

/** BM25 ranking over a collection of entries. */
export interface Bm25Entry {
  id: string;
  title?: string;
  content?: string;
  date?: string;
}

export function bm25Search(
  query: string,
  entries: Bm25Entry[],
  k1: number = BM25_K1,
  b: number = BM25_B,
  pretokenized?: string[][]
): { id: string; score: number; snippet: string }[] {
  if (!query || query.length === 0 || !entries || entries.length === 0) return [];

  const N: number = entries.length;

  // Reuse pre-tokenized documents when a caller maintains a vault-scoped index.
  const docTokens: string[][] = pretokenized ?? entries.map((entry) => tokenizeDoc(entry.content || ''));

  // Compute average document length
  const docLengths: number[] = docTokens.map((tokens) => tokens.length) as number[];
  const avgdl: number = docLengths.reduce((sum, len) => sum + len, 0) / N;

  // Extract query tokens (unique)
  const queryTokens: string[] = extractTokens(query).map((t: string) => t.toLowerCase());
  const uniqueQuery: Set<string> = new Set(queryTokens);

  // Compute IDF for each unique query term
  const idfMap: Map<string, number> = new Map();
  for (const term of uniqueQuery) {
    idfMap.set(term, idf(term, docTokens, N));
  }

  // Precompute document term frequency maps so the inner term loop
  // uses O(1) map lookups instead of O(doc_length) .filter() calls.
  // Each inner map goes from term → frequency in that single document.
  const docFreqMaps: Map<string, number>[] = docTokens.map((docTokensOfEntry) => {
    const m = new Map<string, number>();
    for (const t of docTokensOfEntry) m.set(t, (m.get(t) || 0) + 1);
    return m;
  });

  // Compute BM25 score for each document
  const scores: Map<string, number> = new Map();
  for (let i: number = 0; i < N; i++) {
    const docLen: number = docLengths[i] as number;
    const docFreqMap: Map<string, number> = docFreqMaps[i]!;

    let score = 0;
    // Count term frequencies in query (each unique term appears once in query freq)
    const qFreq: Map<string, number> = new Map();
    for (const t of queryTokens) qFreq.set(t, (qFreq.get(t) || 0) + 1);

    for (const [term, qf] of qFreq) {
      const idfVal: number = idfMap.get(term)!;
      const freqInDoc: number = docFreqMap.get(term) || 0;
      const denom: number = freqInDoc + k1 * (1 - b + b * docLen / avgdl);
      // A term absent from the document contributes zero, never a phantom score.
      if (freqInDoc > 0 && denom > 0) {
        score += idfVal * ((qf * (k1 + 1)) / denom);
      }
    }

    const entry = entries[i];
    if (entry) scores.set(entry.id, score);
  }

  // Sort by score descending
  const ranked: { id: string; score: number }[] = [];
  for (const [id, s] of scores) ranked.push({ id, score: s });
  ranked.sort((a, b) => b.score - a.score);

  // Build snippets for top results
  const results: { id: string; score: number; snippet: string }[] = [];
  const maxSnippets: number = Math.min(ranked.length, 5);
  for (let r: number = 0; r < maxSnippets; r++) {
    const rankedEntry = ranked[r];
    if (!rankedEntry) continue;
    const entryId: string = rankedEntry.id;
    const entry: Bm25Entry | undefined = entries.find((e: Bm25Entry) => e.id === entryId);
    if (!entry) continue;

    // Simple snippet: first 100 chars of content that contain a query term
    const content: string = entry.content || '';
    const lowerContent: string = content.toLowerCase();

    // Find the best snippet area
    let start: number = 0;
    let bestScore = -1;
    for (let i: number = 0; i <= Math.max(0, content.length - 100); i++) {
      const window: string = lowerContent.substring(i, Math.min(i + 100, content.length));
      let matchCount = 0;
      for (const qt of uniqueQuery) {
        if (window.includes(qt)) matchCount++;
      }
      if (matchCount > bestScore) {
        bestScore = matchCount;
        start = i;
      }
    }

    const snippetEnd: number = Math.min(start + 100, content.length);
    const snippet: string = content.substring(start, snippetEnd) + (snippetEnd < content.length ? '...' : '');

    results.push({ id: entryId, score: rankedEntry.score, snippet });
  }

  return results;
}