// @vitest-environment jsdom
// 표준 맞추기 화면(SC-34) — 가짜 std-align 서버로 머리 · 칩 · 표 · 기본 선택 · 일괄 막대 · 예외/비대상 창 · 미리보기 → 적용 창 · 적용 순서 ·
// 머리 상태(building · stale · failed) · 권한별 화면(편집 / 조회 전용 / 범위 밖 403) · 맥락 띠 · 가져오기 띠 · 보완 띠.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { naPatternChunks } from '@neodb/rules';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { A1, A2, BASIS, ROWS, countsOf, fakeStd, row, stdSentOf, type FakeStd } from './stdServer';
import { area } from '../catalogServer';
import { CheckpointError, installCheckpointPort, type Checkpoint, type RestoreReq, type RestoreResult } from '../../src/pages/model/history/checkpointPort';
import type { StdAlignPreview } from '../../src/pages/standardize/port';
import { claimImport } from '../../src/pages/standardize/importOnce';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const loc = () => screen.getByTestId('location').textContent;
const trOf = (id: string) => $(`#rows tr[data-id="${id}"]`);
const box = (id: string) => trOf(id).querySelector<HTMLInputElement>('input[type=checkbox]')!;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function open(path: string, who = 'tmodin', setup?: (f: FakeStd) => void) {
  const f = fakeStd(meOf(who));
  setup?.(f);
  const view = renderApp(path, f.responder);
  await waitFor(() => expect(document.querySelector('#chips')).not.toBeNull());
  await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBeGreaterThan(0));
  return { f, view };
}
const sentBody = (f: FakeStd, op: string, i = 0) => stdSentOf(f, op)[i]!.body as { picks: Array<Record<string, unknown>>; basis?: unknown };
/**
 * 승인 띠 [반영]의 첫 미리보기에 ‘분석 뒤 바뀐 대상(changed)’을 하나 싣는다 — 바뀐 대상이 있어야 적용 창(재검토)이 뜬다(목업 471 ~ 490 · F-860).
 * 적용 창 경로의 불변식 시험이 창을 여는 데 쓴다. ids = 띠의 승인 행 전부(보내는 picks와 같은 순서), changed = 그중 바뀐 행
 */
const queueChangedBand = (f: FakeStd, ids: string[], changed: string) => {
  // TP3018-01: 서버는 첫 미리보기에 changed를 주지 않는다(review = gone만). 목록을 본 뒤 서버 모델에서 그 행 이름이 바뀐 상태를 만든다 —
  // 이후 미리보기 was.name이 목록 당시 값과 달라져 화면이 대조로 재검토에 올린다. ids는 호출 자리 설명용(보내는 picks 순서)
  void ids;
  f.rows.find((r) => r.itemId === changed)!.name = `${changed}x`;
};

describe('머리 · 칩 · 표', () => {
  it('[SC-34][BH-standardize-001][BH-standardize-002][BH-standardize-003] 경로 · 영역 메뉴(표준 맞추기 눌림) · 범위 배지 · 제목', async () => {
    const { f } = await open('/standardize?area=a1');
    expect($('#crumb-sys').textContent).toBe('통합ERP');
    expect($('#crumb-area').textContent).toBe('인사관리');
    expect($('h1').textContent).toBe('표준 맞추기');
    expect(screen.getByRole('link', { name: '표준 맞추기', current: 'page' })).toBeTruthy();
    expect($('#scope').textContent).toBe('범위: 영역 전체 · 테이블 3개 · 속성 7개');
    expect(new URL(stdSentOf(f, 'list')[0]!.url, 'http://x').pathname).toBe('/api/v1/areas/a1/versions/4/std-align');
  });
  it('[BH-standardize-018][BH-standardize-021] 칩 수 = 서버 head.counts · 누르면 그 상태만 + 건수 줄 + 주소 f · × 로 해제', async () => {
    await open('/standardize?area=a1');
    const chipText = [...document.querySelectorAll('#chips .chip')].map((c) => c.textContent);
    expect(chipText).toEqual(['전체 8', '할 일(미준수) 5', '표준 1', '사전에 있음 2', '조합 가능 1', '신청 중 1', '미등록 단어 1', '검수 기준 위반 1', '예외 1', '비대상 0']);
    fireEvent.click(screen.getByRole('button', { name: /^사전에 있음/ }));
    await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBe(2));
    expect($('#slh').textContent).toContain('8건 중 2건 · 테이블 순');
    expect(loc()).toBe('/standardize?area=a1&f=apply');
    fireEvent.click(screen.getByRole('button', { name: '상태 필터 지우기' }));
    await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBe(8));
    expect(loc()).toBe('/standardize?area=a1');
  });
  it('[BH-standardize-022] ?f=todo 로 열면 할 일 칩이 켜진 채 · 할 일 0건이면 전체 + 알림', async () => {
    await open('/standardize?area=a1&f=todo');
    expect($('#chips .chip.on').textContent).toBe('할 일(미준수) 5');
    expect(document.querySelectorAll('#rows tr').length).toBe(5);
    cleanup();
    await open('/standardize?area=a1&f=todo', 'tmodin', (f) => (f.rows = [row({ itemId: 'x1' })]));
    expect(await screen.findByText('남은 미준수가 없어 전체 목록을 보여 줍니다')).toBeTruthy();
    expect($('#chips .chip.on').textContent).toBe('전체 1');
  });
  it('[BH-standardize-020] 고른 상태에 행이 없으면 ‘필터에 맞는 항목이 없습니다’ + [모두 지우기]', async () => {
    await open('/standardize?area=a1&f=na');
    expect($('#rows').textContent).toContain('필터에 맞는 항목이 없습니다');
    fireEvent.click(screen.getByRole('button', { name: '모두 지우기' }));
    await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBe(8));
  });
  it('[BH-standardize-008][BH-standardize-010][BH-standardize-014][BH-standardize-063] 행 — 배지 · 두 줄(취소선 → 제안) · 진단 · 처리 글 · 마크업 해석 없음', async () => {
    await open('/standardize?area=a1');
    const at1 = trOf('at1');
    expect(at1.querySelector('.badge')!.textContent).toBe('사전에 있음');
    expect(at1.querySelector('td.mono s')!.textContent).toBe('현재 CUST_NUM');
    expect(at1.querySelector('td.mono b')!.textContent).toBe('제안 CUST_NO');
    expect(at1.querySelector('.dx')!.textContent).toContain('T-HAVE');
    expect(trOf('at5').textContent).toContain('변경 없음');
    expect(box('at5').disabled).toBe(true);
    expect(trOf('at4').textContent).toContain('고객<b>메모</b>');
    expect(trOf('at4').querySelector('b b')).toBeNull();
    expect(trOf('E2').textContent).toContain('배송기본 · 테이블명');
    expect(trOf('at3').textContent).toContain('‘수령자’ 미등록');
  });
  it('[BH-standardize-017] 분석할 속성이 없으면 빈 행 문구', async () => {
    await open('/standardize?area=a1', 'tmodin', (f) => (f.rows = []));
    expect($('#rows').textContent).toContain('이 업무 영역에 분석할 속성이 없습니다.');
  });
});

describe('선택 · 처리 · 일괄 막대', () => {
  it('[BH-standardize-016][BH-standardize-024] 기본 체크 = 사전에 있음 · 맞출 수 있는 신청 중, 미리보기 줄 숫자', async () => {
    await open('/standardize?area=a1');
    expect([...document.querySelectorAll<HTMLInputElement>('#rows input[type=checkbox]')].filter((c) => c.checked).map((c) => c.closest('tr')!.getAttribute('data-id'))).toEqual(['at1', 'at2', 'at7']);
    expect($('#sd-n').textContent).toBe('3건 선택');
    expect($('#sd-prev').textContent).toContain('3모델 변경');
    expect($('#sd-prev').textContent).toContain('0결재 신청');
    expect($('#sd-prev').textContent).toContain('3남는 미준수');
  });
  it('[BH-standardize-015][SC-34] 처리 선택지 = 서버 actions · 미등록의 기본 처리 = 후보 등록 · 바꾸면 체크되고 줄 숫자 반영', async () => {
    await open('/standardize?area=a1');
    const sel = trOf('E2').querySelector<HTMLSelectElement>('select')!;
    expect([...sel.options].map((o) => o.textContent)).toEqual(['용어 신청 묶음', '예외로 유지']);
    const s3 = trOf('at3').querySelector<HTMLSelectElement>('select')!;
    expect(s3.options[0]!.disabled).toBe(false);
    expect(s3.options[0]!.textContent).toBe('후보 등록');
    expect(s3.value).toBe('cand_register');
    fireEvent.change(sel, { target: { value: 'request_term' } });
    expect(box('E2').checked).toBe(true);
    expect($('#sd-prev').textContent).toContain('1결재 신청 (용어 1)');
  });
  it('[BH-standardize-023][BH-standardize-027] 머리 체크 = 보이는 처리 가능 행 모두 · 일부면 중간 · [선택 해제]', async () => {
    await open('/standardize?area=a1');
    expect($<HTMLInputElement>('#sd-all').indeterminate).toBe(true);
    fireEvent.click($('#sd-all'));
    expect($('#sd-n').textContent).toBe('6건 선택');
    fireEvent.click($('#sd-clear'));
    expect($('#sd-n').textContent).toBe('처리할 행을 고르세요');
    expect($<HTMLButtonElement>('#sd-clear').disabled).toBe(true);
    expect($('#sd-apply').getAttribute('aria-disabled')).toBe('true');
  });
  it('[BH-standardize-026] 필터로 가린 선택은 ‘숨긴 선택 N건 제외’ · 적용 대상에서 빠짐', async () => {
    const { f } = await open('/standardize?area=a1');
    fireEvent.click(screen.getByRole('button', { name: /^신청 중/ }));
    await waitFor(() => expect($('#sd-prev').textContent).toContain('숨긴 선택 2건 제외'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    expect(sentBody(f, 'preview').picks.map((p) => p.itemId)).toEqual(['at7']);
  });
  it('[BH-standardize-028][BH-standardize-029][BH-standardize-030][BH-standardize-031][BH-standardize-064] 예외 창 — 사유 필수 · 기록 · 토스트 [실행 취소]', async () => {
    await open('/standardize?area=a1');
    fireEvent.click(box('at1'));
    fireEvent.click(box('at2'));
    fireEvent.click(box('at7'));
    fireEvent.click(box('at4'));
    fireEvent.click($('#sd-ex'));
    expect($('#mo-ex-t').textContent).toBe('예외로 유지 (선택 1건)');
    expect($('#mo-ex').textContent).toContain('고객기본.고객<b>메모</b>');
    expect($('#sx-go').getAttribute('aria-disabled')).toBe('true');
    expect($('#sx-need').textContent).toBe('사유를 입력해야 합니다');
    fireEvent.change($('#sx-why'), { target: { value: '외부 연계' } });
    fireEvent.click($('#sx-go'));
    await waitFor(() => expect(document.querySelector('#mo-ex')).toBeNull());
    expect(trOf('at4').querySelector('.badge')!.textContent).toBe('예외');
    expect(trOf('at4').textContent).toContain('사유: 외부 연계');
    expect($('#sd-n').textContent).toBe('기록 1건 대기');
    expect($('#sd-apply').textContent).toBe('기록 1건 적용');
    await waitFor(() => expect(document.activeElement?.id).toBe('sd-apply'));
    fireEvent.click(await screen.findByRole('button', { name: '실행 취소' }));
    expect(await screen.findByText('1건을 되돌렸습니다')).toBeTruthy();
    expect(trOf('at4').querySelector('.badge')!.textContent).toBe('검수 기준 위반');
  });
  it('[BH-standardize-032][BH-standardize-033][BH-standardize-034][BH-standardize-036] 비대상 창 — 구분 · 사유 필수 · ‘<구분> · <사유>’ · Esc 닫기', async () => {
    await open('/standardize?area=a1');
    fireEvent.click($('#sd-more'));
    fireEvent.click($('#sd-na'));
    expect($('#mo-na-t').textContent).toBe('비대상으로 지정 (선택 3건)');
    fireEvent.keyDown($('#mo-na'), { key: 'Escape' });
    await waitFor(() => expect(document.querySelector('#mo-na')).toBeNull());
    fireEvent.click($('#sd-more'));
    fireEvent.click($('#sd-na'));
    expect($('#na-go').getAttribute('aria-disabled')).toBe('true');
    expect($<HTMLInputElement>('#na-rule').disabled).toBe(false);
    fireEvent.change($('#na-kind'), { target: { value: '외부 시스템 소유 컬럼' } });
    fireEvent.change($('#na-why'), { target: { value: '타 시스템' } });
    fireEvent.click($('#na-go'));
    expect(await screen.findByText(/2건을 비대상으로 지정했습니다/)).toBeTruthy();
    expect(trOf('at1').textContent).toContain('사유: 외부 시스템 소유 컬럼 · 타 시스템');
  });
  it('[BH-standardize-035] 비대상 창 — ‘같은 이름 패턴을 표준 제외 규칙에 추가 신청’ 체크 후 지정 → 검수 기준 제안(속성 · naPattern) + 안내 토스트, 체크 안 하면 제안 없음', async () => {
    const { f } = await open('/standardize?area=a1');
    fireEvent.click($('#sd-more'));
    fireEvent.click($('#sd-na'));
    fireEvent.change($('#na-why'), { target: { value: '적재용' } });
    fireEvent.click($('#na-go'));
    expect(await screen.findByText(/비대상으로 지정했습니다/)).toBeTruthy();
    expect(stdSentOf(f, 'propose')).toEqual([]);
    cleanup();
    const o = await open('/standardize?area=a1');
    fireEvent.click($('#sd-more'));
    fireEvent.click($('#sd-na'));
    fireEvent.change($('#na-why'), { target: { value: '적재용' } });
    fireEvent.click($('#na-rule'));
    fireEvent.click($('#na-go'));
    expect(await screen.findByText('같은 이름 패턴의 표준 제외 규칙 추가도 함께 신청했습니다 — DA가 [설정 › 표준 제외 규칙]에서 검토합니다')).toBeTruthy();
    const sent = stdSentOf(o.f, 'propose');
    expect(sent).toHaveLength(1);
    const marked = o.f.rows.filter((r) => trOf(r.itemId)?.textContent?.includes('사유: 연계·이관용 임시 컬럼 · 적재용'));
    expect(marked.length).toBeGreaterThan(0);
    expect(sent[0]!.body).toEqual({ k: 'attr', f: 'naPattern', want: naPatternChunks(marked).chunks[0], why: '연계·이관용 임시 컬럼 · 적재용' });
    expect(sent[0]!.headers.get('idempotency-key')).toBeTruthy();
  });
  /** 비대상 지정 대상 행의 물리명을 길게(이름 패턴 합이 500자를 넘게 — TP3056-02) */
  const longPhys = (len: number) => (x: FakeStd) => {
    let i = 0;
    x.rows = x.rows.map((r) => (r.actions.includes('mark_na') ? { ...r, phys: `${String(i++).padStart(3, '0')}_${'C'.repeat(len - 4)}` } : r));
  };
  const markNaWithRule = () => {
    fireEvent.click($('#sd-more'));
    fireEvent.click($('#sd-na'));
    fireEvent.change($('#na-why'), { target: { value: '적재용' } });
    fireEvent.click($('#na-rule'));
    fireEvent.click($('#na-go'));
  };
  it('[BH-standardize-035] 이름 패턴 합이 500자를 넘으면 — 잘라 버리지 않고 500자 안 제안 여러 건으로 나눠 보낸다, 다 가면 목업 안내(TP3056-02)', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', longPhys(300));
    markNaWithRule();
    expect(await screen.findByText('같은 이름 패턴의 표준 제외 규칙 추가도 함께 신청했습니다 — DA가 [설정 › 표준 제외 규칙]에서 검토합니다')).toBeTruthy();
    const marked = f.rows.filter((r) => trOf(r.itemId)?.textContent?.includes('사유: 연계·이관용 임시 컬럼 · 적재용'));
    const sent = stdSentOf(f, 'propose').map((s) => s.body as { want: string });
    expect(marked.length).toBeGreaterThan(1);
    expect(sent.length).toBeGreaterThan(1);
    expect(sent.every((b) => b.want.length <= 500)).toBe(true);
    expect(sent.map((b) => b.want).join(', ').split(', ').sort()).toEqual(marked.map((r) => r.phys.toUpperCase()).sort());
    expect(new Set(stdSentOf(f, 'propose').map((s) => s.headers.get('idempotency-key'))).size).toBe(sent.length);
  });
  it('[BH-standardize-035] 나눠 보낸 제안 중 하나가 실패하면 — 성공 안내 없이 몇 건만 갔는지 실패 알림(TP3056-02)', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => {
      longPhys(300)(x);
      x.stdQueue.propose = [{ status: 201, body: { id: 7, no: 'PP-007', rev: 1, k: 'attr', f: 'naPattern', want: 'X', why: '적재용', label: '속성(모델) · 표준 제외 규칙 이름 패턴', baseVer: 3, state: 'open', by: { id: 'tmodin', name: '모델러' }, at: '2026-12-11T00:00:00.000Z' } }, { status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' } }];
    });
    markNaWithRule();
    expect(await screen.findByText(/표준 제외 규칙 추가 신청을 \d+건 중 1건만 보냈습니다/)).toBeTruthy();
    expect(screen.queryByText(/함께 신청했습니다/)).toBeNull();
    expect(stdSentOf(f, 'propose')).toHaveLength(2);
  });
  it('[BH-standardize-035] 혼자 500자를 넘는 이름이 있으면 — 그 컬럼은 빼고 보냈다고 알리고 성공 안내는 없다(TP3056-02)', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', longPhys(501));
    markNaWithRule();
    expect(await screen.findByText(/표준 제외 규칙 추가 신청을 보내지 못했습니다. 컬럼 \d+개의 이름이 500자를 넘어/)).toBeTruthy();
    expect(screen.queryByText(/함께 신청했습니다/)).toBeNull();
    expect(stdSentOf(f, 'propose')).toHaveLength(0);
  });
  it('[BH-standardize-035] 제외 규칙 제안이 실패하면 — 비대상 기록은 그대로, 실패 알림', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => (x.stdQueue.propose = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' } }]));
    fireEvent.click($('#sd-more'));
    fireEvent.click($('#sd-na'));
    fireEvent.change($('#na-why'), { target: { value: '적재용' } });
    fireEvent.click($('#na-rule'));
    fireEvent.click($('#na-go'));
    expect(await screen.findByText(/표준 제외 규칙 추가 신청을 보내지 못했습니다/)).toBeTruthy();
    expect(stdSentOf(f, 'propose')).toHaveLength(1);
    expect(f.rows.some((r) => trOf(r.itemId)?.textContent?.includes('사유: 연계·이관용 임시 컬럼 · 적재용')), '비대상 기록은 남는다').toBe(true);
  });
});

