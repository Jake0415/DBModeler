// 직접 등록 표 순수 함수(SC-11 — 목업 dict-grid.html) — 열 구성 · 도메인 자동 칸 · 단어 분해 · 행 → 바구니 행 · 화면 보정 · 목록 칸 ·
// 행 상태 · 붙여넣기 값 · 고칠 행 · 바구니 표(T-P2-G6F04)
import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy } from '@neodb/domain';
import type { BasketRow } from '../src/pages/dictionary/request/basket';
import {
  abbrOf,
  batchWords,
  bkSetOf,
  blankRow,
  cascadeOf,
  changeRowOf,
  changed,
  chgOf,
  colOf,
  colsOf,
  countOf,
  datalistOf,
  decomp,
  defOf,
  dispOf,
  domClass,
  domList,
  domName,
  editColsOf,
  editProbs,
  editRowOf,
  editable,
  emptyRows,
  entAbbr,
  entSuffix,
  firstMatch,
  fixFmt,
  fixTerm,
  freshState,
  headOf,
  isEmpty,
  itemOf,
  liveClasses,
  pastedValue,
  physOf,
  reflectBasket,
  resolveOpt,
  rowFromItem,
  split,
  stateOf,
  sugDom,
  tabOfParam,
  whyNot,
  withChanges,
  withSel,
  type Built,
  type ColCtx,
  type GridKind,
  type GridRow,
  type Lookup,
  type Prob,
} from '../src/pages/dict-grid/grid';
import { detailOf } from './dictServer';

const POL = defaultCheckPolicy();
const SEP = POL.naming.sep;
let n = 0;
const row = (v: Record<string, string>, o: Partial<GridRow> = {}): GridRow => ({ rid: `t${n++}`, v, ...o });
const lkOf = (o: Partial<Lookup> = {}): Lookup => ({
  pol: POL,
  words: new Map([
    ['제출', { abbr: 'SBMT', ok: true, id: 'W-9' }],
    ['고객', { abbr: 'CUST', ok: false, id: 'W-1' }],
  ]),
  wordCls: new Map(),
  fmtWords: new Set(),
  domains: ['연월일C8', '번호V20', '금액N15,2'],
  domUse: new Map(),
  basket: [],
  scopes: [
    ['공통', '기관 공통'],
    ['HR', '인사'],
  ],
  ...o,
});
const ctx = (rows: Partial<Record<GridKind, GridRow[]>> = {}, o: Partial<Lookup> = {}): ColCtx => ({ lk: lkOf(o), rows: { ...emptyRows(), ...rows } });
const labels = (k: GridKind) => colsOf(k, ctx()).map((c) => c.l);
const col = (k: GridKind, f: string, c: ColCtx = ctx()) => colsOf(k, c).find((x) => x.f === f)!;

describe('직접 등록 표 — 기본', () => {
  it('[SC-11][BH-dict-grid-075] ?tab= 값 → 탭(entity = 엔터티 용어, 모르는 값은 없음)', () => {
    expect(tabOfParam('entity')).toBe('entity-term');
    expect(tabOfParam('domain')).toBe('domain');
    expect(tabOfParam('code')).toBe('code');
    expect(tabOfParam('class')).toBe('class'); // 도메인분류 탭(T-P3-048)
    expect(tabOfParam(null)).toBeNull();
  });
  it('[SC-11][BH-dict-grid-010] 빈 행 — 기본값(형식단어 N · 적용 범위 공통)만 있으면 빈 행', () => {
    const r = blankRow('word');
    expect(r.v).toEqual({ fmt: 'N', scope: '공통' });
    expect(isEmpty('word', r)).toBe(true);
    expect(isEmpty('word', row({ fmt: 'Y', scope: '공통' }))).toBe(false);
    expect(isEmpty('term', row({ scope: '공통', name: ' ' }))).toBe(true);
    expect(defOf('word', 'fmt')).toBe('N');
    // 첫 탭은 도메인분류(목업 fresh() — F-1325 · F-1236)
    expect(freshState()).toMatchObject({ ver: 3, mode: 'new', tab: 'class', edit: [], bk: null });
    expect(split(' 가, 나 ,,')).toEqual(['가', '나']);
  });
});

