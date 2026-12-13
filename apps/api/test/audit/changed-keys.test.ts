import { describe, expect, it } from 'vitest';
import { changedKeys } from '../../src/audit/audit-log.service.js';

// T-P4-102f · F-1386 — 감사 목록의 바뀐 칸(changed)은 값이 실제로 바뀐 칸만(BH-settings-005)
describe('changedKeys — 값이 바뀐 칸만', () => {
  it('[BH-settings-005] 기관 정보: 사전 이름만 바꾸면 dictName만(name은 같은 값)', () => {
    expect(changedKeys({ name: '한국데이터', dictName: 'KDA' }, { name: '한국데이터', dictName: 'KDA 표준사전' })).toEqual(['dictName']);
  });
  it('한쪽에만 있는 칸은 바뀐 칸 — 만들기(before 없음) · 지우기(after 없음) · 칸 추가', () => {
    expect(changedKeys(null, { b: 1, a: 2 })).toEqual(['a', 'b']);
    expect(changedKeys({ a: 1 }, null)).toEqual(['a']);
    expect(changedKeys({ days: 30 }, { days: 365, note: 'x' })).toEqual(['days', 'note']);
    expect(changedKeys(null, null)).toEqual([]);
  });
  it('중첩 값은 내용으로 비교 — 키 순서가 달라도 같은 값이면 빠지고, 배열 순서가 다르면 바뀐 칸', () => {
    expect(changedKeys({ m: { x: 1, y: [1, 2] }, s: ['a'] }, { m: { y: [1, 2], x: 1 }, s: ['a'] })).toEqual([]);
    expect(changedKeys({ s: ['a', 'b'] }, { s: ['b', 'a'] })).toEqual(['s']);
    expect(changedKeys({ a: null }, { a: false })).toEqual(['a']);
  });
});
