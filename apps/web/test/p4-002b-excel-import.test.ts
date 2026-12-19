// T-P4-002b 사전 엑셀 일괄 화면 — 101 계약 구현(설명에 덧붙이기 · 항목 ID 단추 · 재검사 막힘 토스트). 기준: 목업 excel-import.html 441 · 681 ~ 697 · 1015 ~ 1026줄
import { describe, expect, it } from 'vitest';
import { DICT_BATCH_DESC_APPEND, DICT_BATCH_HEADER_SPECS, dictBatchRecheckToast } from '@neodb/domain';
import { abbrAfterEdit, dictAbbrMark, dictDomainSnap, dictUndoRestores, mapHeaders, pickRow, type HeaderSpec } from '@neodb/rules';
import { DESC_APPEND_LABEL, appendable, mapNote, mapRows, mappingOverrides } from '../src/pages/excel-import/excelRules';
import { idAction, idDoneToast, inverseEdit } from '../src/pages/excel-import/review';
import { isRecheckBlocked } from '../src/pages/excel-import/submitRules';
import type { DictBatchRow, HeaderMap } from '../src/pages/excel-import/types';

const spec = DICT_BATCH_HEADER_SPECS.word as unknown as HeaderSpec;
const H = ['단어명', '영문약어', '영문명', '단어설명', '형식단어여부', '비고'];
const lite = (ov: Record<number, string | null> = {}): HeaderMap => {
  const m = mapHeaders(H, spec, ov);
  return { columns: m.columns, missing: m.missing, req: m.req, legacy: m.legacy };
};
const row = (o: Partial<DictBatchRow> & { n: number }): DictBatchRow => ({ r: o.n + 1, itemId: null, itemVer: null, values: {}, st: 'new', rule: null, bad: null, why: '', doc: null, warn: null,
  probs: null, word: null, old: null, three: null, cands: null, pick: null, choice: null, unuseWhy: null, fixed: null, ...o });

describe('[BH-excel-import-033][F-1315] 열 매핑 ‘설명에 덧붙이기’', () => {
  it('[BH-excel-import-033] 선택지 — 설명 칸이 있는 양식만(코드값 없음), 값은 @desc+', () => {
    expect(DESC_APPEND_LABEL).toBe('설명에 덧붙이기');
    expect(appendable('word')).toBe(true);
    expect(appendable('term')).toBe(true);
    expect(appendable('domain')).toBe(true);
    expect(appendable('code')).toBe(false);
  });
  it('[BH-excel-import-033] 서버가 append로 돌려준 열은 전체 매핑에 @desc+로 남고, 두 열을 함께 덧붙일 수 있다', () => {
    const server = lite({ 4: DICT_BATCH_DESC_APPEND });
    expect(mappingOverrides('word', server, {})).toEqual({ 4: DICT_BATCH_DESC_APPEND });
    const ov = mappingOverrides('word', server, { 5: DICT_BATCH_DESC_APPEND });
    expect(ov).toEqual({ 4: DICT_BATCH_DESC_APPEND, 5: DICT_BATCH_DESC_APPEND });
    expect(pickRow(['완화', 'MTGT', 'mitigation', '위험을 줄임', 'N', '2차'], mapHeaders(H, spec, ov)).desc).toBe('위험을 줄임\n형식단어여부: N\n비고: 2차');
    // (가져오지 않음)으로 되돌리면 그 열은 빠진다
    expect(mappingOverrides('word', server, { 4: null })).toEqual({ 4: null });
  });
  it('[BH-excel-import-033] 덧붙이는 열은 ‘확인 필요’ 고를 수 있는 열 — 요약은 가져오지 않는 열과 덧붙이는 열을 나눠 말한다', () => {
    const rows = mapRows('word', lite({ 4: DICT_BATCH_DESC_APPEND }), {});
    expect(rows.slice(4).map((r) => [r.header, r.badge, r.pick])).toEqual([['형식단어여부', '확인 필요', true], ['비고', '확인 필요', true]]);
    const picked = rows.map((r) => ({ ...r, picked: r.index === 4 ? DICT_BATCH_DESC_APPEND : null }));
    expect(mapNote('word', picked)).toEqual({ badge: '확인 필요 2', text: '비고 열은 가져오지 않음으로 둡니다 · 형식단어여부 열은 설명에 덧붙입니다' });
    expect(mapNote('word', rows.map((r) => ({ ...r, picked: null })))).toEqual({ badge: '확인 필요 2', text: '형식단어여부 · 비고 열은 가져오지 않음으로 둡니다' });
  });
});

