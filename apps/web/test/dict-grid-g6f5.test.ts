// T-P3-G6F5 — 사전 표 행 아래 문구의 규칙 링크(목업 dict-grid.html 543줄 · app.js ruleLink — ‘기준 보기’, BH-dict-grid-024)
import { describe, expect, it } from 'vitest';
import { ruleRefHref } from '../src/pages/dict-grid/grid';

describe('사전 표 — 규칙 링크', () => {
  it('[BH-dict-grid-024] 이름 규칙(naming.*)은 검수 기준의 이름 절, 칸 규칙은 종류 · 칸으로', () => {
    expect(ruleRefHref('naming.compose')).toBe('/rules?sec=naming');
    expect(ruleRefHref('naming.endsWithFormatWord')).toBe('/rules?sec=naming');
    expect(ruleRefHref('word.abbr')).toBe('/rules?k=word&f=abbr');
    expect(ruleRefHref(undefined)).toBeNull();
  });
});