describe('미리보기 → 적용', () => {
  it('[UIR-05][BH-standardize-037][BH-standardize-038][BH-standardize-039] [선택 적용] → 미리보기 요청(처리 · 용어) → 적용 창 숫자 · 물리명 경고', async () => {
    const { f } = await open('/standardize?area=a1');
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(sentBody(f, 'preview').picks).toEqual([
      // [F-1212] 요청에 행의 entityId
      { itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-000123' },
      { itemId: 'at2', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-000124' },
      { itemId: 'at7', kind: 'attr', entityId: 'E3', action: 'wait_term', docId: 'REQ-2026-0007', proposal: { name: '주문일자', phys: 'ORD_DT', domainId: 'D-0002' } },
    ]);
    const sum = $('#ap-sum').textContent!;
    expect(sum).toContain('모델 변경 3건');
    expect(sum).toContain('결재 신청 0건(용어 0) · 후보 등록 0건');
    expect(within($('#ap-sum')).getByText('적용 뒤 남는 미준수').closest('tr')!.textContent).toContain('2');
    expect($('#ap-phys').textContent).toContain('물리명 변경은 운영 DB에 영향');
    expect(document.querySelector('#ap-reqf')).toBeNull();
  });
  it('[F-1212] 같은 속성 id의 두 엔터티 행 중 하나만 고르면 — 미리보기 · 적용 요청에 그 엔터티만(값 · 용어 · was도 그 행 것)(TP6G7A2-01)', async () => {
    const dup = (entityId: string, entityName: string, phys: string, termId: string) => row({
      itemId: 'dx', entityId, entityName, name: '고객번호', phys, st: 'okapply', code: 'T-HAVE', reason: 'term_unset', s: 'comb', actions: ['apply_term', 'keep_ex', 'mark_na'],
      proposal: { termId, name: '고객번호', phys: 'CUST_NO', domainId: 'D-0007' },
    });
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => { x.rows = [dup('E1', '고객기본', 'DX_1', 'T-A'), dup('E3', '주문기본', 'DX_3', 'T-B')]; });
    const b1 = screen.getByLabelText<HTMLInputElement>('고객기본.고객번호 선택'), b3 = screen.getByLabelText<HTMLInputElement>('주문기본.고객번호 선택');
    expect([b1.checked, b3.checked]).toEqual([true, true]);
    fireEvent.click(b3);
    expect([b1.checked, b3.checked]).toEqual([true, false]);
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(sentBody(f, 'preview').picks).toEqual([{ itemId: 'dx', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-A' }]);
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    const picks = (stdSentOf(f, 'apply')[0]!.body as { picks: Array<Record<string, unknown>> }).picks;
    expect(picks).toEqual([{ itemId: 'dx', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-A', was: { name: '고객번호', phys: 'DX_1', s: 'comb' } }]);
  });
  it('[ST-R07][BH-standardize-042][BH-standardize-067] 적용 → 재미리보기 → stdAlignApply(basis · was · 키) → 돌아갈 주소 + 결과 토스트', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fstandardize%3Farea%3Da1%26f%3Dok');
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    const ap = stdSentOf(f, 'apply')[0]!;
    expect((ap.body as { basis: unknown }).basis).toEqual(BASIS);
    expect((ap.body as { picks: Array<{ was: unknown }> }).picks[0]!.was).toEqual({ name: '고객번호', phys: 'CUST_NUM', s: 'comb' });
    expect(ap.headers.get('Idempotency-Key')).toBeTruthy();
    await waitFor(() => expect(loc()).toBe('/standardize?area=a1&f=ok'));
    expect(await screen.findByText('표준 맞추기 — 적용 3건 · 재검토로 남김 0건 · 적용 직전 시점을 작업본 기록에 남겼습니다')).toBeTruthy();
  });
  describe('[F-608] 적용 성공 토스트 [실행 취소] = 묶음 적용 직전 시점(checkpointId)으로 전체 되돌리기', () => {
    const DONE = '표준 맞추기 — 적용 3건 · 재검토로 남김 0건 · 적용 직전 시점을 작업본 기록에 남겼습니다';
    const cpPort = (o: { get?: Checkpoint | null; restore?: RestoreResult; fail?: boolean } = {}) => {
      const p = {
        gets: [] as string[],
        restores: [] as RestoreReq[],
        list: async () => [],
        get: async (_a: string, _v: number, id: string) => {
          p.gets.push(id);
          if (o.fail) throw new CheckpointError('작업본 기록을 읽지 못했습니다', 500);
          return o.get === undefined ? ({ id, label: '표준 맞추기 일괄 적용 직전' } as Checkpoint) : o.get;
        },
        restore: async (req: RestoreReq) => {
          p.restores.push(req);
          return o.restore ?? { ok: true as const, n: 3 };
        },
      };
      return p;
    };
    const applyNow = async (setup?: (f: FakeStd) => void) => {
      // 돌아갈 주소 = 마이페이지(모델 화면은 jsdom에서 그리지 않는다 — 토스트는 셸이 들고 간다)
      const { f } = await open('/standardize?area=a1&back=%2Fmypage', 'tmodin', setup);
      fireEvent.click($('#sd-apply'));
      await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
      fireEvent.click($('#ap-go'));
      await waitFor(() => expect(loc()).toBe('/mypage'));
      return f;
    };
    const toastOf = async (text: string) => (await screen.findByText(text)).closest('.toast') as HTMLElement;
    let off: () => void = () => undefined;
    afterEach(() => off());

    it('[실행 취소] → 시점 조회(id) → 전체 되돌리기(baseSeq = 적용 seqTo) → 성공 토스트', async () => {
      const port = cpPort();
      off = installCheckpointPort(port);
      await applyNow();
      const t = await toastOf(DONE);
      fireEvent.click(within(t).getByRole('button', { name: '실행 취소' }));
      expect(await screen.findByText('표준 맞추기 실행 취소 — 3개 항목을 ‘표준 맞추기 일괄 적용 직전’ 시점으로 되돌렸습니다 · 직전 상태는 작업본 기록에 있습니다')).toBeTruthy();
      expect(port.gets).toEqual(['128-before_bulk']);
      expect(port.restores).toHaveLength(1);
      expect(port.restores[0]).toMatchObject({ area: 'a1', ver: 4, keys: 'all', baseSeq: 131 });
      expect(port.restores[0]!.cp.id).toBe('128-before_bulk');
    });
    it('checkpointId가 null(시점 없음)이면 단추 없음 · 작업본 기록 포트가 없어도 단추 없음', async () => {
      off = installCheckpointPort(cpPort());
      await applyNow((x) => {
        x.stdQueue.apply = [{ status: 200, body: { changeBatchId: 'cb1', seqFrom: 129, seqTo: 131, checkpointId: null, applied: 3, review: [], counts: countsOf(x.rows) } }];
      });
      expect(within(await toastOf(DONE)).queryByRole('button', { name: '실행 취소' })).toBeNull();
      off();
      cleanup();
      off = installCheckpointPort(null);
      await applyNow();
      expect(within(await toastOf(DONE)).queryByRole('button', { name: '실행 취소' })).toBeNull();
    });
    it('되돌리기 실패 — 그사이 다른 편집(again) · 시점 없음(404) · 조회 실패 · 그 밖의 거절은 이유 알림', async () => {
      const cases: Array<[Parameters<typeof cpPort>[0], string]> = [
        [{ restore: { ok: false, why: 'x', again: true } }, '이후에 다른 편집이 있어 이 작업만 따로 되돌릴 수 없습니다 — 작업본 기록 › 작업본 시점에서 비교해 고른 항목만 되돌리세요'],
        [{ get: null }, '되돌릴 시점을 찾지 못했습니다 — 작업본 기록에서 확인하세요'],
        [{ fail: true }, '작업본 기록을 읽지 못했습니다'],
        [{ restore: { ok: false, why: '되돌린 항목이 없습니다 — 대상이 지금 작업본에 없습니다' } }, '되돌린 항목이 없습니다 — 대상이 지금 작업본에 없습니다'],
      ];
      for (const [o, text] of cases) {
        off = installCheckpointPort(cpPort(o));
        await applyNow();
        fireEvent.click(within(await toastOf(DONE)).getByRole('button', { name: '실행 취소' }));
        expect(await screen.findByText(text)).toBeTruthy();
        off();
        cleanup();
      }
    });
  });
  it('[BH-standardize-040][BH-standardize-042][BH-standardize-044] 용어 신청 — 사유 필수 → approvalsCreate 한 번 → wait_term 재미리보기 → 적용 · 충돌이면 멈춤', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage');
    fireEvent.click($('#sd-clear'));
    fireEvent.change(trOf('E2').querySelector('select')!, { target: { value: 'request_term' } });
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-reqf')).not.toBeNull());
    expect($('#ap-go').getAttribute('aria-disabled')).toBe('true');
    expect($('#ap-need').textContent).toBe('용어 신청 사유·예외 사유를 입력해야 합니다');
    fireEvent.change($('#ap-why'), { target: { value: '배송 용어' } });
    f.stdQueue.request = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '중복', detail: { items: ['t1'] } } }];
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText('이미 진행 중인 신청과 겹칩니다 — 배송기본. 그 행은 선택에서 빼고 다시 적용하세요')).toBeTruthy();
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-reqf')).not.toBeNull());
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    const rq = stdSentOf(f, 'request');
    expect(rq).toHaveLength(2);
    expect(rq[1]!.body).toMatchObject({ type: 'dict', title: '표준 맞추기 용어 신청 1건 (인사관리)', why: '배송 용어', basket: 'std:a1:v4', area: 'a1', items: [{ kind: 'entity-term', op: 'add', name: '배송기본', abbr: 'DLV_M' }] });
    expect(sentBody(f, 'preview', 4).picks[0]).toMatchObject({ itemId: 'E2', action: 'wait_term', docId: 'REQ-2026-0101' });
    await waitFor(() => expect(loc()).toBe('/mypage'));
    expect(await screen.findByText(/용어 신청 1건은 접수됨\(REQ-2026-0101\)/)).toBeTruthy();
  });
  it('[F-659][BH-standardize-025] 속성 ‘용어 신청 묶음’ — 신청 항목 dom은 사전 도메인 이름(id 아님) · 결재 문서 1건', async () => {
    const at9 = row({ itemId: 'at9', name: '고객번호', phys: 'CUST_NO', st: 'comb', code: 'T-COMB', s: 'comb', actions: ['request_term', 'keep_ex'], proposal: { termId: null, name: '고객번호', phys: 'CUST_NO', domainId: 'D-C055' } });
    const { f } = await open('/standardize?area=a1&back=%2Fmypage', 'tmodin', (x) => {
      x.rows.push(at9);
      x.domains['D-C055'] = '번호V20';
    });
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at9'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-reqf')).not.toBeNull());
    fireEvent.change($('#ap-why'), { target: { value: '고객 용어' } });
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    const rq = stdSentOf(f, 'request');
    expect(rq).toHaveLength(1);
    expect((rq[0]!.body as { items: unknown[] }).items).toEqual([{ key: 't1', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' }]);
  });
  it('[F-659] 제안 도메인을 사전에서 찾지 못하면 신청하지 않고 이유(도메인 필요) — approvalsCreate 안 보냄', async () => {
    const at9 = row({ itemId: 'at9', name: '고객번호', phys: 'CUST_NO', st: 'comb', code: 'T-COMB', s: 'comb', actions: ['request_term', 'keep_ex'], proposal: { termId: null, name: '고객번호', phys: 'CUST_NO', domainId: 'D-GONE' } });
    const { f } = await open('/standardize?area=a1&back=%2Fmypage', 'tmodin', (x) => x.rows.push(at9));
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at9'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-reqf')).not.toBeNull());
    fireEvent.change($('#ap-why'), { target: { value: '고객 용어' } });
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText('속성 용어 신청에는 도메인이 필요합니다 — 고객번호. 도메인을 정하거나 예외로 두세요')).toBeTruthy();
    expect(stdSentOf(f, 'request')).toHaveLength(0);
  });
  it('[BH-standardize-065][BH-standardize-066] 재미리보기에서 was가 바뀌면 멈추고 재검토 표 — ‘확인’ 체크로 다시 포함해 적용', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage');
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.rows.find((r) => r.itemId === 'at1')!.phys = 'CUST_NUM2';
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText(/적용하기 직전에 다시 보니 그사이 바뀐 대상 1건이 더 있습니다/)).toBeTruthy();
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
    expect($('#ap-rev').textContent).toContain('열어 둔 사이 바뀐 대상 1건 — 재검토');
    expect($('#ap-rev').textContent).toContain('물리명 CUST_NUM → CUST_NUM2');
    expect($('#ap-go').textContent).toBe('적용 2건');
    fireEvent.click(screen.getByRole('checkbox', { name: '고객기본.고객번호 바뀐 값을 확인했고 제안대로 적용' }));
    expect($('#ap-go').textContent).toBe('적용 3건');
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    expect((stdSentOf(f, 'apply')[0]!.body as { picks: Array<{ itemId: string; was: { phys: string } }> }).picks.find((p) => p.itemId === 'at1')!.was.phys).toBe('CUST_NUM2');
    expect(await screen.findByText(/바뀐 대상 중 확인해 적용 1건/)).toBeTruthy();
  });
  it('[BH-standardize-043] 미리보기 409 LOCK_HELD → 알림 + 조회 전용으로 바뀜(일괄 막대 숨김)', async () => {
    const { f } = await open('/standardize?area=a1');
    f.stdQueue.preview = [{ status: 409, body: { code: 'LOCK_HELD', message: '결재 중' } }];
    fireEvent.click($('#sd-apply'));
    expect(await screen.findByText('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다')).toBeTruthy();
    expect(document.querySelector('#sd-bar')).toBeNull();
    expect($('#ro-band').textContent).toContain('조회 전용');
  });
  it('[ST-R07] 적용 409 ALIGN_BASIS_CHANGED → 알림 + 자동 재미리보기 · 적용 500 → [다시 시도] = 같은 키', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage');
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.stdQueue.apply = [{ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', message: 'x', detail: { changed: ['dict'], basis: BASIS } } }, { status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' } }];
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText('그사이 사전이나 모델이 바뀌었습니다 — 다시 미리보기했습니다. 확인하고 다시 [적용]을 누르세요')).toBeTruthy();
    expect(stdSentOf(f, 'preview')).toHaveLength(3);
    fireEvent.click($('#ap-go'));
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(3));
    const keys = stdSentOf(f, 'apply').map((s) => s.headers.get('Idempotency-Key'));
    expect(keys[2]).toBe(keys[1]);
    // TP2504-04: 다시 시도는 보낸 본문 그대로(미리보기 다시 하지 않음)
    expect(stdSentOf(f, 'apply')[2]!.body).toEqual(stdSentOf(f, 'apply')[1]!.body);
    expect(stdSentOf(f, 'preview')).toHaveLength(4);
    await waitFor(() => expect(loc()).toBe('/mypage'));
  });
});