describe('[BH-excel-import-087][BH-excel-import-088][F-1324] 행 상세 항목 ID 단추', () => {
  it('[BH-excel-import-087] X-DUPID 행 = [ID 지우고 새 항목으로](itemId null)', () => {
    const r = row({ n: 3, st: 'err', rule: 'X-DUPID', bad: 'id', itemId: 'W-0102' });
    expect(idAction(r)).toEqual({ id: 'as-new', label: 'ID 지우고 새 항목으로', edit: { n: 3, itemId: null } });
  });
  it('[BH-excel-import-088] 항목 ID 없는 X-NAMEDUP 행에 dupOf가 있으면 [기존 항목({dupOf}) 변경으로], 없거나 ID가 있으면 단추 없음', () => {
    expect(idAction(row({ n: 4, st: 'err', rule: 'X-NAMEDUP', dupOf: 'W-0102' }))).toEqual({ id: 'as-chg', label: '기존 항목(W-0102) 변경으로', edit: { n: 4, itemId: 'W-0102' } });
    expect(idAction(row({ n: 4, st: 'err', rule: 'X-NAMEDUP', dupOf: null }))).toBeNull();
    expect(idAction(row({ n: 4, st: 'err', rule: 'X-NAMEDUP', dupOf: 'W-1', itemId: 'W-1' }))).toBeNull();
    expect(idAction(row({ n: 4, st: 'new' }))).toBeNull();
  });
  it('[BH-excel-import-087][BH-excel-import-088] 바꾼 뒤 토스트 — 목업 afterEdit 문구', () => {
    expect(idDoneToast('as-new', row({ n: 3, st: 'new' }))).toBe('4행을 새 항목으로 바꿨습니다 — 통과 · 신규');
    expect(idDoneToast('as-new', row({ n: 3, st: 'err', why: '같은 이름' }))).toBe('4행: 새 항목으로도 신청할 수 없습니다 — 같은 이름');
    expect(idDoneToast('as-chg', row({ n: 4, st: 'chg' }))).toBe('5행을 기존 항목 변경으로 바꿨습니다 — 통과 · 변경');
    expect(idDoneToast('as-chg', row({ n: 4, st: 'same' }))).toBe('5행: 사전과 같아 신청에서 제외합니다');
    expect(idDoneToast('as-chg', row({ n: 4, st: 'err', why: '약어 겹침' }))).toBe('5행: 변경으로도 신청할 수 없습니다 — 약어 겹침');
  });
  it('[BH-excel-import-088] 되돌리기 — 기존 항목 변경으로 바꾼 행은 ID를 다시 지운다(itemId null)', () => {
    const before = row({ n: 4, st: 'err', rule: 'X-NAMEDUP', dupOf: 'W-0102', values: { name: '산출물' } });
    const after = row({ n: 4, st: 'chg', itemId: 'W-0102', values: { name: '산출물' } });
    expect(inverseEdit(before, after)).toEqual({ n: 4, itemId: null });
  });
});

describe('[BH-excel-import-123][TP4101-07] 신청 — 결재 재검사 막힘', () => {
  it('[BH-excel-import-123] 409 CONFLICT_STATE reason recheck_blocked만 재검사 막힘으로 본다', () => {
    expect(isRecheckBlocked('CONFLICT_STATE', { reason: 'recheck_blocked', count: 1, items: [], rows: [], rowCount: 0 })).toBe(true);
    expect(isRecheckBlocked('CONFLICT_STATE', { status: 'submitted' })).toBe(false);
    expect(isRecheckBlocked('DICT_BATCH_CHANGED', { reason: 'recheck_blocked' })).toBe(false);
    expect(isRecheckBlocked('CONFLICT_STATE', null)).toBe(false);
  });
  it('[TP4101-07] 토스트 건수 · 행 수는 잘린 목록이 아니라 count · rowCount', () => {
    const items = Array.from({ length: 200 }, (_, i) => ({ name: `단어${i}`, problems: ['약어 겹침'] }));
    expect(dictBatchRecheckToast({ count: 250, items, rowCount: 260 })).toBe('결재 재검사에서 막힐 항목이 250건 있습니다 — 단어0: 약어 겹침 · 단어1: 약어 겹침 · 단어2: 약어 겹침. 그 260행을 오류로 돌려 결과 검토를 열었습니다. 고친 뒤 신청하세요');
  });
});

