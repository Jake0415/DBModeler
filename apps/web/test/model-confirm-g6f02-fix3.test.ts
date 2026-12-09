// @vitest-environment jsdom
// T-P2-G6F02 수정 3(재리뷰 2 — TPG6F02-R2-01 · R2-03, R2-02는 기각 고정):
// 간직한 신청을 다시 보내기 전에 지금 제출 대상 · 계정과 견준다 / POST 바로 앞에서 최신 보류 · 권한 · 잠금을 한 번 더 확인한다 /
// 입력은 달라 보여도 직렬화한 본문이 같으면 같은 키
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import { addEntity, liveItems, transactAtomic } from '@neodb/model-doc';
import { meOf } from './fixtures';
import { renderConfirm, type ConfirmLive } from './modelConfirmHarness';
import { AREA, fakeVersions, sentOf, type FakeVersions } from './modelVersionsServer';
import type { Responder } from './render';
import type { ModelConfirmHost } from '../src/pages/model-confirm/types';
import { STALE_TARGET, T } from '../src/pages/model-confirm/confirmRules';
import { identityEpochNow } from '../src/session/sessionIdentity';

afterEach(() => cleanup());

const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s);
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const SUBMIT = `/api/v1/areas/${AREA}/versions/4/submit`;
const ME = () => meOf('tmod', '2026-12-08');
const IN_PROGRESS = { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x', detail: { reason: 'idempotency_in_progress' } } };

/** 막음 없는 문서 — 고객(고객번호 PK · 고객지비 s = req + reqDoc → 신청 직전에 연결 문서 REQ-1을 다시 읽는다) */
function docOf(): Y.Doc {
  const d = new Y.Doc();
  transactAtomic(d, (w) => {
    addEntity(w, {
      id: 'e1', name: '고객', phys: 'TB_CUST', desc: '서비스를 쓰는 고객 정보',
      attrs: [
        { id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true, desc: '고객을 구별하는 번호' },
        { id: 'a2', name: '고객지비', phys: 'CUST_ZB', type: 'V', len: 10, desc: '신청 중 용어로 준수에 들어간 속성', s: 'req', reqDoc: 'REQ-1' },
      ],
    });
  });
  return d;
}
const judgeRow = (itemId: string, s: string) => ({ itemId, kind: 'attr', entityId: 'e1', st: s, code: 'X', cand: null, s, gone: false, xt: null });

interface Srv { ccGate?: Promise<void>; cc?: unknown; docGate?: Promise<void> }
/** 표준 판정(순번 128 · 막음 없음) · 참조자 후보 · 진행 중인 연결 문서 REQ-1 */
function server(s: Srv = {}): Responder {
  return async (url) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === `/api/v1/areas/${AREA}/versions/4/std-align`)
      return { status: 200, body: { head: { state: 'fresh', basis: { srcSeq: 128 }, stale: false }, items: [judgeRow('a1', 'ok'), judgeRow('a2', 'req')], nextCursor: null } };
    if (u.pathname === `/api/v1/areas/${AREA}/cc-candidates`) {
      if (s.ccGate) await s.ccGate;
      return { status: 200, body: s.cc ?? { items: [], defaultIds: [] } };
    }
    if (u.pathname === '/api/v1/approvals/REQ-1') {
      if (s.docGate) await s.docGate;
      return { status: 200, body: { id: 'REQ-1', type: 'dict', step: 'da', items: [{ kind: 'term', name: '고객지비', status: 'pending' }], stepApprovers: 2 } };
    }
    return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
  };
}
async function openConfirm(f: FakeVersions, host: Partial<ModelConfirmHost> = {}, live?: Partial<ConfirmLive>) {
  renderConfirm(ME(), f.responder, { host, ...(live ? { live } : {}) });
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
const keyOf = (p: { headers: Headers } | undefined) => p?.headers.get('idempotency-key');

describe('[TPG6F02-R2-01] 간직한 신청을 다시 보내기 전에 지금 제출 대상 · 계정과 견준다', () => {
  it('결과를 모르는 신청 뒤 같은 영역 · 버전의 저장 순번이 오르면 옛 expectedSeq를 다시 보내지 않는다 — 새 판정 · 새 본문 · 새 키', async () => {
    const f = fakeVersions(ME());
    await openConfirm(f);
    typeWhy();
    f.queue.submit = ['network'];
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    // 사유 · 참조자는 그대로, 그사이 저장 순번 128 → 129
    f.seq = 129;
    await act(async () => {
      fireEvent.click($('#bump-seq')!);
    });
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(p1!.body).toMatchObject({ expectedSeq: 128 });
    expect(p2!.body).toMatchObject({ expectedSeq: 129, why: '인사 테이블 추가에 따른 확정' });
    expect(keyOf(p2)).not.toBe(keyOf(p1));
    await waitFor(() => expect(toastText()).toContain('확정 신청 AP-2026-0031'));
  });
  it('그사이 이 버전이 신청할 수 없는 상태가 되면(지금 제출 대상 없음) 간직본을 보내지 않는다 — ‘작업 버전이 바뀌었습니다’ 안내', async () => {
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME());
    await openConfirm(f, {}, live);
    typeWhy();
    f.queue.submit = ['network'];
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    // 다른 곳에서 검토 중이 됨 — 잠금 신호(lockKey)가 바뀌어 버전 목록을 다시 읽는다
    f.versions[0]!.state = 'review';
    const lists = () => sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length;
    const before = lists();
    await act(async () => {
      live.setHost!({ lockKey: 'peer-submitted' });
    });
    await waitFor(() => expect(lists()).toBeGreaterThan(before));
    await settle();
    await clickGo();
    await waitFor(() => expect(toastText()).toContain(STALE_TARGET));
    expect(posts(f)).toHaveLength(1);
  });
  it('[D-056][TPG6F02-R3-01] 간직한 뒤 다른 계정으로 바뀌면(실제 계정 전환) 앞 계정의 본문 · 키를 다시 보내지 않는다 — 새 계정이 넣은 사유 · 새 키', async () => {
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME());
    await openConfirm(f, {}, live);
    typeWhy('앞 계정의 사유');
    f.queue.submit = ['network'];
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    const at = identityEpochNow();
    await act(async () => {
      live.setMe!({ ...ME(), id: 'tmod2', name: '다른 모델러' });
    });
    expect(identityEpochNow()).toBe(at + 1);
    // 앞 계정의 사유는 남지 않는다 — 새 계정이 사유를 넣어야 신청할 수 있다
    expect($<HTMLTextAreaElement>('#cf-why')!.value).toBe('');
    await clickGo();
    expect(posts(f)).toHaveLength(1);
    typeWhy('새 계정의 사유');
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(p1!.body).toMatchObject({ why: '앞 계정의 사유' });
    expect(p2!.body).toMatchObject({ expectedSeq: 128, why: '새 계정의 사유' });
    expect(JSON.stringify(p2!.body)).not.toContain('앞 계정의 사유');
    expect(keyOf(p2)).toBeTruthy();
    expect(keyOf(p2)).not.toBe(keyOf(p1));
  });
  it('대상 · 계정 · 입력이 그대로면 실제로 보낸 본문 · 키 그대로 다시(F-318)', async () => {
    const f = fakeVersions(ME());
    await openConfirm(f);
    typeWhy();
    f.queue.submit = ['network'];
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(keyOf(p2)).toBe(keyOf(p1));
    expect(p2!.body).toEqual(p1!.body);
  });
});

