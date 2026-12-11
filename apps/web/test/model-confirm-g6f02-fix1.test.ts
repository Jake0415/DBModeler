// @vitest-environment jsdom
// T-P2-G6F02 수정 1(리뷰 TPG6F02-01 ~ 05 · 07) — 표준 판정은 검증된 항목 판정으로 · 지금 순번의 끝까지 읽은 판정만 신청 가부에 ·
// 시스템 DBMS 예약어 · 연속 클릭/늦은 응답 · 처리 중 409는 같은 키 유지 · 편집할 수 없으면 [입력] · [예외…] 숨김
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import type { ApiClient } from '@neodb/api-client';
import { defaultPolicyBody } from '@neodb/domain';
import { addEntity, liveItems, transactAtomic } from '@neodb/model-doc';
import { meOf } from './fixtures';
import { renderConfirm } from './modelConfirmHarness';
import { AREA, fakeVersions, sentOf, type FakeVersions } from './modelVersionsServer';
import type { Responder } from './render';
import type { ConfirmEditHost, ModelConfirmHost } from '../src/pages/model-confirm/types';
import { JUDGE_WAIT, fetchJudge, judgeMapOf, judgeStateOf, overlayDoc, type JudgeList, type JudgeRow } from '../src/pages/model-confirm/stdJudgePort';
import { modelCheck } from '../src/pages/model-confirm/modelCheckPort';
import { T, checkGoView, reqEnded, reqLinks, submitOutcome } from '../src/pages/model-confirm/confirmRules';

afterEach(() => {
  cleanup();
  JUDGE_WAIT.tries = 4;
  JUDGE_WAIT.ms = 1500;
});

const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s);
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const SUBMIT = `/api/v1/areas/${AREA}/versions/4/submit`;

/** 막음 없는 문서 — 고객(고객번호 PK · 고객지비 s = req + reqDoc) */
function docOf(o: { phys?: string; col?: string } = {}): Y.Doc {
  const d = new Y.Doc();
  transactAtomic(d, (w) => {
    addEntity(w, {
      id: 'e1', name: '고객', phys: o.phys ?? 'TB_CUST', desc: '서비스를 쓰는 고객 정보',
      attrs: [
        { id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true, desc: '고객을 구별하는 번호' },
        { id: 'a2', name: '고객지비', phys: o.col ?? 'CUST_ZB', type: 'V', len: 10, desc: '신청 중 용어로 준수에 들어간 속성', s: 'req', reqDoc: 'REQ-1' },
      ],
    });
  });
  return d;
}
const row = (itemId: string, s: JudgeRow['s'], o: Partial<JudgeRow> = {}): JudgeRow => ({ itemId, kind: 'attr', entityId: 'e1', st: s, code: 'X', cand: null, s, gone: false, xt: null, ...o });
const OK_ROWS = [row('a1', 'ok'), row('a2', 'req')];
const list = (rows: JudgeRow[], head: Partial<JudgeList['head']> = {}, o: Partial<JudgeList> = {}): JudgeList => ({ head: { state: 'fresh', basis: { srcSeq: 128 }, stale: false, ...head }, items: rows, nextCursor: null, complete: true, ...o });

