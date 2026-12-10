// 사전 신청 — 검사 문맥 연결(202b) · 단어 변경 따라가기 · 도메인 폼 선택지 · 초안 시각 · 반려 사유(T-P2-G6F03)의 순수 함수 시험.
import { describe, expect, it } from 'vitest';
import type { DictSearchItem, DictSearchPage } from '@neodb/api-client';
import { defaultCheckPolicy } from '@neodb/domain';
import { searchItem } from './dictServer';
import { abbrOwner, loadDictCtx, similarWord, srcName, toDictEntry } from '../src/pages/dictionary/request/ctx';
import { chgNote, wordCascade, type TermRef } from '../src/pages/dictionary/request/cascade';
import { rulesCheckPort } from '../src/pages/dictionary/request/check';
import { nowStr } from '../src/pages/dictionary/request/drafts';
import { DEFAULT_CLASSES, DEFAULT_GROUPS, DOMAIN_TYPES, domainName, groupsOf, typeLabel, typeSpec } from '../src/pages/dictionary/request/forms';
import { redoRows } from '../src/pages/dictionary/request/redo';

const W = (id: string, name: string, abbr: string, o: Partial<DictSearchItem> = {}) => searchItem({ id, kind: 'word', name, abbr, ver: 1, ...o });
const page = (items: DictSearchItem[], nextCursor: string | null = null): DictSearchPage => ({ items, nextCursor }) as DictSearchPage;

