import { describe, expect, it } from 'vitest';
import type { WorkState } from '@neodb/domain';
import { canSetWork, isWorkStale, nextWork, planWorkSet, workLabel, workRevOf, workStateOf, workTouch } from '@neodb/rules';

// T-P2-G6F12 작성 상태(FB-3) 판정 — 목업 app.js 703 ~ 719(workState · workLabel · workSet · workTouch). FE(배지 · 칩) · BE(PUT work)가 함께 쓴다.
const T1 = '2026-12-01T00:00:00.000Z';
const T2 = '2026-12-09T03:00:00.000Z';
const doing: WorkState = { ver: 3, st: 'doing', rev: 1, startAt: T1 };
const done: WorkState = { ver: 3, st: 'done', rev: 2, startAt: T1, doneAt: T2, by: 'tmod' };
const edit = { state: 'edit', ver: 3 } as const;

describe('workStateOf — 기록 · 잠금 · 엔터티 수로 지금 상태', () => {
  it('[BH-model-528] 기록이 이 버전 것이면 그대로(작업 중 · 작업 완료) — 잠금 edit', () => {
    expect(workStateOf(doing, edit, 0)).toEqual({ st: 'doing', lock: 'edit', rev: 1, startAt: T1 });
    expect(workStateOf(done, edit, 5)).toEqual({ st: 'done', lock: 'edit', rev: 2, startAt: T1, doneAt: T2, by: 'tmod' });
  });

  it('[BH-system-019][BH-system-076] 기록 없음 — 엔터티가 있으면 작업 중(seed), 없으면 작업 전(빈 영역 · 테이블 수 0)', () => {
    expect(workStateOf(null, edit, 4)).toEqual({ st: 'doing', lock: 'edit', rev: 0, startAt: '', seed: true });
    expect(workStateOf(undefined, edit, 0)).toEqual({ st: 'todo', lock: 'edit', rev: 0, startAt: '', seed: false });
  });

  it('[BH-model-528] 다른 버전의 기록은 기록 없음으로 본다(판마다 따로)', () => {
    expect(workStateOf({ ...done, ver: 2 }, edit, 0)).toEqual({ st: 'todo', lock: 'edit', rev: 0, startAt: '', seed: false });
    expect(workStateOf({ ...done, ver: 2 }, edit, 1).st).toBe('doing');
  });

  it('[BH-model-528] 기록의 st가 todo면 기록 없음과 같이 추정한다(목업은 doing · done만 그대로 쓴다)', () => {
    expect(workStateOf({ ver: 3, st: 'todo', rev: 4 }, edit, 2)).toEqual({ st: 'doing', lock: 'edit', rev: 4, startAt: '', seed: true });
  });

  it('[BH-system-019] 잠금(결재 중 · 확정)이 우선 — 항상 작업 완료, 직접 표시가 아니면 auto + 완료일 = 신청일', () => {
    expect(workStateOf(null, { state: 'review', ver: 3, step: 'da', docDay: '2026-12-08' }, 2)).toEqual({ st: 'done', lock: 'review', rev: 0, auto: true, startAt: '', doneAt: '2026-12-08' });
    expect(workStateOf(doing, { state: 'confirmed', ver: 3, docDay: '2026-12-08' }, 2)).toEqual({ st: 'done', lock: 'confirmed', rev: 1, auto: true, startAt: T1, doneAt: '2026-12-08' });
    expect(workStateOf(done, { state: 'review', ver: 3, step: 'biz', docDay: '2026-12-08' }, 2)).toEqual({ st: 'done', lock: 'review', rev: 2, auto: false, startAt: T1, doneAt: T2, by: 'tmod' });
    expect(workStateOf(null, { state: 'confirmed', ver: 3 }, 0)).toEqual({ st: 'done', lock: 'confirmed', rev: 0, auto: true, startAt: '', doneAt: '' });
  });
});

