// @vitest-environment jsdom
// 결재함 엑셀 일괄 문서(T-P3-107 · MS-approvals-2) — 상세 응답의 batch 칸(계약 ApprovalBatchRef: id · no · part · kind · fileName · sub)을 가짜 결재 서버로.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalDetail } from '@neodb/api-client';
import { renderApp } from './render';
import { DECIDE, doc, fakeAppr, hist, type FakeDoc } from './apprServer';
import { sys } from './catalogServer';
import { meOf } from './fixtures';
import { batchLines, batchOf, dictRedoHref, type ApprBatchRef } from '../src/pages/approvals/apprRules';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const loc = () => screen.getByTestId('location').textContent ?? '';
const BATCH: ApprBatchRef = { id: '5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19', no: 'UP-2026-0007', part: 0, kind: 'term', fileName: '요구사항_용어_1차.xlsx', sub: { new: 112, chg: 3, pick: 4, conflict: 1, unuse: 0, hold: 2, ex: 8 } };
const xdoc = (o: Partial<ApprovalDetail> & { id: string }, batch: ApprBatchRef | null = BATCH): ApprovalDetail => ({ ...doc({ title: '엑셀 일괄 — 용어 120건 (요구사항_용어_1차.xlsx)', n: 120, ...o }), batch } as ApprovalDetail);
const open = async (path: string, who: string, docs: FakeDoc[]) => {
  const f = fakeAppr(meOf(who), docs);
  // [모델 엑셀 가져오기]는 지금 보는 시스템의 model.edit로 판정한다(T-P3-044 수정 2) — 시스템 목록을 준다
  renderApp(path, (url, init) => (new URL(url, 'http://x').pathname === '/api/v1/systems' ? { status: 200, body: { items: [sys({ code: 'ERP' })], nextCursor: null } } : f.responder(url, init)), '2026-12-07');
  await waitFor(() => expect($('#boxes')?.children.length).toBeGreaterThan(0));
  return f;
};