describe('머리 상태', () => {
  it('[SC-34] building — 빈 상태 ‘판정을 만드는 중’ + ‘판정 갱신 중’ · 3초 간격 다시 읽기', async () => {
    // F-606: 실제 3초 타이머 대신 가짜 시계
    vi.useFakeTimers();
    const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    const f = fakeStd(meOf('tmodin'));
    f.state = 'building';
    renderApp('/standardize?area=a1', f.responder);
    for (let i = 0; i < 50 && !screen.queryByText('판정을 만드는 중입니다 — 잠시 뒤 자동으로 다시 읽습니다.'); i++) await tick(10);
    expect(screen.getByText('판정을 만드는 중입니다 — 잠시 뒤 자동으로 다시 읽습니다.')).toBeTruthy();
    expect($('#head-stale').textContent).toBe('판정 갱신 중');
    f.state = 'fresh';
    await tick(3_000);
    expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(8);
    expect(document.querySelector('#head-stale')).toBeNull();
  });
  it('[SC-34][F-606] building 다시 읽기 — 가짜 시계로 3초 간격 · 최대 10회 뒤 멈춤', async () => {
    vi.useFakeTimers();
    const f = fakeStd(meOf('tmodin'));
    f.state = 'building';
    renderApp('/standardize?area=a1', f.responder);
    const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    for (let i = 0; i < 50 && !screen.queryByText('판정을 만드는 중입니다 — 잠시 뒤 자동으로 다시 읽습니다.'); i++) await tick(10);
    expect(screen.getByText('판정을 만드는 중입니다 — 잠시 뒤 자동으로 다시 읽습니다.')).toBeTruthy();
    const lists = () => stdSentOf(f, 'list').length;
    const n0 = lists();
    expect(n0).toBeGreaterThan(0);
    // 3초가 되기 전에는 다시 읽지 않는다
    await tick(2_400);
    expect(lists()).toBe(n0);
    await tick(600);
    expect(lists()).toBe(n0 + 1);
    const seq: number[] = [];
    for (let i = 2; i <= 10; i++) {
      await tick(3_000);
      seq.push(lists() - n0);
    }
    expect(seq).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // 10회 뒤에는 더 읽지 않는다(계속 building이어도)
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(lists()).toBe(n0 + 10);
  });
  it('[F-626] 일괄 선택이 2,000건을 넘으면 미리보기를 보내지 않고 나눠 적용하라고 안내(계약 picks maxItems 2,000)', async () => {
    const many = Array.from({ length: 2001 }, (_, i) => row({ itemId: `m${i}`, entityId: 'E9', entityName: '대량', name: `속성${i}`, phys: `ATTR_${i}`, st: 'okapply', code: 'T-HAVE', actions: ['apply_term'], proposal: { termId: `T-m${i}`, name: `속성${i}`, phys: `ATTR_${i}`, domainId: null } }));
    const { f } = await open('/standardize?area=a1&f=apply', 'tmodin', (x) => (x.rows = many));
    fireEvent.click($('#sd-clear'));
    fireEvent.click($('#sd-all'));
    await waitFor(() => expect($('#sd-n').textContent).toBe('2001건 선택'));
    fireEvent.click($('#sd-apply'));
    expect(await screen.findByText('한 번에 적용할 수 있는 행은 2,000건까지입니다 — 지금 2,001건을 골랐습니다. 나눠서 고른 뒤 적용하세요')).toBeTruthy();
    expect(stdSentOf(f, 'preview')).toHaveLength(0);
    expect(document.querySelector('#mo-apply')).toBeNull();
  }, 30_000);
  it('[SC-34] stale — 행은 그대로 + ‘판정 갱신 중’ · failed — 오류 띠 + [다시 시도]', async () => {
    await open('/standardize?area=a1', 'tmodin', (x) => (x.state = 'stale'));
    expect($('#head-stale').textContent).toBe('판정 갱신 중');
    expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(8);
    cleanup();
    const g = await open('/standardize?area=a1', 'tmodin', (x) => (x.state = 'failed'));
    expect($('#head-failed').textContent).toContain('판정을 만들지 못했습니다.');
    g.f.state = 'fresh';
    fireEvent.click(within($('#head-failed')).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(document.querySelector('#head-failed')).toBeNull());
  });
});

describe('권한별 화면', () => {
  it('[BH-standardize-046] 역할 없는 계정(tview) — 조회 전용 띠 · 체크 · 처리 · 일괄 막대 숨김 · 미리보기 안 부름', async () => {
    const { f } = await open('/standardize?area=a1', 'tview');
    expect($('#ro-band').textContent).toContain('조회 전용 — 표준 맞추기는 모델러 역할만 할 수 있습니다.');
    expect(document.querySelector('#rows input[type=checkbox]')).toBeNull();
    expect(document.querySelector('#rows select')).toBeNull();
    expect(document.querySelector('#sd-bar')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: '처리' })).toBeNull();
    expect(stdSentOf(f, 'preview')).toHaveLength(0);
  });
  it('[BH-standardize-047] 담당 밖 모델러(tmodin · 요구사항관리 영역) — ‘내 담당 시스템에 … 없어’ + 추가 요청 링크', async () => {
    await open('/standardize?area=a2');
    expect($('#ro-band').textContent).toContain('내 담당 시스템에 요구사항관리가 없어 조회만 할 수 있습니다.');
    expect(screen.getByRole('link', { name: '담당 시스템 추가 요청' }).getAttribute('href')).toBe('/mypage?req=sys&sys=%EC%9A%94%EA%B5%AC%EC%82%AC%ED%95%AD%EA%B4%80%EB%A6%AC');
  });
  it('[BH-standardize-048] 작업 버전이 확정 결재 중 — ‘v4 확정 결재 중이라 고칠 수 없습니다.’', async () => {
    const f = fakeStd(meOf('tmodin'), { areas: [area({ ...A1, version: { ver: 4, state: 'review', baseVer: 3, rev: 2, work: null } })] });
    renderApp('/standardize?area=a1', f.responder);
    expect((await screen.findByText(/확정 결재 중이라 고칠 수 없습니다/)).textContent).toContain('v4 확정 결재 중');
  });
  it('[SC-34] 범위 밖 영역(tmod 외주 · 요구사항관리) → 403 화면(이 시스템 조회 범위)', async () => {
    const f = fakeStd(meOf('tmod'));
    renderApp('/standardize?area=a2', f.responder);
    await waitFor(() => expect(loc()).toMatch(/^\/error\?code=403/));
    expect(stdSentOf(f, 'list')).toHaveLength(0);
  });
  it('[SC-34][R-18] 목록이 403 FORBIDDEN_SCOPE → 403 화면 · area 없음 → 담당 시스템의 영역으로, 시스템이 없으면 404', async () => {
    const f = fakeStd(meOf('tmodin'));
    f.stdQueue.list = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '범위 밖' } }];
    renderApp('/standardize?area=a1', f.responder);
    await waitFor(() => expect(loc()).toMatch(/^\/error\?code=403/));
    cleanup();
    // R-18(29-rbac-r2 60): 영역 없이 열면 담당 시스템(tmodin = ERP)의 첫 영역 — 다른 주소 값은 그대로
    renderApp('/standardize?f=todo', fakeStd(meOf('tmodin')).responder);
    await waitFor(() => expect(loc()).toBe('/standardize?f=todo&area=a1'));
    expect(await screen.findByRole('heading', { name: '표준 맞추기' })).toBeTruthy();
    cleanup();
    // 담당 시스템(ERP)에 영역이 하나도 없으면 404
    renderApp('/standardize', fakeStd(meOf('tmodin'), { areas: [A2] }).responder);
    await waitFor(() => expect(loc()).toBe('/error?code=404'));
  });
});

