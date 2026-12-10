// @vitest-environment jsdom
// T-P3-023 결재 문서 의견(목업 approvals.html 699 · 732 · 767 ~ 777 — DX-11) — 처리 이력 탭 아래 의견 칸 · 빈 값은 포커스만 · 저장하면 이력 ‘의견’ · 알림 · 처리 이력 탭 · 입력 칸 포커스.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr, sentOf, type FakeDoc } from './apprServer';
import { meOf } from './fixtures';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const LIVE = doc({ id: 'REQ-2026-0016', title: '고객 단어 신청', myTurn: true, actions: { ...DECIDE } });
const DONE = doc({ id: 'REQ-2026-0007', title: '끝난 신청', step: 'done' });

const openHist = async (docs: FakeDoc[], id: string) => {
  const f = fakeAppr(meOf('tda'), docs);
  renderApp(`/approvals?box=queue&doc=${id}`, f.responder, '2026-12-07');
  await waitFor(() => expect($('#pn-doc [data-tab="hist"]')).not.toBeNull());
  fireEvent.click($('#pn-doc [data-tab="hist"]')!);
  return f;
};

describe('[BH-approvals-090][BH-approvals-158] 의견 남기기', () => {
  it('[BH-approvals-090] 결재 중 사전 문서 — 의견 칸(최대 200자) · 빈 값은 포커스만 · 저장하면 이력 ‘의견’ + 알림', async () => {
    const f = await openHist([{ doc: LIVE, boxes: ['queue'] }], LIVE.id);
    const input = $<HTMLInputElement>('#cm-in')!;
    expect(input.getAttribute('maxlength')).toBe('200');
    expect(input.getAttribute('aria-label')).toBe('의견');
    const go = [...document.querySelectorAll('#cm-f button')].find((b) => b.textContent === '의견 남기기') as HTMLButtonElement;
    fireEvent.click(go);
    expect(document.activeElement).toBe(input);
    expect(sentOf(f, 'POST', `/api/v1/approvals/${LIVE.id}/comments`)).toHaveLength(0);
    fireEvent.change(input, { target: { value: '  결재 의견  ' } });
    fireEvent.click(go);
    await waitFor(() => expect(document.body.textContent).toContain('의견을 남겼습니다. 처리 이력에 보이며 결재에는 영향이 없습니다'));
    expect(sentOf(f, 'POST', `/api/v1/approvals/${LIVE.id}/comments`)).toHaveLength(1);
    await waitFor(() => expect($('#pn-doc [role="tabpanel"]')?.textContent).toContain('결재 의견'));
    expect($('#pn-doc [role="tabpanel"]')?.textContent).toContain('의견');
    // 저장 뒤 처리 이력 탭 · 입력 칸 포커스(158) · 칸 비움
    expect($('#pn-doc [data-tab="hist"]')!.getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe($('#cm-in')));
    expect($<HTMLInputElement>('#cm-in')!.value).toBe('');
  });
  it('[BH-approvals-090] 끝난 문서에는 의견 칸이 없다(목업 732 live)', async () => {
    await openHist([{ doc: DONE, boxes: ['queue'] }], DONE.id);
    expect($('#cm-f')).toBeNull();
  });
  it('[BH-approvals-090] 서버 거부 — 서버 문구 알림 · 입력 유지', async () => {
    const f = fakeAppr(meOf('tda'), [{ doc: LIVE, boxes: ['queue'] }]);
    f.queue.comments = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '결재가 끝난 문서입니다' } }];
    renderApp(`/approvals?box=queue&doc=${LIVE.id}`, f.responder, '2026-12-07');
    await waitFor(() => expect($('#pn-doc [data-tab="hist"]')).not.toBeNull());
    fireEvent.click($('#pn-doc [data-tab="hist"]')!);
    fireEvent.change($('#cm-in')!, { target: { value: '의견' } });
    fireEvent.submit($('#cm-f')!);
    await waitFor(() => expect(document.body.textContent).toContain('결재가 끝난 문서입니다'));
    expect($<HTMLInputElement>('#cm-in')!.value).toBe('의견');
  });
});
