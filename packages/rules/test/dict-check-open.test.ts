import { describe, expect, it } from 'vitest';
import type { CheckOpenItem } from '@neodb/domain';
import { checkItem, decomposeName, openForKind } from '../src/index.js';

/**
 * T-P2-G6F14 수정 1(TPG6F14-03) — 화면 · 서버가 함께 쓰는 순수 도우미 openForKind.
 * GET /dictionary/check-context의 open은 모든 종류를 싣는다. checkItem은 충돌을 '같은 이름 · 같은 종류'로 보지만 신청 번호는 같은 이름의 첫 항목에서 고르므로,
 * open 전체를 그대로 넘기면 다른 종류 문서의 번호(또는 번호 없는 문구)가 나온다(F-362). 검사 항목과 같은 종류만 골라 넘긴다.
 */
const openMsg = (ps: ReturnType<typeof checkItem>) => ps.filter((p) => p.f === 'name' && /신청/.test(p.msg)).map((p) => p.msg);

describe('openForKind — 검사 항목과 같은 종류의 결재 중 항목만', () => {
  const open: CheckOpenItem[] = [
    { doc: 'REQ-2026-0001', item: { kind: 'term', op: 'add', name: '회원', abbr: 'MBR' } },
    { doc: 'REQ-2026-0002', item: { kind: 'word', op: 'add', name: '회원', abbr: 'MBR' } },
    { doc: null, item: { kind: 'domain', name: '회원' } },
    { doc: 'REQ-2026-0003', item: { kind: 'code', op: 'add', name: '상태코드' } },
  ];

  it('같은 종류만 남긴다(순서 유지) — 단어 · 도메인 · 코드 · 도메인분류', () => {
    expect(openForKind(open, 'word').map((o) => o.doc)).toEqual(['REQ-2026-0002']);
    expect(openForKind(open, 'domain').map((o) => o.doc)).toEqual([null]);
    expect(openForKind(open, 'code').map((o) => o.doc)).toEqual(['REQ-2026-0003']);
    expect(openForKind(open, 'class')).toEqual([]);
    expect(openForKind([], 'word')).toEqual([]);
  });

  it('용어 · 엔터티 용어는 같은 종류를 앞에, 그 뒤에 신규 단어(분해 입력 — 승인 전 단어)', () => {
    const rev = [...open].reverse();
    expect(openForKind(rev, 'term').map((o) => `${o.item.kind}:${o.doc}`)).toEqual(['term:REQ-2026-0001', 'word:REQ-2026-0002']);
    expect(openForKind(open, 'entity-term').map((o) => `${o.item.kind}:${o.doc}`)).toEqual(['word:REQ-2026-0002']);
  });

  it('입력 배열을 바꾸지 않는다(순수)', () => {
    const before = JSON.stringify(open);
    openForKind(open, 'term');
    expect(JSON.stringify(open)).toBe(before);
  });

  it('같은 이름 두 종류가 섞인 사례 — 단어 검사는 단어 문서의 신청 번호를 말한다(전체 open을 그대로 넘기면 용어 문서 번호가 나온다)', () => {
    const word = { kind: 'word' as const, name: '회원', abbr: 'MBR' };
    expect(openMsg(checkItem(word, { dict: [], open }))).toEqual(['REQ-2026-0001에서 같은 이름을 신청 중']);
    expect(openMsg(checkItem(word, { dict: [], open: openForKind(open, 'word') }))).toEqual(['REQ-2026-0002에서 같은 이름을 신청 중']);
  });

  it('같은 이름 두 종류 — 볼 수 없는 다른 종류 문서가 앞에 있어도 볼 수 있는 같은 종류 문서의 번호를 말한다 · 볼 수 없는 같은 종류면 번호 없는 문구', () => {
    const mixed: CheckOpenItem[] = [
      { doc: null, item: { kind: 'term', name: '고객등급' } },
      { doc: 'REQ-2026-0009', item: { kind: 'domain', op: 'add', name: '고객등급' } },
    ];
    const dom = { kind: 'domain' as const, name: '고객등급', abbr: 'CUST_GRD' };
    expect(openMsg(checkItem(dom, { dict: [], open: mixed }))).toEqual(['같은 이름으로 다른 신청이 진행 중입니다']);
    expect(openMsg(checkItem(dom, { dict: [], open: openForKind(mixed, 'domain') }))).toEqual(['REQ-2026-0009에서 같은 이름을 신청 중']);
    const term = { kind: 'term' as const, name: '고객등급', abbr: 'CUST_GRD' };
    expect(openMsg(checkItem(term, { dict: [], open: openForKind(mixed, 'term') }))).toEqual(['같은 이름으로 다른 신청이 진행 중입니다']);
  });

  it('같은 이름의 다른 종류만 결재 중이면 충돌 문구가 없다', () => {
    const code = { kind: 'code' as const, name: '회원', abbr: 'MBR' };
    expect(openForKind(open, 'code').some((o) => o.item.name === '회원')).toBe(false);
    expect(openMsg(checkItem(code, { dict: [], open: openForKind(open, 'code') }))).toEqual([]);
  });

  it('용어 검사 — 같은 이름 단어가 앞에 있어도 용어 문서 번호를 말하고, 분해에는 결재 중 신규 단어가 그대로 쓰인다', () => {
    const rev = [...open].reverse();
    const picked = openForKind(rev, 'term');
    expect(openMsg(checkItem({ kind: 'term', name: '회원', abbr: 'MBR' }, { dict: [], open: picked }))).toEqual(['REQ-2026-0001에서 같은 이름을 신청 중']);
    const withWord = decomposeName('회원', { dict: [], open: picked }, []);
    const without = decomposeName('회원', { dict: [], open: openForKind(rev, 'domain') }, []);
    expect(JSON.stringify(withWord)).not.toBe(JSON.stringify(without));
  });
});