describe('띠', () => {
  it('[BH-standardize-050][BH-standardize-051] ?e=&a= — 그 행 강조 · 필터에 가려지면 전체 · 맥락 띠 · [모델에서 보기] = focus', async () => {
    await open('/standardize?area=a1&f=req&e=E1&a=at1');
    // F-618: 필터 풀기(req → 전체) · 행 강조는 첫 그리기 뒤에 바뀐다 — 부하 때 흔들리지 않게 칩 · 강조가 맞춰질 때까지 기다린다
    await waitFor(() => expect($('#chips .chip.on').textContent).toBe('전체 8'));
    await waitFor(() => expect(trOf('at1').className).toContain('thl'));
    await waitFor(() => expect($('#ctx-t').textContent).toBe('모델의 고객기본.고객번호에서 왔습니다 — 해당 행 1개를 표시했습니다.'));
    expect($('#ctx-back').getAttribute('href')).toBe('/model?area=a1&focus=E1');
    cleanup();
    await open('/standardize?area=a1&e=E9&from=ddl');
    await waitFor(() => expect($('#ctx-t').textContent).toBe('모델에서 고른 엔터티를 찾지 못했습니다 — 전체 목록을 보여 줍니다.'));
  });
  it('[BH-standardize-006][BH-import-excel-074] ?from=import&imp= — 서버 가져오기 요약 띠(행은 거르지 않음)', async () => {
    const { f } = await open('/standardize?area=a1&from=import&imp=3e9f5d41-9a4c-4c6d-8d84-5ca04f2a7e43', 'tmodin', (x) => {
      x.imports['3e9f5d41-9a4c-4c6d-8d84-5ca04f2a7e43'] = { id: '3e9f5d41-9a4c-4c6d-8d84-5ca04f2a7e43', src: 'excel', tables: 12, cols: 148, warnings: 3, at: '2026-12-08T09:10:02Z' };
      x.imports['imp-0'] = { id: 'imp-0', src: 'excel', tables: 2, cols: 8, warnings: 0, at: '2026-12-08T09:10:02Z' };
    });
    // [F-635] 경고 수 = 계약 warnings(목업 121줄 — 0이 아니면 ‘(모델 검증에서 처리)’)
    // 표시 권한(탭 사이 한 곳 — TP6R06-02)을 얻은 뒤 요약이 그려진다
    await waitFor(() => expect($('#from-import-t').textContent).toBe('엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 12 · 컬럼 148 · 경고 3(모델 검증에서 처리). 사전에 있는 용어는 여기서 한 번에 입히고, 사전에 없는 단어 · 용어는 용어 자동분석으로 넘기세요.'));
    expect(new URL(stdSentOf(f, 'list')[0]!.url, 'http://x').searchParams.get('importId')).toBe('3e9f5d41-9a4c-4c6d-8d84-5ca04f2a7e43');
    expect(document.querySelectorAll('#rows tr[data-id]').length).toBe(8);
    cleanup();
    await open('/standardize?area=a1&from=import&imp=imp-0', 'tmodin', (x) => {
      x.imports['imp-0'] = { id: 'imp-0', src: 'excel', tables: 2, cols: 8, warnings: 0, at: '2026-12-08T09:10:02Z' };
    });
    await waitFor(() => expect($('#from-import-t').textContent).toMatch(/^엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 2 · 컬럼 8 · 경고 0\. 사전에/));
    cleanup();
    await open('/standardize?area=a1&from=import&imp=zz');
    expect($('#from-import-t').textContent).toBe('가져오기가 끝나 열었습니다. 가져온 구조를 ‘인사관리’ 영역 v4 기준으로 분석했습니다.');
  });
  it('[BH-standardize-006] 가져오기 요약은 한 번만 — 같은 imp로 다시 열면(새로 고침) 중립 문구 · importId를 보내지 않음(목업 118 ~ 123 · F-017)', async () => {
    const id = 'once-7c1d';
    const seed = (x: FakeStd) => { x.imports[id] = { id, src: 'excel', tables: 2, cols: 8, warnings: 1, at: '2026-12-08T09:10:02Z' }; };
    await open(`/standardize?area=a1&from=import&imp=${id}`, 'tmodin', seed);
    await waitFor(() => expect($('#from-import-t').textContent).toMatch(/^엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 2 · 컬럼 8 · 경고 1\(모델 검증에서 처리\)\./));
    cleanup();
    const { f } = await open(`/standardize?area=a1&from=import&imp=${id}`, 'tmodin', seed);
    expect($('#from-import-t').textContent).toBe('가져오기가 끝나 열었습니다. 가져온 구조를 ‘인사관리’ 영역 v4 기준으로 분석했습니다.');
    expect(new URL(stdSentOf(f, 'list')[0]!.url, 'http://x').searchParams.get('importId')).toBeNull();
  });
  it('[BH-standardize-006][F-1775] 소비된 요약은 대문자 ID 링크로 열어도 다시 띄우지 않는다 — 조회 · 판정 · 기록 모두 소문자 정규화 ID', async () => {
    const id = '7c1dab20-4e3f-4b9a-9c0d-aa11bb22cc33';
    const seed = (x: FakeStd) => { x.imports[id] = { id, src: 'excel', tables: 2, cols: 8, warnings: 1, at: '2026-12-08T09:10:02Z' }; };
    await open(`/standardize?area=a1&from=import&imp=${id.toUpperCase()}`, 'tmodin', seed);
    await waitFor(() => expect($('#from-import-t').textContent).toMatch(/^엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 2 · 컬럼 8/));
    cleanup();
    const { f } = await open(`/standardize?area=a1&from=import&imp=${id.toUpperCase()}`, 'tmodin', seed);
    expect($('#from-import-t').textContent).toBe('가져오기가 끝나 열었습니다. 가져온 구조를 ‘인사관리’ 영역 v4 기준으로 분석했습니다.');
    expect(new URL(stdSentOf(f, 'list')[0]!.url, 'http://x').searchParams.get('importId')).toBeNull();
    cleanup();
    const { f: f2 } = await open(`/standardize?area=a1&from=import&imp=${id}`, 'tmodin', seed);
    expect($('#from-import-t').textContent).toBe('가져오기가 끝나 열었습니다. 가져온 구조를 ‘인사관리’ 영역 v4 기준으로 분석했습니다.');
    expect(new URL(stdSentOf(f2, 'list')[0]!.url, 'http://x').searchParams.get('importId')).toBeNull();
  });
  it('[BH-standardize-006] 요약을 그리지 않은 방문(from=import 없음)은 소비하지 않는다 — 뒤이어 완료 링크로 열면 요약(TP6R06-01)', async () => {
    const id = 'plain-2b8e';
    const seed = (x: FakeStd) => { x.imports[id] = { id, src: 'excel', tables: 3, cols: 9, warnings: 0, at: '2026-12-08T09:10:02Z' }; };
    const { f } = await open(`/standardize?area=a1&imp=${id}`, 'tmodin', seed);
    expect(document.querySelector('#from-import')).toBeNull();
    expect(new URL(stdSentOf(f, 'list')[0]!.url, 'http://x').searchParams.get('importId')).toBeNull();
    cleanup();
    await open(`/standardize?area=a1&from=import&imp=${id}`, 'tmodin', seed);
    await waitFor(() => expect($('#from-import-t').textContent).toMatch(/^엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 3 · 컬럼 9 · 경고 0\./));
  });
  it('[BH-standardize-006] 두 탭이 첫 응답 전에 같은 링크를 열어도 요약은 한 탭만 — 표시 권한은 응답 뒤 한 곳에서만 얻는다(TP6R06-02)', async () => {
    const id = 'race-41c0';
    const f = fakeStd(meOf('tmodin'));
    f.imports[id] = { id, src: 'excel', tables: 4, cols: 10, warnings: 0, at: '2026-12-08T09:10:02Z' };
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let asked = 0;
    renderApp(`/standardize?area=a1&from=import&imp=${id}`, async (url, init) => {
      if (url.includes('importId=')) {
        asked++;
        await gate;
      }
      return f.responder(url, init);
    });
    await waitFor(() => expect(asked).toBeGreaterThan(0));
    // 이 탭의 응답이 오기 전에 다른 탭이 같은 요약의 표시 권한을 얻었다
    expect(claimImport(id)).toBe(true);
    release();
    await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBeGreaterThan(0));
    await waitFor(() => expect($('#from-import-t').textContent).toBe('가져오기가 끝나 열었습니다. 가져온 구조를 ‘인사관리’ 영역 v4 기준으로 분석했습니다.'));
  });
  it('[BH-standardize-006][TP6R06-RR2-01] 잠금을 기다리는 동안 화면을 떠나면 다음 탭이 요약을 보여 준다', async () => {
    const id = 'waiting-tab';
    const seed = (x: FakeStd) => { x.imports[id] = { id, src: 'excel', tables: 4, cols: 10, warnings: 0, at: '2026-12-08T09:10:02Z' }; };
    let grant!: () => void;
    const gate = new Promise<void>((resolve) => (grant = resolve));
    const request = (_name: string, _opts: LockOptions, run: () => boolean) => gate.then(run);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { locks: { request } }));
    try {
      await open(`/standardize?area=a1&from=import&imp=${id}`, 'tmodin', seed);
      cleanup();
      await act(async () => grant());
      await open(`/standardize?area=a1&from=import&imp=${id}`, 'tmodin', seed);
      await waitFor(() => expect($('#from-import-t').textContent).toMatch(/^엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 4 · 컬럼 10/));
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('[BH-standardize-006][TP6R06-RR2-02] 방문 시 소비 목록 읽기 실패도 중립 문구로 남기고 기록은 바꾸지 않는다', async () => {
    const id = 'read-error';
    const key = 'neodb-std-imp-used';
    const before = localStorage.getItem(key);
    const get = Storage.prototype.getItem;
    let denied = true;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, k) {
      if (k === key && denied) {
        denied = false;
        throw new Error('denied');
      }
      return get.call(this, k);
    });
    await open(`/standardize?area=a1&from=import&imp=${id}`, 'tmodin', (x) => {
      x.imports[id] = { id, src: 'excel', tables: 4, cols: 10, warnings: 0, at: '2026-12-08T09:10:02Z' };
    });
    expect($('#from-import-t').textContent).toBe('가져오기가 끝나 열었습니다. 가져온 구조를 ‘인사관리’ 영역 v4 기준으로 분석했습니다.');
    expect(localStorage.getItem(key)).toBe(before);
  });
  it('[BH-standardize-006] 소비를 공유 저장소에 남기지 못하는 탭은 요약을 그리지 않는다 — 중립 문구(두 탭이 모두 보이지 않게 · TP6R06-RR1-02)', async () => {
    const id = 'nostore-5a1f';
    const seed = (x: FakeStd) => { x.imports[id] = { id, src: 'excel', tables: 5, cols: 11, warnings: 0, at: '2026-12-08T09:10:02Z' }; };
    const set = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'neodb-std-imp-used') throw new Error('full');
      set.call(this, k, v);
    });
    await open(`/standardize?area=a1&from=import&imp=${id}`, 'tmodin', seed);
    await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBeGreaterThan(0));
    await waitFor(() => expect($('#from-import-t').textContent).toBe('가져오기가 끝나 열었습니다. 가져온 구조를 ‘인사관리’ 영역 v4 기준으로 분석했습니다.'));
    vi.restoreAllMocks();
  });
  it('[BH-standardize-057] 승인된 용어(T-DONE) 띠 — [반영]은 그 행만 보내고, 바뀐 대상이 없으면 창 없이 바로 모델로(목업 standardize.html 471 ~ 490 · F-860)', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    expect($('#done-band-t').textContent).toBe('승인된 용어 1건 반영 가능 — 신청한 용어가 결재를 마쳤습니다. 모델에 반영하면 표준이 됩니다.');
    expect($('#sd-n').textContent).toBe('4건 선택');
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    expect(sentBody(f, 'preview').picks.map((p) => p.itemId)).toEqual(['d1']);
    // 화면에서 고른 4건은 보내지 않는다 — 승인 행만
    expect((stdSentOf(f, 'apply')[0]!.body as { picks: Array<{ itemId: string }> }).picks.map((p) => p.itemId)).toEqual(['d1']);
    expect(document.querySelector('#mo-apply')).toBeNull();
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
  });
  it('[BH-standardize-057][TP3018-01] 승인된 용어 [반영] — 목록 당시 값과 첫 미리보기 was가 다르면 바로 반영하지 않고 적용 창(재검토)에서 확인을 받는다 · 확인 전에는 빼고 적용', async () => {
    const done = (id: string) => row({ itemId: id, st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: `T-${id}`, name: id, phys: id.toUpperCase(), domainId: null } });
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => f.rows.push(done('d1'), done('d2')));
    // 실제 서버 미리보기 형태(apps/api std-align · rules alignChanges): review는 gone만, was = 비교 필드(alignWatch apply_term)의 지금 값.
    // 목록을 본 뒤 다른 사람이 d1 이름을 바꿨다 — 첫 미리보기 was.name만 다르다(review는 비어 있음). 승인 대기 연결 원본(s req · 신청 문서 ID)은 목록 당시와 같다
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    const rowAt = (id: string) => f.rows.find((x) => x.itemId === id)!;
    const pv = (): StdAlignPreview => ({
      basis: BASIS,
      changes: ['d1', 'd2'].map((id) => ({
        itemId: id, kind: 'attr' as const, entityId: 'E1', action: 'apply_term' as const,
        fields: { phys: { before: null, after: id.toUpperCase() }, term: { before: null, after: `T-${id}` } },
        was: { name: id === 'd1' ? 'd1x' : id, phys: rowAt(id).phys, t: rowAt(id).t, len: rowAt(id).len, scale: rowAt(id).scale, domain: rowAt(id).domainId, term: rowAt(id).termId, s: 'req', doc: `REQ-${id}`, cand: null },
      })),
      summary: { modelChanges: 2, dictRequests: 0, candidates: 0, left: 0, physChanges: 2 },
      review: [],
    });
    f.stdQueue.preview = [{ status: 200, body: pv() }, { status: 200, body: pv() }];
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
    expect(loc()).toBe('/standardize?area=a1');
    // 변경 행 표시 — d1 한 줄, 이름 d1 → d1x, 확인 체크는 꺼져 있음(기본으로 뺌)
    expect(document.querySelectorAll('#ap-rev [data-wc]')).toHaveLength(1);
    const wc = document.querySelector<HTMLInputElement>('[data-wc="d1"]')!;
    expect(wc.checked).toBe(false);
    expect(wc.closest('tr')!.querySelector('[data-wf="name"]')!.textContent).toBe('이름 d1 → d1x');
    expect($('#ap-go').textContent).toBe('적용 1건');
    // 확인 전 [적용] = d1은 빼고 d2만 보낸다
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    expect((stdSentOf(f, 'apply')[0]!.body as { picks: Array<{ itemId: string }> }).picks.map((p) => p.itemId)).toEqual(['d2']);
  });
  it.each([
    ['신청 문서(doc)', { doc: 'REQ-d9' }, 'doc', '신청 문서 REQ-d1 → REQ-d9'],
    ['후보 연결(cand)', { cand: true }, 'cand', null],
    ['표준 상태(s)', { s: 'ok' }, 's', null],
  ] as const)('[BH-standardize-057][TP3018-R1-01] 승인된 용어 [반영] — 목록을 본 뒤 %s만 바뀌어도 바로 반영하지 않고 적용 창(재검토)에서 확인', async (_, raw, k, text) => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    // 목록을 받은 때 승인 행의 원본 값(용어 적용 미리보기 was — 실제 서버 형태: s 'req' · 신청 문서 REQ-d1)을 받아 둔다
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    expect((sentBody(f, 'preview').picks as Array<{ itemId: string; action: string }>).map((p) => [p.itemId, p.action])).toEqual([['d1', 'apply_term']]);
    // 목록을 본 뒤 서버 모델에서 그 칸만 바뀜(목록 행 칸 — 이름 · 물리명 · 타입 — 은 그대로)
    f.raw.d1 = raw;
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
    const wc = document.querySelector<HTMLInputElement>('[data-wc="d1"]')!;
    expect(wc.checked).toBe(false);
    const line = wc.closest('tr')!.querySelector(`[data-wf="${k}"]`);
    expect(line).not.toBeNull();
    if (text) expect(line!.textContent).toBe(text);
    expect(wc.closest('tr')!.querySelectorAll('[data-wf]')).toHaveLength(1);
  });
  it('[BH-standardize-057][TP3018-R1-01] 승인된 용어 [반영] — 목록 당시 원본 값(s · doc · cand)과 첫 미리보기 was가 같으면 창 없이 바로 반영', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    expect(document.querySelector('#mo-apply')).toBeNull();
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
  });
  it.each([
    ['목록 칸 · 원본 모두 그대로', {}],
    ['신청 문서(doc)만 바뀜', { doc: 'REQ-d9' }],
  ] as const)('[BH-standardize-057][TP3018-R1-01] 승인된 용어 [반영] — 목록 당시 원본 값(s · doc · cand)을 받지 못했으면(%s) 자동 반영하지 않고 적용 창(재검토)에서 확인(닫힌 쪽)', async (_, raw) => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => {
      f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } }));
      // 목록을 받은 때의 원본 값 미리보기(보관)가 실패 — 목록 칸만으로는 s · doc · cand 변경을 알 수 없다
      f.stdQueue.preview = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    });
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    f.raw.d1 = raw;
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
    expect(loc()).toBe('/standardize?area=a1');
    // 바뀐 행 띠(목업 476 ~ 490) — 확인 체크는 꺼져 있고 확인 전 [적용]에서 빠진다
    expect(document.querySelectorAll('#ap-rev [data-wc]')).toHaveLength(1);
    expect(document.querySelector<HTMLInputElement>('[data-wc="d1"]')!.checked).toBe(false);
    expect($('#ap-go').textContent).toBe('적용 0건');
  });
  it('[BH-standardize-057][TP3018-R2-01] 승인된 용어 [반영] — 목록 응답 뒤 · 원본 보관 미리보기 전에 이름이 바뀌면 목록 값과 대조해 적용 창(재검토)에서 확인', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => {
      f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } }));
      // 목록은 이름 d1로 받았고, 그 뒤 · 보관 미리보기 전에 서버 모델 이름이 d1x로 바뀜 — 보관 · 첫 미리보기 모두 d1x를 읽는다
      f.raw.d1 = { name: 'd1x' };
    });
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    expect($('#rows').textContent).toContain('d1');
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
    const wc = document.querySelector<HTMLInputElement>('[data-wc="d1"]')!;
    expect(wc.checked).toBe(false);
    expect(wc.closest('tr')!.querySelector('[data-wf="name"]')!.textContent).toBe('이름 d1 → d1x');
    expect($('#ap-go').textContent).toBe('적용 0건');
  });
  it('[BH-standardize-057][TP3018-R2-01] 승인 행이 같은 목록을 다시 받아도 원본 보관 미리보기를 다시 부르지 않고(목록마다 1회 추가 없음), 변화 없으면 [반영]은 창 없이 바로 반영', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    // 다른(승인 아닌) 행만 바뀐 목록을 다시 받는다 — 목록 응답은 새 값이지만 승인 행은 같다
    f.rows[0]!.name = `${f.rows[0]!.name}2`;
    const n = stdSentOf(f, 'list').length;
    fireEvent.click($('#reanalyze'));
    await waitFor(() => expect(stdSentOf(f, 'list').length).toBeGreaterThan(n));
    await waitFor(() => expect(document.querySelector('#done-band')).not.toBeNull());
    await new Promise((r) => setTimeout(r, 30));
    expect(stdSentOf(f, 'preview')).toHaveLength(1);
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    expect(document.querySelector('#mo-apply')).toBeNull();
    expect(stdSentOf(f, 'preview')).toHaveLength(3); // 보관 1회 + 첫 미리보기 + 적용 직전
  });
  it.each([
    ['승인 행 0건 목록', ['d1']],
    ['다른 승인 행만 남은 목록', ['d1', 'd2']],
  ] as const)('[BH-standardize-057][TP3018-R3-01] 승인 행이 목록에서 빠졌다(%s) 다시 나타나면 원본을 다시 보관 — 옛 보관값(cand=true)으로 바로 반영하지 않고 적용 창(재검토)에서 확인', async (_, ids) => {
    const done = (id: string) => row({ itemId: id, st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: id, phys: id.toUpperCase(), domainId: null } });
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => {
      f.rows.push(...ids.map(done));
      f.raw.d1 = { cand: true };
    });
    // ① 승인 행 있음 — 보관값 cand=true
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    const relist = async () => {
      const n = stdSentOf(f, 'list').length;
      fireEvent.click($('#reanalyze'));
      await waitFor(() => expect(stdSentOf(f, 'list').length).toBeGreaterThan(n));
      await new Promise((r) => setTimeout(r, 30));
    };
    // ② d1이 빠진 목록(승인 행 0건 또는 d2만)
    const i = f.rows.findIndex((r) => r.itemId === 'd1');
    const [d1] = f.rows.splice(i, 1);
    await relist();
    // ③ 같은 행(목록 칸 그대로)이 다시 나타남 — 그 사이 서버의 cand는 null(새 보관값)
    f.rows.splice(i, 0, d1!);
    f.raw.d1 = { cand: null };
    await relist();
    await waitFor(() => expect(document.querySelector('#done-band')).not.toBeNull());
    const n0 = stdSentOf(f, 'preview').length;
    expect(sentBody(f, 'preview', n0 - 1).picks.map((p) => p.itemId)).toContain('d1');
    // ④ 목록을 본 뒤 cand가 true로 바뀜 — 옛 보관값(true)이 아니라 새 보관값(null)과 견줘 확인 쪽
    f.raw.d1 = { cand: true };
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
    const wc = document.querySelector<HTMLInputElement>('[data-wc="d1"]')!;
    expect(wc.checked).toBe(false);
    expect(wc.closest('tr')!.querySelector('[data-wf="cand"]')).not.toBeNull();
  });
  it('[ST-R07][TP3018-02] 창 없는 [반영]에서 적용 응답을 잃으면 [다시 시도]는 같은 본문 · 같은 멱등 키로 재전송', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    f.stdQueue.apply = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다' } }];
    fireEvent.click($('#done-apply'));
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    expect(stdSentOf(f, 'apply')).toHaveLength(1);
    expect(document.querySelector('#mo-apply')).toBeNull();
    fireEvent.click(retry);
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(2));
    const sent = stdSentOf(f, 'apply');
    expect(sent[1]!.headers.get('Idempotency-Key')).toBe(sent[0]!.headers.get('Idempotency-Key'));
    expect(sent[1]!.body).toEqual(sent[0]!.body);
    expect(stdSentOf(f, 'preview')).toHaveLength(3); // 목록 당시 원본 값(TP3018-R1-01) + 첫 미리보기 + 적용 직전
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
  });
  it('[ST-R07][TP3018-02] 창 없는 [반영]에서 적용 응답을 잃은 뒤 [반영]을 다시 눌러도 보관한 시도를 지우지 않고 같은 본문 · 같은 키로 재전송', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    f.stdQueue.apply = [{ status: 0, body: { code: 'NETWORK', message: 'x' } }];
    fireEvent.click($('#done-apply'));
    await screen.findByRole('button', { name: '다시 시도' });
    expect(stdSentOf(f, 'apply')).toHaveLength(1);
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(2));
    const sent = stdSentOf(f, 'apply');
    expect(sent[1]!.headers.get('Idempotency-Key')).toBe(sent[0]!.headers.get('Idempotency-Key'));
    expect(sent[1]!.body).toEqual(sent[0]!.body);
    expect(stdSentOf(f, 'preview')).toHaveLength(3); // 목록 당시 원본 값(TP3018-R1-01) + 첫 미리보기 + 적용 직전
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
  });
  it('[ST-R07][TP3018-R1-02] 창 없는 [반영] 응답 유실 → 다른 [선택 적용] 창을 열었다 취소해도 이전 [다시 시도]는 그 시도의 본문 · 키로 재전송', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (f) => f.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    f.stdQueue.apply = [{ status: 0, body: { code: 'NETWORK', message: 'x' } }];
    fireEvent.click($('#done-apply'));
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    expect(stdSentOf(f, 'apply')).toHaveLength(1);
    // 다른 흐름 — 화면의 [선택 적용] 창을 열었다 취소(flowRef가 새 흐름으로 바뀜)
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    fireEvent.click(within($('#mo-apply')).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(document.querySelector('#mo-apply')).toBeNull());
    fireEvent.click(retry);
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(2));
    const sent = stdSentOf(f, 'apply');
    expect(sent[1]!.headers.get('Idempotency-Key')).toBe(sent[0]!.headers.get('Idempotency-Key'));
    expect(sent[1]!.body).toEqual(sent[0]!.body);
    await waitFor(() => expect(loc()).toBe('/model?area=a1'));
  });
  it('[BH-standardize-061] 사전에 없는 것은 없고 검수 위반만 — ‘검수 기준 위반 N건’ + [행 보기]', async () => {
    await open('/standardize?area=a1', 'tmodin', (f) => (f.rows = f.rows.filter((r) => r.st !== 'comb' && r.st !== 'unreg')));
    expect($('#ruleleft').textContent).toContain('검수 기준 위반 1건 — 이름을 고치거나 예외로');
    fireEvent.click(screen.getByRole('button', { name: '행 보기' }));
    await waitFor(() => expect($('#chips .chip.on').textContent).toBe('검수 기준 위반 1'));
  });
  it('[BH-standardize-049] ?redo= 반려된 용어 신청 — 보완 띠 · 사유 미리 채움', async () => {
    const f = fakeStd(meOf('tmodin'));
    const inner = f.responder;
    f.responder = (url, init) =>
      new URL(url, 'http://x').pathname === '/api/v1/approvals/REQ-1'
        ? { status: 200, body: { id: 'REQ-1', type: 'dict', step: 'rejected', why: '예전 사유', items: [{ name: '배송기본' }], history: [{ why: '약어 다시' }] } }
        : inner(url, init);
    renderApp('/standardize?area=a1&redo=REQ-1', f.responder);
    expect((await screen.findByText(/보완해서 다시 적용/)).closest('#redo-band')!.textContent).toBe('REQ-1 보완해서 다시 적용 — 반려 · 의견: 약어 다시. 그때 신청한 용어: 배송기본. 다시 적용하면 새 신청번호가 만들어집니다.');
    await act(async () => {});
    fireEvent.change(trOf('E2').querySelector('select')!, { target: { value: 'request_term' } });
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect($<HTMLTextAreaElement>('#ap-why').value).toBe('예전 사유'));
  });
});

