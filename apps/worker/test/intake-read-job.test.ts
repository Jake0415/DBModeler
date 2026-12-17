import { describe, expect, it } from 'vitest';
import { MODEL_DEF_LIMITS } from '@neodb/domain';
import { createIntakeOutboxHandler, createIntakeReadJob, filesDir, INTAKE_READ_JOB, keyPath, runReadModelDef } from '../src/intake/read-model-def.js';
import { createRegistry, queueOptions, type JobSender } from '../src/jobs/registry.js';
import { productionJobs, productionRegistry } from '../src/jobs/index.js';

// T-P2-302 — 읽기 작업 정의 · outbox 처리기 멱등(F-338) · 등록표 · 파일 뿌리.
const ID = '7d1c9a52-3f0e-4b8a-9a61-2c5e8f0d4b13';
/** select().from().where() 한 문장만 흉내 — 묶음 상태 */
const fakeDb = (status: string | null) => ({ select: () => ({ from: () => ({ where: async () => (status ? [{ status }] : []) }) }) }) as never;
const sender = () => {
  const sent: Array<{ name: string; data: object; o: { singletonKey?: string } }> = [];
  const s: JobSender = { send: async (name, data, o) => { sent.push({ name, data, o }); return 'job'; } };
  return { s, sent };
};
const ev = (payload: Record<string, unknown>) => ({ id: 1, bizKey: `intake:${ID}:read`, topic: 'intake.read', payload, attempt: 1 });

describe('읽기 작업 정의', () => {
  it('[RV-R02] 이름 · 시간 제한(readMs + 60초) · 재시도 1 · 업무 키 = 묶음 id(exclusive 큐)', () => {
    const job = createIntakeReadJob(() => { throw new Error('x'); });
    expect(job.name).toBe(INTAKE_READ_JOB);
    expect(job.timeoutSec).toBe(MODEL_DEF_LIMITS.readMs / 1000 + 60);
    expect(job.retry).toMatchObject({ limit: 1, backoff: false });
    expect(job.dedupeKey!({ batchId: ID })).toBe(ID);
    expect(queueOptions(job).policy).toBe('exclusive');
  });

  it('[RV-R02] 제품 등록표 — outbox 전달 · 읽기 작업 둘, bind/unbind 훅', () => {
    expect(productionJobs.map((j) => j.name)).toEqual(['outbox.dispatch', INTAKE_READ_JOB, 'outputs.table_def', 'judge.scan', 'judge.build', 'intake.dict_batch', 'dict.rediag', 'notify.purge', 'rules.impact', 'intake.common_read', 'intake.common_apply', 'intake.common_watch', 'notify.mail_send', 'iam.users_expire', 'org.admin_requests_expire', 'iam.delegations_end', 'iam.expiry_notice', 'catalog.areas_purge', 'intake.dbcat_preview', 'dbcat.preview_purge', 'ops.check', 'ops.retention']);
    const r = productionRegistry();
    expect(typeof r.bind).toBe('function');
    expect(typeof r.unbind).toBe('function');
    expect(createRegistry([]).bind).toBeUndefined();
  });
});

describe('outbox intake.read 처리기 — 멱등(F-338)', () => {
  it('[RV-R02] 같은 outbox 행을 두 번 받아도 같은 업무 키(singletonKey = 묶음 id)로만 넣는다 — pg-boss가 억제', async () => {
    const { s, sent } = sender();
    const h = createIntakeOutboxHandler({ getSender: () => s, getDb: () => fakeDb('reading'), job: createIntakeReadJob(() => { throw new Error('x'); }) });
    await h(ev({ batchId: ID }), {});
    await h(ev({ batchId: ID }), {});
    expect(sent).toEqual([
      { name: INTAKE_READ_JOB, data: { batchId: ID }, o: { singletonKey: ID } },
      { name: INTAKE_READ_JOB, data: { batchId: ID }, o: { singletonKey: ID } },
    ]);
  });

  it('[RV-R02] 묶음이 reading이 아니면(이미 읽음 · 버림 · 없음) 넣지 않는다, 묶음 id가 없으면 던진다(행 재시도)', async () => {
    for (const st of ['ready', 'discarded', null]) {
      const { s, sent } = sender();
      await createIntakeOutboxHandler({ getSender: () => s, getDb: () => fakeDb(st), job: createIntakeReadJob(() => { throw new Error('x'); }) })(ev({ batchId: ID }), {});
      expect(sent).toEqual([]);
    }
    const { s } = sender();
    await expect(createIntakeOutboxHandler({ getSender: () => s, getDb: () => fakeDb('reading'), job: createIntakeReadJob(() => { throw new Error('x'); }) })(ev({}), {})).rejects.toThrow('묶음 id');
  });

  it('[RV-R02] 읽기 작업 — 묶음이 reading이 아니면 아무것도 하지 않는다(skipped)', async () => {
    const db = { select: () => ({ from: () => ({ where: async () => [{ status: 'ready' }] }) }) } as never;
    expect(await runReadModelDef({ db, filesDir: '/tmp' }, ID)).toBe('skipped');
  });
});

describe('파일 뿌리', () => {
  it('[RV-R02] FILES_DIR(없으면 저장소 infra/data/files) · 키가 뿌리 밖이면 거부', () => {
    expect(filesDir({ FILES_DIR: '/data/files' }).replace(/\\/g, '/')).toMatch(/\/data\/files$/);
    expect(filesDir({}).replace(/\\/g, '/')).toMatch(/infra\/data\/files$/);
    expect(() => keyPath('/data/files', '../../etc/passwd')).toThrow('밖');
    expect(() => keyPath('/data/files', '')).toThrow();
  });
});