describe('[TPG6F02-R2-03] POST 바로 앞에서 최신 보류 · 권한 · 잠금을 한 번 더 확인한다(목업 1509)', () => {
  const SAVE = { serverSeq: 128, localCopies: 0, syncPending: 0, offline: false };
  const cases: Array<[string, (live: Partial<ConfirmLive>) => void, string]> = [
    ['미저장 편집이 생김(저장 순번은 그대로)', (live) => live.setHost!({ save: { ...SAVE, unsaved: '저장 대기' } }), '확정 신청을 보류했습니다 — 서버에 저장되지 않은 편집이 있습니다(저장 대기)'],
    ['잠금이 걸림', (live) => live.setHost!({ lock: '다른 탭에서 이 버전이 더 최근에 저장됐습니다', lockKey: 'saved-elsewhere' }), '다른 탭에서 이 버전이 더 최근에 저장됐습니다'],
    ['권한이 빠짐(담당 시스템 밖)', (live) => live.setMe!({ ...ME(), systems: [] }), T.noPerm],
  ];
  it.each(cases)('[BH-model-359][BH-model-362] 연결 문서를 읽는 사이 %s — 보내지 않고 맨 앞 확인과 같은 안내', async (_n, change, text) => {
    let release!: () => void;
    const s: Srv = {};
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME(), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) }, live);
    typeWhy();
    s.docGate = new Promise<void>((r) => (release = r));
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    await settle();
    expect(toastText()).toBe('');
    await act(async () => {
      change(live);
    });
    release();
    await waitFor(() => expect(toastText()).toContain(text));
    await settle();
    expect(posts(f)).toHaveLength(0);
    expect($('#pn-confirm')).not.toBeNull();
  });
  it('그사이 바뀐 것이 없으면 그대로 보낸다(안내 순서 R1-07은 그대로)', async () => {
    let release!: () => void;
    const s: Srv = {};
    const f = fakeVersions(ME(), {}, server(s));
    await openConfirm(f, { items: liveItems(docOf()) });
    typeWhy();
    s.docGate = new Promise<void>((r) => (release = r));
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    release();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await waitFor(() => expect(toastText()).toContain('확정 신청 AP-2026-0031'));
  });
  it('간직한 신청을 다시 보내는 길도 같은 확인 — 처리 중 409 뒤 잠금이 걸리면 다시 보내지 않는다', async () => {
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME());
    await openConfirm(f, {}, live);
    typeWhy();
    f.queue.submit = [IN_PROGRESS];
    await clickGo();
    await waitFor(() => expect(toastText()).toContain(T.inProgress));
    await act(async () => {
      live.setHost!({ lock: '검토 중이라 편집할 수 없습니다', lockKey: 'review' });
    });
    await clickGo();
    await waitFor(() => expect(toastText()).toContain('검토 중이라 편집할 수 없습니다'));
    expect(posts(f)).toHaveLength(1);
  });
});