describe('수정 1(TP2504-01 · 02 · 05 · 06 · 07)', () => {
  const goneRow = () => row({ itemId: 'g1', name: '고객아이디', phys: 'CUST_ID', st: 'comb', code: 'T-GONE', reason: 'term_link_error', s: 'ok', gone: true, actions: ['relink', 'request_term', 'keep_ex'] });
  it('[TP2504-01][BH-standardize-068] 다른 용어로 연결 — 행에서 유효 용어를 골라 termId로 미리보기 · 없는 용어 · 삭제된 이름은 알림', async () => {
    const { f } = await open('/standardize?area=a1&f=comb', 'tmodin', (x) => x.rows.push(goneRow()));
    fireEvent.change(trOf('g1').querySelector('select')!, { target: { value: 'relink' } });
    const inp = screen.getByRole('combobox', { name: '고객기본.고객아이디 연결할 용어' });
    fireEvent.change(inp, { target: { value: '없는용어' } });
    fireEvent.blur(inp);
    expect(await screen.findByText('‘없는용어’은 사전의 유효 용어가 아닙니다 — 목록에서 고르세요')).toBeTruthy();
    f.terms.push({ id: 'T-501', name: '고객아이디', abbr: 'CUST_ID', domainName: null, status: 'active' });
    fireEvent.change(inp, { target: { value: '고객아이디' } });
    fireEvent.blur(inp);
    expect(await screen.findByText('삭제된 용어와 같은 이름입니다 — 다른 용어를 고르거나 ‘용어 신청 묶음’으로 다시 등록하세요')).toBeTruthy();
    fireEvent.change(inp, { target: { value: '고객식별번호' } });
    fireEvent.blur(inp);
    await waitFor(() => expect(box('g1').checked).toBe(true));
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('g1'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    expect(sentBody(f, 'preview').picks).toEqual([{ itemId: 'g1', kind: 'attr', entityId: 'E1', action: 'relink', termId: 'T-500' }]);
  });
  it('[TP2504-01][F-610] 신청 중 용어로 맞춤 — 행의 doc(진행 중 신청 문서)을 docId로 미리보기 · 결재함은 읽지 않음', async () => {
    const { f } = await open('/standardize?area=a1');
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    expect(sentBody(f, 'preview').picks.find((p) => p.itemId === 'at7')).toMatchObject({ action: 'wait_term', docId: 'REQ-2026-0007' });
    expect(f.apprReads).toBe(0);
  });
  it('[TP2504-01][BH-standardize-068][F-610] 서버가 건너뛴 행(no_term · no_doc)은 적용 창에 사유 · 적용 수에서 뺌 — 볼 수 없는 문서(doc 없음)는 docId 없이', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => delete x.rows.find((r) => r.itemId === 'at7')!.doc);
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(sentBody(f, 'preview').picks.find((p) => p.itemId === 'at7')).not.toHaveProperty('docId');
    expect(f.apprReads).toBe(0);
    f.stdQueue.preview = [];
    cleanup();
    const g = await open('/standardize?area=a1', 'tmodin', (x) => {
      x.stdQueue.preview = [{ status: 200, body: { basis: BASIS, changes: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term', fields: { phys: { before: 'CUST_NUM', after: 'CUST_NO' } }, was: { name: '고객번호' } }, { itemId: 'at7', kind: 'attr', entityId: 'E3', action: 'wait_term', fields: {}, was: { name: '주문일자' }, skip: 'no_doc' }], summary: { modelChanges: 1, dictRequests: 0, candidates: 0, left: 2, physChanges: 1 }, review: [] } }];
    });
    fireEvent.click(box('at2'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-skip')).not.toBeNull());
    expect($('#ap-skip').textContent).toContain('적용하지 않는 행 1건');
    expect($('#ap-skip').textContent).toContain('주문기본.주문일자 — 진행 중인 신청 문서를 찾지 못했습니다');
    expect($('#ap-sum').textContent).toContain('모델 변경 1건');
    void g;
  });
  it('[TP2504-02] 속성 용어 신청에 도메인이 없으면 제출 막음 + 이유(신청 · 미리보기 안 보냄)', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage', 'tmodin', (x) =>
      x.rows.push(row({ itemId: 'c1', name: '배송메모', phys: 'DLV_MEMO', st: 'comb', code: 'T-COMB', s: 'comb', actions: ['request_term', 'keep_ex'], proposal: { termId: null, name: '배송메모', phys: 'DLV_MEMO', domainId: null } })),
    );
    fireEvent.click($('#sd-clear'));
    fireEvent.change(trOf('c1').querySelector('select')!, { target: { value: 'request_term' } });
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-reqf')).not.toBeNull());
    fireEvent.change($('#ap-why'), { target: { value: '배송' } });
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText('속성 용어 신청에는 도메인이 필요합니다 — 배송메모. 도메인을 정하거나 예외로 두세요')).toBeTruthy();
    expect(stdSentOf(f, 'request')).toHaveLength(0);
    expect(stdSentOf(f, 'preview')).toHaveLength(1);
  });
  it('[TP2504-05][BH-standardize-065] 기준 바뀜 뒤 새 미리보기에서 바뀐 필드만 재검토 표에 · 적용하지 않음', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage');
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.stdQueue.apply = [{ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', message: 'x', detail: { changed: ['dict'], basis: BASIS } } }];
    const at2 = f.rows.find((r) => r.itemId === 'at2')!;
    f.onApply = () => (at2.phys = 'CUST_NM2');
    fireEvent.click($('#ap-go'));
    await screen.findByText('그사이 사전이나 모델이 바뀌었습니다 — 다시 미리보기했습니다. 확인하고 다시 [적용]을 누르세요');
    expect($('#ap-rev').textContent).toContain('물리명 CUST_NM → CUST_NM2');
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: '고객기본.고객명 바뀐 값을 확인했고 제안대로 적용' }).checked).toBe(false);
    expect(stdSentOf(f, 'apply')).toHaveLength(1);
  });
  it('[TP2504-06][BH-standardize-043] 잠금 토스트 [새로고침] → 영역 · 권한 다시 읽고 편집 가능하면 조회 전용 해제', async () => {
    const { f } = await open('/standardize?area=a1');
    f.stdQueue.preview = [{ status: 409, body: { code: 'LOCK_HELD', message: '결재 중' } }];
    fireEvent.click($('#sd-apply'));
    await screen.findByText('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다');
    const areaReads = f.sent.filter((s) => s.method === 'GET' && new URL(s.url, 'http://x').pathname === '/api/v1/areas/a1').length;
    fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
    await waitFor(() => expect(document.querySelector('#sd-bar')).not.toBeNull());
    expect(document.querySelector('#ro-band')).toBeNull();
    expect(f.sent.filter((s) => s.method === 'GET' && new URL(s.url, 'http://x').pathname === '/api/v1/areas/a1').length).toBeGreaterThan(areaReads);
    expect(f.sent.some((s) => new URL(s.url, 'http://x').pathname === '/api/v1/auth/me')).toBe(true);
  });
  it('[TP2504-06] [새로고침] 뒤에도 버전이 결재 중이면 조회 전용 그대로', async () => {
    const { f } = await open('/standardize?area=a1');
    f.stdQueue.preview = [{ status: 409, body: { code: 'LOCK_HELD', message: '결재 중' } }];
    fireEvent.click($('#sd-apply'));
    await screen.findByText('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다');
    f.areas[0]!.version = { ...f.areas[0]!.version, state: 'review' };
    fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
    expect(await screen.findByText(/확정 결재 중이라 고칠 수 없습니다/)).toBeTruthy();
    expect(document.querySelector('#sd-bar')).toBeNull();
  });
  it('[TP2504-07][BH-standardize-057] 승인된 용어 [반영] → 그 행만 미리보기 → 바뀐 대상 없음 → 적용(동료 편집 재검토 경로 · 같은 적용 순서) → back으로', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage', 'tmodin', (x) => x.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    const n0 = stdSentOf(f, 'preview').length;
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    // 클릭 뒤 첫 미리보기(보관용 아님)의 대상 = 승인 행만
    expect(sentBody(f, 'preview', n0).picks).toEqual([{ itemId: 'd1', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-9' }]);
    expect((stdSentOf(f, 'apply')[0]!.body as { picks: Array<{ itemId: string }> }).picks.map((p) => p.itemId)).toEqual(['d1']);
    expect(stdSentOf(f, 'preview')).toHaveLength(3); // 목록 당시 원본 값(TP3018-R1-01) + 첫 미리보기 + 적용 직전
    await waitFor(() => expect(loc()).toBe('/mypage'));
  });
  it('[TP2504-07] [반영] 미리보기가 409 LOCK_HELD → 알림 + 조회 전용(권한 · 잠금 재확인)', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => x.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    f.stdQueue.preview = [{ status: 409, body: { code: 'LOCK_HELD', message: '결재 중' } }];
    fireEvent.click($('#done-apply'));
    expect(await screen.findByText('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다')).toBeTruthy();
    expect($('#ro-band').textContent).toContain('조회 전용');
  });
});

