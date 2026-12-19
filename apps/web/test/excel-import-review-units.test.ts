// 사전 엑셀 일괄 5단계(결과 검토 · 보정) 순수 규칙 — review.ts. 기준: docs/ux/mockups/excel-import.html(preOk · frMatches · leftText · undo · verdict).
import { describe, expect, it } from 'vitest';
import type { DictBatchRow } from '../src/pages/excel-import/types';
import {
  cellView,
  cmpFields,
  fieldLabel,
  errRules,
  frBlock,
  frEdits,
  frMatches,
  frScope,
  frScopeLine,
  hint5,
  inverseEdit,
  laterTouches,
  isKey,
  leftText,
  needsLook,
  oneSyllable,
  preOk,
  rowName,
  rowVis,
  ruleHref,
  suggestFix,
  verdict,
  afterVerdict,
} from '../src/pages/excel-import/review';

const row = (o: Partial<DictBatchRow> & { n: number }): DictBatchRow => ({
  r: o.n + 1,
  itemId: null,
  itemVer: null,
  values: { name: '산출물제출일자', abbr: 'DLVRBL_SBMT_YMD', dom: '연월일C8', desc: '날짜' },
  st: 'new',
  rule: null,
  bad: null,
  why: '신규',
  doc: null,
  warn: null,
  probs: null, word: null, old: null, three: null, cands: null, pick: null, choice: null, unuseWhy: null, fixed: null,
  ...o,
});
const C0 ={ conflict: 0, missing: 0 };

describe('칸 형식 검사(preOk — 서버 재판정 전)', () => {
  it('[BH-excel-import-065] 빈 값은 저장하지 않는다', () => {
    expect(preOk('term', row({ n: 1 }), 'dom', '  ')).toBe('빈 값은 쓸 수 없습니다');
  });
  it('[BH-excel-import-066] 도메인 · 코드 이름에 공백', () => {
    const d = row({ n: 1, values: { name: '금액N15', dg: '금액', type: 'N', len: '15' } });
    expect(preOk('domain', d, 'name', '금액 N15')).toBe('이름에 공백이 있습니다');
    expect(preOk('code', row({ n: 1, values: { grp: 'A', v: '1', nm: 'x' } }), 'name', 'a b')).toBe('이름에 공백이 있습니다');
    // 단어 · 용어 이름의 검수 기준(차단)은 서버 미리보기가 같은 규칙으로 판정 — 화면은 막지 않는다
    expect(preOk('term', row({ n: 1 }), 'name', '산출물 일자')).toBe('');
  });
  it('[BH-excel-import-067] X-ZERO 오류 행 설명은 0으로 시작해야', () => {
    const r = row({ n: 1, st: 'err', rule: 'X-ZERO', bad: 'desc' });
    expect(preOk('term', r, 'desc', '12 형식 순번')).toBe('앞자리 0이 없습니다 — 0012처럼 0을 살려 입력하세요');
    expect(preOk('term', r, 'desc', '0012 형식 순번')).toBe('');
  });
  it('[BH-excel-import-068][BH-excel-import-069][BH-excel-import-070] 도메인 타입 · 길이 · 도메인명 계산', () => {
    const d = row({ n: 1, values: { name: '금액N15', dg: '금액', type: 'N', len: '15' } });
    expect(preOk('domain', d, 'type', 'X')).toBe('데이터 타입은 N·C·V·D·T 중 하나');
    expect(preOk('domain', d, 'type', 'V')).toBe('');
    expect(preOk('domain', d, 'len', '18.2')).toBe('길이는 숫자 또는 숫자,숫자(예: 18,2)');
    expect(preOk('domain', d, 'len', '18,2')).toBe('');
    expect(preOk('domain', d, 'name', '금액N10')).toBe('도메인명은 분류+타입+길이(금액N15)로 계산합니다');
  });
});

