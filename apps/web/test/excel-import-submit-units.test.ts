// 사전 엑셀 일괄 6단계 · 이어서 작업 배너 — 화면 밖 규칙(submitRules.ts). 기준: docs/ux/mockups/excel-import.html 466 ~ 531 · 934 ~ 1031줄.
import { describe, expect, it } from 'vitest';
import {
  STALE_BLOCK,
  WHY_NEED,
  ackText,
  basketRows,
  basketToast,
  changedToast,
  entryBanner,
  finalStep,
  namesOf,
  roReasonOf,
  selfNote,
  staleBanner,
  submitBlock,
  submitLabel,
  summary,
  tabChangedToast,
  type Entry,
} from '../src/pages/excel-import/submitRules';
import { RO_REASON } from '../src/pages/excel-import/excelRules';
import type { DictBatch, DictBatchItem, DictBatchRow } from '../src/pages/excel-import/types';
import { afterOf } from '../src/pages/dictionary/request/values';
import { addRows } from '../src/pages/dictionary/request/basket';
import { batchOf, rowOf } from './dictBatchServer';

const ROWS: DictBatchRow[] = [
  rowOf({ n: 1, values: { name: '산출물승인일자' } }),
  rowOf({ n: 2, st: 'chg', itemId: 'T-0425', warn: '도메인 변경 — 사용 중 컬럼 재검토', values: { name: '산출물제출자명' } }),
  rowOf({ n: 3, st: 'conflict', choice: 'file', values: { name: '수주금액' } }),
  rowOf({ n: 4, st: 'conflict', choice: 'keep', values: { name: '계약금액' } }),
  rowOf({ n: 5, st: 'pick', pick: 0, values: { name: '검사결과의견내용' } }),
  rowOf({ n: 6, st: 'pick', pick: null, values: { name: '검사결과내용' } }),
  rowOf({ n: 7, st: 'waitDiff', values: { name: '산출물명' } }),
  rowOf({ n: 8, st: 'pre', values: { name: '품질검토일자' } }),
  rowOf({ n: 9, r: null, st: 'missing', choice: 'unuse', unuseWhy: '', values: { name: '산출물ID' } }),
  rowOf({ n: 10, st: 'err', values: { name: '프로젝트종료일자' } }),
  rowOf({ n: 11, st: 'same', values: { name: '요구사항ID' } }),
];