describe('[MS-approvals-2] 엑셀 일괄 문서 — 상세 · 승인 · 보완 경로', () => {
  it('[MS-approvals-2] 항목 탭 머리 두 줄 — 신규 · 변경(충돌 포함) · 후보 확정 · 사용 중지 / 보류 · 제외 · 업로드 링크(→ 업로드 이력)', async () => {
    const D = xdoc({ id: 'REQ-2026-0016', myTurn: true, actions: { ...DECIDE } });
    await open('/approvals?sel=REQ-2026-0016', 'tda', [{ doc: D, boxes: ['queue'] }]);
    await waitFor(() => expect($('#batch-sum')).not.toBeNull());
    const lines = [...$('#batch-sum')!.querySelectorAll('.mline')].map((m) => [...m.children].map((c) => c.textContent));
    expect(lines).toEqual([
      ['112신규', '4변경', '4후보 확정', '0사용 중지'],
      ['2보류', '8제외', '업로드 UP-2026-0007', '기준본 없음', '요구사항_용어_1차.xlsx'],
    ]);
    const a = within($('#batch-sum')!).getByRole('link', { name: 'UP-2026-0007' });
    expect(a.getAttribute('href')).toBe(`/uploads?sel=${BATCH.id}`);
    fireEvent.click(a);
    await waitFor(() => expect(loc()).toBe(`/uploads?sel=${BATCH.id}`));
  });

  it('[BH-approvals-075] 기준본 번호를 보이고, 파일 이름을 받지 못한 사람(null)에게는 이름 자리가 없다', async () => {
    const D = xdoc({ id: 'REQ-2026-0016', myTurn: true, actions: { ...DECIDE } }, { ...BATCH, fileName: null, baselineId: 'BL-20261116-0905' });
    await open('/approvals?sel=REQ-2026-0016', 'tda', [{ doc: D, boxes: ['queue'] }]);
    await waitFor(() => expect($('#batch-sum')).not.toBeNull());
    expect([...$('#batch-sum')!.querySelectorAll('.mline')[1]!.children].map((c) => c.textContent)).toEqual(['2보류', '8제외', '업로드 UP-2026-0007', '기준본 BL-20261116-0905']);
  });

  it('[MS-approvals-2] 바구니 문서(batch 없음 · null)에는 두 줄이 없다', async () => {
    const D = xdoc({ id: 'REQ-2026-0016', title: '고객 단어 신청', myTurn: true, actions: { ...DECIDE } }, null);
    await open('/approvals?sel=REQ-2026-0016', 'tda', [{ doc: D, boxes: ['queue'] }]);
    await waitFor(() => expect($('#pn-doc')?.textContent).toContain('고객 단어 신청'));
    expect($('#batch-sum')).toBeNull();
  });

  it('[MS-approvals-2] 승인 창 요약 — ‘{번호} {제목} · {n}건’(목업 760줄)', async () => {
    const D = xdoc({ id: 'REQ-2026-0016', myTurn: true, actions: { ...DECIDE } });
    await open('/approvals?sel=REQ-2026-0016', 'tda', [{ doc: D, boxes: ['queue'] }]);
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    fireEvent.click($('#btn-apr')!);
    await waitFor(() => expect($('#apr-sum')).not.toBeNull());
    expect($('#apr-sum')!.textContent!.startsWith('REQ-2026-0016 엑셀 일괄 — 용어 120건 (요구사항_용어_1차.xlsx) · 120건')).toBe(true);
  });

  it('[MS-approvals-2] 반려 · 회수된 내 엑셀 일괄 문서 — [보완해서 다시 신청] → 그 묶음 이어서 작업', async () => {
    const D = xdoc({ id: 'REQ-2026-0016', req: 'tmod', step: 'withdrawn', history: [hist({ act: 'withdraw', step: 'da', who: 'tmod' })] });
    await open('/approvals?sel=REQ-2026-0016&box=mine', 'tmod', [{ doc: D, boxes: ['mine'] }]);
    const redo = await screen.findByRole('link', { name: '보완해서 다시 신청' });
    expect(redo.getAttribute('href')).toBe(`/excel-import?resume=${BATCH.id}`);
  });

  it('[MS-approvals-2] 끝난 내 엑셀 일괄 문서 — 모델을 고칠 수 있으면 ‘이제 모델을 가져오세요’ + [모델 엑셀 가져오기]', async () => {
    const D = xdoc({ id: 'REQ-2026-0016', req: 'tmod', step: 'done', history: [hist({ act: 'approve', step: 'da' }), hist({ act: 'approve', step: 'final' })] });
    await open('/approvals?sel=REQ-2026-0016&box=mine', 'tmod', [{ doc: D, boxes: ['mine'] }]);
    await waitFor(() => expect($('#batch-next')).not.toBeNull());
    expect($('#batch-next')!.textContent).toBe('사전이 준비됐습니다 — 이제 모델을 가져오세요.모델 엑셀 가져오기');
    expect(within($('#batch-next')!).getByRole('link', { name: '모델 엑셀 가져오기' }).getAttribute('href')).toBe('/import-excel');
  });

  it('[MS-approvals-2] 남의 문서 · 모델 편집 권한이 없는 사람 · 바구니 문서에는 다음 할 일 띠가 없다(DOM 0)', async () => {
    const done = { step: 'done' as const, history: [hist({ act: 'approve', step: 'da' })] };
    for (const [who, D] of [
      ['tda', xdoc({ id: 'REQ-2026-0016', req: 'tmod', ...done })],
      ['tview', xdoc({ id: 'REQ-2026-0016', req: 'tview', ...done })],
      ['tmod', xdoc({ id: 'REQ-2026-0016', req: 'tmod', ...done }, null)],
    ] as const) {
      await open('/approvals?sel=REQ-2026-0016&box=all', who, [{ doc: D, boxes: ['mine'] }]);
      await waitFor(() => expect($('#pn-doc')?.textContent, who).toContain('REQ-2026-0016'));
      expect($('#batch-next'), who).toBeNull();
      cleanup();
    }
  });
});