describe('거르기 · 남은 확인 · 안내', () => {
  it('[BH-excel-import-041][BH-excel-import-043] 상태 × 규칙 × 방금 바꾼 행만', () => {
    const a = row({ n: 1, st: 'err', rule: 'T-SPACE' });
    const b = row({ n: 2, st: 'err', rule: 'D-NOTFOUND' });
    const c = row({ n: 3 });
    const v = (st: '' | 'err', rule = '', recent = false) => [a, b, c].filter((r) => rowVis(r, { st, rule, recent }, new Set([2, 3]))).map((r) => r.n);
    expect(v('')).toEqual([1, 2, 3]);
    expect(v('err')).toEqual([1, 2]);
    expect(v('', 'T-SPACE')).toEqual([1]);
    expect(v('', '', true)).toEqual([2, 3]);
  });
  it('[BH-excel-import-053] 규칙별 오류 건수(처음 나온 순)', () => {
    expect(errRules([row({ n: 1, st: 'err', rule: 'T-SPACE' }), row({ n: 2, st: 'err', rule: 'D-NOTFOUND' }), row({ n: 3, st: 'err', rule: 'T-SPACE' })])).toEqual([
      ['T-SPACE', 2],
      ['D-NOTFOUND', 1],
    ]);
  });
  it('[BH-excel-import-055] 남은 확인 — 경고 · 후보 미선택 · 충돌 · 보류 · 빠짐, 없으면 신청 건수', () => {
    const rows = [row({ n: 1, warn: 'w' }), row({ n: 2, st: 'pick', cands: ['a'], pick: null }), row({ n: 3, st: 'pre' }), row({ n: 4, st: 'waitDiff' }), row({ n: 5, st: 'missing' })];
    expect(leftText(rows, { conflict: 1, missing: 1 })).toBe('남은 확인: 경고 확인 1 · 후보 미선택 1 · 충돌 1 · 보류 2 · 빠짐 1');
    const done = [row({ n: 1 }), row({ n: 2, st: 'pick', pick: 0 }), row({ n: 3, st: 'conflict', choice: 'file' }), row({ n: 4, st: 'missing', choice: 'unuse' })];
    expect(leftText(done, C0)).toBe('남은 확인 없음 — 신청 4건');
  });
  it('[BH-excel-import-093] 하단 안내 — 오류 · 오류 없음 · 조회 전용', () => {
    expect(hint5(true, 'r', 3, 'x')).toBe('오류 3행은 신청에서 빠집니다 · F8 다음 오류');
    expect(hint5(true, 'r', 0, '남은 확인 없음 — 신청 2건')).toBe('오류 없음 · 남은 확인 없음 — 신청 2건');
    expect(hint5(false, '사전 신청 권한이 없어', 3, 'x')).toBe('조회 전용 — 사전 신청 권한이 없어');
  });
  it('[BH-excel-import-049] 오류 가이드의 확인 필요 행 — 경고 있는 신청 행 · 후보 미선택 · 보류 · 충돌', () => {
    expect([row({ n: 1, warn: 'w' }), row({ n: 2 }), row({ n: 3, st: 'pick', pick: null }), row({ n: 4, st: 'pick', pick: 1 }), row({ n: 5, st: 'conflict' }), row({ n: 6, st: 'waitDiff' }), row({ n: 7, st: 'err' })].filter(needsLook).map((r) => r.n)).toEqual([1, 3, 5, 6]);
  });
});

