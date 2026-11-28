import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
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

describe('Conversations & Messages hardening', () => {
  const firestoreStore = new Map<string, any>();

  const createMockFirestore = () => {
    const mockFs: any = {
      collection: (colPath: string) => {
        const prefix = colPath.endsWith('/') ? colPath : colPath + '/';
        const getDocsMatching = () => {
          const docs: any[] = [];
          for (const [key, value] of firestoreStore.entries()) {
            if (key.startsWith(prefix)) {
              const remainder = key.slice(prefix.length);
              if (!remainder.includes('/')) {
                docs.push({
                  id: remainder,
                  ref: { path: key },
                  data: () => ({ ...value }),
                });
              }
            }
          }
          return docs;
        };

        const createQuery = () => ({
          orderBy: () => createQuery(),
          get: async () => {
            const docs = getDocsMatching();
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
        collection: (subCol: string) => mockFs.collection(`${docPath}/${subCol}`),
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
    };
    return mockFs;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    firestoreStore.clear();
    setAdminFirestoreForTesting(createMockFirestore() as any);
  });

  it('POST /api/conversations/:id/messages echoes stored status (insufficient_evidence / no_relevant_passages / error)', async () => {
    for (const status of ['insufficient_evidence', 'no_relevant_passages', 'error', 'answered'] as const) {
      const msgId = `msg_${status}`;
      const res = await request(app)
        .post('/api/conversations/conv_status_test/messages')
        .set('Authorization', 'Bearer valid-user-a')
        .send({
          id: msgId,
          role: 'assistant',
          content: `Response with status ${status}`,
          status,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message.status).toBe(status);

      const stored = firestoreStore.get(
        `users/valid-user-a/conversations/conv_status_test/messages/${msgId}`
      );
      expect(stored).toBeDefined();
      expect(stored.status).toBe(status);
    }
  });

  it('ignores forged createdAt/updatedAt on POST /api/conversations and preserves existing createdAt on update', async () => {
    const forgedCreated = '1999-01-01T00:00:00.000Z';
    const forgedUpdated = '2099-12-31T23:59:59.000Z';
    const beforeCreate = Date.now();

    const createRes = await request(app)
      .post('/api/conversations')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        id: 'conv_time_test',
        title: 'Timestamp Test',
        createdAt: forgedCreated,
        updatedAt: forgedUpdated,
      });

    const afterCreate = Date.now();

    expect(createRes.status).toBe(200);
    const storedAfterCreate = firestoreStore.get('users/valid-user-a/conversations/conv_time_test');
    expect(storedAfterCreate).toBeDefined();
    expect(storedAfterCreate.createdAt).not.toBe(forgedCreated);
    expect(storedAfterCreate.updatedAt).not.toBe(forgedUpdated);

    const createdMs = new Date(storedAfterCreate.createdAt).getTime();
    const updatedMs = new Date(storedAfterCreate.updatedAt).getTime();
    expect(createdMs).toBeGreaterThanOrEqual(beforeCreate);
    expect(createdMs).toBeLessThanOrEqual(afterCreate);
    expect(updatedMs).toBeGreaterThanOrEqual(beforeCreate);
    expect(updatedMs).toBeLessThanOrEqual(afterCreate);

    // Seed an older createdAt and verify update preserves existing createdAt and ignores forged createdAt
    const originalCreatedIso = '2025-05-01T12:00:00.000Z';
    firestoreStore.set('users/valid-user-a/conversations/conv_existing', {
      title: 'Original Title',
      scope: { type: 'all' },
      pinned: false,
      createdAt: originalCreatedIso,
      updatedAt: originalCreatedIso,
      ownerId: 'valid-user-a',
    });

    const updateRes = await request(app)
      .post('/api/conversations')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        id: 'conv_existing',
        title: 'Updated Title',
        createdAt: forgedCreated,
        updatedAt: forgedUpdated,
      });

    expect(updateRes.status).toBe(200);
    const storedAfterUpdate = firestoreStore.get('users/valid-user-a/conversations/conv_existing');
    expect(storedAfterUpdate.createdAt).toBe(originalCreatedIso);
    expect(storedAfterUpdate.updatedAt).not.toBe(forgedUpdated);
    expect(updateRes.body.conversation.createdAt).toBe(new Date(originalCreatedIso).getTime());
  });

  it('ignores forged createdAt on POST /api/conversations/:id/messages and preserves existing message createdAt on update', async () => {
    const forgedTimestamp = 946684800000; // 2000-01-01
    const beforeMs = Date.now();

    const res = await request(app)
      .post('/api/conversations/conv_msg_time/messages')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        id: 'msg_time_1',
        role: 'user',
        content: 'Forged timestamp attempt',
        createdAt: forgedTimestamp,
        ownerId: 'attacker-uid',
      });

    const afterMs = Date.now();

    expect(res.status).toBe(200);
    expect(res.body.message.createdAt).not.toBe(forgedTimestamp);
    expect(res.body.message.createdAt).toBeGreaterThanOrEqual(beforeMs);
    expect(res.body.message.createdAt).toBeLessThanOrEqual(afterMs);

    const storedParent = firestoreStore.get('users/valid-user-a/conversations/conv_msg_time');
    expect(storedParent).toBeDefined();
    expect(storedParent.ownerId).toBe('valid-user-a');
    expect(new Date(storedParent.createdAt).getTime()).toBeGreaterThanOrEqual(beforeMs);

    const storedMsg = firestoreStore.get(
      'users/valid-user-a/conversations/conv_msg_time/messages/msg_time_1'
    );
    expect(storedMsg.createdAt).not.toBe(new Date(forgedTimestamp).toISOString());

    // Preserve existing message createdAt on subsequent upsert
    const originalMsgCreatedAt = storedMsg.createdAt;
    const updateRes = await request(app)
      .post('/api/conversations/conv_msg_time/messages')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        id: 'msg_time_1',
        role: 'user',
        content: 'Updated content',
        createdAt: forgedTimestamp,
      });

    expect(updateRes.status).toBe(200);
    const updatedStoredMsg = firestoreStore.get(
      'users/valid-user-a/conversations/conv_msg_time/messages/msg_time_1'
    );
    expect(updatedStoredMsg.createdAt).toBe(originalMsgCreatedAt);
  });

  it('does not hardcode confidence: high; omits when absent/invalid and accepts only high|medium|low', async () => {
    // 1. Omitted confidence -> not stored as 'high'
    const omitRes = await request(app)
      .post('/api/conversations/conv_conf/messages')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        id: 'msg_no_conf',
        role: 'assistant',
        content: 'Answer without explicit confidence',
      });

    expect(omitRes.status).toBe(200);
    expect(omitRes.body.message.confidence).toBeUndefined();
    const storedOmitted = firestoreStore.get(
      'users/valid-user-a/conversations/conv_conf/messages/msg_no_conf'
    );
    expect(storedOmitted.confidence).toBeUndefined();

    // 2. Invalid confidence -> omitted
    const invalidRes = await request(app)
      .post('/api/conversations/conv_conf/messages')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        id: 'msg_bad_conf',
        role: 'assistant',
        content: 'Answer with invalid confidence',
        confidence: 'certain',
      });

    expect(invalidRes.status).toBe(200);
    expect(invalidRes.body.message.confidence).toBeUndefined();

    // 3. Valid confidence ('low' / 'medium' / 'high') -> stored
    const lowRes = await request(app)
      .post('/api/conversations/conv_conf/messages')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        id: 'msg_low_conf',
        role: 'assistant',
        content: 'Answer with low confidence',
        confidence: 'low',
      });

    expect(lowRes.status).toBe(200);
    expect(lowRes.body.message.confidence).toBe('low');
    expect(
      firestoreStore.get('users/valid-user-a/conversations/conv_conf/messages/msg_low_conf')
        ?.confidence
    ).toBe('low');
  });

  it('generates UUID-based conversation and message IDs compatible with VALID_ID_REGEX', async () => {
    const convRes = await request(app)
      .post('/api/conversations')
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        title: 'UUID ID Test',
      });

    expect(convRes.status).toBe(200);
    const convId: string = convRes.body.conversation.id;
    expect(convId).toMatch(/^[a-zA-Z0-9_\-]{1,128}$/);
    expect(convId).toMatch(
      /^conv_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );

    const msgRes = await request(app)
      .post(`/api/conversations/${convId}/messages`)
      .set('Authorization', 'Bearer valid-user-a')
      .send({
        role: 'assistant',
        content: 'UUID message test',
      });

    expect(msgRes.status).toBe(200);
    const msgId: string = msgRes.body.message.id;
    expect(msgId).toMatch(/^[a-zA-Z0-9_\-]{1,128}$/);
    expect(msgId).toMatch(
      /^msg_assistant_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });
});
