// T-P2-204b(D-039) — 신청 본문 after가 서버 반영(pickAfter FIELDS) · 신청 검사(toCheckItem) 칸 이름 · 형식 그대로인지, 미리 검사와 신청이 같은 값에서 만들어지는지
import { beforeAll, describe, expect, it } from 'vitest';
import type { BasketRow } from '../src/pages/dictionary/request/basket';
import { checkBody, toCheckItem } from '../src/pages/dictionary/request/check';
import { requestBody } from '../src/pages/dictionary/request/submit';
import { DATA_TYPE_OF, physAfter, secAfter, splitList } from '../src/pages/dictionary/request/values';

const wordAdd: BasketRow = { key: 'w', kind: 'word', op: 'add', name: '제출', abbr: 'SBMT', vals: { eng: 'submit', fmt: 'Y', syn: '내다, 제출하다 ,', forbid: '제출함', desc: '내는 것' } };
const wordChg: BasketRow = { key: 'c', kind: 'word', op: 'change', id: 'W-1', ver: 2, name: '고객', abbr: 'CUST', chg: { 설명: ['옛', '새 설명'], 형식단어: ['Y', 'N'], 이음동의어: ['손님', ''], 금칙어: ['', '고갱, 손놈'], 단어명: ['고객', '고객님'] } };
const domAdd: BasketRow = {
  key: 'd', kind: 'domain', op: 'add', name: '명V100', abbr: '',
  vals: { group: '명칭', cls: '명', dataType: 'V', len: '100', scale: '', allow: 'A,B', sec: '개인정보 · 암호화(단방향)', desc: '이름' },
};
const domChg: BasketRow = { key: 'e', kind: 'domain', op: 'change', id: 'D-1', ver: 1, name: '가격N9,2', chg: { '물리 타입': ['NUMERIC(9,2)', 'NUMERIC(12,3)'], '보안 속성': ['개인정보 · 암호화(양방향)', '없음'], 도메인그룹: ['금액', '수량'], '허용 값': ['', '0~'] } };
const termChg: BasketRow = { key: 't', kind: 'term', op: 'change', id: 'T-1', ver: 3, name: '고객명', abbr: 'CUST_NM', dom: '명V100', chg: { 도메인: ['명V100', '명V200'], 영문약어명: ['CUST_NM', 'CSTMR_NM'] } };
/* 서버 판정 함수를 그대로 불러 비교한다(사본 금지). apps/api는 데코레이터 설정이 달라 웹 tsc가 따라가지 않게 경로를 값으로 넘긴다 — 형식은 아래 선언 */
type Kind = 'word' | 'term' | 'entity-term' | 'domain' | 'code';
let pickAfter: (kind: Kind, after: Record<string, unknown>) => { fields: Record<string, unknown>; problems: string[] };
let serverCheckItem: (r: { key: string; kind: Kind; op: string; itemId?: string; name: string; abbr?: string; dom?: string; after?: Record<string, unknown> }) => Record<string, unknown>;
let parseCheckRequest: (body: unknown) => { items: Array<{ key?: string }> };
beforeAll(async () => {
  const input = '../../api/src/dict/dict-check.input';
  const sql = '../../api/src/approvals/apply.sql';
  const ctx = '../../api/src/dict/dict-check.ctx';
  ({ pickAfter } = (await import(/* @vite-ignore */ sql)) as { pickAfter: typeof pickAfter });
  ({ toCheckItem: serverCheckItem } = (await import(/* @vite-ignore */ ctx)) as { toCheckItem: typeof serverCheckItem });
  ({ parseCheckRequest } = (await import(/* @vite-ignore */ input)) as { parseCheckRequest: typeof parseCheckRequest });
});
const ROWS = [wordAdd, wordChg, domAdd, domChg, termChg];
const afterOfKey = (k: string) => requestBody(ROWS, '사유', '', 'bk').items.find((x) => x.key === k)!.after as Record<string, unknown>;