interface Srv { judgeGate?: Promise<void>; ccGate?: Promise<void>; cc?: unknown; rows?: JudgeRow[]; head?: Partial<JudgeList['head']>; fail?: boolean; docs?: Record<string, { step: string; items?: Array<{ kind: string; name: string; status: string }> }>; docGate?: Promise<void>; hits?: { judge: number } }
function server(s: Srv = {}): Responder {
  return async (url) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === `/api/v1/areas/${AREA}/versions/4/std-align`) {
      if (s.hits) s.hits.judge++;
      if (s.judgeGate) await s.judgeGate;
      return s.fail ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: { head: { state: 'fresh', basis: { srcSeq: 128 }, stale: false, ...s.head }, items: s.rows ?? OK_ROWS, nextCursor: null } };
    }
    if (u.pathname === `/api/v1/areas/${AREA}/cc-candidates`) {
      if (s.ccGate) await s.ccGate;
      return { status: 200, body: s.cc ?? { items: [], defaultIds: [] } };
    }
    const m = /^\/api\/v1\/approvals\/([^/]+)$/.exec(u.pathname);
    if (m) {
      if (s.docGate) await s.docGate;
      const d = s.docs?.[m[1]!];
      return d ? { status: 200, body: { id: m[1], type: 'dict', step: d.step, items: d.items ?? [], stepApprovers: 2 } } : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
    }
    return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
  };
}
async function openConfirm(f: FakeVersions, host: Partial<ModelConfirmHost>) {
  renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host });
  await settle();
  fireEvent.click($('#open-confirm')!);
  await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
  await settle();
}
const typeWhy = (why = '인사 테이블 추가에 따른 확정') => fireEvent.change($('#cf-why')!, { target: { value: why } });
const clickGo = async () => {
  await act(async () => {
    fireEvent.click($('#cf-go')!);
  });
  await settle();
};
const posts = (f: FakeVersions) => sentOf(f, 'POST', SUBMIT);

describe('[TPG6F02-01] 표준 판정은 검증된 항목 판정으로 — 문서 번호만으로 덮지 않는다', () => {
  it('[BH-model-326] s = req + reqDoc가 있어도 최신 투영이 unreg · comb면 막음 항목을 숨기지 않는다 / 투영이 req면 신청 중', () => {
    const items = liveItems(docOf());
    const bad = overlayDoc(judgeMapOf([row('a1', 'ok'), row('a2', 'unreg', { code: 'W-UNREG' })]), items);
    expect(bad.byEnt!['e1']!['a2']).toEqual({ s: 'unreg' });
    expect(modelCheck({ areaId: AREA, ver: 4, items, judge: bad })!.filter((x) => x.grp === 'std' && x.ai === 'a2').map((x) => [x.code, x.lvl])).toEqual([['attrStd', 'block']]);
    const good = overlayDoc(judgeMapOf(OK_ROWS), items);
    expect(modelCheck({ areaId: AREA, ver: 4, items, judge: good })!.filter((x) => x.grp === 'std')).toEqual([]);
  });
  it('[BH-model-361] 연결 문서가 끝났어도(반려 · 회수) 그 용어 항목이 없고 판정이 통과(같은 용어의 유효한 신청)면 막지 않는다 — 항목이 있거나 판정이 통과가 아니면 막는다', () => {
    const links = reqLinks(liveItems(docOf()));
    expect(links).toEqual([{ key: '고객.고객지비', docId: 'REQ-1', e: 'e1', a: 'a2', name: '고객지비' }]);
    const wd = (items: Array<{ kind: string; name: string; status: string }>) => () => ({ step: 'withdrawn', items });
    // R1-01(서버 std-judge linkState · D-057): 그 문서에 이 속성과 이름이 같은 term 항목이 확인될 때만 그 문서를 막음 근거로 쓴다
    expect(reqEnded(links, wd([{ kind: 'term', name: '고객지비', status: 'pending' }]))).toEqual(['고객.고객지비(REQ-1 회수됨)']);
    expect(reqEnded(links, () => ({ step: 'rejected', items: [{ kind: 'term', name: '고객지비', status: 'rejected' }] }))).toEqual(['고객.고객지비(REQ-1 반려됨)']);
    // 문서는 진행 중이지만 그 용어 항목만 반려 → 막음
    expect(reqEnded(links, () => ({ step: 'da', items: [{ kind: 'term', name: '고객지비', status: 'rejected' }] }))).toEqual(['고객.고객지비(REQ-1 반려됨)']);
    // 속성 이름의 일부와 같은 단어 · 다른 용어뿐인 끝난 문서 → 원인으로 표시하지 않는다(등록된 정상 용어의 신청을 막지 않는다)
    expect(reqEnded(links, wd([{ kind: 'word', name: '지비', status: 'pending' }]))).toEqual([]);
    expect(reqEnded(links, wd([{ kind: 'word', name: '고객지비', status: 'pending' }]))).toEqual([]);
    expect(reqEnded(links, wd([{ kind: 'term', name: '고객등급', status: 'pending' }]))).toEqual([]);
    expect(reqEnded(links, wd([]))).toEqual([]);
    // 진행 중 · 열람 불가(모름) → 세지 않음(서버 재검사가 기준)
    expect(reqEnded(links, () => ({ step: 'da', items: [{ kind: 'term', name: '고객지비', status: 'pending' }] }))).toEqual([]);
    expect(reqEnded(links, () => null)).toEqual([]);
  });
});

