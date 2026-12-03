import { sql, type AnyColumn, type SQL } from 'drizzle-orm';

// 검색 정규화 — 목업 assets/app.js listMatch(normQ + 공백 지우기)의 규칙 하나를 검색어(JS)와 대상 칸(SQL) 두 쪽에
// 같은 표로 만든다(T-P1-06 수정 1 · TP106-03). 순서:
//   1) NFC  2) 전각 ASCII ！ ~ ～(U+FF01 ~ U+FF5E, 94자) → 반각 · 전각 공백(U+3000) → 공백  3) 소문자
//   4) 공백(ECMAScript \s와 같은 집합)은 단어 구분 — 검색어는 그것으로 나누고, 대상 칸은 공백을 지운 뒤 단어를 찾는다.
// 목업은 칸에서 ‘그대로 포함 || 공백 지운 칸에 포함’을 보는데, 단어에는 공백이 없으므로 앞쪽이 참이면 뒤쪽도 참 — 뒤쪽 하나와 같다.
// 소문자: JS toLowerCase ↔ PostgreSQL lower(DB ctype en_US.utf8). 한글 · ASCII · 라틴 악센트 글자는 같고,
// 그리스어 낱말 끝 시그마 · 터키어 İ만 다르다(감사 기록의 이름 · 대상 · 사유에서 쓸 일이 없어 받아들인다).

const chars = (from: number, to: number) => String.fromCharCode(...Array.from({ length: to - from + 1 }, (_, i) => from + i));

/** 바꿀 글자 — 전각 ASCII 94자 + 전각 공백(95자) */
export const SEARCH_MAP_FROM = chars(0xff01, 0xff5e) + '\u3000';
/** 바뀐 글자 — 같은 자리의 반각 ASCII 94자 + 공백(95자) */
export const SEARCH_MAP_TO = chars(0x21, 0x7e) + ' ';
/** 공백 — ECMAScript \s(WhiteSpace + LineTerminator)와 같은 집합. 목업이 split(/\s+/) · replace(/\s+/g, '')에 쓰는 것 */
export const SEARCH_SPACES = '\t\n\v\f\r \u00a0\u1680' + chars(0x2000, 0x200a) + '\u2028\u2029\u202f\u205f\u3000\ufeff';

/** 같은 세 표에서 JS 정규화와 SQL 조각을 함께 만든다 — 한쪽만 바뀌지 않게 */
function makeSearchNorm() {
  const map = new Map([...SEARCH_MAP_FROM].map((c, i) => [c, SEARCH_MAP_TO[i]!] as const));
  const hex = (c: string) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;
  const spaces = new RegExp(`[${[...SEARCH_SPACES].map(hex).join('')}]+`);
  const fold = (s: string) => [...s.normalize('NFC')].map((c) => map.get(c) ?? c).join('').toLowerCase();
  return {
    /** 검색어 정규화(앞뒤 공백 제거) — 목업 normQ와 같다 */
    text: (s: string) => fold(s).trim(),
    /** 검색 단어 — 정규화 뒤 공백으로 나눈다(빈 단어 버림) */
    words: (s: string) => fold(s).split(spaces).filter(Boolean),
    /** 대상 칸 — 같은 정규화 + 공백 지우기(NULL은 빈 글자). 바꿀 표 · 공백 집합은 매개변수로 */
    column: (col: AnyColumn | SQL): SQL =>
      sql`translate(lower(translate(normalize(coalesce(${col}, ''), NFC), ${SEARCH_MAP_FROM}, ${SEARCH_MAP_TO})), ${SEARCH_SPACES}, '')`,
  };
}

export const searchNorm = makeSearchNorm();