describe('workLabel — 한 배지로 합친 이름(app.js 713)', () => {
  it('[BH-system-019] 결재 중 = 검토 중(단계) — 기록이 무엇이든 잠금이 우선', () => {
    expect(workLabel(doing, { state: 'review', ver: 3, step: 'da' }, 2)).toEqual({ st: 'review', text: '검토 중(DA 승인)', tone: 'info' });
    expect(workLabel(null, { state: 'review', ver: 3, step: 'biz' }, 0)).toEqual({ st: 'review', text: '검토 중(업무 검토)', tone: 'info' });
    expect(workLabel(done, { state: 'review', ver: 3, step: 'final' }, 0).text).toBe('검토 중(최종 승인)');
    expect(workLabel(done, { state: 'review', ver: 3 }, 0).text).toBe('검토 중()');
  });

  it('[BH-system-019] 확정 = 확정 v<n> — 확정 영역이 ‘작업 중’으로 보이지 않는다(엔터티가 있어도)', () => {
    expect(workLabel(null, { state: 'confirmed', ver: 5 }, 12)).toEqual({ st: 'confirmed', text: '확정 v5', tone: 'success' });
    expect(workLabel({ ...doing, ver: 5 }, { state: 'confirmed', ver: 5 }, 12).st).toBe('confirmed');
  });

  it('[BH-model-528][BH-system-019] 작업 버전 — 작업 완료 · 결재 전 / 작업 중 / 작업 전', () => {
    expect(workLabel(done, edit, 3)).toEqual({ st: 'done', text: '작업 완료 · 결재 전', tone: 'violet' });
    expect(workLabel(doing, edit, 3)).toEqual({ st: 'doing', text: '작업 중', tone: 'none' });
    expect(workLabel(null, edit, 3)).toEqual({ st: 'doing', text: '작업 중', tone: 'none' });
    expect(workLabel(null, edit, 0)).toEqual({ st: 'todo', text: '작업 전', tone: 'warning' });
  });
});

describe('canSetWork — 보관 · 삭제 · 잠긴 영역은 바꾸지 않는다(F3-01)', () => {
  it('[BH-model-532] 작업 버전 · 살아 있는 영역만 허용', () => {
    expect(canSetWork('edit', false, false)).toEqual({ ok: true });
  });

  it('[BH-model-532] 거부 이유 — 삭제 > 보관 > 결재 중 · 확정', () => {
    expect(canSetWork('edit', false, true)).toEqual({ ok: false, reason: 'deleted' });
    expect(canSetWork('edit', true, false)).toEqual({ ok: false, reason: 'archived' });
    expect(canSetWork('review', false, false)).toEqual({ ok: false, reason: 'review' });
    expect(canSetWork('confirmed', false, false)).toEqual({ ok: false, reason: 'confirmed' });
    expect(canSetWork('review', true, true)).toEqual({ ok: false, reason: 'deleted' });
    expect(canSetWork('confirmed', true, false)).toEqual({ ok: false, reason: 'archived' });
  });
});

