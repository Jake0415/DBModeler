import { describe, expect, it } from 'vitest';
import { compareTermSig, termSigText } from '@neodb/model-doc';
import { sha256Hex, termSigHash, type TermSigHashSource } from '@neodb/rules';

// T-P6-302b · D-188 1 · 2항 — 참조 서명 해시(F-696). 판 값 = 용어 · 단어(wordIds 순서) · 도메인 · 분류 ver, 그룹은 id만(rev 없음)
const SRC: TermSigHashSource = {
  term: { id: 'T-1', ver: 3 },
  words: [{ id: 'W-1', ver: 1 }, { id: 'W-2', ver: 4 }],
  dom: { id: 'D-1', ver: 2 },
  cls: { id: 'C-1', ver: 5 },
  grp: { id: 'G-1' },
};

describe('termSigHash(D-188)', () => {
  it('같은 입력이면 같은 값 · h = sha256Hex(termSigText) · id만 남긴다', () => {
    const a = termSigHash(SRC), b = termSigHash(structuredClone(SRC));
    expect(a).toEqual(b);
    expect(a).toEqual({ term: 'T-1', words: ['W-1', 'W-2'], dom: 'D-1', cls: 'C-1', grp: 'G-1', h: a.h });
    expect(a.h).toBe(sha256Hex(termSigText({ ...SRC, grp: { id: 'G-1', ver: null } })));
    expect(a.h).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ['용어 ver', { ...SRC, term: { id: 'T-1', ver: 4 } }],
    ['단어 하나 ver', { ...SRC, words: [{ id: 'W-1', ver: 1 }, { id: 'W-2', ver: 5 }] }],
    ['도메인 ver', { ...SRC, dom: { id: 'D-1', ver: 3 } }],
    ['분류 ver', { ...SRC, cls: { id: 'C-1', ver: 6 } }],
  ])('판 하나만 달라도 해시가 다르다 — %s', (_, src) => {
    const now = termSigHash(src);
    expect(now.h).not.toBe(termSigHash(SRC).h);
    expect(compareTermSig(termSigHash(SRC), now)).toBe('changed');
  });

  it('단어 순서가 바뀌면 다른 서명(relinked)', () => {
    const now = termSigHash({ ...SRC, words: [SRC.words![1]!, SRC.words![0]!] });
    expect(now.words).toEqual(['W-2', 'W-1']);
    expect(compareTermSig(termSigHash(SRC), now)).toBe('relinked');
  });

  it('그룹은 id만 — 입력에 rev · ver를 실어도 해시에 들어가지 않는다(D-188 1항)', () => {
    const withRev = { ...SRC, grp: { id: 'G-1', rev: 9, ver: 9 } } as unknown as TermSigHashSource;
    expect(termSigHash(withRev)).toEqual(termSigHash(SRC));
    expect(compareTermSig(termSigHash(SRC), termSigHash(withRev))).toBe('same');
  });

  it('그룹 · 분류 · 도메인이 바뀌면 relinked, 같으면 same', () => {
    const saved = termSigHash(SRC);
    expect(compareTermSig(saved, termSigHash(SRC))).toBe('same');
    expect(compareTermSig(saved, termSigHash({ ...SRC, grp: { id: 'G-2' } }))).toBe('relinked');
    expect(compareTermSig(saved, termSigHash({ ...SRC, cls: { id: 'C-2', ver: 5 } }))).toBe('relinked');
    expect(compareTermSig(saved, termSigHash({ ...SRC, dom: null }))).toBe('relinked');
    expect(compareTermSig(null, termSigHash(SRC))).toBe('none');
  });

  it('용어만 있는 근거(단어 · 도메인 · 분류 · 그룹 없음)도 서명을 만든다', () => {
    const s = termSigHash({ term: { id: 'T-9', ver: 1 } });
    expect(s).toEqual({ term: 'T-9', h: s.h });
    expect(s.h).toBe(sha256Hex(termSigText({ term: { id: 'T-9', ver: 1 } })));
  });
});