describe('[TPG6F02-R2-02 기각 고정] 입력은 달라 보여도 직렬화한 본문이 같으면 같은 키', () => {
  it('참조자 없이 보냄(기본값 로드 전) → 처리 중 409 → 기본값이 보인 뒤 전부 뺌(null → []) → 다시 누름 = cc 없는 같은 본문 · 같은 키(앞 신청의 결과를 그대로 받는다)', async () => {
    let release!: () => void;
    const s: Srv = { ccGate: new Promise<void>((r) => (release = r)), cc: { items: [{ id: 'town', name: '시험 기관 담당자', roles: ['owner'] }], defaultIds: ['town'] } };
    const f = fakeVersions(ME(), {}, server(s));
    await openConfirm(f);
    typeWhy();
    f.queue.submit = [IN_PROGRESS];
    await clickGo();
    await waitFor(() => expect(toastText()).toContain(T.inProgress));
    release();
    await waitFor(() => expect(document.querySelectorAll('#cf-ccl [data-cc]')).toHaveLength(1));
    fireEvent.click($('#cf-ccl [data-cc="town"]')!);
    await waitFor(() => expect(document.querySelectorAll('#cf-ccl [data-cc]')).toHaveLength(0));
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect((p1!.body as { cc?: unknown }).cc).toBeUndefined();
    expect((p2!.body as { cc?: unknown }).cc).toBeUndefined();
    expect(p2!.body).toEqual(p1!.body);
    expect(keyOf(p2)).toBe(keyOf(p1));
    await waitFor(() => expect(toastText()).toContain('확정 신청 AP-2026-0031'));
  });
});
