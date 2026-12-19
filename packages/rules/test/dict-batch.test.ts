import { describe, expect, it } from 'vitest';
import {
  DICT_BATCH_CMP, DICT_BATCH_HEADER_SPECS, DICT_BATCH_HELD_STATES, DICT_BATCH_RULES, DICT_BATCH_FILE_RULES, DICT_ROW_STATES, defaultCheckPolicy, emptyDictBatchCounts,
  type CheckDictEntry,
} from '@neodb/domain';
import {
  DICT_BATCH_CMP_R, DICT_BATCH_FILE_RULES_R, DICT_BATCH_HELD_R, DICT_ROW_STATES_R, checkItem, classifyDictRow, decompSummary, classifyDictRows, decomposeCandidates, dictBatchCounts, dictBatchDocSub,
  dictBatchItems, dictBatchPlan, dictBatchRuleOf, dictRowRuleField, domainLen, domainNameOf, mapHeaders, packThree, pairDictRow, pickRow, resumeMerged, threeWay, unpackThree,
  type DictBatchCtx, type DictRowInput,
} from '@neodb/rules';

/**
 * T-P3-101 사전 엑셀 일괄 판정(rules) — 목업 excel-import.html rejudge(343줄) · judgeCode(332줄) · plan(944줄) · buildItems(916줄).
 * 판정은 결재 재검사와 같은 checkItem을 거친다(07 E3 ‘판정’ · 설계 §13.4).
 */