describe('[BH-import-excel-089][F-1324] 엑셀 정의서 가져오기 ① 사전 준비도 띠', () => {
  it('[BH-import-excel-089] 목업 글자 그대로 — 단어 · 용어(기관) · 결재 중인 단어 · 용어 추가, 수는 천 단위 쉼표', async () => {
    const { readinessParts } = await import('../src/pages/import-excel/DictReadiness');
    const parts = readinessParts({ words: 3296, wordsOrg: 12, terms: 13216, termsOrg: 40, pendAdds: 2 });
    expect(parts.map((p) => p.t).join('')).toBe('사전(공통표준 + 기관): 단어 3,296(기관 12) · 용어 13,216(기관 40) · 결재 중인 단어 · 용어 추가 2');
    expect(parts.filter((p) => p.b).map((p) => p.t)).toEqual(['3,296', '13,216', '2']);
  });
});

describe('[TP4002b-R05] 되돌리기 본문은 계산 칸을 싣지 않는다(서버는 계산 칸이 든 편집을 통째로 건너뛴다 — 다시 계산한다)', () => {
  it('[TP4002b-R05] 도메인 분류를 바꾼 뒤 되돌리기 — 도메인명(계산 칸)은 빼고 분류 · 영문약어명 앞 값만', () => {
    const before = row({ n: 0, values: { dg: '명', type: 'V', len: '91', name: '명V91', abbr: 'NM_V91' } });
    const after = row({ n: 0, values: { dg: '수량', type: 'V', len: '91', name: '수량V91', abbr: 'QTY_V91' } });
    expect(inverseEdit(before, after, 'domain')).toEqual({ n: 0, values: { dg: '명', abbr: 'NM_V91' } });
  });
  it('[TP4002b-R05] 용어 이름을 고친 뒤 되돌리기 — 약어(계산 칸)는 빼고 이름 앞 값만', () => {
    const before = row({ n: 1, values: { name: '고객명', abbr: 'CUST_NM' } });
    const after = row({ n: 1, values: { name: '고객번호', abbr: 'CUST_NO' } });
    expect(inverseEdit(before, after, 'term')).toEqual({ n: 1, values: { name: '고객명' } });
  });
});

