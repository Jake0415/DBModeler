// @vitest-environment jsdom
// T-P3-G6F5 수정 1 — 산출물 만들기 403 구분(G6F5-02 · 목업 outputs.html liveGoBlock 135 ~ 138줄):
// out.export 권한 회수면 ‘내려받기 권한이 바뀌어 …’ + 계정 정보를 다시 읽어 [만들기]를 다시 판정(흐리게 + 이유),
// 결재선에서 빠져 사본 열람만 거절되면 ‘결재 중인 제출 사본은 신청자와 결재 담당자만 …’ + 그 사본을 선택지에서 뺀다(계정은 그대로).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, waitFor, fireEvent } from '@testing-library/react';
import { focusManager, type QueryClient } from '@tanstack/react-query';
import { renderApp } from './render';
import { REVIEW, fakeOutputs, installFetch, sentOf, type FakeOutputs } from './outputsServer';
import { meOf } from './fixtures';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const EXPORTS = '/api/v1/areas/a1/exports';
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
const opts = () => [...$<HTMLSelectElement>('#o-ver').options].map((o) => [o.value, o.text]);

afterEach(() => {
  focusManager.setFocused(undefined);
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** 지금 화면의 쿼리 저장소 — 버전 목록 응답이 반영된 것을 관찰한다(G6F5-R4-02) */
let qc: QueryClient;
async function open(path: string, setup?: (f: FakeOutputs) => void) {
  const f = fakeOutputs(meOf('tmodin'));
  setup?.(f);
  installFetch(f);
  qc = renderApp(path, f.responder).queryClient;
  await waitFor(() => expect(document.querySelector('#o-ver option')).not.toBeNull());
  return f;
}
const meReads = (f: FakeOutputs) => sentOf(f, 'GET', '/api/v1/auth/me').length;

describe('산출물 만들기 403 — 사본 열람 거절과 권한 회수 구분(G6F5-02)', () => {
  it('[G6F5-02][BH-outputs-031] out.export 회수(가드 403 detail.perm) — 권한 문구 · 계정 정보를 다시 읽어 [만들기] 흐리게 + 조회 전용 이유', async () => {
    const f = await open('/outputs?area=a1');
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).not.toBe('true'));
    const before = meReads(f);
    // 그사이 관리자가 역할을 바꿈(out.export 없음) — 서버 가드가 403으로 막는다
    f.me = { ...meOf('tmodin'), roles: ['biz'], roleNames: ['업무 담당자'] };
    f.queue.createExport = [{ status: 403, body: { code: 'FORBIDDEN', message: '모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다 — DDL · ERD · 산출물 내려받기', detail: { perm: 'out.export' } } }];
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(toastText()).toContain('내려받기 권한이 바뀌어 만들지 않았습니다 — 지금 권한으로 다시 열었습니다'));
    expect(toastText()).not.toContain('결재 중인 제출 사본은');
    await waitFor(() => expect(meReads(f)).toBeGreaterThan(before));
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).toBe('true'));
    expect($('#o-go').getAttribute('title')).toBe('조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
  });

  it('[G6F5-02][BH-outputs-031] 결재선에서 빠져 사본 열람만 거절(403 detail.reason snapshot) — 열람 제한 문구 · 그 사본을 선택지에서 빼고 확정본으로, 계정은 다시 읽지 않음', async () => {
    const f = await open(`/outputs?area=a1&snap=${REVIEW.docId}`, (g) => {
      g.area = { ...g.area, version: { ...g.area.version, state: 'review' } };
      g.copies[`snap:${REVIEW.docId}`] = { basis: REVIEW, model: g.copies.conf!.model };
    });
    await waitFor(() => expect($<HTMLSelectElement>('#o-ver').value).toBe(`snap:${REVIEW.docId}`));
    expect(opts()).toContainEqual([`snap:${REVIEW.docId}`, 'v4 제출 사본 — 검토용(결재 중)']);
    const before = meReads(f);
    f.queue.createExport = [{ status: 403, body: { code: 'FORBIDDEN', message: '신청자 · 결재 담당자만 이 제출 사본을 열람할 수 있습니다', detail: { reason: 'snapshot' } } }];
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(toastText()).toContain('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다 — 지금 권한으로 다시 열었습니다'));
    expect(toastText()).not.toContain('내려받기 권한이 바뀌어');
    await waitFor(() => expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`));
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
    expect(meReads(f)).toBe(before);
    expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1);
  });

  // G6F5-R1-02 — 주소 없이 버전 목록에서 고른 결재 중 제출 사본. 서버는 그 사본 열람을 거절하지만 버전 목록에는 아직 남아 있을 수 있다
  const SNAP_DENY = { status: 403, body: { code: 'FORBIDDEN', message: '신청자 · 결재 담당자만 이 제출 사본을 열람할 수 있습니다', detail: { reason: 'snapshot' } } };
  const ver = (v: number, state: string, docId: string | null) => ({ ver: v, state, docId, docVisible: true, baseVer: null, freeze: null, rev: 1, snapshot: null, work: null });
  async function openListed() {
    const deny = { on: false };
    /** 만들기 · 버전 목록 응답을 붙잡는 문(G6F5-R3-01 — 요청 순서 경합 재현) */
    const gate: { create: Promise<void> | null; vers: Promise<void> | null } = { create: null, vers: null };
    const f = await open('/outputs?area=a1', (g) => {
      g.area = { ...g.area, version: { ...g.area.version, state: 'review' } };
      g.copies[`snap:${REVIEW.docId}`] = { basis: REVIEW, model: g.copies.conf!.model };
      const base = g.responder;
      g.responder = async (url, init) => {
        const u = new URL(url, 'http://x');
        if (u.pathname === '/api/v1/areas/a1/versions' && (init.method ?? 'GET') === 'GET') {
          g.sent.push({ url, method: 'GET', body: undefined, headers: new Headers() });
          if (gate.vers) await gate.vers;
          return { status: 200, body: { items: [ver(4, 'review', REVIEW.docId), ver(3, 'confirmed', 'AP-2026-0012')] } };
        }
        if (gate.create && u.pathname === EXPORTS && init.method === 'POST') {
          const r = base(url, init);
          await gate.create;
          return r;
        }
        if (deny.on && u.pathname === '/api/v1/areas/a1/compliance' && u.searchParams.get('snap') === REVIEW.docId) {
          g.sent.push({ url, method: 'GET', body: undefined, headers: new Headers() });
          return SNAP_DENY;
        }
        return base(url, init);
      };
    });
    await waitFor(() => expect(opts().map((o) => o[0])).toContain(`snap:${REVIEW.docId}`));
    return { f, deny, gate };
  }
  const versReads = (f: FakeOutputs) => sentOf(f, 'GET', '/api/v1/areas/a1/versions').length;
  /** 화면이 조회를 다시 읽게 한다(창 초점 — 오래된 조회 다시 읽기). 버전 목록이 만들기 요청 중에 도착하는 경합을 만든다 */
  const refocus = () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  };
  /** 목록에서 결재 중 제출 사본을 고르고, 만들기 응답(사본 열람 거절 403)을 붙잡은 채 [만들기]를 누른다 */
  async function goHeld(f: FakeOutputs, gate: { create: Promise<void> | null }) {
    fireEvent.change($<HTMLSelectElement>('#o-ver'), { target: { value: `snap:${REVIEW.docId}` } });
    await waitFor(() => expect(snapReads(f)).toBeGreaterThan(0));
    await waitFor(() => expect($('#o-go').hasAttribute('disabled') || $('#o-go').getAttribute('aria-disabled') === 'true').toBe(false));
    let release: () => void = () => undefined;
    gate.create = new Promise<void>((r) => (release = r));
    f.queue.createExport = [SNAP_DENY];
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    return release;
  }
  const snapReads = (f: FakeOutputs) => f.sent.filter((s) => s.url.includes('/compliance') && s.url.includes(`snap=${REVIEW.docId}`)).length;

  it('[G6F5-R1-02][BH-outputs-031] 목록에서 고른 사본으로 만들다 열람 거절 403 — 재조회가 403을 받아도 오류 화면으로 가지 않고, 그 사본을 빼고 확정본으로', async () => {
    const { f, deny } = await openListed();
    fireEvent.change($<HTMLSelectElement>('#o-ver'), { target: { value: `snap:${REVIEW.docId}` } });
    await waitFor(() => expect(snapReads(f)).toBeGreaterThan(0));
    await waitFor(() => expect($('#o-go').hasAttribute('disabled') || $('#o-go').getAttribute('aria-disabled') === 'true').toBe(false));
    deny.on = true;
    f.queue.createExport = [SNAP_DENY];
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(toastText()).toContain('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다'));
    await waitFor(() => expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`));
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
    // 잠깐 기다려도 화면이 남아 있다(/error?code=403으로 가지 않음)
    await new Promise((r) => setTimeout(r, 300));
    expect(document.querySelector('#o-ver')).not.toBeNull();
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
  });

  it('[G6F5-R1-02][BH-outputs-031] 목록에서 고른 사본의 준수율 조회가 먼저 열람 거절 403 — 오류 화면 대신 그 사본을 빼고 확정본으로 · 안내', async () => {
    const { deny } = await openListed();
    deny.on = true;
    fireEvent.change($<HTMLSelectElement>('#o-ver'), { target: { value: `snap:${REVIEW.docId}` } });
    await waitFor(() => expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`));
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
    await waitFor(() => expect(toastText()).toContain('신청자와 결재 담당자만'));
    await new Promise((r) => setTimeout(r, 300));
    expect(document.querySelector('#o-ver')).not.toBeNull();
  });

  it('[G6F5-R2-01][BH-outputs-031] 403으로 뺀 사본 — 그 사본은 다시 묻지 않지만, 같은 화면에서 권한이 돌아와 서버 목록이 새로 그 사본을 주면 다시 고를 수 있다', async () => {
    const { f, deny } = await openListed();
    deny.on = true;
    fireEvent.change($<HTMLSelectElement>('#o-ver'), { target: { value: `snap:${REVIEW.docId}` } });
    await waitFor(() => expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`));
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
    // 뺀 사본은 다시 묻지 않는다(재조회 억제)
    const denied = snapReads(f);
    await new Promise((r) => setTimeout(r, 300));
    expect(snapReads(f)).toBe(denied);
    expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`);
    // 권한이 돌아온 뒤 같은 화면에서 서버 목록을 새로 읽는다(확정본 만들기 409 → 산출물 조회 다시 읽기)
    deny.on = false;
    const versReads = sentOf(f, 'GET', '/api/v1/areas/a1/versions').length;
    f.queue.createExport = [{ status: 409, body: { code: 'CONFLICT', message: '영역 상태가 바뀌었습니다. 다시 확인하세요. 새로 고칩니다' } }];
    await waitFor(() => expect($('#o-go').hasAttribute('disabled') || $('#o-go').getAttribute('aria-disabled') === 'true').toBe(false));
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/areas/a1/versions').length).toBeGreaterThan(versReads));
    // 서버 목록이 다시 그 사본을 주므로 선택지에 돌아오고, 고르면 새로 읽어 그대로 쓴다(옛 403으로 다시 빼지 않는다)
    await waitFor(() => expect(opts().map((o) => o[0])).toContain(`snap:${REVIEW.docId}`));
    fireEvent.change($<HTMLSelectElement>('#o-ver'), { target: { value: `snap:${REVIEW.docId}` } });
    await waitFor(() => expect(snapReads(f)).toBeGreaterThan(denied));
    await new Promise((r) => setTimeout(r, 300));
    expect($<HTMLSelectElement>('#o-ver').value).toBe(`snap:${REVIEW.docId}`);
    expect(opts().map((o) => o[0])).toContain(`snap:${REVIEW.docId}`);
  });

  it('[G6F5-R3-01][BH-outputs-031] 만들기 요청 중 먼저 도착한 버전 목록으로는 403으로 뺀 사본을 되살리지 않는다', async () => {
    const { f, gate } = await openListed();
    const release = await goHeld(f, gate);
    // 만들기 응답이 오기 전에 버전 목록(그 사본을 아직 줌)을 새로 받는다
    const before = versReads(f);
    const versAt = () => qc.getQueryState(['outputs', 'versions', 'a1'])?.dataUpdatedAt ?? 0;
    const at0 = versAt();
    refocus();
    await waitFor(() => expect(versReads(f)).toBeGreaterThan(before));
    // 버전 목록 조회 성공이 반영된 것을 본 뒤에 403을 푼다(순서 보장 — G6F5-R4-02)
    await waitFor(() => expect(versAt()).toBeGreaterThan(at0));
    expect(qc.getQueryState(['outputs', 'versions', 'a1'])?.status).toBe('success');
    release();
    await waitFor(() => expect(toastText()).toContain('결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다'));
    await waitFor(() => expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`));
    await new Promise((r) => setTimeout(r, 300));
    expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`);
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
    focusManager.setFocused(undefined);
  });

  it('[G6F5-R3-01][BH-outputs-031] 거절 전에 보낸 버전 목록 요청이 거절 뒤에 도착해도 그 목록으로 되살리지 않는다', async () => {
    const { f, gate } = await openListed();
    const release = await goHeld(f, gate);
    // 버전 목록 요청을 보내 두고(응답은 붙잡음) 만들기 403을 먼저 받는다
    let releaseVers: () => void = () => undefined;
    gate.vers = new Promise<void>((r) => (releaseVers = r));
    const before = versReads(f);
    refocus();
    await waitFor(() => expect(versReads(f)).toBeGreaterThan(before));
    release();
    await waitFor(() => expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`));
    releaseVers();
    await new Promise((r) => setTimeout(r, 300));
    expect(opts().map((o) => o[0])).not.toContain(`snap:${REVIEW.docId}`);
    expect($<HTMLSelectElement>('#o-ver').value).toBe('conf');
    focusManager.setFocused(undefined);
  });
});