describe('[TPG6F02-R1-01][TPG6F02-R1-07] 신청 직전 — 끝난 연결 문서와 막음 안내 순서(목업 1510 ~ 1517)', () => {
  const TERM = [{ kind: 'term', name: '고객지비', status: 'pending' }];
  // D-091 덧붙임 12(G6F35): 막음이 끝난 연결 신청의 그 속성뿐이면 반려·회수 안내가 먼저(원인이 더 구체적 — 목업 1510 ~ 1517 화면 결과),
  // 다른 막음이 섞이면 R1-07대로 막음 안내 먼저
  it('[BH-model-359] 다른 막음과 끝난 연결 문서가 함께 있으면 막음 안내 + [모델 검증 열기]가 먼저', async () => {
    const s: Srv = { rows: [row('a1', 'unreg'), row('a2', 'comb', { code: 'T-ENDED' })], docs: { 'REQ-1': { step: 'withdrawn', items: TERM } } };
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    await clickGo();
    await waitFor(() => expect(toastText()).toContain('제출 직전 재검사: 막음 2건'));
    expect(toastText()).not.toContain('용어 신청이 반려·회수된');
    expect(screen.getAllByRole('button', { name: '모델 검증 열기' }).length).toBeGreaterThan(1);
    expect(posts(f)).toHaveLength(0);
  });
  it('[BH-model-361] 막음이 끝난 연결 신청의 그 속성뿐(판정이 회수를 따라와 막음) — ‘용어 신청이 반려·회수된 속성’ 안내가 먼저, 신청하지 않음', async () => {
    const s: Srv = { rows: [row('a1', 'ok'), row('a2', 'comb', { code: 'T-ENDED' })], docs: { 'REQ-1': { step: 'withdrawn', items: TERM } } };
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    await clickGo();
    await waitFor(() => expect(toastText()).toContain('용어 신청이 반려·회수된 속성 1건이 있습니다(고객.고객지비(REQ-1 회수됨)) — 표준 맞추기에서 다시 맞춘 뒤 신청하세요'));
    expect(toastText()).not.toContain('제출 직전 재검사');
    expect(posts(f)).toHaveLength(0);
  });
  it('[BH-model-361] 막음이 없고(판정은 아직 통과) 연결 문서에 그 용어 항목이 있고 끝났으면 — ‘용어 신청이 반려·회수된 속성’ 안내, 신청하지 않음', async () => {
    const s: Srv = { docs: { 'REQ-1': { step: 'withdrawn', items: TERM } } };
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    await clickGo();
    await waitFor(() => expect(toastText()).toContain('용어 신청이 반려·회수된 속성 1건이 있습니다(고객.고객지비(REQ-1 회수됨)) — 표준 맞추기에서 다시 맞춘 뒤 신청하세요'));
    expect(posts(f)).toHaveLength(0);
  });
  it('끝난 연결 문서에 속성 이름의 일부와 같은 단어만 있으면 막지 않는다 — 판정이 통과면 신청을 보낸다(서버가 최종 판정)', async () => {
    const s: Srv = { docs: { 'REQ-1': { step: 'withdrawn', items: [{ kind: 'word', name: '지비', status: 'pending' }] } } };
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(toastText()).not.toContain('용어 신청이 반려·회수된');
  });
});