describe('직접 등록 표 — 열 구성', () => {
  it('[SC-11][BH-dict-grid-015][BH-dict-grid-017][BH-dict-grid-019][BH-dict-grid-029] 종류별 열 이름(목업 COLS)', () => {
    expect(labels('word')).toEqual(['단어명', '영문약어명', '영문명', '형식단어', '이음동의어', '금칙어', '적용 범위', '설명']);
    expect(labels('domain')).toEqual(['도메인분류', '타입', '길이', '소수점', '도메인명', '물리 타입', '도메인그룹', '허용 값', '보안 속성', '적용 범위', '설명']);
    expect(labels('term')).toEqual(['용어명', '영문약어명', '도메인', '영문명', '적용 범위', '설명']);
    expect(labels('entity-term')).toEqual(['엔터티명', '물리명', '적용 범위', '설명']);
    expect(colsOf('domain', ctx()).filter((c) => c.calc).map((c) => c.l)).toEqual(['도메인명', '물리 타입', '도메인그룹']);
  });
  it('[SC-11][BH-dict-grid-018] 도메인 — 길이 · 소수점 흐림, 도메인명 · 물리 타입 자동', () => {
    const len = col('domain', 'len');
    const sc = col('domain', 'sc');
    expect([len.dis!(row({ ty: 'D' })), len.dis!(row({ ty: 'T' })), len.dis!(row({ ty: 'V' }))]).toEqual([true, true, false]);
    expect([sc.dis!(row({ ty: 'N' })), sc.dis!(row({ ty: 'V' })), sc.dis!(row({}))]).toEqual([false, true, true]);
    expect([domName({ cls: '코드', ty: 'C', len: '3' }), physOf({ cls: '코드', ty: 'C', len: '3' })]).toEqual(['코드C3', 'CHAR(3)']);
    expect([domName({ cls: '금액', ty: 'N', len: '15', sc: '2' }), physOf({ ty: 'N', len: '15', sc: '2' })]).toEqual(['금액N15,2', 'NUMBER(15,2)']);
    expect([domName({ cls: '일자', ty: 'D', len: '8' }), physOf({ ty: 'D' }), physOf({ ty: 'T' })]).toEqual(['일자D', 'DATE', 'TIMESTAMP']);
    expect([domName({}), physOf({}), physOf({ ty: 'V' })]).toEqual(['', '', 'VARCHAR2(?)']);
    expect(col('domain', 'name').calc!(row({ cls: '명', ty: 'V', len: '100' }))).toBe('명V100');
  });
  it('[SC-11][BH-dict-grid-085] 도메인분류 목록 — 사전 분류 + 바구니의 새 분류 ‘(바구니)’', () => {
    const bk: BasketRow[] = [{ key: 'a', kind: 'domain', op: 'add', name: '코드C3', abbr: '' }];
    const c = ctx({}, { basket: bk });
    expect(liveClasses(c.lk)).toEqual(['금액', '번호', '연월일']);
    const o = col('domain', 'cls', c).opts!(null);
    expect(o[0]).toEqual(['', '선택']);
    expect(o[o.length - 1]).toEqual(['코드', '코드 (바구니)']);
    expect(datalistOf(col('domain', 'cls', c), null).pop()).toEqual(['코드', '(바구니)']);
  });
  it('[SC-11][BH-dict-grid-070] 고칠 행 열 — 칸 이름 = 문제 칸 이름, 목록 칸', () => {
    const E = editColsOf('word', ctx());
    expect(E.map((c) => c.l)).toEqual(['단어명', '영문약어명', '영문명', '형식단어', '적용 범위', '설명', '이음동의어', '금칙어']);
    expect(E.map((c) => c.key)).toEqual(['name', 'abbr', 'eng', 'fmt', 'scope', 'desc', 'syn', 'forbid']);
    expect(E.find((c) => c.l === '형식단어')!.sel).toBe(true);
    expect(E.find((c) => c.l === '적용 범위')!.cb).toBe(true);
    expect(editColsOf('term', ctx()).find((c) => c.l === '도메인')!.list).toBe(true);
    expect(editColsOf('domain', ctx()).find((c) => c.l === '보안 속성')!.opts!(null)[0]).toEqual(['없음', '없음']);
    expect(colOf(E, 'abbr')).toBe(1);
    expect(colOf(colsOf('word', ctx()), 'syn')).toBe(4);
    expect(colOf(colsOf('word', ctx()), '@fmt')).toBe(3);
    expect(colOf(colsOf('domain', ctx()), 'cls')).toBe(-1);
  });
});

