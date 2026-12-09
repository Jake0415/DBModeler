import { describe, expect, it } from 'vitest';
import type { ModelFreezeResult, ModelUnfreezeReason } from '@neodb/domain';
import { AppError, fail } from '../../src/common/errors.js';
import { CollabRpcError } from '../../src/model-versions/collab-rpc.client.js';
import { runSubmit, type SubmitSteps } from '../../src/model-versions/submit-flow.js';

/*
 * T-P2-602 — 확정 신청 순서 상태 머신(submit-flow.ts) 단위 시험. 가짜 단계로 실패 지점마다:
 *  - unfreeze 이유(cancelled · check_failed · commit_failed)가 정확히 한 번, DB 칸 비움(release)이 그 앞에 정확히 한 번(③ 고정 칸 기록 실패부터 — TP2602-R3-01)
 *  - RPC(freeze · unfreeze)를 부를 때 열린 트랜잭션 수 0(record · commit · release가 각자 짧은 트랜잭션 — F-422)
 *  - 응답 오류 코드 · detail
 */
type Ev = string;
const F: ModelFreezeResult = { seq: 7, at: '2026-12-08T09:00:00.000Z', hash: 'a'.repeat(64) };

interface Opt {
  freeze?: () => Promise<ModelFreezeResult>;
  record?: () => Promise<void>;
  build?: () => Promise<{ hash: string }>;
  check?: () => Promise<{ detail: { block: number; warn: number; items: never[] }; stdJudged: boolean }>;
  commit?: () => Promise<{ docId: string; snapshotId: string; snapshotHash: string; frozenSeq: number }>;
  expectedSeq?: number;
  release?: () => Promise<void | 'taken'>;
}

function harness(o: Opt = {}) {
  const ev: Ev[] = [];
  let openTx = 0;
  const rpcTx: number[] = [];
  const tx = async <T>(name: string, fn: () => Promise<T>): Promise<T> => {
    openTx++;
    ev.push(`${name}:begin`);
    try { return await fn(); } finally { openTx--; ev.push(`${name}:end`); }
  };
  const steps: SubmitSteps<{ expectedSeq: number }, { hash: string }, { detail: { block: number; warn: number; items: never[] }; stdJudged: boolean }> = {
    pre: async () => ({ expectedSeq: o.expectedSeq ?? 10 }),
    freeze: async () => { rpcTx.push(openTx); ev.push('freeze'); return (o.freeze ?? (async () => F))(); },
    record: () => tx('record', o.record ?? (async () => undefined)),
    build: async () => (o.build ?? (async () => ({ hash: F.hash })))(),
    check: async () => (o.check ?? (async () => ({ detail: { block: 0, warn: 0, items: [] }, stdJudged: true })))(),
    commit: () => tx('commit', o.commit ?? (async () => ({ docId: 'REQ-2026-0001', snapshotId: 's', snapshotHash: `sha256:${F.hash}`, frozenSeq: F.seq }))),
    release: (_p, reason: ModelUnfreezeReason) => tx(`release(${reason})`, o.release ?? (async () => undefined)),
    unfreeze: async (_p, reason: ModelUnfreezeReason) => { rpcTx.push(openTx); ev.push(`unfreeze(${reason})`); },
  };
  return { steps, ev, rpcTx, unfreezes: () => ev.filter((e) => e.startsWith('unfreeze(')), releases: () => ev.filter((e) => e.startsWith('release(') && e.endsWith(':begin')) };
}

async function codeOf(p: Promise<unknown>): Promise<{ code: string; detail?: unknown; status: number }> {
  try { await p; } catch (e) {
    if (e instanceof AppError) { const r = e.getResponse() as { code: string; detail?: unknown }; return { code: r.code, detail: r.detail, status: e.getStatus() }; }
    throw e;
  }
  throw new Error('던지지 않음');
}

