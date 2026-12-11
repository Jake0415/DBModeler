import { describe, expect, it } from 'vitest';
import { DICT_BATCH_LIMITS } from '@neodb/domain';
import { createIntakeOutboxHandler, createIntakeReadJob, INTAKE_READ_JOB } from '../src/intake/read-model-def.js';
import { createDictBatchJob, DICT_BATCH_JOB, enqueueDictBatch, pickSheet } from '../src/jobs/dict-batch.js';
import { createDictHoldHandler } from '../src/jobs/dict-batch-holds.js';
import { queueOptions, type JobSender } from '../src/jobs/registry.js';

// T-P3-102 — 작업 정의 · outbox intake.read 갈래(정의서 { batchId } ‖ 사전 일괄 { dictBatchId }) · 시트 고르기.
const ID = '0b8f1c2e-6a4d-4c3b-9e1f-2d7a5b6c8e90';
const sender = () => {
  const sent: Array<{ name: string; data: object; o: { singletonKey?: string } }> = [];
  const s: JobSender = { send: async (name, data, o) => { sent.push({ name, data, o }); return 'job'; } };
  return { s, sent };
};
const ev = (payload: Record<string, unknown>) => ({ id: 1, bizKey: `dictbatch:${ID}:read:1`, topic: 'intake.read', payload, attempt: 1 });
/** execute(sql) 한 문장 — 묶음 상태 */
const execDb = (status: string | null) => ({ execute: async () => ({ rows: status ? [{ status, rev: '1' }] : [] }) }) as never;
/** select().from().where() — 정의서 묶음 상태 */
const selDb = (status: string | null) => ({ select: () => ({ from: () => ({ where: async () => (status ? [{ status }] : []) }) }) }) as never;

describe('사전 일괄 작업 정의', () => {
  it('[T-P3-102] 이름 intake.dict_batch · 시간 제한 = 읽기 두 번 + 60초 · 재시도 1 · 업무 키 = 묶음 id + 회차(exclusive)', () => {
    const job = createDictBatchJob(() => { throw new Error('x'); });
    expect(job.name).toBe(DICT_BATCH_JOB);
    expect(job.timeoutSec).toBe((DICT_BATCH_LIMITS.readMs * 2) / 1000 + 60);
    expect(job.retry).toMatchObject({ limit: 1, backoff: false });
    expect(job.dedupeKey!({ batchId: ID, rev: 2 })).toBe(`${ID}:2`);
    expect(queueOptions(job).policy).toBe('exclusive');
  });

  it('[T-P3-102] 묶음이 reading일 때만 작업을 넣는다(singletonKey = 묶음 id + 회차)', async () => {
    const job = createDictBatchJob(() => { throw new Error('x'); });
    const a = sender();
    expect(await enqueueDictBatch(execDb('reading'), a.s, job, ID)).toBe(true);
    expect(a.sent).toEqual([{ name: DICT_BATCH_JOB, data: { batchId: ID, rev: 1 }, o: { singletonKey: `${ID}:1` } }]);
    for (const st of ['ready', 'failed', null]) {
      const b = sender();
      expect(await enqueueDictBatch(execDb(st), b.s, job, ID)).toBe(false);
      expect(b.sent).toEqual([]);
    }
  });

  it('[T-P3-102] 안내 · 가이드 시트는 건너뛴다', () => {
    expect(pickSheet(['작성 안내', '용어'])).toBe(1);
    expect(pickSheet(['용어', '작성가이드'])).toBe(0);
    expect(pickSheet(['README'])).toBe(0);
  });
});

describe('outbox intake.read — 같은 topic을 키로 가른다(조정자 결정)', () => {
  it('[T-P3-102] { dictBatchId } = 사전 일괄 갈래, { batchId } = 정의서 읽기 그대로', async () => {
    const { s, sent } = sender();
    const dict: string[] = [];
    const h = createIntakeOutboxHandler({ getSender: () => s, getDb: () => selDb('reading'), job: createIntakeReadJob(() => { throw new Error('x'); }), dict: async (id) => { dict.push(id); } });
    await h(ev({ dictBatchId: ID }), {});
    expect(dict).toEqual([ID]);
    expect(sent).toEqual([]);
    await h(ev({ batchId: ID }), {});
    expect(sent.map((x) => x.name)).toEqual([INTAKE_READ_JOB]);
    expect(dict).toEqual([ID]);
  });

  it('[T-P3-102] 사전 일괄 묶음 id가 틀리거나 갈래가 연결되지 않으면 던진다(행 재시도)', async () => {
    const { s } = sender();
    const job = createIntakeReadJob(() => { throw new Error('x'); });
    const h = createIntakeOutboxHandler({ getSender: () => s, getDb: () => selDb('reading'), job, dict: async () => {} });
    await expect(h(ev({ dictBatchId: 'x' }), {})).rejects.toThrow(/묶음 id/);
    const noDict = createIntakeOutboxHandler({ getSender: () => s, getDb: () => selDb('reading'), job });
    await expect(noDict(ev({ dictBatchId: ID }), {})).rejects.toThrow(/연결되지/);
  });

  it('[T-P3-102] appr.notify 보류 해제 처리기 — docId가 없으면 아무것도 하지 않는다', async () => {
    const h = createDictHoldHandler(() => { throw new Error('DB를 쓰면 안 됨'); });
    await expect(h({ id: 1, bizKey: 'x', topic: 'appr.notify', payload: {}, attempt: 1 }, {})).resolves.toBeUndefined();
  });
});
