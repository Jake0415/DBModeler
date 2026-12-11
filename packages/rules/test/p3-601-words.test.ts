import { describe, expect, it } from 'vitest';
import type { CheckDictEntry, CheckItem } from '@neodb/domain';
import { checkCtxNarrower, checkItem, compoundOf, splitWords } from '@neodb/rules';

// T-P3-601 ③ MD-07 복합어 중복 경고 + 공통표준 신청의 검사(기관 형식 규칙 제외)
const W = (id: string, name: string, abbr: string, o: Partial<CheckDictEntry> = {}): CheckDictEntry => ({ id, kind: 'word', name, abbr, ver: 1, status: 'active', ...o });
const DICT = [W('W1', '요구', 'RQR'), W('W2', '사항', 'MTTR'), W('W3', '고', 'HIGH'), W('W4', '객', 'GST'), W('W5', '회원', 'MBR'), W('W6', '명', 'NM'), W('W7', '폐지', 'ABL', { status: 'retired' }), W('W8', '요구사', 'RQS')];
const word = (name: string, o: Partial<CheckItem> = {}): CheckItem => ({ kind: 'word', op: 'add', name, abbr: 'ZZZ', ...o });
const compound = (it: CheckItem, o: { common?: boolean } = {}) => checkItem(it, { dict: DICT, ...o }).filter((p) => p.rule === 'word.compound');

describe('낱말 나누기', () => {
  const has = (w: string) => ['가나', '가', '나다', '다', '나'].includes(w);
  it('조각이 가장 적은 나누기 — 같은 수면 앞이 긴 것', () => expect(splitWords('가나다', has)).toEqual(['가나', '다']));
  it('남는 글자가 있으면 없음', () => { expect(splitWords('가라', has)).toBeNull(); expect(splitWords('', has)).toBeNull(); });
  it('앞에서 가장 긴 단어로는 못 나눠도 다른 나누기를 찾는다', () => expect(compoundOf('요구사항', (w) => ['요구', '사항', '요구사'].includes(w))).toEqual(['요구', '사항']));
  it('긴 이름도 바로 끝난다', () => expect(splitWords('가'.repeat(200), has)).toHaveLength(200));
});

describe('[MD-07] 복합어 중복 경고', () => {
  it('새 단어가 이미 있는 단어 조합이면 경고 + 기존 표기(막지 않음)', () => {
    expect(compound(word('요구사항'))).toEqual([expect.objectContaining({ f: 'name', lvl: 'warn', rule: 'word.compound', msg: '이미 있는 단어 조합으로 나뉨: 요구 + 사항(RQR_MTTR) — 새 단어 대신 기존 단어를 쓰세요' })]);
    expect(checkItem(word('요구사항', { eng: 'requirement' }), { dict: DICT }).some((p) => p.lvl === 'block')).toBe(false);
  });
  it('1음절 조각은 경고하지 않는다 — 명 · 자는 예외', () => {
    expect(compound(word('고객'))).toEqual([]);
    expect(compound(word('회원명'))[0]!.msg).toContain('회원 + 명(MBR_NM)');
  });
  it('사용 중지 단어 · 자기 자신 · 변경 신청 · 용어는 보지 않는다', () => {
    expect(compound(word('요구폐지'))).toEqual([]);
    expect(compound(word('요구'))).toEqual([]);
    expect(compound(word('요구사항', { op: 'change', id: 'W9' }))).toEqual([]);
    expect(compound({ kind: 'term', op: 'add', name: '요구사항', abbr: 'RQR_MTTR' })).toEqual([]);
  });
  it('추린 문맥으로도 같은 결과', () => {
    const it0 = word('요구사항');
    expect(checkItem(it0, checkCtxNarrower({ dict: DICT })(it0))).toEqual(checkItem(it0, { dict: DICT }));
  });
});

describe('[BH-std-common-044] 공통표준 신청의 검사', () => {
  it('[02] 도메인명 등 기관 형식은 보지 않고, 분류 참조 · 중복은 본다', () => {
    const dom = (name: string, o: Partial<CheckItem> = {}): CheckItem => ({ kind: 'domain', op: 'add', name, ...o });
    const ctx = { dict: [{ id: 'D1', kind: 'domain' as const, name: '금액N15', abbr: '', ver: 1, status: 'active' as const }], classes: [{ name: '금액', fw: '금액', group: 'g1', active: true }], groups: [{ id: 'g1', name: '금액', active: true }], types: [{ ab: 'N', n: '숫자', arg: 'p,s' as const, active: false, scope: 'SYS' }] };
    for (const n of ['금액', '금액N', '금액N18,2', '모름N3']) {
      expect(checkItem(dom(n), ctx).some((p) => p.lvl === 'block'), n).toBe(true);
      expect(checkItem(dom(n, { cls: '금액', dg: '금액' }), { ...ctx, common: true }), n).toEqual([]);
    }
    expect(checkItem(dom('금액N15'), { ...ctx, common: true }).map((p) => p.f)).toEqual(['name']);
    expect(checkItem(dom('금액N18', { cls: '없음' }), { ...ctx, common: true }).map((p) => p.msg)).toEqual(["도메인분류 '없음'가 없음 — 분류를 같이 작성하세요"]);
    expect(checkItem(dom('금액N18', { cls: '금액', dg: '딴것' }), { ...ctx, common: true }).map((p) => p.f)).toEqual(['dg']);
  });
  it('기관 규칙(rule이 붙은 줄)은 빼고 중복 · 참조는 남긴다', () => {
    const it0 = word('요구', { abbr: 'too_long_abbr_1' });
    const all = checkItem(it0, { dict: DICT });
    expect(all.some((p) => p.rule)).toBe(true);
    const c = checkItem(it0, { dict: DICT, common: true });
    expect(c).toEqual(all.filter((p) => !p.rule));
    expect(c.some((p) => p.msg.includes('같은 이름이 사전에 있음'))).toBe(true);
    expect(compound(word('요구사항'), { common: true })).toEqual([]);
  });
});