const W = (id: string, name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
const DICT: CheckDictEntry[] = [
  W('W-1', '산출물', 'DLVRBL'), W('W-2', '승인', 'APRV'), W('W-3', '일자', 'YMD', { isFormat: true }), W('W-4', '검사', 'INSP'), W('W-5', '결과', 'RSLT'),
  W('W-6', '의견', 'OPNN'), W('W-7', '내용', 'CN', { isFormat: true }), W('W-8', '검', 'GM'), W('W-9', '사결과', 'SRSLT'), W('W-10', '제출자', 'SBMTR'),
  W('W-11', '명', 'NM', { isFormat: true }), W('W-12', '금액', 'AMT', { isFormat: true }),
  { id: 'D-1', kind: 'domain', name: '연월일C8', abbr: '', ver: 1, status: 'active' },
  { id: 'D-2', kind: 'domain', name: '내용V1000', abbr: '', ver: 1, status: 'active' },
  { id: 'D-3', kind: 'domain', name: '명V100', abbr: '', ver: 1, status: 'active' },
  { id: 'T-0425', kind: 'term', name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', ver: 2, status: 'active' },
];
const CTX: DictBatchCtx = {
  dict: DICT,
  policy: defaultCheckPolicy(),
  classes: [{ name: '연월일', fw: '일자', group: 'G1', active: true }, { name: '내용', fw: '내용', group: 'G2', active: true }, { name: '명', fw: '명', group: 'G2', active: true }, { name: '금액', fw: '금액', group: 'G3', active: true }],
  groups: [{ id: 'G1', name: '날짜', active: true }, { id: 'G2', name: '문자', active: true }, { id: 'G3', name: '숫자', active: true }],
  types: [{ ab: 'C', n: '문자(고정)', arg: 'n', active: true, scope: '공통' }, { ab: 'V', n: '문자(가변)', arg: 'n', active: true, scope: '공통' }, { ab: 'N', n: '숫자', arg: 'p,s', active: true, scope: '공통' }],
  open: [],
};
const term = (n: number, v: Partial<DictRowInput['values']>, o: Partial<DictRowInput> = {}): DictRowInput => ({ kind: 'term', n, r: n + 1, values: { name: '', dom: '', desc: '', ...v }, ...o });

describe('domain 값 목록과 같다(worktree 접합 때문에 rules가 따로 둔 사본)', () => {
  it('[ST-R04] 분류 · 보류 · 파일 규칙 · 비교 칸', () => {
    expect(DICT_ROW_STATES_R).toEqual(DICT_ROW_STATES);
    expect(DICT_BATCH_HELD_R).toEqual(DICT_BATCH_HELD_STATES);
    expect(DICT_BATCH_FILE_RULES_R).toEqual(DICT_BATCH_FILE_RULES);
    expect(DICT_BATCH_CMP_R).toEqual(DICT_BATCH_CMP);
  });
});

describe('헤더 매핑 공용(T-P2-301 mapHeaders 재사용)', () => {
  it('[MD-08] 구 양식 별칭 · 숨김 열로 용어 파일을 읽는다(목업 KC.용어.map)', () => {
    const m = mapHeaders(['용어명', '표준도메인', '용어설명', '영문약어', '항목ID', '버전', '기준본', '담당자'], DICT_BATCH_HEADER_SPECS.term);
    expect(m.missing).toEqual([]);
    expect(m.req).toBe('2/2');
    expect(m.columns.map((c) => c.key)).toEqual(['name', 'dom', 'desc', 'abbr', '_id', '_ver', '_bl', null]);
    expect(pickRow(['산출물제출일자', '연월일C8', ' 제출한 날짜 ', 'X', 'T-0412', '2', 'BL-20261116-0905', '김모델'], m)).toEqual({ name: '산출물제출일자', dom: '연월일C8', desc: '제출한 날짜', abbr: 'X', _id: 'T-0412', _ver: '2', _bl: 'BL-20261116-0905' });
  });
  it('[MD-38] 필수 열이 없으면 missing — 단어명 없는 단어 파일(목업 UP-2026-0005 머리글 오류)', () => {
    expect(mapHeaders(['영문약어', '영문명'], DICT_BATCH_HEADER_SPECS.word).missing).toEqual(['name']);
  });
  it('[MD-38] 도메인 길이 · 소수점 두 열은 18,2로 합치고 도메인명은 분류+타입+길이', () => {
    expect(domainLen('18', '2')).toBe('18,2');
    expect(domainLen('8', '')).toBe('8');
    expect(domainNameOf({ dg: '금액', type: 'N', len: '18', scale: '2' })).toBe('금액N18,2');
    const base = defaultCheckPolicy(), under = { ...base, naming: { ...base.naming, scaleSep: '_' as const } };
    expect([domainNameOf({ dg: '금액', type: 'N', len: '18', scale: '2' }, base), domainNameOf({ dg: '금액', type: 'N', len: '18', scale: '2' }, under), domainNameOf({ dg: '금액', type: 'N', len: '18' }, under)]).toEqual(['금액N18,2', '금액N18_2', '금액N18']);
    // 판정 — 새 행은 정책의 기호로, 쉼표로 만든 있는 항목은 이름을 바꾸지 않는다
    const values = { dg: '금액', type: 'N', len: '18', scale: '2' };
    const row: DictRowInput = { n: 1, r: 2, kind: 'domain', values };
    const cur = { id: 'D-9', ver: 1, values: { ...values, name: '금액N18,2' } };
    const nameOf = (x: DictRowInput, policy?: typeof under) => classifyDictRow(x, { dict: [], ...(policy ? { policy } : {}) }).values.name;
    expect([nameOf(row), nameOf(row, under), nameOf({ ...row, itemId: 'D-9', cur }, under)]).toEqual(['금액N18,2', '금액N18_2', '금액N18,2']);
  });
  it('[MD-38] F-1140 자릿수 구분자 _ 정책으로 만든 이름은 쉼표 정책으로 되돌린 뒤 다시 검증해도 이름 변경이 아니다 — 실제로 다른 이름이면 여전히 변경', () => {
    const base = defaultCheckPolicy(), under = { ...base, naming: { ...base.naming, scaleSep: '_' as const } };
    const values = { dg: '금액', type: 'N', len: '15', scale: '2' };
    const row: DictRowInput = { n: 1, r: 2, kind: 'domain', values };
    const nameOf = (x: DictRowInput, policy: typeof base) => classifyDictRow(x, { dict: [], policy }).values.name;
    // '_' 정책에서 만든 항목(금액N15_2) → 정책을 쉼표로 되돌림 → 다시 검증: 이름 그대로
    const made = { id: 'D-15', ver: 1, values: { ...values, name: '금액N15_2' } };
    expect(nameOf({ ...row, itemId: 'D-15', cur: made }, base)).toBe('금액N15_2');
    expect(nameOf({ ...row, itemId: 'D-15', cur: made }, under)).toBe('금액N15_2');
    // 실제로 다른 이름(길이가 바뀜)이면 지금 정책 기호로 새 이름 — 이름 변경
    const other = { id: 'D-16', ver: 1, values: { ...values, len: '13', name: '금액N13_2' } };
    expect(nameOf({ ...row, itemId: 'D-16', cur: other }, base)).toBe('금액N15,2');
    expect(nameOf({ ...row, itemId: 'D-16', cur: other }, under)).toBe('금액N15_2');
  });
});

describe('규칙 ID(목업 RULE_OF · RULE_FIELD)', () => {
  it('[MD-38] 공용 검사 문구 → 규칙 ID', () => {
    expect(dictBatchRuleOf("도메인 '연월일C9'이 사전에 없음")).toBe('D-NOTFOUND');
    expect(dictBatchRuleOf('미등록 단어: 검수 — 단어를 같이 작성하세요')).toBe('T-UNKWORD');
    expect(dictBatchRuleOf('같은 이름이 사전에 있음(T-0425) — 변경으로')).toBe('X-NAMEDUP');
    expect(dictBatchRuleOf('같이 작성 중인 행과 이름이 겹침')).toBe('X-NAMEDUP');
    expect(dictBatchRuleOf("약어 APRV를 '승인'이 씀")).toBe('W-DUPABBR');
    expect(dictBatchRuleOf('영문약어명이 비어 있음')).toBe('W-ABBRFMT');
    expect(dictBatchRuleOf('REQ-2026-0016에서 같은 이름을 신청 중')).toBe('X-NAMEDUP');
    expect(dictBatchRuleOf('알 수 없는 문구')).toBe('X-CHECK');
    for (const id of ['D-NOTFOUND', 'T-UNKWORD', 'W-DUPABBR'] as const) expect(dictRowRuleField(id)).toBe(DICT_BATCH_RULES[id].field);
  });
});

describe('행 짝짓기(07 E2 왕복 계약)', () => {
  it('[MD-08] ① 항목 ID → ② 이름 + 약어 정확 일치 → 없으면 신규', () => {
    expect(pairDictRow({ kind: 'term', itemId: 'T-0425', values: { name: '아무거나' } }, DICT)).toMatchObject({ by: 'id', entry: { id: 'T-0425' } });
    expect(pairDictRow({ kind: 'term', itemId: null, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM' } }, DICT)).toMatchObject({ by: 'nameAbbr', entry: { id: 'T-0425' } });
    expect(pairDictRow({ kind: 'word', itemId: null, values: { name: '승인', abbr: 'APRVL' } }, DICT)).toEqual({ by: null, entry: null });
    expect(pairDictRow({ kind: 'term', itemId: 'T-9999', values: { name: 'x' } }, DICT)).toEqual({ by: null, entry: null });
  });
});

describe('행 판정(classifyDictRow — 목업 rejudge)', () => {
  it('[MD-08] 신규 — 분해해 약어를 계산하고 통과하면 new', () => {
    const j = classifyDictRow(term(1, { name: '산출물승인일자', dom: '연월일C8', desc: '승인 날짜' }), CTX);
    expect(j).toMatchObject({ st: 'new', why: '신규', values: { abbr: 'DLVRBL_APRV_YMD' } });
  });

  it('[MD-08] 미등록 단어 → 오류 T-UNKWORD(이름 칸, 목업 문구)', () => {
    expect(classifyDictRow(term(1, { name: '산출물확인일자', dom: '연월일C8' }), CTX)).toMatchObject({ st: 'err', rule: 'T-UNKWORD', bad: 'name', why: '미등록 단어: 확인 — 단어부터 등록하세요' });
  });

  it('[MD-08] 사전에 없는 도메인 → 오류 D-NOTFOUND(도메인 칸)', () => {
    expect(classifyDictRow(term(1, { name: '산출물승인일자', dom: '연월일C9' }), CTX)).toMatchObject({ st: 'err', rule: 'D-NOTFOUND', bad: 'dom', why: "도메인 '연월일C9'이 사전에 없음" });
  });

  it('[MD-08] 같은 항목 · 같은 값 → 동일(제외)', () => {
    const cur = { id: 'T-0425', ver: 2, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '제출한 사람' } };
    expect(classifyDictRow(term(3, { name: '산출물제출자명', dom: '명V100', desc: '제출한 사람' }, { itemId: 'T-0425', itemVer: 2, cur }), CTX)).toMatchObject({ st: 'same', why: '바뀐 것 없음(파일 값 = 현재 사전)' });
  });

  it('[MD-08] 같은 항목 · 다른 값 → 변경(바뀐 칸의 현재 값을 old로)', () => {
    const cur = { id: 'T-0425', ver: 2, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '제출자 이름' } };
    expect(classifyDictRow(term(3, { name: '산출물제출자명', dom: '명V100', desc: '산출물을 제출한 사람의 이름' }, { itemId: 'T-0425', itemVer: 2, cur }), CTX)).toMatchObject({ st: 'chg', old: { desc: '제출자 이름' }, why: '변경' });
  });

  it('[MD-08] 버전 충돌 — 내려받은 뒤 같은 칸이 바뀌면 칸 단위 3방향(현재 값 유지 기본), 파일 값 선택이면 변경 신청(분류는 충돌 그대로 — 다시 고를 수 있다, T-P3-111)', () => {
    const cur = { id: 'T-0425', ver: 4, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '계약 수주 금액(부가세 포함)' } };
    const base = { name: '산출물제출자명', dom: '명V100', desc: '수주한 금액' };
    const row = term(9, { name: '산출물제출자명', dom: '명V100', desc: '계약 수주 금액' }, { itemId: 'T-0425', itemVer: 3, cur, base });
    expect(classifyDictRow(row, CTX)).toMatchObject({ st: 'conflict', three: [{ field: 'desc', base: '수주한 금액', cur: '계약 수주 금액(부가세 포함)', file: '계약 수주 금액' }] });
    const file = classifyDictRow({ ...row, choice: 'file' }, CTX);
    expect(file).toMatchObject({ st: 'conflict', old: { desc: '계약 수주 금액(부가세 포함)' }, three: [{ field: 'desc', file: '계약 수주 금액' }], curVer: 4 });
    // 고른 뒤 저장한 값으로 다시 판정해도 같고, 현재 값 유지로 되돌릴 수 있다(목업 670 · 698)
    expect(classifyDictRow({ ...row, values: file.values, choice: 'file' }, CTX)).toEqual(file);
    expect(classifyDictRow({ ...row, values: file.values, choice: 'keep' }, CTX)).toMatchObject({ st: 'conflict', three: file.three });
    // 신청으로 나가는 값은 변경 항목 그대로(기존 ID · 현재 버전 · 파일 값)
    const plan = (j: typeof file, choice: 'keep' | 'file') => dictBatchPlan([{ ...j, choice, pick: null, unuseWhy: null }]);
    expect(dictBatchItems('term', plan(file, 'file'))).toEqual([{ key: 'r10', kind: 'term', op: 'change', id: 'T-0425', ver: 4, name: '산출물제출자명', rows: [10], abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '계약 수주 금액' }]);
    expect(plan(file, 'keep').sub).toEqual([]);
  });

  it('[MD-08][T-P3-111] 버전 충돌에서 파일 값을 골랐는데 그 값이 규칙에 막히거나 보류여도 3방향 값은 남는다(현재 값 유지로 되돌릴 수 있게)', () => {
    const cur = { id: 'T-0425', ver: 4, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '설명' } };
    const row = term(9, { name: '산출물제출자명', dom: '없는도메인', desc: '설명' }, { itemId: 'T-0425', itemVer: 3, cur, base: { name: '산출물제출자명', dom: '내용V1000', desc: '설명' }, choice: 'file' });
    expect(classifyDictRow(row, CTX)).toMatchObject({ st: 'err', rule: 'D-NOTFOUND', three: [{ field: 'dom', cur: '명V100', file: '없는도메인' }] });
    const held = classifyDictRow({ ...row, values: { ...row.values, dom: '명V100', desc: '새 설명' }, base: { ...row.base!, desc: '옛 설명' } }, { ...CTX, edits: { 'T-0425': { docId: 'REQ-1', doc: 'REQ-1' } } });
    expect(held).toMatchObject({ st: 'waitDiff', waitDoc: 'REQ-1', three: [{ field: 'desc' }] });
  });

  it('[MD-08] 버전 충돌 — 다른 칸끼리면 자동 병합(파일이 안 바꾼 칸은 현재 값)', () => {
    const cur = { id: 'T-0425', ver: 4, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '시스템이 바꾼 설명' } };
    const base = { name: '산출물제출자명', dom: '명V100', desc: '처음 설명' };
    // 파일은 설명을 건드리지 않음(base 그대로) → 같음
    expect(classifyDictRow(term(9, { name: '산출물제출자명', dom: '명V100', desc: '처음 설명' }, { itemId: 'T-0425', itemVer: 3, cur, base }), CTX)).toMatchObject({ st: 'same' });
    expect(threeWay({ a: '1', b: '1' }, { a: '2', b: '1' }, { a: '1', b: '3' }, ['a', 'b'])).toEqual({ merged: { a: '2', b: '3' }, clash: [] });
  });

  it('[MD-08][T-P3-111][TP3111-01] 자동 병합한 칸은 파일이 바꾼 칸이 아니다 — 저장한 병합 값으로 다시 판정해도 지금 사전 값을 따른다(사전이 되돌아와도 변경이 아니다)', () => {
    const at = (ver: number, desc: string) => ({ id: 'T-0425', ver, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc } });
    const base = { name: '산출물제출자명', dom: '명V100', desc: 'A' };
    const row = term(9, { name: '산출물제출자명', dom: '명V100', desc: 'A' }, { itemId: 'T-0425', itemVer: 3, cur: at(4, 'B'), base });
    const j = classifyDictRow(row, CTX);
    expect(j).toMatchObject({ st: 'same', three: null, values: { desc: 'B' } });
    const col = packThree(j);
    expect(unpackThree(col)).toEqual({ three: null, merged: [{ field: 'desc', base: 'A', cur: 'B', file: 'A' }] });
    // 저장 → 다음 판정: 사전이 A로 되돌아옴
    const next = resumeMerged({ ...row, values: j.values, cur: at(5, 'A') }, col);
    expect(next.values.desc).toBe('A');
    const j2 = classifyDictRow(next, CTX);
    expect(j2).toMatchObject({ st: 'same', values: { desc: 'A' } });
    // 또 바뀌어도 따라간다 — 기준본 값을 모르는 판정(base 없음)에서도
    expect(classifyDictRow(resumeMerged({ ...row, values: j2.values, cur: at(6, 'C'), base: null }, packThree(j2)), CTX)).toMatchObject({ st: 'same', values: { desc: 'C' } });
    // 사람이 그 뒤 고친 칸은 사람 값
    expect(classifyDictRow(resumeMerged({ ...row, values: { ...j.values, desc: '고침' }, cur: at(5, 'A') }, col), CTX)).toMatchObject({ st: 'chg', values: { desc: '고침' } });
    // 짝지은 항목이 없어지면 파일 값
    expect(resumeMerged({ ...row, values: j.values, cur: null }, col)).toMatchObject({ values: { desc: 'A' } });
  });

  it('[MD-08][TP3111-01] 충돌 칸과 병합 칸이 같이 있어도 — 화면 3방향 값(three)에는 충돌만, 병합 기록은 따로', () => {
    const cur = { id: 'T-0425', ver: 4, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '내용V1000', desc: '현재' } };
    const j = classifyDictRow(term(9, { name: '산출물제출자명', dom: '명V100', desc: '파일' }, { itemId: 'T-0425', itemVer: 3, cur, base: { name: '산출물제출자명', dom: '명V100', desc: '처음' }, choice: 'file' }), CTX);
    const u = unpackThree(packThree(j));
    expect([u.three, u.merged]).toEqual([[{ field: 'desc', base: '처음', cur: '현재', file: '파일' }], [{ field: 'dom', base: '명V100', cur: '내용V1000', file: '명V100' }]]);
    expect(j.three).toEqual(u.three);
    expect(packThree(classifyDictRow(term(1, { name: '산출물승인일자', dom: '연월일C8' }), CTX))).toBeNull();
  });

  it('[MD-08] 신규 단어가 다른 신청에 같은 이름으로 진행 중 → 같은 내용 결재 중 / 다른 내용(보류)', () => {
    const ctx: DictBatchCtx = { ...CTX, open: [{ doc: 'REQ-2026-0013', item: { kind: 'word', name: '품질검토', abbr: 'QLTRVW' } }] };
    const w = (abbr: string): DictRowInput => ({ kind: 'word', n: 1, r: 2, values: { name: '품질검토', abbr, eng: 'quality review', desc: '' } });
    expect(classifyDictRow(w('QLTRVW'), ctx)).toMatchObject({ st: 'waitSame', doc: 'REQ-2026-0013', why: 'REQ-2026-0013 진행 중(같은 내용)' });
    expect(classifyDictRow(w('QLRV'), ctx)).toMatchObject({ st: 'waitDiff', doc: 'REQ-2026-0013', why: 'REQ-2026-0013 진행 중(다른 내용: QLTRVW) — 고친 값 보류' });
  });

  it('[MD-08] 용어의 단어가 아직 결재 중 → 선행 승인 필요(보류)', () => {
    const ctx: DictBatchCtx = { ...CTX, open: [{ doc: 'REQ-2026-0014', item: { kind: 'word', name: '품질검토', abbr: 'QLTRVW' } }] };
    expect(classifyDictRow(term(11, { name: '품질검토일자', dom: '연월일C8' }), ctx)).toMatchObject({ st: 'pre', doc: 'REQ-2026-0014', word: '품질검토', why: '단어 ‘품질검토’ 승인 후 재검증(REQ-2026-0014)' });
  });

  it('[MD-09] 분해 후보가 여러 개면 후보 선택 — 고르면 그 후보의 약어로 신규', () => {
    const c = decomposeCandidates('검사결과의견내용', CTX);
    expect(c.map((x) => `${x.parts.join('+')} · ${x.abbr}`)).toEqual(['검사+결과+의견+내용 · INSP_RSLT_OPNN_CN', '검+사결과+의견+내용 · GM_SRSLT_OPNN_CN']);
    expect(c[1]!.sus).toBe(true);
    const row = term(10, { name: '검사결과의견내용', dom: '내용V1000' });
    expect(classifyDictRow(row, CTX)).toMatchObject({ st: 'pick', cands: ['검사+결과+의견+내용 · INSP_RSLT_OPNN_CN', '검+사결과+의견+내용 · GM_SRSLT_OPNN_CN'], why: '분해 후보 2개(MD-09)' });
    expect(classifyDictRow({ ...row, pick: 0 }, CTX)).toMatchObject({ st: 'new', values: { abbr: 'INSP_RSLT_OPNN_CN' } });
  });

  it('[MD-09] 1음절로 더 잘게 쪼갠 것은 후보가 아니다(일자 ≠ 일+자)', () => {
    const ctx: DictBatchCtx = { ...CTX, dict: [...DICT, W('W-20', '일', 'D'), W('W-21', '자', 'J')] };
    expect(decomposeCandidates('산출물승인일자', ctx).length).toBe(1);
  });

  it('[MD-08] 파일 규칙(X-ZERO · X-DUPID)은 자기 칸을 고칠 때까지 오류로 남는다', () => {
    const fileRule = { rule: 'X-ZERO', bad: 'desc', why: "엑셀이 '0012'를 숫자 12로 바꾼 흔적" };
    expect(classifyDictRow(term(14, { name: '산출물승인일자', dom: '연월일C8', desc: '12 형식' }, { fileRule }), CTX)).toMatchObject({ st: 'err', rule: 'X-ZERO', bad: 'desc' });
  });
});

