// 신청 검사 포트(D-036 · T-P2-201b) — 화면이 rules checkItem · decomposeName · itemRuleProblems 하나로 판정하는지(규칙을 다시 만들지 않음)
import { describe, expect, it } from 'vitest';
import type { CheckDictEntry } from '@neodb/domain';
import { checkItem } from '@neodb/rules';
import type { BasketRow } from '../src/pages/dictionary/request/basket';
import { DEFAULT_CHECK, blocking, rulesCheckPort, toCheckItem, warnings, type CheckCtx } from '../src/pages/dictionary/request/check';

const W = (id: string, name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
const DICT: CheckDictEntry[] = [
  W('W-1', '고객', 'CUST'),
  W('W-2', '번호', 'NO', { isFormat: true }),
  W('W-3', '일자', 'DT', { isFormat: true, forbid: ['날자'] }),
  W('W-4', '산출물', 'DLVRBL'),
  { id: 'D-1', kind: 'domain', name: '번호V20', abbr: '', ver: 1, status: 'active' },
];
const CTX: CheckCtx = { dict: DICT, open: [{ doc: null, item: { kind: 'word', op: 'add', name: '비밀' } }, { doc: 'REQ-2026-0007', item: { kind: 'word', op: 'add', name: '공개' } }] };
let n = 0;
const row = (o: Partial<BasketRow> & Pick<BasketRow, 'kind' | 'name'>): BasketRow => ({ key: `k${++n}`, op: 'add', ...o });

describe('바구니 행 → 검사 입력(toCheckItem)', () => {
  it('[D-036][PN-12] 신규 단어 — 폼 값(형식단어 · 이음동의어 · 금칙어 쉼표 목록)을 CheckItem 칸으로', () => {
    expect(toCheckItem(row({ kind: 'word', name: '제출', abbr: 'SBMT', vals: { eng: 'Submit', fmt: 'Y', syn: '내다, 제출하기', forbid: '', desc: '설명' } }))).toMatchObject({
      kind: 'word', op: 'add', name: '제출', abbr: 'SBMT', eng: 'Submit', isFormat: true, syn: ['내다', '제출하기'], desc: '설명',
    });
  });
  it('[D-036][MD-15] 변경 행 — 바뀐 뒤 값(이름 · 약어 · 도메인)을 싣고 대상 id', () => {
    const it = toCheckItem({ key: 'c', kind: 'term', op: 'change', id: 'T-1', ver: 2, name: '고객번호', chg: { 용어명: ['고객번호', '손님번호'], 도메인: ['번호V20', '번호V30'] } });
    expect(it).toMatchObject({ kind: 'term', op: 'change', id: 'T-1', name: '손님번호', dom: '번호V30' });
  });
});

describe('사전 문맥이 있을 때 — rules checkItem 전체(ready)', () => {
  const port = rulesCheckPort(CTX);
  it('[D-036][MD-01][BH-dictionary-137] 같은 이름 · 같은 약어 · 금칙어 — rules 문구 그대로 막음', () => {
    expect(port.ready).toBe(true);
    expect(blocking(port.check(row({ kind: 'word', name: '고객', abbr: 'CST' }), [])).map((p) => p.msg)).toContain('같은 이름이 사전에 있음(W-1) — 변경으로');
    expect(blocking(port.check(row({ kind: 'word', name: '손님', abbr: 'CUST' }), [])).map((p) => p.msg)).toContain("약어 CUST를 '고객'이 씀");
    expect(blocking(port.check(row({ kind: 'term', name: '날자', abbr: 'X', dom: '번호V20' }), [])).map((p) => p.msg)).toContain("금칙어 — '일자'을(를) 쓰세요");
  });
  it('[D-036][MD-10] 열린 신청과 이름이 겹치면 — 볼 수 있는 문서는 번호, 못 보는 문서(doc null)는 일반 문구', () => {
    expect(blocking(port.check(row({ kind: 'word', name: '공개', abbr: 'OPEN' }), [])).map((p) => p.msg)).toContain('REQ-2026-0007에서 같은 이름을 신청 중');
    expect(blocking(port.check(row({ kind: 'word', name: '비밀', abbr: 'SCRT' }), [])).map((p) => p.msg)).toContain('같은 이름으로 다른 신청이 진행 중입니다');
  });
  it('[D-036][MD-06][MD-07][ST-R05] 용어 — 미등록 단어는 막음, 같은 바구니의 새 단어는 아는 단어(MD-14), 조합과 다른 약어는 막음', () => {
    const t = row({ kind: 'term', name: '제출번호', abbr: 'SBMT_NO', dom: '번호V20' });
    expect(blocking(port.check(t, [])).map((p) => p.msg)).toContain('미등록 단어: 제출 — 단어를 같이 작성하세요');
    const w = row({ kind: 'word', name: '제출', abbr: 'SBMT' });
    expect(blocking(port.check(t, [t, w]))).toEqual([]);
    const bad = row({ kind: 'term', name: '고객번호', abbr: 'CUS_NO', dom: '번호V20' });
    expect(blocking(port.check(bad, [])).map((p) => p.msg)).toContain('영문약어명은 단어 약어 조합 CUST_NO여야 함');
  });
  it('[D-036] 화면 포트 결과 = rules checkItem 결과(같은 입력 · 같은 문맥)', () => {
    const r = row({ kind: 'term', name: '고객일자', abbr: 'CUST_DT', dom: '없는도메인' });
    expect(port.check(r, [r])).toEqual(checkItem(toCheckItem(r), { ...CTX, batch: [] }));
  });
  it('[D-036][MD-15] 변경 행은 자기 자신과 겹치지 않는다(self)', () => {
    const c: BasketRow = { key: 'c', kind: 'word', op: 'change', id: 'W-1', ver: 1, name: '고객', abbr: 'CUST', chg: { 설명: ['', '사람'] } };
    expect(blocking(port.check(c, [c]))).toEqual([]);
    expect(port.check({ ...c, op: 'retire', why: 'x' }, [])).toEqual([]);
  });
  it('[D-036][ST-R05][ST-R06][BH-dictionary-121] 분해 — 구성 단어 · 결합 약어 · 바구니 단어 · 미등록 · 1음절 의심', () => {
    expect(port.analyze('고객번호', 'term', [])).toMatchObject({ abbr: 'CUST_NO', ok: true, parts: [{ w: '고객', abbr: 'CUST' }, { w: '번호', abbr: 'NO' }] });
    const a = port.analyze('제출일자', 'term', [row({ kind: 'word', name: '제출', abbr: 'SBMT' })])!;
    expect(a.abbr).toBe('SBMT_DT');
    expect(a.parts[0]).toMatchObject({ w: '제출', basket: true });
    expect(port.analyze('모름일자', 'term', [])!.ok).toBe(false);
    expect(port.analyze('  ', 'term', [])).toBeNull();
  });
  it('[D-036][MD-34] 엔터티 용어 — 끝 분류어 접미(정책 entitySuffix)를 약어에', () => {
    expect(port.analyze('산출물기본', 'entity-term', [])).toMatchObject({ abbr: 'DLVRBL_M', ok: true });
  });
  it('[D-036][MD-01] 비슷한 약어는 경고(중복 허용 사유)', () => {
    expect(warnings(port.check(row({ kind: 'word', name: '고객사', abbr: 'CUSTM' }), [])).map((p) => p.f)).toContain('abbr');
  });
});

describe('사전 문맥이 없을 때(202b 연결 전) — 정책 필드 규칙만', () => {
  it('[D-036][PN-12] 사전이 필요한 판정은 하지 않고(틀린 막음 없음), 칸 규칙(약어 6자 · 대문자)은 막는다 · 분해 없음', () => {
    expect(DEFAULT_CHECK.ready).toBe(false);
    expect(DEFAULT_CHECK.check(row({ kind: 'term', name: '모름일자', abbr: 'MR_DT', dom: '없음' }), [])).toEqual([]);
    const p = blocking(DEFAULT_CHECK.check(row({ kind: 'word', name: '제출', abbr: 'submits' }), []));
    expect(p.length).toBeGreaterThan(0);
    expect(p.every((x) => x.f === 'abbr' && /검수 기준 v3/.test(x.msg))).toBe(true);
    expect(DEFAULT_CHECK.check(row({ kind: 'word', op: 'delete', id: 'W', name: '제출' }), [])).toEqual([]);
    expect(DEFAULT_CHECK.analyze('고객번호', 'term', [])).toBeNull();
  });
});

describe('서버 미리 검사 본문 · 결과(202b)', () => {
  it('[D-036] 본문은 바구니 행 그대로(CheckItem), 결과는 항목 키별로 · 서명은 같은 바구니면 같다', async () => {
    const { checkBody, checkSig, problemsByKey } = await import('../src/pages/dictionary/request/check');
    const rows: BasketRow[] = [row({ kind: 'word', name: '제출', abbr: 'SBMT' }), { key: 'c', kind: 'term', op: 'change', id: 'T-1', ver: 1, name: '고객번호', abbr: 'CUST_NO', chg: { 설명: ['', '새'] } }];
    expect(checkBody(rows).items.map((x) => [x.kind, x.op, x.name])).toEqual([['word', 'add', '제출'], ['term', 'change', '고객번호']]);
    expect(checkSig(rows)).toBe(checkSig(rows.map((r) => ({ ...r }))));
    expect(problemsByKey({ policyVer: 3, blocking: true, results: [{ key: 'c', problems: [{ f: 'name', msg: 'm', lvl: 'block' }] }] })).toEqual({ c: [{ f: 'name', msg: 'm', lvl: 'block' }] });
  });
});