describe('칸 표시 · 판정 문구', () => {
  it('[BH-excel-import-062] 고친 칸(파일 값) · 사전과 다른 칸(현재 사전) · 오류 칸', () => {
    expect(cellView(row({ n: 1, values: { dom: '연월일C8' }, fixed: { dom: '연월일C9' } }), 'dom')).toEqual({ t: 'fix', v: '연월일C8', file: '연월일C9' });
    expect(cellView(row({ n: 1, st: 'chg', values: { desc: '새' }, old: { desc: '옛' } }), 'desc')).toEqual({ t: 'chg', v: '새', old: '옛' });
    expect(cellView(row({ n: 1, st: 'err', bad: 'dom', values: { dom: 'X' } }), 'dom')).toEqual({ t: 'err', v: 'X' });
    expect(cellView(row({ n: 1 }), 'dom')).toEqual({ t: 'plain', v: '연월일C8' });
  });
  it('[BH-excel-import-064] 재판정 문구 — 통과 · 경고 · 보류 · 아직 오류', () => {
    expect(verdict({ st: 'new', why: '', warn: null })).toBe('통과 · 신규');
    expect(verdict({ st: 'chg', why: '', warn: 'w' })).toBe('통과 · 변경(경고)');
    expect(verdict({ st: 'err', why: '미등록 단어', warn: null })).toBe('오류 · 미등록 단어');
    expect(afterVerdict({ st: 'err', why: '미등록 단어', warn: null })).toBe('칸은 통과했지만 아직 오류: 미등록 단어');
    expect(afterVerdict({ st: 'pre', why: 'x', warn: null })).toBe('형식은 통과 · 구성 단어 승인 대기로 보류');
  });
  it('[BH-excel-import-075] 도메인 — 계산된 도메인명을 고친 칸(파일 값 → 새 값)으로, 영문약어명 이전 · 새 값은 행 상세 값 비교 줄로(조정자 결정)', () => {
    const r = row({ n: 1, values: { dg: '명', type: 'V', len: '93', name: '명V93', abbr: 'NM_V93' }, fixed: { len: '91', name: '명V91', abbr: 'NM_V91' } });
    expect(cellView(r, 'name')).toEqual({ t: 'fix', v: '명V93', file: '명V91' });
    expect(cmpFields('domain', r)).toContain('abbr');
    expect(fieldLabel('domain', 'abbr')).toBe('영문약어명');
    // 약어가 없는 도메인 행 · 다른 종류는 그대로
    expect(cmpFields('domain', row({ n: 2, values: { dg: '명', type: 'V', len: '9' } }))).not.toContain('abbr');
    expect(cmpFields('term', r)).toEqual(['name', 'dom', 'desc']);
  });
  it('[BH-excel-import-079] 코드값 행 이름 = 값 + 이름', () => {
    expect(rowName('code', row({ n: 1, values: { grp: 'G', v: 'A', nm: '진행' } }))).toBe('A 진행');
  });
  it('[BH-excel-import-085] 검수 기준 규칙 링크 — 종류 · 칸(T-ABBR는 naming 절)', () => {
    expect(ruleHref('term', { rule: 'T-SPACE', bad: 'name' })).toBe('/rules?k=term&f=name');
    expect(ruleHref('word', { rule: 'W-ABBRLEN', bad: 'name' })).toBe('/rules?k=word&f=abbr');
    expect(ruleHref('term', { rule: 'T-ABBR', bad: 'name' })).toBe('/rules?k=term&f=&sec=naming');
    expect(ruleHref('term', { rule: 'D-NOTFOUND', bad: 'dom' })).toBeNull();
    // F-1264(G6F1-03): 코드값 칸은 검수 기준 화면의 칸 이름으로(코드값명 nm → valueName · 코드값 v → value) — 규칙 줄이 펼쳐진다
    expect(ruleHref('code', { rule: 'P-CHARS', bad: 'nm' })).toBe('/rules?k=code&f=valueName');
    expect(ruleHref('code', { rule: 'P-CHARS', bad: 'v' })).toBe('/rules?k=code&f=value');
    expect(ruleHref('code', { rule: 'P-FORM', bad: 'grp' })).toBe('/rules?k=code&f=name');
  });
  it('[BH-excel-import-082] 1음절 분해 후보', () => {
    expect(oneSyllable('검+사+결과 · INSP_RSLT')).toBe(true);
    expect(oneSyllable('검사+결과 · INSP_RSLT')).toBe(false);
  });
});

describe('수정 제안 · 되돌리기', () => {
  it('[BH-excel-import-057] 자동 수정 대상 — 공백 · 도메인명 재구성 · 약어 형식 · 전각', () => {
    expect(suggestFix('term', row({ n: 1, st: 'err', rule: 'T-SPACE', bad: 'name', values: { name: '산출물 검수 일자' } }))).toEqual({ values: { name: '산출물검수일자' }, auto: true });
    expect(suggestFix('domain', row({ n: 1, st: 'err', rule: 'D-NAMERULE', bad: 'name', values: { name: '수량N', dg: '수량', type: 'N', len: '5' } }))).toEqual({ values: { name: '수량N5' }, send: { dg: '수량' }, auto: true });
    expect(suggestFix('word', row({ n: 1, st: 'err', rule: 'W-ABBRFMT', bad: 'abbr', values: { abbr: 'clvr-f' } }))).toEqual({ values: { abbr: 'CLVRF' }, auto: true });
    expect(suggestFix('term', row({ n: 1, st: 'err', rule: 'X-CHECK', bad: 'dom', values: { dom: '연월일Ｃ８' } }))).toEqual({ values: { dom: '연월일C8' }, auto: true });
    expect(suggestFix('term', row({ n: 1, st: 'err', rule: 'D-NOTFOUND', bad: 'dom', values: { dom: '연월일C9' } }))).toBeNull();
    expect(suggestFix('term', row({ n: 1 }))).toBeNull();
  });
  it('[BH-excel-import-045][BH-excel-import-090] 되돌리기 본문 — 바뀐 칸 · 후보 · 선택은 앞 값, 사용 중지 사유는 그대로', () => {
    const before = row({ n: 3, st: 'missing', values: { name: 'a', dom: 'x' }, choice: null, unuseWhy: null });
    const after = row({ n: 3, st: 'missing', values: { name: 'a', dom: 'y' }, choice: 'unuse', unuseWhy: '안 씀' });
    expect(inverseEdit(before, after)).toEqual({ n: 3, values: { dom: 'x' }, choice: null });
    expect(inverseEdit(before, before)).toBeNull();
    expect(inverseEdit(row({ n: 1, st: 'pick', pick: null }), row({ n: 1, st: 'pick', pick: 1 }))).toEqual({ n: 1, pick: null });
  });
});