describe('파일 단위 판정(classifyDictRows)', () => {
  it('[MD-08] 같은 항목 ID 두 행은 둘 다 X-DUPID(목업 문구)', () => {
    const cur = { id: 'T-0425', ver: 2, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: 'a' } };
    const out = classifyDictRows([term(14, { name: '산출물제출자명', dom: '명V100', desc: 'a' }, { itemId: 'T-0425', cur }), term(15, { name: '산출물제출자명', dom: '명V100', desc: 'b' }, { itemId: 'T-0425', cur })], CTX);
    expect(out.map((x) => [x.st, x.rule, x.why])).toEqual([
      ['err', 'X-DUPID', '같은 항목 ID(T-0425)가 16행에도 있음 — 행 복사?'],
      ['err', 'X-DUPID', '같은 항목 ID(T-0425)가 15행에도 있음 — 행 복사?'],
    ]);
  });

  it('[MD-08] 파일 안 같은 이름 신규 두 행 — 뒤 행이 X-NAMEDUP(같이 작성 중)', () => {
    const out = classifyDictRows([term(1, { name: '산출물승인일자', dom: '연월일C8' }), term(2, { name: '산출물승인일자', dom: '연월일C8' })], CTX);
    expect(out.map((x) => x.st)).toEqual(['new', 'err']);
    expect(out[1]).toMatchObject({ rule: 'X-NAMEDUP', why: '같이 작성 중인 행과 이름이 겹침' });
  });

  it('[MD-38] 코드값 — 도메인 길이 CV-LEN · 같은 코드 안 중복 CV-DUP · 저장 값과 같으면 동일 · 이름 다르면 변경', () => {
    const code = (n: number, grp: string, v: string, nm: string): DictRowInput => ({ kind: 'code', n, r: n + 1, values: { grp, v, nm, ord: String(n) } });
    const ctx: DictBatchCtx = { ...CTX, codes: { 요구사항상태: { id: 'C-0006', len: 1, vals: [{ v: 'R', nm: '접수', ord: 1 }, { v: 'A', nm: '승인', ord: 2 }] } } };
    const out = classifyDictRows([code(1, '요구사항상태', 'R', '접수'), code(2, '요구사항상태', 'A', '승인됨'), code(3, '요구사항상태', 'X', '보류'), code(4, '요구사항상태', 'X', '반려'), code(5, '요구사항상태', 'ZZ', '취소')], ctx);
    expect(out.map((x) => x.st)).toEqual(['same', 'chg', 'new', 'err', 'err']);
    expect(out[1]!.old).toEqual({ nm: '승인' });
    expect(out[3]).toMatchObject({ rule: 'CV-DUP', bad: 'v', why: "코드값 'X'가 4행(보류)에도 있음 — 한 코드 안에서 한 번만" });
    expect(out[4]).toMatchObject({ rule: 'CV-LEN', bad: 'v', why: "코드값 'ZZ'는 2자리 — 도메인 길이는 1자리" });
  });

  it('[F-1205] 도메인도 자체 규격도 없는(무규격) 기존 코드에 값을 더하거나 바꾸는 행은 코드 그룹 칸 오류(막음) — 바뀐 것 없는 행은 동일, 규격 있는 코드는 그대로', () => {
    const code = (n: number, grp: string, v: string, nm: string): DictRowInput => ({ kind: 'code', n, r: n + 1, values: { grp, v, nm, ord: String(n) } });
    const why = '도메인도 자체 규격도 없는 코드입니다 — 사전 화면의 변경 폼에서 도메인이나 자체 규격(타입 · 길이)을 먼저 정하세요';
    const ctx: DictBatchCtx = { ...CTX, codes: {
      무규격: { id: 'C-8', len: null, ownType: null, ownLength: null, vals: [{ v: 'A', nm: '가', ord: 1 }, { v: 'C', nm: '다', ord: 3 }] },
      요구사항상태: { id: 'C-0006', len: 1, vals: [{ v: 'R', nm: '접수', ord: 1 }] },
    } };
    const out = classifyDictRows([code(1, '무규격', 'A', '가'), code(2, '무규격', 'B', '나'), code(3, '무규격', 'C', '씨'), code(4, '요구사항상태', 'A', '승인')], ctx);
    expect(out.map((x) => x.st)).toEqual(['same', 'err', 'err', 'new']);
    expect(out[1]).toMatchObject({ rule: 'X-CHECK', bad: 'grp', why });
    expect(out[2]).toMatchObject({ rule: 'X-CHECK', bad: 'grp', why });
  });

  it('[F-1178] 코드값 행은 X-DUPID가 없다 — 같은 코드(항목 ID)의 여러 값 행은 서로 복사가 아니다', () => {
    const code = (n: number, v: string, nm: string): DictRowInput => ({ kind: 'code', n, r: n + 1, itemId: 'C-0006', values: { grp: '요구사항상태', v, nm, ord: String(n) } });
    const ctx: DictBatchCtx = { ...CTX, codes: { 요구사항상태: { id: 'C-0006', len: 1, vals: [{ v: 'R', nm: '접수', ord: 1 }] } } };
    const out = classifyDictRows([code(1, 'R', '접수'), code(2, 'A', '승인')], ctx);
    expect(out.map((x) => x.rule ?? null)).not.toContain('X-DUPID');
    expect(out.map((x) => x.st)).toEqual(['same', 'new']);
  });

  it('[S-23][T-P3-G6F1] 코드값명이 검수 기준 글자 규칙(차단)에 걸리면 검증에서 오류 — 신청 검사(checkItem)와 같은 문구 · 코드값명 칸', () => {
    const code = (n: number, v: string, nm: string): DictRowInput => ({ kind: 'code', n, r: n + 1, values: { grp: '상태', v, nm, ord: String(n) } });
    const ctx: DictBatchCtx = { ...CTX, codes: { 상태: { id: 'C-9', len: null, ownType: 'VARCHAR', ownLength: 10, vals: [] } as never } };
    const out = classifyDictRows([code(1, '0001', '값 0-1'), code(2, '0002', '값 0 2(가)'), code(3, '0-3', '셋')], ctx);
    const msg = checkItem({ kind: 'code', op: 'change', id: 'C-9', name: '상태', abbr: 'ST_CD', vals: [{ v: '0001', nm: '값 0-1' }] } as never, { ...CTX, batch: [] }).find((p) => p.field === 'valueName')!.msg;
    expect(out.map((x) => x.st)).toEqual(['err', 'new', 'new']);
    expect(out[0]).toMatchObject({ rule: 'P-CHARS', bad: 'nm', why: msg });
    expect(msg).toMatch(/^코드값명에 허용되지 않은 문자 - — 허용: .*\(검수 기준 v\d+\)$/);
    // 코드값 글자 규칙은 기본이 경고 — 막지 않는다(신청 검사와 같다)
    expect(out[2]!.why).toBe('새 코드값');
  });

  it('[S-23][T-P3-G6F1] 파일에 없는 기존 코드값이 검수 기준(차단)을 어기면 그 코드의 행이 검증에서 오류 — 신청 검사(병합 목록 checkItem)와 같은 판정 · 코드 그룹 칸', () => {
    const code = (n: number, v: string, nm: string): DictRowInput => ({ kind: 'code', n, r: n + 1, values: { grp: '상태', v, nm, ord: String(n) } });
    const stored = [{ v: '0009', nm: '기존 0-9', ord: 9 }, { v: '0008', nm: '기존 여덟', ord: 8 }];
    const ctx: DictBatchCtx = { ...CTX, codes: { 상태: { id: 'C-9', len: null, ownType: 'VARCHAR', ownLength: 10, vals: stored } as never } };
    // 신청 검사 = 저장 값 + 파일 행을 병합한 목록 전체(dict-check.ctx fillCodeValues · dict-batch toRequestItems)
    const blocksOf = (vals: Array<{ v: string; nm: string }>) =>
      checkItem({ kind: 'code', op: 'change', id: 'C-9', name: '상태', abbr: 'ST_CD', vals } as never, { ...CTX, batch: [] }).filter((p) => p.lvl === 'block');
    const merged = (file: Array<{ v: string; nm: string }>) => [...stored.filter((s) => !file.some((f) => f.v === s.v)), ...file];

    // ① 파일에 없는 0009가 막힘 → 파일 행은 모두 오류(그룹 칸) — 신청 검사도 막는다
    const file1 = [{ v: '0001', nm: '하나' }, { v: '0002', nm: '둘' }];
    const b1 = blocksOf(merged(file1));
    expect(b1.map((p) => p.field)).toEqual(['valueName']);
    const out1 = classifyDictRows(file1.map((x, i) => code(i + 1, x.v, x.nm)), ctx);
    expect(out1.map((x) => x.st)).toEqual(['err', 'err']);
    expect(out1[0]).toMatchObject({ rule: 'P-CHARS', bad: 'grp', why: `기존 코드값 '0009'(파일에 없음) — ${b1[0]!.msg}` });

    // ② 파일이 0009를 고쳐 덮으면 병합 목록이 깨끗 — 검증도 통과(신청 검사와 같다)
    const file2 = [{ v: '0001', nm: '하나' }, { v: '0009', nm: '기존 아홉' }];
    expect(blocksOf(merged(file2))).toEqual([]);
    expect(classifyDictRows(file2.map((x, i) => code(i + 1, x.v, x.nm)), ctx).map((x) => x.st)).toEqual(['new', 'chg']);

    // ②-2 파일의 0009 행이 자기 오류(코드값명 위반)로 신청에서 빠지면 저장 값 0009가 목록에 남는다 — 같은 그룹 정상 행도 그룹 오류(재리뷰 1 · G6F1-01)
    const file3 = [{ v: '0001', nm: '하나' }, { v: '0009', nm: '아홉 0-9' }];
    expect(blocksOf(merged(file3.slice(0, 1))).map((p) => p.field)).toEqual(['valueName']);
    const out3 = classifyDictRows(file3.map((x, i) => code(i + 1, x.v, x.nm)), ctx);
    expect(out3.map((x) => [x.st, x.bad])).toEqual([['err', 'grp'], ['err', 'nm']]);
    expect(out3[0]!.why).toBe(`기존 코드값 '0009'(파일에 없음) — ${b1[0]!.msg}`);

    // ③ 흘려 판정(worker · API — 한 행씩): 코드의 fileVals가 파일 값을 알려 준다. 없으면 이 행 값만 덮는 것으로 본다
    const meta = { id: 'C-9', len: null, ownType: 'VARCHAR', ownLength: 10, vals: stored };
    expect(classifyDictRow(code(1, '0001', '하나'), { ...CTX, codes: { 상태: { ...meta, fileVals: new Set(['0001', '0009']) } } }).st).toBe('new');
    expect(classifyDictRow(code(1, '0001', '하나'), { ...CTX, codes: { 상태: meta } })).toMatchObject({ st: 'err', bad: 'grp' });
    expect(classifyDictRow(code(1, '0009', '기존 아홉'), { ...CTX, codes: { 상태: meta } }).st).toBe('chg');

    // ④ 막지 않는 것(경고)은 그룹 오류가 아니다 — 코드값 글자 규칙은 기본이 경고
    const warnOnly: DictBatchCtx = { ...CTX, codes: { 상태: { ...meta, vals: [{ v: '0-7', nm: '칠', ord: 7 }] } } };
    expect(blocksOf([{ v: '0-7', nm: '칠' }, { v: '0001', nm: '하나' }])).toEqual([]);
    expect(classifyDictRows([code(1, '0001', '하나')], warnOnly).map((x) => x.st)).toEqual(['new']);

    // ⑤ 여러 개면 첫 값 + 외 n건, probs에 모두
    const many: DictBatchCtx = { ...CTX, codes: { 상태: { ...meta, vals: [...stored, { v: '0007', nm: '기존 0-7', ord: 7 }] } } };
    expect(classifyDictRows([code(1, '0001', '하나')], many)[0]).toMatchObject({ st: 'err', bad: 'grp', why: expect.stringMatching(/^기존 코드값 '0009'\(파일에 없음\) — .* 외 1건$/), probs: [expect.stringContaining("'0009'"), expect.stringContaining("'0007'")] });
  });

  it('[MD-38][T-P3-111] 사전에 없는 코드(새 코드 그룹)의 코드값은 검증에서 오류 — 코드 그룹 칸', () => {
    const code = (n: number, grp: string): DictRowInput => ({ kind: 'code', n, r: n + 1, values: { grp, v: 'A', nm: '가', ord: '1' } });
    const want = { st: 'err', rule: 'X-CHECK', bad: 'grp', why: '사전에 없는 코드입니다 — 새 코드는 [표준 신청]에서 먼저 신청하세요' };
    const out = classifyDictRows([code(1, '없는상태'), code(2, '없는상태'), code(3, '')], { ...CTX, codes: { 요구사항상태: { id: 'C-0006', len: 1, vals: [] } } });
    expect(out).toEqual([expect.objectContaining(want), expect.objectContaining(want), expect.objectContaining(want)]);
    expect(dictBatchPlan(out.map((j) => ({ ...j, choice: null, pick: null, unuseWhy: null }))).sub).toEqual([]);
  });

  it('[MD-08] 파일에서 빠짐 — 서버 기준본 기록에 있었는데 파일에 없는 항목만(기본 무시)', () => {
    const out = classifyDictRows([term(1, { name: '산출물승인일자', dom: '연월일C8' })], { ...CTX, baseline: [{ itemId: 'T-0425', ver: 2, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '' } }] });
    expect(out.map((x) => [x.n, x.r, x.st, x.itemId, x.why])).toEqual([[1, 2, 'new', null, '신규'], [2, null, 'missing', 'T-0425', '기준본에 있었는데 파일에 없음']]);
  });
});

