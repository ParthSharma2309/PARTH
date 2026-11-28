import { describe, it, expect } from 'vitest';
import {
  verifyQuoteInPassage,
  validateCitations,
  normalizeText,
} from '../../src/services/citations.ts';
import { RetrievedChunk } from '../../src/services/retrieval.ts';

describe('verifyQuoteInPassage', () => {
  const passage =
    'The neural architecture demonstrated a 42.8% reduction in latency compared to baseline models, with zero degradation in empirical accuracy across all evaluated benchmarks.';

  it('matches exact verbatim quotes', () => {
    const quote = '42.8% reduction in latency';
    expect(verifyQuoteInPassage(quote, passage)).toBe(true);
  });

  it('matches quotes with normalized whitespace, different newlines, or casing', () => {
    const quote = '  42.8%   reduction \n\t  in  LATENCY  ';
    expect(verifyQuoteInPassage(quote, passage)).toBe(true);
  });

  it('matches quotes with ellipsis (...) spanning across omitted tokens', () => {
    const quote = 'neural architecture ... reduction in latency ... zero degradation';
    expect(verifyQuoteInPassage(quote, passage)).toBe(true);
  });

  it('rejects hallucinated or non-existent quotes', () => {
    const quote = 'hallucinated statement claiming 99.9% quantum supremacy';
    expect(verifyQuoteInPassage(quote, passage)).toBe(false);
  });

  it('handles empty or blank quotes safely without throwing', () => {
    expect(verifyQuoteInPassage('', passage)).toBe(false);
    expect(verifyQuoteInPassage('   ', passage)).toBe(false);
  });
});

describe('validateCitations', () => {
  const mockRetrievedPassages: RetrievedChunk[] = [
    {
      chunk: {
        id: 'chunk-1',
        documentId: 'doc-alpha',
        documentName: 'Alpha.pdf',
        pageNumber: 3,
        chunkIndex: 0,
        text: 'The primary hypothesis was verified through double-blind controlled randomized trials.',
        embedding: new Float32Array(768),
        dim: 768,
        model: 'gemini-embedding-2-preview',
        charStart: 0,
        charEnd: 88,
      },
      score: 0.85,
      semanticScore: 0.82,
      bm25Score: 12.4,
    },
    {
      chunk: {
        id: 'chunk-2',
        documentId: 'doc-beta',
        documentName: 'Beta.pdf',
        pageNumber: 12,
        chunkIndex: 1,
        text: 'Secondary analysis revealed notable statistical significance with p-value < 0.001.',
        embedding: new Float32Array(768),
        dim: 768,
        model: 'gemini-embedding-2-preview',
        charStart: 0,
        charEnd: 82,
      },
      score: 0.72,
      semanticScore: 0.69,
      bm25Score: 8.5,
    },
  ];

  it('validates correct citations with exact quotes', () => {
    const modelCitations = [
      { marker: 1, quote: 'double-blind controlled randomized trials' },
      { marker: 2, quote: 'p-value < 0.001' },
    ];

    const result = validateCitations(modelCitations, mockRetrievedPassages);

    expect(result.validCitations.length).toBe(2);
    expect(result.validCitations[0].verified).toBe(true);
    expect(result.validCitations[1].verified).toBe(true);
    expect(result.droppedMarkersCount).toBe(0);
    expect(result.citationValidityRate).toBe(1.0);
    expect(result.hasValidCitations).toBe(true);
  });

  it('flags unverified on hallucinated quote while keeping marker within 1..k', () => {
    const modelCitations = [
      { marker: 1, quote: 'Completely made up quote that does not appear in text' },
    ];

    const result = validateCitations(modelCitations, mockRetrievedPassages);

    expect(result.validCitations.length).toBe(1);
    expect(result.validCitations[0].verified).toBe(false);
    expect(result.droppedMarkersCount).toBe(0);
  });

  it('drops out-of-bounds markers (e.g. marker > k or marker <= 0)', () => {
    const modelCitations = [
      { marker: 1, quote: 'double-blind controlled randomized trials' },
      { marker: 99, quote: 'out of range marker' },
      { marker: 0, quote: 'zero marker' },
      { marker: -1, quote: 'negative marker' },
    ];

    const result = validateCitations(modelCitations, mockRetrievedPassages);

    expect(result.validCitations.length).toBe(1);
    expect(result.droppedMarkersCount).toBe(3);
    expect(result.totalModelMarkers).toBe(4);
  });
});