describe('6단계 요약 · 막는 이유', () => {
  it('요약표 — 신청 대상 · 사용 중지 · 보류 · 오류 · 후보 미선택 · 변경 없음과 ‘{행}행 {이름}’', () => {
    const s = summary('term', ROWS);
    expect(s.rows.map((r) => [r.k, r.n])).toEqual([
      ['sub', 4],
      ['unuse', 1],
      ['hold', 2],
      ['err', 1],
      ['pick', 1],
      ['same', 2],
    ]);
    expect(s.rows[0]!.names).toBe('2행 산출물승인일자, 3행 산출물제출자명, 4행 수주금액, 6행 검사결과의견내용');
    expect(s.rows[1]!.names).toBe('—행 산출물ID');
    expect(s.unuseNoWhy).toBe(1);
    expect(s.warn.map((r) => r.n)).toEqual([2]);
  });
  it('후보 미선택이 없으면 그 줄을 빼고, 코드값은 결재 항목(코드 그룹) 수를 단다', () => {
    const rows = [rowOf({ n: 1, values: { grp: '요구사항상태', v: 'R', nm: '접수' } }), rowOf({ n: 2, values: { grp: '요구사항상태', v: 'A', nm: '승인' } }), rowOf({ n: 3, values: { grp: '산출물구분', v: 'D', nm: '문서' } })];
    const s = summary('code', rows);
    expect(s.rows.some((r) => r.k === 'pick')).toBe(false);
    expect(s.groups).toBe(2);
    expect(s.rows[0]!.note).toBe('결재 항목 2건 — 코드 그룹 하나가 결재 항목 하나');
    expect(s.rows[0]!.names).toBe('2행 R 접수, 3행 A 승인, 4행 D 문서');
    expect(submitLabel('code', s)).toBe('3행(결재 항목 2) 신청');
    expect(submitLabel('term', summary('term', ROWS))).toBe('5건 신청');
  });
  it('이름 목록은 30개까지, 넘으면 ‘외 n행’', () => {
    const many = Array.from({ length: 33 }, (_, i) => rowOf({ n: i + 1 }));
    expect(namesOf('term', many)).toMatch(/31행 산출물제출일자 외 3행$/);
    expect(namesOf('term', [])).toBe('—');
  });
  it('막는 이유 — 기준 바뀜 → 사용 중지 사유 → 신청할 행 없음 → 경고 확인 → 서버 이유 → 사유', () => {
    const base = { stale: false, unuseNoWhy: 0, n: 3, warnN: 0, acked: false, server: [] as string[], why: '이유' };
    expect(submitBlock({ ...base, stale: true, unuseNoWhy: 1 })).toBe(STALE_BLOCK);
    expect(submitBlock({ ...base, unuseNoWhy: 1, n: 0 })).toBe('사용 중지 신청 행의 사유를 입력하세요(결과 검토 단계)');
    expect(submitBlock({ ...base, n: 0 })).toBe('신청할 행이 없습니다');
    expect(submitBlock({ ...base, warnN: 2 })).toBe('경고 행을 확인했다고 표시하세요');
    expect(submitBlock({ ...base, warnN: 2, acked: true })).toBe('');
    expect(submitBlock({ ...base, server: ['서버가 막은 이유'] })).toBe('서버가 막은 이유');
    expect(submitBlock({ ...base, why: '   ' })).toBe(WHY_NEED);
  });
  it('경고 확인 문구', () => {
    expect(ackText('term', [ROWS[1]!])).toBe('경고 1건을 확인했습니다 — 3행 산출물제출자명: 도메인 변경 — 사용 중 컬럼 재검토');
  });
  it('자기 승인 안내 · 결재선 마지막 단계', () => {
    expect(selfNote(true)).toContain('직접 승인하면 <b>자기 승인</b>입니다(사유 필수 · 감사 로그에 남음)');
    expect(selfNote(null)).toBe(selfNote(true));
    expect(selfNote(false)).toBe('DA 역할이 있지만 <b>자기 승인이 비허용</b>으로 설정돼 있어, 이 문서는 다른 DA가 승인합니다.');
    expect(finalStep(true)).toEqual({ name: '최종 승인', cap: '기관 담당자 · 기관 설정 사용 중', skip: false });
    expect(finalStep(false)).toEqual({ name: '최종 승인 없음', cap: 'DA 승인으로 완료(기관 설정)', skip: true });
  });
});

