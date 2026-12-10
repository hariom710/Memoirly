/** TextRank - extractive summarization, entirely client-side.
 * Uses the TextRank algorithm with cosine similarity via local token
 * overlap (no embeddings, no external AI). Designed for journal entries.
 */
import { extractTokens, segmentSentences } from './text-processing';

const DAMPING = 0.85;
const MAX_ITERATIONS = 100;
const THRESHOLD = 1e-6;

const STOPWORDS: ReadonlySet<string> = new Set([
  'the','and','to','of','a','in','is','it','you','that','he','was','for','on','are','as','with','his','they',
  'at','one','had','by','word','but','not','what','all','were','we','when','your','can','said','there','use',
  'an','each','which','she','do','how','their','if','will','up','other','about','out','many','then','them',
  'these','so','some','her','would','into','who','has','hasnt','hadnt','should','now',
]);

/** Unique lowercased tokens from text, stopwords removed. */
function tokenSet(text: string): Set<string> {
  const result = new Set<string>();
  for (const token of extractTokens(text)) {
    const lower = token.toLowerCase();
    if (!STOPWORDS.has(lower)) result.add(lower);
  }
  return result;
}

/** Cosine similarity between two token sets. */
function cosineSimilarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  let intersection = 0;
  for (const word of a) if (b.has(word)) intersection++;
  if (a.size === 0 || b.size === 0) return 0;
  return intersection / Math.sqrt(a.size * b.size);
}

/** Extract the most important sentences (extractive summary). */
export function summarize(text: string, numSentences: number = 3): string {
  if (!text) return text;
  const sentences = segmentSentences(text);
  if (sentences.length <= numSentences) return text;

  const n = sentences.length;
  const sets: Set<string>[] = sentences.map((sentence) => tokenSet(sentence));
  const matrix: number[][] = [];
  for (let i = 0; i < n; i++) {
    const row: number[] = [];
    const si = sets[i];
    for (let j = 0; j < n; j++) {
      const sj = sets[j];
      row.push(si && sj ? cosineSimilarity(si, sj) : 0);
    }
    matrix.push(row);
  }

  let scores: number[] = Array.from({ length: n }, () => 1 / n);
  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    const next: number[] = Array.from({ length: n }, () => 0);
    let delta = 0;
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let degree = 0;
      for (let j = 0; j < n; j++) {
        const weight = matrix[j]?.[i] ?? 0;
        const score = scores[j] ?? 0;
        if (i !== j && weight > 0) {
          sum += score * weight;
          degree++;
        }
      }
      const safeDegree = degree > 0 ? degree : 1;
      next[i] = (1 - DAMPING) / n + (DAMPING * sum) / safeDegree;
      delta += Math.abs((next[i] ?? 0) - (scores[i] ?? 0));
    }
    scores = next;
    if (delta < THRESHOLD) break;
  }

  const ranked = scores.map((score, index) => ({ index, score }));
  ranked.sort((a, b) => b.score - a.score);
  const chosen = new Set<number>();
  for (let i = 0; i < Math.min(numSentences, ranked.length); i++) {
    const item = ranked[i];
    if (item) chosen.add(item.index);
  }
  const result: string[] = [];
  sentences.forEach((sentence, index) => { if (chosen.has(index)) result.push(sentence); });
  return result.join(' ');
}

/** Default summarization: 3 sentences. */
export function summarizeDefault(text: string): string {
  return summarize(text, 3);
}