// 사용하지 않는 가져오기 경고 방지 — 시험 데이터 검산
describe('수정 2(TP2504-01 · 06 · R1-02)', () => {
  const goneRow = () => row({ itemId: 'g1', name: '고객아이디', phys: 'CUST_ID', st: 'comb', code: 'T-GONE', reason: 'term_link_error', s: 'ok', gone: true, actions: ['relink', 'request_term', 'keep_ex'] });
  it('[TP2504-01] 고른 용어 A를 B로 바꾼 직후 [선택 적용] — 입력과 맞는 선택이 없으면 미리보기를 열지 않고 알림(목업 433)', async () => {
    const { f } = await open('/standardize?area=a1&f=comb', 'tmodin', (x) => {
      x.rows.push(goneRow());
      x.terms.push({ id: 'T-502', name: '고객번호식별', abbr: 'CUST_NO_ID', domainName: null, status: 'active' });
    });
    fireEvent.click($('#sd-clear'));
    fireEvent.change(trOf('g1').querySelector('select')!, { target: { value: 'relink' } });
    const inp = screen.getByRole('combobox', { name: '고객기본.고객아이디 연결할 용어' });
    fireEvent.change(inp, { target: { value: '고객식별번호' } });
    fireEvent.blur(inp);
    await waitFor(() => expect(box('g1').checked).toBe(true));
    fireEvent.change(inp, { target: { value: '고객번호식별' } });
    fireEvent.click($('#sd-apply'));
    expect(await screen.findByText('‘다른 용어로 연결’ 행 1건에 연결할 용어를 고르지 않았거나 고른 용어가 그사이 바뀌었습니다 — 고객기본.고객아이디. 용어를 고르거나 처리 방법을 바꾸세요')).toBeTruthy();
    expect(stdSentOf(f, 'preview')).toHaveLength(0);
    expect(document.querySelector('#mo-apply')).toBeNull();
    fireEvent.blur(inp);
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    expect(sentBody(f, 'preview').picks).toEqual([{ itemId: 'g1', kind: 'attr', entityId: 'E1', action: 'relink', termId: 'T-502' }]);
  });
  it('[TP2504-06][BH-standardize-043] [새로고침] 재조회가 하나라도 실패하면 조회 전용 유지 + 다시 시도 안내', async () => {
    const { f } = await open('/standardize?area=a1');
    f.stdQueue.preview = [{ status: 409, body: { code: 'LOCK_HELD', message: '결재 중' } }];
    fireEvent.click($('#sd-apply'));
    await screen.findByText('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다');
    f.stdQueue.list = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' } }];
    fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
    expect(await screen.findByText('권한 · 버전 상태를 다시 읽지 못해 조회 전용으로 둡니다 — 잠시 뒤 다시 시도하세요')).toBeTruthy();
    expect(document.querySelector('#sd-bar')).toBeNull();
    expect($('#ro-band').textContent).toContain('조회 전용');
    fireEvent.click(within($('#toasts')).getAllByRole('button', { name: '다시 시도' }).at(-1)!);
    await waitFor(() => expect(document.querySelector('#sd-bar')).not.toBeNull());
  });
  it('[TP2504-R1-02][BH-standardize-057] 승인 띠 [반영]은 다른 행의 예외 기록 · 사유를 지우지 않음 — 승인 행만 미리보기, 취소 뒤에도 기록 그대로', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => x.rows.push(row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } })));
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at4'));
    fireEvent.click($('#sd-ex'));
    fireEvent.change($('#sx-why'), { target: { value: '외부 연계' } });
    fireEvent.click($('#sx-go'));
    await waitFor(() => expect(trOf('at4').textContent).toContain('사유: 외부 연계'));
    queueChangedBand(f, ['d1'], 'd1');
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(sentBody(f, 'preview').picks).toEqual([{ itemId: 'd1', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-9' }]);
    // TP3018-01: 유일한 승인 행 d1이 목록 뒤 바뀌어 재검토(확인 전 기본으로 뺌 — 목업 standardize.html 476 ~ 490) → 모델 변경 0건
    expect(document.querySelector<HTMLInputElement>('[data-wc="d1"]')!.checked).toBe(false);
    expect($('#ap-sum').textContent).toContain('모델 변경 0건');
    fireEvent.click(within($('#mo-apply')).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(document.querySelector('#mo-apply')).toBeNull());
    expect(trOf('at4').textContent).toContain('사유: 외부 연계');
    expect($('#sd-n').textContent).toBe('기록 1건 대기');
  });
});

