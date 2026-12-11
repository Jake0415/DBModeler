// @vitest-environment jsdom
// 결재 화면의 공통표준 신청 문서(T-P3-604) — 반영 중 · 실패, 항목 1,000건 초과 안내, 바구니로 돌려보내지 않음
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalDetail } from '@neodb/api-client';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr } from './apprServer';
import { fakeCommon, batch } from './commonServer';
import { meOf } from './fixtures';
import { allRejected, dictRedoHref, footView, stepTag } from '../src/pages/approvals/apprRules';
import { selfStepText } from '../src/pages/approvals/DocPanel';
import { resultText, returnRows } from '../src/pages/approvals/ApprovalsPage';
import type { CommonApply } from '../src/pages/std-common/port';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});
const mk = (apply: Partial<CommonApply> = {}, o: Partial<ApprovalDetail> = {}) =>
  ({ ...doc({ id: 'REQ-2026-0031', title: '공통표준 9차(2026.05) 반영 — 1,200건', step: 'final', ...o }), common: { batchId: 'b1', no: 'CE-2026-0001', ver: '2026.05', round: 9, apply: { state: 'none', done: 0, error: null, at: null, ...apply } } }) as ApprovalDetail;
const open = async (d: ApprovalDetail) => {
  const f = fakeAppr(meOf('tda'), [{ doc: d, boxes: ['queue'] }]);
  const c = fakeCommon(f.responder, [batch({ status: 'submitted' })]);
  renderApp(`/approvals?box=queue&doc=${d.id}`, c.responder, '2026-12-07');
  await waitFor(() => expect(document.querySelector('#common-doc')).not.toBeNull());
  return { el: document.querySelector<HTMLElement>('#common-doc')!, c };
};

describe('공통표준 신청 문서', () => {
  it('상태 배지 — 반영 중 · 반영 실패가 단계보다 앞선다', () => {
    const plain = stepTag(doc({ id: 'x', step: 'final' })).label;
    expect(stepTag(mk({ state: 'running' })).label).toBe('반영 중');
    expect(stepTag(mk({ state: 'queued' })).label).toBe('반영 중');
    expect(stepTag(mk({ state: 'failed' })).label).toBe('반영 실패');
    expect(stepTag(mk()).label).toBe(plain);
    // 반려 · 완료로 끝난 문서는 그 상태가 앞선다
    expect(stepTag(mk({ state: 'failed' }, { step: 'rejected' })).label).not.toBe('반영 실패');
  });
  it('반려 · 회수해도 바구니로 돌려보내지 않고, 다시 신청은 새 판 반영으로', () => {
    expect(returnRows(mk({}, { step: 'rejected' }), null)).toEqual([]);
    expect(dictRedoHref(mk())).toBe('/std-common?tab=new');
  });
  it('[TP3604-03] 앞 1,000건만 실린 문서 — 실린 것을 모두 반려해도 문서 반려가 아니다', () => {
    const base = doc({ id: 'x' }).items[0]!;
    const items = Array.from({ length: 1000 }, (_, i) => ({ ...base, key: `k${i}`, name: `단어${i}`, seq: i + 1 }));
    const marks = Object.fromEntries(items.map((x) => [x.key, '사유']));
    const cut = { ...mk({}, { items, step: 'da', myTurn: true, actions: { ...DECIDE } }), n: 1200 } as ApprovalDetail;
    expect(allRejected(cut, marks)).toBe(false);
    const r = footView(cut, meOf('tda'), '2026-12-07', marks).right;
    expect(r).toMatchObject({ kind: 'decide', approve: '200건 승인 · 1000건 반려' });
    expect(selfStepText(cut, marks)).toContain('200건 승인');
    // 다 실린 공통표준 문서 · 다른 문서는 지금처럼
    expect(allRejected({ ...cut, n: 1000 } as ApprovalDetail, marks)).toBe(true);
    const plain = doc({ id: 'y' });
    expect(allRejected(plain, { k1: '사유', k2: '사유' })).toBe(true);
    expect(allRejected({ ...plain, n: 5 } as ApprovalDetail, { k1: '사유', k2: '사유' })).toBe(true);
  });
  it('마지막 승인 뒤 알림 — 반영을 시작했다고 알린다', () => {
    expect(resultText('approve', mk(), mk({ state: 'queued' }), 0)).toEqual({ text: '승인했습니다. 공통표준 반영을 시작했습니다 — 반영하는 동안은 이 문서를 처리할 수 없습니다', type: 'info' });
  });
  it('상세 — 판 · 반영 중 진행 · 실패 이유', async () => {
    const a = await open(mk({ state: 'running', done: 300 }));
    expect(a.el.textContent).toContain('공통표준 9차(2026.05)');
    expect(a.el.textContent).toContain('반영 중 · 300건');
    expect(document.querySelector('#foot-note')!.textContent).toContain('반영 중');
    cleanup();
    const b = await open(mk({ state: 'failed', error: '사전이 바뀌었습니다' }));
    expect(b.el.textContent).toContain('반영 실패 — 사전이 바뀌었습니다');
    expect(b.el.textContent).toContain('다시 승인하거나 반려하세요');
  });
  it('항목이 1,000건에서 잘린 문서 — 앞부분만 보인다고 알리고 고른 항목 전부를 묶음에서 본다', async () => {
    const base = doc({ id: 'x' }).items[0]!;
    const items = Array.from({ length: 1000 }, (_, i) => ({ ...base, key: `k${i}`, name: `단어${i}`, seq: i + 1 }));
    const { el, c } = await open(mk({}, { items }));
    expect(el.textContent).toContain('앞 1,000건만');
    fireEvent.click(within(el).getByRole('button', { name: '고른 항목 모두 보기' }));
    const dlg = within(await screen.findByRole('dialog'));
    expect(await dlg.findByText('탄소')).toBeTruthy();
    expect(c.sent.some((s) => s.path.endsWith('/b1/rows') && s.query.get('picked') === 'true')).toBe(true);
  }, 15000);
});
