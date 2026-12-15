/**
 * dbcat C2 표준 준수의 사전 입력(T-P5-204 · 계약 dbcatGetConform · 05-c2 §6 · CAT-15) — dict 표를 읽기만 한다.
 * - 용어 = 사용 중(active)인 속성 용어 중 기관 공통 또는 이 시스템 전용, 영문약어가 판의 컬럼 이름(대문자)과 같은 것만 읽는다(전체 사전을 올리지 않음).
 * - 단어 = 사용 중 단어 중 판의 컬럼 이름 조각(_로 나눔)과 같은 영문약어만.
 * - 도메인 물리 타입 = 도메인 이름 → 이 시스템 DBMS · 타입 매핑(rules domainPhysType — 목업 domPhys). 해석 못 하면 null(‘도메인 타입을 알 수 없음’).
 * - 사전 세대 = 판정 세대(dict · type) + 이 시스템 타입 매핑 rev — 준수 실행 재사용 키(dbcatConformRunKey)의 dict.
 */
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { readJudgeGens, schema } from '@neodb/db';
import type { DbcatData, DbcatDictInput } from '@neodb/domain';
import { domainPhysType } from '@neodb/rules';
import type { Q } from './dbcat-access.js';
import type { TypeCtx } from './dbcat-model.js';

const TERM = schema.terms, WORD = schema.words, DOM = schema.domains;
const CHUNK = 5000;

/** 판 컬럼 이름(대문자) · 이름 조각 */
export function columnKeys(d: DbcatData): { names: string[]; parts: string[] } {
  const names = new Set<string>(), parts = new Set<string>();
  for (const c of d.columns) {
    const u = String(c.c).toUpperCase();
    names.add(u);
    for (const p of u.split('_')) if (p) parts.add(p);
  }
  return { names: [...names], parts: [...parts] };
}

const scoped = (t: typeof TERM | typeof WORD, code: string) => and(eq(t.status, 'active'), or(eq(t.scope, 'common'), eq(t.targetSystem, code)));

async function inChunks<T>(keys: readonly string[], q: (part: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < keys.length; i += CHUNK) out.push(...(await q(keys.slice(i, i + CHUNK))));
  return out;
}

export interface DictRead { dict: DbcatDictInput; termIds: Map<string, string>; gen: string }

/** 사전 세대 글 — 준수 재사용 키(dbcatConformRunKey)의 dict. 판 데이터 없이 구할 수 있다(요약이 기록된 실행을 찾을 때 — TP5204-06) */
export const dictGen = (gens: { dict: number; type: number }, mapRev: number | null): string => `d${gens.dict}.t${gens.type}.m${mapRev ?? 0}`;
/** 모델 물리 타입 세대 글 — 비교 재사용 키(dbcatMatchRunKey)의 types(논리 타입 세대 · 이 시스템 타입 매핑 rev — TP5204-02) */
export const typeGen = (gens: { type: number }, mapRev: number | null): string => `t${gens.type}.m${mapRev ?? 0}`;

/** 사전 입력 — 판 컬럼과 맞을 수 있는 용어 · 단어만. termIds = 영문약어(대문자) → 판정에 쓴 용어 id(같은 약어면 기관 용어 먼저 — domain dbcatConform과 같은 순서) */
export async function loadDict(db: Q, d: DbcatData, t: TypeCtx & { mapRev: number | null }): Promise<DictRead> {
  const { names, parts } = columnKeys(d);
  const terms = await inChunks(names, (k) => db.select({ id: TERM.id, name: TERM.name, abbr: TERM.abbr, src: TERM.src, dom: DOM.name })
    .from(TERM).innerJoin(DOM, eq(DOM.id, TERM.domainId))
    .where(and(scoped(TERM, t.code), inArray(sql`upper(${TERM.abbr})`, k))).orderBy(TERM.id));
  const words = await inChunks(parts, (k) => db.select({ abbr: WORD.abbr }).from(WORD).where(and(scoped(WORD, t.code), inArray(sql`upper(${WORD.abbr})`, k))));
  const phys = new Map<string, string | null>();
  const domType = (name: string) => {
    if (!phys.has(name)) phys.set(name, domainPhysType(name, t.types, t.dbms, { code: t.code, rules: t.map }).type);
    return phys.get(name)!;
  };
  const termIds = new Map<string, string>();
  for (const x of [...terms].sort((a, b) => (a.src === 'org' ? 0 : 1) - (b.src === 'org' ? 0 : 1))) {
    const k = String(x.abbr).toUpperCase();
    if (k && !termIds.has(k)) termIds.set(k, x.id);
  }
  const gens = await readJudgeGens(db);
  return {
    dict: {
      terms: terms.map((x) => ({ name: x.name, abbr: x.abbr, src: x.src === 'common' ? 'common' : 'org', dom: x.dom, domType: domType(x.dom) })),
      words: words.map((w) => w.abbr),
    },
    termIds,
    gen: dictGen(gens, t.mapRev),
  };
}
