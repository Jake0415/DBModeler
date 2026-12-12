// 작성 상태(FB-3) 화면 규칙 — 모델 머리 배지 · #work-done 버튼 · 저장 안 된 편집 · 편집 시작 확인 · PUT 실패 갈래(T-P2-G6F12c)
// 기준: 목업 model.html 44 · 324 ~ 344(drawWorkBar · workAsk · #work-done) · app.js 703 ~ 719
import { describe, expect, it } from 'vitest';
import { formatMessage } from '@neodb/domain';
import type { ModelVersion, WorkState } from '@neodb/api-client';
import {
  WORK_ASK,
  WORK_DONE_ASK,
  WORK_FAIL,
  WORK_PENDING,
  WORK_STALE,
  dayOf,
  isServerPending,
  needsWorkSync,
  syncAfterAck,
  workAskBody,
  workBadge,
  workButton,
  workDoneText,
  workFailure,
} from '../src/pages/model/workRules';
import type { EditAccess } from '../src/pages/model/modelRules';

const V = (state: ModelVersion['state'] = 'edit', ver = 1, baseVer: number | null = null, work: WorkState | null = null): ModelVersion => ({ state, ver, baseVer, rev: 1, work });
const W = (st: WorkState['st'], rev = 1, over: Partial<WorkState> = {}): WorkState => ({ ver: 1, st, rev, startAt: '2026-12-01T09:00:00.000Z', ...over });
const SHOW: EditAccess = { state: 'show', ver: 1, sysName: '통합ERP' };
const HIDDEN: EditAccess = { state: 'hidden', ver: 1, sysName: '통합ERP', head: '조회 전용', tip: '조회 전용 — …' };
const dim = (cause: 'scope' | 'off' | 'review' | 'confirmed' | 'port', reason = `${cause} 이유`): EditAccess => ({ state: 'dim', ver: 1, sysName: '통합ERP', cause, reason });
const btn = (o: Partial<Parameters<typeof workButton>[0]> = {}) => workButton({ version: V(), work: null, ents: 0, access: SHOW, off: false, snap: false, locked: false, ...o });

describe('머리 배지 #ver', () => {
  it('[BH-model-528][BH-model-534] 기록 없음 · 엔터티 0 = ‘v1 · 작업 전’(툴팁 확정본) · 엔터티가 생기면 ‘v1 · 작업 중’', () => {
    expect(workBadge(V(), null, 0)).toEqual({ text: 'v1 · 작업 전', cls: 'b-warning', title: '확정본 없음 — 첫 작업 버전' });
    expect(workBadge(V('edit', 3, 2), null, 2)).toEqual({ text: 'v3 · 작업 중', cls: '', title: 'v2 확정본 기준' });
  });
  it('[BH-model-528][BH-model-531] 기록이 있으면 그 상태 · 툴팁에 작업 시작 · 작업 완료 날짜', () => {
    expect(workBadge(V(), W('doing'), 0)).toEqual({ text: 'v1 · 작업 중', cls: '', title: '확정본 없음 — 첫 작업 버전 · 작업 시작 2026-12-01' });
    const done = workBadge(V(), W('done', 2, { doneAt: '2026-12-03T01:00:00.000Z', by: 'tmod' }), 5);
    expect(done).toEqual({ text: 'v1 · 작업 완료 · 결재 전', cls: 'b-violet', title: '확정본 없음 — 첫 작업 버전 · 작업 시작 2026-12-01 · 작업 완료 2026-12-03' });
  });
  it('[BH-system-076] 날짜는 한국 시간 기준 — UTC 15시 이후는 다음 날(dayOf)', () => {
    expect(dayOf('2026-12-12T15:30:00.000Z')).toBe('2026-12-13');
    expect(dayOf('2026-12-12T14:59:59.999Z')).toBe('2026-12-12');
    expect(dayOf('2026-12-12T23:10:00.123456Z')).toBe('2026-12-13');
    expect(dayOf('2026-12-12')).toBe('2026-12-12');
    expect(dayOf(null)).toBe('');
    expect(dayOf('아무 글자')).toBe('아무 글자');
  });
  it('[BH-model-528] 다른 버전의 기록은 쓰지 않음 · 결재 중 · 확정이면 null(잠금 배지가 우선)', () => {
    expect(workBadge(V('edit', 2, 1), W('done', 3, { ver: 1 }), 0)!.text).toBe('v2 · 작업 전');
    expect(workBadge(V('review'), W('done'), 1)).toBeNull();
    expect(workBadge(V('confirmed'), null, 1)).toBeNull();
  });
});

