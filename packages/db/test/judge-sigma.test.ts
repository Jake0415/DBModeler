import { describe, expect, it } from 'vitest';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { affectedItems, type JudgeDb } from '../src/judge-store.js';

// F-1125(TP3114-01) 일괄 이름 비교의 그리스 시그마 접기 — JS toUpperCase().toLowerCase()는 Σ를 낱말 끝이면 ς, 아니면 σ로 내려(문맥 따라 다름)
// 조각과 전체 이름의 접기가 달라진다. PostgreSQL ~*(libc)도 글자마다 접어 ς와 σ를 같게 보지 않고, 개발 DB 로캘 C(infra/docker-compose.dev.yml)에서는
// ASCII 밖 글자의 대소문자를 아예 접지 않는다(TP6G6B8-01). 그래서 DB에 보내는 정규식은 JS가 같은 글자로 접는 변형을 글자마다 묶음으로 넣는다 —
// 여기서는 그 정규식을 대소문자 구분(로캘 C보다 엄격)으로 돌려 JS 접기와 같은 이름을 고르는지 본다. DB 동작(실제 ~* · 로캘 C)은 integration/judge.integration.ts의 [F-1125] 시험.
const dialect = new PgDialect();
type Row = { area_id: string; ver: number; item_id: string; name: string };

/** 가짜 DB — 투영 표 행을 돌려주고, DB 확인(unnest … ~*)에 물은 (이름, 정규식) 쌍을 기록해 모두 맞다고 답한다 */
function fakeDb(attrs: Row[]) {
  const asked: Array<{ name: string; re: string }> = [];
  const smallRe: string[] = [];
  const db = {
    selectDistinct: () => ({ from: () => ({ where: async () => [] }) }),
    execute: async (q: SQL) => {
      const { sql: text, params } = dialect.sqlToQuery(q);
      if (text.includes('unnest(') && text.includes('~* re')) {
        const [names, res] = params as [string[], string[]];
        names.forEach((name, i) => asked.push({ name, re: res[i]! }));
        return { rows: [...new Set(names)].map((n) => ({ n })) };
      }
      if (text.includes('name ~*')) { smallRe.push(String(params.at(-1))); return { rows: [] }; }
      if (text.includes('item_id, name from model.attr_idx')) return { rows: attrs };
      return { rows: [] };
    },
  };
  return { db: db as unknown as JudgeDb, asked, smallRe };
}

/** DB에 보낸 정규식을 대소문자 구분으로 — 로캘 C의 ~*는 ASCII 밖 글자를 접지 않으므로 정규식 묶음만으로 맞아야 한다 */
const cMatch = (re: string, name: string) => new RegExp(re, 'u').test(name);
const filler = Array.from({ length: 201 }, (_, i) => ({ refKind: 'word', refKey: `name:단어${i}` }));
const attr = (item_id: string, name: string): Row => ({ area_id: 'A', ver: 1, item_id, name });

describe('[F-1125] 그리스 끝 시그마 접기', () => {
  it('[F-1125] 큰 사전(단어 200개 넘음) — 끝 시그마 단어(ΟΔΟΣ · οδος · οδοσ)가 이름 앞 조각 · 끝 위치 어디에 있어도 같은 묶음으로 찾고, DB 확인 정규식은 로캘 C(대소문자 구분)에서도 그 이름에 맞는다', async () => {
    const names = [attr('front', 'ΟΔΟΣΑΒ'), attr('front2', 'οδοσαβ'), attr('end', 'ΑΒΟΔΟΣ'), attr('end2', 'αβοδος'), attr('mid', 'αβΟΔΟΣγδ'), attr('none', 'αβγδ')];
    for (const w of ['ΟΔΟΣ', 'οδος', 'οδοσ']) {
      const { db, asked } = fakeDb(names);
      const hit = (await affectedItems(db, [...filler, { refKind: 'word', refKey: `name:${w}` }])).map((x) => x.itemId).sort();
      expect(hit, `단어 ${w}`).toEqual(['end', 'end2', 'front', 'front2', 'mid']);
      // 글자 그대로 품지 않은 이름은 DB ~*에 다시 묻는다 — 로캘 C는 ο와 Ο도 접지 않으므로 정규식 묶음만으로 그 이름에 맞아야 DB도 같은 묶음으로 본다
      expect(asked.length, `단어 ${w}`).toBeGreaterThan(0);
      for (const a of asked) expect(cMatch(a.re, a.name), `단어 ${w} · 이름 ${a.name} · 정규식 ${a.re}`).toBe(true);
      expect(asked.map((a) => a.name).sort(), `단어 ${w}`).toEqual(expect.arrayContaining(names.filter((n) => n.name !== w && !n.name.includes(w) && n.item_id !== 'none').map((n) => n.name)));
    }
  });

  it('[F-1125] 작은 사전(단어 200개 이하) — 한 정규식(~*)이 로캘 C(대소문자 구분)에서도 시그마 · 그리스 대소문자를 한 묶음으로 고른다', async () => {
    const { db, smallRe } = fakeDb([]);
    await affectedItems(db, [{ refKind: 'word', refKey: 'name:ΟΔΟΣ' }, { refKind: 'word', refKey: 'name:σας' }]);
    expect(smallRe).toHaveLength(2); // 속성 · 엔터티 표 각각 한 번
    for (const re of smallRe) {
      for (const n of ['ΟΔΟΣΑΒ', 'οδοσαβ', 'οδοςαβ', 'αβοδος', 'αβΟΔΟΣγδ', 'ΣΑΣ', 'σας', 'xσασ']) expect(cMatch(re, n), `${re} · ${n}`).toBe(true);
      for (const n of ['αβγδ', 'οδοαβ', 'σα']) expect(cMatch(re, n), `${re} · ${n}`).toBe(false);
    }
  });

  it('[F-1125] 한글 · 영문 · 숫자 · 특수문자 단어 — 글자 그대로(특수문자 이스케이프) + 영문 대소문자 묶음, 다른 글자는 고르지 않는다', async () => {
    const { db, smallRe } = fakeDb([]);
    await affectedItems(db, ['단어1', 'a.b', '(', 'Id', '[x]', 'k', 'ß'].map((w) => ({ refKind: 'word', refKey: `name:${w}` })));
    const re = smallRe[0]!;
    for (const n of ['고객단어1', 'A.B', 'xa.bx', '(괄호', 'ID', 'id', '[X]', 'K', 'K', 'Straße']) expect(cMatch(re, n), n).toBe(true); // U+212A 켈빈 기호(JS 접기로 k)
    for (const n of ['단어2', 'axb', '괄호)', 'i', 'x', '[]']) expect(cMatch(re, n), n).toBe(false);
  });
});
