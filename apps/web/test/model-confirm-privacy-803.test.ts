// @vitest-environment jsdom
// T-P3-803 수정 1(TP3803-01) — 도메인 보안 값을 다 읽기 전 · 읽지 못했으면 검증 패널이 ‘통과’라고 하지 않고 확정 신청도 보내지 않는다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import * as Y from 'yjs';
import { addEntity, liveItems, transactAtomic } from '@neodb/model-doc';
import { domainSecurityLookup } from '@neodb/rules';
import { meOf } from './fixtures';
import { renderConfirm, type ConfirmLive } from './modelConfirmHarness';
import { AREA, fakeVersions, sentOf, type FakeVersions } from './modelVersionsServer';
import type { Responder } from './render';
import type { ModelConfirmHost } from '../src/pages/model-confirm/types';
import { JUDGE_WAIT } from '../src/pages/model-confirm/stdJudgePort';
import { T, checkGoView } from '../src/pages/model-confirm/confirmRules';

afterEach(() => {
  cleanup();
  JUDGE_WAIT.tries = 4;
  JUDGE_WAIT.ms = 1500;
});

const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s);
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const posts = (f: FakeVersions) => sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`);

/** 막음 없는 문서 — direct면 고객명에 사유 없는 직접 지정(privDirect 막음) */
function itemsOf(direct = false) {
  const d = new Y.Doc();
  transactAtomic(d, (w) => {
    addEntity(w, {
      id: 'e1', name: '고객', phys: 'TB_CUST', desc: '서비스를 쓰는 고객 정보',
      attrs: [
        { id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true, desc: '고객을 구별하는 번호' },
        { id: 'a2', name: '고객명', phys: 'CUST_NM', type: 'V', len: 10, desc: '고객을 부르는 이름', ...(direct ? { sec: { kind: 'general' as const, enc: null, basis: null, why: '' } } : {}) },
      ],
    });
  });
  return liveItems(d);
}
const server: Responder = (url) => {
  const p = new URL(url, 'http://x').pathname;
  if (p === `/api/v1/areas/${AREA}/versions/4/std-align`)
    return { status: 200, body: { head: { state: 'fresh', basis: { srcSeq: 128 }, stale: false }, items: ['a1', 'a2'].map((itemId) => ({ itemId, kind: 'attr', entityId: 'e1', st: 'ok', code: 'X', cand: null, s: 'ok', gone: false, xt: null })), nextCursor: null } };
  if (p === `/api/v1/areas/${AREA}/cc-candidates`) return { status: 200, body: { items: [], defaultIds: [] } };
  return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
};
const LOOK = domainSecurityLookup([]);
const wait = (state: 'pending' | 'failed', retry = () => {}) => ({ privacy: null, privacyWait: { state, retry } });

async function open(id: 'check' | 'confirm', host: Partial<ModelConfirmHost>) {
  const f = fakeVersions(meOf('tmod'), {}, server);
  const live: Partial<ConfirmLive> = {};
  renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items: itemsOf(), ...host }, live });
  await settle();
  fireEvent.click($(`#open-${id}`)!);
  await waitFor(() => expect($(`#pn-${id}`)).not.toBeNull());
  await settle();
  return { f, live };
}
async function submit() {
  fireEvent.change($('#cf-why')!, { target: { value: '고객 테이블 추가에 따른 확정' } });
  await act(async () => {
    fireEvent.click($('#cf-go')!);
  });
  await settle();
}

describe('[TP3803-01] 모델 검증 패널 — 개인정보 검사', () => {
  it('읽는 중이면 ‘막음이 없습니다’를 보이지 않고 막음 수는 ‘—’, 다 읽으면 통과로 바뀐다', async () => {
    const { live } = await open('check', wait('pending'));
    expect($('#pn-check')!.textContent).not.toContain('막음이 없습니다');
    expect($('#ck-n')!.textContent).toContain('—');
    expect($('#ck-n')!.classList.contains('b-success')).toBe(false);
    expect($('#ck-privacy-wait')!.textContent).toContain('개인정보');
    expect($('#ck-reprivacy')).toBeNull();
    act(() => live.setHost!({ privacy: LOOK, privacyWait: null }));
    await waitFor(() => expect($('#pn-check')!.textContent).toContain('막음이 없습니다'));
    expect($('#ck-privacy-wait')).toBeNull();
  });
  it('읽지 못했으면 [다시 조회]를 보인다', async () => {
    const retry = vi.fn();
    await open('check', wait('failed', retry));
    expect($('#pn-check')!.textContent).not.toContain('막음이 없습니다');
    fireEvent.click($('#ck-reprivacy')!);
    expect(retry).toHaveBeenCalledTimes(1);
  });
  it('[확정 신청 계속] — 흐리게 + 이유, 막음이 이미 있으면 건수가 먼저', () => {
    const base = { access: { state: 'show' } as const, hold: null, state: 'edit' as const, demo: false, judge: 'ready' as const };
    expect(checkGoView({ ...base, block: 0, privacy: 'pending' }).why).toBe(T.privacyNone);
    expect(checkGoView({ ...base, block: 0, privacy: 'failed' }).why).toBe(T.privacyNone);
    expect(checkGoView({ ...base, block: 2, privacy: 'pending' }).why).toContain('막음 2건');
    expect(checkGoView({ ...base, block: 0 }).why).toBe('');
  });
});

describe('[TP3803-01] 확정 신청 직전', () => {
  it('읽지 못했으면 보내지 않고 안내 + [모델 검증 열기]', async () => {
    const { f } = await open('confirm', wait('failed'));
    await submit();
    await waitFor(() => expect(toastText()).toContain(T.privacyWait));
    expect(posts(f)).toHaveLength(0);
    expect($('#pn-confirm')!.textContent).toContain('모델 검증 열기');
  });
  it('기다려도 끝나지 않으면 보내지 않는다', async () => {
    JUDGE_WAIT.tries = 2;
    JUDGE_WAIT.ms = 5;
    const { f } = await open('confirm', wait('pending'));
    await submit();
    await waitFor(() => expect(toastText()).toContain(T.privacyWait));
    expect(posts(f)).toHaveLength(0);
  });
  it('기다리는 사이 다 읽으면 그 값으로 검사해서 — 막음이 있으면 막고', async () => {
    JUDGE_WAIT.tries = 200;
    JUDGE_WAIT.ms = 5;
    const { f, live } = await open('confirm', { ...wait('pending'), items: itemsOf(true) });
    await submit();
    expect(posts(f)).toHaveLength(0);
    act(() => live.setHost!({ privacy: LOOK, privacyWait: null }));
    await waitFor(() => expect(toastText()).toContain('제출 직전 재검사: 막음 1건'));
    expect(posts(f)).toHaveLength(0);
  });
  it('없으면 한 번 보낸다', async () => {
    JUDGE_WAIT.tries = 200;
    JUDGE_WAIT.ms = 5;
    const { f, live } = await open('confirm', wait('pending'));
    await submit();
    act(() => live.setHost!({ privacy: LOOK, privacyWait: null }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
  });
});
