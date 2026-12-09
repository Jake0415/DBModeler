// @vitest-environment jsdom
// 결재함 업무 검토 단계(T-P2-605 · FB-7 — 목업 approvals.html 349 ~ 366 · 708 · 902 ~ 912줄 · app.js docSteps 2660 ~ 2679줄).
// 판정 · 이력 문구는 서버(actions · history.label), 화면은 단계 표시 · 창 문구 · 결과 알림만.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalDetail } from '@neodb/api-client';
import { renderApp } from './render';
import { DECIDE, NO_ACTS, doc, fakeAppr, hist, sentOf } from './apprServer';
import { meOf } from './fixtures';
import { finalBlock, miniSteps, lineView } from '../src/pages/approvals/apprRules';
import { resultText } from '../src/pages/approvals/ApprovalsPage';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const BIZ_LINE = { policyVer: 1, steps: ['da', 'biz', 'final'] as ApprovalDetail['line']['steps'], systemCode: 'ERP' };
const M = (o: Partial<ApprovalDetail> & { id: string }) => doc({ line: BIZ_LINE, ...o });

describe('미니 스테퍼 · 결재선(BH-approvals-168)', () => {
  it('[BH-approvals-168][FB-7] 업무 검토가 있는 결재선은 4칸 — ‘4단계 중 n단계’, 끝나면 ‘모두 완료’', () => {
    expect(miniSteps(M({ id: 'a', step: 'da' })).dots.map((x) => [x.label, x.st])).toEqual([['신청', 'done'], ['DA 승인', 'cur'], ['업무 검토', 'wait'], ['최종 승인', 'wait']]);
    expect(miniSteps(M({ id: 'a', step: 'biz' })).sr).toBe('4단계 중 3단계, ');
    expect(miniSteps(M({ id: 'a', step: 'final' })).sr).toBe('4단계 중 4단계, ');
    expect(miniSteps(M({ id: 'a', step: 'done' })).sr).toBe('4단계 모두 완료, ');
    expect(miniSteps(doc({ id: 'b', step: 'da' })).sr).toBe('3단계 중 2단계, ');
  });

  it('[BH-approvals-168][FB-7] 최종 없는 결재선(업무 검토로 완료)은 최종 칸 없음 · 반려 · 회수는 진행 안 함', () => {
    const noF = miniSteps(M({ id: 'a', step: 'biz', line: { ...BIZ_LINE, steps: ['da', 'biz'] } }));
    expect(noF.dots.map((x) => x.st)).toEqual(['done', 'done', 'cur', 'none']);
    expect(noF.sr).toBe('3단계 중 3단계, ');
    expect(miniSteps(M({ id: 'a', step: 'rejected' })).dots.map((x) => x.st)).toEqual(['done', 'skip', 'skip', 'skip']);
  });

  it('[BH-approvals-168][FB-7] 상세 스테퍼 4칸 — 업무 검토 ‘업무 담당자(할당 영역)’ · 최종 없으면 ‘업무 검토로 완료’ 각주', () => {
    const v = lineView(M({ id: 'a', step: 'da' }));
    expect(v.steps.map((s) => s.label)).toEqual(['신청', 'DA 승인', '업무 검토', '최종 승인']);
    expect(v.steps[2]!.sub).toContain('업무 담당자(할당 영역)');
    const n = lineView(M({ id: 'a', step: 'biz', line: { ...BIZ_LINE, steps: ['da', 'biz'] } }));
    expect(n.steps.map((s) => s.label)).toEqual(['신청', 'DA 승인', '업무 검토', '최종 승인 없음']);
    // 목업 359줄 문구 그대로(‘업무 검토’ + ‘으로 완료’ — 목업이 사양)
    expect(n.note).toBe('결재선은 신청 당시 설정 기준 — 최종 승인 없음, 업무 검토으로 완료');
  });
});

