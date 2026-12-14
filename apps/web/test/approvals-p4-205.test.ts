// @vitest-environment jsdom
// T-P4-205 결재함 대리 · 감리 — 가짜 결재 서버로 이력의 ‘(대리 — 원 담당자)’ 표기 · 대리인 바닥 버튼 · 실행 순간 대리 거절(403) 문구.
// 기대 근거(목업 = 사양): docs/ux/mockups/approvals.html 709(‘DA로서’ + 반려 · 승인 + 단축키) · 883(실행 순간 거절 문구) ·
//   905 · 940(이력 ‘DA 승인 (대리 — 이름)’ · ‘반려 (대리 — 이름)’). 실제 서버 · 위임 경로는 e2e/behaviors/p4-205-approvals-deleg.spec.ts.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr, hist, type FakeDoc } from './apprServer';
import { meOf } from './fixtures';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const open = async (path: string, who: string, docs: FakeDoc[]) => {
  const f = fakeAppr(meOf(who), docs);
  renderApp(path, f.responder, '2026-12-07');
  await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
  return f;
};
const histRows = () => [...document.querySelectorAll('#pn-doc [role=tabpanel] tr')].map((r) => [r.children[1]?.textContent, r.children[2]?.textContent]);

describe('처리 이력 — 대리 표기', () => {
  it('[BH-approvals-089][BH-approvals-124][R-08] 대리 승인 · 대리 반려는 ‘(역할) 승인 (대리 — 원 담당자)’ · ‘반려 (대리 — 원 담당자)’, 직접 처리는 표기 없음', async () => {
    const D = doc({
      id: 'REQ-2026-0007',
      step: 'rejected',
      req: 'tmod',
      history: [
        hist({ act: 'approve', step: 'da', label: 'DA 승인', who: 'tda2', whoName: '시험 DA2', forId: 'tda', forName: '시험 DA' }),
        // label = 실제 서버 값(domain apprActLabel('final', 'reject') = ‘최종 반려’). 목업 940줄은 ‘반려’ — 단계 접두는 계약 문구(F-1439, 계약 작업에서 맞춤)
        hist({ act: 'reject', step: 'final', label: '최종 반려', who: 'town2', whoName: '시험 기관 담당자2', forId: 'town', forName: '시험 기관 담당자', why: '보완' }),
      ],
    });
    const P = doc({ id: 'REQ-2026-0008', step: 'final', req: 'tmod', history: [hist({ act: 'approve', step: 'da', label: 'DA 승인' })] });
    await open('/approvals?box=all&sel=REQ-2026-0007', 'tda', [{ doc: D, boxes: ['all'] }, { doc: P, boxes: ['all'] }]);
    fireEvent.click(await screen.findByRole('tab', { name: /처리 이력/ }));
    expect(histRows()).toEqual([
      ['시험 모델러(외주)', '신청'],
      ['시험 DA2', 'DA 승인 (대리 — 시험 DA)'],
      ['시험 기관 담당자2', '최종 반려 (대리 — 시험 기관 담당자)'], // F-1439
    ]);
    // 직접 처리(forId 없음)는 대리 표기를 붙이지 않는다
    fireEvent.click(document.querySelector<HTMLElement>('#rows tr[data-id="REQ-2026-0008"]')!);
    await waitFor(() => expect($('#pn-doc .mono')?.textContent).toBe('REQ-2026-0008'));
    fireEvent.click(await screen.findByRole('tab', { name: /처리 이력/ }));
    expect(histRows().map((r) => r[1])).toEqual(['신청', 'DA 승인']);
  });
});

describe('바닥 — 대리인 결재 버튼 · 실행 순간 거절', () => {
  // 서버가 대리 자격으로 판정한 문서(myTurn · actions — canUserAct 위임 포함)를 그대로 그린다
  const PX = doc({ id: 'REQ-2026-0012', step: 'da', req: 'tmod', myTurn: true, actions: { ...DECIDE } });

  it('[BH-approvals-091][BH-approvals-001][R-08] 대리인(DA) — 대기함이 기본, ‘DA로서’ + 반려 + 승인 + ‘J K 이동 A 승인 R 반려’', async () => {
    await open('/approvals', 'tda2', [{ doc: PX, boxes: ['queue'] }]);
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('승인'));
    expect(document.querySelector('#boxes [aria-pressed=true]')?.getAttribute('data-box')).toBe('queue');
    const foot = $('.rp-foot')!;
    expect(within(foot).getByText('DA로서')).toBeTruthy();
    expect(within(foot).getByRole('button', { name: '반려' })).toBeTruthy();
    // 목업 KBD 상수(approvals.html) — <kbd>J</kbd><kbd>K</kbd> 이동 <kbd>A</kbd> 승인 <kbd>R</kbd> 반려
    const kbd = foot.querySelector('.kbdh')!;
    expect([...kbd.querySelectorAll('kbd')].map((k) => k.textContent)).toEqual(['J', 'K', 'A', 'R']);
    expect(kbd.textContent?.replace(/\s+/g, ' ').trim()).toBe('JK 이동 A 승인 R 반려');
  });

  it('[BH-approvals-111][R-08] 실행 순간 위임이 끝남(403 대리 거절) → ‘지금 역할(DA)로는 ID의 DA 단계를 처리할 수 없습니다’ · 처리 안 됨', async () => {
    const f = await open('/approvals?sel=REQ-2026-0012', 'tda2', [{ doc: PX, boxes: ['queue'] }]);
    f.queue.approve = [{ status: 403, body: { code: 'FORBIDDEN', message: '지금 역할(DA)로는 REQ-2026-0012의 DA 단계를 처리할 수 없습니다 — 위임이 끝났습니다', detail: { reason: 'not_delegated', step: 'da' } } }];
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await screen.findByText('지금 역할(DA)로는 REQ-2026-0012의 DA 단계를 처리할 수 없습니다');
    expect(f.docs[0]!.doc.step).toBe('da');
  });
});
