import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { SEARCH_MAP_FROM, SEARCH_MAP_TO, SEARCH_SPACES, searchNorm } from '../../src/audit/search-norm.js';

// T-P1-06 수정 1(TP106-03) — 검색 정규화 규칙 하나를 검색어(JS)와 대상 칸(SQL)에 똑같이.
// 목업 assets/app.js listMatch: normQ = NFC · 전각 ！-～ → 반각 · 전각 공백 → 공백 · 소문자 · trim, 칸은 공백(\s)을 지운 것과도 맞춘다.
// JS ↔ PostgreSQL 결과 대조는 통합 시험(test/integration/audit-events.test.ts)에서 실제 DB로 한다.

/** 목업 normQ 그대로(app.js 3870줄) — 비교 기준 */
const mockNormQ = (s: string) => s.normalize('NFC').replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ').toLowerCase().trim();

describe('검색 정규화 — 목업 normQ와 같은 규칙(TP106-03)', () => {
  it('바꿀 표: 전각 ASCII 94자(U+FF01 ~ U+FF5E) → 반각(U+0021 ~ U+007E), 전각 공백 → 공백 — 길이가 같고 한 글자씩 짝', () => {
    expect([...SEARCH_MAP_FROM]).toHaveLength(95);
    expect([...SEARCH_MAP_TO]).toHaveLength(95);
    expect(SEARCH_MAP_FROM.slice(0, 94)).toBe(Array.from({ length: 94 }, (_, i) => String.fromCharCode(0xff01 + i)).join(''));
    expect(SEARCH_MAP_TO.slice(0, 94)).toBe(Array.from({ length: 94 }, (_, i) => String.fromCharCode(0x21 + i)).join(''));
    expect(SEARCH_MAP_FROM.at(-1)).toBe('　');
    expect(SEARCH_MAP_TO.at(-1)).toBe(' ');
  });

  it('공백 집합은 목업이 나누고 지우는 JS \\s와 같다(기본 다국어 평면 전체를 대조)', () => {
    const js: string[] = [];
    for (let c = 0; c <= 0xffff; c += 1) if (/\s/.test(String.fromCharCode(c))) js.push(String.fromCharCode(c));
    expect([...SEARCH_SPACES].sort()).toEqual(js.sort());
  });

  it('검색어 정규화는 목업 normQ와 같다 — 전각 영숫자 · 기호, 전각 공백, 분해형(NFD) 한글, 대소문자, 앞뒤 공백', () => {
    const samples = [
      'ＥＲＰ－０１　계정', '  KIM ', 'ＴＡＤＭ　실패', '고객주소'.normalize('NFD'), 'ÀÉÎ ölü', '１００％＿반영', 'a\tb\nc', '\u00a0앞뒤\u00a0',
      Array.from({ length: 94 }, (_, i) => String.fromCharCode(0xff01 + i)).join(''),
    ];
    for (const s of samples) expect(searchNorm.text(s), JSON.stringify(s)).toBe(mockNormQ(s));
  });

  it('검색 단어 — 공백(탭 · 줄바꿈 · 전각 공백 · NBSP 포함)으로 나누고 빈 단어는 버린다(목업 split(/\\s+/))', () => {
    expect(searchNorm.words('ＴＡＤＭ　실패')).toEqual(['tadm', '실패']);
    expect(searchNorm.words('야간\t점검\n  월말\u00a0정산　')).toEqual(['야간', '점검', '월말', '정산']);
    expect(searchNorm.words('   ')).toEqual([]);
    expect(searchNorm.words('거래처'.normalize('NFD'))).toEqual(['거래처']);
    for (const s of ['a  b', ' x\u2003y ', 'ＡＢ　ｃ']) expect(searchNorm.words(s)).toEqual(mockNormQ(s).split(/\s+/).filter(Boolean));
  });

  it('대상 칸 SQL 조각 — NFC → 전각 바꾸기 → 소문자 → 공백 지우기 순서, 바꿀 표 · 공백 집합은 JS와 같은 값(매개변수)', () => {
    const q = new PgDialect().sqlToQuery(searchNorm.column(sql`x`));
    expect(q.sql).toBe("translate(lower(translate(normalize(coalesce(x, ''), NFC), $1, $2)), $3, '')");
    expect(q.params).toEqual([SEARCH_MAP_FROM, SEARCH_MAP_TO, SEARCH_SPACES]);
  });
});
