import { Citation } from '../types/index.ts';
import { RetrievedChunk } from './retrieval.ts';

/**
 * Normalizes text for verbatim matching: collapses multiple whitespace, removes extraneous newlines, trims.
 */
export function normalizeText(str: string): string {
  return str
    .normalize('NFKC')
    .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u0060\u00B4]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Letters and digits only: robust to spacing, hyphenation and punctuation differences. */
function squash(normalized: string): string {
  return normalized.replace(/[^\p{L}\p{N}]+/gu, '');
}

function tokenize(normalized: string): string[] {
  return normalized.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0);
}

function trigrams(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 3 <= tokens.length; i++) {
    out.push(tokens[i] + ' ' + tokens[i + 1] + ' ' + tokens[i + 2]);
  }
  return out;
}

/** Minimum share of the quote's words that must be covered by 3-word runs found in the passage. */
const NEAR_VERBATIM_COVERAGE = 0.85;
/** Quotes shorter than this many words must match exactly (after normalization). */
const MIN_WORDS_FOR_FUZZY = 6;

/**
 * Fraction (0..1) of the quote's words that sit inside a 3-word run that also occurs in the
 * passage. One changed or inserted word costs about one word of coverage, while a quote that
 * starts with real text and continues with invented text scores low.
 */
export function quoteCoverage(quote: string, passageText: string): number {
  const qTokens = tokenize(normalizeText(quote));
  if (qTokens.length < MIN_WORDS_FOR_FUZZY) return 0;
  const passageGrams = new Set(trigrams(tokenize(normalizeText(passageText))));
  const covered = new Array<boolean>(qTokens.length).fill(false);
  for (let i = 0; i + 3 <= qTokens.length; i++) {
    if (passageGrams.has(qTokens[i] + ' ' + qTokens[i + 1] + ' ' + qTokens[i + 2])) {
      covered[i] = covered[i + 1] = covered[i + 2] = true;
    }
  }
  return covered.filter(Boolean).length / qTokens.length;
}

export function verifyQuoteInPassage(quote: string, passageText: string): boolean {
  if (!quote || quote.trim().length === 0) return false;
  const normQuote = normalizeText(quote);
  const normPassage = normalizeText(passageText);
  if (!normQuote) return false;

  // 1. Exact normalized substring match
  if (normPassage.includes(normQuote)) return true;

  // 2. Trim leading/trailing punctuation
  const cleanQuote = normQuote.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (cleanQuote.length > 5 && normPassage.includes(cleanQuote)) return true;

  // 3. Same text ignoring spacing, hyphenation and punctuation
  const squashedQuote = squash(cleanQuote);
  if (squashedQuote.length >= 12 && squash(normPassage).includes(squashedQuote)) return true;

  // 4. Ellipsis inside quotes
  if (normQuote.includes('...')) {
    const segments = normQuote
      .split(/\.{3,}/)
      .map((s) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim())
      .filter((s) => s.length > 4);
    if (
      segments.length > 0 &&
      segments.every(
        (seg) => normPassage.includes(seg) || (seg.length >= 12 && squash(normPassage).includes(squash(seg)))
      )
    ) {
      return true;
    }
  }

  // 5. Near-verbatim: the whole quote must be covered, not just one shared phrase
  return quoteCoverage(cleanQuote, passageText) >= NEAR_VERBATIM_COVERAGE;
}

/**
 * Returns the passage's own wording for a quote that matched only approximately.
 * Returns null when no span of 1-3 consecutive sentences covers the quote well enough.
 */
export function findSourceSpan(quote: string, passageText: string): string | null {
  const sentences = passageText
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  let best: { text: string; score: number; len: number } | null = null;
  for (let size = 1; size <= 3; size++) {
    for (let i = 0; i + size <= sentences.length; i++) {
      const span = sentences.slice(i, i + size).join(' ');
      const score = quoteCoverage(quote, span);
      if (
        score >= NEAR_VERBATIM_COVERAGE &&
        (!best || score > best.score || (score === best.score && span.length < best.len))
      ) {
        best = { text: span, score, len: span.length };
      }
    }
  }
  return best && best.text.length <= 600 ? best.text : null;
}

export interface CitationValidationResult {
  validCitations: Citation[];
  droppedMarkersCount: number;
  totalModelMarkers: number;
  validMarkersCount: number;
  citationValidityRate: number; // validMarkersCount / totalModelMarkers
  hasValidCitations: boolean;
}

/**
 * Strictly validates citations against retrieved passages according to the DocuMind citation protocol:
 * 1. Markers must strictly map to 1..k retrieved passages. Drop invalid markers.
 * 2. Check if quote matches passage text (normalized whitespace). If not, flag verified = false (unverified).
 * 3. Count valid markers vs total model-produced markers for evaluation metrics.
 */
export function validateCitations(
  modelCitations: Array<{ marker: number; quote: string }>,
  retrievedPassages: RetrievedChunk[],
  deletedDocIds: Set<string> = new Set()
): CitationValidationResult {
  const k = retrievedPassages.length;
  const totalModelMarkers = modelCitations.length;

  let droppedMarkersCount = 0;
  const validCitations: Citation[] = [];

  for (const raw of modelCitations) {
    const marker = raw.marker;
    // Rule: marker must be within 1..k
    if (typeof marker !== 'number' || marker < 1 || marker > k) {
      droppedMarkersCount++;
      continue;
    }

    const passageIndex = marker - 1;
    const item = retrievedPassages[passageIndex];
    if (!item) {
      droppedMarkersCount++;
      continue;
    }

    const passageText = item.chunk.text;
    const quote = (raw.quote || '').trim();
    const isVerified =
      verifyQuoteInPassage(quote, passageText) ||
      (item.context ? verifyQuoteInPassage(quote, item.context) : false);
    let displayQuote = quote;
    if (isVerified && !normalizeText(passageText).includes(normalizeText(quote))) {
      displayQuote = findSourceSpan(quote, passageText) ?? quote;
    }
    const isSourceDeleted = deletedDocIds.has(item.chunk.documentId);

    validCitations.push({
      marker,
      chunkId: item.chunk.id,
      documentId: item.chunk.documentId,
      documentName: item.chunk.documentName,
      pageNumber: item.chunk.pageNumber,
      quote: displayQuote,
      verified: isVerified,
      sourceDeleted: isSourceDeleted,
      passageText,
      similarity: Number(item.score.toFixed(4)),
    });
  }

  const verifiedCount = validCitations.filter((c) => c.verified).length;
  const citationValidityRate =
    totalModelMarkers > 0 ? Number((verifiedCount / totalModelMarkers).toFixed(4)) : 1.0;

  return {
    validCitations,
    droppedMarkersCount,
    totalModelMarkers,
    validMarkersCount: verifiedCount,
    citationValidityRate,
    hasValidCitations: validCitations.length > 0 && verifiedCount > 0,
  };
}