describe('신청 값(after) 모양 — 서버 반영 칸 이름 · 형식(D-039)', () => {
  it('[TP2204-03] 단어 추가 — 이음동의어 · 금칙어는 쉼표로 나눈 배열, 형식단어 Y는 isFormat true', () => {
    expect(afterOfKey('w')).toEqual({ eng: 'submit', description: '내는 것', isFormat: true, synonyms: ['내다', '제출하다'], forbidden: ['제출함'], scope: 'common', targetSystem: null });
  });
  it('[TP2204-03] 단어 변경 — 바뀐 칸만, 이름은 name · 비운 이음동의어는 빈 배열 · 형식단어 N은 false', () => {
    expect(afterOfKey('c')).toEqual({ description: '새 설명', isFormat: false, synonyms: [], forbidden: ['고갱', '손놈'], name: '고객님' });
  });
  it('[TP2204-03] 도메인 추가 — 논리 타입은 dataType 표기, 길이 정수, 보안 속성은 personal · encrypted · encryptMethod, 그룹 · 분류는 보내지 않음', () => {
    expect(afterOfKey('d')).toEqual({ description: '이름', dataType: 'VARCHAR', length: 100, allowed: 'A,B', privacyKind: 'general', personal: true, encrypted: true, encryptMethod: '단방향', scope: 'common', targetSystem: null });
  });
  it('[TP2204-03] 도메인 변경 — 물리 타입은 dataType · length · scale로, 보안 없음은 false · null, 도메인그룹은 보내지 않음', () => {
    expect(afterOfKey('e')).toEqual({ dataType: 'NUMERIC', length: 12, scale: 3, privacyKind: 'none', personal: false, encrypted: false, encryptMethod: null, allowed: '0~' });
  });
  it('[TP2204-03] 용어 변경 — 도메인은 dom, 약어는 abbr(바뀐 뒤 값)', () => {
    expect(afterOfKey('t')).toEqual({ dom: '명V200', abbr: 'CSTMR_NM' });
  });
  it('[TP2204-03] 서버 pickAfter가 모든 칸을 형식 문제 없이 받는다(마지막 승인 재검사가 막지 않음)', () => {
    for (const it of requestBody(ROWS, '사유', '', 'bk').items) {
      const p = pickAfter(it.kind, it.after as Record<string, unknown>);
      expect(p.problems, it.key).toEqual([]);
    }
    expect(pickAfter('word', afterOfKey('w')).fields).toMatchObject({ synonyms: ['내다', '제출하다'], forbidden: ['제출함'], isFormat: true });
    expect(pickAfter('domain', afterOfKey('e')).fields).toMatchObject({ dataType: 'NUMERIC', length: 12, scale: 3, personal: false });
  });
  it('[TP2204-03] 미리 검사(dictionaryCheckItems)와 신청(approvalsCreate)이 같은 값에서 만들어진다 — 서버 toCheckItem(신청 본문) = 화면 toCheckItem(바구니 행)', () => {
    const items = requestBody(ROWS, '사유', '', 'bk').items;
    // 실제 서버 해석(parseCheckRequest — 형식 검사 · 도메인 규격을 spec으로, T-P3-902)을 거친 값으로 견준다
    const pre = parseCheckRequest(checkBody(ROWS)).items;
    for (const r of ROWS) {
      const it = items.find((x) => x.key === r.key)!;
      const fromSubmit = serverCheckItem({ ...it, after: it.after as Record<string, unknown> });
      const fromCheck = pre.find((x) => x.key === r.key)!;
      const pick = (o: object) => {
        // dg = 화면 규칙 전용(서버 칸 없음) · chg(바뀐 칸 목록) · scopeRaw(범위 칸 원문) = 서버 판정 조립 전용(T-P2-203b 수정 1 · 2) — 검사 값 칸은 그대로 같아야 함
        // 보안 값(T-P3-803): 서버 신청 쪽은 sec에 원문을 두었다가 securityOf로 같은 두 칸을 만든다 — 그 두 칸으로 펴서 견준다
        const { dg: _dg, chg: _chg, scopeRaw: _scopeRaw, sec, ...rest } = o as Record<string, unknown> & { sec?: Record<string, unknown> };
        if (sec) Object.assign(rest, { privacyKind: sec.privacyKind, encrypted: sec.encrypted });
        // 코드가 아닌 항목의 codeScope · sys는 화면 규칙 전용 — 서버 toCheckItem은 코드에서만 읽는다(신규 공통 명시 TP3009-09 뒤 비코드 행에도 생김)
        if (r.kind !== 'code') {
          delete rest.codeScope;
          delete rest.sys;
        }
        // 도메인 scope ‘공통’ = 없을 때와 같은 판정(rules dict-check 400줄 `it.scope || '공통'`)
        if (rest.scope === '공통') delete rest.scope;
        return rest;
      };
      expect(pick(fromCheck), r.key).toEqual(pick(fromSubmit));
    }
  });
  it('[TP2204-03] 변경 항목도 지금 약어를 항목 칸 abbr로 싣는다 — 서버 신청 검사가 ‘영문약어명이 비어 있음’으로 막지 않게(실제 API E2E에서 찾음)', () => {
    const it = requestBody([wordChg], '사유', '', 'bk').items[0]!;
    expect(it.abbr).toBe('CUST');
    expect(it.dom).toBeUndefined();
    expect(serverCheckItem({ ...it, after: it.after as Record<string, unknown> }).abbr).toBe('CUST');
  });
  it('[TP2204-03] 화면 검사 입력도 같은 값 — 이음동의어 · 금칙어 배열 · isFormat · 바뀐 이름', () => {
    expect(toCheckItem(wordChg)).toMatchObject({ name: '고객님', desc: '새 설명', isFormat: false, forbid: ['고갱', '손놈'] });
    expect(toCheckItem(wordAdd)).toMatchObject({ syn: ['내다', '제출하다'], forbid: ['제출함'], isFormat: true, eng: 'submit', desc: '내는 것' });
    expect(toCheckItem(domChg).dg).toBe('수량');
  });
});