describe('바구니 · 실패 문구', () => {
  const items: DictBatchItem[] = [
    { key: 'r2', kind: 'term', op: 'add', name: '산출물승인일자', abbr: 'DLVRBL_APRV_YMD', dom: '연월일C8', desc: '승인 날짜', parts: ['산출물', '승인', '일자'], rows: [2] },
    { key: 'r3', kind: 'term', op: 'change', id: 'T-0425', ver: 2, name: '산출물제출자명', dom: '명V100', desc: '새 설명', rows: [3] },
    { key: 'r10', kind: 'term', op: 'retire', id: 'T-0410', ver: 1, name: '산출물ID', why: '안 씀', rows: [10] },
  ];
  it('결재 항목 → 바구니 행(출처 ‘엑셀 {파일} · {ID} {행}행’) — 변경은 현재 값 → 파일 값', () => {
    const byRow = new Map<number, DictBatchRow>([[3, rowOf({ n: 2, st: 'chg', old: { desc: '옛 설명', dom: '명V100' }, values: { name: '산출물제출자명', dom: '명V100', desc: '새 설명' } })]]);
    const out = basketRows('term', items, byRow, '용어.xlsx', 'UP-2026-0007');
    expect(out[0]).toMatchObject({ kind: 'term', op: 'add', name: '산출물승인일자', abbr: 'DLVRBL_APRV_YMD', dom: '연월일C8', parts: ['산출물', '승인', '일자'], vals: { desc: '승인 날짜' }, from: '엑셀 용어.xlsx · UP-2026-0007 2행' });
    expect(out[1]).toMatchObject({ op: 'change', id: 'T-0425', ver: 2, chg: { 설명: ['옛 설명', '새 설명'] } });
    expect(out[2]).toMatchObject({ op: 'retire', id: 'T-0410', why: '안 씀' });
    expect(basketToast(2, 1)).toBe('바구니에 2건 담음(중복 1건 제외)');
  });
  it('[TP3106-04] 코드값 — 신규 · 기존 코드 그룹 모두 코드값 · 순번을 구조화해 담고, 신청 본문(afterOf)의 values로 간다', () => {
    const code: DictBatchItem[] = [
      { key: 'g1', kind: 'code', op: 'add', name: '결재상태코드', dom: '코드C2', desc: '결재 상태', vals: [{ v: '01', nm: '작성', ord: 1 }, { v: '02', nm: '승인', ord: 2 }], rows: [2, 3] },
      { key: 'g2', kind: 'code', op: 'change', id: 'C-O001', ver: 3, name: '성별코드', vals: [{ v: 'F', nm: '여', ord: 2 }, { v: 'M', nm: '남', ord: 1 }], rows: [4, 5] },
    ];
    const out = basketRows('code', code, new Map(), '코드.xlsx', 'UP-2026-0009');
    expect(out[0]).toMatchObject({ op: 'add', codeVals: [{ value: '01', meaning: '작성', sort: 1 }, { value: '02', meaning: '승인', sort: 2 }] });
    expect(out[1]).toMatchObject({ op: 'change', id: 'C-O001', ver: 3, codeVals: [{ value: 'F', meaning: '여', sort: 2 }, { value: 'M', meaning: '남', sort: 1 }] });
    expect(Object.keys(out[1]!.chg ?? {})).toEqual(['코드값']);
    expect(afterOf(out[0]!)?.values).toEqual([{ value: '01', meaning: '작성', sort: 1 }, { value: '02', meaning: '승인', sort: 2 }]);
    expect(afterOf(out[1]!)?.values).toEqual([{ value: 'F', meaning: '여', sort: 2 }, { value: 'M', meaning: '남', sort: 1 }]);
  });
  it('[TP3106-R1-01] 같은 코드 그룹 변경을 두 번 담음 — 신청 본문의 chg · codeVals · 순번이 최신 값(DX-16 addRows 최신 우선)', () => {
    const g = (vals: DictBatchItem['vals']): DictBatchItem[] => [{ key: 'g2', kind: 'code', op: 'change', id: 'C-O001', ver: 3, name: '성별코드', vals, rows: [4, 5] }];
    const first = basketRows('code', g([{ v: 'F', nm: '여', ord: 2 }, { v: 'M', nm: '남', ord: 1 }]), new Map(), '코드.xlsx', 'UP-2026-0009');
    const next = basketRows('code', g([{ v: 'F', nm: '여성', ord: 1 }, { v: 'M', nm: '남성', ord: 2 }, { v: 'X', nm: '기타', ord: 3 }]), new Map(), '코드.xlsx', 'UP-2026-0010');
    const b1 = addRows({ items: [], reason: '', dupWhy: '', at: '' }, first).basket;
    const r = addRows(b1, next);
    expect(r.merged).toBe(1);
    const row = r.basket.items[0]!;
    expect(row.chg).toEqual(next[0]!.chg);
    expect(row.codeVals).toEqual([{ value: 'F', meaning: '여성', sort: 1 }, { value: 'M', meaning: '남성', sort: 2 }, { value: 'X', meaning: '기타', sort: 3 }]);
    expect(afterOf(row)?.values).toEqual([{ value: 'F', meaning: '여성', sort: 1 }, { value: 'M', meaning: '남성', sort: 2 }, { value: 'X', meaning: '기타', sort: 3 }]);
    // 앞에 코드값 없이 담긴 같은 그룹(사전 화면 변경)에 엑셀 변경을 담으면 코드값을 빠뜨리지 않는다
    const plain = { key: 'p', kind: 'code' as const, op: 'change' as const, id: 'C-O001', ver: 3, name: '성별코드', chg: { 설명: ['옛', '새'] as const } };
    const r2 = addRows({ items: [plain], reason: '', dupWhy: '', at: '' }, next).basket.items[0]!;
    expect(r2.chg).toMatchObject({ 설명: ['옛', '새'], 코드값: next[0]!.chg!['코드값'] });
    expect(afterOf(r2)?.values).toHaveLength(3);
    // 뒤 변경에 코드값이 없으면 앞 코드값을 그대로 둔다
    const r3 = addRows(b1, [{ ...plain, key: 'q' }]).basket.items[0]!;
    expect(r3.codeVals).toEqual(first[0]!.codeVals);
  });
  it('기준 바뀜(409 DICT_BATCH_CHANGED) · 다른 탭 변경 문구', () => {
    expect(changedToast({ what: 'policy', from: 3, to: 4 })).toBe('검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요');
    expect(changedToast({ what: 'dict' })).toBe('검증한 뒤 사전이 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요');
    expect(tabChangedToast('UP-2026-0007', '신청됨')).toBe('UP-2026-0007가 다른 탭에서 바뀌었습니다(신청됨) — 이 탭의 내용은 저장하지 않았습니다. 새로고침하세요');
    expect(staleBanner({ what: 'policy', msg: '검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다 — …' })).toBe(
      '<b>다시 검증하세요</b> — 이 묶음을 검증한 뒤 검수 기준이 v3 → v4로 바뀌었습니다. 화면에서 고친 값은 그대로 두고 현재 기준으로 다시 검증합니다.',
    );
    expect(staleBanner({ what: 'dict', msg: '…' })).toContain('이 묶음을 검증한 뒤 사전이 바뀌었습니다.');
  });
});

