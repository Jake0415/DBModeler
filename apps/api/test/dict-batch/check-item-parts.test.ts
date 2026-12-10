import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy } from '@neodb/domain';
import { checkItem, type CheckCtxInput } from '@neodb/rules';
import { toCheckItem } from '../../src/dict/dict-check.ctx.js';

/*
 * T-P3-103 할 일 4(101 수정 1 넘길 것 2 · TP3101-02) — 결재 재검사 입력(toCheckItem)이 고른 분해(parts)를 넘겨
 * checkItem이 엑셀 판정과 같은 분해로 판정한다. 기본 분해(앞에서 가장 긴 단어)는 ‘고객번 + 호’, 고른 분해는 ‘고객 + 번호’.
 */
const W = (id: string, name: string, abbr: string) => ({ id, kind: 'word' as const, name, abbr, ver: 1, status: 'active' as const });
const ctx: CheckCtxInput = {
  dict: [W('W1', '고객', 'CUST'), W('W2', '번호', 'NO'), W('W3', '고객번', 'CSTB'), W('W4', '호', 'HO'), { id: 'D1', kind: 'domain', name: '번호V20', abbr: '', ver: 1, status: 'active' }],
  policy: defaultCheckPolicy(),
};
const composeBlock = (probs: ReturnType<typeof checkItem>) => probs.filter((p) => p.lvl === 'block' && p.f === 'abbr');

describe('toCheckItem — 고른 분해 parts 전달', () => {
  it('항목 칸 parts를 out.parts로 넘긴다(용어)', () => {
    expect(toCheckItem({ key: 'r2', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20', parts: ['고객', '번호'] }).parts).toEqual(['고객', '번호']);
  });

  it('항목 칸이 없으면 신청 값 after.parts(반영 재검사 · 결재 중 항목)를 넘긴다', () => {
    expect(toCheckItem({ key: 'r2', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', after: { parts: ['고객', '번호'] } }).parts).toEqual(['고객', '번호']);
  });

  it('단어 · 도메인 항목에는 parts를 싣지 않는다', () => {
    expect(toCheckItem({ key: 'r2', kind: 'word', op: 'add', name: '고객', abbr: 'CUST', parts: ['고객'] }).parts).toBeUndefined();
  });

  it('[MD-09] 고른 분해로 계산한 약어(CUST_NO)를 결재 재검사가 막지 않는다 — 기본 분해면 CSTB_HO와 달라 막힌다', () => {
    const picked = toCheckItem({ key: 'r2', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20', parts: ['고객', '번호'] });
    const plain = toCheckItem({ key: 'r2', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' });
    expect(composeBlock(checkItem(plain, ctx)).length).toBeGreaterThan(0);
    expect(composeBlock(checkItem(picked, ctx))).toEqual([]);
  });
});
