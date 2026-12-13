import { describe, expect, it } from 'vitest';
import { OUTBOX_MAX_ATTEMPTS, OUTBOX_TOPICS, outboxRetryDelaySec } from '@neodb/domain';
import { OUTBOX_DISPATCH, OUTBOX_LIMITS, createOutboxDispatchJob, outboxNextDelaySec } from '../src/jobs/outbox.js';
import { productionJobs, productionRegistry } from '../src/jobs/index.js';
import { queueOptions } from '../src/jobs/registry.js';

// T-P2-201 outbox 전달 작업(설계 §13.5) — 정의 · 재시도 규칙. 전달 · 재시도 · 실패 목록 동작은 integration/outbox.test.ts.
describe('outbox.dispatch 정의', () => {
  it('[ARCH-13.5] 이름 outbox.dispatch(<모듈>.<동작>) · 시간 제한 · 재시도 — 업무 키 없이(행 잠금 SKIP LOCKED로 겹침을 막는다)', () => {
    const job = createOutboxDispatchJob(() => { throw new Error('풀 없음'); });
    expect(job.name).toBe(OUTBOX_DISPATCH);
    expect(OUTBOX_DISPATCH).toBe('outbox.dispatch');
    expect(job.timeoutSec).toBe(120);
    expect(job.retry).toMatchObject({ limit: 3, delaySec: 10, backoff: true });
    expect(queueOptions(job).policy).toBe('standard');
  });

  it('[ARCH-13.5] 행 재시도 규칙이 @neodb/domain과 같다 — 시도 상한 · 30초 × 2^(n−1) · 최대 1시간 · topic 목록', () => {
    expect(OUTBOX_LIMITS.maxAttempts).toBe(OUTBOX_MAX_ATTEMPTS);
    expect(OUTBOX_LIMITS.topics).toEqual(OUTBOX_TOPICS);
    for (const n of [1, 2, 3, 5, 8, 20]) expect(outboxNextDelaySec(n)).toBe(outboxRetryDelaySec(n));
    expect([1, 2, 3, 8].map(outboxNextDelaySec)).toEqual([30, 60, 120, 3600]);
  });

  it('[ARCH-13.5] 제품 등록표에 outbox.dispatch가 있다(topic 처리기는 intake.read · dict.applied · appr.notify — 나머지는 전달 표시만)', () => {
    expect(productionJobs.map((j) => j.name)).toEqual(['outbox.dispatch', 'intake.read_model_def', 'outputs.table_def', 'judge.scan', 'judge.build', 'intake.dict_batch', 'dict.rediag', 'notify.purge', 'rules.impact', 'intake.common_read', 'intake.common_apply', 'intake.common_watch', 'notify.mail_send', 'iam.users_expire', 'org.admin_requests_expire', 'iam.delegations_end', 'iam.expiry_notice']);
    expect(productionRegistry().get('outbox.dispatch')).toBeDefined();
  });
});

describe('제품 outbox.dispatch — 앱 계정 풀(DATABASE_URL)', () => {
  const ctx = { id: 'j1', name: 'outbox.dispatch', retryCount: 0, signal: new AbortController().signal };
  it('[ARCH-13.5] DATABASE_URL이 없으면 이유를 보이며 실패한다(다른 주소로 넘어가지 않음)', async () => {
    const old = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      await expect(productionJobs[0]!.handler({} as never, ctx)).rejects.toThrow(/DATABASE_URL이 없습니다/);
    } finally {
      if (old !== undefined) process.env.DATABASE_URL = old;
    }
  });

  it('[ARCH-13.5] 주소가 있으면 그 주소로 풀을 만들어 붙는다(닿지 않는 주소 → 연결 오류 = 작업 재시도 대상)', async () => {
    const old = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgres://neodb_app:x@127.0.0.1:1/none';
    try {
      await expect(productionJobs[0]!.handler({} as never, ctx)).rejects.toThrow(/ECONNREFUSED|connect/);
    } finally {
      if (old === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = old;
    }
  });
});