describe('#work-done 버튼', () => {
  it('[BH-model-530][BH-model-533] 작업 버전 · 편집 가능 — 상태에 따라 이름 · 툴팁(목업 drawWorkBar)', () => {
    expect(btn()).toEqual({ st: 'todo', text: '작업 완료 표시', title: '확정 신청 전에 작업을 끝냈다고 표시합니다 — DA · 담당에게 알림(강제 아님: 확정 신청하면 자동으로 작업 완료)', why: null });
    expect(btn({ ents: 3 })!.st).toBe('doing');
    expect(btn({ work: W('done') })).toMatchObject({ st: 'done', text: '작업 완료 풀기', title: '작업 중으로 돌립니다', why: null });
  });
  it('[BH-model-530][R-17] 권한 — model.edit 없음 · 담당 시스템 밖은 숨김, 보관(사용 중지)은 흐리게 + 이유, 연결 문제는 그대로 보임(누를 때 확인)', () => {
    expect(btn({ access: HIDDEN })).toBeNull();
    expect(btn({ access: dim('scope') })).toBeNull();
    expect(btn({ access: dim('off', '사용 중지한 업무 영역이라 편집할 수 없습니다'), off: true })).toMatchObject({ why: '사용 중지한 업무 영역이라 편집할 수 없습니다' });
    expect(btn({ off: true })).toMatchObject({ why: '사용 중지한 업무 영역이라 작성 상태를 바꿀 수 없습니다' });
    expect(btn({ access: dim('port', '연결이 끊겨 조회만') })).toMatchObject({ why: null });
  });
  it('[BH-model-528] 결재 중 · 확정 · 사본 보기 · 세션 잠금이면 버튼 없음(잠금 표시가 대신)', () => {
    expect(btn({ version: V('review') })).toBeNull();
    expect(btn({ version: V('confirmed') })).toBeNull();
    expect(btn({ access: dim('review') })).toBeNull();
    expect(btn({ access: dim('confirmed') })).toBeNull();
    expect(btn({ snap: true })).toBeNull();
    expect(btn({ locked: true })).toBeNull();
  });
});