it('[SC-34] 시험 데이터 수 검산', () => {
  expect(countsOf(ROWS).todo).toBe(5);
});

describe('수정 3(불변식 — TP2504-01 · 03 · 06 · R2-01)', () => {
  const goneRow = () => row({ itemId: 'g1', name: '고객아이디', phys: 'CUST_ID', st: 'comb', code: 'T-GONE', reason: 'term_link_error', s: 'ok', gone: true, actions: ['relink', 'request_term', 'keep_ex'] });
  const doneRow = () => row({ itemId: 'd1', st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } });
  const NOPICK = '‘다른 용어로 연결’ 행 1건에 연결할 용어를 고르지 않았거나 고른 용어가 그사이 바뀌었습니다 — 고객기본.고객아이디. 용어를 고르거나 처리 방법을 바꾸세요';
  const pickRelink = async (value: string) => {
    const inp = screen.getByRole('combobox', { name: '고객기본.고객아이디 연결할 용어' });
    fireEvent.change(inp, { target: { value } });
    fireEvent.blur(inp);
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    return inp;
  };

  it('[TP2504-01] 적용 창을 연 뒤 용어를 바꿔 고르면 [적용]은 보내지 않음 — 창을 닫고 다시 고르기 안내(미리보기와 다른 입력)', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => {
      x.rows.push(goneRow());
      x.terms.push({ id: 'T-502', name: '고객번호식별', abbr: 'CUST_NO_ID', domainName: null, status: 'active' });
    });
    fireEvent.click($('#sd-clear'));
    fireEvent.change(trOf('g1').querySelector('select')!, { target: { value: 'relink' } });
    await pickRelink('고객식별번호');
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    expect(sentBody(f, 'preview').picks).toEqual([{ itemId: 'g1', kind: 'attr', entityId: 'E1', action: 'relink', termId: 'T-500' }]);
    await pickRelink('고객번호식별');
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText(NOPICK)).toBeTruthy();
    await waitFor(() => expect(document.querySelector('#mo-apply')).toBeNull());
    expect(stdSentOf(f, 'preview')).toHaveLength(1);
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
  });

  it('[TP2504-03][BH-standardize-067] 적용 직전 재미리보기에서 사라진 행은 빼고 적용 — 완료로 넘어가도 결과 알림에 빠진 행과 사유', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage');
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.rows = f.rows.filter((r) => r.itemId !== 'at2');
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(loc()).toBe('/mypage'));
    expect((stdSentOf(f, 'apply')[0]!.body as { picks: Array<{ itemId: string }> }).picks.map((p) => p.itemId)).not.toContain('at2');
    expect(await screen.findByText('표준 맞추기 — 적용 2건 · 재검토로 남김 1건 · 적용 직전 시점을 작업본 기록에 남겼습니다 · 빠진 행: 고객기본.고객명(삭제됨)')).toBeTruthy();
  });

  it('[TP2504-06][BH-standardize-043][BH-standardize-045] 영역 재조회 실패(오류 화면) → 영역만 다시 읽어 성공해도 목록 재조회까지 성공하기 전에는 편집이 열리지 않음', async () => {
    const { f } = await open('/standardize?area=a1');
    f.stdQueue.preview = [{ status: 409, body: { code: 'LOCK_HELD', message: '결재 중' } }];
    fireEvent.click($('#sd-apply'));
    await screen.findByText('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다');
    f.queue.getArea = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' } }];
    fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
    await waitFor(() => expect(document.querySelector('#chips')).toBeNull());
    const failBox = [...document.querySelectorAll<HTMLElement>('[role=alert]')].find((e) => !e.closest('#toasts') && e.querySelector('button'))!;
    const listFail = { status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' } };
    f.stdQueue.list = [listFail, listFail, listFail, listFail];
    const nList = stdSentOf(f, 'list').length;
    fireEvent.click(within(failBox).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(document.querySelector('#chips')).not.toBeNull());
    expect(document.querySelector('#sd-bar')).toBeNull();
    await waitFor(() => expect(stdSentOf(f, 'list').length).toBeGreaterThan(nList));
    await act(async () => new Promise((r) => setTimeout(r, 30)));
    expect(document.querySelector('#sd-bar')).toBeNull();
    expect($('#ro-band').textContent).toContain('조회 전용');
    f.stdQueue.list = [];
    fireEvent.click(within($('#toasts')).getAllByRole('button', { name: '다시 시도' }).at(-1)!);
    await waitFor(() => expect(document.querySelector('#sd-bar')).not.toBeNull());
    expect(document.querySelector('#ro-band')).toBeNull();
  });

  it('[TP2504-R2-01][ST-R07] 승인 띠 적용 창을 띄운 뒤 목록 갱신에서 승인 행이 사라지면 — 보관한 표시 정보로 그대로 그리고 그 행은 재검토(지워짐) · 적용 대상에서 뺌', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => x.rows.push(doneRow()));
    queueChangedBand(f, ['d1'], 'd1');
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.rows = f.rows.filter((r) => r.itemId !== 'd1');
    const n = stdSentOf(f, 'list').length;
    fireEvent.click($('#reanalyze'));
    await waitFor(() => expect(stdSentOf(f, 'list').length).toBeGreaterThan(n));
    await waitFor(() => expect(document.querySelector('#done-band')).toBeNull());
    expect(document.querySelector('#mo-apply')).not.toBeNull();
    await waitFor(() => expect($('#ap-rev').textContent).toContain('고객기본.d1'));
    expect($('#ap-rev').textContent).toContain('지워졌습니다 — 적용할 수 없습니다');
    expect($('#ap-sum').textContent).toContain('모델 변경 0건');
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText(/적용할 대상이 없습니다/)).toBeTruthy();
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
  });
});

describe('수정 4(입력 전부 · 경로 전부 — TP2504-01 · 03 · R2-01)', () => {
  const doneRow = (id: string) => row({ itemId: id, st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: `T-${id}`, name: id, phys: id.toUpperCase(), domainId: null } });
  const CHANGED = /처리 선택이 그사이 바뀐 행 1건이 있어 보내지 않았습니다 — 고객기본\.(고객아이디|고객번호)\. 확인하고 다시 \[선택 적용\]을 누르세요/;
  /** path(GET · 정확한 경로)를 hold 동안 붙잡는 응답기 */
  const holder = (match: (method: string, path: string) => boolean) => {
    const h = { on: false, held: false, release: () => undefined as void };
    const wrap = (x: FakeStd) => {
      const inner = x.responder;
      x.responder = async (url, init) => {
        if (h.on && match(init.method ?? 'GET', new URL(url, 'http://x').pathname)) {
          h.held = true;
          await new Promise<void>((r) => (h.release = r));
        }
        return inner(url, init);
      };
    };
    return { h, wrap };
  };
  it('[TP2504-01] 미리보기 응답 대기 경로 × 처리 방법 — 그사이 처리를 바꾸면 적용 창을 열지 않음', async () => {
    const { h, wrap } = holder((m, p) => m === 'POST' && p.endsWith('/std-align/preview'));
    const { f } = await open('/standardize?area=a1', 'tmodin', wrap);
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at1'));
    h.on = true;
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(h.held).toBe(true));
    fireEvent.change(trOf('at1').querySelector('select')!, { target: { value: 'keep_ex' } });
    h.on = false;
    h.release();
    expect(await screen.findByText(CHANGED)).toBeTruthy();
    expect(stdSentOf(f, 'preview')).toHaveLength(1);
    expect(document.querySelector('#mo-apply')).toBeNull();
  });

  it('[TP2504-01] 기준 바뀜 자동 재미리보기 경로 × 처리 방법 — 적용 응답을 기다리는 사이 처리를 바꾸면 재미리보기를 보내지 않음', async () => {
    const { f } = await open('/standardize?area=a1');
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at1'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.stdQueue.apply = [{ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', message: 'x', detail: { changed: ['dict'], basis: BASIS } } }];
    f.onApply = () => fireEvent.change(trOf('at1').querySelector('select')!, { target: { value: 'keep_ex' } });
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText(CHANGED)).toBeTruthy();
    expect(stdSentOf(f, 'apply')).toHaveLength(1);
    expect(stdSentOf(f, 'preview')).toHaveLength(2);
    await waitFor(() => expect(document.querySelector('#mo-apply')).toBeNull());
  });

  it('[TP2504-01] 창에서 받는 ‘예외로 유지’ 공통 사유는 입력 바뀜으로 보지 않음 — 적고 [적용]하면 그 사유로 보냄', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage');
    fireEvent.click($('#sd-clear'));
    fireEvent.change(trOf('at1').querySelector('select')!, { target: { value: 'keep_ex' } });
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-exwhy')).not.toBeNull());
    fireEvent.change($('#ap-exwhy'), { target: { value: '외부 연계 컬럼' } });
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    expect((stdSentOf(f, 'apply')[0]!.body as { picks: Array<Record<string, unknown>> }).picks[0]).toMatchObject({ itemId: 'at1', action: 'keep_ex', why: '외부 연계 컬럼' });
    expect(screen.queryByText(/처리 선택이 그사이 바뀐 행/)).toBeNull();
  });

  it('[TP2504-03][BH-standardize-067] 빠진 행이 3건을 넘으면 결과 알림은 3건 + ‘외 n건’ — [외 n건 보기]로 전부와 사유', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage', 'tmodin', (x) =>
      x.rows.push(
        row({ itemId: 'n1', st: 'okapply', code: 'T-HAVE', actions: ['apply_term'], proposal: { termId: 'T-n1', name: 'n1', phys: 'N1', domainId: null } }),
        row({ itemId: 'n2', st: 'okapply', code: 'T-HAVE', actions: ['apply_term'], proposal: { termId: 'T-n2', name: 'n2', phys: 'N2', domainId: null } }),
      ),
    );
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.rows = f.rows.filter((r) => !['at1', 'at2', 'n1', 'n2'].includes(r.itemId));
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(loc()).toBe('/mypage'));
    expect(
      await screen.findByText('표준 맞추기 — 적용 1건 · 재검토로 남김 4건 · 적용 직전 시점을 작업본 기록에 남겼습니다 · 빠진 행: 고객기본.고객번호(삭제됨), 고객기본.고객명(삭제됨), 고객기본.n1(삭제됨) 외 1건'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '외 1건 보기' }));
    expect(await screen.findByText('표준 맞추기 — 빠진 행 4건: 고객기본.고객번호(삭제됨), 고객기본.고객명(삭제됨), 고객기본.n1(삭제됨), 고객기본.n2(삭제됨)')).toBeTruthy();
  });

  it('[TP2504-R2-01][ST-R07] 승인 띠 적용 중 사라진 행은 기준 바뀜 자동 재미리보기에도 보내지 않음', async () => {
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => x.rows.push(doneRow('d1'), doneRow('d2')));
    queueChangedBand(f, ['d1', 'd2'], 'd1');
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.rows = f.rows.filter((r) => r.itemId !== 'd1');
    const n = stdSentOf(f, 'list').length;
    fireEvent.click($('#reanalyze'));
    await waitFor(() => expect(stdSentOf(f, 'list').length).toBeGreaterThan(n));
    await waitFor(() => expect($('#ap-rev').textContent).toContain('고객기본.d1'));
    f.stdQueue.apply = [{ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', message: 'x', detail: { changed: ['dict'], basis: BASIS } } }];
    fireEvent.click($('#ap-go'));
    await screen.findByText('그사이 사전이나 모델이 바뀌었습니다 — 다시 미리보기했습니다. 확인하고 다시 [적용]을 누르세요');
    const pvs = stdSentOf(f, 'preview');
    // 목록 당시 원본 값(TP3018-R1-01 — 목록을 받을 때마다: 처음 d1 · d2, 다시 분석 뒤 d2) · 첫 미리보기 · 적용 직전 · 기준 바뀜 재미리보기
    expect(pvs).toHaveLength(5);
    expect((pvs[2]!.body as { picks: Array<{ itemId: string }> }).picks.map((p) => p.itemId)).toEqual(['d2']);
    expect((pvs[3]!.body as { picks: Array<{ itemId: string }> }).picks.map((p) => p.itemId)).toEqual(['d2']);
    expect((pvs[4]!.body as { picks: Array<{ itemId: string }> }).picks.map((p) => p.itemId)).toEqual(['d2']);
  });
});

