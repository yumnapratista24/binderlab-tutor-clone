// @lat: [[14-ai-agents]]
/**
 * Mechanical anti-gaming check (guardrail §6): before a turn-3 transfer answer
 * reaches the judge, compare it against the tutor's own last turn-3 explanation.
 * A long shared run of words means the student pasted the explanation back
 * instead of applying it in their own words on the new transfer case → auto-fail
 * "contaminated", judge NOT called.
 *
 * Pure and stateless: takes two strings, returns whether they overlap by a long
 * enough word n-gram. Word-level (not character-level) so incidental short
 * phrase reuse ("karena itu", "sehingga") never trips it — only a genuine long
 * copied span does. Deliberately conservative: this costs the student one
 * attempt, so a false positive is worse than a miss, and the ALWAYS-NEW transfer
 * question (§2) already makes a straight copy unable to be a correct answer.
 */

/** Default: a shared run of this many consecutive words counts as verbatim. */
export const VERBATIM_NGRAM_SIZE = 8;

export interface VerbatimResult {
  /** True when a shared word-run of at least `n` words exists. */
  contaminated: boolean;
  /** Length (in words) of the longest shared consecutive run found. */
  longestRun: number;
  /** The size threshold used (echoed for logging/tests). */
  n: number;
}

/**
 * Normalize to a comparable word list: lowercase, strip punctuation to spaces,
 * collapse whitespace. Keeps letters/digits across unicode (so Indonesian and
 * accented text survive) via a broad "not letter/number" class.
 */
export function normalizeWords(text: string): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    // Replace anything that is not a letter/number with a space. Kept to ASCII
    // + Latin-1/extended ranges (no `\p{L}`, which needs an es6 target) — enough
    // for Indonesian and accented English text.
    .replace(/[^0-9a-zÀ-ɏḀ-ỿ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Longest common run of CONSECUTIVE words between two word lists (classic LCS of
 * contiguous substrings via a rolling DP row). O(a*b) which is fine for chat-
 * sized inputs; both are capped by the message/explanation length.
 */
export function longestSharedWordRun(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  let best = 0;
  // prev[j] = length of shared run ending at a[i-1], b[j-1].
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        cur[j] = prev[j - 1]! + 1;
        if (cur[j]! > best) best = cur[j]!;
      }
    }
    prev = cur;
  }
  return best;
}

/**
 * Whether `candidate` (the student's answer) overlaps `reference` (the tutor's
 * last turn-3 explanation) by a run of at least `n` consecutive words.
 *
 * Returns `contaminated:false` when there is no reference explanation yet (turns
 * 1–2, or a gap that never reached an explanation) — there is nothing to copy.
 */
export function checkVerbatimOverlap(
  candidate: string,
  reference: string | null | undefined,
  n: number = VERBATIM_NGRAM_SIZE,
): VerbatimResult {
  const ref = reference ?? "";
  if (!ref.trim() || !candidate.trim()) {
    return { contaminated: false, longestRun: 0, n };
  }
  const longestRun = longestSharedWordRun(normalizeWords(candidate), normalizeWords(ref));
  return { contaminated: longestRun >= n, longestRun, n };
}