describe('저장 안 된 편집 · 확인 창 · 문구', () => {
  it('[BH-model-530] 서버 미저장 = 보관됨 · 저장 실패 · 저장 중 · 남은 편집 — 확인 창 없이 막는 문구', () => {
    expect(isServerPending({ unsaved: 0, save: { kind: 'ok' } })).toBe(false);
    expect(isServerPending({ unsaved: 0, save: { kind: 'idle' } })).toBe(false);
    expect(isServerPending({ unsaved: 1, save: { kind: 'ok' } })).toBe(true);
    expect(isServerPending({ unsaved: 0, save: { kind: 'kept' } })).toBe(true);
    expect(isServerPending({ unsaved: 0, save: { kind: 'err' } })).toBe(true);
    expect(isServerPending({ unsaved: 0, save: { kind: 'run' } })).toBe(true);
    expect(WORK_PENDING).toBe('서버에 저장되지 않은 편집이 있습니다 — 저장된 뒤 작업 완료로 표시하세요');
  });
  it('[BH-model-530][BH-model-531] 작업 완료 표시 창 — 제목 · 막는 항목 안내 · 결과 문구', () => {
    expect(WORK_DONE_ASK).toBe('작업 완료 표시');
    expect(workDoneText(1, 0)).toBe('v1 작업을 끝냈다고 표시하고 DA · 영역 담당에게 알립니다. 결재는 시작되지 않습니다 — [확정 신청]을 따로 하세요. 나중에 고치면 작업 중으로 돌아갑니다.');
    expect(workDoneText(2, 3)).toContain('막는 항목이 남아 있어 지금은 확정 신청이 되지 않습니다.');
  });
  it('[BH-model-532] 작업 완료를 풀까요? — 완료일이 있으면 괄호로', () => {
    expect(WORK_ASK).toEqual({ title: '작업 완료를 풀까요?', ok: '작업 중으로 돌리기' });
    expect(workAskBody(1, W('done', 2, { doneAt: '2026-12-03T01:00:00.000Z' }))).toBe('v1 작업은 작업 완료로 표시돼 있습니다(2026-12-03). 고치면 작업 완료를 풀고 작업 중으로 돌아갑니다.');
    expect(workAskBody(4, null)).toBe('v4 작업은 작업 완료로 표시돼 있습니다. 고치면 작업 완료를 풀고 작업 중으로 돌아갑니다.');
  });
});

describe('PUT …/work 실패 갈래', () => {
  it('[BH-model-530] 409 CONFLICT_STALE_REVISION — ‘다른 곳에서 작성 상태가 바뀌었습니다’ + detail.work로 화면 값', () => {
    const work = W('done', 4);
    expect(workFailure({ status: 409, error: { code: 'CONFLICT_STALE_REVISION', message: 'x', detail: { work } } })).toEqual({ kind: 'stale', work, text: WORK_STALE });
    expect(workFailure({ status: 409, error: { code: 'CONFLICT_STALE_REVISION', message: 'x' } })).toEqual({ kind: 'stale', work: null, text: WORK_STALE });
    expect(WORK_STALE).toBe('다른 곳에서 작성 상태가 바뀌었습니다 — 화면을 새로 맞췄습니다. 다시 확인하세요');
  });
  it('[BH-model-530] 409 LOCK_HELD · CONFLICT_STATE — 버전 상태를 다시 읽음(locked) · 실패 문구', () => {
    expect(workFailure({ status: 409, error: { code: 'LOCK_HELD', message: 'x', detail: { reason: 'review', state: 'review' } } })).toEqual({ kind: 'locked', text: WORK_FAIL });
    expect(workFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'archived', state: 'edit' } } })).toEqual({ kind: 'locked', text: WORK_FAIL });
  });
  it('[BH-model-530][R-17] 403 — 실패 알림(권한이 바뀜은 그 문구) · 그 밖 실패 문구', () => {
    expect(workFailure({ status: 403, error: { code: 'FORBIDDEN_STALE_PERMISSION', message: 'x' } })).toEqual({ kind: 'toast', text: formatMessage('error.permission.changed') });
    expect(workFailure({ status: 403, error: { code: 'FORBIDDEN_SCOPE', message: 'x' } })).toEqual({ kind: 'toast', text: WORK_FAIL });
    expect(workFailure({ status: 500, error: { code: 'SERVER_INTERNAL', message: 'x' } })).toEqual({ kind: 'toast', text: WORK_FAIL });
    expect(WORK_FAIL).toBe('작성 상태를 저장하지 못했습니다 — 새로고침한 뒤 다시 하세요');
  });
});