describe('집계 · 신청 계획 · 결재 항목(목업 plan · buildItems)', () => {
  const R = (st: (typeof DICT_ROW_STATES)[number], o: Record<string, unknown> = {}) => ({ n: 1, r: 2, st, itemId: null, itemVer: null, curVer: null, values: { name: 'x' }, choice: null, pick: null, unuseWhy: null, ...o });
  const rows = [R('new'), R('chg', { itemId: 'T-1', itemVer: 2, curVer: 2 }), R('same'), R('waitDiff'), R('pre'), R('err'), R('pick'), R('pick', { pick: 0 }), R('conflict', { choice: 'file', itemId: 'T-2', itemVer: 3, curVer: 3 }), R('conflict', { choice: 'keep' }), R('missing', { choice: 'unuse', itemId: 'T-3', itemVer: 1, curVer: 1, unuseWhy: '' }), R('missing')];
  it('[ST-R04] 집계는 행 단위 분류 수', () => {
    expect(dictBatchCounts(rows)).toEqual({ ...emptyDictBatchCounts(), new: 1, chg: 1, same: 1, waitDiff: 1, pre: 1, err: 1, pick: 2, conflict: 2, missing: 2 });
  });
  it('[MD-08] 신청 = 신규 · 변경 · 고른 후보 · 파일 값 고른 충돌, 미사용 = 빠짐 + 미사용 선택, 보류 = 다른 내용 결재 중 · 선행 승인', () => {
    const p = dictBatchPlan(rows);
    expect([p.sub.length, p.unuse.length, p.hold.length, p.ex.length, p.err, p.pickLeft, p.unuseNoWhy]).toEqual([4, 1, 2, 5, 1, 1, 1]);
    expect(dictBatchDocSub(p)).toEqual({ new: 1, chg: 1, pick: 1, conflict: 1, unuse: 1, hold: 2, ex: 5 });
  });
  it('[MD-08] 결재 항목 — 추가 · 변경(기대 버전) · 미사용, 키는 행 번호', () => {
    const items = dictBatchItems('term', dictBatchPlan(rows));
    expect(items.map((x) => [x.key, x.op, x.id ?? null, x.ver ?? null])).toEqual([['r2', 'add', null, null], ['r2', 'change', 'T-1', 2], ['r2', 'add', null, null], ['r2', 'change', 'T-2', 3], ['r2', 'retire', 'T-3', 1]]);
  });
  it('[MD-38] 코드값은 코드 그룹 하나가 결재 항목 하나', () => {
    const c = (v: string, grp: string, o: Record<string, unknown> = {}) => R('new', { r: Number(v.charCodeAt(0)), values: { grp, v, nm: v + '명', ord: '1' }, ...o });
    const items = dictBatchItems('code', dictBatchPlan([c('A', '상태'), c('B', '상태'), c('C', '구분')]), { 상태: { id: 'C-1', ver: 4 } });
    expect(items.map((x) => [x.name, x.op, x.id ?? null, x.vals?.map((v) => v.v)])).toEqual([['상태', 'change', 'C-1', ['A', 'B']], ['구분', 'add', null, ['C']]]);
  });
});

