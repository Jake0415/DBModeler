// 표준 사전 검색 성능 기준선(T-P2-104 — 성능 측정 틀 e2e/perf/ 시작, 03-test-plan §3-1 · §8 · 23-performance-spike §0 · §2 · §6 #1 · #3).
// - 데이터: 시드(공통표준 약 1.66만) 그대로 1회 + 합성 기관 용어를 더해 dict 5개 표 합계 5만 건 1회(D-030 · packages/db dict-search-perf.integration.ts와 같은 규모).
//   합성 행은 id 접두 E2EPERF_(e2e/fixtures/dict-data.ts)로 넣고 끝에 지운다. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll).
// - 측정: 로그인한 세션 쿠키로 검색 API(dictionarySearchItems)를 API 포트에 직접 부른다(Node fetch — 브라우저 · Playwright 요청 중계 비용을 빼고 HTTP 왕복만).
//   종류마다 데우기 10회 뒤 검색어 150개(고정 씨앗) → p50 · p95. 같은 검색어로 같은 SQL(apps/api/src/dict — 측정용으로 읽기만)을 EXPLAIN (ANALYZE, BUFFERS)로
//   돌려 DB 실행 시간(p50 · p95)과 순차 검색(Seq Scan) 여부를 따로 적는다 — 23 숫자는 DB 질의 시간이다.
// - 판정(23 §0 · §2 · §6 #1): 3자 이상 p95 10ms 미만, 2글자 이하(앞부분 일치) · 1,000건 캡 p95 15ms 미만. API 왕복이 넘으면 DB 몫으로 판정한다
//   (DB 몫이 기준 안이면 통과 · HTTP 몫으로 보고). 기준이 없는 종류(여러 단어 · 6단어 · 빈 검색 cursor)는 측정값 + 실행 계획만 적는다(F-297 · F-302 · F-333).
// - 가상화 표(23 §6 #3): 빈 검색으로 끝까지 내리며 DOM에 그린 결과 행 수를 잰다(판정은 조정자 — 측정값만). 화면 경로 시간(입력 → 행 그림)은 참고값.
// - 측정값은 콘솔 표 · test.info().annotations로 남긴다. 측정하지 않은 종류가 있으면 실패(G5 규칙).
import { performance } from 'node:perf_hooks';
import { expect, type Page } from '@playwright/test';
import pg from 'pg';
// 앱 소스는 정적 import 로만 부른다(F-1278) — 동적 import()(ESM)는 같은 작업자에서 앞 파일이 CommonJS 로 먼저 부른 @neodb/* 의 이름을 못 찾는다(scripts/test/e2e-esm-import.test.ts)
import * as dictSqlMod from '../../apps/api/src/dict/dict.sql';
import * as dictQueryMod from '../../apps/api/src/dict/dict.query';
import { SEARCH_COUNT_CAP } from '../../packages/domain/src/dict';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { PERF_TOTAL, chosung, dictTotal, loadPerfTerms, removePerfTerms, rng, testPassword, withOwner } from '../fixtures/dict-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

resetScenarioBeforeAll();

const API = `http://localhost:${Number(process.env.API_PORT || 4310)}`;
const RUNS = 150;
const WARM = 10;
const LOAD_LIMIT_MS = 180_000;

type Kind =
  | 'c3' | 'abbr3' | 'ch3' | 'all3' | 'p2' | 'ch2' | 'p1' | 'multi' | 'six' | 'cap' | 'emptyFront' | 'emptyDeep';
