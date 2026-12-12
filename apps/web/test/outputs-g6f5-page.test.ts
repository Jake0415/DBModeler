// @vitest-environment jsdom
// T-P3-G6F5 수정 1 — 산출물 만들기 403 구분(G6F5-02 · 목업 outputs.html liveGoBlock 135 ~ 138줄):
// out.export 권한 회수면 ‘내려받기 권한이 바뀌어 …’ + 계정 정보를 다시 읽어 [만들기]를 다시 판정(흐리게 + 이유),
// 결재선에서 빠져 사본 열람만 거절되면 ‘결재 중인 제출 사본은 신청자와 결재 담당자만 …’ + 그 사본을 선택지에서 뺀다(계정은 그대로).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, waitFor, fireEvent } from '@testing-library/react';
import { renderApp } from './render';
import { REVIEW, fakeOutputs, installFetch, sentOf, type FakeOutputs } from './outputsServer';
import { meOf } from './fixtures';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const EXPORTS = '/api/v1/areas/a1/exports';
const toastText = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent ?? '').join(' | ');
const opts = () => [...$<HTMLSelectElement>('#o-ver').options].map((o) => [o.value, o.text]);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function open(path: string, setup?: (f: FakeOutputs) => void) {
  const f = fakeOutputs(meOf('tmodin'));
  setup?.(f);
  installFetch(f);
  renderApp(path, f.responder);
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
});