describe('[F-1390] 되돌리기 본문 — 이름 다시 계산 제안 적용 · ID 지우고 새 항목으로(T-P4-002c · 목업 excel-import.html 690 · 723)', () => {
  it('[F-1390][BH-excel-import-086] 도메인 수정 제안 적용(구성 칸 그대로 · 이름만 다시 계산) — 앞 도메인명 · 영문약어명을 싣는다', () => {
    const before = row({ n: 4, r: 5, st: 'err', rule: 'D-NAMERULE', values: { dg: '수량', type: 'N', len: '5', name: '건수N5', abbr: 'CNT_N5' } });
    const after = row({ n: 4, r: 5, st: 'new', values: { dg: '수량', type: 'N', len: '5', name: '수량N5', abbr: 'QTY_N5' } });
    expect(inverseEdit(before, after, 'domain')).toEqual({ n: 4, values: { name: '건수N5', abbr: 'CNT_N5' } });
    // 용어 약어(계산 칸)는 그대로 싣지 않는다
    expect(inverseEdit(row({ n: 1, values: { name: '고객명', abbr: 'CUST_NM' } }), row({ n: 1, values: { name: '고객명', abbr: 'CUST_NAME' } }), 'term')).toBeNull();
  });
  it('[TP4002c-03][F-1390] 적힌 이름(계산 값과 다름 — 건수N5 · CNT_N5)인 행의 구성 칸 편집(길이 5→6) 되돌리기 — 길이와 함께 앞 도메인명 · 영문약어명을 싣는다', () => {
    const before = row({ n: 4, r: 5, st: 'err', rule: 'D-NAMERULE', values: { dg: '수량', type: 'N', len: '5', name: '건수N5', abbr: 'CNT_N5' } });
    const after = row({ n: 4, r: 5, st: 'new', values: { dg: '수량', type: 'N', len: '6', name: '수량N6', abbr: 'QTY_N6' } });
    expect(inverseEdit(before, after, 'domain')).toEqual({ n: 4, values: { len: '5', name: '건수N5', abbr: 'CNT_N5' } });
    // 앞 이름이 계산 값과 같으면 이름은 싣지 않는다(서버가 구성 칸으로 다시 계산 — TP4002b-R05)
    const b2 = row({ n: 4, values: { dg: '수량', type: 'N', len: '5', name: '수량N5', abbr: 'QTY_N5' } });
    expect(inverseEdit(b2, after, 'domain')).toEqual({ n: 4, values: { len: '5', abbr: 'QTY_N5' } });
  });
  it('[TP4002c-R02][F-1390] 되살린 이름(건수N5 · 분류 수량)의 분류를 건수로 바꿔 표시 이름이 그대로여도 — 분류와 함께 앞 도메인명을 싣는다(이름 유지 상태 복원)', () => {
    const before = row({ n: 4, r: 5, st: 'err', rule: 'D-NAMERULE', values: { dg: '수량', type: 'N', len: '5', name: '건수N5', abbr: 'CNT_N5' } });
    const after = row({ n: 4, r: 5, st: 'new', values: { dg: '건수', type: 'N', len: '5', name: '건수N5', abbr: 'CNT_N5' } });
    expect(inverseEdit(before, after, 'domain')).toEqual({ n: 4, values: { dg: '수량', name: '건수N5' } });
    // 앞 이름이 계산 값과 같은 행의 구성 칸 편집은 이름을 싣지 않는다(이름이 같아도)
    const b2 = row({ n: 4, values: { dg: '수량', type: 'N', len: '5', name: '수량N5', abbr: 'QTY_N5' } });
    expect(inverseEdit(b2, { ...b2, values: { ...b2.values, desc: '설명' } }, 'domain')).toEqual({ n: 4, values: { desc: '' } });
  });
  // 결재 대기가 된 행의 화면 되돌리기 본문이 서버 기록 칸의 편집 전 상태 덩어리와 정확히 같은가(TP4002c-R04 — 서버는 dictUndoRestores로 판정)
  it.each([
    ['이름 다시 계산(제안 적용)', { dg: '수량', type: 'N', len: '5', name: '건수N5', abbr: 'CNT_N5' }, true, { dg: '수량', type: 'N', len: '5', name: '수량N5', abbr: 'QTY_N5' }],
    ['분류 편집(건수 → 수량)', { dg: '건수', type: 'N', len: '7', name: '건수N7', abbr: 'CNT_N7' }, false, { dg: '수량', type: 'N', len: '7', name: '수량N7', abbr: 'QTY_N7' }],
    ['길이 편집(5 → 6, 적힌 이름 건수N5)', { dg: '수량', type: 'N', len: '5', name: '건수N5', abbr: 'CNT_N5' }, true, { dg: '수량', type: 'N', len: '6', name: '수량N6', abbr: 'QTY_N6' }],
  ] as const)('[TP4002c-R04] %s로 결재 대기 — 되돌리기 본문이 편집 전 상태 덩어리와 같다(설명을 섞으면 다르다)', (_w, b, keep, a) => {
    const before = row({ n: 4, st: keep ? 'err' : 'new', rule: keep ? 'D-NAMERULE' : null, values: { ...b } });
    const after = row({ n: 4, st: 'waitSame', values: { ...a } });
    const rec = abbrAfterEdit({ abbr: b.abbr, mark: dictAbbrMark(null) }, { undo: false, rec: true, prevName: b.name, prevKeep: keep, prevSnap: dictDomainSnap(b, keep) });
    const top = rec.mark.prev.at(-1);
    const body = inverseEdit(before, after, 'domain')!;
    expect(dictUndoRestores(top, after.values, body.values!)).toBe(true);
    expect(dictUndoRestores(top, after.values, { ...body.values!, desc: '다른 설명' })).toBe(false);
  });
  it('[F-1390][BH-excel-import-087] ID 지우고 새 항목으로 바꾼 행 — 원래 ID(보정 기록 id)를 다시 붙인다, 코드값 · 보정 기록에 없는 ID는 싣지 않는다', () => {
    const before = row({ n: 4, st: 'err', rule: 'X-DUPID', itemId: 'W-0102', itemVer: 1, values: { name: '산출물' } });
    const after = row({ n: 4, st: 'err', rule: 'X-NAMEDUP', dupOf: 'W-0102', itemId: null, fixed: { id: 'W-0102' } as DictBatchRow['fixed'], values: { name: '산출물' } });
    expect(inverseEdit(before, after, 'word')).toEqual({ n: 4, itemId: 'W-0102' });
    expect(inverseEdit(before, { ...after, fixed: null }, 'word')).toBeNull();
    expect(inverseEdit(before, after, 'code')).toBeNull();
  });
});