describe('찾아 바꾸기(frMatches)', () => {
  const o = { find: '일자', rep: '일시', col: '', whole: false, cs: false };
  it('[BH-excel-import-102][BH-excel-import-104] 보이는 행의 바꿀 수 있는 칸 — 계산 칸 · 결재 중 · 짝짓기 키 제외', () => {
    const rows = [row({ n: 1, values: { name: '검수일자', abbr: '일자', desc: '일자 기록' } }), row({ n: 2, itemId: 'T-1', st: 'chg', values: { name: '제출일자' } }), row({ n: 3, st: 'waitDiff', values: { name: '승인일자' } })];
    const m = frMatches('term', rows, o);
    expect(m.map((x) => [x.r.n, x.f, x.to, x.why])).toEqual([
      [1, 'name', '검수일시', ''],
      [1, 'desc', '일시 기록', ''],
      [2, 'name', '제출일시', '짝짓기 키라 바꾸지 않음'],
    ]);
    expect(frEdits(m.filter((x) => !x.why))).toEqual([{ n: 1, values: { name: '검수일시', desc: '일시 기록' } }]);
    expect(isKey('code', row({ n: 1, itemId: 'C-1', st: 'same' }), 'v')).toBe(true);
  });
  it('[BH-excel-import-103] 칸 · 칸 전체 일치 · 대소문자', () => {
    const rows = [row({ n: 1, values: { name: 'Abc', desc: 'abc' } })];
    expect(frMatches('term', rows, { find: 'abc', rep: 'x', col: 'desc', whole: false, cs: false }).map((m) => m.f)).toEqual(['desc']);
    expect(frMatches('term', rows, { find: 'abc', rep: 'x', col: '', whole: false, cs: true }).map((m) => m.f)).toEqual(['desc']);
    expect(frMatches('term', rows, { find: 'ab', rep: 'x', col: '', whole: true, cs: false })).toEqual([]);
    expect(frScopeLine('', false, false)).toBe('범위: 바꿀 수 있는 칸 전체 · 일부 일치 · 대소문자 무시');
    expect(frScopeLine('설명', true, true)).toBe('범위: 설명 칸 · 칸 전체 일치 · 대소문자 구분');
  });
  it('[BH-excel-import-105][BH-excel-import-106] 칸 형식 실패 · 바꾼 값끼리 겹침은 건너뜀', () => {
    const rows = [row({ n: 1, values: { name: '가일자' } }), row({ n: 2, values: { name: '나일자' } }), row({ n: 3, values: { desc: '일자' } })];
    const m = frMatches('term', rows, { find: '[가나]?일자', rep: '', col: '', whole: false, cs: false });
    expect(m).toEqual([]);
    const m2 = frMatches('term', [row({ n: 1, values: { name: 'A일자' } }), row({ n: 2, values: { name: 'B일자' } })], { find: 'A', rep: 'B', col: 'name', whole: false, cs: true });
    expect(m2.map((x) => x.why)).toEqual(['']);
    const m3 = frMatches('term', [row({ n: 1, values: { name: '가일자' } }), row({ n: 2, values: { name: '나일자' } })], { find: '일자', rep: '', col: 'name', whole: false, cs: false });
    expect(m3.map((x) => x.why)).toEqual(['', '']);
    const m4 = frMatches('term', [row({ n: 1, values: { name: '가A' } }), row({ n: 2, values: { name: '가B' } })], { find: '[AB]', rep: '', col: 'name', whole: false, cs: false });
    expect(m4).toEqual([]);
    const m5 = frMatches('term', [row({ n: 1, values: { name: '가A' } }), row({ n: 2, values: { name: '가a' } })], { find: 'a', rep: 'B', col: 'name', whole: false, cs: false });
    expect(m5.map((x) => x.why)).toEqual(['바꾼 값끼리 겹침', '바꾼 값끼리 겹침']);
    const m6 = frMatches('term', [row({ n: 1, values: { desc: '일자' } })], { find: '일자', rep: '', col: 'desc', whole: true, cs: false });
    expect(m6.map((x) => x.why)).toEqual(['빈 값은 쓸 수 없습니다']);
  });
  it('[BH-excel-import-107] 서버 미리보기로 건너뜀 — 바꾸면 오류 · 아직 오류', () => {
    expect(frBlock(row({ n: 1 }), row({ n: 1, st: 'err', why: '미등록 단어' }), ['name'])).toBe('바꾸면 오류 · 미등록 단어');
    expect(frBlock(row({ n: 1, st: 'err' }), row({ n: 1, st: 'err', bad: 'name', why: 'x' }), ['name'])).toBe('아직 오류 · x');
    expect(frBlock(row({ n: 1, st: 'err' }), row({ n: 1, st: 'err', bad: 'dom', why: 'x' }), ['name'])).toBe('');
  });
  it('[BH-excel-import-101] 범위 문구 — 필터 · 건너뛸 행 · 계산 칸 · 짝짓기 키', () => {
    expect(frScope('term', 5, 2, true)).toBe('지금 표에 보이는 5행이 대상입니다(필터 적용 중). 결재 중·충돌·파일에서 빠짐 2행은 바꾸지 않습니다. 약어는 계산 값이라 바꾸지 않습니다. 항목 ID가 있는 행의 이름은 짝짓기 키라 바꾸지 않습니다.');
    expect(frScope('code', 3, 0, false)).toBe('지금 표에 보이는 3행이 대상입니다. 사전에 있는 코드값(동일·변경 행)은 짝짓기 키라 바꾸지 않습니다.');
  });
});

