// MD-42 화면 몫(F-1312 · D-129) — 후보가 걸린 미등록 단어 행의 문구 ‘단어 ‘w’ 후보 {상태}[ · 신청번호]’(목업 standardize.html 181줄 · app.js candState 1667줄)
import { describe, expect, it } from 'vitest';
import { candByWord, dxText } from '../../src/pages/standardize/dx';
import { row } from './stdServer';
import { cand } from '../candidates/server';

const here = [{ ver: 1, entId: 'e1', entName: '고객기본', attrId: 'a1', attrName: '빙글코드' }];

describe('[MD-42] 후보 상태 문구', () => {
  it('[MD-42] W-CAND — 영역 후보의 상태 이름을 붙인다(대기 · 신청 전환 + 신청번호 · 반려)', () => {
    const r = row({ itemId: 'a', name: '빙글코드', st: 'unreg', code: 'W-CAND', cand: '빙글' });
    expect(dxText(r, candByWord([cand({ name: '빙글', here })]))).toBe('단어 ‘빙글’ 후보 대기');
    expect(dxText(r, candByWord([cand({ name: '빙글', state: 'converting', doc: { id: 'REQ-2026-0031', visible: true }, here })]))).toBe('단어 ‘빙글’ 후보 신청 전환 · REQ-2026-0031');
    // 볼 수 없는 신청 문서는 번호를 싣지 않는다(설계 §13.2)
    expect(dxText(r, candByWord([cand({ name: '빙글', state: 'converting', doc: { id: null, visible: false }, here })]))).toBe('단어 ‘빙글’ 후보 신청 전환');
    expect(dxText(r, candByWord([cand({ name: '빙글', state: 'rejected', here })]))).toBe('단어 ‘빙글’ 후보 반려');
  });
  it('[MD-42] 같은 이름 후보가 여럿이면 살아 있는 후보(대기 · 신청 전환)를 고르고, 용어 후보 · 다른 이름은 보지 않는다', () => {
    const m = candByWord([
      cand({ id: 'x1', name: '빙글', state: 'rejected', here }),
      cand({ id: 'x2', kind: 'term', name: '빙글', state: 'done', here }),
      cand({ id: 'x3', name: '빙글', state: 'open', here }),
      cand({ id: 'x4', name: '뱅글', state: 'converting', here }),
    ]);
    expect(m.get('빙글')).toEqual({ state: 'open', doc: null });
    expect(m.has('뱅글')).toBe(true);
    expect(dxText(row({ itemId: 'a', name: '뱅글값', code: 'W-CAND', cand: '빙글' }), m)).toBe('단어 ‘빙글’ 후보 대기');
  });
  it('[MD-42] 후보 목록을 아직 못 읽었거나 그 단어 후보가 없으면 상태 없이 ‘후보’', () => {
    const r = row({ itemId: 'a', name: '빙글코드', code: 'W-CAND', cand: '빙글' });
    expect(dxText(r)).toBe('단어 ‘빙글’ 후보');
    expect(dxText(r, candByWord([]))).toBe('단어 ‘빙글’ 후보');
  });
  it('다른 코드 문구는 후보 목록과 상관없다', () => {
    const m = candByWord([cand({ name: '빙글', here })]);
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-UNREG', cand: '빙글' }), m)).toBe('미등록 단어 ‘빙글’');
    expect(dxText(row({ itemId: 'a', name: '빙글코드', code: 'W-PEND', cand: '빙글' }), m)).toBe('단어 ‘빙글’ 승인 대기');
  });
});