describe('nextWork — 바뀔 때마다 rev + 1(F3-06) · 시작일 · 완료일 · 표시한 사람', () => {
  it('[BH-model-530] 기록 없음 → 작업 완료: rev 1 · 시작 = 완료 = 지금 · by', () => {
    expect(nextWork(null, 'done', { ver: 3, now: T2, by: 'tmod' })).toEqual({ ver: 3, st: 'done', rev: 1, startAt: T2, doneAt: T2, by: 'tmod' });
  });

  it('[BH-model-530] 작업 중 → 작업 완료: 시작일은 그대로, rev + 1', () => {
    expect(nextWork(doing, 'done', { ver: 3, now: T2, by: 'tmod' })).toEqual({ ver: 3, st: 'done', rev: 2, startAt: T1, doneAt: T2, by: 'tmod' });
  });

  it('[BH-model-531] 작업 완료 풀기: doneAt · by를 지운다, rev + 1, 시작일 그대로', () => {
    const w = nextWork(done, 'doing', { ver: 3, now: '2026-12-10T00:00:00.000Z', by: 'tda' });
    expect(w).toEqual({ ver: 3, st: 'doing', rev: 3, startAt: T1 });
    expect('doneAt' in w || 'by' in w).toBe(false);
  });

  it('[BH-model-528] 다른 버전 기록은 이어받지 않는다 — rev 1 · 시작일 새로', () => {
    expect(nextWork({ ...done, ver: 2 }, 'doing', { ver: 3, now: T2, by: 'tmod' })).toEqual({ ver: 3, st: 'doing', rev: 1, startAt: T2 });
  });

  it('[F-1145] 시계가 어긋나 지금이 시작일보다 앞서도 완료일 ≥ 시작일(model_versions_work_ck)', () => {
    const late = { ver: 3, st: 'doing' as const, rev: 1, startAt: '2026-12-10T00:00:05.000Z' };
    const w = nextWork(late, 'done', { ver: 3, now: '2026-12-10T00:00:01.000Z', by: 'tmod' });
    expect(w).toEqual({ ver: 3, st: 'done', rev: 2, startAt: '2026-12-10T00:00:05.000Z', doneAt: '2026-12-10T00:00:05.000Z', by: 'tmod' });
    // 시각 꼴이 달라도(오프셋) 시각으로 비교한다
    const off = nextWork({ ...late, startAt: '2026-12-10T09:00:05+09:00' }, 'done', { ver: 3, now: '2026-12-10T00:00:06.000Z', by: 'tmod' });
    expect(off.doneAt).toBe('2026-12-10T00:00:06.000Z');
  });

  it('[BH-model-530] 입력을 바꾸지 않는다(순수)', () => {
    const before = JSON.stringify(done);
    nextWork(done, 'doing', { ver: 3, now: T2, by: 'tmod' });
    expect(JSON.stringify(done)).toBe(before);
  });
});

describe('rev 비교 · 저장 때 자동 기록', () => {
  it('[BH-model-533] workRevOf — 이 버전 기록의 rev, 없으면 0', () => {
    expect(workRevOf(done, 3)).toBe(2);
    expect(workRevOf(done, 4)).toBe(0);
    expect(workRevOf(null, 3)).toBe(0);
    expect(workRevOf(undefined, 3)).toBe(0);
  });

  it('[BH-model-533] isWorkStale — 화면이 본 rev와 다르면 다른 곳에서 바뀐 것(409)', () => {
    expect(isWorkStale(done, 3, 2)).toBe(false);
    expect(isWorkStale(done, 3, 1)).toBe(true);
    expect(isWorkStale(null, 3, 0)).toBe(false);
    expect(isWorkStale(null, 3, 1)).toBe(true);
    expect(isWorkStale({ ...done, ver: 2 }, 3, 2)).toBe(true);
  });

  it('[BH-model-534] workTouch — 정상 첫 저장은 작업 중 + 시작일(F3-04), 기록이 있으면 그대로(null)', () => {
    const live = { state: 'edit', archived: false, deleted: false } as const;
    const c = { ver: 3, now: T2, by: 'tmod' };
    expect(workTouch(null, live, c)).toEqual({ ver: 3, st: 'doing', rev: 1, startAt: T2 });
    expect(workTouch({ ...done, ver: 2 }, live, c)).toEqual({ ver: 3, st: 'doing', rev: 1, startAt: T2 });
    expect(workTouch(doing, live, c)).toBeNull();
    expect(workTouch(done, live, c)).toBeNull();
  });

  it('[BH-model-534] workTouch — 보관 · 삭제 · 잠긴 영역은 기록하지 않는다(app.js 714 · 719 workTouch → workSet F3-01, canSetWork와 같은 판정)', () => {
    const live = { state: 'edit', archived: false, deleted: false } as const;
    const c = { ver: 3, now: T2, by: 'tmod' };
    expect(workTouch(null, { ...live, archived: true }, c)).toBeNull();
    expect(workTouch(null, { ...live, deleted: true }, c)).toBeNull();
    expect(workTouch(null, { ...live, state: 'review' }, c)).toBeNull();
    expect(workTouch(null, { ...live, state: 'confirmed' }, c)).toBeNull();
    for (const t of [{ ...live, archived: true }, { ...live, deleted: true }, { ...live, state: 'review' as const }, live]) {
      expect(workTouch(null, t, c) !== null, JSON.stringify(t)).toBe(canSetWork(t.state, t.archived, t.deleted).ok);
    }
  });
});

