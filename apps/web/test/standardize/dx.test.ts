// 표준 맞추기 진단 문구(목업 standardize.html 156 ~ 181 · 187줄) — 코드별 문구 표 · 미등록 단어 표시.
import { describe, expect, it } from 'vitest';
import { dxText, unregWord } from '../../src/pages/standardize/dx';
import { row } from './stdServer';

describe('진단 문구', () => {
  it('[BH-standardize-012] 사전에 있음 · 신청 중 · 1음절 · 조합 가능 — 목업 178줄 문구', () => {
    expect(dxText(row({ itemId: 'a', code: 'T-HAVE', proposal: { termId: 'T-C01120', name: '고객번호', phys: 'CUST_NO', domainId: null } }))).toBe('사전에 있음 T-C01120');
    expect(dxText(row({ itemId: 'a', code: 'T-HAVE' }))).toBe('사전에 있음');
    expect(dxText(row({ itemId: 'a', code: 'T-WAIT' }))).toBe('용어 신청 진행 중');
    // F-637 ②: 볼 수 있는 진행 중 신청 문서 id가 행에 있으면 목업 178줄처럼 ‘<문서> 진행 중 — 기다림’
    expect(dxText(row({ itemId: 'a', code: 'T-WAIT', doc: 'REQ-2026-0017' }))).toBe('REQ-2026-0017 진행 중 — 기다림');
    expect(dxText(row({ itemId: 'a', code: 'T-SUS' }))).toBe('1음절 단어 포함 — 분해 확인');
    expect(dxText(row({ itemId: 'a', code: 'T-COMB' }))).toBe('단어 조합 가능 — 용어 신청');
  });
  it('[BH-standardize-013] 미등록 단어 — 승인 대기 · 후보 · 미등록(목업 181줄)', () => {
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-PEND', cand: '빙글' }))).toBe('단어 ‘빙글’ 승인 대기');
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-CAND', cand: '빙글' }))).toBe('단어 ‘빙글’ 후보');
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-UNREG', cand: '빙글' }))).toBe('미등록 단어 ‘빙글’');
    // 서버가 단어를 주지 않으면 이름 전체(목업 181줄 w = … || nm)
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-UNREG' }))).toBe('미등록 단어 ‘빙글코드’');
  });
  it('그 밖의 코드 — 목업 156 ~ 176 · 187줄 문구', () => {
    expect(dxText(row({ itemId: 'a', code: 'OK' }))).toBe('표준');
    expect(dxText(row({ itemId: 'a', code: 'X-EX' }))).toBe('예외 — 사유 기록');
    expect(dxText(row({ itemId: 'a', code: 'X-NA' }))).toBe('비대상');
    expect(dxText(row({ itemId: 'a', code: 'X-NA-RULE' }))).toBe('비대상 규칙 일치 — 표준 대상에서 뺌');
    expect(dxText(row({ itemId: 'a', code: 'T-DONE' }))).toBe('승인 완료 — 모델에 반영하면 표준');
    expect(dxText(row({ itemId: 'a', code: 'T-ENDED' }))).toBe('신청이 반려 · 회수됨 — 다시 맞추기');
    expect(dxText(row({ itemId: 'a', name: '고객구분', code: 'T-GONE' }))).toBe('표준 연결 끊김 — 사전에서 삭제된 용어 ‘고객구분’(재검토) · 다른 용어로 다시 연결하거나 예외로');
    expect(dxText(row({ itemId: 'a', code: 'P-RULE' }))).toBe('검수 기준 위반');
    expect(dxText(row({ itemId: 'E', kind: 'entity', code: 'E-NAME' }))).toBe('테이블명 미정 — 엔터티 용어 신청');
    expect(dxText(row({ itemId: 'E', kind: 'entity', code: 'T-HAVE', proposal: { termId: 'E-0001', name: '고객', phys: 'CUST', domainId: null } }))).toBe('사전에 있음 E-0001');
  });
  it('[BH-standardize-013] 이름 칸 아랫줄 미등록 단어 — 미등록 행만', () => {
    expect(unregWord(row({ itemId: 'a', name: '빙글코드', st: 'unreg', code: 'W-UNREG' }))).toBe('빙글코드');
    expect(unregWord(row({ itemId: 'a', name: '빙글코드', st: 'unreg', code: 'W-PEND', cand: '빙글' }))).toBe('빙글');
    expect(unregWord(row({ itemId: 'a', st: 'comb', code: 'T-COMB' }))).toBeNull();
  });
});
