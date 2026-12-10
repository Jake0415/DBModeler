// 행위자 거절(409 SESSION_ACTOR_MISMATCH) — T-P3-003 수정 1(TP3003-02 · 03).
// ① 화면의 실패 해석은 행위자 거절을 업무 409(상태 충돌 · 중복 등)보다 앞에서 거른다 — 안내는 셸(ActorMismatchWatch)이 한 번만 한다
// ② 멱등 키는 계정 정체(epoch)에 묶인다 — 정체가 바뀌면 새 키, 이전 요청의 늦은 응답이 키를 되살리거나 새 키를 지우지 않는다
import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { ApiClient } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { meOf } from './fixtures';
import { actorRefused } from '../src/session/actor';
import { applyIdentity, ME_QUERY_KEY } from '../src/session/sessionIdentity';
import { myPwFailure } from '../src/session/authError';
import { idemKeyFor } from '../src/lib/idempotency';
import { transitionFailure } from '../src/pages/approvals/apprRules';
import { nextOutcome, submitOutcome, withdrawOutcome } from '../src/pages/model-confirm/confirmRules';
import { sysFailure } from '../src/pages/settings/system/sysRules';
import { areaFailure } from '../src/pages/system/areaRules';
import { workFailure } from '../src/pages/model/workRules';
import { submitFailure } from '../src/pages/dictionary/request/submit';
import { downloadFailOf } from '../src/pages/ddl/ddlRules';
import { stateFailure } from '../src/pages/standardize/rules';
import { dropStaleKeys, newFlowState } from '../src/pages/standardize/flow';
import { apiCheckpointPort, restoreErrorOf } from '../src/pages/model/history/apiCheckpointPort';
import { iamFailure } from '../src/session/iamError';

const E: ApiError = { code: 'SESSION_ACTOR_MISMATCH', message: '요청을 처리하지 않았습니다. 이 화면을 연 뒤 로그인한 계정이 바뀌었습니다. 화면을 새로 고친 뒤 다시 하세요', detail: { reason: 'mismatch' } };
const AR = { ok: false as const, status: 409, error: E };

/** 정체 epoch를 하나 올린다(D-056 applyIdentity — 계정이 바뀜) */
function bumpEpoch() {
  const qc = new QueryClient();
  qc.setQueryData(ME_QUERY_KEY, meOf('tmodin'));
  expect(applyIdentity(qc, meOf('tda'))).toBe(true);
}

describe('① 행위자 거절은 업무 409보다 앞에서 거른다(TP3003-02)', () => {
  it('공용 판별 — 409 + SESSION_ACTOR_MISMATCH만', () => {
    expect(actorRefused(AR)).toBe(true);
    expect(actorRefused({ status: 409, error: { code: 'CONFLICT_STATE' } })).toBe(false);
    expect(actorRefused({ status: 403, error: { code: 'SESSION_ACTOR_MISMATCH' } })).toBe(false);
    expect(actorRefused(undefined)).toBe(false);
    expect(actorRefused({ status: 409 })).toBe(false);
  });

  it('결재 처리(apprRules) — ‘문서 상태가 바뀌었습니다’로 해석하지 않는다', () => {
    const ctx = { kind: 'approve' as const, doc: { id: 'A-1', type: 'model', step: 's1' } as never, me: meOf('tda'), nowStep: null };
    expect(transitionFailure(AR, ctx)).toEqual({ kind: 'actor' });
    expect(transitionFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: 'x' } }, ctx).kind).toBe('toast');
  });

  it('모델 확정(confirmRules) — 확정 신청 · 다음 버전 · 회수 모두 화면 안내 없음 · 키는 확정', () => {
    expect(submitOutcome(AR)).toEqual({ kind: 'actor' });
    const n = nextOutcome(AR, 1);
    expect(n.ok === false && n.quiet).toBe(true);
    expect(n.ok === false && n.settled).toBe(true);
    expect(withdrawOutcome(AR, 'A-1')).toEqual({ ok: false, text: '', quiet: true });
    expect(withdrawOutcome({ ok: false, status: 409, error: { code: 'CONFLICT_STATE', message: 'x' } }, 'A-1').quiet).toBeUndefined();
  });

  it('설정 · 영역 · 작업 상태 · 마이페이지 · 사용자 관리 — 거절 갈래', () => {
    expect(sysFailure(AR, 'save')).toEqual({ kind: 'actor' });
    expect(areaFailure(AR, 'save')).toEqual({ kind: 'actor' });
    expect(workFailure(AR)).toEqual({ kind: 'actor' });
    expect(myPwFailure(AR)).toEqual({ kind: 'actor' });
    expect(iamFailure(AR, 'stop')).toEqual({ kind: 'actor' });
  });

  it('사전 신청 · DDL 내려받기 · 표준 맞추기 · 시점 복원 — 문구 없음(quiet)', () => {
    expect(submitFailure(409, E, [])).toEqual({ text: '', marks: {}, retry: false, quiet: true });
    expect(downloadFailOf(409, E, { kind: 'confirmed', ver: 1 } as never)).toEqual({ text: '', reload: false, quiet: true });
    expect(stateFailure(409, E)).toEqual({ text: '', readOnly: true, quiet: true });
    expect(restoreErrorOf(409, E)).toEqual({ why: '', quiet: true });
  });
});