describe('직접 등록 표 — 단어 분해', () => {
  const words = [row({ name: '일자', abbr: 'dt' }), row({ name: '순번', abbr: '' }), row({ name: ' ' })];
  const bw = batchWords(words);
  it('[SC-11][BH-dict-grid-020][BH-dict-grid-021] 사전 단어 + 표에 쓴 단어(작성 중)로 나누고 약어 조합을 만든다', () => {
    expect([...bw]).toEqual([
      ['일자', 'DT'],
      ['순번', ''],
    ]);
    const p = decomp('제출일자', bw, lkOf());
    expect(p).toEqual([
      { w: '제출', abbr: 'SBMT', ok: true },
      { w: '일자', abbr: 'DT', ok: true, nw: true },
    ]);
    expect(abbrOf(p, SEP)).toBe(`SBMT${SEP}DT`);
    expect(decomp('고객', bw, lkOf())[0]).toMatchObject({ w: '고객', abbr: 'CUST', ok: false });
  });
  it('[F-719][BH-dict-grid-021] 표에 약어 없이 쓴 단어가 승인된 사전 단어와 같으면 사전 값 — 승인 전이면 표 단어(빈 약어), 약어를 쓰면 표 값(목업 decomp 228)', () => {
    const bw2 = batchWords([row({ name: '제출', abbr: '' }), row({ name: '고객', abbr: '' }), row({ name: '번호', abbr: 'nb' })]);
    // 제출 = 승인 사전 단어 → 사전 값
    expect(decomp('제출', bw2, lkOf())).toEqual([{ w: '제출', abbr: 'SBMT', ok: true }]);
    // 고객 = 승인 전 사전 단어 → 표 단어(약어 없음 · 작성 중)
    expect(decomp('고객', bw2, lkOf())).toEqual([{ w: '고객', abbr: '', ok: true, nw: true }]);
    // 약어를 쓴 표 단어는 그대로 표 값
    expect(decomp('번호', bw2, lkOf())).toEqual([{ w: '번호', abbr: 'NB', ok: true, nw: true }]);
  });
  it('[SC-11][BH-dict-grid-022][BH-dict-grid-023] 모르는 조각은 미등록, 약어 없이 쓴 단어도 조각으로', () => {
    const p = decomp('제출가나순번', bw, lkOf());
    expect(p.map((x) => [x.w, !!x.unknown, !!x.nw])).toEqual([
      ['제출', false, false],
      ['가나', true, false],
      ['순번', false, true],
    ]);
    expect(abbrOf(p, SEP)).toBe(`SBMT${SEP}?${SEP}?`);
  });
  it('[SC-11][BH-dict-grid-029] 엔터티 — 분류어를 뗀 앞부분 + 분류어 약어', () => {
    const sfx = POL.model.entitySuffix.filter((x) => x.w)[0]!;
    const name = `제출${sfx.w}`;
    expect(entSuffix(name, POL)).toEqual(sfx);
    expect(entSuffix(sfx.w, POL)).toBeNull();
    expect(entAbbr(name, bw, lkOf())).toBe(`SBMT${SEP}${sfx.a}`);
    expect(entAbbr('제출', bw, lkOf())).toBe('SBMT');
    expect(entAbbr(' ', bw, lkOf())).toBe('');
    expect(headOf('entity-term', name, POL)).toBe('제출');
    expect(headOf('term', name, POL)).toBe(name);
    expect(col('entity-term', 'abbr', ctx({ word: words })).calc!(row({ name }))).toBe(`SBMT${SEP}${sfx.a}`);
  });
});

describe('직접 등록 표 — 행 → 바구니 행', () => {
  it('[SC-11][MD-14][BH-dict-grid-078] 종류별 바구니 행 — 약어 대문자 · 도메인 이름/물리 타입 · 용어 구성 단어 · 바구니 키 유지', () => {
    const c = ctx({ word: [row({ name: '일자', abbr: 'DT' })] });
    expect(itemOf('word', row({ name: ' 제출 ', abbr: 'sbmt', fmt: 'Y', syn: '내다, 올리다', scope: 'HR' }, { bkey: 'k9' }), c)).toEqual({
      key: 'k9',
      kind: 'word',
      op: 'add',
      name: '제출',
      abbr: 'SBMT',
      vals: { fmt: 'Y', syn: '내다, 올리다', scope: 'HR' },
      from: '직접 등록',
    });
    const term = itemOf('term', row({ name: '제출일자', abbr: 'SBMT_DT', dom: '' }, { dsug: '연월일C8' }), c);
    expect(term).toMatchObject({ kind: 'term', name: '제출일자', abbr: 'SBMT_DT', dom: '연월일C8', parts: ['제출', '일자'], vals: { scope: '공통' } });
    expect(itemOf('term', row({ name: '가나' }), c).parts).toBeUndefined();
    expect(itemOf('entity-term', row({ name: '제출' }), c)).toMatchObject({ kind: 'entity-term', abbr: 'SBMT', dom: '엔터티 용어' });
    expect(itemOf('domain', row({ cls: '코드', ty: 'C', len: '3', sec: '개인정보' }), c)).toMatchObject({ kind: 'domain', name: '코드C3', abbr: '', dom: 'CHAR(3)', vals: { cls: '코드', dataType: 'C', len: '3', sec: '개인정보', scope: '공통' } });
  });
});