describe('토스트 [실행 취소] 겹친 칸 판정(D-102)', () => {
  const A = { inv: [{ n: 2, values: { dom: '연월일C9', abbr: 'PRJ_END_YMD' } }] };
  it('[TP3105-R3-01] 뒤 작업이 같은 행 · 칸을 다시 바꿨으면 true, 같은 행 다른 칸 · 다른 행이면 false', () => {
    expect(laterTouches('term', [A, { inv: [{ n: 2, values: { dom: '연월일X7' } }] }], 0)).toBe(true);
    expect(laterTouches('term', [A, { inv: [{ n: 2, values: { name: '프로젝트종료일자' } }] }, { inv: [{ n: 3, values: { dom: 'X' } }] }], 0)).toBe(false);
    // 앞 작업은 보지 않는다 — 뒤 작업만
    expect(laterTouches('term', [{ inv: [{ n: 2, values: { dom: 'Y' } }] }, A], 1)).toBe(false);
  });
  it('[TP3105-R3-01] 계산 칸(용어 약어)은 다른 칸을 따라 바뀌므로 겹침으로 세지 않고, 후보 · 선택은 한 칸으로 센다', () => {
    expect(laterTouches('term', [A, { inv: [{ n: 2, values: { name: 'X', abbr: 'Y' } }] }], 0)).toBe(false);
    expect(laterTouches('term', [{ inv: [{ n: 5, pick: null }] }, { inv: [{ n: 5, pick: 1 }] }], 0)).toBe(true);
    expect(laterTouches('term', [{ inv: [{ n: 5, choice: null }] }, { inv: [{ n: 5, pick: 1 }] }], 0)).toBe(false);
    expect(laterTouches('term', [{ inv: [{ n: 5, choice: null }] }, { inv: [{ n: 5, choice: 'file' }] }], 0)).toBe(true);
  });
  it('[TP3105-R3-01] 바꾼 칸이 없거나 기록에 없는 위치면 false', () => {
    expect(laterTouches('term', [{ inv: [] }, A], 0)).toBe(false);
    expect(laterTouches('term', [A], 3)).toBe(false);
  });
});