describe('[BH-approvals-049] 머리 업로드 링크', () => {
  const D = (req: string) => xdoc({ id: 'REQ-2026-0016', req });
  for (const who of ['tmodin', 'tda']) {
    it(`[BH-approvals-049] 올린 사람 · 다른 사람 묶음을 보는 DA에게는 링크 — ${who}`, async () => {
      await open('/approvals?sel=REQ-2026-0016&box=all', who, [{ doc: D('tmodin'), boxes: ['mine'] }]);
      const a = await screen.findByRole('link', { name: '업로드 UP-2026-0007' });
      expect(a.getAttribute('href')).toBe(`/uploads?sel=${BATCH.id}`);
    });
  }
  it('[BH-approvals-049] 그 밖의 사람에게는 안내 글만', async () => {
    await open('/approvals?sel=REQ-2026-0016&box=all', 'town', [{ doc: D('tmodin'), boxes: ['queue'] }]);
    await waitFor(() => expect($('#pn-doc .rp-head')?.textContent).toContain('업로드 UP-2026-0007: 원본 파일은 올린 사람과 DA만 볼 수 있습니다'));
    expect(screen.queryByRole('link', { name: '업로드 UP-2026-0007' })).toBeNull();
  });
  it('[BH-approvals-049] 그 밖의 사람에게는 항목 탭에도 번호만 — 링크 · 파일 이름 없음', async () => {
    await open('/approvals?sel=REQ-2026-0016&box=all', 'town', [{ doc: D('tmodin'), boxes: ['queue'] }]);
    await waitFor(() => expect($('#batch-sum')).not.toBeNull());
    const last = [...$('#batch-sum')!.querySelectorAll('.mline')].at(-1)!;
    expect([...last.children].map((c) => c.textContent)).toEqual(['2보류', '8제외', '업로드 UP-2026-0007', '기준본 없음']);
    expect($('#pn-doc')!.querySelectorAll('a[href*="/uploads"]')).toHaveLength(0);
  });
});

describe('[BH-approvals-122] 반영 알림의 [반영본 내려받기]', () => {
  const files: string[] = [];
  const approve = async (who: string, req: string) => {
    files.length = 0;
    const D = xdoc({ id: 'REQ-2026-0016', req, step: 'final', line: { policyVer: 1, steps: ['da', 'final'], systemCode: null }, myTurn: true, actions: { ...DECIDE } });
    const f = fakeAppr(meOf(who), [{ doc: D, boxes: ['queue'] }]);
    renderApp(
      '/approvals?sel=REQ-2026-0016&box=queue',
      (url, init) => {
        const path = new URL(url, 'http://x').pathname;
        if (path.startsWith('/api/v1/dict-batches/')) {
          files.push(path);
          return { status: 200, body: 'x' };
        }
        return path === '/api/v1/systems' ? { status: 200, body: { items: [], nextCursor: null } } : f.responder(url, init);
      },
      '2026-12-07',
    );
    await waitFor(() => expect($('#btn-apr')).not.toBeNull());
    fireEvent.click($('#btn-apr')!);
    fireEvent.click(await waitFor(() => within($('#mo-apr')!).getByRole('button', { name: '승인', exact: true } as never)));
    await waitFor(() => expect($('#toasts')?.textContent).toContain('최종 승인. 사전에'));
  };
  const btn = () => screen.queryByRole('button', { name: '반영본 내려받기' });

  it('[BH-approvals-122] 묶음을 볼 수 있는 결재자(DA) — 누르면 반영본을 받고 ‘반영본_UP-….xlsx. 새 버전·ID가 들어간 편집용 엑셀’', async () => {
    await approve('tmulti', 'tmodin');
    fireEvent.click(btn()!);
    await waitFor(() => expect($('#toasts')?.textContent).toContain('반영본_UP-2026-0007.xlsx. 새 버전·ID가 들어간 편집용 엑셀'));
    expect(files).toEqual([`/api/v1/dict-batches/${BATCH.id}/files/applied`]);
  });
  it('[BH-approvals-122] 묶음을 볼 수 없는 결재자(기관 담당자)에게는 단추를 주지 않는다(서버가 404)', async () => {
    await approve('town', 'tmodin');
    expect(btn()).toBeNull();
  });
});

describe('[MS-approvals-2] 규칙', () => {
  it('[MS-approvals-2] batchOf — 칸이 없거나 null이면 바구니 문서', () => {
    expect(batchOf({})).toBeNull();
    expect(batchOf({ batch: null })).toBeNull();
    expect(batchOf(null)).toBeNull();
    expect(batchOf({ batch: BATCH })).toBe(BATCH);
  });
  it('[MS-approvals-2] 보완 경로 — 엑셀 일괄은 resume, 바구니는 사전 redo', () => {
    expect(dictRedoHref({ id: 'REQ-1', batch: BATCH } as never)).toBe(`/excel-import?resume=${BATCH.id}`);
    expect(dictRedoHref({ id: 'REQ-1' } as never)).toBe('/dictionary?redo=REQ-1');
  });
  it('[MS-approvals-2] 두 줄 숫자 — 변경 = chg + conflict', () => {
    expect(batchLines(BATCH)).toEqual({
      top: [
        [112, '신규'],
        [4, '변경'],
        [4, '후보 확정'],
        [0, '사용 중지'],
      ],
      bottom: [
        [2, '보류'],
        [8, '제외'],
      ],
    });
  });
});