describe('[TPG6F02-R1-02] 판정한 대상 = 신청할 대상', () => {
  it('판정을 읽는 사이 저장 순번이 오르면 그 판정으로 신청하지 않는다 — 안내, POST 없음', async () => {
    let release!: () => void;
    const s: Srv = {};
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    s.judgeGate = new Promise<void>((r) => (release = r));
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    // 순번 128의 판정을 기다리는 동안 129가 저장됨 — 서버 판정은 여전히 128 기준
    await act(async () => {
      fireEvent.click($('#bump-seq')!);
    });
    s.judgeGate = undefined;
    release();
    await waitFor(() => expect(toastText()).toContain(T.judgeMoved));
    expect(posts(f)).toHaveLength(0);
  });
  it('검수 기준을 읽는 동안은 보내지 않고, 다 읽은 그 기준으로 판단한다(T-P3-304)', async () => {
    let release!: () => void;
    let gate: Promise<void> | null = null;
    const f = fakeVersions(meOf('tmod'), {}, server());
    const strict = { ver: 4, at: null, by: null, body: { ...defaultPolicyBody(), modelInput: { defEmpty: 'block', defShort: 'block', minLen: 90 } } };
    const base = f.responder;
    f.responder = async (u, i) => {
      if (!u.endsWith('/rule-policy') || !gate) return base(u, i);
      await gate;
      return { status: 200, body: strict };
    };
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    gate = new Promise<void>((r) => (release = r));
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(posts(f)).toHaveLength(0);
    release();
    // 새 기준으로는 막음 — 보내지 않는다
    await waitFor(() => expect(toastText()).toContain('막음'));
    expect(posts(f)).toHaveLength(0);
  });
  it('검수 기준을 읽지 못하면 이유를 알리고 보내지 않는다 — 읽히면 보낸다(T-P3-304)', async () => {
    const f = fakeVersions(meOf('tmod'), {}, server());
    let fail = true;
    const base = f.responder;
    f.responder = async (u, i) => (u.endsWith('/rule-policy') && fail ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : base(u, i));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    fireEvent.click($('#cf-go')!);
    await waitFor(() => expect(toastText()).toContain('검수 기준을 읽지 못해 확정 신청하지 않았습니다'));
    expect(posts(f)).toHaveLength(0);
    fail = false;
    fireEvent.click($('#cf-go')!);
    await waitFor(() => expect(posts(f)).toHaveLength(1));
  });
  it('읽어 둔 기준이 있어도 신청 직전 다시 읽기가 실패하면 보내지 않는다(T-P3-304)', async () => {
    const f = fakeVersions(meOf('tmod'), {}, server());
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    f.queue.policy = ['network'];
    fireEvent.click($('#cf-go')!);
    await waitFor(() => expect(toastText()).toContain('검수 기준을 읽지 못해 확정 신청하지 않았습니다'));
    expect(posts(f)).toHaveLength(0);
  });
  it('패널을 닫으면 판정 다시 읽기(JUDGE_WAIT)를 멈춘다', async () => {
    JUDGE_WAIT.tries = 6;
    JUDGE_WAIT.ms = 20;
    const hits = { judge: 0 };
    const f = fakeVersions(meOf('tmod'), {}, server({ head: { basis: { srcSeq: 100 } }, hits }));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect($('#pn-confirm')).toBeNull());
    const at = hits.judge;
    await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
    expect(hits.judge).toBeLessThanOrEqual(at + 1);
    expect(toastText()).not.toContain(T.judgeWait);
  });
  it('[BH-model-346] [확정 신청 계속] — 이전 판정의 막음 건수는 쓰지 않는다: 최신 판정이 없으면 ‘판정 없음’ 안내(막음 n건이라 하지 않음), 최신이면 건수', () => {
    const base = { access: { state: 'show' as const }, hold: null, state: 'edit' as const, demo: false, lock: null };
    expect(checkGoView({ ...base, block: 2, judge: 'ready' })).toEqual({ hidden: false, label: '확정 신청 계속 (막음 2건)', why: '막음 2건이 남아 있습니다 — 모두 풀면 신청할 수 있습니다' });
    expect(checkGoView({ ...base, block: 2, judge: 'off' })).toMatchObject({ label: '확정 신청 계속 (막음 2건)' });
    expect(checkGoView({ ...base, block: 2, judge: 'pending' })).toEqual({ hidden: false, label: '확정 신청 계속', why: T.judgeNone });
    expect(checkGoView({ ...base, block: 0, judge: 'failed' })).toEqual({ hidden: false, label: '확정 신청 계속', why: T.judgeNone });
    expect(checkGoView({ ...base, block: 0, judge: 'ready' })).toEqual({ hidden: false, label: '확정 신청 계속', why: '' });
  });
});

