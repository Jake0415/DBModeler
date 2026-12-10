// @vitest-environment jsdom
// T-P2-G6F02 수정 4(재리뷰 3 — TPG6F02-R3-01):
// ① 계정이 바뀌면 패널의 계정별 상태(사유 · 참조자 고름 · 간직한 신청 · 멱등 키 · 진행 표시)를 통째로 버린다 — 같은 계정의 재확인이면 남는다
// ② 요청을 시작한 계정 정체(epoch)를 POST 바로 앞에서 한 번 더 확인한다 — 다르면 본문 · 키를 만들지 않고 조용히 끝낸다
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import { addEntity, liveItems, transactAtomic } from '@neodb/model-doc';
import type { Me } from '@neodb/api-client';
import { meOf } from './fixtures';
import { renderConfirm, type ConfirmLive } from './modelConfirmHarness';
import { AREA, fakeVersions, sentOf, type FakeVersions } from './modelVersionsServer';
import type { Responder } from './render';
import type { ModelConfirmHost } from '../src/pages/model-confirm/types';
import { T } from '../src/pages/model-confirm/confirmRules';
import { identityEpochNow } from '../src/session/sessionIdentity';

afterEach(() => cleanup());

const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s);
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
/** 풀린 조회 뒤의 단계(판정 → 연결 문서 → POST)가 끝까지 갈 만큼 기다린다 — ‘POST 0건’을 너무 일찍 보지 않게 */
const idle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
/** 조회가 서버에 닿을 때까지 · 응답하고 화면 흐름(진행 표시)이 끝날 때까지 직접 기다린다 — 시간 대기에 기대지 않음(F-722 ②) */
const entered = (s: Srv, k: 'judge' | 'doc') => waitFor(() => expect(s.log).toContain(`${k}>`));
const answered = async (s: Srv, k: 'judge' | 'doc') => {
  await waitFor(() => expect(s.log).toContain(`${k}<`));
  await waitFor(() => expect(goBtn().hasAttribute('aria-busy')).toBe(false));
  await settle();
};
const SUBMIT = `/api/v1/areas/${AREA}/versions/4/submit`;
/** A = 시험 모델러 */
const ME = () => meOf('tmod', '2026-12-08');
/** B = 같은 권한의 다른 계정 */
const OTHER = (): Me => ({ ...ME(), id: 'tmod2', name: '다른 모델러' });
/** A 그대로인데 담당 범위만 넓어짐 — 사람은 같고 계정 정체(D-056 서명)만 다르다. 신청 권한은 그대로 */
const WIDER = (): Me => ({ ...ME(), systems: [...ME().systems, 'HR'] });
const CC = { items: [{ id: 'town', name: '시험 기관 담당자', roles: ['owner'] }, { id: 'tda', name: '시험 DA', roles: ['da'] }], defaultIds: ['town'] };
const WHY_A = '앞 계정이 쓴 사유';
const WHY_B = '새 계정이 쓴 사유';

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

/** log = 조회 진입(‘judge>’ · ‘doc>’)과 응답(‘judge<’ · ‘doc<’) 순서 — 시간 대기 대신 이것을 기다린다(F-722 ②) */
interface Srv { judgeGate?: Promise<void>; docGate?: Promise<void>; log?: string[] }
/** 표준 판정(순번 128 · 막음 없음) · 참조자 후보(기본값 town) · 진행 중인 연결 문서 REQ-1 — 판정 · 연결 문서 응답은 문(gate)으로 붙잡을 수 있다 */
function server(s: Srv = {}): Responder {
  return async (url) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === `/api/v1/areas/${AREA}/versions/4/std-align`) {
      s.log?.push('judge>');
      if (s.judgeGate) await s.judgeGate;
      s.log?.push('judge<');
      return { status: 200, body: { head: { state: 'fresh', basis: { srcSeq: 128 }, stale: false }, items: [judgeRow('a1', 'ok'), judgeRow('a2', 'req')], nextCursor: null } };
    }
    if (u.pathname === `/api/v1/areas/${AREA}/cc-candidates`) return { status: 200, body: CC };
    if (u.pathname === '/api/v1/approvals/REQ-1') {
      s.log?.push('doc>');
      if (s.docGate) await s.docGate;
      s.log?.push('doc<');
      return { status: 200, body: { id: 'REQ-1', type: 'dict', step: 'da', items: [{ kind: 'term', name: '고객지비', status: 'pending' }], stepApprovers: 2 } };
    }
    return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
  };
}
async function openConfirm(f: FakeVersions, live: Partial<ConfirmLive>, host: Partial<ModelConfirmHost> = {}) {
  renderConfirm(ME(), f.responder, { host, live });
  await settle();
  fireEvent.click($('#open-confirm')!);
  await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
  await waitFor(() => expect(ccIds()).toEqual(['town']));
}
const whyBox = () => $<HTMLTextAreaElement>('#cf-why')!;
const goBtn = () => $<HTMLButtonElement>('#cf-go')!;
const typeWhy = (why: string) => fireEvent.change(whyBox(), { target: { value: why } });
const ccIds = () => [...document.querySelectorAll<HTMLElement>('#cf-ccl [data-cc]')].map((b) => b.dataset.cc);
/** [+ 참조자]로 한 명 더 고른다 */
const pickCc = async (id: string) => {
  fireEvent.click($('#cf-cc-add')!);
  fireEvent.change($('#cf-cc')!, { target: { value: id } });
  await waitFor(() => expect(ccIds()).toContain(id));
};
const clickGo = async () => {
  await act(async () => {
    fireEvent.click(goBtn());
  });
  await settle();
};
/** /auth/me가 다른 나를 돌려줌 — 시험 도우미가 제품 판정(applyIdentity)으로 정체 epoch를 올리고 화면의 나를 바꾼다 */
const becomes = async (live: Partial<ConfirmLive>, me: Me) => {
  await act(async () => {
    live.setMe!(me);
  });
  await settle();
};
const posts = (f: FakeVersions) => sentOf(f, 'POST', SUBMIT);
const keyOf = (p: { headers: Headers } | undefined) => p?.headers.get('idempotency-key');