/* ---------- 리뷰 1 수정(TP3101-01 · 02 · 03 · 05) ---------- */

const CUR = (o: Record<string, string> = {}, ver = 2) => ({ id: 'T-0425', ver, values: { name: '산출물제출자명', abbr: 'DLVRBL_SBMTR_NM', dom: '명V100', desc: '제출자 이름', ...o } });
const asPlan = (j: ReturnType<typeof classifyDictRow>, o: Record<string, unknown> = {}) => ({ ...j, choice: null, pick: null, unuseWhy: null, ...o });

describe('[TP3101-01] 같은 항목의 변경 신청이 진행 중이면 보류', () => {
  const row = term(3, { name: '산출물제출자명', dom: '명V100', desc: '새 설명' }, { itemId: 'T-0425', itemVer: 2, cur: CUR() });
  it('볼 수 있는 문서 — 신청번호 표시 · 보류 해제용 문서 ID를 따로', () => {
    const j = classifyDictRow(row, { ...CTX, edits: { 'T-0425': { docId: 'REQ-2026-0021', doc: 'REQ-2026-0021' } } });
    expect(j).toMatchObject({ st: 'waitDiff', doc: 'REQ-2026-0021', waitDoc: 'REQ-2026-0021', why: 'REQ-2026-0021 진행 중(같은 항목의 다른 변경) — 고친 값 보류' });
    expect(dictBatchPlan([asPlan(j)]).hold.length).toBe(1);
  });
  it('볼 수 없는 문서 — 번호는 숨기고(doc null) 해제용 ID는 남긴다', () => {
    const j = classifyDictRow(row, { ...CTX, edits: { 'T-0425': { docId: 'REQ-2026-0022', doc: null } } });
    expect(j).toMatchObject({ st: 'waitDiff', doc: null, waitDoc: 'REQ-2026-0022', why: '다른 신청 진행 중(같은 항목의 다른 변경) — 고친 값 보류' });
  });
  it('값이 같으면 예약과 상관없이 동일 · 다른 막는 문제가 있으면 오류(예약 문구 포함)', () => {
    const ctx: DictBatchCtx = { ...CTX, edits: { 'T-0425': { docId: 'REQ-2026-0021', doc: 'REQ-2026-0021' } } };
    expect(classifyDictRow(term(3, { name: '산출물제출자명', dom: '명V100', desc: '제출자 이름' }, { itemId: 'T-0425', itemVer: 2, cur: CUR() }), ctx).st).toBe('same');
    const bad = classifyDictRow(term(3, { name: '산출물제출자명', dom: '명V999', desc: '제출자 이름' }, { itemId: 'T-0425', itemVer: 2, cur: CUR() }), ctx);
    expect(bad).toMatchObject({ st: 'err', rule: 'D-NOTFOUND', waitDoc: null });
    expect(bad.probs).toContain('REQ-2026-0021에서 같은 항목을 신청 중');
  });
  it('신규 이름이 볼 수 없는 문서에 진행 중 — 보류 해제용 ID는 open.docId', () => {
    const ctx: DictBatchCtx = { ...CTX, open: [{ doc: null, docId: 'REQ-2026-0013', item: { kind: 'word', name: '품질검토', abbr: 'QLTRVW' } }] };
    const j = classifyDictRow({ kind: 'word', n: 1, r: 2, values: { name: '품질검토', abbr: 'QLRV', eng: 'quality review', desc: '' } }, ctx);
    expect(j).toMatchObject({ st: 'waitDiff', doc: null, waitDoc: 'REQ-2026-0013', why: '다른 신청 진행 중(다른 내용: QLTRVW) — 고친 값 보류' });
  });
  it('선행 승인 — 단어 신청 문서 ID를 보류 해제용으로', () => {
    const ctx: DictBatchCtx = { ...CTX, open: [{ doc: 'REQ-2026-0014', docId: 'REQ-2026-0014', item: { kind: 'word', name: '품질검토', abbr: 'QLTRVW' } }] };
    expect(classifyDictRow(term(11, { name: '품질검토일자', dom: '연월일C8' }), ctx)).toMatchObject({ st: 'pre', waitDoc: 'REQ-2026-0014' });
  });
});