describe('[TPG6F02-R1-05] 처리 중 409 뒤에는 실제로 보낸 본문 · 키로 다시', () => {
  it('참조자 기본값이 오기 전에 누름 → 처리 중 409 → 참조자 로드 → 다시 누름 = 같은 키 · 같은 본문 / 입력을 바꾸면 새 본문 · 새 키', async () => {
    let release!: () => void;
    const s: Srv = { ccGate: new Promise<void>((r) => (release = r)), cc: { items: [{ id: 'town', name: '시험 기관 담당자', roles: ['owner'] }], defaultIds: ['town'] } };
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, {});
    typeWhy();
    f.queue.submit = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x', detail: { reason: 'idempotency_in_progress' } } }];
    await clickGo();
    await waitFor(() => expect(toastText()).toContain(T.inProgress));
    release();
    await waitFor(() => expect(document.querySelectorAll('#cf-ccl [data-cc]')).toHaveLength(1));
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(p2!.headers.get('idempotency-key')).toBe(p1!.headers.get('idempotency-key'));
    expect(p2!.body).toEqual(p1!.body);
    expect((p1!.body as { cc?: unknown }).cc).toBeUndefined();
  });
  it('처리 중 409 뒤 사용자가 사유를 바꾸면 새 본문 · 새 키', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f, {});
    typeWhy('처음 사유');
    f.queue.submit = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x', detail: { reason: 'idempotency_in_progress' } } }];
    await clickGo();
    await waitFor(() => expect(toastText()).toContain(T.inProgress));
    typeWhy('바꾼 사유');
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(p2!.headers.get('idempotency-key')).not.toBe(p1!.headers.get('idempotency-key'));
    expect(p2!.body).toMatchObject({ why: '바꾼 사유' });
  });
});

