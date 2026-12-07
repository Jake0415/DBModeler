import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { normalizeSearchQuery, planSearch, SEARCH_RULE_NUMBERS, type SearchMatch } from '@neodb/rules';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { chosung, loadCommonEdition, settleDictIndexes, unpackEdition, type CommonEditionData, type PackedEdition } from '../../src/dict-seed.js';
import type { Pool } from 'pg';

/*
 * [TP2101-03] 사전 검색 성능 증거(23 §2 · §6-1 #1) — 규칙(planSearch) 계획을 실제 검색 질의로 옮겨(목록 30건 + 1,000건 상한 집계를 한 질의로)
 * 3자 부분 일치 · 2자 앞부분 일치 · 초성 2자 · 초성 3자 · 여러 단어의 p95와 실행 계획(색인 사용)을 잰다. 3자 이상은 search_extra(D-030) 경로 포함.
 * 데이터: 공통표준 2025.11 적재(16,648건) → 합성 기관 용어를 더해 5만 건. 결과 표는 표준 출력([검색 성능] · [적재 · 색인] 줄)으로 남긴다.
 * 여기 SQL(searchSql)은 측정용 참고 구현이다 — 제품 질의 작성은 T-P2-102(BE) 몫이고 같은 계획을 같은 방식으로 옮기면 된다.
 */
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const seedFile = fileURLToPath(new URL('../../seed-data/common-2025.11.json', import.meta.url));

const SEARCH_COUNT_CAP = SEARCH_RULE_NUMBERS.countCap;
const TABLES = [['word', 'words'], ['domain', 'domains'], ['term', 'terms'], ['entity-term', 'entity_terms'], ['code', 'codes']] as const;
const LIST = 30;
const RUNS = 100;

/** 열 비교 하나 → SQL(열 이름은 계획이 준 것 — name · abbr · chosung · search_extra) */
const matchSql = (m: SearchMatch, ph: string): string => `${m.col} ${m.op} ${ph}`;

/** 검색어 → 검색 질의(종류 전체 · 출처 전체) */
export function searchSql(q: string): { text: string; values: unknown[] } {
  const n = normalizeSearchQuery(q);
  if (!n.ok) throw new Error(n.reason);
  const plan = planSearch(n.q);
  if (plan.mode === 'all') throw new Error('빈 검색은 측정하지 않는다');
  const values: unknown[] = [];
  const ph = (v: string) => { const i = values.indexOf(v); if (i >= 0) return `$${i + 1}`; values.push(v); return `$${values.length}`; };
  const where = plan.anyOf
    .map((conj) => conj.map((cl) => `(${cl.any.map((m) => matchSql(m, ph(m.pattern))).join(' or ')})`).join(' and '))
    .map((c) => `(${c})`).join(' or ');
  const union = TABLES.map(([k, t]) => `select '${k}'::text as kind, id, name, abbr from dict.${t} where ${where}`).join('\n  union all ');
  values.push(plan.countCap + 1);
  const capPh = `$${values.length}`;
  const text = `with hits as (\n  ${union}\n)
select (select count(*)::int from (select 1 from hits limit ${capPh}) c) as counted,
  coalesce((select json_agg(r) from (select kind, id, name, abbr from hits order by name, id limit ${LIST}) r), '[]'::json) as rows`;
  return { text, values };
}

/** 고정 씨앗 난수(측정 표본이 매번 같게) */
function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const HANGUL = /^[가-힣]+$/;

type Kind = '3자 부분 일치' | '2자 앞부분 일치' | '초성 2자' | '초성 3자' | '여러 단어(2단어)';
interface Row { scale: number; kind: Kind; p50: number; p95: number; max: number; capped: number; samples: string; index: string[]; seqTerms: boolean }