describe('[TP3101-02] 고른 분해 후보가 결재 입력까지 — 공용 checkItem이 같은 분해로 판정', () => {
  const row = term(10, { name: '검사결과의견내용', dom: '내용V1000' }, { pick: 1 });
  it('판정은 고른 분해(parts)를 싣고, 결재 항목도 그 분해를 싣는다', () => {
    const j = classifyDictRow(row, CTX);
    expect(j).toMatchObject({ st: 'new', parts: ['검', '사결과', '의견', '내용'], values: { abbr: 'GM_SRSLT_OPNN_CN' } });
    const [it0] = dictBatchItems('term', dictBatchPlan([asPlan(j, { pick: 1 })]));
    expect(it0).toMatchObject({ abbr: 'GM_SRSLT_OPNN_CN', parts: ['검', '사결과', '의견', '내용'] });
    // 결재 재검사 — 같은 항목 그대로 공용 checkItem
    const re = checkItem({ kind: 'term', name: it0!.name, abbr: it0!.abbr, dom: it0!.dom, parts: it0!.parts }, CTX);
    expect(re.filter((p) => p.lvl === 'block')).toEqual([]);
  });
  it('분해를 싣지 않으면 앞에서 긴 단어 순 분해로 판정(약어 조합 오류) — 엑셀은 이 오류를 건너뛰지 않는다', () => {
    expect(checkItem({ kind: 'term', name: '검사결과의견내용', abbr: 'GM_SRSLT_OPNN_CN', dom: '내용V1000' }, CTX).some((p) => p.rule === 'naming.compose' && p.lvl === 'block')).toBe(true);
  });
  it('이름과 맞지 않거나 모르는 단어가 낀 분해는 무시하고 기본 분해', () => {
    for (const parts of [['검사', '결과'], ['검사결', '과의견내용'], ['검사', '결과', '의견', '내', '용']]) {
      const ps = checkItem({ kind: 'term', name: '검사결과의견내용', abbr: 'INSP_RSLT_OPNN_CN', dom: '내용V1000', parts }, CTX);
      expect(ps.filter((p) => p.lvl === 'block'), parts.join('+')).toEqual([]);
    }
  });
  it('decompSummary도 고른 분해를 보인다', () => {
    expect(decompSummary({ kind: 'term', name: '검사결과의견내용', parts: ['검', '사결과', '의견', '내용'] }, CTX)?.abbr).toBe('GM_SRSLT_OPNN_CN');
  });
});