describe('[TPG6F02-R3-01 ①] 계정이 바뀌면 앞 계정의 입력 · 간직한 신청을 넘기지 않는다', () => {
  it('[TPG6F02-R3-01] A가 사유 · 참조자를 넣은 뒤 B로 바뀌면 사유 · 참조자 칸이 처음 값이다', async () => {
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME(), {}, server());
    await openConfirm(f, live);
    typeWhy(WHY_A);
    await pickCc('tda');
    expect(ccIds()).toEqual(['town', 'tda']);
    const at = identityEpochNow();
    await becomes(live, OTHER());
    expect(identityEpochNow()).toBe(at + 1);
    expect($('#pn-confirm')).not.toBeNull();
    expect(whyBox().value).toBe('');
    expect(ccIds()).toEqual(['town']);
    expect(goBtn().disabled).toBe(true);
    expect(goBtn().hasAttribute('aria-busy')).toBe(false);
  });
  it('[TPG6F02-R3-01][D-056] A가 결과를 모르는 신청을 간직한 채 B로 바뀜 → B가 [확정 신청]: 본문에 A의 사유 · 참조자가 없고 A의 멱등 키가 아니다', async () => {
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME(), {}, server());
    await openConfirm(f, live);
    typeWhy(WHY_A);
    await pickCc('tda');
    f.queue.submit = ['network'];
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await becomes(live, OTHER());
    // B가 사유를 넣기 전 — A의 입력 · 간직본으로는 나가지 않는다
    await clickGo();
    await idle();
    expect(goBtn().disabled).toBe(true); // 사유가 빈 B — 단추 자체가 막혀 POST가 나갈 수 없다(시간 대기만으로 0건을 보지 않음 — F-722 ②)
    expect(posts(f)).toHaveLength(1);
    typeWhy(WHY_B);
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(p1!.body).toMatchObject({ why: WHY_A, cc: ['town', 'tda'] });
    // B의 본문 = B가 넣은 사유 + 참조자 기본값(A가 고른 tda 없음)
    expect(p2!.body).toMatchObject({ expectedSeq: 128, why: WHY_B, cc: ['town'] });
    expect(JSON.stringify(p2!.body)).not.toContain(WHY_A);
    expect(keyOf(p2)).toBeTruthy();
    expect(keyOf(p2)).not.toBe(keyOf(p1));
    await waitFor(() => expect(toastText()).toContain('확정 신청 AP-2026-0031'));
  });
  it('[TPG6F02-R3-01] 같은 계정으로 /auth/me만 다시 확인하면 입력 · 간직본이 남고 다시 보내기는 같은 본문 · 같은 키다(F-318)', async () => {
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME(), {}, server());
    await openConfirm(f, live);
    typeWhy(WHY_A);
    await pickCc('tda');
    f.queue.submit = ['network'];
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    const at = identityEpochNow();
    // 새 객체 · 같은 정체
    await becomes(live, ME());
    expect(identityEpochNow()).toBe(at);
    expect(whyBox().value).toBe(WHY_A);
    expect(ccIds()).toEqual(['town', 'tda']);
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(p2!.body).toEqual(p1!.body);
    expect(p2!.body).toMatchObject({ why: WHY_A, cc: ['town', 'tda'] });
    expect(keyOf(p2)).toBe(keyOf(p1));
  });
  it('[TPG6F02-R3-01][D-056] 간직한 뒤 같은 사람의 정체(담당 범위)만 바뀌면 자기 입력은 남고, 간직한 본문 · 키 대신 새 판정 · 새 키로 보낸다', async () => {
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME(), {}, server());
    await openConfirm(f, live);
    typeWhy(WHY_A);
    f.queue.submit = ['network'];
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    const at = identityEpochNow();
    await becomes(live, WIDER());
    expect(identityEpochNow()).toBe(at + 1);
    expect(whyBox().value).toBe(WHY_A);
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(p2!.body).toMatchObject({ why: WHY_A });
    expect(keyOf(p2)).toBeTruthy();
    expect(keyOf(p2)).not.toBe(keyOf(p1));
  });
});