describe('수정 5(요청은 최신 행에서 — TP2504-01 · R4-01)', () => {
  const holder = (match: (method: string, path: string) => boolean) => {
    const h = { on: false, held: false, release: () => undefined as void };
    const wrap = (x: FakeStd) => {
      const inner = x.responder;
      x.responder = async (url, init) => {
        if (h.on && match(init.method ?? 'GET', new URL(url, 'http://x').pathname)) {
          h.held = true;
          await new Promise<void>((r) => (h.release = r));
        }
        return inner(url, init);
      };
    };
    return { h, wrap };
  };
  /** 목록을 다시 읽고(다시 분석) 끝날 때까지 */
  const relist = async (f: FakeStd) => {
    const n = stdSentOf(f, 'list').length;
    fireEvent.click($('#reanalyze'));
    await waitFor(() => expect(stdSentOf(f, 'list').length).toBeGreaterThan(n));
    await act(async () => new Promise((r) => setTimeout(r, 30)));
  };
  const doneRow = (id: string) => row({ itemId: id, st: 'okapply', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: `T-${id}`, name: id, phys: id.toUpperCase(), domainId: null } });

  it('[TP2504-01] 적용 창을 연 뒤 목록 갱신으로 제안 용어가 A → B가 되면 [적용]은 보내지 않음(연 미리보기와 최신 행이 다름)', async () => {
    const { f } = await open('/standardize?area=a1');
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at1'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    const at1 = f.rows.find((r) => r.itemId === 'at1')!;
    at1.proposal = { ...at1.proposal!, termId: 'T-NEW' };
    await relist(f);
    fireEvent.click($('#ap-go'));
    expect(await screen.findByText(/처리 선택이 그사이 바뀐 행 1건이 있어 보내지 않았습니다 — 고객기본\.고객번호/)).toBeTruthy();
    expect(stdSentOf(f, 'preview')).toHaveLength(1);
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
  });

  it('[TP2504-R4-01][ST-R07] 409 자동 재미리보기 — 적용을 기다리는 사이 남은 행이 모두 사라지면 재미리보기를 보내지 않고 빠진 행 이름 · 사유', async () => {
    const { h, wrap } = holder((m, p) => m === 'POST' && p.endsWith('/std-align/apply'));
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => {
      x.rows.push(doneRow('d1'));
      wrap(x);
    });
    // 바뀐 대상이 없는 승인 띠 [반영]은 창 없이 바로 적용을 보낸다(F-860) — 그 적용이 409로 돌아오는 경로
    f.stdQueue.apply = [{ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', message: 'x', detail: { changed: ['dict'], basis: BASIS } } }];
    h.on = true;
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(h.held).toBe(true));
    f.rows = f.rows.filter((r) => r.itemId !== 'd1');
    await relist(f);
    h.on = false;
    h.release();
    expect(await screen.findByText('보낼 행이 없어 미리보기를 보내지 않았습니다 — 빠진 행 1건: 고객기본.d1(삭제됨)')).toBeTruthy();
    expect(stdSentOf(f, 'preview')).toHaveLength(3); // 목록 당시 원본 값(TP3018-R1-01) + 첫 미리보기 + 적용 직전
    await waitFor(() => expect(document.querySelector('#mo-apply')).toBeNull());
  });

  // ---- T-P2-504r(흐름 행 고정 규칙 — R5-01 ~ 04) ----
  const setProposal = (f: FakeStd, id: string, name: string, phys: string) => {
    const r = f.rows.find((x) => x.itemId === id)!;
    r.proposal = { ...r.proposal!, name, phys };
  };

  it('[TP2504-R5-01] 신청 중 용어로 맞춤 — 문서는 고정 사본 행의 doc(F-610)으로 그 사본의 제안과 같은 짝으로 보냄', async () => {
    const { f } = await open('/standardize?area=a1');
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at7'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(stdSentOf(f, 'preview')).toHaveLength(1));
    expect(sentBody(f, 'preview').picks[0]).toMatchObject({ itemId: 'at7', action: 'wait_term', docId: 'REQ-2026-0007', proposal: { name: '주문일자', phys: 'ORD_DT' } });
  });

  it('[TP2504-R5-02] 신청 전 미리보기를 기다리는 사이 제안 이름 · 약어가 바뀌면 approvalsCreate를 보내지 않음', async () => {
    const { h, wrap } = holder((m, p) => m === 'POST' && p.endsWith('/std-align/preview'));
    const { f } = await open('/standardize?area=a1', 'tmodin', wrap);
    fireEvent.click($('#sd-clear'));
    fireEvent.change(trOf('E2').querySelector('select')!, { target: { value: 'request_term' } });
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-reqf')).not.toBeNull());
    fireEvent.change($('#ap-why'), { target: { value: '배송 용어' } });
    h.on = true;
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(h.held).toBe(true));
    setProposal(f, 'E2', '배송기본정보', 'DLV_INFO');
    await relist(f);
    h.on = false;
    h.release();
    expect(await screen.findByText(/처리 선택이 그사이 바뀐 행 1건이 있어 보내지 않았습니다 — 배송기본\.배송기본/)).toBeTruthy();
    expect(stdSentOf(f, 'preview')).toHaveLength(2);
    expect(stdSentOf(f, 'request')).toHaveLength(0);
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
  });

  describe('[TPFC1-02] 도메인 이름 조회를 기다리는 사이', () => {
    const reqRow = (itemId: string, name: string, phys: string, domainId: string) =>
      row({ itemId, name, phys, st: 'comb', code: 'T-COMB', s: 'comb', actions: ['request_term', 'keep_ex'], proposal: { termId: null, name, phys, domainId } });
    const start = async () => {
      const { h, wrap } = holder((m, p) => m === 'GET' && p.startsWith('/api/v1/dictionary/domain/'));
      const r = await open('/standardize?area=a1', 'tmodin', (x) => {
        x.rows.push(reqRow('at9', '고객번호', 'CUST_NO', 'D-C055'), reqRow('at10', '고객메모', 'CUST_MEMO', 'D-GONE'));
        x.domains['D-C055'] = '번호V20';
        wrap(x);
      });
      fireEvent.click($('#sd-clear'));
      fireEvent.click(box('at9'));
      fireEvent.click(box('at10'));
      fireEvent.click($('#sd-apply'));
      await waitFor(() => expect(document.querySelector('#ap-reqf')).not.toBeNull());
      fireEvent.change($('#ap-why'), { target: { value: '고객 용어' } });
      h.on = true;
      fireEvent.click($('#ap-go'));
      await waitFor(() => expect(h.held).toBe(true));
      return { f: r.f, h };
    };
    it('이름을 못 얻는 행이 그사이 사라지면 그 행만 빼고 남은 행은 신청 — 결재 문서 1건', async () => {
      const { f, h } = await start();
      f.rows = f.rows.filter((r) => r.itemId !== 'at10');
      await relist(f);
      h.on = false;
      h.release();
      await waitFor(() => expect(stdSentOf(f, 'request')).toHaveLength(1));
      expect((stdSentOf(f, 'request')[0]!.body as { items: unknown[] }).items).toEqual([{ key: 't1', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' }]);
      expect(screen.queryByText(/속성 용어 신청에는 도메인이 필요합니다/)).toBeNull();
    });
    it('그사이 제안 도메인이 바뀌면 ‘도메인 필요’로 끝내지 않고 다시 고르기 — 신청 안 보냄', async () => {
      const { f, h } = await start();
      const r10 = f.rows.find((r) => r.itemId === 'at10')!;
      r10.proposal = { ...r10.proposal!, domainId: 'D-C055' };
      await relist(f);
      h.on = false;
      h.release();
      expect(await screen.findByText(/처리 선택이 그사이 바뀐 행 1건이 있어 보내지 않았습니다 — 고객기본\.고객메모/)).toBeTruthy();
      expect(screen.queryByText(/속성 용어 신청에는 도메인이 필요합니다/)).toBeNull();
      expect(stdSentOf(f, 'request')).toHaveLength(0);
    });
  });

  it('[TP2504-R5-02] 신청 전 미리보기를 기다리는 사이 제안 도메인만 바뀌어도 approvalsCreate를 보내지 않음', async () => {
    const { h, wrap } = holder((m, p) => m === 'POST' && p.endsWith('/std-align/preview'));
    const { f } = await open('/standardize?area=a1', 'tmodin', wrap);
    fireEvent.click($('#sd-clear'));
    fireEvent.change(trOf('E2').querySelector('select')!, { target: { value: 'request_term' } });
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#ap-reqf')).not.toBeNull());
    fireEvent.change($('#ap-why'), { target: { value: '배송 용어' } });
    h.on = true;
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(h.held).toBe(true));
    const e2 = f.rows.find((x) => x.itemId === 'E2')!;
    e2.proposal = { ...e2.proposal!, domainId: 'D-0009' };
    await relist(f);
    h.on = false;
    h.release();
    expect(await screen.findByText(/처리 선택이 그사이 바뀐 행 1건이 있어 보내지 않았습니다/)).toBeTruthy();
    expect(stdSentOf(f, 'request')).toHaveLength(0);
  });

  it('[TP2504-R5-03] 적용 직전 재미리보기를 기다리는 사이 신청 중 용어로 맞춤 행의 제안이 바뀌면 옛 제안으로 적용을 보내지 않음', async () => {
    const { h, wrap } = holder((m, p) => m === 'POST' && p.endsWith('/std-align/preview'));
    const { f } = await open('/standardize?area=a1', 'tmodin', wrap);
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at7'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    h.on = true;
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(h.held).toBe(true));
    setProposal(f, 'at7', '주문일시', 'ORD_DTM');
    await relist(f);
    h.on = false;
    h.release();
    expect(await screen.findByText(/처리 선택이 그사이 바뀐 행 1건이 있어 보내지 않았습니다 — 주문기본\.주문일자/)).toBeTruthy();
    expect(stdSentOf(f, 'preview')).toHaveLength(2);
    expect(stdSentOf(f, 'apply')).toHaveLength(0);
  });

  it('[TP2504-R5-03] 적용 본문은 고정 사본에서 — 바뀐 것이 없으면 처음 고정한 제안 · 문서 그대로 적용', async () => {
    const { f } = await open('/standardize?area=a1');
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at7'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(1));
    expect((stdSentOf(f, 'apply')[0]!.body as { picks: unknown[] }).picks[0]).toMatchObject({ itemId: 'at7', action: 'wait_term', docId: 'REQ-2026-0007', proposal: { name: '주문일자', phys: 'ORD_DT' } });
  });

  it('[TP2504-R5-04][ST-R07] 적용을 기다리는 사이 목록이 판정 생성 중(building)이 되면 409 자동 재미리보기는 보류 — 삭제로 표시하지 않고 창을 닫지 않음', async () => {
    const { h, wrap } = holder((m, p) => m === 'POST' && p.endsWith('/std-align/apply'));
    const { f } = await open('/standardize?area=a1', 'tmodin', (x) => {
      x.rows.push(doneRow('d1'), doneRow('d2'));
      wrap(x);
    });
    // 창 경로 — d2가 분석 뒤 바뀌어 적용 창이 뜬다(F-860). d1만 적용으로 보낸다(d2는 확인 전)
    queueChangedBand(f, ['d1', 'd2'], 'd2');
    fireEvent.click($('#done-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.stdQueue.apply = [{ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', message: 'x', detail: { changed: ['dict'], basis: BASIS } } }];
    h.on = true;
    fireEvent.click($('#ap-go'));
    await waitFor(() => expect(h.held).toBe(true));
    f.state = 'building';
    await relist(f);
    h.on = false;
    h.release();
    expect(await screen.findByText('판정을 만드는 중이라 보내지 않았습니다 — 판정이 끝나면 다시 누르세요')).toBeTruthy();
    expect(screen.queryByText(/삭제됨/)).toBeNull();
    expect(document.querySelector('[data-wc="d1"]')).toBeNull();
    expect(document.querySelector('#mo-apply')).not.toBeNull();
    expect(stdSentOf(f, 'preview')).toHaveLength(3); // 목록 당시 원본 값(TP3018-R1-01) + 첫 미리보기 + 적용 직전
  });

  it('[TP2504r-01][TP2504-04][ST-R07] 적용 응답을 잃은 뒤 목록 갱신으로 같은 행 칸(길이)이 바뀌어도 [다시 시도]는 행 대조 전에 같은 본문 · 같은 키로 재전송', async () => {
    const { f } = await open('/standardize?area=a1&back=%2Fmypage');
    fireEvent.click($('#sd-clear'));
    fireEvent.click(box('at1'));
    fireEvent.click($('#sd-apply'));
    await waitFor(() => expect(document.querySelector('#mo-apply')).not.toBeNull());
    f.stdQueue.apply = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다' } }];
    fireEvent.click($('#ap-go'));
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    expect(stdSentOf(f, 'apply')).toHaveLength(1);
    f.rows.find((r) => r.itemId === 'at1')!.len = 40;
    await relist(f);
    expect(document.querySelector('#mo-apply')).not.toBeNull();
    fireEvent.click(retry);
    await waitFor(() => expect(stdSentOf(f, 'apply')).toHaveLength(2));
    const sent = stdSentOf(f, 'apply');
    expect(sent[1]!.headers.get('Idempotency-Key')).toBe(sent[0]!.headers.get('Idempotency-Key'));
    expect(sent[1]!.body).toEqual(sent[0]!.body);
    expect(stdSentOf(f, 'preview')).toHaveLength(2);
    expect(screen.queryByText(/처리 선택이 그사이 바뀐 행/)).toBeNull();
    await waitFor(() => expect(loc()).toBe('/mypage'));
  });
});
