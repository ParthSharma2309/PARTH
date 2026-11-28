import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import '../helpers/firebaseAdminMock.js';

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function () {
    return { models: {} };
  }),
  Type: {
    OBJECT: 'OBJECT',
    STRING: 'STRING',
    ARRAY: 'ARRAY',
    BOOLEAN: 'BOOLEAN',
    INTEGER: 'INTEGER',
  },
}));

vi.mock('../../server/lib/supabaseAdmin.js', () => ({
  isSupabaseConfigured: vi.fn(() => true),
  getSupabaseBucket: vi.fn(() => 'documents'),
  getSupabaseAdminClient: vi.fn(() => ({
    storage: {
      from: vi.fn(() => ({
        remove: vi.fn().mockResolvedValue({ data: [], error: null }),
        createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://example.com' }, error: null }),
      })),
    },
  })),
  resetSupabaseAdminClient: vi.fn(),
  StorageNotConfiguredError: class StorageNotConfiguredError extends Error {},
}));

import { app } from '../../server/index.js';
import { setAdminFirestoreForTesting } from '../../server/lib/firebaseAdmin.js';

describe('POST /api/documents/:id/chunks strict validation & IDOR', () => {
  const firestoreStore = new Map<string, any>();
  const mockBatchSet = vi.fn();
  const mockBatchCommit = vi.fn();

  const createMockFirestore = () => {
    const mockFs: any = {
      collection: (colPath: string) => {
        const prefix = colPath.endsWith('/') ? colPath : colPath + '/';
        const getDocsMatching = (filters: Array<{ field: string; op: string; val: any }> = []) => {
          const docs: any[] = [];
          for (const [key, value] of firestoreStore.entries()) {
            if (key.startsWith(prefix)) {
              const remainder = key.slice(prefix.length);
              if (!remainder.includes('/')) {
                let match = true;
                for (const f of filters) {
                  if (f.op === '==' && value[f.field] !== f.val) {
                    match = false;
                    break;
                  }
                }
                if (match) {
                  docs.push({
                    id: remainder,
                    ref: { path: key },
                    data: () => ({ ...value }),
                  });
                }
              }
            }
          }
          return docs;
        };

        const createQuery = (filters: Array<{ field: string; op: string; val: any }> = []) => ({
          where: (field: string, op: string, val: any) =>
            createQuery([...filters, { field, op, val }]),
          orderBy: () => createQuery(filters),
          get: async () => {
            const docs = getDocsMatching(filters);
            return {
              docs,
              empty: docs.length === 0,
              size: docs.length,
            };
          },
        });

        return {
          ...createQuery(),
          doc: (docId: string) => mockFs.doc(`${colPath}/${docId}`),
        };
      },
      doc: (docPath: string) => ({
        path: docPath,
        get: async () => {
          const val = firestoreStore.get(docPath);
          return {
            exists: Boolean(val),
            id: docPath.split('/').pop()!,
            data: () => (val ? { ...val } : undefined),
          };
        },
        set: async (data: any, options?: { merge?: boolean }) => {
          if (options?.merge) {
            const existing = firestoreStore.get(docPath) || {};
            firestoreStore.set(docPath, { ...existing, ...data });
          } else {
            firestoreStore.set(docPath, { ...data });
          }
        },
      }),
      batch: () => {
        const operations: Array<() => void> = [];
        return {
          set: (docRef: any, data: any, options?: { merge?: boolean }) => {
            mockBatchSet(docRef.path, data, options);
            operations.push(() => {
              const docPath = docRef.path;
              if (options?.merge) {
                const existing = firestoreStore.get(docPath) || {};
                firestoreStore.set(docPath, { ...existing, ...data });
              } else {
                firestoreStore.set(docPath, { ...data });
              }
            });
          },
          commit: async () => {
            mockBatchCommit();
            operations.forEach((op) => op());
          },
        };
      },
    };
    return mockFs;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    firestoreStore.clear();

    firestoreStore.set('users/valid-user-a/documents/doc_alpha_1', {
      name: 'User A Paper.pdf',
      pages: 5,
      size: 102400,
      status: 'indexing',
      ownerId: 'valid-user-a',
      createdAt: '2026-11-01T10:00:00.000Z',
    });

    firestoreStore.set('users/valid-user-b/documents/doc_beta_1', {
      name: 'User B Paper.pdf',
      pages: 3,
      size: 51200,
      status: 'ready',
      ownerId: 'valid-user-b',
      createdAt: '2026-11-01T10:00:00.000Z',
    });

    setAdminFirestoreForTesting(createMockFirestore() as any);
  });

  it('rejects 3073-length embedding with 400 VALIDATION_ERROR and performs no Firestore writes', async () => {
    const tooLongEmbedding = new Array(3073).fill(0.01);

    const res = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        chunks: [
          {
            pageNumber: 1,
            chunkIndex: 0,
            text: 'Valid chunk text',
            embedding: tooLongEmbedding,
          },
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(firestoreStore.get('users/valid-user-a/documents/doc_alpha_1')?.status).toBe('indexing');
    expect(Array.from(firestoreStore.keys()).filter((k) => k.includes('/chunks/'))).toHaveLength(0);
  });

  it('rejects partial batch when chunk #1 is valid and chunk #2 fails validation (no partial writes)', async () => {
    const res = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        chunks: [
          {
            id: 'chunk_should_not_write',
            pageNumber: 1,
            chunkIndex: 0,
            text: 'First valid chunk',
            embedding: [0.1, 0.2, 0.3],
            dim: 3,
          },
          {
            id: 'chunk_bad_embedding',
            pageNumber: 1,
            chunkIndex: 1,
            text: 'Second invalid chunk',
            embedding: new Array(3073).fill(0.5),
          },
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(firestoreStore.has('users/valid-user-a/chunks/chunk_should_not_write')).toBe(false);
  });

  it('rejects dim mismatch, oversized text (>10000), and invalid page/chunkIndex with 400 VALIDATION_ERROR', async () => {
    // 1. dim !== embedding.length
    const dimMismatchRes = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        chunks: [
          {
            pageNumber: 1,
            chunkIndex: 0,
            text: 'Chunk with mismatched dim',
            dim: 768,
            embedding: [0.1, 0.2, 0.3],
          },
        ],
      });
    expect(dimMismatchRes.status).toBe(400);
    expect(dimMismatchRes.body.code).toBe('VALIDATION_ERROR');

    // 2. text > 10000 chars
    const longTextRes = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        chunks: [
          {
            pageNumber: 1,
            chunkIndex: 0,
            text: 'a'.repeat(10001),
            embedding: [0.1],
          },
        ],
      });
    expect(longTextRes.status).toBe(400);
    expect(longTextRes.body.code).toBe('VALIDATION_ERROR');

    // 3. negative or float page / chunkIndex
    const negativePageRes = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        chunks: [
          {
            page: -1,
            chunkIndex: 0,
            text: 'Negative page',
          },
        ],
      });
    expect(negativePageRes.status).toBe(400);
    expect(negativePageRes.body.code).toBe('VALIDATION_ERROR');

    const floatIndexRes = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        chunks: [
          {
            page: 1,
            chunkIndex: 1.5,
            text: 'Float chunkIndex',
          },
        ],
      });
    expect(floatIndexRes.status).toBe(400);
    expect(floatIndexRes.body.code).toBe('VALIDATION_ERROR');

    // 4. non-number in embedding array (null/NaN serialized or string)
    const badElemRes = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        chunks: [
          {
            page: 1,
            chunkIndex: 0,
            text: 'Invalid embedding element',
            embedding: [0.1, 'not-a-number'],
          },
        ],
      });
    expect(badElemRes.status).toBe(400);
    expect(badElemRes.body.code).toBe('VALIDATION_ERROR');

    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('persists valid small embedding and generates UUID-based VALID_ID_REGEX chunk ID when id is omitted', async () => {
    const res = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        chunks: [
          {
            pageNumber: 2,
            chunkIndex: 1,
            text: 'Valid passage about photon entanglement.',
            dim: 3,
            embedding: [0.25, 0.5, 0.75],
          },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.count).toBe(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);

    const chunkKeys = Array.from(firestoreStore.keys()).filter((k) =>
      k.startsWith('users/valid-user-a/chunks/')
    );
    expect(chunkKeys).toHaveLength(1);

    const generatedChunkId = chunkKeys[0].split('/').pop()!;
    expect(generatedChunkId).toMatch(/^[a-zA-Z0-9_\-]{1,128}$/);
    expect(generatedChunkId).toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
    );

    const storedChunk = firestoreStore.get(chunkKeys[0]);
    expect(storedChunk.documentId).toBe('doc_alpha_1');
    expect(storedChunk.page).toBe(2);
    expect(storedChunk.chunkIndex).toBe(1);
    expect(storedChunk.dim).toBe(3);
    expect(storedChunk.embedding).toEqual([0.25, 0.5, 0.75]);

    // Verify GET chunks returns expected shape
    const getRes = await request(app)
      .get('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-a');
    expect(getRes.status).toBe(200);
    expect(getRes.body.chunks).toHaveLength(1);
    expect(getRes.body.chunks[0]).toMatchObject({
      id: generatedChunkId,
      documentId: 'doc_alpha_1',
      pageNumber: 2,
      chunkIndex: 1,
      dim: 3,
      embedding: [0.25, 0.5, 0.75],
    });
  });

  it('prevents IDOR: user-b cannot POST chunks to user-a document', async () => {
    const res = await request(app)
      .post('/api/documents/doc_alpha_1/chunks')
      .set('Authorization', 'Bearer valid-user-b')
      .send({
        chunks: [
          {
            id: 'idor_chunk_1',
            pageNumber: 1,
            chunkIndex: 0,
            text: 'Cross-tenant injection attempt',
            embedding: [0.1, 0.2, 0.3],
          },
        ],
      });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(firestoreStore.has('users/valid-user-a/chunks/idor_chunk_1')).toBe(false);
    expect(firestoreStore.has('users/valid-user-b/chunks/idor_chunk_1')).toBe(false);
  });

  it('enforces max 3072 embedding size in firestore.rules', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rulesContent = fs.readFileSync(rulesPath, 'utf-8');
    expect(rulesContent).toContain('data.embedding.size() <= 3072');
    expect(rulesContent).not.toContain('data.embedding.size() <= 4096');
  });
});