describe('업무 검토 차례 · 할당 필요(BH-approvals-169 · 170 · 171)', () => {
  const before = M({ id: 'REQ-2026-0030', step: 'da' });
  it('[BH-approvals-169][FB-7] 결과 알림 — 업무 담당자에게 알림 / 할당 필요 이력이면 멈춤 안내(목업 912줄)', () => {
    const ok = M({ id: 'REQ-2026-0030', step: 'biz', history: [hist({ act: 'approve', step: 'da', label: 'DA 승인' })] });
    expect(resultText('approve', before, ok, 0)).toEqual({ text: 'DA 승인. 업무 담당자에게 알렸습니다', type: 'info' });
    const none = { ...ok, history: [...ok.history, hist({ act: 'biz_unassigned', step: 'biz', label: '업무 검토 담당자 없음 — 할당 필요' })] };
    expect(resultText('approve', before, none, 0)).toEqual({ text: 'DA 승인. 이 업무 영역에 할당된 업무 담당자가 없어 결재가 멈춰 있습니다 — Admin에게 할당을 요청하세요', type: 'danger' });
  });

  it('[BH-approvals-169][FB-7] 결과 알림 인원 수 — 상세 응답 stepApprovers n명 · 0명 멈춤 · null은 인원 없이(목업 912 · 917줄, S-25 ② ③ ⑥)', () => {
    const toBiz = M({ id: 'REQ-2026-0030', step: 'biz' });
    expect(resultText('approve', before, { ...toBiz, stepApprovers: 2 }, 0)).toEqual({ text: 'DA 승인. 업무 담당자 2명에게 알렸습니다', type: 'info' });
    expect(resultText('approve', before, { ...toBiz, stepApprovers: 0 }, 0)).toEqual({ text: 'DA 승인. 이 업무 영역에 할당된 업무 담당자가 없어 결재가 멈춰 있습니다 — Admin에게 할당을 요청하세요', type: 'danger' });
    expect(resultText('approve', before, { ...toBiz, stepApprovers: null }, 0)).toEqual({ text: 'DA 승인. 업무 담당자에게 알렸습니다', type: 'info' });
    const toFinal = M({ id: 'REQ-2026-0030', step: 'final' });
    const fromBiz = M({ id: 'REQ-2026-0030', step: 'biz' });
    expect(resultText('approve', fromBiz, { ...toFinal, stepApprovers: 3 }, 0)).toEqual({ text: '업무 담당자 승인. 최종 승인 담당자 3명에게 알렸습니다', type: 'info' });
    expect(resultText('approve', before, { ...toFinal, stepApprovers: 1 }, 1, 1)).toEqual({ text: 'DA 승인. 최종 승인 담당자 1명에게 알렸습니다 · 항목 1건 반려(신청자 바구니로 1건 돌려보냄)', type: 'info' });
    expect(resultText('approve', before, { ...toFinal, stepApprovers: 0 }, 0)).toEqual({ text: 'DA 승인. 이 시스템을 맡은 최종 승인자가 없어 결재가 멈춰 있습니다 — Admin에게 담당 지정을 요청하세요', type: 'danger' });
    expect(resultText('approve', before, { ...toFinal, stepApprovers: null }, 0)).toEqual({ text: 'DA 승인. 최종 승인 담당자에게 알렸습니다', type: 'info' });
  });

  it('[BH-approvals-171][FB-7] 업무 검토 승인자가 최종 차례 문서를 열면 조회 전용 이유(독립성)', () => {
    const d = M({ id: 'a', step: 'final', history: [hist({ act: 'approve', step: 'da', who: 'tda' }), hist({ act: 'approve', step: 'biz', who: 'tob' })] });
    expect(finalBlock(d, 'tob')).toBe('업무 검토 승인자는 최종 승인할 수 없습니다(최종 승인 독립성)');
    expect(finalBlock(d, 'town')).toBeNull();
  });

  it('[BH-approvals-169][BH-approvals-168][FB-7] DA 승인 창 ‘다음 단계 ‘업무 검토’(업무 담당자)’ → 할당 필요 응답 → 멈춤 안내 · 이력 두 줄(서버 문구) · 목록 미니 스테퍼', async () => {
    const d = M({ id: 'REQ-2026-0030', title: '인사 모델 확정', myTurn: true, actions: { ...DECIDE, rejectItems: false } });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue', 'all'] }]);
    const after = {
      ...d, step: 'biz' as const, rev: 2, myTurn: false, actions: { ...NO_ACTS },
      history: [hist({ act: 'approve', step: 'da', label: 'DA 승인' }), hist({ act: 'biz_unassigned', step: 'biz', label: '업무 검토 담당자 없음 — 할당 필요' })],
    };
    f.queue.approve = [{ status: 200, body: after }];
    renderApp('/approvals?sel=REQ-2026-0030', f.responder, '2026-12-07');
    await waitFor(() => expect(document.querySelector('#rows tr[data-id="REQ-2026-0030"]')).toBeTruthy());
    expect(document.querySelector('#rows tr[data-id="REQ-2026-0030"]')!.textContent).toContain('4단계 중 2단계');
    expect(document.querySelectorAll('#rows tr[data-id="REQ-2026-0030"] .mstep .ms-dot')).toHaveLength(4);
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('승인'));
    fireEvent.click($('#btn-apr')!);
    await waitFor(() => expect($('#apr-sum')?.textContent).toContain('승인하면 다음 단계 ‘업무 검토’(업무 담당자)로 넘어갑니다.'));
    fireEvent.click(within($('#mo-apr')!).getByRole('button', { name: '승인' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/approvals/REQ-2026-0030/approve')).toHaveLength(1));
    await screen.findByText(/이 업무 영역에 할당된 업무 담당자가 없어 결재가 멈춰 있습니다/);
  });

  it('[BH-approvals-169][FB-7] 처리 이력 — 서버 문구 그대로(신청 · DA 승인 · 할당 필요)', async () => {
    const d = M({ id: 'REQ-2026-0033', step: 'biz', history: [hist({ act: 'approve', step: 'da', label: 'DA 승인' }), hist({ act: 'biz_unassigned', step: 'biz', label: '업무 검토 담당자 없음 — 할당 필요' })] });
    const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['all'] }]);
    renderApp('/approvals?box=all&sel=REQ-2026-0033', f.responder, '2026-12-07');
    await waitFor(() => expect(screen.getByRole('tab', { name: /처리 이력/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('tab', { name: /처리 이력/ }));
    const rows = [...document.querySelectorAll('#pn-doc [role=tabpanel] tr')].map((x) => x.children[2]?.textContent);
    expect(rows).toEqual(['신청', 'DA 승인', '업무 검토 담당자 없음 — 할당 필요']);
  });

  it('[BH-approvals-170][FB-7] 업무 담당자 — 차례 문서는 [승인] · ‘업무 담당자로서’, 할당 밖(서버 actions 없음)은 버튼 없이 ‘지금은 업무 담당자 차례’', async () => {
    const mine = M({ id: 'REQ-2026-0031', step: 'biz', myTurn: true, actions: { ...DECIDE, rejectItems: false } });
    const f = fakeAppr(meOf('tbiz'), [{ doc: mine, boxes: ['queue', 'all'] }]);
    renderApp('/approvals?sel=REQ-2026-0031', f.responder, '2026-12-07');
    await waitFor(() => expect($('#btn-apr')?.textContent).toBe('승인'));
    expect($('#pn-doc')!.textContent).toContain('업무 담당자로서');
    cleanup();
    const other = M({ id: 'REQ-2026-0032', step: 'biz', myTurn: false, actions: { ...NO_ACTS } });
    const g = fakeAppr(meOf('tbiz'), [{ doc: other, boxes: ['all'] }]);
    renderApp('/approvals?sel=REQ-2026-0032', g.responder, '2026-12-07');
    await waitFor(() => expect($('#pn-doc')?.textContent).toContain('지금은 업무 담당자 차례입니다'));
    expect($('#btn-apr')).toBeNull();
  });
});