const KINDS: { kind: Kind; label: string; limitMs: number | null; spike17k: string; spike50k: string }[] = [
  { kind: 'c3', label: '이름 부분 일치 3자', limitMs: 10, spike17k: '2.2', spike50k: '2.1' },
  { kind: 'abbr3', label: '약어 3자', limitMs: 10, spike17k: '2.3', spike50k: '3.0' },
  { kind: 'ch3', label: '초성 3자', limitMs: 10, spike17k: '3.4', spike50k: '4.3' },
  { kind: 'all3', label: '통합 3자(이름 · 약어 · 초성 섞음)', limitMs: 10, spike17k: '2.2', spike50k: '2.3' },
  { kind: 'p2', label: '이름 2자(앞부분 일치)', limitMs: 15, spike17k: '—(20만 2.5)', spike50k: '—(20만 2.5)' },
  { kind: 'ch2', label: '초성 2자(앞부분 일치)', limitMs: 15, spike17k: '4.4', spike50k: '17.2' },
  { kind: 'p1', label: '이름 1자(앞부분 일치)', limitMs: 15, spike17k: '—(20만 4.7)', spike50k: '—(20만 4.7)' },
  { kind: 'multi', label: '여러 단어 2 ~ 5단어(F-297)', limitMs: null, spike17k: '—', spike50k: '—' },
  { kind: 'six', label: '6단어(F-302 — 앞 5단어)', limitMs: null, spike17k: '—', spike50k: '—' },
  { kind: 'cap', label: '1,000건 캡 흔한 3자', limitMs: 15, spike17k: '—(20만 캡 14.4)', spike50k: '—(20만 캡 14.4)' },
  { kind: 'emptyFront', label: '빈 검색 cursor 앞쪽(F-333)', limitMs: null, spike17k: '—', spike50k: '—' },
  { kind: 'emptyDeep', label: '빈 검색 cursor 깊은 쪽(키셋)', limitMs: null, spike17k: '—(20만 키셋 0.9)', spike50k: '—(20만 키셋 0.9)' },
];

interface Row {
  scale: number; kind: Kind; label: string; n: number; p50: number; p95: number; db50: number; db95: number;
  limitMs: number | null; verdict: string; seq: string; plan: string; capped: number; spike: string; samples: string;
  /** DB가 가장 느린 검색어 3개 — 3번 다시 잰 최소값(ms). 다른 worktree와 같이 쓰는 DB 컨테이너의 우연한 부하와 질의 자체를 가른다 */
  slow: string;
  /** 빈 검색 — EXPLAIN을 API 경로(읽기 전용 트랜잭션 + enable_sort off)로 쟀는지 · 그 설정 없이 잰 값(고치기 전 방식, 비교 참고) */
  path: string; plain: string;
}
const results: Row[] = [];

const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(s.length * q) - 1))]!;
};
const r1 = (x: number) => Math.round(x * 10) / 10;
const b64u = (s: string) => Buffer.from(s, 'utf8').toString('base64url');

async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    return (await c.query<T>(text, values)).rows;
  } finally {
    await c.end();
  }
}