describe('직접 등록 표 — 화면 보정', () => {
  const c = ctx({ word: [row({ name: '일자', abbr: 'DT', fmt: 'Y' }), row({ name: '순번', abbr: '' })] });
  const srv: Prob[] = [
    { f: 'name', lvl: 'block', msg: '미등록 단어: 일자' },
    { f: 'abbr', lvl: 'warn', msg: '영문약어명은 단어 약어 조합 SBMT_?여야 함' },
    { f: 'name', lvl: 'warn', msg: '형식단어로 끝나지 않음' },
    { f: 'dom', lvl: 'block', msg: '도메인이 비어 있음' },
  ];
  const it0 = (name: string, abbr: string): BasketRow => ({ key: 'x', kind: 'term', op: 'add', name, abbr });
  it('[SC-11][BH-dict-grid-021][BH-dict-grid-022] 표에 쓴 단어를 알면 서버의 미등록 · 약어 조합 · 형식단어 끝 지적을 다시 판정', () => {
    expect(fixTerm('term', it0('제출일자', `SBMT${SEP}DT`), srv, c)).toEqual([{ f: 'dom', lvl: 'block', msg: '도메인이 비어 있음' }]);
    const bad = fixTerm('term', it0('제출일자', 'XX'), [], c);
    expect(bad).toHaveLength(POL.naming.composeLvl === 'off' ? 0 : 1);
    if (bad[0]) expect(bad[0]).toMatchObject({ f: 'abbr', msg: `영문약어명은 단어 약어 조합 SBMT${SEP}DT여야 함` });
    expect(fixTerm('term', it0('제출일자', `SBMT${SEP}DT`), [{ f: 'dom', lvl: 'block', msg: "도메인 '없는도메인ZZ'이 사전에 없음" }], c)).toEqual([{ f: 'dom', lvl: 'block', msg: '도메인 ‘없는도메인ZZ’이 사전에 없음' }]);
    expect(fixTerm('term', it0('제출가나', ''), srv, c)[0]).toEqual({ f: 'name', lvl: 'block', msg: '미등록 단어: 가나 — 단어 탭에 같이 작성하세요' });
  });
  it('[SC-11][BH-dict-grid-023] 작성 중인 단어의 약어가 비면 경고', () => {
    const ps = fixTerm('term', it0('제출순번', ''), [], c);
    expect(ps[ps.length - 1]).toEqual({ f: 'name', lvl: 'warn', msg: '작성 중인 단어의 영문약어명이 비어 있음: 순번' });
  });
  it('[SC-11][BH-dict-grid-029] 엔터티 용어 — 분류어를 붙인 약어와 비교', () => {
    const sfx = POL.model.entitySuffix.filter((x) => x.w)[0]!;
    const e: BasketRow = { key: 'e', kind: 'entity-term', op: 'add', name: `제출${sfx.w}`, abbr: `SBMT${SEP}${sfx.a}` };
    expect(fixTerm('entity-term', e, [], c)).toEqual([]);
  });
  it('[SC-11][BH-dict-grid-016] 형식단어 분류 연결 경고는 분류 화면 안내로', () => {
    const out = fixFmt([
      { f: 'fmt', lvl: 'block', msg: '형식단어 — 연결할 도메인분류가 없음' },
      { f: 'abbr', lvl: 'block', msg: '영문약어명이 비어 있음' },
    ]);
    expect(out[0]).toEqual({ f: 'fmt', lvl: 'warn', msg: '형식단어 — 분류 연결은 도메인 그룹 · 분류 화면(또는 도메인분류 탭의 연결 형식단어)에서 합니다' });
    expect(out[1]!.lvl).toBe('block');
  });
  it('[SC-11][BH-dict-grid-035] 목록 칸에 목록에 없는 값 — 그 칸을 막고 그 칸의 다른 지적은 뺀다(입력 중 · 흐린 칸은 판정 안 함)', () => {
    const cols = colsOf('word', ctx());
    const r = row({ name: '제출', fmt: 'Q', scope: '공통' });
    const ps: Prob[] = [
      { f: 'fmt', lvl: 'warn', msg: '형식단어 경고' },
      { f: 'abbr', lvl: 'block', msg: '영문약어명이 비어 있음' },
    ];
    expect(withSel(cols, r, false, ps, null)).toEqual([{ f: '@fmt', lvl: 'block', msg: '선택할 수 없는 값 ‘Q’ — 목록에서 고르세요' }, ps[1]]);
    expect(withSel(cols, r, false, ps, { rid: r.rid, f: 'fmt' })).toEqual(ps);
    expect(withSel(cols, row({ name: '제출', fmt: 'Y', scope: 'HR' }), false, ps, null)).toEqual(ps);
    const d = colsOf('domain', ctx());
    expect(withSel(d, row({ cls: '없는분류', ty: 'V' }), false, [], null).map((p) => p.f)).toEqual(['@cls']);
    const e = { ...editRowOf(detailOf('word', { id: 'W-2' })) };
    e.orig['적용 범위'] = '옛값';
    e.cur['적용 범위'] = '옛값';
    expect(withSel(editColsOf('word', ctx()), e, true, [], null)).toEqual([]);
    e.cur['적용 범위'] = '모름';
    expect(withSel(editColsOf('word', ctx()), e, true, [], null).map((p) => p.f)).toEqual(['@적용 범위']);
  });
});