describe('[ARCH-13.1] 확정 신청 순서(고정 → 검증 → 커밋)', () => {
  it('[F-548] 커밋 실패인데 DB 칸이 다른 시도 것(release taken — 같은 키 재시도가 이어받음) → 원래 오류 · unfreeze 보내지 않음', async () => {
    const h = harness({ commit: async () => { throw fail('CONFLICT_FROZEN'); }, release: async () => 'taken' });
    expect((await codeOf(runSubmit(h.steps))).code).toBe('CONFLICT_FROZEN');
    expect(h.releases()).toEqual(['release(commit_failed):begin']);
    expect(h.unfreezes()).toEqual([]);
  });

  it('[ARCH-13.1] 정상 — freeze → record → commit, unfreeze 없음 · RPC 때 열린 트랜잭션 0', async () => {
    const h = harness();
    const r = await runSubmit(h.steps);
    expect(r.frozenSeq).toBe(7);
    expect(h.ev).toEqual(['freeze', 'record:begin', 'record:end', 'commit:begin', 'commit:end']);
    expect(h.unfreezes()).toEqual([]);
    expect(h.rpcTx).toEqual([0]);
  });

  it('[ARCH-13.1] freeze 시간 초과 · 연결 실패 · 모양 틀림 → 503 + unfreeze(cancelled) 한 번(고정이 걸렸을 수 있음), DB 칸 비움 없음', async () => {
    for (const kind of ['timeout', 'network', 'malformed'] as const) {
      const h = harness({ freeze: async () => { throw new CollabRpcError({ kind }); } });
      expect((await codeOf(runSubmit(h.steps))).code).toBe('SERVER_UNAVAILABLE');
      expect(h.unfreezes()).toEqual(['unfreeze(cancelled)']);
      expect(h.releases()).toEqual([]);
      expect(h.rpcTx.every((n) => n === 0)).toBe(true);
    }
    const http = harness({ freeze: async () => { throw new CollabRpcError({ kind: 'http', status: 401 }); } });
    expect((await codeOf(runSubmit(http.steps))).code).toBe('SERVER_UNAVAILABLE');
    expect(http.unfreezes()).toEqual(['unfreeze(cancelled)']);
  });

  it('[D-040] freeze 거부 — frozen_other_key 409 FROZEN · not_edit 409 STATE · not_found 404, 해제 없음(고정이 없다)', async () => {
    const cases = [['frozen_other_key', 'CONFLICT_FROZEN', 409], ['not_edit', 'CONFLICT_STATE', 409], ['not_found', 'NOT_FOUND', 404]] as const;
    for (const [reason, code, status] of cases) {
      const h = harness({ freeze: async () => { throw new CollabRpcError({ kind: 'refused', reason }); } });
      const e = await codeOf(runSubmit(h.steps));
      expect([e.code, e.status]).toEqual([code, status]);
      expect(h.unfreezes()).toEqual([]);
      expect(h.releases()).toEqual([]);
    }
  });
  it('[TPG6F10-03] freeze 거부를 refused 단계가 다시 판정 — AppError면 그것(CONFLICT_DUPLICATE) · null이면 기본 변환 · 어느 쪽도 해제 없음 · 전송 실패에는 부르지 않음', async () => {
    const seen: string[] = [];
    const dup = new AppError(409, 'CONFLICT_DUPLICATE', '이미 진행 중인 확정 신청이 있습니다', undefined, { reason: 'in_review', state: 'review' });
    for (const [mapped, code] of [[dup, 'CONFLICT_DUPLICATE'], [null, 'CONFLICT_STATE']] as const) {
      const h = harness({ freeze: async () => { throw new CollabRpcError({ kind: 'refused', reason: 'not_edit' }); } });
      h.steps.refused = async (_p, e) => { seen.push(e.outcome.kind === 'refused' ? e.outcome.reason : e.outcome.kind); return mapped; };
      const e = await codeOf(runSubmit(h.steps));
      expect(e.code).toBe(code);
      expect(h.unfreezes()).toEqual([]);
      expect(h.releases()).toEqual([]);
    }
    const t = harness({ freeze: async () => { throw new CollabRpcError({ kind: 'timeout' }); } });
    t.steps.refused = async () => { seen.push('timeout'); return dup; };
    expect((await codeOf(runSubmit(t.steps))).code).toBe('SERVER_UNAVAILABLE');
    expect(seen).toEqual(['not_edit', 'not_edit']);
  });

  it('[D-040][TP2602-R3-01] 고정 칸 기록 실패(그사이 상태 바뀜 · 기록 트랜잭션 오류) → 원래 오류 · release(cancelled) → unfreeze(cancelled) 순서로 한 번씩 · RPC 때 열린 트랜잭션 0', async () => {
    const h = harness({ record: async () => { throw fail('CONFLICT_STALE_REVISION'); } });
    expect((await codeOf(runSubmit(h.steps))).code).toBe('CONFLICT_STALE_REVISION');
    expect(h.ev.slice(-3)).toEqual(['release(cancelled):begin', 'release(cancelled):end', 'unfreeze(cancelled)']);
    expect(h.releases()).toEqual(['release(cancelled):begin']);
    expect(h.unfreezes()).toEqual(['unfreeze(cancelled)']);
    expect(h.rpcTx).toEqual([0, 0]);
    // AppError가 아닌 오류(연결 끊김 등)도 그대로 던지고 같은 해제
    const boom = new Error('기록 트랜잭션 실패');
    const g = harness({ record: async () => { throw boom; } });
    await expect(runSubmit(g.steps)).rejects.toBe(boom);
    expect([g.releases(), g.unfreezes()]).toEqual([['release(cancelled):begin'], ['unfreeze(cancelled)']]);
  });

  it('[TP2602-R3-01] 고정 칸 기록 실패인데 DB 칸이 다른 시도 것(release taken) → 원래 오류 · unfreeze 보내지 않음', async () => {
    const h = harness({ record: async () => { throw fail('CONFLICT_FROZEN'); }, release: async () => 'taken' });
    expect((await codeOf(runSubmit(h.steps))).code).toBe('CONFLICT_FROZEN');
    expect(h.releases()).toEqual(['release(cancelled):begin']);
    expect(h.unfreezes()).toEqual([]);
  });

  it('[D-040] 고정 순번 > expectedSeq → 409 STALE(detail.frozenSeq) · release → unfreeze(cancelled) 순서로 한 번씩', async () => {
    const h = harness({ expectedSeq: 6 });
    const e = await codeOf(runSubmit(h.steps));
    expect(e.code).toBe('CONFLICT_STALE_REVISION');
    expect(e.detail).toEqual({ frozenSeq: 7 });
    expect(h.ev.slice(-3)).toEqual(['release(cancelled):begin', 'release(cancelled):end', 'unfreeze(cancelled)']);
    expect(h.unfreezes()).toEqual(['unfreeze(cancelled)']);
    expect(h.releases()).toEqual(['release(cancelled):begin']);
  });

  it('[ARCH-13.1] 해시 불일치 · 문서 재구성 실패 → 500 + commit_failed 한 번', async () => {
    const a = harness({ build: async () => ({ hash: 'b'.repeat(64) }) });
    expect((await codeOf(runSubmit(a.steps))).code).toBe('SERVER_INTERNAL');
    expect(a.unfreezes()).toEqual(['unfreeze(commit_failed)']);
    expect(a.releases()).toEqual(['release(commit_failed):begin']);
    const b = harness({ build: async () => { throw new Error('깨진 갱신'); } });
    expect((await codeOf(runSubmit(b.steps))).code).toBe('SERVER_INTERNAL');
    expect(b.unfreezes()).toEqual(['unfreeze(commit_failed)']);
  });

  it('[M-6] 막음 > 0 → 422 VALIDATION_MODEL_CHECK(detail 그대로) + check_failed 한 번 · 표준 판정 못 함 → 503 + check_failed', async () => {
    const detail = { block: 2, warn: 1, items: [] as never[] };
    const a = harness({ check: async () => ({ detail, stdJudged: true }) });
    const e = await codeOf(runSubmit(a.steps));
    expect([e.code, e.status]).toEqual(['VALIDATION_MODEL_CHECK', 422]);
    expect(e.detail).toEqual(detail);
    expect(a.unfreezes()).toEqual(['unfreeze(check_failed)']);
    const b = harness({ check: async () => ({ detail: { block: 0, warn: 0, items: [] }, stdJudged: false }) });
    expect((await codeOf(runSubmit(b.steps))).code).toBe('SERVER_UNAVAILABLE');
    expect(b.unfreezes()).toEqual(['unfreeze(check_failed)']);
    expect(b.releases()).toEqual(['release(check_failed):begin']);
  });

  it('[ARCH-13.1] 커밋 실패(권한 회수 등) → 원래 오류 + commit_failed 한 번, unfreeze는 커밋 트랜잭션이 끝난 뒤(열린 트랜잭션 0)', async () => {
    const h = harness({ commit: async () => { throw fail('FORBIDDEN_STALE_PERMISSION'); } });
    expect((await codeOf(runSubmit(h.steps))).code).toBe('FORBIDDEN_STALE_PERMISSION');
    expect(h.unfreezes()).toEqual(['unfreeze(commit_failed)']);
    expect(h.ev.indexOf('commit:end')).toBeLessThan(h.ev.indexOf('unfreeze(commit_failed)'));
    expect(h.rpcTx.every((n) => n === 0)).toBe(true);
  });

  it('[ARCH-13.1] 미리 검사 실패 → RPC를 부르지 않는다', async () => {
    const h = harness();
    h.steps.pre = async () => { throw fail('CONFLICT_STATE', { action: '확정 신청' }); };
    expect((await codeOf(runSubmit(h.steps))).code).toBe('CONFLICT_STATE');
    expect(h.ev).toEqual([]);
  });
});