describe('verifyQuoteInPassage — typography, normalization & strictness', () => {
  it('matches straight quotes against curly quotes and vice versa', () => {
    const curlyPassage = 'The committee noted “strong consensus” on the committee’s plan.';
    const straightQuote = 'noted "strong consensus" on the committee\'s plan';
    expect(verifyQuoteInPassage(straightQuote, curlyPassage)).toBe(true);

    const straightPassage = 'The committee noted "strong consensus" on the committee\'s plan.';
    const curlyQuote = 'noted “strong consensus” on the committee’s plan';
    expect(verifyQuoteInPassage(curlyQuote, straightPassage)).toBe(true);

    expect(
      verifyQuoteInPassage(
        "the city's formal tax abatement",
        'The city’s formal tax abatement was ordered.'
      )
    ).toBe(true);
  });

  it('normalizes ligatures, em dashes, non-breaking hyphens, and soft hyphens', () => {
    const passageWithSpecials =
      'Our ﬁrst\u2014and most reliable\u2011\u2011step—remains essential for reproducible results.';
    const asciiQuote =
      'first-and most reliable--step-remains essential for reproducible results';
    expect(verifyQuoteInPassage(asciiQuote, passageWithSpecials)).toBe(true);

    const softHyphenPassage = 'The team pursued a high\u00ADyield synthesis route.';
    expect(verifyQuoteInPassage('a high-yield synthesis route', softHyphenPassage)).toBe(true);
  });

  it('handles line-break hyphenation and parenthesized spacing without over-matching', () => {
    expect(
      verifyQuoteInPassage('faster recall', 'Benchmarks showed faster re- call across batches.')
    ).toBe(true);

    const spacedKitPassage = 'Study guide: CUET ( U G ) PERFECT SCORE KIT for applicants.';
    expect(verifyQuoteInPassage('CUET (UG) PERFECT SCORE KIT', spacedKitPassage)).toBe(true);
    expect(verifyQuoteInPassage('CUET UGC PERFECT SCORE KIT', spacedKitPassage)).toBe(false);
  });

  it('strips markdown formatting markers when verifying quotes', () => {
    const plainPassage =
      'In lexical semantics, Concept of Hatred: bridges the verb Abhor across contexts.';
    expect(
      verifyQuoteInPassage('**Concept of Hatred**: bridges the verb Abhor', plainPassage)
    ).toBe(true);
  });

  it('enforces near-verbatim strictness instead of lenient prefix shingles', () => {
    const financialPassage =
      'Consolidated operating margin reached 24.8% in the third quarter, representing a 340 basis point expansion from the prior year.';

    expect(
      verifyQuoteInPassage(
        'Consolidated operating margin reached 24.8% in the third quarter, representing driven entirely by a secret acquisition of three overseas competitors',
        financialPassage
      )
    ).toBe(false);

    expect(
      verifyQuoteInPassage(
        'Consolidated operating margin reached 24.8% in the third quarter, representing a 340 basis point increase from the prior year.',
        financialPassage
      )
    ).toBe(true);

    expect(verifyQuoteInPassage('margins went up a lot', financialPassage)).toBe(false);
    expect(
      verifyQuoteInPassage(
        'Quantum entanglement enables instant state correlation across separated particles.',
        financialPassage
      )
    ).toBe(false);
  });
});

describe('validateCitations — source span quote repair', () => {
  it('repairs an approximately matching verified quote to the exact passage span and leaves exact quotes unchanged', () => {
    const passageText =
      'Mira found a brass lantern in the attic. The lantern glowed blue whenever rain touched the roof. Her grandmother smiled.';
    const passages: RetrievedChunk[] = [
      {
        chunk: {
          id: 'chunk-lantern',
          documentId: 'doc-story',
          documentName: 'Lantern.pdf',
          pageNumber: 7,
          chunkIndex: 0,
          text: passageText,
          embedding: new Float32Array(768),
          dim: 768,
          model: 'gemini-embedding-2-preview',
          charStart: 0,
          charEnd: passageText.length,
        },
        score: 0.91,
        semanticScore: 0.9,
        bm25Score: 10.2,
      },
    ];

    const approxResult = validateCitations(
      [
        {
          marker: 1,
          quote:
            'Mira found a brass lantern in the attic. The lantern glowed bright whenever rain touched the roof.',
        },
      ],
      passages
    );

    expect(approxResult.validCitations.length).toBe(1);
    expect(approxResult.validCitations[0].verified).toBe(true);
    expect(approxResult.validCitations[0].quote).toBe(
      'Mira found a brass lantern in the attic. The lantern glowed blue whenever rain touched the roof.'
    );

    const exactQuote = 'The lantern glowed blue whenever rain touched the roof.';
    const exactResult = validateCitations([{ marker: 1, quote: exactQuote }], passages);

    expect(exactResult.validCitations.length).toBe(1);
    expect(exactResult.validCitations[0].verified).toBe(true);
    expect(exactResult.validCitations[0].quote).toBe(exactQuote);
  });
});

