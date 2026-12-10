// @vitest-environment jsdom
// T-P2-G6F34 수정 2 — 재리뷰 1 막는 지적
//   R1-01(치명): 보완 바구니의 약어 중복 허용 사유(dupWhy)를 초안이 보관 · 불러오기 한다(?redo 자동 보관이 같은 글 칸 목록을 쓴다)
//   R1-02(높음)의 화면 쪽 ‘지금 도메인 실어 보내기’ 시험은 T-P3-006(F-828)에서 지웠다 — 원본 + 바뀐 칸 합치기를 서버 재검사(approvalsRecheck)가 한다
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '@testing-library/react';
import { EMPTY_BASKET, type Basket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { DRAFT_TEXTS, addDraft, draftBasket, readDrafts, writeDrafts } from '../src/pages/dictionary/request/drafts';
import { redoArchives } from '../src/pages/dictionary/request/redo';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
});

describe('[TPG6F34-R1-01] 초안 — 중복 허용 사유 보관 · 불러오기', () => {
  const rows: BasketRow[] = [{ key: 'r1', kind: 'word', op: 'add', name: '고객', abbr: 'CUST', backDoc: 'REQ-2026-0009' }];
  it('[BH-dictionary-201] 중복 허용 사유만 고친 바구니 → 자동 보관 대상 → 보관한 초안을 불러오면 그 사유', () => {
    const cur: Basket = { ...EMPTY_BASKET, items: rows, reason: '원래 사유', dupWhy: '기존 시스템 약어 유지' };
    // 행 · 신청 사유는 원본 그대로, 중복 허용 사유만 고침 → 보관한다
    expect(redoArchives(cur, 'REQ-2026-0009', { items: rows, reason: '원래 사유' })).toBe(true);
    const L = addDraft([], '자동 보관', cur, new Date('2026-12-10T01:00:00Z'), 'd1');
    expect(writeDrafts(localStorage, 'u1', L)).toBe(true);
    const got = readDrafts(localStorage, 'u1')[0]!;
    expect(got.dupWhy).toBe('기존 시스템 약어 유지');
    expect(draftBasket(got)).toEqual({ items: rows, reason: '원래 사유', dupWhy: '기존 시스템 약어 유지' });
  });
  it('이 칸이 생기기 전 초안(dupWhy 없음)은 빈 사유로 불러온다', () => {
    expect(draftBasket({ id: 'd0', name: '옛 초안', at: '', items: rows, reason: '사유' }).dupWhy).toBe('');
  });
  it('초안 글 칸 = 바구니의 사용자 입력 칸 전부(행 · 시스템 칸 id · at 밖)', () => {
    const userTexts = Object.keys(EMPTY_BASKET).filter((k) => !['items', 'id', 'at'].includes(k)).sort();
    expect([...DRAFT_TEXTS].sort()).toEqual(userTexts);
  });
});
