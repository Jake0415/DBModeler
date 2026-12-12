// MD-42 화면 몫(F-1312 · D-129) — 후보가 걸린 미등록 단어 행의 문구 ‘단어 ‘w’ 후보 {상태}[ · 신청번호]’(목업 standardize.html 181줄 · app.js candState 1667줄)
// 상태는 판정 행의 candSt(서버가 읽을 때 겹쳐 줌 — 다른 영역에서 생긴 후보도), 신청번호는 서버가 열람을 확인한 docId만(TP4004b-02 · 04)
import { describe, expect, it } from 'vitest';
import { dxText } from '../../src/pages/standardize/dx';
import { row } from './stdServer';

describe('[MD-42] 후보 상태 문구', () => {
  it('[MD-42] W-CAND — 판정 행의 candSt 상태 이름을 붙인다(대기 · 신청 전환 + 신청번호 · 반려)', () => {
    const r = (o: object) => row({ itemId: 'a', name: '빙글코드', st: 'unreg', code: 'W-CAND', cand: '빙글', ...o });
    expect(dxText(r({ candSt: 'open' }))).toBe('단어 ‘빙글’ 후보 대기');
    expect(dxText(r({ candSt: 'converting', docId: 'REQ-2026-0031' }))).toBe('단어 ‘빙글’ 후보 신청 전환 · REQ-2026-0031');
    // 볼 수 없는 신청 문서는 서버가 null — 번호를 싣지 않는다(설계 §13.2)
    expect(dxText(r({ candSt: 'converting', docId: null }))).toBe('단어 ‘빙글’ 후보 신청 전환');
    expect(dxText(r({ candSt: 'rejected' }))).toBe('단어 ‘빙글’ 후보 반려');
  });
  it('[MD-42] candSt가 없거나(옛 서버) 모르는 값이면 상태 없이 ‘후보’', () => {
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-CAND', cand: '빙글' }))).toBe('단어 ‘빙글’ 후보');
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-CAND', cand: '빙글', candSt: null }))).toBe('단어 ‘빙글’ 후보');
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-CAND', cand: '빙글', candSt: 'zzz' }))).toBe('단어 ‘빙글’ 후보');
  });
  it('[MD-42] W-PEND — 볼 수 있는 신청번호(docId)가 있으면 ‘승인 대기 · 번호’, 없으면 ‘승인 대기’만(목업 181줄)', () => {
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-PEND', cand: '빙글', docId: 'REQ-2026-0040' }))).toBe('단어 ‘빙글’ 승인 대기 · REQ-2026-0040');
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-PEND', cand: '빙글', docId: null }))).toBe('단어 ‘빙글’ 승인 대기');
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-PEND', cand: '빙글' }))).toBe('단어 ‘빙글’ 승인 대기');
  });
  it('다른 코드 문구는 candSt와 상관없다', () => {
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-UNREG', cand: '빙글', candSt: 'open' }))).toBe('미등록 단어 ‘빙글’');
  });
});