describe('[TPG6F02-02] 지금 순번의 끝까지 읽은 판정만 신청 가부에 쓴다', () => {
  it('판정 상태 — 최신 · 완전 = ready / 이전 순번 · stale · 만드는 중 = pending / 읽기 실패 · 끝까지 못 읽음 = failed', () => {
    expect(judgeStateOf(list(OK_ROWS), 128)).toBe('ready');
    expect(judgeStateOf(list(OK_ROWS, { basis: { srcSeq: 130 } }), 128)).toBe('ready');
    expect(judgeStateOf(list(OK_ROWS, { basis: { srcSeq: 127 } }), 128)).toBe('pending');
    expect(judgeStateOf(list(OK_ROWS, { stale: true }), 128)).toBe('pending');
    expect(judgeStateOf(list(OK_ROWS, { state: 'stale' }), 128)).toBe('pending');
    expect(judgeStateOf(list([], { state: 'building', basis: null, stale: true }), 128)).toBe('pending');
    expect(judgeStateOf(list(OK_ROWS, { basis: null }), 128)).toBe('pending');
    expect(judgeStateOf(null, 128)).toBe('failed');
    expect(judgeStateOf(list(OK_ROWS, {}, { complete: false }), 128)).toBe('failed');
  });
  it('20쪽 뒤에도 커서가 남으면 끝까지 읽지 못한 것(complete = false)', async () => {
    let n = 0;
    const api = { request: vi.fn(async () => ({ ok: true, status: 200, data: { head: { state: 'fresh', basis: { srcSeq: 128 }, stale: false }, items: [row(`x${n++}`, 'ok')], nextCursor: 'more' } })) } as unknown as ApiClient;
    const l = await fetchJudge(api, AREA, 4);
    expect([l?.complete, l?.items.length]).toEqual([false, 20]);
    expect(judgeStateOf(l, 128)).toBe('failed');
  });
  it('[BH-model-359] 판정을 읽지 못하면 신청하지 않는다 — 안내 + 검증 패널에 [다시 조회]', async () => {
    const f = fakeVersions(meOf('tmod'), {}, server({ fail: true }));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    await clickGo();
    await waitFor(() => expect(toastText()).toContain(T.judgeWait));
    expect(posts(f)).toHaveLength(0);
    fireEvent.click($('#open-check')!);
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect($('#ck-rejudge')).not.toBeNull();
  });
  it('이전 순번 판정(막음 없음으로 보임)으로 신청을 열지 않는다 — 따라올 때까지 다시 읽고, 끝내 안 오면 신청하지 않음', async () => {
    JUDGE_WAIT.tries = 2;
    JUDGE_WAIT.ms = 5;
    const hits = { judge: 0 };
    const f = fakeVersions(meOf('tmod'), {}, server({ head: { basis: { srcSeq: 100 } }, hits }));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    const before = hits.judge;
    await clickGo();
    await waitFor(() => expect(toastText()).toContain(T.judgeWait));
    expect(hits.judge).toBeGreaterThanOrEqual(before + 2);
    expect(posts(f)).toHaveLength(0);
  });
  it('최신 판정에 표준 막음이 있으면 신청하지 않고 ‘제출 직전 재검사: 막음 1건’ / 막음이 없으면 신청', async () => {
    const s: Srv = { rows: [row('a1', 'ok'), row('a2', 'unreg')], docs: { 'REQ-1': { step: 'da', items: [{ kind: 'term', name: '고객지비', status: 'pending' }] } } };
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    await clickGo();
    await waitFor(() => expect(toastText()).toContain('제출 직전 재검사: 막음 1건'));
    expect(posts(f)).toHaveLength(0);
    s.rows = OK_ROWS;
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
  });
});

describe('[TPG6F02-03] 화면 검사도 이 시스템의 DBMS로(서버와 같은 예약어 판정)', () => {
  const blocks = (phys: string, dbms?: ModelConfirmHost['dbms']) =>
    modelCheck({ areaId: AREA, ver: 4, items: liveItems(docOf({ col: phys })), judge: overlayDoc(judgeMapOf(OK_ROWS), liveItems(docOf({ col: phys }))), ...(dbms ? { dbms } : {}) })!
      .filter((x) => x.code === 'attrRule' && x.ai === 'a2')
      .map((x) => x.lvl);
  it('PostgreSQL 시스템 — ROWNUM은 통과 · LIMIT는 막음 / Oracle 시스템은 반대', () => {
    expect(blocks('ROWNUM', 'PostgreSQL')).toEqual([]);
    expect(blocks('LIMIT', 'PostgreSQL')).toEqual(['block']);
    expect(blocks('ROWNUM', 'Oracle')).toEqual(['block']);
    expect(blocks('LIMIT', 'Oracle')).toEqual([]);
    // DBMS를 모르면 기본 정책(Oracle)
    expect(blocks('ROWNUM')).toEqual(['block']);
  });
});

describe('[TPG6F02-04] 연속 클릭 · 늦은 응답', () => {
  it('연결 문서 조회를 기다리는 동안 두 번 눌러도 POST는 한 번', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const s: Srv = { docs: { 'REQ-1': { step: 'da', items: [{ kind: 'term', name: '고객지비', status: 'pending' }] } } };
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    s.docGate = gate;
    await act(async () => {
      fireEvent.click($('#cf-go')!);
      fireEvent.click($('#cf-go')!);
    });
    await settle();
    expect(posts(f)).toHaveLength(0);
    release();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await settle();
    expect(posts(f)).toHaveLength(1);
  });
  it('조회를 기다리는 동안 패널을 닫으면 보내지 않는다 — 늦은 응답이 알림을 띄우지 않음', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const s: Srv = { docs: { 'REQ-1': { step: 'withdrawn', items: [{ kind: 'term', name: '고객지비', status: 'pending' }] } } };
    const f = fakeVersions(meOf('tmod'), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    s.docGate = gate;
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect($('#pn-confirm')).toBeNull());
    release();
    await settle();
    await settle();
    expect(posts(f)).toHaveLength(0);
    expect(toastText()).not.toContain('용어 신청이 반려·회수된');
  });
});