describe('직접 등록 표 — 목록 칸', () => {
  const sc = col('word', 'scope');
  it('[SC-11][BH-dict-grid-035][BH-dict-grid-042] 값 · 이름 → 값, 빈 값, 고를 수 없는 값', () => {
    expect(resolveOpt(sc, null, '인사')).toBe('HR');
    expect(resolveOpt(sc, null, 'hr')).toBe('HR');
    expect(resolveOpt(sc, null, ' ')).toBe('');
    expect(resolveOpt(sc, null, '없는곳')).toBeNull();
    expect(dispOf(sc, null, '공통')).toBe('기관 공통');
    expect(dispOf(sc, null, '모름')).toBe('모름');
    expect(dispOf(col('domain', 'cls'), null, '')).toBe('');
    expect(datalistOf(sc, null)).toEqual([
      ['기관 공통', ''],
      ['인사', ''],
    ]);
  });
  it('[SC-11][BH-dict-grid-042] 첫 맞는 값 — 앞부분 일치 먼저, 다음 포함', () => {
    const L = [
      ['a', '기관 공통'],
      ['b', '공통 코드'],
    ] as const;
    expect(firstMatch(L, '공통')).toEqual(L[1]);
    expect(firstMatch(L, '관')).toEqual(L[0]);
    expect(firstMatch(L, 'B')).toEqual(L[1]);
    expect(firstMatch(L, '')).toBeNull();
    expect(firstMatch(L, '없음')).toBeNull();
  });
  it('[SC-11][BH-dict-grid-026][BH-dict-grid-085] 용어 도메인 목록(사전 · 작성 중 · 바구니)과 추천 도메인(끝 단어 분류)', () => {
    const rows = { ...emptyRows(), domain: [row({ cls: '코드', ty: 'C', len: '3' }), row({})], word: [row({ name: '일자', abbr: 'DT' })] };
    const lk = lkOf({ domains: ['엔터티 용어', '연월일C8', '번호V20'], basket: [{ key: 'b', kind: 'domain', op: 'add', name: '여부C1', abbr: '' }], wordCls: new Map([['제출', '번호'], ['고객', null]]) });
    expect(domList(rows, lk)).toEqual([
      ['연월일C8', ''],
      ['번호V20', ''],
      ['코드C3', '(작성 중)'],
      ['여부C1', '(바구니)'],
    ]);
    expect(sugDom('고객제출', rows, lk)).toBe('번호V20');
    // 그 분류에서 용어가 가장 많이 쓰는 도메인(쓰는 수가 같으면 목록 순서)
    const many = lkOf({ domains: ['번호V20', '번호C10', '번호N5'], wordCls: new Map([['제출', '번호']]), domUse: new Map([['번호V20', 1], ['번호C10', 7], ['번호N5', 7]]) });
    expect(sugDom('고객제출', rows, many)).toBe('번호C10');
    expect(domClass('번호C10')).toBe('번호');
    expect(domClass('엔터티 용어')).toBeNull();
    expect(sugDom('제출고객', rows, lk)).toBe('');
    expect(sugDom('제출가', rows, lk)).toBe('');
    expect(sugDom('', rows, lk)).toBe('');
  });
});

describe('직접 등록 표 — 행 상태 · 집계', () => {
  const B: Prob = { f: 'abbr', lvl: 'block', msg: 'x' };
  const W: Prob = { f: 'name', lvl: 'warn', msg: 'y' };
  it('[SC-11][BH-dict-grid-037][BH-dict-grid-047][BH-dict-grid-076] 빈 행 · 담김 · 오류 · 경고 · 정상, 빈 행은 세지 않는다', () => {
    const full = row({ name: '제출', abbr: 'SBMT' });
    const st = [stateOf(blankRow('word'), 'word', false, [B]), stateOf({ ...full, sent: true }, 'word', false, [B]), stateOf(full, 'word', false, [B, W]), stateOf(full, 'word', false, [W]), stateOf(full, 'word', false, [])];
    expect(st).toEqual(['empty', 'sent', 'err', 'warn', 'ok']);
    expect(countOf(st)).toEqual({ n: 4, ok: 1, warn: 1, err: 1, sent: 1 });
  });
  it('[SC-11][BH-dict-grid-070] 고칠 행 — 바꾼 칸이 없으면 ‘변경 없음’', () => {
    const e = editRowOf(detailOf('word', { id: 'W-2' }));
    expect(stateOf(e, 'word', true, [B])).toBe('none');
    expect(countOf(['none'])).toMatchObject({ n: 1, ok: 0 });
    e.cur['설명'] = '바뀜';
    expect(stateOf(e, 'word', true, [])).toBe('ok');
    expect(stateOf({ ...e, sent: true }, 'word', true, [])).toBe('sent');
  });
});