describe('사전 문맥 모으기(ctx.ts — 202b)', () => {
  it('[BH-dictionary-121] 단어 · 도메인을 쪽 넘김으로 끝까지 모은다(커서를 그대로 넘김)', async () => {
    const asked: string[] = [];
    const ctx = await loadDictCtx(async (q) => {
      asked.push(`${q.kind}:${q.cursor ?? ''}:${q.limit}`);
      if (q.kind === 'word') return q.cursor ? page([W('W-2', '번호', 'NO')]) : page([W('W-1', '고객', 'CUST'), searchItem({ id: 'T-9', kind: 'term', name: '끼어든용어', abbr: 'X' })], '1');
      return page([searchItem({ id: 'D-1', kind: 'domain', name: '번호V20', abbr: '', src: 'common' })]);
    });
    expect(asked.sort()).toEqual(['domain::200', 'word:1:200', 'word::200']);
    // 종류가 다른 행은 버린다
    expect(ctx!.dict.map((x) => x.id)).toEqual(['W-1', 'W-2', 'D-1']);
  });
  it('[BH-dictionary-121] 한 쪽이라도 못 읽으면 null — 부분 사전으로 판정하지 않는다', async () => {
    expect(await loadDictCtx(async (q) => (q.kind === 'word' ? null : page([])))).toBeNull();
    expect(await loadDictCtx(async (q) => (q.kind === 'word' ? (q.cursor ? null : page([W('W-1', '고객', 'CUST')], '1')) : page([])))).toBeNull();
  });
  it('[BH-dictionary-121] 목록 행 → 검사 사전 항목(사용 중지는 retired · 출처 이름)', () => {
    const e = toDictEntry(W('W-1', '고객', 'CUST', { status: 'retired', src: 'org', ver: 4 }));
    expect(e).toEqual({ id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 4, status: 'retired', src: 'org' });
    expect(toDictEntry(W('W-2', '번호', 'NO', { src: 'common' })).status).toBe('active');
    expect(srcName(e)).toBe('기관');
    expect(srcName(toDictEntry(W('W-2', '번호', 'NO', { src: 'common' })))).toBe('공통');
  });
  const ctx = { dict: [toDictEntry(W('W-1', '고객', 'CUST')), toDictEntry(W('W-0', '미승인', 'CUSTX', { ver: 0 })), toDictEntry(searchItem({ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUSTM' }))] };
  it('[BH-dictionary-137] 비슷한 표준 — 약어 3자 이상 · 앞 4자가 겹치는 다른 단어(같은 약어 · 승인 전 · 다른 종류 제외)', () => {
    expect(similarWord(ctx, 'custm')!.name).toBe('고객');
    expect(similarWord(ctx, 'CUS')!.name).toBe('고객');
    expect(similarWord(ctx, 'CU')).toBeNull();
    expect(similarWord(ctx, 'CUST')).toBeNull();
    expect(similarWord(ctx, 'ABCD')).toBeNull();
    expect(similarWord(null, 'CUSTM')).toBeNull();
  });
  it('[BH-dictionary-139] 다른 단어가 쓰는 약어 — 이름이 같으면(자기 자신) 아니다', () => {
    expect(abbrOwner(ctx, '손님', 'CUST')!.name).toBe('고객');
    expect(abbrOwner(ctx, '고객', 'CUST')).toBeNull();
    expect(abbrOwner(ctx, '손님', 'CUSTX')).toBeNull();
    expect(abbrOwner(null, '손님', 'CUST')).toBeNull();
  });
});

describe('분석 결과(check.ts analyze — 미등록 · 바구니 · 엔터티 분류어)', () => {
  const port = rulesCheckPort({ dict: [toDictEntry(W('W-1', '고객', 'CUST')), toDictEntry(W('W-2', '번호', 'NO'))] });
  it('[BH-dictionary-122][BH-dictionary-123] 사전 단어로 나뉘면 ok · 약어를 구분자로 결합', () => {
    const a = port.analyze('고객번호', 'term', [])!;
    expect(a.parts.map((p) => p.w)).toEqual(['고객', '번호']);
    expect(a).toMatchObject({ ok: true, abbr: 'CUST_NO', unknown: [], pending: [] });
  });
  it('[BH-dictionary-125][BH-dictionary-126] 미등록 조각은 unknown — 바구니에 그 단어를 담으면 ok(바구니 표시)', () => {
    const a = port.analyze('고객등급', 'term', [])!;
    expect(a.ok).toBe(false);
    expect(a.unknown).toEqual(['등급']);
    const b = port.analyze('고객등급', 'term', [{ key: 'k', kind: 'word', op: 'add', name: '등급', abbr: 'GRD' }])!;
    expect(b).toMatchObject({ ok: true, abbr: 'CUST_GRD' });
    expect(b.parts.find((p) => p.w === '등급')!.basket).toBe(true);
  });
  it('[BH-dictionary-160][BH-dictionary-161] 엔터티 용어 — 끝 분류어는 물리 접미, 없으면 sfx 없음', () => {
    const a = port.analyze('고객기본', 'entity-term', [])!;
    expect(a.sfx!.w).toBe('기본');
    expect(a.abbr).toBe(`CUST_${a.sfx!.a}`);
    expect(port.analyze('고객번호', 'entity-term', [])!.sfx).toBeUndefined();
    expect(port.analyze('  ', 'term', [])).toBeNull();
  });
});

describe('단어 변경 → 쓰는 용어(cascade.ts — 목업 wordCascade)', () => {
  const word = { name: '고객', abbr: 'CUST' };
  const terms: TermRef[] = [
    { id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO' },
    { id: 'T-2', kind: 'entity-term', name: '고객기본', abbr: 'CUST_M' },
    { id: 'T-3', kind: 'term', name: '손님고객명', abbr: 'GSTCUSTNM' },
    { id: 'W-9', kind: 'word', name: '고객사', abbr: 'CUSTCO' },
    { id: 'T-4', kind: 'term', name: '주문번호', abbr: 'ORD_NO' },
  ];
  // 구성 단어로 나누기 — 실제 검사 포트(rules 분해)로
  const cport = rulesCheckPort({ dict: [W('W-1', '고객', 'CUST'), W('W-2', '번호', 'NO'), W('W-3', '손님', 'GST'), W('W-4', '명', 'NM')].map(toDictEntry) });
  const CO = { analyze: (n: string, k: 'term' | 'entity-term') => cport.analyze(n, k, []) };
  it('[BH-dictionary-114][BH-dictionary-192] 약어만 바꾸면 조각이 같은 약어만 바꾼다 — 조합이 아닌 약어는 글자 바꾸기', () => {
    const c = wordCascade(word, terms, '', 'CSTM', CO);
    expect(c.map((x) => [x.ref.id, x.chg])).toEqual([
      ['T-1', { 영문약어명: ['CUST_NO', 'CSTM_NO'] }],
      ['T-2', { 영문약어명: ['CUST_M', 'CSTM_M'] }],
      ['T-3', { 영문약어명: ['GSTCUSTNM', 'GSTCSTMNM'] }],
    ]);
  });
  it('[BH-dictionary-114] 이름을 바꾸면 용어명 · 엔터티명도 — 단어 · 이름에 없는 용어는 빼고, 안 바뀌면 0건', () => {
    const c = wordCascade(word, terms, '손님', 'CUST', CO);
    expect(c[0]!.chg).toEqual({ 용어명: ['고객번호', '손님번호'] });
    expect(c[1]!.chg).toEqual({ 엔터티명: ['고객기본', '손님기본'] });
    expect(wordCascade(word, terms, '고객', 'CUST', CO)).toEqual([]);
    expect(wordCascade(word, terms, ' ', ' ', CO)).toEqual([]);
    // 구분자 없음 — 분석 포트(검수 기준 naming.sep)와 연쇄 변경에 같은 빈 구분자를 준다(F-705 R2-04)
    const pol0 = defaultCheckPolicy();
    const pol = { ...pol0, naming: { ...pol0.naming, sep: '' } };
    const cport0 = rulesCheckPort({ dict: [W('W-1', '고객', 'CUST'), W('W-2', '번호', 'NO')].map(toDictEntry), policy: pol });
    expect(cport0.analyze('고객번호', 'term', [])?.abbr).toBe('CUSTNO');
    const CO0 = { sep: '', analyze: (n: string, k: 'term' | 'entity-term') => cport0.analyze(n, k, []) };
    expect(wordCascade(word, [{ id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUSTNO' }], '', 'CSTM', CO0)[0]!.chg).toEqual({ 영문약어명: ['CUSTNO', 'CSTMNO'] });
  });
  const eunNeun = (w: string) => (w.endsWith('객') ? '은' : '는');
  it('[BH-dictionary-110][BH-dictionary-114] 변경 폼 칸 안내 — 과거 이름 · 함께 담김 · 이미 있음 · 형식단어', () => {
    const d = { kind: 'word' as const, ...word };
    expect(chgNote(d, '단어명', '손님', { clash: true, terms, eunNeun })).toBe('‘손님’는 이미 있습니다');
    expect(chgNote(d, '단어명', '손님', { clash: false, terms, eunNeun, cascade: CO })).toBe('‘고객’은 과거 이름으로 남아 검색됩니다 · 이 단어를 쓰는 용어 3건(고객번호, 고객기본, 손님고객명)의 이름도 같은 신청에 함께 담깁니다');
    expect(chgNote(d, '단어명', '손님', { clash: false, terms: [], eunNeun })).toBe('‘고객’은 과거 이름으로 남아 검색됩니다');
    const many = [...terms, { id: 'T-5', kind: 'term' as const, name: '고객명', abbr: 'CUST_NM' }];
    expect(chgNote(d, '단어명', '손님', { clash: false, terms: many, eunNeun, cascade: CO })).toContain('용어 4건(고객번호, 고객기본, 손님고객명 …)');
    expect(chgNote(d, '영문약어명', 'CSTM', { clash: false, terms, eunNeun, cascade: CO })).toBe('이 단어를 쓰는 용어 3건의 영문약어명도 같은 신청에 함께 담깁니다 — 예: CUST_NO → CSTM_NO, CUST_M → CSTM_M');
    expect(chgNote(d, '영문약어명', 'CSTM', { clash: false, terms: [], eunNeun })).toBe('');
    expect(chgNote(d, '형식단어', 'Y', { clash: false, terms, eunNeun })).toBe('형식단어가 되면 도메인분류와 연결할 수 있습니다(도메인 그룹 · 분류 화면)');
    expect(chgNote(d, '형식단어', 'N', { clash: false, terms, eunNeun })).toBe('형식단어를 해제하면 이 단어로 끝나는 용어는 ‘형식단어로 끝나지 않음’ 경고를 받습니다');
    expect(chgNote(d, '설명', 'x', { clash: false, terms, eunNeun })).toBe('');
    // 용어 이름 변경은 따라가는 항목이 없다
    expect(chgNote({ kind: 'term', name: '고객번호', abbr: 'CUST_NO' }, '용어명', '손님번호', { clash: false, terms, eunNeun })).toBe('‘고객번호’는 과거 이름으로 남아 검색됩니다');
    expect(chgNote({ kind: 'term', name: '고객번호', abbr: 'CUST_NO' }, '영문약어명', 'X', { clash: false, terms, eunNeun })).toBe('');
  });
});

describe('도메인 폼 선택지(forms.ts — 목업 786 ~ 805줄)', () => {
  it('[BH-dictionary-146][BH-dictionary-132] 논리 타입 — 사용 중 전부, 표준이 아니면 종류를 붙인다', () => {
    expect(DOMAIN_TYPES.some((t) => t.kind === 'dbms')).toBe(true);
    expect(typeLabel(DOMAIN_TYPES.find((t) => t.ab === 'C')!)).toBe('문자(고정) · C');
    expect(typeLabel(DOMAIN_TYPES.find((t) => t.ab === 'XML')!)).toBe('XML 문서 · XML (DBMS 전용)');
  });
  it('[BH-dictionary-146] 타입별 길이 라벨 · 칸 잠금 · 도움말', () => {
    expect(typeSpec('C')).toEqual({ lenLabel: '길이 *', lenOn: true, scOn: false, help: '' });
    expect(typeSpec('N')).toEqual({ lenLabel: '정밀도 *', lenOn: true, scOn: true, help: '' });
    expect(typeSpec('T')).toMatchObject({ lenLabel: '초 아래 자릿수 (0~9)', lenOn: true, scOn: false, help: '0이면 초 단위(이름에 숫자 안 붙음) · 1~9면 밀리초 등' });
    expect(typeSpec('D')).toMatchObject({ lenLabel: '길이 — 쓰지 않음', lenOn: false, scOn: false });
    expect(typeSpec('XML')).toMatchObject({ lenOn: false, help: 'Oracle 전용 — 다른 DBMS 시스템에서는 변환 불가' });
    expect(typeSpec('없는타입')).toMatchObject({ lenLabel: '길이 *', lenOn: true });
    expect(domainName({ cls: '연월일시분초', type: 'D', len: '', scale: '' })).toBe('연월일시분초D');
  });
  it('[BH-dictionary-144] 그룹 · 분류 — 문맥이 주면 사용 중만, 없으면 기본 목록', () => {
    expect(groupsOf(null)).toEqual({ groups: DEFAULT_GROUPS, classes: DEFAULT_CLASSES });
    expect(groupsOf({ groups: [] })).toEqual({ groups: DEFAULT_GROUPS, classes: DEFAULT_CLASSES });
    const g = groupsOf({
      groups: [
        { id: 'A', name: '가', active: true },
        { id: 'B', name: '나', active: false },
      ],
      classes: [
        { name: '가1', group: 'A', fw: '일자', active: true },
        { name: '가2', group: 'A', fw: '명', active: false },
      ],
    });
    expect(g.groups.map((x) => x.name)).toEqual(['가']);
    expect(g.classes.map((x) => x.name)).toEqual(['가1']);
    expect(groupsOf({ groups: [{ id: 'A', name: '가', active: true }] }).classes).toEqual([]);
  });
});

describe('초안 시각 · 반려 사유', () => {
  it('[BH-dictionary-203] 초안 시각 글자 YYYY-MM-DD HH:mm(이 브라우저 시각)', () => {
    expect(nowStr(new Date(2026, 0, 5, 9, 7))).toBe('2026-01-05 09:07');
  });
  it('[BH-dictionary-175] ?redo 반려 항목 — 항목 사유가 먼저, 없으면 문서 반려 의견', () => {
    const base = { kind: 'word' as const, op: 'add' as const, itemId: null, itemVer: null, abbr: 'A', after: {}, dep: [] };
    const rows = redoRows(
      [
        { ...base, key: 'a', seq: 1, name: '가', status: 'rejected', rejectWhy: '항목 사유' },
        { ...base, key: 'b', seq: 2, name: '나', status: 'rejected', rejectWhy: null },
        { ...base, key: 'c', seq: 3, name: '다', status: 'pending', rejectWhy: null },
      ],
      '문서 의견',
    );
    // 문서 전체 반려는 항목 상태가 pending으로 남는다 — 문서 반려 의견을 사유가 없는 모든 항목에(E2E BH-175)
    expect(rows.map((r) => r.back)).toEqual(['항목 사유', '문서 의견', '문서 의견']);
    expect(redoRows([{ ...base, key: 'b', seq: 2, name: '나', status: 'rejected', rejectWhy: null }])[0]!.back).toBeUndefined();
  });
});