describe('[TP3101-03] 기준본 버전(파일)과 신청 버전(현재)을 따로', () => {
  it('V2 파일 + 현재 V3 병합 → 판정은 itemVer 2 · curVer 3, 결재 항목의 기대 버전은 3', () => {
    const cur = CUR({ dom: '명V100', desc: '처음 설명' }, 3);
    const base = { name: '산출물제출자명', dom: '명V50', desc: '처음 설명' };
    const j = classifyDictRow(term(9, { name: '산출물제출자명', dom: '명V50', desc: '새 설명' }, { itemId: 'T-0425', itemVer: 2, cur, base }), CTX);
    expect(j).toMatchObject({ st: 'chg', itemVer: 2, curVer: 3, values: { dom: '명V100', desc: '새 설명' } });
    const items = dictBatchItems('term', dictBatchPlan([asPlan(j)]));
    expect(items.map((x) => [x.op, x.id, x.ver])).toEqual([['change', 'T-0425', 3]]);
  });
  it('파일 값을 고른 충돌도 현재 버전으로 · 빠짐(미사용)은 기준본의 현재 버전으로', () => {
    const cur = CUR({ desc: '계약 수주 금액(부가세 포함)' }, 4);
    const j = classifyDictRow(term(9, { name: '산출물제출자명', dom: '명V100', desc: '계약 수주 금액' }, { itemId: 'T-0425', itemVer: 3, cur, base: { name: '산출물제출자명', dom: '명V100', desc: '수주한 금액' }, choice: 'file' }), CTX);
    expect(j).toMatchObject({ st: 'conflict', itemVer: 3, curVer: 4 });
    const out = classifyDictRows([], { ...CTX, baseline: [{ itemId: 'T-0425', ver: 2, curVer: 5, values: { name: '산출물제출자명' } }] });
    expect(out[0]).toMatchObject({ st: 'missing', itemVer: 2, curVer: 5 });
    const items = dictBatchItems('term', dictBatchPlan([asPlan(out[0]!, { choice: 'unuse', unuseWhy: '안 씀' })]));
    expect(items.map((x) => [x.op, x.ver])).toEqual([['retire', 5]]);
  });
});