describe('첫 저장 = 작업 중(T-P2-G6F39 · 목업 app.js 719 workTouch)', () => {
  it('[BH-model-528][BH-model-534] 저장 ACK 뒤 이 버전 기록이 없으면 한 번 다시 읽고, 기록이 생기거나 이미 읽었으면 더 부르지 않는다', () => {
    const doing: WorkState = { ver: 1, st: 'doing', rev: 1, startAt: '2026-12-10T00:00:00.000Z' };
    // 저장 전(ACK 없음) — 부르지 않음
    expect(needsWorkSync({ ackSeq: null, work: null, ver: 1, syncedVer: null })).toBe(false);
    expect(needsWorkSync({ ackSeq: 0, work: null, ver: 1, syncedVer: null })).toBe(false);
    // 첫 ACK · 기록 없음 — 한 번
    expect(needsWorkSync({ ackSeq: 1, work: null, ver: 1, syncedVer: null })).toBe(true);
    // 이미 이 버전에서 읽음(보관 영역처럼 기록이 안 생겨도) — 다음 ACK에서 다시 부르지 않음
    expect(needsWorkSync({ ackSeq: 2, work: null, ver: 1, syncedVer: 1 })).toBe(false);
    // 기록이 생김 — 부르지 않음
    expect(needsWorkSync({ ackSeq: 3, work: doing, ver: 1, syncedVer: null })).toBe(false);
    // 다른 버전 기록만 있음(v2 작업 버전) — 그 버전에서 한 번
    expect(needsWorkSync({ ackSeq: 1, work: doing, ver: 2, syncedVer: 1 })).toBe(true);
  });

  /** 요청 겹침 재현 — 조회 요청마다 그 시점 서버 값을 돌려주는 가짜 서버. inflight는 ACK 전에 시작한 요청 */
  const world = () => {
    let server: WorkState | null = null;
    let screen: WorkState | null = null;
    const calls: string[] = [];
    const fetchNow = (tag: string): { p: Promise<void>; resolve: () => void } => {
      calls.push(tag);
      const seen = server; // 요청이 서버에 닿은 시점 값
      let resolve!: () => void;
      const p = new Promise<void>((r) => { resolve = () => { screen = seen; r(); }; });
      return { p, resolve };
    };
    return {
      calls, fetchNow,
      commit: (w: WorkState) => { server = w; },
      screen: () => screen,
    };
  };
  const doing: WorkState = { ver: 1, st: 'doing', rev: 1, startAt: '2026-12-10T00:00:00.000Z' };

  it('[BH-model-534] TPG6F39-01 ACK 전에 시작한 조회(저장 전 값)가 진행 중이면 — 그 응답 뒤 ACK 이후 새 조회 한 번으로 기록을 읽는다', async () => {
    const s = world();
    const before = s.fetchNow('focus'); // 포커스 조회 — 서버엔 아직 기록 없음
    s.commit(doing); // 첫 저장 커밋(서버가 doing 기록) → ACK
    const after = syncAfterAck({
      inflight: before.p,
      start: () => { const f = s.fetchNow('after-ack'); f.resolve(); return f.p; },
      hasRec: () => s.screen()?.ver === 1,
    });
    before.resolve(); // 저장 전 값(null) 도착
    await after;
    expect(s.calls).toEqual(['focus', 'after-ack']);
    expect(s.screen()).toEqual(doing);
  });

  it('[BH-model-534] TPG6F39-01 진행 중 조회가 이미 기록을 가져왔으면 더 부르지 않고, 진행 중 조회가 없으면 바로 한 번만', async () => {
    const s = world();
    s.commit(doing);
    const before = s.fetchNow('focus'); // 커밋 뒤 닿은 조회 — 기록 있음
    const after = syncAfterAck({ inflight: before.p, start: () => { const f = s.fetchNow('after-ack'); f.resolve(); return f.p; }, hasRec: () => s.screen()?.ver === 1 });
    before.resolve();
    await after;
    expect(s.calls).toEqual(['focus']);
    const t = world();
    await syncAfterAck({ inflight: null, start: () => { const f = t.fetchNow('after-ack'); f.resolve(); return f.p; }, hasRec: () => false });
    // 기록을 만들지 않는 영역(보관) — 새 조회 뒤에도 없으면 그것으로 끝(무한 다시 읽기 없음)
    expect(t.calls).toEqual(['after-ack']);
  });
});