describe('[TPG6F02-05] 409 CONFLICT_DUPLICATE 사유 나누기(F-318)', () => {
  const fail = (detail?: unknown) => ({ ok: false as const, status: 409, error: { code: 'CONFLICT_DUPLICATE', message: 'x', ...(detail === undefined ? {} : { detail }) } as never });
  it('처리 중 = 같은 키 유지(settled false) + 안내 / 키 재사용 = 새 키 / 문서 번호 = 이미 진행 중', () => {
    expect(submitOutcome(fail({ reason: 'idempotency_in_progress' }))).toMatchObject({ text: T.inProgress, settled: false, refetch: false });
    expect(submitOutcome(fail({ reason: 'idempotency_key_reused' }))).toMatchObject({ text: T.keyReused, settled: true });
    expect(submitOutcome(fail({ docId: 'AP-2026-0020' }))).toMatchObject({ text: '이미 진행 중인 확정 신청 AP-2026-0020이 있습니다', settled: true, refetch: true });
  });
  it('응답 유실 → 처리 중 409 → 같은 키로 다시 → 원래 결과(201)', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f, {});
    typeWhy();
    f.queue.submit = ['network', { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x', detail: { reason: 'idempotency_in_progress' } } }];
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await clickGo();
    await waitFor(() => expect(toastText()).toContain(T.inProgress));
    expect($('#pn-confirm')).not.toBeNull();
    await clickGo();
    await waitFor(() => expect(toastText()).toContain('확정 신청 AP-2026-0031'));
    const keys = posts(f).map((p) => p.headers.get('idempotency-key'));
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });
});

describe('[TPG6F02-07] 편집할 수 없으면 [입력] · [예외…]를 숨긴다(목업 1262 ~ 1269 !canEdit)', () => {
  it('[BH-model-453] 쓰기 손잡이가 있어도 지금 쓸 수 없으면(담당 범위 밖 · 잠금) 두 동작이 없다 — [고치기] 링크는 그대로', async () => {
    const d = new Y.Doc();
    transactAtomic(d, (w) => {
      addEntity(w, {
        id: 'e1', name: '고객', phys: 'TB_CUST', desc: '',
        attrs: [
          { id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true, desc: '고객을 구별하는 번호' },
          { id: 'a2', name: '고객가나', phys: 'CUST_GN', type: 'V', len: 10, desc: '표준이 아닌 시험 속성' },
        ],
      });
    });
    const edit = (writable: boolean): ConfirmEditHost => ({ doc: d, guard: () => writable, writable: () => writable, edited: vi.fn() });
    const srv = () => fakeVersions(meOf('tmod'), {}, server({ rows: [row('a1', 'ok'), row('a2', 'unreg', { code: 'W-UNREG' })] }));
    renderConfirm(meOf('tmod', '2026-12-08'), srv().responder, { host: { items: liveItems(d), edit: edit(false) } });
    await settle();
    fireEvent.click($('#open-check')!);
    await waitFor(() => expect($('details[data-g="std"] table[aria-label="표준이 아닌 속성"]')).not.toBeNull());
    expect(screen.queryByRole('button', { name: '입력' })).toBeNull();
    expect(screen.queryByRole('button', { name: '예외…' })).toBeNull();
    expect(screen.getAllByRole('link', { name: '고치기' }).length).toBeGreaterThan(0);
    cleanup();
    renderConfirm(meOf('tmod', '2026-12-08'), srv().responder, { host: { items: liveItems(d), edit: edit(true) } });
    await settle();
    fireEvent.click($('#open-check')!);
    await waitFor(() => expect(screen.queryByRole('button', { name: '예외…' })).not.toBeNull());
    expect(screen.queryByRole('button', { name: '입력' })).not.toBeNull();
  });
});