describe('[TP3101-05] 10만 행 — 같은 ID 반복 · 한 코드 그룹 몰림도 선형', () => {
  const sameId = (n: number): DictRowInput[] => Array.from({ length: n }, (_, i) => term(i + 1, { name: '산출물제출자명', dom: '명V100', desc: String(i) }, { itemId: 'T-0425', itemVer: 2, cur: CUR() }));
  const oneGroup = (n: number): DictRowInput[] => Array.from({ length: n }, (_, i) => ({ kind: 'code', n: i + 1, r: i + 2, values: { grp: '상태', v: String(i), nm: `값${i}`, ord: String(i) } }));
  const run = (n: number) => {
    const t0 = performance.now();
    const a = classifyDictRows(sameId(n), CTX);
    const c = classifyDictRows(oneGroup(n), { ...CTX, codes: { 상태: { id: 'C-9', len: null, ownType: 'VARCHAR', ownLength: 50, vals: [] } } });
    const items = dictBatchItems('code', dictBatchPlan(c.map((x) => asPlan(x))));
    const ms = performance.now() - t0;
    return { ms, a, c, items };
  };
  it('행 수 10배 → 시간 10배 안팎(제곱이면 100배)', () => {
    run(2_000);
    const small = run(10_000);
    const big = run(100_000);
    expect(big.a.every((x) => x.rule === 'X-DUPID')).toBe(true);
    expect(big.a[1]!.why).toBe('같은 항목 ID(T-0425)가 2행에도 있음 — 행 복사?');
    expect(big.a[0]!.why).toBe('같은 항목 ID(T-0425)가 3행에도 있음 — 행 복사?');
    expect(big.items).toHaveLength(1);
    expect(big.items[0]!.vals).toHaveLength(100_000);
    expect(big.items[0]!.rows).toHaveLength(100_000);
    expect(big.ms / Math.max(small.ms, 1)).toBeLessThan(30);
  }, 60_000);
});