describe('planWorkSet — PUT …/work 한 번의 판정(거부 → rev 다름 → 그대로 → 기록)', () => {
  const ctx = { ver: 3, now: T2, by: 'tmod' };
  const live = { state: 'edit', archived: false, deleted: false } as const;

  it('[BH-model-532] 잠김 · 보관 · 삭제가 먼저 — rev가 달라도 거부 이유를 돌려준다', () => {
    expect(planWorkSet(doing, { ...live, state: 'review' }, { st: 'done', expectRev: 99 }, ctx)).toEqual({ kind: 'deny', reason: 'review' });
    expect(planWorkSet(doing, { ...live, state: 'confirmed' }, { st: 'done', expectRev: 1 }, ctx)).toEqual({ kind: 'deny', reason: 'confirmed' });
    expect(planWorkSet(doing, { ...live, archived: true }, { st: 'done', expectRev: 1 }, ctx)).toEqual({ kind: 'deny', reason: 'archived' });
    expect(planWorkSet(doing, { ...live, deleted: true }, { st: 'done', expectRev: 1 }, ctx)).toEqual({ kind: 'deny', reason: 'deleted' });
  });

  it('[BH-model-533] 화면이 본 rev와 다르면 stale — 지금 기록을 함께 돌려준다(화면이 새로 맞춘다)', () => {
    expect(planWorkSet(done, live, { st: 'doing', expectRev: 1 }, ctx)).toEqual({ kind: 'stale', work: done });
    expect(planWorkSet(null, live, { st: 'done', expectRev: 3 }, ctx)).toEqual({ kind: 'stale', work: null });
    expect(planWorkSet({ ...done, ver: 2 }, live, { st: 'done', expectRev: 2 }, ctx)).toEqual({ kind: 'stale', work: null });
  });

  it('[BH-model-530][BH-model-531] 기록 — 작업 완료 표시 · 풀기(rev + 1)', () => {
    expect(planWorkSet(doing, live, { st: 'done', expectRev: 1 }, ctx)).toEqual({ kind: 'set', work: { ver: 3, st: 'done', rev: 2, startAt: T1, doneAt: T2, by: 'tmod' } });
    expect(planWorkSet(done, live, { st: 'doing', expectRev: 2 }, ctx)).toEqual({ kind: 'set', work: { ver: 3, st: 'doing', rev: 3, startAt: T1 } });
    expect(planWorkSet(null, live, { st: 'done', expectRev: 0 }, ctx)).toEqual({ kind: 'set', work: { ver: 3, st: 'done', rev: 1, startAt: T2, doneAt: T2, by: 'tmod' } });
    expect(planWorkSet(null, live, { st: 'doing', expectRev: 0 }, ctx)).toEqual({ kind: 'set', work: { ver: 3, st: 'doing', rev: 1, startAt: T2 } });
  });

  it('[BH-model-533] 이미 같은 상태면 same — rev · 감사 없이 지금 기록 그대로(두 번 누름)', () => {
    expect(planWorkSet(done, live, { st: 'done', expectRev: 2 }, ctx)).toEqual({ kind: 'same', work: done });
    expect(planWorkSet(doing, live, { st: 'doing', expectRev: 1 }, ctx)).toEqual({ kind: 'same', work: doing });
  });
});