describe('직접 등록 표 — 붙여넣기 값', () => {
  it('[SC-11][BH-dict-grid-050] 목록 칸 — y · 아니오 → Y · N, 타입 이름 → 약어, 맞는 게 없으면 그대로 두고 bad', () => {
    const r = blankRow('word');
    const fmt = col('word', 'fmt');
    expect(pastedValue(fmt, r, 'y', 'N')).toEqual({ v: 'Y', bad: false });
    expect(pastedValue(fmt, r, '아니오', 'N')).toEqual({ v: 'N', bad: false });
    expect(pastedValue(fmt, r, '', 'N')).toEqual({ v: 'N', bad: false });
    expect(pastedValue(fmt, r, '몰라', 'N')).toEqual({ v: '몰라', bad: true });
    const ty = col('domain', 'ty');
    expect(pastedValue(ty, r, '숫자', '').v).toBe('N');
    expect(pastedValue(ty, r, 'varchar2', '').v).toBe('V');
    expect(pastedValue(ty, r, 'c 고정문자', '').v).toBe('C');
    expect(pastedValue(ty, r, 'BLOB', '')).toEqual({ v: 'BLOB', bad: true });
    expect(pastedValue(col('domain', 'sec'), r, '없음', '')).toEqual({ v: '', bad: false });
    expect(pastedValue(col('word', 'scope'), r, '인사', '공통')).toEqual({ v: 'HR', bad: false });
    expect(pastedValue(col('word', 'scope'), r, '화성', '공통')).toEqual({ v: '화성', bad: true });
  });
  it('[SC-11][BH-dict-grid-049] 글 칸 — 앞뒤 공백을 떼고, 영문약어명은 대문자', () => {
    expect(pastedValue(col('word', 'abbr'), blankRow('word'), ' sbmt ', '')).toEqual({ v: 'SBMT', bad: false });
    expect(pastedValue(col('word', 'name'), blankRow('word'), ' 제출 ', '')).toEqual({ v: '제출', bad: false });
  });
});