describe('② 멱등 키는 계정 정체에 묶인다(TP3003-03)', () => {
  it('공용 키 상태 — 정체가 바뀌면 같은 본문이어도 새 키', () => {
    let n = 0;
    const gen = () => `k${++n}`;
    const a = idemKeyFor(null, 'sig', gen);
    expect(idemKeyFor(a.state, 'sig', gen).key).toBe('k1');
    bumpEpoch();
    expect(idemKeyFor(a.state, 'sig', gen).key).toBe('k2');
  });

  it('표준 맞추기 흐름 — 정체가 바뀌면 보관한 키 · 결과 모름 본문을 버린다', () => {
    const st = newFlowState();
    st.keys.set('s', 'old');
    st.pending = { basis: {} as never, picks: [], key: 'old' };
    dropStaleKeys(st);
    expect(st.keys.get('s')).toBe('old');
    bumpEpoch();
    dropStaleKeys(st);
    expect(st.keys.size).toBe(0);
    expect(st.pending).toBeNull();
  });

  /** 시점 복원 포트 — 응답을 손으로 풀어 주는 가짜 api */
  function portWithManualReplies() {
    const keys: string[] = [];
    const waits: Array<(r: unknown) => void> = [];
    const api = {
      call: (_op: string, o: { headers: Record<string, string> }) => {
        keys.push(o.headers['Idempotency-Key']!);
        return new Promise((res) => waits.push(res));
      },
    } as unknown as ApiClient;
    const port = apiCheckpointPort(api);
    const req = { area: 'A1', ver: 2, cp: { id: 'cp1' }, keys: 'all', baseSeq: 3 } as never;
    return { keys, waits, restore: () => port.restore(req) };
  }
  const unclear = { ok: false, status: 503, error: { code: 'INTERNAL', message: 'x' } };
  const settled = { ok: false, status: 400, error: { code: 'VALIDATION', message: 'x' } };

  it('시점 복원 포트 — 결과 모름이면 같은 키, 정체가 바뀌면 새 키', async () => {
    const p = portWithManualReplies();
    const r1 = p.restore();
    p.waits[0]!(unclear);
    await r1;
    const r2 = p.restore();
    p.waits[1]!(unclear);
    await r2;
    expect(p.keys[1]).toBe(p.keys[0]);
    bumpEpoch();
    const r3 = p.restore();
    p.waits[2]!(unclear);
    await r3;
    expect(p.keys[2]).not.toBe(p.keys[0]);
  });

  it('시점 복원 포트 — 이전 계정 요청의 늦은 응답이 키를 되살리지도 새 계정의 키를 지우지도 않는다', async () => {
    const p = portWithManualReplies();
    const old = p.restore(); // 이전 계정 — 키 A, 응답 대기
    bumpEpoch();
    const cur = p.restore(); // 새 계정 — 키 B
    expect(p.keys[1]).not.toBe(p.keys[0]);
    p.waits[0]!(settled); // 이전 요청의 늦은 확정 응답 — B를 지우면 안 된다
    await old;
    p.waits[1]!(unclear); // 새 요청은 결과 모름 — 같은 본문은 B로 다시
    await cur;
    const again = p.restore();
    p.waits[2]!(unclear);
    await again;
    expect(p.keys[2]).toBe(p.keys[1]);
    // 이전 요청이 결과 모름으로 늦게 와도 A가 되살아나지 않는다
    const q = portWithManualReplies();
    const o2 = q.restore();
    bumpEpoch();
    q.waits[0]!(unclear);
    await o2;
    const n2 = q.restore();
    q.waits[1]!(unclear);
    await n2;
    expect(q.keys[1]).not.toBe(q.keys[0]);
  });
});