/** dict 색인 크기(바이트) — 전체 · search_extra trigram만 */
async function indexBytes(pool: Pool): Promise<{ all: number; extra: number }> {
  const r = (await pool.query(`select coalesce(sum(pg_relation_size(i.indexrelid)), 0)::bigint as a,
      coalesce(sum(pg_relation_size(i.indexrelid)) filter (where c.relname like '%extra_trgm'), 0)::bigint as e
    from pg_index i join pg_class c on c.oid = i.indexrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'dict'`)).rows[0];
  return { all: Number(r.a), extra: Number(r.e) };
}
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)}MB`;

describe('[TP2101-03] 사전 검색 성능 — 실제 검색 질의(목록 30건 + 1,000건 상한 집계) p95 · 실행 계획', () => {
  let pg: RolePg;
  let owner: { db: Db; pool: Pool };
  let data: CommonEditionData;
  const rows: Row[] = [];
  const load: string[] = [];

  beforeAll(async () => {
    pg = await startRolePg();
    data = unpackEdition(JSON.parse(readFileSync(seedFile, 'utf8')) as PackedEdition);
    // 기준 DB(같은 컨테이너): search_extra 생성 열 · 색인을 뺀 0003으로 적재 — D-030 전후 적재 시간 · 색인 크기 비교
    const sup = createDb(pg.superUri(), 1);
    await sup.pool.query('create database neodb_base owner neodb_owner');
    await sup.pool.end();
    const base = createDb(pg.uri('neodb_owner', 'neodb_base'), 2);
    await migrate(base.db, { migrationsFolder: migrations });
    for (const [, t] of TABLES) await base.pool.query(`alter table dict.${t} drop column search_extra`); // 색인도 함께 지워진다
    let t0 = performance.now();
    await loadCommonEdition(base.db, data);
    const baseMs = performance.now() - t0;
    const baseIdx = await indexBytes(base.pool);
    await base.pool.end();

    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    t0 = performance.now();
    await loadCommonEdition(owner.db, data);
    const ms = performance.now() - t0;
    const idx = await indexBytes(owner.pool);
    const col = Number((await owner.pool.query(`select (${TABLES.map(([, t]) => `(select coalesce(sum(pg_column_size(search_extra)), 0) from dict.${t})`).join(' + ')})::bigint as n`)).rows[0].n);
    load.push(`| search_extra 없음(기준) | ${(baseMs / 1000).toFixed(1)}초 | ${mb(baseIdx.all)} | — | — |`);
    load.push(`| search_extra 있음(D-030) | ${(ms / 1000).toFixed(1)}초 | ${mb(idx.all)} | ${mb(idx.extra)} | ${mb(col)} |`);
  });
  afterAll(async () => {
    if (load.length) console.log(['[적재 · 색인] | 0003 | 공통표준 적재(정리 · ANALYZE 포함) | dict 색인 합계 | 그중 extra_trgm 5개 | search_extra 열 값 크기 |', ...load].join('\n[적재 · 색인] '));
    if (rows.length) {
      const lines = rows.map((r) => `| ${r.scale.toLocaleString('en-US')} | ${r.kind} | ${r.p50.toFixed(1)} | ${r.p95.toFixed(1)} | ${r.max.toFixed(1)} | ${r.capped} | ${r.index.join(', ') || '없음'} | ${r.seqTerms ? '예' : '아니오'} | ${r.samples} |`);
      console.log(['[검색 성능] | 건수 | 질의 | p50 ms | p95 ms | 최대 ms | 1,000 상한 걸린 표본(20개 중) | terms 색인 | terms 순차 검색 | 표본 예 |', ...lines].join('\n[검색 성능] '));
    }
    await owner?.pool.end();
    await pg?.container.stop();
  });

  const total = async () => Number((await owner.pool.query(`select (${TABLES.map(([, t]) => `(select count(*) from dict.${t})`).join(' + ')})::int as n`)).rows[0].n);

  /** 실행 계획(JSON)의 terms 노드 — 쓴 색인 이름 · 순차 검색 여부 */
  async function termsPlan(q: string): Promise<{ index: string[]; seq: boolean }> {
    const { text, values } = searchSql(q);
    const plan = (await owner.pool.query(`explain (format json) ${text}`, values)).rows[0]['QUERY PLAN'];
    const index = new Set<string>();
    let seq = false;
    const walk = (n: Record<string, unknown>) => {
      if (n['Relation Name'] === 'terms' && n['Node Type'] === 'Seq Scan') seq = true;
      if (typeof n['Index Name'] === 'string' && n['Index Name'].startsWith('terms_')) index.add(n['Index Name']);
      for (const k of (n.Plans as Record<string, unknown>[] | undefined) ?? []) walk(k);
    };
    walk(plan[0].Plan);
    return { index: [...index].sort(), seq };
  }

  /** 표본마다 질의를 돌려 p50 · p95 · 최대(ms). 결과 형식(건수 ≤ 상한 + 1 · 목록 ≤ 30)도 확인 */
  async function measure(kind: Kind, samples: string[]): Promise<Row> {
    const run = async (q: string) => {
      const { text, values } = searchSql(q);
      const t0 = performance.now();
      const r = (await owner.pool.query(text, values)).rows[0] as { counted: number; rows: unknown[] };
      const ms = performance.now() - t0;
      expect(r.counted).toBeLessThanOrEqual(SEARCH_COUNT_CAP + 1);
      expect(r.rows.length).toBeLessThanOrEqual(LIST);
      return { ms, capped: r.counted > SEARCH_COUNT_CAP, hit: r.counted > 0 };
    };
    for (const q of samples) await run(q); // 데우기(캐시 · 계획)
    const ms: number[] = [];
    let capped = 0;
    let hits = 0;
    for (let i = 0; i < RUNS; i++) {
      const r = await run(samples[i % samples.length]!);
      ms.push(r.ms);
      if (i < samples.length) { capped += r.capped ? 1 : 0; hits += r.hit ? 1 : 0; }
    }
    expect(hits).toBeGreaterThan(0);
    ms.sort((a, b) => a - b);
    const p = (x: number) => ms[Math.min(ms.length - 1, Math.ceil(ms.length * x) - 1)]!;
    const plan = await termsPlan(samples[0]!);
    const row: Row = { scale: await total(), kind, p50: p(0.5), p95: p(0.95), max: ms[ms.length - 1]!, capped, samples: samples.slice(0, 3).join(' · '), index: plan.index, seqTerms: plan.seq };
    rows.push(row);
    return row;
  }

  /** 측정 표본 — 공통표준 용어 이름에서 고정 씨앗으로 20개씩 */
  function samplesOf() {
    const r = rng(20261207);
    const names = data.terms.map((t) => t.name).filter((s) => HANGUL.test(s) && s.length >= 4);
    const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)]!;
    const sub = (s: string, n: number) => { const i = Math.floor(r() * (s.length - n + 1)); return s.slice(i, i + n); };
    const take = (f: () => string) => Array.from({ length: 20 }, f);
    return {
      c3: take(() => sub(pick(names), 3)),
      p2: take(() => pick(names).slice(0, 2)),
      ch2: take(() => chosung(pick(names)).slice(0, 2)),
      ch3: take(() => sub(chosung(pick(names)), 3)),
      // 용어 이름을 두 단어로 나눈 검색어(‘고객 번호’처럼) — 붙여 쓴 형태 · 단어마다 AND 둘 다 타는 표본
      multi: take(() => { const n = pick(names); const k = 2 + Math.floor(r() * (n.length - 3)); return `${n.slice(0, k)} ${n.slice(k)}`; }),
    };
  }

  async function measureAll() {
    const s = samplesOf();
    return {
      c3: await measure('3자 부분 일치', s.c3),
      p2: await measure('2자 앞부분 일치', s.p2),
      ch2: await measure('초성 2자', s.ch2),
      ch3: await measure('초성 3자', s.ch3),
      multi: await measure('여러 단어(2단어)', s.multi),
    };
  }

  /** 색인 사용 단언 — 모든 질의에서 terms 순차 검색 없음, 3자 · 여러 단어는 name · search_extra trigram */
  function expectIndexed(m: Awaited<ReturnType<typeof measureAll>>) {
    for (const r of Object.values(m)) expect(r.seqTerms, `${r.kind} — terms 순차 검색`).toBe(false);
    expect(m.c3.index).toEqual(expect.arrayContaining(['terms_name_trgm', 'terms_extra_trgm']));
    expect(m.multi.index).toEqual(expect.arrayContaining(['terms_name_trgm', 'terms_extra_trgm']));
    expect(m.p2.index).toContain('terms_name_prefix');
    expect(m.p2.index).not.toContain('terms_extra_trgm'); // 2자 이하는 search_extra를 쓰지 않는다
    expect(m.ch2.index.every((i) => i.startsWith('terms_chosung_'))).toBe(true);
    expect(m.ch3.index).toContain('terms_chosung_trgm');
  }

  it('[TP2101-01] 검색 질의가 원본 이음동의어 · 설명 · 여러 단어로 찾는다(계획 → SQL, search_extra 생성 열)', async () => {
    const find = async (q: string) => { const s = searchSql(q); return (await owner.pool.query(s.text, s.values)).rows[0].rows as { id: string; name: string }[]; };
    expect((await find('1회섭취참고량이름')).map((x) => x.id)).toContain('T-C00001'); // 이음동의어(이름은 1회섭취참고량명)
    expect((await find('통상적으로 소비하는')).map((x) => x.id)).toContain('T-C00001'); // 설명 — 두 단어 모두 설명 안에(띄어쓰기 흡수)
    expect((await find('RAFOS')).map((x) => x.id)).toContain('T-C00001'); // 약어
    expect((await find('1회섭취 참고량명')).map((x) => x.name)).toContain('1회섭취참고량명'); // 붙여 쓴 형태
    expect((await find('참고량 1회섭취')).map((x) => x.name)).toContain('1회섭취참고량명'); // 순서가 달라도 단어마다 AND
    expect(await find('참고량 없는단어zz')).toEqual([]);
    for (const x of await find('통상')) expect(x.name.startsWith('통상')).toBe(true); // 2자는 이름 앞부분만 — 설명 · 이음동의어로 찾지 않는다
  });

  it('search_extra는 DB가 계산한다 — 앱 계정이 기관 항목을 쓰면 생성 열이 채워진다(앱이 채우지 않음)', async () => {
    const app = createDb(pg.uri('neodb_app'), 1);
    try {
      await app.pool.query(`insert into dict.words (id, src, name, abbr, chosung, eng, description, synonyms, forbidden) values ('W-PX1', 'org', '시험', 'TST', 'ㅅㅎ', 'Test Word', '시험 설명', '{동의 어}', '{금칙}')`);
      const r = (await app.pool.query("select search_extra from dict.words where id = 'W-PX1'")).rows[0];
      expect(r.search_extra).toBe('TestWord\n시험설명\n동의어\n금칙');
      await app.pool.query("update dict.words set synonyms = '{}' where id = 'W-PX1'");
      expect((await app.pool.query("select search_extra from dict.words where id = 'W-PX1'")).rows[0].search_extra).toBe('TestWord\n시험설명\n금칙');
      await app.pool.query("update dict.words set eng = '', description = '' where id = 'W-PX1'");
      expect((await app.pool.query("select search_extra from dict.words where id = 'W-PX1'")).rows[0].search_extra).toBe('금칙'); // 빈 값은 건너뜀(줄바꿈만 남지 않음)
    } finally {
      await app.pool.query("delete from dict.words where id = 'W-PX1'");
      await app.pool.end();
    }
    const fn = (await owner.pool.query(`select p.provolatile as v, p.proconfig as cfg, has_function_privilege('neodb_ro', p.oid, 'EXECUTE') as ro, has_function_privilege('neodb_app', p.oid, 'EXECUTE') as app
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'dict' and p.proname = 'search_extra_of'`)).rows[0];
    expect(fn).toEqual({ v: 'i', cfg: ['search_path=pg_catalog'], ro: false, app: true });
  });

  it('공통표준 1.7만 건: 모든 질의가 색인을 쓴다(3자 · 여러 단어 = name · search_extra trigram)', async () => {
    expect(await total()).toBe(16648);
    const m = await measureAll();
    expectIndexed(m);
    // 상한: 회귀 경보용(Testcontainers · Docker Desktop · 5개 표 UNION + 집계). 23 §6-1과의 대조는 [검색 성능] 표
    for (const r of Object.values(m)) expect(r.p95, r.kind).toBeLessThan(100);
  }, 300_000);

  it('합성 기관 용어를 더한 5만 건: 같은 질의 p95 · 실행 계획', async () => {
    const r = rng(7);
    const ws = data.words.filter((w) => HANGUL.test(w.name) && w.abbr);
    const need = 50_000 - (await total());
    const cols: string[][] = [[], [], [], [], []];
    for (let i = 0; i < need; i++) {
      const parts = Array.from({ length: 2 + Math.floor(r() * 2) }, () => ws[Math.floor(r() * ws.length)]!);
      const name = parts.map((p) => p.name).join('');
      cols[0]!.push(`T-S${String(i + 1).padStart(6, '0')}`); cols[1]!.push(name); cols[2]!.push(parts.map((p) => p.abbr).join('_')); cols[3]!.push(chosung(name)); cols[4]!.push(data.domains[i % data.domains.length]!.id);
    }
    for (let i = 0; i < need; i += 5000) {
      await owner.pool.query(`insert into dict.terms (id, src, name, abbr, chosung, domain_id) select a, 'org', b, c, d, e from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[]) as t(a, b, c, d, e)`,
        cols.map((c) => c.slice(i, i + 5000)));
    }
    await settleDictIndexes(owner.db);
    expect(await total()).toBe(50_000);
    const m = await measureAll();
    expectIndexed(m);
    for (const r2 of Object.values(m)) expect(r2.p95, r2.kind).toBeLessThan(200);
  }, 300_000);
});