describe('직접 등록 표 — 고칠 행', () => {
  const word = () =>
    editRowOf(
      detailOf('word', {
        id: 'W-1',
        name: '고객',
        abbr: 'CUST',
        relations: { words: { items: [], total: 0 }, terms: { items: [{ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO' }, { id: 'T-2', kind: 'term', name: '주문번호', abbr: 'ORD_NO' }], total: 2 }, domain: null, codes: { items: [], total: 0 } },
      }),
    );
  it('[SC-11][MD-15][BH-dict-grid-070] 원래 값 · 바뀐 칸만 변경 행으로', () => {
    const r = word();
    expect(r).toMatchObject({ id: 'W-1', k: 'word', oname: '고객', abbr: 'CUST', use: 2 });
    expect(r.orig).toMatchObject({ 단어명: '고객', 영문약어명: 'CUST', 형식단어: 'Y', '적용 범위': '공통', 설명: '고객을 구별하는 번호' });
    expect(changed(r)).toEqual([]);
    r.cur['설명'] = ' 바뀐 설명 ';
    r.cur['영문약어명'] = 'cst';
    expect(changed(r)).toEqual(['영문약어명', '설명']);
    expect(chgOf(r)).toEqual({ 영문약어명: ['CUST', 'CST'], 설명: ['고객을 구별하는 번호', '바뀐 설명'] });
    expect(changeRowOf({ ...r, bkey: 'k3' })).toMatchObject({ key: 'k3', kind: 'word', op: 'change', id: 'W-1', name: '고객', abbr: 'CUST' });
    expect(editRowOf(detailOf('term', { id: 'T-1' })).dom).toBe('번호V20');
  });
  it('[SC-11][BH-dict-grid-064] 고칠 수 있는 항목 — 기관 · 승인된 판 · 이 화면 종류', () => {
    const P = [{ docId: 'REQ-2026-0009' }];
    expect(editable({ src: 'org', ver: 1, kind: 'word', pending: [] })).toBe(true);
    expect(editable({ src: 'common', ver: 1, kind: 'word', pending: [] })).toBe(false);
    expect(editable({ src: 'org', ver: 0, kind: 'word', pending: [] })).toBe(false);
    // 코드 — 기관 코드는 고치고(T-P3-903), 공통(행정표준) 코드는 원문이라 못 고친다
    expect(editable({ src: 'org', ver: 1, kind: 'code', pending: [] })).toBe(true);
    expect(editable({ src: 'common', ver: 1, kind: 'code', pending: [] })).toBe(false);
    expect(editable({ src: 'org', ver: 1, kind: 'word', pending: P })).toBe(false);
    // [TPG6F04-07] 뺀 사유(목업 addEditIds why)
    expect(whyNot(null, '원문')).toBe('없음');
    expect(whyNot({ src: 'org', ver: 1, kind: 'word', pending: P }, '원문')).toBe('REQ-2026-0009 신청 중');
    expect(whyNot({ src: 'org', ver: 1, kind: 'word', pending: [{}] }, '원문')).toBe('신청 중');
    expect(whyNot({ src: 'common', ver: 1, kind: 'code', pending: [] }, '원문')).toBe('원문');
    expect(whyNot({ src: 'common', ver: 1, kind: 'word', pending: [] }, '원문')).toBe('공통 표준');
    expect(whyNot({ src: 'org', ver: 0, kind: 'word', pending: [] }, '원문')).toBe('승인 전');
    expect(whyNot({ src: 'org', ver: 1, kind: '새종류' as never, pending: [] }, '원문')).toBe('이 화면에서 고치지 않는 종류');
  });
  it('[SC-11][BH-dict-grid-071] 바꾼 칸의 지적만 — 자기 이름 · 자기 동의어 겹침은 빼고, 이름을 바꾸면 과거 이름 경고', () => {
    const r = word();
    const ps: Prob[] = [
      { f: 'name', lvl: 'block', msg: "같은 이름 '고객'이 사전에 있음 (W-1)" },
      { f: 'abbr', lvl: 'block', msg: '영문약어명 겹침' },
      { f: 'syn', lvl: 'warn', msg: "이음동의어 '손님번호'가 다른 항목과 겹침" },
      { f: 'syn', lvl: 'warn', msg: "이음동의어 '새말'이 다른 항목과 겹침" },
      { f: 'desc', lvl: 'warn', msg: "설명에 '고객' 포함" },
    ];
    expect(editProbs(r, ps)).toEqual([]);
    r.cur['단어명'] = '손님';
    expect(editProbs(r, ps)).toEqual([{ f: 'name', lvl: 'warn', msg: '과거 이름으로 남습니다 · 사용처 2곳 재검토' }]);
    r.cur['금칙어'] = '새말';
    r.cur['설명'] = '바뀜';
    expect(editProbs(r, ps).map((p) => p.msg)).toEqual(["이음동의어 '새말'이 다른 항목과 겹침", '과거 이름으로 남습니다 · 사용처 2곳 재검토']);
    const tm = editRowOf(detailOf('term', { id: 'T-1' }));
    tm.cur['용어명'] = '고객순번';
    expect(editProbs(tm, [ps[1]!]).map((p) => p.f)).toEqual(['abbr', 'name']);
  });
  it('[SC-11][BH-dict-grid-072] 단어 이름 · 약어를 바꾸면 그 단어를 쓰는 용어의 전 → 후', () => {
    const r = word();
    expect(cascadeOf(r, '_')).toEqual([]);
    r.cur['영문약어명'] = 'CST';
    expect(cascadeOf(r, '_')).toEqual([{ name: '고객번호', ab: ['CUST_NO', 'CST_NO'] }]);
    r.cur['단어명'] = '손님';
    expect(cascadeOf(r, '_')).toEqual([{ name: '고객번호', nm: ['고객번호', '손님번호'], ab: ['CUST_NO', 'CST_NO'] }]);
    expect(cascadeOf({ ...r, sent: true }, '_')).toEqual([]);
    expect(cascadeOf(editRowOf(detailOf('term', { id: 'T-1' })), '_')).toEqual([]);
  });
});

describe('직접 등록 표 — 바구니 표', () => {
  const items: BasketRow[] = [
    { key: 'a', kind: 'domain', op: 'add', name: '코드C3', abbr: '', vals: { allow: 'A, B', sec: '개인정보' } },
    { key: 'b', kind: 'word', op: 'add', name: '제출', abbr: 'SBMT', vals: { fmt: 'Y', scope: 'HR', eng: 'Submit' } },
    { key: 'c', kind: 'word', op: 'change', id: 'W-1', ver: 3, name: '고객', chg: { 설명: ['사람', '손님'] } },
    { key: 'd', kind: 'word', op: 'retire', id: 'W-2', ver: 1, name: '번호' },
    { key: 'e', kind: 'term', op: 'add', name: '제출일자', abbr: 'SBMT_DT', dom: '연월일C8' },
    { key: 'f', kind: 'code', op: 'add', name: '상태코드', abbr: '' },
    { key: 'g', kind: 'word', op: 'change', id: 'W-9', ver: 1, name: '없음', chg: {} },
  ];
  it('[SC-11][BH-dict-grid-081] 바구니 행 → 표 행(도메인은 이름을 분류 · 타입 · 길이로)', () => {
    expect(rowFromItem(items[0]!)).toMatchObject({ bkey: 'a', v: { cls: '코드', ty: 'C', len: '3', allow: 'A, B', sec: '개인정보', scope: '공통' } });
    expect(rowFromItem(items[0]!)!.v.name).toBeUndefined();
    expect(rowFromItem(items[1]!)!.v).toMatchObject({ name: '제출', abbr: 'SBMT', fmt: 'Y', scope: 'HR', eng: 'Submit' });
    // [TPG6F04-03][TPG6F04-R1-10] 바구니에 적힌 용어 약어 — 불러올 때 값을 적어 둔다(손대지 않으면 그대로, 따라갈지는 autoAbbr)
    expect(rowFromItem(items[4]!)).toMatchObject({ an: '제출일자', ld: { name: '제출일자', abbr: 'SBMT_DT' }, v: { dom: '연월일C8' } });
    expect(rowFromItem(items[4]!)!.abbrT).toBeUndefined();
    expect(rowFromItem({ key: 'h', kind: 'domain', op: 'add', name: '자유이름', abbr: '' })!.v.cls).toBe('자유이름');
    expect(rowFromItem({ key: 'i', kind: 'domain', op: 'add', name: '', abbr: '', vals: { cls: '금액', dataType: 'N', len: '15', scale: '2' } })!.v).toMatchObject({ cls: '금액', ty: 'N', len: '15', sc: '2' });
    expect(rowFromItem(items[2]!)).toBeNull();
    expect(rowFromItem(items[5]!)).toMatchObject({ bkey: 'f', v: { name: '상태코드', scope: '공통', ctype: '자체' }, vals: [] });
  });
  it('[SC-11][BH-dict-grid-081][BH-dict-grid-082] 바구니 → 표: 추가 행 = 신규 표, 변경 행 = 고칠 행(바꾼 값 얹음), 나머지는 건너뜀', () => {
    const det = new Map([['W-1', detailOf('word', { id: 'W-1', name: '고객', abbr: 'CUST' })]]);
    const B = bkSetOf(items, '2026-12-09T00:00:00Z', undefined, det);
    expect(B.keys).toEqual(['a', 'b', 'c', 'e', 'f']);
    expect(B.skip).toBe(2);
    expect(B.view).toBe('new');
    expect([B.rows.word.length, B.rows.domain.length, B.rows.term.length]).toEqual([1, 1, 1]);
    expect(B.edit[0]).toMatchObject({ id: 'W-1', bkey: 'c', cur: { 설명: '손님' }, orig: { 설명: '고객을 구별하는 번호' } });
    expect(bkSetOf([items[2]!], 'x', undefined, det).view).toBe('edit');
    expect(bkSetOf([items[2]!], 'x', 'new', new Map()).skip).toBe(1);
    expect(bkSetOf([{ ...items[2]!, chg: { 없는칸: ['a', 'b'] } }], 'x', undefined, det).skip).toBe(1);
    expect(withChanges(editRowOf(det.get('W-1')!), undefined).cur['설명']).toBe('고객을 구별하는 번호');
  });
  const word = (key: string, name: string, abbr = 'AB'): BasketRow => ({ key, kind: 'word', op: 'add', name, abbr });
  it('[SC-11][BH-dict-grid-084] [바구니에 반영] — 고친 행은 바꾸고, 비운 행은 빼고, 오류 행은 그대로, 새 행은 더한다', () => {
    const cur = [word('k1', '에이'), word('k2', '비'), word('k3', '씨'), word('k4', '디')];
    const built = new Map<string, Built>([
      ['k1', word('zz', '에이', 'AA')],
      ['k2', null],
      ['k3', 'keep'],
    ]);
    const r = reflectBasket(cur, ['k1', 'k2', 'k3'], built, [word('n1', '이'), word('n2', '디')]);
    expect(r.items.map((x) => [x.key, x.name, x.abbr])).toEqual([
      ['k1', '에이', 'AA'],
      ['k3', '씨', 'AB'],
      ['k4', '디', 'AB'],
      ['n1', '이', 'AB'],
    ]);
    expect(r).toMatchObject({ upd: 1, rm: 1, add: 1, dup: 1 });
    expect(reflectBasket(cur, ['k1'], new Map<string, Built>([['k1', word('k1', '에이')]]), []).upd).toBe(0);
  });
  it('[SC-11][BH-dict-grid-084] 같은 항목(id)의 변경이 이미 있으면 새로 더하지 않는다', () => {
    const chg: BasketRow = { key: 'c1', kind: 'word', op: 'change', id: 'W-1', ver: 1, name: '고객', chg: { 설명: ['a', 'b'] } };
    expect(reflectBasket([chg], [], new Map(), [{ ...chg, key: 'c2' }])).toMatchObject({ dup: 1, add: 0 });
  });
});