describe('들어온 길 배너 · 조회 전용 이유', () => {
  const doc = (step: DictBatch['docs'][number]['step']) => ({ id: 'REQ-2026-0031', step, title: 't', part: 0, n: 12, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } });
  const b = (o: Partial<DictBatch> = {}) => batchOf({ status: 'ready', state: '임시 저장', ...o });
  it('찾을 수 없음 · 예시', () => {
    const m = entryBanner({ kind: 'missing', id: 'UP-9999-0001' }, false)!;
    expect(m.tone).toBe('danger');
    expect(m.html).toBe('<b>UP-9999-0001</b> 업로드를 찾을 수 없거나 열람 권한이 없습니다. 새 업로드는 1단계부터 시작하세요 — 이 화면은 아무것도 저장하지 않습니다.');
    expect(m.links).toEqual(['uploads', 'new']);
    expect(entryBanner({ kind: 'demo' }, false)!.html).toBe('<b>예시 화면</b> — 주소로 바로 연 결과 화면이라 저장하지 않습니다. 실제 작업은 1단계부터 하세요.');
    expect(entryBanner({ kind: 'new' }, false)).toBeNull();
  });
  it('이어서 작업 — 내 임시 저장 · 보완 · 신청됨(조회 전용 + 다음 단계) · 다른 사람 것', () => {
    const mine: Entry = { kind: 'resume', b: b(), mine: true };
    expect(entryBanner(mine, false)!.html).toBe('<b>UP-2026-0007 · 요구사항관리_용어_2차.xlsx</b> 이어서 작업');
    const back = entryBanner({ kind: 'resume', b: b({ docs: [doc('rejected')] }), mine: true }, false)!;
    expect(back.tone).toBe('warning');
    expect(back.html).toBe('<b>UP-2026-0007 · 요구사항관리_용어_2차.xlsx</b> 이어서 작업 — REQ-2026-0031 반려됨: 보완해서 다시 신청하면 <b>새 신청번호</b>가 만들어집니다');
    const frozen = entryBanner({ kind: 'resume', b: b({ status: 'submitted', state: '신청됨', docs: [doc('da')] }), mine: true }, true)!;
    expect(frozen.html).toBe('<b>UP-2026-0007 · 요구사항관리_용어_2차.xlsx</b> — REQ-2026-0031 DA 승인. <b>신청된 묶음은 조회 전용</b>입니다(결재 문서 내용을 바꾸지 않음). 보완하려면 반려·회수 뒤에 다시 여세요.');
    expect(frozen.model).toBe('사전이 준비되면(승인 뒤) 모델을 가져오세요.');
    expect(entryBanner({ kind: 'resume', b: b({ status: 'submitted', state: '반영됨', docs: [doc('done')] }), mine: true }, true)!.model).toBe('사전이 준비됐습니다 — 이제 모델을 가져오세요.');
    expect(entryBanner({ kind: 'resume', b: b({ status: 'submitted', docs: [doc('done')] }), mine: true }, false)!.model).toBeNull();
    expect(entryBanner({ kind: 'resume', b: b({ byName: '김모델' }), mine: false }, false)!.html).toBe('<b>UP-2026-0007</b> — 김모델이 올린 묶음이라 열람만 할 수 있습니다.');
  });
  it('반영본 확인 — 반영 전 · 왕복 완료 기록 · 비교할 행 없음', () => {
    expect(entryBanner({ kind: 'verify', b: b({ docs: [doc('da')] }) }, false)!.html).toBe('<b>UP-2026-0007</b>는 아직 반영 완료된 묶음이 아닙니다(DA 승인) — 반영본 확인은 최종 승인 뒤에 할 수 있습니다.');
    expect(entryBanner({ kind: 'verify', b: b() }, false)!.html).toContain('(신청 없음)');
    const ok = entryBanner({ kind: 'verify', b: b({ docs: [doc('done')], roundTripAt: '2026-11-20T00:00:00Z' }) }, true)!;
    // 수정 1(09) — 지난 기록은 시각으로만
    expect(ok.tone).toBe('info');
    expect(ok.html).toBe('<b>UP-2026-0007</b> — 지난 확인 2026-11-20 09:00에 왕복 완료로 기록했습니다. 지금 사전과 같은지는 이 묶음을 올린 사람이 다시 확인합니다.');
    expect(ok.model).toBe('사전이 준비됐습니다 — 이제 모델을 가져오세요.');
    expect(entryBanner({ kind: 'verify', b: b({ docs: [doc('done')] }), v: { st: 'none' } }, false)!.html).toBe('<b>UP-2026-0007</b> — 연결 신청 REQ-2026-0031에 제출 행 상세가 없어 행 단위로 비교할 수 없습니다. 왕복 완료로 기록하지 않습니다.');
  });
  it('[BH-excel-import-131] 반영본 확인 — 서버가 견준 결과(T-P3-903): 모두 동일 · 다름 · 확인 중 · 실패 · 올린 사람만', () => {
    const at = (v: unknown, o = {}) => entryBanner({ kind: 'verify', b: b({ docs: [doc('done')], ...o }), v } as never, true)!;
    const res = (total: number, diff: number, rows: unknown[] = []) => ({ st: 'ok', r: { total, diff, rows, batch: { roundTripAt: diff ? null : '2026-12-11T00:00:00Z' } } });
    const same = at(res(7, 0));
    expect(same.tone).toBe('success');
    expect(same.html).toBe('<b>반영본 재업로드 확인</b> — UP-2026-0007의 반영본(REQ-2026-0031 반영 7행)을 현재 사전과 칸 단위로 비교했습니다. <b>7행 모두 동일 → 왕복 완료.</b>');
    // 예전에 왕복 완료였어도 지금 다르면 다르다고 한다
    const diff = at(res(7, 1, [{ n: 3, r: 4, name: '고객번호', why: '반영본과 다름 — 도메인명: 반영본 번호V20 · 현재 번호V10' }]), { roundTripAt: '2026-11-20T00:00:00Z' });
    expect(diff.tone).toBe('warning');
    expect(diff.html).toContain('<b>1행이 현재 사전과 다릅니다</b> — 반영 뒤 사전이 다시 바뀌었습니다. 왕복 완료로 기록하지 않습니다. 최신 편집용 엑셀을 다시 내려받으세요.'); // [BH-excel-import-132] 목업 excel-import.html 519
    expect(diff.rows).toEqual(['4행 고객번호 — 반영본과 다름 — 도메인명: 반영본 번호V20 · 현재 번호V10']);
    // F-1218 — 볼 수 없어 뺀 행이 있으면(partial) 이미 왕복 완료로 적힌 묶음이라도 보이는 행만 견줬다고 말한다
    const part = (total: number, d: number) => ({ st: 'ok', r: { total, diff: d, rows: [], partial: true, batch: { roundTripAt: '2026-12-11T00:00:00Z' } } });
    expect(at(part(1, 0))).toMatchObject({ tone: 'warning', html: expect.stringContaining('볼 수 없는 행은 빼고 견줬습니다') });
    expect(at(part(1, 0)).html).not.toContain('모두 동일');
    expect(at(part(1, 0)).html).not.toContain('왕복 완료로 기록하지 않았습니다');
    expect(at(part(2, 1)).html).toContain('볼 수 없는 행은 빼고 견줬습니다');
    expect(diff.html).not.toContain('볼 수 없는 행');
    // F-1241(TP3052-04) — 같은 키 재생: partial 없이 모두 같은데 왕복 완료 기록이 없으면 앞선 확인을 다시 보인 것 — ‘볼 수 없는 행은 빼고’라고 하지 않는다
    const replay = at({ st: 'ok', r: { total: 3, diff: 0, rows: [], batch: { roundTripAt: null } } });
    expect(replay.tone).toBe('warning');
    expect(replay.html).toContain('견준 3행은 모두 같지만 <b>왕복 완료로 기록하지 않았습니다</b>');
    expect(replay.html).not.toContain('볼 수 없는 행');
    expect(replay.html).toContain('앞선 확인 결과를 다시 보였습니다 — 화면을 다시 열어 다시 확인하세요.');
    const none = (partial: boolean) => at({ st: 'none', partial }).html;
    expect(none(true)).toContain('볼 수 있는 행이 없어');
    expect(none(false)).toContain('제출 행 상세가 없어');
    expect(at({ st: 'wait' })).toMatchObject({ tone: 'info', html: expect.stringContaining('견주는 중') });
    expect(at({ st: 'fail', text: '확인하지 못했습니다' })).toMatchObject({ tone: 'danger', html: expect.stringContaining('확인하지 못했습니다') });
    expect(at({ st: 'fail', text: 'x' }, { roundTripAt: '2026-11-20T00:00:00Z' }).tone).toBe('danger');
    expect(at(undefined)).toMatchObject({ tone: 'info', html: expect.stringContaining('올린 사람') });
  });
  it('조회 전용 이유 — 찾을 수 없음 · 예시 · 신청됨 · 다른 사람 것 · 권한 없음', () => {
    expect(roReasonOf({ kind: 'missing', id: 'x' }, true)).toBe('찾을 수 없는 업로드');
    expect(roReasonOf({ kind: 'demo' }, true)).toBe('예시 화면이라 저장하지 않습니다');
    expect(roReasonOf({ kind: 'verify', b: b() }, true)).toBe('예시 화면이라 저장하지 않습니다');
    expect(roReasonOf({ kind: 'resume', b: b({ status: 'submitted', docs: [doc('final')] }), mine: true }, true)).toBe('신청된 묶음은 조회 전용입니다');
    expect(roReasonOf({ kind: 'resume', b: b(), mine: false }, true)).toBe('다른 사람이 올린 묶음이라 열람만 할 수 있습니다');
    expect(roReasonOf({ kind: 'resume', b: b(), mine: true }, true)).toBe('');
    expect(roReasonOf({ kind: 'new' }, false)).toBe(RO_REASON);
  });
});
