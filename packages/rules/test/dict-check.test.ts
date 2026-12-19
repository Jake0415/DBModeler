import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy, type CheckDictEntry, type CheckItem, type CheckPolicy } from '@neodb/domain';
import { checkItem, decomposeName, domainRefOf, josa, parseDomName, ruleProblems, type CheckCtxInput } from '@neodb/rules';
import { MOCKUP_SOURCE, mockupCheck } from './mockup-check.js';

/**
 * T-P2-201b 사전 신청 검사(checkItem) — 목업 app.js 1183줄 checkItem 원본을 그대로 돌린 결과와 같은지 사례 표로 대조한다(mockup-check.ts).
 * 막음 · 경고가 모두 나오는 사례를 넣는다. 사례마다 rules 결과 === 목업 결과(칸 · 문구 · 등급 · 규칙 id · 판).
 */
const W = (id: string, name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
const DICT: CheckDictEntry[] = [
  W('W-1', '고객', 'CUST'),
  W('W-2', '번호', 'NO', { isFormat: true, cls: '번호' }),
  W('W-3', '일자', 'YMD', { isFormat: true, cls: '연월일' }),
  W('W-4', '금액', 'AMT', { isFormat: true, cls: '금액' }),
  W('W-5', '명', 'NM', { isFormat: true, cls: '명' }),
  W('W-6', '계좌', 'ACNT'),
  W('W-7', '산출물', 'OTPT', { forbid: ['산출서'], syn: ['결과물'] }),
  W('W-8', '대', 'LRG'),
  W('W-9', '폐기어', 'DSCD', { status: 'archived' }),
  W('W-10', '구분', 'SE', { status: 'retired' }),
  W('W-11', '대기어', 'WAIT', { ver: 0 }),
  W('W-12', '잔액', 'BLNC'),
  { id: 'D-1', kind: 'domain', name: '번호V20', abbr: '', ver: 1, status: 'active' },
  { id: 'D-2', kind: 'domain', name: '연월일C8', abbr: '', ver: 1, status: 'active' },
  { id: 'D-3', kind: 'domain', name: '금액N15', abbr: '', ver: 1, status: 'active' },
  { id: 'D-4', kind: 'domain', name: '코드C2', abbr: '', ver: 1, status: 'active' },
  { id: 'T-1', kind: 'term', name: '고객번호', abbr: 'CUST_NO', ver: 2, status: 'active' },
  { id: 'E-1', kind: 'entity-term', name: '고객기본', abbr: 'CUST_M', ver: 1, status: 'active' },
];
const BASE: CheckCtxInput = {
  dict: DICT,
  open: [
    { doc: 'REQ-2026-0009', item: { kind: 'word', name: '예금', abbr: 'DPST', op: 'add' } },
    { doc: 'REQ-2026-0009', item: { kind: 'term', name: '예금번호', abbr: 'DPST_NO', dom: '번호V20', op: 'add' } },
    { doc: 'REQ-2026-0010', item: { kind: 'word', name: '고객', abbr: 'CUST', op: 'change', id: 'W-1' } },
  ],
  classes: [
    { name: '번호', fw: '번호', group: 'g1', active: true },
    { name: '연월일', fw: '일자', group: 'g1', active: true },
    { name: '금액', fw: '금액', group: 'g2', active: true },
    { name: '명', fw: '명', group: 'g1', active: true },
    { name: '폐기분류', fw: '폐기어', group: 'g1', active: false },
  ],
  groups: [
    { id: 'g1', name: '식별', active: true },
    { id: 'g2', name: '금액', active: true },
    { id: 'g3', name: '중지 그룹', active: false },
  ],
  types: [
    { ab: 'C', n: '문자(고정)', arg: 'n', active: true, scope: '공통' },
    { ab: 'V', n: '문자(가변)', arg: 'n', active: true, scope: '공통' },
    { ab: 'N', n: '숫자', arg: 'p,s', active: true, scope: '공통' },
    { ab: 'D', n: '날짜시각(DATE)', arg: '', active: true, scope: '공통' },
    { ab: 'T', n: '일시', arg: 'f', active: true, scope: '공통' },
    { ab: 'X', n: '옛 타입', arg: 'n', active: false, scope: '공통' },
    { ab: 'Z', n: '수신 전용', arg: 'n', active: true, scope: 'SYS1' },
  ],
  sysName: { SYS1: '수신시스템' },
};
const word = (name: string, abbr?: string, o: Partial<CheckItem> = {}): CheckItem => ({ kind: 'word', name, abbr, op: 'add', ...o });
const term = (name: string, abbr: string, dom?: string, o: Partial<CheckItem> = {}): CheckItem => ({ kind: 'term', name, abbr, dom, op: 'add', ...o });
const ent = (name: string, abbr: string, o: Partial<CheckItem> = {}): CheckItem => ({ kind: 'entity-term', name, abbr, op: 'add', ...o });
const dom = (name: string, o: Partial<CheckItem> = {}): CheckItem => ({ kind: 'domain', name, op: 'add', ...o });
const code = (name: string, abbr: string, o: Partial<CheckItem> = {}): CheckItem => ({ kind: 'code', name, abbr, op: 'add', ...o });
const cls = (name: string, o: Partial<CheckItem> = {}): CheckItem => ({ kind: 'class', name, op: 'add', ...o });

type Case = { name: string; item: CheckItem; ctx?: Partial<CheckCtxInput> };
const offCompose: CheckPolicy = (() => {
  const p = defaultCheckPolicy();
  p.ver = 7;
  p.naming.composeLvl = 'off';
  p.fields.word.abbr.max = 4;
  p.naming.sep = '';
  p.model.entitySuffixLvl = 'block';
  return p;
})();
const batchWord = word('예치', 'DPS');
const CASES: Case[] = [
  // 공통
  { name: '이름 비어 있음', item: word('  ', 'X') },
  // 단어
  { name: '단어 정상', item: word('주소', 'ADDR') },
  { name: '같은 이름 사전에 있음 → 변경으로', item: word('고객', 'CSTMR') },
  { name: '폐기(미사용) 항목도 같은 이름', item: word('구분', 'GBN') },
  { name: '삭제 보관 항목은 같은 이름 아님', item: word('폐기어', 'DSCD2') },
  { name: '반영 전(ver 0) 항목은 같은 이름 아님', item: word('대기어', 'WAIT') },
  { name: '결재 중 신규와 이름 겹침', item: word('예금', 'DEPO') },
  { name: '바구니 안 이름 겹침', item: word('주소', 'ADDR'), ctx: { batch: [word('주소', 'ADR')] } },
  { name: '금칙어', item: word('산출서', 'CALC') },
  { name: '영문약어 비어 있음', item: word('주소', '') },
  { name: '약어를 다른 단어가 씀', item: word('손님', 'CUST') },
  { name: '약어를 바구니의 다른 단어가 씀', item: word('주소', 'ADDR'), ctx: { batch: [word('거소', 'ADDR')] } },
  { name: '비슷한 약어 경고', item: word('고객군', 'CUSTG') },
  { name: '약어 소문자 · 숫자 시작 · 길이 초과(필드 규칙)', item: word('주소', '1addrxyz') },
  { name: '단어명 공백 · 기호', item: word('주 소#', 'ADDR') },
  { name: '영문명 숫자 · 설명 길이(경고 규칙)', item: word('주소', 'ADDR', { eng: 'address 2', desc: '가'.repeat(1001) }) },
  { name: '형식단어인데 분류 없음 경고', item: word('코드', 'CD', { isFormat: true }) },
  { name: '형식단어 + 분류 있음', item: word('코드', 'CD', { isFormat: true, cls: '코드' }) },
  { name: '이음동의어 · 금칙어가 다른 단어와 겹침', item: word('결과', 'RSLT', { syn: ['결과물'], forbid: ['고객'] }) },
  { name: '변경 — 자기 자신 제외(ctx.self)', item: word('고객', 'CUST', { op: 'change', id: 'W-1' }), ctx: { self: 'W-1' } },
  { name: '변경 — 자기 자신 제외 없으면 같은 이름', item: word('고객', 'CUST', { op: 'change', id: 'W-1' }) },
  // 용어
  { name: '용어 정상', item: term('계좌번호', 'ACNT_NO', '번호V20') },
  { name: '용어 같은 이름', item: term('고객번호', 'CUST_NO', '번호V20') },
  { name: '용어 결재 중 신규와 겹침', item: term('예금번호', 'DPST_NO', '번호V20') },
  { name: '미등록 단어', item: term('고객주소', 'CUST_ADDR', '연월일C8') },
  { name: '승인 전 단어(결재 중 단어) 경고', item: term('예금금액', 'DPST_AMT', '금액N15') },
  { name: '약어 조합 다름', item: term('계좌번호', 'ACNT_NUM', '번호V20') },
  { name: '도메인 비어 있음', item: term('계좌번호', 'ACNT_NO') },
  { name: '도메인 사전에 없음', item: term('계좌번호', 'ACNT_NO', '번호V99') },
  { name: '도메인을 바구니에서 같이 신청', item: term('계좌번호', 'ACNT_NO', '번호V30'), ctx: { batch: [dom('번호V30')] } },
  { name: '형식단어로 끝나지 않음 경고', item: term('번호고객', 'NO_CUST', '번호V20') },
  { name: '끝 단어 분류와 도메인 다름 경고', item: term('계좌번호', 'ACNT_NO', '금액N15') },
  { name: '1음절 분해 의심 경고', item: term('대고객번호', 'LRG_CUST_NO', '번호V20') },
  { name: '바구니의 새 단어로 분해', item: term('예치금액', 'DPS_AMT', '금액N15'), ctx: { batch: [batchWord] } },
  { name: '바구니의 새 형식단어로 끝남', item: term('계좌잔고', 'ACNT_BAL', '번호V20'), ctx: { batch: [word('잔고', 'BAL', { isFormat: true })] } },
  { name: '용어 약어 같은 기호 연속 · 예약어', item: term('계좌번호', 'ACNT__NO', '번호V20') },
  { name: '용어 약어 예약어(Oracle)', item: term('테이블', 'TABLE', '번호V20') },
  // 엔터티 용어
  { name: '엔터티 정상(분류어 접미)', item: ent('계좌기본', 'ACNT_M') },
  { name: '엔터티 같은 이름', item: ent('고객기본', 'CUST_M') },
  { name: '엔터티가 용어와 같은 이름', item: ent('고객번호', 'CUST_NO') },
  { name: '엔터티 분류어로 끝나지 않음 경고', item: ent('계좌', 'ACNT') },
  { name: '엔터티 약어 접미 없음(조합 다름)', item: ent('계좌기본', 'ACNT') },
  // 도메인
  { name: '도메인 정상', item: dom('번호C10') },
  { name: '도메인명 형식 아님', item: dom('번호') },
  { name: '사용 중지 타입', item: dom('번호X10') },
  { name: '길이 필요', item: dom('번호V') },
  { name: '소수점은 p,s만', item: dom('금액C10,2') },
  { name: '길이 안 쓰는 타입 · 분류 없음', item: dom('일시D8') },
  { name: '일시 길이 0 ~ 9', item: dom('연월일T12') },
  { name: '시스템 전용 타입', item: dom('번호Z5') },
  { name: '시스템 전용 타입 + 같은 시스템', item: dom('번호Z5', { scope: 'SYS1' }) },
  { name: '도메인분류 없음', item: dom('주소V100') },
  { name: '분류를 바구니에서 같이 신청', item: dom('주소V100'), ctx: { batch: [cls('주소', { fw: '번호', group: 'g1' })] } },
  { name: '분류의 그룹과 다름', item: dom('번호C10', { dg: '금액' }) },
  { name: '도메인 설명 길이 경고', item: dom('번호C10', { desc: '가'.repeat(1001) }) },
  // 도메인분류
  { name: '분류 같은 이름 · 형식단어 · 그룹 없음', item: cls('번호') },
  { name: '분류 형식단어 아님 · 중지 그룹', item: cls('고객분류', { fw: '고객', group: 'g3' }) },
  { name: '분류 정상(바구니 형식단어)', item: cls('잔고', { fw: '잔고', group: 'g2' }), ctx: { batch: [word('잔고', 'BAL', { isFormat: true })] } },
  // 코드
  { name: '코드 약어 · 코드값 없음', item: code('거래구분', '') },
  { name: '코드값 중복 · 길이 다름 · 시스템 대상 없음', item: code('거래구분', 'TRD_SE', { dom: '코드C2', vals: [{ v: '01', nm: '입금' }, { v: '01', nm: '출금' }, { v: '3', nm: '이체' }], codeScope: 'system' }) },
  { name: '코드값 · 코드값명 규칙', item: code('거래구분#', 'TRD_SE', { vals: [{ v: '가1', nm: '입금[현금]' }] }) },
  { name: '코드 정상', item: code('거래구분', 'TRD_SE', { dom: '코드C2', vals: [{ v: '01', nm: '입금' }], codeScope: 'system', sys: 'SYS1' }) },
  // 바구니에서 단어 이름 · 약어를 바꾼 뒤 그 단어로 분해(목업 mergedOf · chg — TP2201b-04)
  { name: '바구니 변경 — 단어 이름 바꿈(고객→손님) 뒤 새 이름으로 분해', item: term('손님번호', 'CUST_NO', '번호V20'), ctx: { batch: [word('손님', 'CUST', { op: 'change', id: 'W-1' })] } },
  { name: '바구니 변경 — 이름 바꾼 단어의 옛 이름은 미등록', item: term('고객계좌번호', 'CUST_ACNT_NO', '번호V20'), ctx: { batch: [word('손님', 'CUST', { op: 'change', id: 'W-1' })] } },
  { name: '바구니 변경 — 약어만 바꿈(ACNT→ACCT) 뒤 새 약어로 조합 맞음', item: term('계좌번호', 'ACCT_NO', '번호V20'), ctx: { batch: [word('계좌', 'ACCT', { op: 'change', id: 'W-6' })] } },
  { name: '바구니 변경 — 약어만 바꿈 뒤 옛 약어 조합은 막음', item: term('계좌번호', 'ACNT_NO', '번호V20'), ctx: { batch: [word('계좌', 'ACCT', { op: 'change', id: 'W-6' })] } },
  { name: '바구니 변경 — 이름 · 약어 둘 다 바꿈(계좌→통장 BNKB)', item: term('통장번호', 'BNKB_NO', '번호V20'), ctx: { batch: [word('통장', 'BNKB', { op: 'change', id: 'W-6' })] } },
  { name: '바구니 변경 — 엔터티 용어도 바뀐 단어로', item: ent('통장기본', 'BNKB_M'), ctx: { batch: [word('통장', 'BNKB', { op: 'change', id: 'W-6' })] } },
  // 정책을 바꾸면 판정이 바뀐다
  { name: '정책 — 조합 규칙 끔 · 약어 4자 · 구분자 없음 · 엔터티 분류어 막음', item: term('계좌번호', 'ACNTNUMB', '번호V20'), ctx: { policy: offCompose } },
  { name: '정책 — 단어 약어 4자 초과', item: word('주소', 'ADDRS'), ctx: { policy: offCompose } },
  { name: '정책 — 엔터티 분류어 막음', item: ent('계좌', 'ACNT'), ctx: { policy: offCompose } },
];

describe('checkItem — 목업 원본과 같은 판정 · 같은 문구(사례 표)', () => {
  it('목업 app.js에서 checkItem과 부르는 함수 원본을 잘라 왔다', () => {
    expect(MOCKUP_SOURCE).toContain('window.checkItem = (it, ctx = {}) =>');
    expect(MOCKUP_SOURCE).toContain('window.decompose = (name, extra) =>');
    expect(MOCKUP_SOURCE).toContain('window.ruleProblems = ');
    expect(MOCKUP_SOURCE).toContain('window.mergedOf = (d, it) =>'); // TP2201b-04 — 바구니 변경 값(chg)도 목업 원본으로
    expect(MOCKUP_SOURCE).toContain('const FIELD = {');
  });

  it.each(CASES)('[MD-01] $name', ({ item, ctx }) => {
    const c: CheckCtxInput = { ...BASE, ...ctx };
    // 목업에 없는 판정(자체 규격 선언 — MD-30 · T-P3-901)은 빼고 견준다
    expect(checkItem(item, c).filter((p) => p.rule !== 'code.spec')).toEqual(mockupCheck(item, c));
  });

  it('사례 표가 막음 · 경고 · 문제 없음을 모두 낸다(사례 수와 등급 분포)', () => {
    const all = CASES.map(({ item, ctx }) => checkItem(item, { ...BASE, ...ctx }));
    expect(CASES.length).toBeGreaterThanOrEqual(60);
    expect(all.filter((r) => r.some((p) => p.lvl === 'block')).length).toBeGreaterThanOrEqual(30);
    expect(all.filter((r) => r.some((p) => p.lvl === 'warn')).length).toBeGreaterThanOrEqual(12);
    expect(all.filter((r) => r.length === 0).length).toBeGreaterThanOrEqual(5);
  });
});

describe('checkItem — 문구 직접 확인(대조와 별개로 사양 문장 고정)', () => {
  const run = (item: CheckItem, ctx: Partial<CheckCtxInput> = {}) => checkItem(item, { ...BASE, ...ctx });
  it('[TP2201b-01] 결재 중 신규와 겹침 — 볼 수 있는 문서는 신청번호, 볼 수 없는 문서(doc null)는 번호 없이 일반 문구 · 막음은 그대로', () => {
    const open = (doc: string | null) => [{ doc, item: { kind: 'word' as const, name: '예금', abbr: 'DPST', op: 'add' as const } }];
    expect(run(word('예금', 'DEPO'), { open: open('REQ-2026-0009') })).toContainEqual({ f: 'name', msg: 'REQ-2026-0009에서 같은 이름을 신청 중', lvl: 'block' });
    const hidden = run(word('예금', 'DEPO'), { open: open(null) });
    expect(hidden).toContainEqual({ f: 'name', msg: '같은 이름으로 다른 신청이 진행 중입니다', lvl: 'block' });
    expect(JSON.stringify(hidden)).not.toMatch(/REQ-/);
    // 분해의 승인 전 단어도 같은 경고(단어 이름만 — 문서 정보 없음)
    expect(run(term('예금금액', 'DPST_AMT', '금액N15'), { open: open(null) })).toContainEqual({ f: 'name', msg: '승인 전 단어: 예금', lvl: 'warn' });
  });
  it('[MD-01] 같은 이름 → 변경으로 · 결재 중 신규 · 바구니 · 금칙어', () => {
    expect(run(word('고객', 'CSTMR'))).toContainEqual({ f: 'name', msg: '같은 이름이 사전에 있음(W-1) — 변경으로', lvl: 'block' });
    expect(run(word('예금', 'DEPO'))).toContainEqual({ f: 'name', msg: 'REQ-2026-0009에서 같은 이름을 신청 중', lvl: 'block' });
    expect(run(word('주소', 'ADDR'), { batch: [word('주소', 'ADR')] })).toContainEqual({ f: 'name', msg: '같이 작성 중인 행과 이름이 겹침', lvl: 'block' });
    expect(run(word('산출서', 'CALC'))).toContainEqual({ f: 'name', msg: "금칙어 — '산출물'을(를) 쓰세요", lvl: 'block' });
  });
  it('[MD-02] 약어 겹침 막음 · 비슷한 약어 경고(사유와 허용)', () => {
    expect(run(word('손님', 'CUST'))).toContainEqual({ f: 'abbr', msg: "약어 CUST를 '고객'이 씀", lvl: 'block' });
    expect(run(word('고객군', 'CUSTG'))).toContainEqual({ f: 'abbr', msg: '비슷한 약어 고객 CUST — 다르면 중복 허용 사유', lvl: 'warn' });
  });
  it('[MD-03] 분해 미등록 막음 · 승인 전 단어 경고 · 조합', () => {
    expect(run(term('고객주소', 'CUST_ADDR', '명V100'))).toContainEqual({ f: 'name', msg: '미등록 단어: 주소 — 단어를 같이 작성하세요', lvl: 'block' });
    expect(run(term('예금금액', 'DPST_AMT', '금액N15'))).toContainEqual({ f: 'name', msg: '승인 전 단어: 예금', lvl: 'warn' });
    expect(run(term('계좌번호', 'ACNT_NUM', '번호V20'))).toContainEqual({ f: 'abbr', msg: '영문약어명은 단어 약어 조합 ACNT_NO여야 함', lvl: 'block', rule: 'naming.compose', ver: 3 });
  });
  it('목업과 다른 점 하나 — 목업 knownDomains의 고정 이름(목업 시드 대용)은 쓰지 않는다: 아는 도메인 = ctx.dict의 반영된 사용 중 도메인', () => {
    expect(run(term('계좌명', 'ACNT_NM', '명V100'))).toContainEqual({ f: 'dom', msg: "도메인 '명V100'이 사전에 없음", lvl: 'block' });
    expect(run(term('계좌명', 'ACNT_NM', '명V100'), { dict: [...DICT, { id: 'D-9', kind: 'domain', name: '명V100', abbr: '', ver: 1, status: 'active' }] }).filter((p) => p.f === 'dom')).toEqual([]);
    expect(run(term('계좌명', 'ACNT_NM', '명V100'), { dict: [...DICT, { id: 'D-9', kind: 'domain', name: '명V100', abbr: '', ver: 1, status: 'retired' }] }).map((p) => p.f)).toContain('dom');
  });
  it('필드 규칙 문구에 검수 기준 판이 붙는다', () => {
    expect(run(word('주소', 'ADDRESS'))).toContainEqual({ f: 'abbr', rule: 'word.abbr.max', k: 'word', field: 'abbr', lvl: 'block', msg: '단어 영문약어명 7자 — 6자 초과(검수 기준 v3)', ver: 3 });
  });
  it('변경은 자기 자신을 빼고 본다(ctx.self) — 바구니의 자기 행(같은 객체)도 뺀다', () => {
    const self = word('고객', 'CUST', { op: 'change', id: 'W-1' });
    expect(run(self, { self: 'W-1', batch: [self] })).toEqual([]);
  });
  it('[F-1205][TP6G7C1-01][TP6G7C1-RR1-01] 엑셀 문맥(ctx.groupRef)에서만 도메인명 앞부분이 활성 그룹 이름뿐(분류 없음)이어도 분류 오류가 아니다 — 분류도 활성 그룹도 없으면 그대로 오류', () => {
    const cls = (r: ReturnType<typeof run>) => r.filter((p) => p.msg.startsWith('도메인분류'));
    const xl = { groupRef: true };
    expect(cls(run(dom('식별N10'), xl))).toEqual([]);
    expect(cls(run(dom('중지 그룹N10'), xl))).toEqual([{ f: 'name', msg: "도메인분류 '중지 그룹'가 없음 — 분류를 같이 작성하세요", lvl: 'block' }]);
    expect(cls(run(dom('없는것N10'), xl))).toEqual([{ f: 'name', msg: "도메인분류 '없는것'가 없음 — 분류를 같이 작성하세요", lvl: 'block' }]);
  });
  it('[TP6G7C1-RR1-01] 엑셀 문맥이 없는 일반 신청(기본값)은 활성 그룹 이름만 있어도 분류 누락 오류 — 목업 app.js 1237(활성 분류나 함께 작성하는 분류가 있어야 한다)', () => {
    const cls = (r: ReturnType<typeof run>) => r.filter((p) => p.msg.startsWith('도메인분류'));
    const miss = [{ f: 'name', msg: "도메인분류 '식별'가 없음 — 분류를 같이 작성하세요", lvl: 'block' }];
    expect(cls(run(dom('식별N10')))).toEqual(miss);
    expect(cls(run(dom('식별N10'), { groupRef: false }))).toEqual(miss);
  });
  it('[F-1205][TP6G7C1-01][TP6G7C1-03] domainRefOf — 판정 · 저장이 같은 이름 해석: 활성 분류(같은 이름이 여럿이면 첫 것) → 없으면 활성 그룹 → 없으면 null', () => {
    const classes = [{ id: 'C1', name: '금액', group: 'g2', active: true }, { id: 'C2', name: '금액', group: 'g1', active: true }, { id: 'C3', name: '폐기분류', group: 'g1', active: false }];
    const groups = BASE.groups!;
    expect(domainRefOf('금액', classes, groups)).toEqual({ cls: classes[0] });
    expect(domainRefOf('식별', classes, groups)).toEqual({ grp: groups[0] });
    for (const n of ['폐기분류', '중지 그룹', '없음', '']) expect(domainRefOf(n, classes, groups), n).toBeNull();
  });
  it('입력 정책을 고치지 않는다(기본 정책은 호출마다 새 객체)', () => {
    const p = defaultCheckPolicy();
    run(word('주소', 'ADDR'), { policy: p });
    expect(p).toEqual(defaultCheckPolicy());
    expect(defaultCheckPolicy()).not.toBe(defaultCheckPolicy());
  });
});

describe('보조 판정 — decomposeName · parseDomName · josa · ruleProblems', () => {
  it('분해 — 긴 단어 먼저 · 모르는 글자 묶음 · 1음절 의심(명 · 자 제외)', () => {
    const d = decomposeName('대고객번호주소', { ...BASE, batch: [] });
    expect(d.parts.map((p) => [p.w, p.abbr ?? null, !!p.unknown])).toEqual([['대', 'LRG', false], ['고객', 'CUST', false], ['번호', 'NO', false], ['주소', null, true]]);
    expect(d.sus).toBe(true);
    expect(decomposeName('고객명', { ...BASE }).sus).toBe(false);
  });
  it('분해 — 바구니의 변경 단어는 바뀐 이름으로(옛 이름은 빠짐)', () => {
    const renamed = word('손님', 'CUST', { op: 'change', id: 'W-1' });
    const d = decomposeName('고객번호', { ...BASE, batch: [renamed] });
    expect(d.parts.map((p) => [p.w, !!p.unknown])).toEqual([['고객', true], ['번호', false]]);
    expect(decomposeName('손님번호', { ...BASE, batch: [renamed] }).parts.map((p) => [p.w, p.abbr])).toEqual([['손님', 'CUST'], ['번호', 'NO']]);
    // 사전에 없는 항목을 바꾸는 행은 무시
    expect(decomposeName('고객번호', { ...BASE, batch: [word('새이름', 'NEW', { op: 'change', id: 'W-404' })] }).parts.map((p) => p.w)).toEqual(['고객', '번호']);
  });
  it('도메인명 — 분류 + 축약명(등록된 것, 끝에서 3 ~ 1자) + 길이[,소수점|_소수점]', () => {
    const T = BASE.types!;
    expect(parseDomName('금액N18,2', T)).toEqual({ cls: '금액', ab: 'N', len: '18', sc: '2' });
    expect(parseDomName('금액N18_2', T)).toEqual({ cls: '금액', ab: 'N', len: '18', sc: '2' });
    expect(parseDomName('일시T', T)).toEqual({ cls: '일시', ab: 'T', len: '', sc: '' });
    expect(parseDomName('N10', T)).toBeNull();
    expect(parseDomName('번호Q10', T)).toBeNull();
    expect(parseDomName('', T)).toBeNull();
  });
  it('조사 — 받침 있으면 앞, 없으면(영문 포함) 뒤', () => {
    expect(josa('단어명', '은/는')).toBe('단어명은');
    expect(josa('코드', '은/는')).toBe('코드는');
    expect(josa('CUST', '을/를')).toBe('CUST를');
  });
  it('필드 규칙 — 끈 규칙 · 빈 값 · 대시는 말하지 않는다 · 최소 길이 · 특수문자 전체', () => {
    const p = defaultCheckPolicy();
    p.fields.word.name.lvl = 'off';
    expect(ruleProblems('word', 'name', '주 소#', p)).toEqual([]);
    expect(ruleProblems('word', 'abbr', '—', p)).toEqual([]);
    expect(ruleProblems('word', 'abbr', '', p)).toEqual([]);
    p.fields.word.abbr.min = 3;
    expect(ruleProblems('word', 'abbr', 'AB', p).map((x) => x.rule)).toEqual(['word.abbr.min']);
    p.fields.term.abbr.special = 'all';
    p.fields.term.abbr.chars = null;
    expect(ruleProblems('term', 'abbr', 'a-b c', p).map((x) => x.rule)).toEqual([]);
    p.fields.term.abbr.chars = [];
    p.fields.term.abbr.special = [];
    expect(ruleProblems('term', 'abbr', 'AB', p)[0]?.msg).toBe('용어 영문약어명에 허용되지 않은 문자 A B — 허용: 허용 문자 없음(검수 기준 v3)');
    p.dbms = 'postgresql';
    p.fields.term.abbr.chars = ['upper'];
    expect(ruleProblems('term', 'abbr', 'LIMIT', p)[0]?.msg).toBe("용어 영문약어명 'LIMIT'은(는) PostgreSQL 예약어(검수 기준 v3)");
    expect(ruleProblems('term', 'abbr', 'LIMIT', p, { dbms: 'oracle' })).toEqual([]);
  });
});