describe('[TPG6F02-R3-01 ②] 요청을 시작한 계정을 POST 바로 앞에서 확인한다', () => {
  const gates: Array<[string, 'judgeGate' | 'docGate']> = [
    ['판정', 'judgeGate'],
    ['연결 문서', 'docGate'],
  ];
  it.each(gates)('[TPG6F02-R3-01][BH-model-359] A가 사유 · 참조자를 넣고 [확정 신청] → %s 조회 중 B로 바뀜 → 조회가 끝남: POST가 나가지 않고 진행 표시가 풀린다', async (_n, gate) => {
    let release!: () => void;
    const s: Srv = { log: [] };
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME(), {}, server(s));
    await openConfirm(f, live, { items: liveItems(docOf()) });
    typeWhy(WHY_A);
    await pickCc('tda');
    s[gate] = new Promise<void>((r) => (release = r));
    await act(async () => {
      fireEvent.click(goBtn());
    });
    await settle();
    expect(goBtn().getAttribute('aria-busy')).toBe('true');
    await entered(s, gate === 'judgeGate' ? 'judge' : 'doc');
    await becomes(live, OTHER());
    release();
    await answered(s, gate === 'judgeGate' ? 'judge' : 'doc');
    expect(posts(f)).toHaveLength(0);
    expect(goBtn().hasAttribute('aria-busy')).toBe(false);
    expect(toastText()).toBe('');
    expect(whyBox().value).toBe('');
    // B가 자기 사유로 신청하면 B의 본문만 나간다
    typeWhy(WHY_B);
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(posts(f)[0]!.body).toMatchObject({ why: WHY_B, cc: ['town'] });
    expect(JSON.stringify(posts(f)[0]!.body)).not.toContain(WHY_A);
  });
  it('[TPG6F02-R3-01][D-056] 연결 문서 조회 중 같은 사람의 정체(담당 범위)가 바뀌어 epoch가 오르면 보내지 않는다 — 안내 없이 끝나고 진행 표시가 풀리며, 다시 누르면 지금 정체로 보낸다', async () => {
    let release!: () => void;
    const s: Srv = { log: [] };
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME(), {}, server(s));
    await openConfirm(f, live, { items: liveItems(docOf()) });
    typeWhy(WHY_A);
    s.docGate = new Promise<void>((r) => (release = r));
    await act(async () => {
      fireEvent.click(goBtn());
    });
    await settle();
    expect(goBtn().getAttribute('aria-busy')).toBe('true');
    await entered(s, 'doc');
    await becomes(live, WIDER());
    release();
    await answered(s, 'doc');
    expect(posts(f)).toHaveLength(0);
    expect(toastText()).toBe('');
    expect(goBtn().hasAttribute('aria-busy')).toBe(false);
    expect(goBtn().disabled).toBe(false);
    // 자기 입력은 남는다 — 다시 누르면 새로 시작한 요청이 나간다
    expect(whyBox().value).toBe(WHY_A);
    delete s.docGate;
    await clickGo();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(posts(f)[0]!.body).toMatchObject({ why: WHY_A });
  });
  it('[TPG6F02-R3-01][BH-model-362] 조회 중 같은 사람의 권한이 빠지면(정체 epoch도 오름) 조용히 끝내지 않고 이유를 안내한다 — 보내지 않음', async () => {
    let release!: () => void;
    const s: Srv = { log: [] };
    const live: Partial<ConfirmLive> = {};
    const f = fakeVersions(ME(), {}, server(s));
    await openConfirm(f, live, { items: liveItems(docOf()) });
    typeWhy(WHY_A);
    s.docGate = new Promise<void>((r) => (release = r));
    await act(async () => {
      fireEvent.click(goBtn());
    });
    await settle();
    const at = identityEpochNow();
    await entered(s, 'doc');
    await becomes(live, { ...ME(), systems: [] });
    expect(identityEpochNow()).toBe(at + 1);
    release();
    await waitFor(() => expect(toastText()).toContain(T.noPerm));
    await answered(s, 'doc');
    expect(posts(f)).toHaveLength(0);
    expect(goBtn().hasAttribute('aria-busy')).toBe(false);
  });
});
