import { describe, expect, it } from 'vitest';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { affectedItems, type JudgeDb } from '../src/judge-store.js';

// F-1125(TP3114-01) 일괄 이름 비교의 그리스 시그마 접기 — JS toUpperCase().toLowerCase()는 Σ를 낱말 끝이면 ς, 아니면 σ로 내려(문맥 따라 다름)
// 조각과 전체 이름의 접기가 달라진다. PostgreSQL ~*(libc)도 글자마다 접어 ς와 σ를 같게 보지 않는다. 두 쪽 모두 σ · ς · Σ를 한 글자로 본다.
// DB 동작(실제 ~*)은 integration/judge.integration.ts의 F-1125 시험.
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

const SIG = '[σςΣ]';
const filler = Array.from({ length: 201 }, (_, i) => ({ refKind: 'word', refKey: `name:단어${i}` }));
const attr = (item_id: string, name: string): Row => ({ area_id: 'A', ver: 1, item_id, name });

describe('F-1125 그리스 끝 시그마 접기', () => {
  it('F-1125 큰 사전(단어 200개 넘음) — 끝 시그마 단어(ΟΔΟΣ · οδος · οδοσ)가 이름 앞 조각 · 끝 위치 어디에 있어도 같은 묶음으로 찾고, DB 확인 정규식은 시그마 세 글자를 한 묶음으로', async () => {
    const names = [attr('front', 'ΟΔΟΣΑΒ'), attr('front2', 'οδοσαβ'), attr('end', 'ΑΒΟΔΟΣ'), attr('end2', 'αβοδος'), attr('mid', 'αβΟΔΟΣγδ'), attr('none', 'αβγδ')];
    for (const w of ['ΟΔΟΣ', 'οδος', 'οδοσ']) {
      const { db, asked } = fakeDb(names);
      const hit = (await affectedItems(db, [...filler, { refKind: 'word', refKey: `name:${w}` }])).map((x) => x.itemId).sort();
      expect(hit, `단어 ${w}`).toEqual(['end', 'end2', 'front', 'front2', 'mid']);
      // 글자 그대로 품지 않은 이름은 DB ~*에 다시 묻는다 — 그 정규식이 σ · ς · Σ를 모두 받아야 DB도 같은 묶음으로 본다
      expect(asked.length, `단어 ${w}`).toBeGreaterThan(0);
      for (const a of asked) expect(a.re, `단어 ${w} · 이름 ${a.name}`).toBe(`${w.slice(0, 3)}${SIG}`);
    }
  });

  it('F-1125 작은 사전(단어 200개 이하) — 한 정규식(~*)도 시그마 세 글자를 한 묶음으로 보낸다', async () => {
    const { db, smallRe } = fakeDb([]);
    await affectedItems(db, [{ refKind: 'word', refKey: 'name:ΟΔΟΣ' }, { refKind: 'word', refKey: 'name:σας' }]);
    expect(smallRe).toEqual([`(ΟΔΟ${SIG}|${SIG}α${SIG})`, `(ΟΔΟ${SIG}|${SIG}α${SIG})`]);
  });
});