/** API 세션 — 로그인 응답의 쿠키를 그대로 실어 보낸다 */
async function apiSession(id: string): Promise<string> {
  const r = await fetch(`${API}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, password: testPassword() }) });
  expect(r.status, `${id} 로그인`).toBe(200);
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  expect(cookies).not.toBe('');
  return cookies;
}

/** 검색어 · 커서 표본 — 공통표준(시드)에서 고정 씨앗으로 */
async function samples(): Promise<Record<Kind, Record<string, string>[]>> {
  const r = rng(20261207);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const sub = (s: string, n: number) => { const i = Math.floor(r() * (s.length - n + 1)); return s.slice(i, i + n); };
  const take = (f: () => Record<string, string>) => Array.from({ length: RUNS }, f);
  const names = (await sql<{ name: string }>(`select name from dict.terms where src = 'common' and name ~ '^[가-힣]{4,}$'`)).map((x) => x.name);
  const abbrs = (await sql<{ a: string }>(`select distinct unnest(string_to_array(abbr, '_')) a from dict.terms where src = 'common'`)).map((x) => x.a).filter((a) => /^[A-Z]{3,}$/.test(a));
  const multi = (
    await sql<{ ws: string[] }>(
      `select array_agg(w.name order by u.ord) ws from dict.terms t cross join lateral unnest(t.word_ids) with ordinality u(wid, ord)
         join dict.words w on w.id = u.wid where t.src = 'common' and cardinality(t.word_ids) between 2 and 5 group by t.id`,
    )
  ).map((x) => x.ws.join(' '));
  const six = (await sql<{ d: string }>(`select description d from dict.terms where src = 'common' and array_length(regexp_split_to_array(trim(description), '\\s+'), 1) >= 7`))
    .map((x) => x.d.trim().split(/\s+/).slice(0, 6).join(' '));
  // 1,000건 캡에 걸리는 흔한 3자 — 설명 · 이름의 3글자 조각 중 1,100곳 넘게 나오는 것(공백 없는 것)
  const cap = (
    await sql<{ g: string }>(
      `select g from (select id, substr(replace(description, ' ', ''), i, 3) g from (select id, description from dict.words union all select id, description from dict.terms) d,
         generate_series(1, 30) i) x where char_length(g) = 3 group by g having count(distinct id) > 1100 order by count(distinct id) desc limit 40`,
    )
  ).map((x) => x.g);
  expect(cap.length, '캡 검색어 후보').toBeGreaterThan(0);
  // 빈 검색 키셋 위치 — 정렬 키 (name, id, kind)로 앞쪽 10% · 뒤쪽 10%
  const all = await sql<{ name: string; id: string; kind: string }>(
    `select name, id, kind from (select name, id, 'word' kind from dict.words union all select name, id, 'domain' from dict.domains union all select name, id, 'term' from dict.terms
       union all select name, id, 'entity-term' from dict.entity_terms union all select name, id, 'code' from dict.codes) u order by name, id, kind`,
  );
  const cur = (i: number) => ({ cursor: b64u(JSON.stringify([all[i]!.name, `${all[i]!.kind}:${all[i]!.id}`])) });
  const front = Array.from({ length: RUNS }, (_, i) => cur(Math.floor((all.length * 0.1 * i) / RUNS)));
  const goyeok = all.findIndex((x) => x.name === '고객');
  if (goyeok >= 0) front[0] = cur(goyeok); // F-333 보고의 예(‘고객’)
  const deep = Array.from({ length: RUNS }, (_, i) => cur(all.length - 1 - 200 - Math.floor((all.length * 0.1 * i) / RUNS)));
  const q = (s: string) => ({ q: s });
  return {
    c3: take(() => q(sub(pick(names), 3))),
    abbr3: take(() => q(sub(pick(abbrs), 3))),
    ch3: take(() => q(sub(chosung(pick(names)), 3))),
    all3: take(() => { const n = pick(names); const k = r(); return q(k < 0.34 ? sub(n, 3) : k < 0.67 ? sub(pick(abbrs), 3) : sub(chosung(n), 3)); }),
    p2: take(() => q(pick(names).slice(0, 2))),
    ch2: take(() => q(chosung(pick(names)).slice(0, 2))),
    p1: take(() => q(pick(names).slice(0, 1))),
    multi: take(() => q(pick(multi))),
    six: take(() => q(pick(six))),
    cap: take(() => q(pick(cap))),
    emptyFront: front,
    emptyDeep: deep,
  };
}

type SqlMod = { buildSearchSql: (q: unknown) => { text: string; values: unknown[] } };
type QueryMod = { parseSearchQuery: (raw: Record<string, unknown>) => { plan: { mode: string } } };

const DICT_TABLES = new Set(['words', 'terms', 'domains', 'codes', 'entity_terms', 'code_values']);
/**
 * 같은 검색어의 SQL을 EXPLAIN (ANALYZE, BUFFERS)로 — 실행 시간 · dict 표 순차 검색 · 쓴 색인.
 * 빈 검색(mode all)은 API와 같은 경로로 — 읽기 전용 트랜잭션 + `set local enable_sort = off`(apps/api dict.service.ts sortedByIndex, TP2104-01).
 * apiPath=false는 그 설정 없이(고치기 전 시험의 측정 방식) — 비교 참고값으로만 쓴다.
 */
async function explain(c: pg.Client, mods: { s: SqlMod; q: QueryMod }, params: Record<string, string>, apiPath = true) {
  const parsed = mods.q.parseSearchQuery({ limit: '200', ...params });
  const st = mods.s.buildSearchSql(parsed);
  const inTx = apiPath && parsed.plan.mode === 'all';
  type Plan = { 'QUERY PLAN': [{ 'Execution Time': number; Plan: unknown }] };
  let res: pg.QueryResult<Plan>;
  if (inTx) {
    await c.query('begin read only');
    try {
      await c.query('set local enable_sort = off');
      res = await c.query<Plan>(`explain (analyze, timing off, buffers, format json) ${st.text}`, st.values);
      await c.query('commit');
    } catch (e) {
      await c.query('rollback').catch(() => {});
      throw e;
    }
  } else {
    res = await c.query<Plan>(`explain (analyze, timing off, buffers, format json) ${st.text}`, st.values);
  }
  const plan = res.rows[0]!['QUERY PLAN'][0];
  const seq = new Set<string>(); const idx = new Set<string>();
  const walk = (n: Record<string, unknown>) => {
    // FORMAT JSON(VERBOSE 없음)에는 Schema 칸이 없다 — dict 표 이름으로 본다
    if (n['Node Type'] === 'Seq Scan' && DICT_TABLES.has(String(n['Relation Name']))) seq.add(String(n['Relation Name']));
    if (typeof n['Index Name'] === 'string') idx.add(n['Index Name']);
    for (const ch of (n['Plans'] as Record<string, unknown>[] | undefined) ?? []) walk(ch);
  };
  walk(plan.Plan as Record<string, unknown>);
  return { ms: plan['Execution Time'], seq: [...seq], idx: [...idx], inTx };
}

async function measure(scale: number, cookie: string, smp: Record<Kind, Record<string, string>[]>) {
  const mods = {
    s: dictSqlMod as unknown as SqlMod,
    q: dictQueryMod as unknown as QueryMod,
  };
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    for (const k of KINDS) {
      const list = smp[k.kind];
      const url = (p: Record<string, string>) => `${API}/api/v1/dictionary/search?${new URLSearchParams({ limit: '200', ...p })}`;
      // 데우기: 표본 전체 1회(버퍼 캐시 · 계획 캐시) + 앞 WARM개 한 번 더
      for (const p of [...list, ...list.slice(0, WARM)]) await (await fetch(url(p), { headers: { cookie } })).arrayBuffer();
      const ms: number[] = [];
      let capped = 0;
      for (const p of list) {
        const t0 = performance.now();
        const res = await fetch(url(p), { headers: { cookie } });
        const body = (await res.json()) as { total: number; totalCapped: boolean };
        ms.push(performance.now() - t0);
        expect(res.status, `${k.kind} ${JSON.stringify(p)}`).toBe(200);
        if (body.totalCapped) capped++;
      }
      const db: number[] = []; const seq = new Set<string>(); const idx = new Map<string, number>();
      const dbBy: { p: Record<string, string>; ms: number }[] = [];
      let inTx = 0;
      for (const p of list) {
        const e = await explain(c, mods, p);
        if (e.inTx) inTx++;
        db.push(e.ms);
        dbBy.push({ p, ms: e.ms });
        e.seq.forEach((s) => seq.add(s));
        e.idx.forEach((s) => idx.set(s, (idx.get(s) ?? 0) + 1));
      }
      const slowest = dbBy.sort((a, b) => b.ms - a.ms).slice(0, 3);
      const slow: string[] = [];
      for (const x of slowest) {
        let min = Infinity;
        for (let i = 0; i < 3; i++) min = Math.min(min, (await explain(c, mods, x.p)).ms);
        slow.push(`${x.p.q ?? '(cursor)'} ${r1(x.ms)}→${r1(min)}`);
      }
      // 빈 검색은 API와 같은 설정으로 쟀어야 한다(TP2104-01) — 표본 모두
      if (k.kind === 'emptyFront' || k.kind === 'emptyDeep') expect(inTx, `${k.label} — EXPLAIN을 API 경로(읽기 전용 · enable_sort off)로`).toBe(list.length);
      let plain = '—';
      if (inTx > 0) {
        const pdb: number[] = []; const pseq = new Set<string>();
        for (const p of list) { const e = await explain(c, mods, p, false); pdb.push(e.ms); e.seq.forEach((x) => pseq.add(x)); }
        plain = `DB p50 ${r1(pct(pdb, 0.5))} · p95 ${r1(pct(pdb, 0.95))} · Seq ${pseq.size ? [...pseq].join(', ') : '없음'}`;
      }
      const p95 = pct(ms, 0.95), db95 = pct(db, 0.95);
      const verdict = k.limitMs == null ? '기준 없음(측정값)' : p95 < k.limitMs ? '통과' : db95 < k.limitMs ? '통과(DB 몫 기준 안 · HTTP 몫 초과)' : '실패(DB 몫 초과)';
      const topIdx = [...idx.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n]) => n).join(', ');
      results.push({
        scale, kind: k.kind, label: k.label, n: ms.length, p50: r1(pct(ms, 0.5)), p95: r1(p95), db50: r1(pct(db, 0.5)), db95: r1(db95),
        limitMs: k.limitMs, verdict, seq: seq.size ? [...seq].join(', ') : '없음', plan: topIdx, capped,
        spike: scale > 30_000 ? k.spike50k : k.spike17k, samples: list.slice(0, 3).map((p) => p.q ?? '(cursor)').join(' · '), slow: slow.join(' · '),
        path: inTx ? `API 경로 ${inTx}/${list.length}` : '일반', plain,
      });
    }
  } finally {
    await c.end();
  }
}

function report(scale: number) {
  const rows = results.filter((r) => r.scale === scale);
  console.log(`\n[사전 검색 성능] dict ${scale.toLocaleString('en-US')}건 — API 왕복(ms) · DB 실행(EXPLAIN ANALYZE, ms)`);
  console.table(rows.map((r) => ({ 종류: r.label, n: r.n, p50: r.p50, p95: r.p95, 'DB p50': r.db50, 'DB p95': r.db95, 기준: r.limitMs ? `<${r.limitMs}` : '—', 판정: r.verdict, 순차검색: r.seq, 캡: r.capped, '23 스파이크 p95': r.spike, '느린 예(첫→재측정 최소)': r.slow, 색인: r.plan, 'EXPLAIN 경로': r.path, '설정 없이(고치기 전 방식)': r.plain })));
  for (const r of rows) {
    test.info().annotations.push({ type: `perf ${scale}`, description: `${r.label}: p50 ${r.p50} · p95 ${r.p95} · DB p50 ${r.db50} · DB p95 ${r.db95} · 기준 ${r.limitMs ?? '—'} · ${r.verdict} · Seq ${r.seq} · 캡 ${r.capped}/${r.n} · 색인 ${r.plan} · 23: ${r.spike} · 예 ${r.samples} · 느린 예(DB 첫→재측정 최소 ms) ${r.slow} · EXPLAIN ${r.path} · 설정 없이(고치기 전 방식) ${r.plain}` });
  }
}

function judge(scale: number) {
  const rows = results.filter((r) => r.scale === scale);
  expect(rows.map((r) => r.kind), '측정하지 않은 종류가 없어야 한다').toEqual(KINDS.map((k) => k.kind));
  for (const r of rows) expect(r.n, r.label).toBe(RUNS);
  // 캡 검색어는 모두 1,000건에서 끊긴다(totalCapped) — 23 §6-1
  expect(rows.find((r) => r.kind === 'cap')!.capped, `캡 검색어 ${RUNS}개 모두 ${SEARCH_COUNT_CAP}건 상한`).toBe(RUNS);
  const bad = rows.filter((r) => r.verdict.startsWith('실패')).map((r) => `${r.label} DB p95 ${r.db95}ms ≥ ${r.limitMs}ms`);
  // D-121(조정자 결정 · D-117 보충과 같은 방식): 23 §6-1 DB 몫 p95는 공유 DB 잡음으로 경계에서 흔들린다(예: ‘1,000건 캡’ 31.6ms ≥ 15ms) —
  // 값은 위 report(annotations · 콘솔)에 남기고 넘은 종류는 경고 주석만 단다. 막지 않는다(P6 계약 작업 F-1250, G6에서 조용할 때 다시 잰다).
  // 나머지 단언(측정 종류 · 표본 수 · 캡 상한 · 실행 계획)은 그대로 막는다.
  for (const b of bad) {
    test.info().annotations.push({ type: 'warning', description: `F-1250 · D-121 — 23 §6-1 DB 몫 p95 기준 넘음(막지 않음): ${b}` });
    console.warn(`[경고] F-1250 · D-121 — ${b}`);
  }
}

test.describe('표준 사전 검색 성능 기준선(T11)', () => {
  test.setTimeout(900_000);
  // 시험마다 따로 준비한다(앞 시험이 실패해 작업자가 다시 떠도 뒤 시험이 측정되게 — 측정하지 않은 항목 = 실패)
  let smp: Record<Kind, Record<string, string>[]> | null = null;
  const ready = async () => {
    smp ??= await samples();
    return { smp, cookie: await apiSession('tda') };
  };

  test('[SC-10][ST-R03][F-333] 시드 1.66만 건 — 검색 종류별 API p50 · p95 · DB 실행 시간 · 실행 계획(23 §6 #1)', async () => {
    const total = await withOwner(dictTotal);
    expect(total, '시드 = 공통표준만(약 1.66만)').toBeLessThan(20_000);
    const { smp: s, cookie } = await ready();
    await measure(total, cookie, s);
    report(total);
    judge(total);
  });

  test('[SC-10] 가상화 표(23 §6 #3) — 빈 검색으로 끝까지 내릴 때 DOM에 그린 결과 행 수 · (참고) 입력 → 행 그림 시간', async ({ page, accountAuth }) => {
    await accountAuth.login(TEST_ACCOUNTS.find((a) => a.id === 'tda')!);
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    // 첫 목록 응답(빈 검색 · cursor 없음)을 페이지 이동 전에 기다리기 시작한다 — 진행은 이 응답의 items · total · nextCursor로 초기화한다(TP2104-R1-01)
    const isSearch = (r: { url(): string }) => new URL(r.url()).pathname === '/api/v1/dictionary/search';
    // 목록 요청만 — 종류 칩 건수 요청(limit 1 · kind · src)은 제외
    const isFirstList = (r: { url(): string }) => { const p = new URL(r.url()).searchParams; return isSearch(r) && !p.has('cursor') && !p.get('q') && !p.has('kind') && !p.has('src') && p.get('limit') !== '1'; };
    const isCursor = (r: { url(): string }) => { const p = new URL(r.url()).searchParams; return isSearch(r) && p.has('cursor') && !p.get('q') && !p.has('kind') && !p.has('src'); };
    // 받은 건수는 모든 목록 응답(첫 쪽 + 이어 받기)으로 센다 — 신청 권한이 있으면 화면이 머리 체크 대상(그린 앞 500행, 목업 CAP)까지
    // 스스로 이어 받는다(DictionaryPage 자동 이어 받기). 시험이 내려서 받은 쪽만 세면 그 쪽들이 빠진다(T-P2-G6F34)
    // TPG6F34-05: 진척은 첫 응답부터 이어지는 커서 사슬(첫 쪽 nextCursor → 그 커서로 받은 쪽의 nextCursor → …)과 그 사슬에서 받은 고유 행 id 수로만 센다.
    // 첫 쪽을 다시 받은 응답 · 같은 커서를 다시 받은 응답 · 사슬 밖 응답은 세지 않는다(응답 도착 순서와 상관없이 커서로 잇는다)
    type ListBody = { items: Array<{ kind?: string; id?: string }>; nextCursor: string | null };
    let chainFirst: ListBody | null = null;
    const byCursor = new Map<string, ListBody>();
    const counted: Array<Promise<void>> = [];
    page.on('response', (r) => {
      if (!isFirstList(r) && !isCursor(r)) return;
      const c = isCursor(r) ? new URL(r.url()).searchParams.get('cursor') : null;
      counted.push(
        r.json().then(
          (b: ListBody) => {
            if (r.status() !== 200) return;
            if (c === null) chainFirst ??= b;
            else if (!byCursor.has(c)) byCursor.set(c, b);
          },
          () => undefined,
        ),
      );
    });
    // 사슬을 따라가며 고유 행 수 · 이어 받기 쪽 수 · 사슬 끝의 다음 커서(null = 끝)를 낸다
    let loaded = 0;
    let lastNext: string | null = null;
    let pages = 0;
    const walk = () => {
      if (!chainFirst) return;
      const ids = new Set<string>();
      const add = (b: ListBody) => b.items.forEach((it) => ids.add(`${it.kind ?? ''}/${it.id ?? ''}`));
      add(chainFirst);
      let next = chainFirst.nextCursor;
      let n = 0;
      const used = new Set<string>();
      while (next !== null && byCursor.has(next) && !used.has(next)) {
        used.add(next);
        const b = byCursor.get(next)!;
        add(b);
        n++;
        next = b.nextCursor;
      }
      loaded = ids.size;
      lastNext = next;
      pages = n;
    };
    const settle = async () => {
      await Promise.all(counted);
      walk();
    };
    const firstResp = page.waitForResponse(isFirstList);
    await page.goto('/dictionary?all=1'); // 빈 /dictionary는 기관 사전 최근 변경 8건(목업 isRecent · T-P3-009) — 전체를 끝까지 내리는 측정은 [전체 보기](all=1)
    const first = await firstResp;
    expect(first.status(), '첫 목록 응답').toBe(200);
    const firstBody = (await first.json()) as { items: unknown[]; total: number; nextCursor: string | null };
    await page.waitForLoadState('networkidle');
    const rows = (p: Page) => p.locator('main table').first().locator('tbody tr:has(td:nth-child(4))');
    await expect(rows(page).first()).toBeVisible();
    // 결과 줄(‘16,xxx건’)이 채워진 뒤 읽는다 — 첫 응답 전에는 비어 있다
    await expect(page.locator('main').getByRole('status')).toHaveText(/[0-9]/);
    const statusText = (await page.locator('main').getByRole('status').innerText()).trim();
    const loadedTotal = Number(statusText.replace(/\D+/g, ''));
    // 진행 판정(TP2104-02 · TPG6F34-05): 커서 사슬 끝의 nextCursor가 null이 될 때까지. 받은 건수 = 사슬의 고유 행 수.
    // DOM 결과 행 수는 내리는 동안 표본을 모아 가상화 판정(≤ DOM_MAX — 23 §6 #3 약 40행)에 쓴다.
    const domFirst = await rows(page).count();
    const samplesDom: number[] = [domFirst];
    await settle();
    let stalled = false;
    // F-824: 480초는 반복 진입 조건이 아니라 전체 경과 판정이다 — 마지막 이어 받기가 상한을 넘겨 끝나도 통과로 세지 않는다(아래 elapsed 단언).
    const LIMIT_MS = 480_000;
    // F-824: 23 §6 #3 ‘화면에 그리는 행은 약 40개’(§4 실측 41행 — 32px 행 · 1080px 화면). 약 40에 20% 여유 = 48(가상화 아님 = 받은 행 전부라 수천 행).
    const DOM_MAX = 48;
    const t0 = Date.now();
    let idle = 0;
    // 끝 = 사슬의 마지막 응답에 다음 커서 없음(받은 건수가 전체에 닿아도 다음 커서가 남으면 계속 받는다)
    while (Date.now() - t0 < LIMIT_MS && lastNext !== null) {
      samplesDom.push(await rows(page).count());
      // 표 끝까지 내린다 — 응답이 없으면 다시 내려 본다(새로 붙은 행이 아직 안 그려졌을 때 대비, 3번까지)
      let got = null;
      for (let i = 0; i < 3 && !got; i++) {
        const next = page.waitForResponse(isCursor, { timeout: Math.max(1, Math.min(5_000, LIMIT_MS - (Date.now() - t0))) }).catch(() => null);
        // 다시 내릴 때는 위로 조금 올렸다가 내린다(끝 감시 행이 계속 보이면 교차 관찰이 다시 일어나지 않으므로)
        if (i > 0) await page.locator('main table').first().locator('tbody tr').nth(Math.max(0, (await rows(page).count()) - 60)).scrollIntoViewIfNeeded();
        await page.locator('main table').first().locator('tbody tr').last().scrollIntoViewIfNeeded();
        got = await next;
      }
      if (!got) { stalled = true; break; }
      expect(got.status(), '이어 받기 응답').toBe(200);
      const before = `${loaded}|${lastNext}`;
      await settle();
      // 받은 응답이 사슬을 잇지 못하면(같은 커서 · 첫 쪽 다시 받기) 진척이 아니다 — 3번 이어지면 끊김
      idle = before === `${loaded}|${lastNext}` ? idle + 1 : 0;
      if (idle >= 3) { stalled = true; break; }
    }
    await settle();
    const elapsed = (Date.now() - t0) / 1000;
    const reachedEnd = lastNext === null;
    const domNow = await rows(page).count();
    samplesDom.push(domNow);
    const domMax = Math.max(...samplesDom);
    const virtual = domMax <= DOM_MAX ? `가상화(그린 행 ≤ ${DOM_MAX})` : '가상화 아님(받은 행을 모두 그림)';
    const progress = reachedEnd ? `끝까지 받음(nextCursor ${lastNext === null ? '소진' : '남음'})` : stalled ? '이어 받기 끊김' : `시간 상한 ${LIMIT_MS / 1000}s까지`;
    console.log(`[가상화 표] 받은 행 ${loaded} / 전체 ${loadedTotal}(첫 응답 total ${firstBody.total}) · 첫 쪽 받은 ${firstBody.items.length} · DOM ${domFirst} · 이어 받기 ${pages}번 · ${progress} · ${elapsed}s · DOM 결과 행 최대 ${domMax} · 마지막 ${domNow} · ${virtual}`);
    test.info().annotations.push({ type: 'perf virtual', description: `받은 행 ${loaded}/${loadedTotal}(첫 응답 total ${firstBody.total}) · 첫 쪽 받은 ${firstBody.items.length} · DOM ${domFirst} · 이어 받기 ${pages}번 · ${progress} · ${elapsed}s · DOM 결과 행 최대 ${domMax} · 마지막 ${domNow} · 기준(23 §6 #3) 약 40 · ${virtual}` });
    expect(loadedTotal, '전체 건수(결과 줄)').toBeGreaterThan(200);
    expect(stalled, `이어 받기가 끝 전에 끊기지 않아야 한다 — 받은 행 ${loaded}/${loadedTotal}`).toBe(false);
    expect(firstBody.total, '첫 응답 total = 결과 줄 건수').toBe(loadedTotal);
    expect(pages, '이어 받기를 한 번 이상 함').toBeGreaterThan(0);
    // TPG6F34-05: 완주 = 사슬 마지막 응답에 다음 커서 없음 + 사슬에서 받은 고유 행 수 = 전체(중복 응답 제외)
    expect(elapsed, `끝까지 받기 전체 경과 ${elapsed}s — 상한 ${LIMIT_MS / 1000}s 이내`).toBeLessThanOrEqual(LIMIT_MS / 1000);
    expect(reachedEnd, `시간 상한 ${LIMIT_MS / 1000}s 안에 끝까지 받아야 한다(사슬 끝 nextCursor 없음) — 받은 행 ${loaded}/${loadedTotal}`).toBe(true);
    expect(loaded, '끝까지 받으면 고유 행 수 = 전체').toBe(loadedTotal);
    // 23 §6 #3 — 가상화: 끝까지 내리는 동안 DOM에 그린 결과 행이 약 40개(≤ DOM_MAX)
    expect(domMax, `DOM 결과 행 최대 ${domMax} — 가상화(23 §6 #3 약 40행 · ≤ ${DOM_MAX})`).toBeLessThanOrEqual(DOM_MAX);
    // (참고) 화면 경로 — 검색어 입력 → 결과 행이 그려질 때까지(디바운스 150ms 포함). 판정에 쓰지 않는다.
    await page.goto('/dictionary');
    await page.waitForLoadState('networkidle');
    const box = page.locator('main').getByRole('textbox', { name: '사전 검색' });
    const qs = ['산출물', '고객명', '관리번', 'ㅅㅊㅁ', '접근일', '휴일명', '기관코', '사업자', '등록번', '건물관', '주소지', '전화번', '이메일', '결재관', '부서코', '가족관', '직급코', '지목코', '처리일', '변경사'];
    const ui: number[] = [];
    for (const q of qs) {
      await box.fill('');
      await page.waitForTimeout(250);
      const t = performance.now();
      const resp = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/dictionary/search' && new URL(r.url()).searchParams.get('q') === q);
      await box.fill(q);
      await resp;
      await expect(page.locator('main').getByRole('status')).not.toHaveText('');
      await expect(page.locator('main').getByText(`‘${q}’ 검색`, { exact: false }).first()).toBeVisible();
      ui.push(performance.now() - t);
    }
    console.log(`[화면 경로(참고)] 입력 → 행 그림 p50 ${r1(pct(ui, 0.5))}ms · p95 ${r1(pct(ui, 0.95))}ms (n=${ui.length}, 디바운스 150ms 포함)`);
    test.info().annotations.push({ type: 'perf ui', description: `입력 → 행 그림 p50 ${r1(pct(ui, 0.5))} · p95 ${r1(pct(ui, 0.95))}ms (참고)` });
  });

  test(`[SC-10][ST-R03][F-297][F-302][F-333] 합성 기관 용어를 더한 ${PERF_TOTAL.toLocaleString('en-US')}건 — 같은 검색어 · 같은 측정`, async () => {
    const s0 = await ready(); // 표본은 합성 전(공통표준)에서 뽑는다 — 1.66만과 같은 검색어
    void s0;
    // 적재 · 시간 단언도 try 안 — 적재가 중간에 실패하거나 3분을 넘어도 넣은 합성 행을 지운다(TP2104-05)
    try {
      const load = await loadPerfTerms();
      console.log(`[사전 검색 성능] 합성 기관 용어 ${load.added}건 적재 + 색인 정리 · ANALYZE ${load.ms}ms`);
      test.info().annotations.push({ type: 'perf load', description: `합성 ${load.added}건 · ${load.ms}ms` });
      expect(load.ms, '5만 적재 3분 이내(넘으면 조정자 확인)').toBeLessThan(LOAD_LIMIT_MS);
      const total = await withOwner(dictTotal);
      expect(total).toBe(PERF_TOTAL);
      const { smp: s, cookie } = await ready();
      await measure(total, cookie, s);
      report(total);
      judge(total);
    } finally {
      const n = await removePerfTerms();
      console.log(`[사전 검색 성능] 합성 기관 용어 ${n}건 지움`);
    }
  });
});