describe('값 해석 도우미', () => {
  it('splitList — 쉼표 구분 · 공백 · 빈 칸 제외', () => {
    expect(splitList(' a, b ,,c ')).toEqual(['a', 'b', 'c']);
    expect(splitList(undefined)).toEqual([]);
  });
  it('논리 타입 매핑 표 — 표준 타입 7개', () => {
    expect(DATA_TYPE_OF).toEqual({ C: 'CHAR', V: 'VARCHAR', N: 'NUMERIC', D: 'DATETIME', T: 'TIMESTAMP', L: 'CLOB', B: 'BLOB' });
  });
  it('secAfter — 옛 글 4가지도 읽는다(개인정보 = 일반 개인정보, T-P3-803)', () => {
    expect(secAfter('없음')).toEqual({ privacyKind: 'none', personal: false, encrypted: false, encryptMethod: null });
    expect(secAfter('개인정보')).toEqual({ privacyKind: 'general', personal: true, encrypted: false, encryptMethod: null });
    expect(secAfter('개인정보 · 암호화(양방향)')).toEqual({ privacyKind: 'general', personal: true, encrypted: true, encryptMethod: '양방향' });
    expect(secAfter('개인정보 · 암호화(단방향)')).toEqual({ privacyKind: 'general', personal: true, encrypted: true, encryptMethod: '단방향' });
  });
  it('physAfter — TYPE(n[,s]) · 길이 없음 · 형식이 틀리면 dataType 글 그대로', () => {
    expect(physAfter('VARCHAR(100)')).toEqual({ dataType: 'VARCHAR', length: 100, scale: null });
    expect(physAfter('NUMERIC( 9 , 2 )')).toEqual({ dataType: 'NUMERIC', length: 9, scale: 2 });
    expect(physAfter('DATETIME')).toEqual({ dataType: 'DATETIME', length: null, scale: null });
    expect(physAfter('VARCHAR(abc')).toEqual({ dataType: 'VARCHAR(abc' });
  });
  it('신규 도메인 — 약어가 표에 없으면 그대로, 길이가 정수가 아니면 보내지 않음 · 보안 없음(빈 값)은 보내지 않음', () => {
    const r: BasketRow = { key: 'x', kind: 'domain', op: 'add', name: 'X', abbr: '', vals: { dataType: 'XML', len: 'a' } };
    expect(requestBody([r], 's', '', 'b').items[0]!.after).toEqual({ dataType: 'XML', scope: 'common', targetSystem: null });
  });
  it('사용 중지 사유는 why로, 빈 변경 · 빈 사유는 after 없음', () => {
    const b = requestBody([{ key: 'r', kind: 'word', op: 'retire', id: 'W', ver: 1, name: 'a', why: ' 안 씀 ' }, { key: 'q', kind: 'word', op: 'delete', id: 'W2', ver: 1, name: 'b', why: '' }], 's', '', 'b');
    expect(b.items.map((x) => x.after)).toEqual([{ why: '안 씀' }, undefined]);
  });
});
