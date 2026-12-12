// T11 성능 — 사전 3만 건 규모(T-P3-952 · D-108: 공통 표준단어 약 4천 · 도메인 약 200 · 공통 표준용어 약 2만이 실제 규모, 3만 행 · 3만 건으로 잰다).
// 따로 돌린다: npx playwright test e2e/perf/dict-30k-perf.spec.ts --workers=1
// - 자료는 API로만 만든다(DB 직접 쓰기 없음): ① 공통표준 새 판 원본 3만 행(단어 4,000 · 도메인 200 · 용어 25,800 — 코드 용어 200 포함)을 올리고
//   신청 → DA(tda2) · 최종(town) 승인 → worker 반영으로 사전을 3만 건 규모로 만든다. ② 모델은 엑셀 정의서 가져오기(tmod)로 만든다.
//   DB는 읽기만 한다(반영 · 판정이 끝났는지 · 검색 SQL 실행 계획 — dict-search-perf.spec.ts와 같은 방식).
// - 잰 값은 콘솔 · annotations(‘perf …’)에 남기고 e2e/perf/T-P3-952-report.md에 옮긴다.
// - 판정 기준: 검색 = 23 §6 #1(3자 이상 DB p95 < 10ms, 2글자 이하 앞부분 일치 · 1,000건 캡 < 15ms) · 가상화 표 = 23 §6 #3(그린 행 약 40 ≤ 48).
//   반영 · 판정 시간은 확정 숫자가 없어 기록만 하고, 용어 분석은 아래 참고선으로 판정한다(넘으면 P6 결정 후보).
//   모델 쓰기 한 건 멈춤(F-466)은 model-write-perf.spec.ts — 같은 파일에서 model-doc 원본을 불러오면 apps/api 모듈 연결이 깨진다(검색 SQL 불러오기).
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { ChildProcess } from 'node:child_process';
import { expect, type APIRequestContext } from '@playwright/test';
import pg from 'pg';
// 앱 소스는 정적 import 로만 부른다(F-1278) — 동적 import()(ESM)는 같은 작업자에서 앞 파일이 CommonJS 로 먼저 부른 @neodb/* 의 이름을 못 찾는다(scripts/test/e2e-esm-import.test.ts)
import * as dictSqlMod from '../../apps/api/src/dict/dict.sql';
import * as dictQueryMod from '../../apps/api/src/dict/dict.query';
import { test } from '../fixtures/account-auth';
import { bookXlsx, seedRows, type BookRows, type Cell } from '../fixtures/common-book';
import { chosung, rng, testPassword } from '../fixtures/dict-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { defXlsx, XLSX_MIME, type DefRow } from '../fixtures/model-def-data';
import { acct, apiLogin, makeSystem, ok } from '../fixtures/p3cov-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

/** 새 판 규모(D-108) — 합계 3만 행 */
const SCALE = { word: 4_000, domain: 200, term: 25_800, code: 200 } as const;
const ROWS = SCALE.word + SCALE.domain + SCALE.term;
const VER = '2026.05';
const ROUND = 9;
/** 23 §6 #3 ‘약 40개’ — dict-search-perf · dict-batch-perf와 같은 판정값 */
const DOM_MAX = 48;
/** 참고선(확정 숫자 없음) — 넘으면 P6 결정 후보로 보고 */
const REF = {
  /** 용어 자동분석 응답 — 300 컬럼 3초 · 1,000 컬럼 10초(화면이 기다리는 시간) */
  analysis300Ms: 3_000,
  analysis1000Ms: 10_000,
} as const;

let worker: ChildProcess | null = null;
resetScenarioBeforeAll();
test.beforeAll('worker', async () => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
});
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});

const note = (type: string, description: string) => {
  console.log(`[${type}] ${description}`);
  test.info().annotations.push({ type: `perf ${type}`, description });
};
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}초`;
const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(s.length * q) - 1))]!;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    return (await c.query<T>(text, values)).rows;
  } finally {
    await c.end();
  }
}

async function as<T>(base: string, id: string, fn: (c: APIRequestContext) => Promise<T>): Promise<T> {
  const c = await apiLogin(base, id);
  try {
    return await fn(c);
  } finally {
    await c.dispose();
  }
}

/* ---------- 새 판 원본 3만 행 ---------- */

const SYL = '가나다라마바사아자차카타파하';
/** 시드(2025.11)에 더해 3만 행이 되게 단어 · 도메인 · 용어(코드 용어 포함)를 만든다. 새 용어 = 새 단어 + 시드 용어(끝 분류어 · 도메인 그대로) */
function book30k(): { rows: BookRows; counts: { word: number; domain: number; term: number; code: number } } {
  const r = seedRows();
  const live = (x: Cell[]) => !String(x[0] ?? '').includes('(폐기)');
  const wordNames = new Set(r.word.map((x) => String(x[1])));
  const wordAbbrs = new Set(r.word.map((x) => String(x[2])));
  const R = `${ROUND}차(${VER.replace('.', '-')})`;
  // 단어 — ‘퍼’ + 3음절 · PF + 대문자 3자(시드와 겹치면 건너뜀)
  const added: Array<{ name: string; abbr: string }> = [];
  for (let i = 0; r.word.length < SCALE.word; i++) {
    let s = '';
    for (let x = i, k = 0; k < 3; k++, x = Math.floor(x / SYL.length)) s = SYL[x % SYL.length]! + s;
    let a = '';
    for (let x = i, k = 0; k < 3; k++, x = Math.floor(x / 26)) a = String.fromCharCode(65 + (x % 26)) + a;
    const name = `퍼${s}`, abbr = `PF${a}`;
    if (wordNames.has(name) || wordAbbrs.has(abbr)) continue;
    wordNames.add(name); wordAbbrs.add(abbr);
    added.push({ name, abbr });
    r.word.push([R, name, abbr, `perf ${abbr.toLowerCase()}`, 'T-P3-952 성능 표본 단어', 'N', '', '', '']);
  }
  // 도메인 — 시드 ‘명V100’을 본떠 길이만 바꾼다
  const tpl = r.domain.find((x) => x[3] === '명V100');
  if (!tpl) throw new Error('시드 도메인 명V100 없음');
  const domNames = new Set(r.domain.map((x) => String(x[3])));
  for (let len = 1; r.domain.length < SCALE.domain; len++) {
    const name = `명V${len}`;
    if (domNames.has(name)) continue;
    domNames.add(name);
    const d = [...tpl];
    d[0] = R; d[3] = name; d[6] = len;
    r.domain.push(d);
  }
  // 용어 — 새 단어 + 시드 용어. 코드 용어(행정표준코드명이 있는 것)는 코드 이름에도 새 단어를 붙여 새 코드로
  const termNames = new Set(r.term.map((x) => String(x[1])));
  const termAbbrs = new Set(r.term.map((x) => String(x[3])));
  // 본으로 쓸 시드 용어 — 이름 = 구성 단어 이름을 이은 것 · 약어 = 구성 단어 약어를 _로 이은 것(신청 검사가 새 용어를 단어로 다시 나눠 본다)
  const seed = JSON.parse(readFileSync(resolve(__dirname, '../../packages/db/seed-data/common-2025.11.json'), 'utf8')) as { tables: Record<string, { cols: string[]; rows: unknown[][] }> };
  const tab = (k: string) => seed.tables[k]!.rows.map((x) => Object.fromEntries(seed.tables[k]!.cols.map((c, i) => [c, x[i]])) as Record<string, unknown>);
  const wordOf = new Map(tab('words').map((w) => [w.id as string, w]));
  const names = new Set(tab('words').map((w) => w.name as string));
  // 이름을 왼쪽부터 가장 긴 단어로 나눈 결과(못 나누면 null) — 신청 검사가 이름으로 나누므로 이 결과가 구성 단어와 같아야 한다
  const greedy = (s: string): string[] | null => {
    const out: string[] = [];
    for (let i = 0; i < s.length; ) {
      let L = s.length - i;
      while (L > 0 && !names.has(s.slice(i, i + L))) L--;
      if (!L) return null;
      out.push(s.slice(i, i + L));
      i += L;
    }
    return out;
  };
  const clean = new Set(
    tab('terms')
      .filter((t) => {
        const ws = (t.wordIds as string[]).map((id) => wordOf.get(id));
        return ws.length > 0 && ws.every(Boolean) && ws.map((w) => w!.name).join('') === t.name && ws.map((w) => w!.abbr).join('_') === t.abbr
          && greedy(t.name as string)?.join('|') === ws.map((w) => w!.name).join('|');
      })
      .map((t) => t.name as string),
  );
  const codeUse = new Map<string, number>();
  for (const x of r.term) if (x[6] && x[6] !== '-') codeUse.set(String(x[6]), (codeUse.get(String(x[6])) ?? 0) + 1);
  const plain = r.term.filter((x) => live(x) && clean.has(String(x[1])) && (x[6] === '-' || !x[6]));
  const coded = r.term.filter((x) => live(x) && clean.has(String(x[1])) && x[6] && x[6] !== '-' && codeUse.get(String(x[6])) === 1 && /코드C([2-9]|1\d)$/.test(String(x[4])));
  expect(coded.length, '코드 용어 본').toBeGreaterThan(0);
  let codes = 0;
  const push = (w: { name: string; abbr: string }, t: Cell[], code: boolean): boolean => {
    const name = `${w.name}${String(t[1])}`, abbr = `${w.abbr}_${String(t[3])}`;
    if (termNames.has(name) || termAbbrs.has(abbr)) return false;
    termNames.add(name); termAbbrs.add(abbr);
    const x = [...t];
    x[0] = R; x[1] = name; x[3] = abbr; x[8] = '';
    if (code) {
      // 허용값을 도메인 길이(코드C3 → 3자리)에 맞춰 새로 쓴다 — 시드 코드 중에는 허용값이 비었거나 길이가 다른 것이 있어 신청 검사가 막는다
      const len = Number(/C(\d+)$/.exec(String(t[4]))![1]);
      x[5] = Array.from({ length: 5 }, (_, k) => `${String(k + 1).padStart(len, '0')} : ${SYL[k]}값`).join(', ');
      x[6] = `${w.name}${String(t[6])}`;
    }
    r.term.push(x);
    return true;
  };
  for (let i = 0; codes < SCALE.code; i++) if (push(added[Math.floor(i / coded.length) % added.length]!, coded[i % coded.length]!, true)) codes++;
  for (let i = 0; r.term.length < SCALE.term; i++) push(added[(i * 7 + Math.floor(i / plain.length)) % added.length]!, plain[i % plain.length]!, false);
  return { rows: r, counts: { word: r.word.length, domain: r.domain.length, term: r.term.length, code: codes } };
}

/* ---------- 모델(엑셀 정의서 가져오기) ---------- */

interface Area { id: string; name: string; cols: number }
const areas: Record<'a300' | 'a1000' | 'e300', Area> = {
  a300: { id: '', name: '성능 컬럼300', cols: 300 },
  a1000: { id: '', name: '성능 컬럼1000', cols: 1_000 },
  e300: { id: '', name: '성능 엔터티300', cols: 3_000 },
};

/** 컬럼 표본 — 반은 시드 공통 용어 그대로(표준), 반은 시드 단어 2개 조합(분해가 할 일) */
function colRows(prefix: string, n: number, perTable: number): DefRow[] {
  const r = seedRows();
  const terms = r.term.filter((x) => !String(x[0]).includes('(폐기)') && /^[A-Z0-9_]+$/.test(String(x[3])));
  const words = r.word.filter((x) => /^[가-힣]{2,}$/.test(String(x[1])) && /^[A-Z0-9]+$/.test(String(x[2])));
  const g = rng(952);
  const out: DefRow[] = [];
  const used = new Set<string>();
  for (let i = 0; out.length < n; i++) {
    const t = Math.floor(out.length / perTable);
    let logical: string, phys: string;
    if (i % 2 === 0) {
      const x = terms[Math.floor(g() * terms.length)]!;
      logical = String(x[1]); phys = String(x[3]);
    } else {
      const a = words[Math.floor(g() * words.length)]!, b = words[Math.floor(g() * words.length)]!;
      logical = `${String(a[1])}${String(b[1])}`; phys = `${String(a[2])}_${String(b[2])}`;
    }
    if (phys.length > 30 || used.has(`${t}:${phys}`)) continue;
    used.add(`${t}:${phys}`);
    out.push({ table_name: `${prefix}_T${String(t + 1).padStart(3, '0')}`, table_logical_name: `${prefix} 표 ${t + 1}`, column_name: phys, column_logical_name: logical, data_type: 'VARCHAR2(100)' });
  }
  return out;
}

async function importArea(base: string, sys: string, a: Area, rows: DefRow[]): Promise<{ ms: number }> {
  return as(base, 'tmod', async (mod) => {
    const t0 = Date.now();
    const up = await mod.post(`/api/v1/systems/${sys}/model-imports`, {
      headers: { 'idempotency-key': randomUUID() },
      multipart: { target: 'new_area', areaName: a.name, file: { name: `${a.name}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } },
      timeout: 120_000,
    });
    expect(up.status(), await up.text()).toBe(202);
    const id = ((await up.json()) as { id: string }).id;
    let b = { status: 'reading', rev: 0, errorMsg: null as string | null };
    while (b.status === 'reading') {
      expect(Date.now() - t0, `${a.name} 가져오기 읽기 10분 이내`).toBeLessThan(600_000);
      await wait(1_000);
      b = (await ok<{ batch: typeof b }>(await mod.get(`/api/v1/model-imports/${id}`), '가져오기')).batch;
    }
    expect(b.status, b.errorMsg ?? '').toBe('ready');
    const plan = await ok<{ planSeq: number }>(await mod.get(`/api/v1/model-imports/${id}/plan`), '가져오기 계획');
    const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), 'idempotency-key': randomUUID() }, data: { planSeq: plan.planSeq }, timeout: 300_000 });
    expect(c.status(), await c.text()).toBe(200);
    const list = await ok<{ items: Array<{ id: string; name: string }> }>(await mod.get(`/api/v1/systems/${sys}/areas`), '영역 목록');
    a.id = list.items.find((x) => x.name === a.name)?.id ?? '';
    expect(a.id, a.name).not.toBe('');
    return { ms: Date.now() - t0 };
  });
}

const dictGen = async () => Number((await sql<{ gen: string }>(`select gen from model.judge_gens where kind = 'dict'`))[0]?.gen ?? 0);
/** 영역 판정 머리가 세대 gen 이상 · fresh가 될 때까지(ms). 못 하면 limit에서 실패 */
async function judgeFresh(areaId: string, gen: number, from: number, limitMs = 600_000): Promise<number> {
  for (;;) {
    const h = await sql<{ state: string; dict_gen: string }>(
      `select state, dict_gen from model.judge_heads where area_id = $1 order by ver desc limit 1`, [areaId]);
    if (h[0] && h[0].state === 'fresh' && Number(h[0].dict_gen) >= gen) return Date.now() - from;
    expect(Date.now() - from, `판정(${areaId}) ${limitMs / 1000}초 이내 — 지금 ${JSON.stringify(h[0] ?? null)} · 세대 ${gen}`).toBeLessThan(limitMs);
    await wait(250);
  }
}

/* ---------- 측정 ---------- */

let base = '';
/** F-1220 — 새 판을 읽는 동안 받은 진행 건수 표본(마지막 시험이 판정) */
const readSamples: number[] = [];
let editionReady = false;
/** 기준 · 참고선 판정 — 측정 시험은 재기만 하고(순차 실행이 멈추지 않게) 맨 끝 시험들이 판정한다. null = 재지 못함 */
const judged: Record<'f1213' | 'search' | 'api', string[] | null> = { f1213: null, search: null, api: null };
/**
 * D-117(보충) — 사전 검색 DB 몫은 공유 DB 잡음으로 경계에서 흔들리므로 8종 모두 기준을 넘어도 막지 않는다(P6 계약 작업 F-1250, G6에서 조용할 때 다시 잰다).
 * 값은 annotations · 콘솔에 남기고 경고 주석만 단다. 막는 판정은 검색 API 왕복(API_P95_MS)이다.
 */
const DEFERRED_KINDS: ReadonlySet<string> = new Set(['c3', 'abbr3', 'ch3', 'all3', 'p2', 'ch2', 'p1', 'cap']);
/** 검색 API 왕복(limit 200) p95 기준 — 화면 응답(D-117). 지금은 사용 수 질의(loadUseCounts)로 넘는다 → T-P3-118이 고친다 */
const API_P95_MS = 300;
/** F-1256-03 — 검색 API 왕복 판정에 쓰는 종류별 최소 표본 수(두 회차를 합친 수 — 회차당 RUNS 150 · 예산 30초) */
const MIN_API_N = 100;

test('[T11][F-1220] 공통표준 새 판 3만 행(코드값 포함) — 올리기 · 읽기 · 비교 · 신청 · 승인 · 반영 시간, 반영 뒤 모델 재판정', async ({ baseURL }) => {
  test.setTimeout(3_600_000);
  base = baseURL!;
  // 모델 3개 — 사전 1.66만(시드)에서 먼저 가져온다(반영 뒤 재판정 대상)
  // 시드에 ERP가 이미 있으면(main 시드) 그대로 쓴다
  await makeSystem(base, 'ERP', '통합ERP').catch((e: Error) => { if (!e.message.includes('CONFLICT_DUPLICATE')) throw e; });
  const imp: string[] = [];
  for (const [k, a] of Object.entries(areas)) {
    const r = await importArea(base, 'ERP', a, colRows(k.toUpperCase(), a.cols, 10));
    const g0 = await dictGen();
    const jt = await judgeFresh(a.id, g0, Date.now());
    imp.push(`${a.name}(${a.cols}컬럼) 가져오기 ${secs(r.ms)} · 판정 ${secs(jt)}`);
  }
  note('모델', imp.join(' / '));

  const { rows, counts } = book30k();
  expect(counts, '새 판 규모').toEqual({ word: SCALE.word, domain: SCALE.domain, term: SCALE.term, code: SCALE.code });
  const tb = Date.now();
  const buf = await bookXlsx(rows);
  note('새 판 파일', `${ROWS.toLocaleString('en-US')}행 · ${(buf.length / 1024 / 1024).toFixed(1)}MB · 만들기 ${secs(Date.now() - tb)}`);
  const tda = await apiLogin(base, 'tda');
  try {
    const t0 = Date.now();
    const up = await tda.post('/api/v1/common-batches', {
      headers: { 'Idempotency-Key': randomUUID() },
      multipart: { ver: VER, file: { name: `공통표준(${VER}) 3만행.xlsx`, mimeType: XLSX_MIME, buffer: buf } },
      timeout: 300_000,
    });
    expect(up.status(), await up.text()).toBe(202);
    const upMs = Date.now() - t0;
    type CB = { id: string; rev: number; status: string; rowsTotal: number; rowsDone: number; counts: Record<string, number> | null; picked: number; errorMsg?: string | null };
    let b = (await up.json()) as CB;
    const id = b.id;
    const t1 = Date.now();
    while (b.status === 'reading') {
      expect(Date.now() - t1, '새 판 읽기 · 비교 20분 이내').toBeLessThan(1_200_000);
      if (b.rowsDone !== readSamples.at(-1)) readSamples.push(b.rowsDone);
      await wait(250);
      b = await ok<CB>(await tda.get(`/api/v1/common-batches/${id}`), '묶음');
    }
    const readMs = Date.now() - t1;
    expect(b.status, JSON.stringify(b)).toBe('ready');
    note('새 판 읽기', `올리기(202) ${secs(upMs)} · 읽기 · 비교 ${secs(readMs)} · rowsTotal ${b.rowsTotal} · 진행 표본 ${readSamples.join(' → ')} · counts ${JSON.stringify(b.counts)}`);
    // 행 목록 첫 쪽(1,000) 응답
    const tr = Date.now();
    await ok(await tda.get(`/api/v1/common-batches/${id}/rows?limit=1000`), '행');
    const rowsMs = Date.now() - tr;
    // 모두 고르기 → 신청
    const tp = Date.now();
    b = await ok<CB>(await tda.put(`/api/v1/common-batches/${id}/picks`, { headers: { 'If-Match': String(b.rev), 'Idempotency-Key': randomUUID() }, data: { picked: true, all: {} }, timeout: 300_000 }), '모두 고르기');
    const pickMs = Date.now() - tp;
    const ts = Date.now();
    const sub = await tda.post(`/api/v1/common-batches/${id}/submit`, { headers: { 'If-Match': String(b.rev), 'Idempotency-Key': randomUUID() }, data: { round: ROUND, why: 'T-P3-952 3만 행 성능' }, timeout: 600_000 });
    expect(sub.status(), await sub.text()).toBe(201);
    const subMs = Date.now() - ts;
    const doc = (await sub.json()) as { docId: string; n: number };
    note('새 판 신청', `행 첫 쪽(1,000) ${secs(rowsMs)} · 모두 고르기 ${secs(pickMs)}(고른 ${b.picked}) · 신청 ${secs(subMs)} · 항목 ${doc.n}`);
    // 승인 — DA(tda2) → 최종(town). 최종 응답 뒤 worker가 반영한다
    const steps: string[] = [];
    let fin = 0;
    for (let i = 0; i < 4; i++) {
      const cur = await ok<{ id: string; rev: number; step: string }>(await tda.get(`/api/v1/approvals/${doc.docId}`), '문서');
      if (cur.step === 'done') break;
      const who = cur.step === 'da' ? 'tda2' : cur.step === 'biz' ? 'tbiz' : 'town';
      const ta = Date.now();
      await as(base, who, async (c) => {
        const r = await c.post(`/api/v1/approvals/${doc.docId}/approve`, { headers: { 'If-Match': String(cur.rev), 'Idempotency-Key': randomUUID() }, data: {}, timeout: 600_000 });
        expect(r.status(), `${cur.step} 승인(${who}) ${await r.text()}`).toBe(200);
      });
      steps.push(`${cur.step}(${who}) ${secs(Date.now() - ta)}`);
      fin = Date.now();
      // 최종 승인은 단계를 그대로 두고 반영 대기(queued)로 — worker가 반영을 끝내며 done으로 옮긴다
      if (cur.step === 'final') break;
    }
    // 반영 — intake.common_batches.apply_state = done
    let st: { apply_state: string | null; apply_done: number | null; apply_error: string | null } | undefined;
    for (;;) {
      st = (await sql<NonNullable<typeof st>>(`select apply_state, apply_done, apply_error from intake.common_batches where id = $1`, [id]))[0];
      if (st?.apply_state === 'done' || st?.apply_error) break;
      expect(Date.now() - fin, `반영 20분 이내 — ${JSON.stringify(st)}`).toBeLessThan(1_200_000);
      await wait(250);
    }
    const applyMs = Date.now() - fin;
    expect(st?.apply_state, JSON.stringify(st)).toBe('done');
    const n = (await sql<{ w: string; d: string; t: string; c: string; cv: string }>(
      `select (select count(*) from dict.words where src = 'common' and status = 'active') w, (select count(*) from dict.domains where src = 'common' and status = 'active') d,
              (select count(*) from dict.terms where src = 'common' and status = 'active') t, (select count(*) from dict.codes where src = 'common') c, (select count(*) from dict.code_values) cv`))[0]!;
    note('새 판 반영', `승인 ${steps.join(' → ')} · 최종 승인 → 반영 끝 ${secs(applyMs)}(반영 ${st?.apply_done}건) · 공통 사전 단어 ${n.w} · 도메인 ${n.d} · 용어 ${n.t} · 코드 ${n.c} · 코드값 ${n.cv}`);
    expect(Number(n.t), '공통 용어 2만 이상').toBeGreaterThanOrEqual(20_000);
    // 시드 원본에 폐기 표시된 행(단어 4 · 도메인 3 · 용어 10)은 사용 중지로 남는다 — 활성 기준 약 4천
    expect(Number(n.w), '공통 단어 약 4천(활성)').toBeGreaterThanOrEqual(SCALE.word - 10);
    // 반영 뒤 재판정 — 사전 세대가 오른 뒤 모델 3개 판정이 새 세대로 fresh가 될 때까지
    const g1 = await dictGen();
    const rj: string[] = [];
    for (const a of Object.values(areas)) rj.push(`${a.name} ${secs(await judgeFresh(a.id, g1, fin))}`);
    note('재판정(반영 뒤)', `최종 승인부터 ${rj.join(' · ')}(사전 세대 ${g1})`);
    editionReady = true;
  } finally {
    await tda.dispose();
  }
});

test('[T11] 사전 3만 건 — 300 엔터티(3,000 컬럼) 모델 다시 판정 시간', async ({ baseURL }) => {
  test.setTimeout(1_200_000);
  base = baseURL!;
  expect(editionReady, '앞 시험의 3만 건 사전').toBe(true);
  // 다시 판정 — 관리자 [판정 다시 만들기](judge-projection/rebuild, 그 영역)
  const runs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const before = (await sql<{ b: Date | null }>(`select built_at b from model.judge_heads where area_id = $1 order by ver desc limit 1`, [areas.e300.id]))[0]?.b?.getTime() ?? 0;
    const t0 = Date.now();
    await as(base, 'tadm', async (c) => {
      const r = await c.post('/api/v1/judge-projection/rebuild', { headers: { 'Idempotency-Key': randomUUID() }, data: { areaId: areas.e300.id } });
      expect(r.status(), await r.text()).toBe(202);
    });
    for (;;) {
      const h = (await sql<{ state: string; b: Date | null }>(`select state, built_at b from model.judge_heads where area_id = $1 order by ver desc limit 1`, [areas.e300.id]))[0];
      if (h && h.state === 'fresh' && (h.b?.getTime() ?? 0) > before) break;
      expect(Date.now() - t0, '다시 판정 10분 이내').toBeLessThan(600_000);
      await wait(100);
    }
    runs.push(Date.now() - t0);
  }
  note('재판정(300 엔터티)', `3,000 컬럼 · 다시 만들기 요청 → fresh ${runs.map(secs).join(' · ')}`);
});

test('[T11][F-1213] 용어 자동분석 — 사전 단어 4천 · 용어 2.58만에서 컬럼 300 · 1,000개 모델 분석 시간', async ({ baseURL }) => {
  test.setTimeout(900_000);
  base = baseURL!;
  expect(editionReady, '앞 시험의 3만 건 사전').toBe(true);
  const out: string[] = [];
  const over: string[] = [];
  await as(base, 'tmod', async (c) => {
    for (const a of [areas.a300, areas.a1000]) {
      const ver = (await ok<{ version: { ver: number } }>(await c.get(`/api/v1/areas/${a.id}`), '영역')).version.ver;
      const ms: number[] = [];
      let rows = 0;
      for (let i = 0; i < 4; i++) {
        const t0 = performance.now();
        const r = await c.post(`/api/v1/areas/${a.id}/versions/${ver}/term-analysis`, { data: { options: { range: 'all', basis: 'logical' } }, timeout: 300_000 });
        const body = await r.text();
        ms.push(performance.now() - t0);
        expect(r.status(), body.slice(0, 500)).toBe(200);
        rows = (JSON.parse(body) as { rows: unknown[] }).rows.length;
      }
      // 첫 번은 데우기(계획 캐시 · 사전 읽기)
      const warm = ms.slice(1);
      const med = pct(warm, 0.5);
      const ref = a.cols >= 1_000 ? REF.analysis1000Ms : REF.analysis300Ms;
      out.push(`${a.cols} 컬럼(분석 행 ${rows}) 첫 ${secs(ms[0]!)} · 중앙 ${secs(med)} · 최대 ${secs(Math.max(...warm))} — 참고선 ${secs(ref)}`);
      expect(rows, `${a.name} 분석 행`).toBeGreaterThanOrEqual(a.cols);
      if (med >= ref) over.push(`${a.cols} 컬럼 중앙 ${secs(med)} ≥ ${secs(ref)}`);
    }
  });
  note('용어 자동분석', out.join(' / '));
  judged.f1213 = over;
});

/* ---------- 사전 검색(F-372) ---------- */

type Kind = 'c3' | 'abbr3' | 'ch3' | 'all3' | 'p2' | 'ch2' | 'p1' | 'cap';
const KINDS: Array<{ kind: Kind; label: string; limitMs: number }> = [
  { kind: 'c3', label: '이름 부분 일치 3자(trigram)', limitMs: 10 },
  { kind: 'abbr3', label: '약어 3자(trigram)', limitMs: 10 },
  { kind: 'ch3', label: '초성 3자(trigram)', limitMs: 10 },
  { kind: 'all3', label: '통합 3자', limitMs: 10 },
  { kind: 'p2', label: '이름 2자(앞부분 일치)', limitMs: 15 },
  { kind: 'ch2', label: '초성 2자(앞부분 일치)', limitMs: 15 },
  { kind: 'p1', label: '이름 1자(앞부분 일치)', limitMs: 15 },
  { kind: 'cap', label: '1,000건 캡 흔한 3자', limitMs: 15 },
];
const RUNS = 150;
type SqlMod = { buildSearchSql: (q: unknown) => { text: string; values: unknown[] } };
type QueryMod = { parseSearchQuery: (raw: Record<string, unknown>) => unknown };

async function searchSamples(): Promise<Record<Kind, string[]>> {
  const r = rng(20261212);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const sub = (s: string, n: number) => { const i = Math.floor(r() * (s.length - n + 1)); return s.slice(i, i + n); };
  const take = (f: () => string) => Array.from({ length: RUNS }, f);
  const names = (await sql<{ name: string }>(`select name from dict.terms where src = 'common' and name ~ '^[가-힣]{4,}$'`)).map((x) => x.name);
  const abbrs = (await sql<{ a: string }>(`select distinct unnest(string_to_array(abbr, '_')) a from dict.terms where src = 'common'`)).map((x) => x.a).filter((a) => /^[A-Z]{3,}$/.test(a));
  const cap = (
    await sql<{ g: string }>(
      `select g from (select id, substr(replace(description, ' ', ''), i, 3) g from (select id, description from dict.words union all select id, description from dict.terms) d,
         generate_series(1, 30) i) x where char_length(g) = 3 group by g having count(distinct id) > 1100 order by count(distinct id) desc limit 40`,
    )
  ).map((x) => x.g);
  expect(cap.length, '캡 검색어 후보').toBeGreaterThan(0);
  return {
    c3: take(() => sub(pick(names), 3)),
    abbr3: take(() => sub(pick(abbrs), 3)),
    ch3: take(() => sub(chosung(pick(names)), 3)),
    all3: take(() => { const n = pick(names); const k = r(); return k < 0.34 ? sub(n, 3) : k < 0.67 ? sub(pick(abbrs), 3) : sub(chosung(n), 3); }),
    p2: take(() => pick(names).slice(0, 2)),
    ch2: take(() => chosung(pick(names)).slice(0, 2)),
    p1: take(() => pick(names).slice(0, 1)),
    cap: take(() => pick(cap)),
  };
}

interface Pass { kind: Kind; n: number; ms: number[]; ndb: number; p95: number; db95: number; db50: number; seq: string; capped: number }
async function searchPass(api: string, cookie: string, smp: Record<Kind, string[]>): Promise<Pass[]> {
  const mods = {
    s: dictSqlMod as unknown as SqlMod,
    q: dictQueryMod as unknown as QueryMod,
  };
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  const out: Pass[] = [];
  try {
    for (const k of KINDS) {
      const list = smp[k.kind];
      const url = (q: string) => `${api}/api/v1/dictionary/search?${new URLSearchParams({ limit: '200', q })}`;
      // 종류마다 시간 예산 — 느린 종류가 시험 전체를 붙잡지 않게(예산을 넘으면 그때까지 잰 표본으로 · n을 적는다)
      const BUDGET_MS = 30_000;
      let tk = performance.now();
      for (const q of list.slice(0, 20)) { await (await fetch(url(q), { headers: { cookie } })).arrayBuffer(); if (performance.now() - tk > BUDGET_MS) break; }
      const ms: number[] = [];
      let capped = 0;
      tk = performance.now();
      for (const q of list) {
        if (performance.now() - tk > BUDGET_MS) break;
        const t0 = performance.now();
        const res = await fetch(url(q), { headers: { cookie } });
        const body = (await res.json()) as { totalCapped: boolean };
        ms.push(performance.now() - t0);
        expect(res.status, `${k.kind} ${q}`).toBe(200);
        if (body.totalCapped) capped++;
      }
      const db: number[] = [];
      const seq = new Set<string>();
      tk = performance.now();
      for (const q of list) {
        if (performance.now() - tk > BUDGET_MS) break;
        const st = mods.s.buildSearchSql(mods.q.parseSearchQuery({ limit: '200', q }));
        const res = await c.query<{ 'QUERY PLAN': [{ 'Execution Time': number; Plan: Record<string, unknown> }] }>(`explain (analyze, timing off, buffers, format json) ${st.text}`, st.values);
        const plan = res.rows[0]!['QUERY PLAN'][0];
        db.push(plan['Execution Time']);
        const walk = (n: Record<string, unknown>) => {
          if (n['Node Type'] === 'Seq Scan' && ['words', 'terms', 'domains', 'codes', 'entity_terms'].includes(String(n['Relation Name']))) seq.add(String(n['Relation Name']));
          for (const ch of (n['Plans'] as Record<string, unknown>[] | undefined) ?? []) walk(ch);
        };
        walk(plan.Plan);
      }
      out.push({ kind: k.kind, n: ms.length, ms, ndb: db.length, p95: r1(pct(ms, 0.95)), db50: r1(pct(db, 0.5)), db95: r1(pct(db, 0.95)), seq: seq.size ? [...seq].join(',') : '없음', capped });
      console.log(`[검색 ${k.kind}] n ${ms.length} · API p50 ${r1(pct(ms, 0.5))} · p95 ${r1(pct(ms, 0.95))} · DB n ${db.length} · p50 ${r1(pct(db, 0.5))} · p95 ${r1(pct(db, 0.95))} · Seq ${[...seq].join(',') || '없음'} · 캡 ${capped}`);
    }
  } finally {
    await c.end();
  }
  return out;
}

test('[T11][SC-10][F-372] 사전 검색 — 공통 용어 2.58만 · 단어 4천(사전 합계 약 3만) trigram · 2글자 앞부분 · 초성 · 1,000건 캡 p95(두 번 재서 둘 다 적음)', async () => {
  test.setTimeout(2_400_000);
  expect(editionReady, '앞 시험의 3만 건 사전').toBe(true);
  const total = Number((await sql<{ n: string }>(
    `select (select count(*) from dict.words) + (select count(*) from dict.terms) + (select count(*) from dict.domains) + (select count(*) from dict.codes) + (select count(*) from dict.entity_terms) n`))[0]!.n);
  const api = `http://localhost:${Number(process.env.API_PORT || 4310)}`;
  const login = await fetch(`${api}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'tda', password: testPassword() }) });
  expect(login.status).toBe(200);
  const cookie = login.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
  const smp = await searchSamples();
  const first = await searchPass(api, cookie, smp);
  await wait(5_000);
  // 두 번째 측정 동안 API 연결(neodb_app)의 실행 중 SQL을 20ms마다 표본으로 뜬다 — API 왕복과 DB 몫의 차이가 어디에 쓰이는지(SQL 밖 = Node 계산)
  const prof = new Map<string, number>();
  let ticks = 0, idleTicks = 0, on = true;
  const sampler = (async () => {
    const pc = new pg.Client({ connectionString: databaseUrl() });
    await pc.connect();
    try {
      while (on) {
        const r = await pc.query<{ q: string }>(`select left(regexp_replace(query, '[[:space:]]+', ' ', 'g'), 140) q from pg_stat_activity where datname = current_database() and state = 'active' and pid <> pg_backend_pid() and application_name <> 'neodb-worker-jobs'`);
        ticks++;
        if (!r.rows.length) idleTicks++;
        for (const x of r.rows) prof.set(x.q, (prof.get(x.q) ?? 0) + 1);
        await wait(20);
      }
    } finally {
      await pc.end();
    }
  })();
  const second = await searchPass(api, cookie, smp).finally(() => { on = false; });
  await sampler;
  const top = [...prof.entries()].filter(([q]) => !q.includes('explain (analyze')).sort((a, b) => b[1] - a[1]).slice(0, 8);
  // API 왕복 가르기 — 인증만(/auth/me) · 같은 검색어 limit 1 대 200(쪽 항목마다 붙는 부가 정보 몫) · 응답 크기(직렬화)
  const timed = async (u: string) => { const t = performance.now(); const r = await fetch(u, { headers: { cookie } }); const b = await r.arrayBuffer(); return { ms: performance.now() - t, bytes: b.byteLength }; };
  const meMs: number[] = [];
  for (let i = 0; i < 30; i++) meMs.push((await timed(`${api}/api/v1/auth/me`)).ms);
  const split: string[] = [];
  for (const kind of ['ch3', 'p2', 'cap'] as const) {
    const qs = smp[kind].slice(0, 20);
    const one: number[] = [], full: number[] = [], bytes: number[] = [];
    for (const q of qs) {
      one.push((await timed(`${api}/api/v1/dictionary/search?${new URLSearchParams({ limit: '1', q })}`)).ms);
      const f = await timed(`${api}/api/v1/dictionary/search?${new URLSearchParams({ limit: '200', q })}`);
      full.push(f.ms); bytes.push(f.bytes);
    }
    split.push(`${kind}: limit 1 p50 ${r1(pct(one, 0.5))} · limit 200 p50 ${r1(pct(full, 0.5))}ms · 응답 p50 ${(pct(bytes, 0.5) / 1024).toFixed(0)}KB`);
  }
  note('검색 API 가르기', `인증만(/auth/me) p50 ${r1(pct(meMs, 0.5))} · p95 ${r1(pct(meMs, 0.95))}ms / ${split.join(' / ')}`);
  note('검색 API 표본',`표본 ${ticks}번 중 실행 중 SQL 없음 ${idleTicks}번 — 많이 보인 SQL: ${top.map(([q, n]) => `[${n}] ${q}`).join(' | ')}`);
  const lines: string[] = [];
  const bad: string[] = [];
  const slowApi: string[] = [];
  const apiLines: string[] = [];
  for (const k of KINDS) {
    const a = first.find((x) => x.kind === k.kind)!, b = second.find((x) => x.kind === k.kind)!;
    const best = Math.min(a.db95, b.db95);
    const deferred = DEFERRED_KINDS.has(k.kind);
    const v = Math.min(a.p95, b.p95) < k.limitMs ? '통과' : best < k.limitMs ? '통과(DB 몫 기준 안)' : deferred ? '기준 넘음 — P6(F-1250 · D-117), 막지 않음' : '실패';
    lines.push(`${k.label}(n ${a.n}/${b.n}): API p95 ${a.p95} / ${b.p95} · DB p50 ${a.db50} / ${b.db50} · DB p95 ${a.db95} / ${b.db95} · Seq ${a.seq} · 캡 ${a.capped} · 기준 < ${k.limitMs} · ${v}`);
    if (v === '실패') bad.push(`${k.label} DB p95 ${best}ms ≥ ${k.limitMs}ms`);
    // P6로 미룬 종류(D-117) — 값을 기록하고 경고 주석만 남긴다
    if (v.startsWith('기준 넘음')) test.info().annotations.push({ type: 'warning', description: `F-1250 · D-117 — ${k.label} DB p95 ${best}ms ≥ ${k.limitMs}ms(P6 계약 작업, G6에서 조용할 때 다시 잼)` });
    // 검색 API 왕복(limit 200) — 화면 응답 기준(D-117 · T-P3-118이 고침). F-1256-03: 두 회차 중 낮은 값이 아니라 두 회차 표본을 합쳐 p95를 낸다 ·
    // 예산(30초)에 잘려 표본이 모자라면 판정하지 못한 것으로 실패
    const all = [...a.ms, ...b.ms];
    const api95 = r1(pct(all, 0.95));
    apiLines.push(`${k.label} n ${all.length}(${a.n}+${b.n}) · p95 ${api95}ms`);
    if (all.length < MIN_API_N) slowApi.push(`${k.label} API 표본 ${all.length}개 < ${MIN_API_N}개(판정 못 함)`);
    else if (api95 >= API_P95_MS) slowApi.push(`${k.label} API p95 ${api95}ms ≥ ${API_P95_MS}ms(두 회차 합친 표본 ${all.length}개)`);
  }
  judged.api = slowApi;
  note('검색 API 왕복 판정', `두 회차 합친 표본 · 기준 p95 < ${API_P95_MS}ms · 종류별 최소 표본 ${MIN_API_N}개 — ${apiLines.join(' / ')}`);
  console.table(KINDS.map((k) => ({ 종류: k.label, ...Object.fromEntries(['p95', 'db50', 'db95', 'seq'].flatMap((f) => [[`1회 ${f}`, first.find((x) => x.kind === k.kind)![f as keyof Pass]], [`2회 ${f}`, second.find((x) => x.kind === k.kind)![f as keyof Pass]]])) })));
  note('사전 검색', `사전 합계 ${total.toLocaleString('en-US')}건 — ${lines.join(' / ')}`);
  expect(total, '사전 약 3만 건 규모(폐기 행 제외)').toBeGreaterThanOrEqual(ROWS - 100);
  const cap = first.find((x) => x.kind === 'cap')!;
  expect(cap.capped, `캡 검색어 ${cap.n}개 모두 1,000건 상한`).toBe(cap.n);
  judged.search = bad;
});

// 막는 판정(D-117 · T-P3-118) — 검색 측정 바로 뒤에 둔다. 뒤쪽 판정(F-1213 · F-1220 · DB 몫 기록)이 실패해도 이 판정은 이미 돈 뒤다
test('[T11][SC-10] 판정 — 사전 검색 API 왕복(limit 200) p95 300ms 미만(D-117 · T-P3-118)', () => {
  expect(judged.api, '검색을 쟀다').not.toBeNull();
  expect(judged.api).toEqual([]);
});

test('[T11][SC-10] 가상화 표 — 사전 3만 건 [전체 보기]를 끝까지 내릴 때 그린 행 약 40 · 끝까지 시간', async ({ page, accountAuth }) => {
  test.setTimeout(900_000);
  expect(editionReady, '앞 시험의 3만 건 사전').toBe(true);
  await accountAuth.login(acct('tda'));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  const isList = (r: { url(): string }) => {
    const u = new URL(r.url());
    return u.pathname === '/api/v1/dictionary/search' && !u.searchParams.get('q') && !u.searchParams.has('kind') && !u.searchParams.has('src') && u.searchParams.get('limit') !== '1';
  };
  const seen = new Set<string>();
  let lastNext: string | null | undefined;
  const bodies: Array<Promise<void>> = [];
  page.on('response', (r) => {
    if (!isList(r) || r.status() !== 200) return;
    bodies.push(r.json().then((b: { items: Array<{ kind: string; id: string }>; nextCursor: string | null }) => {
      b.items.forEach((x) => seen.add(`${x.kind}/${x.id}`));
      if (new URL(r.url()).searchParams.has('cursor') || lastNext === undefined) lastNext = b.nextCursor;
    }, () => undefined));
  });
  const t0 = Date.now();
  await page.goto('/dictionary?all=1');
  const rows = page.locator('main table').first().locator('tbody tr:has(td:nth-child(4))');
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('main').getByRole('status')).toHaveText(/[0-9]/);
  const firstMs = Date.now() - t0;
  const total = Number((await page.locator('main').getByRole('status').innerText()).replace(/\D+/g, ''));
  const dom: number[] = [await rows.count()];
  const t1 = Date.now();
  let idle = 0;
  await Promise.all(bodies);
  while (lastNext !== null && Date.now() - t1 < 600_000 && idle < 3) {
    const before = seen.size;
    const next = page.waitForResponse((r) => isList(r) && new URL(r.url()).searchParams.has('cursor'), { timeout: 5_000 }).catch(() => null);
    if (idle > 0) await page.locator('main table').first().locator('tbody tr').nth(Math.max(0, (await rows.count()) - 60)).scrollIntoViewIfNeeded();
    await page.locator('main table').first().locator('tbody tr').last().scrollIntoViewIfNeeded();
    await next;
    await Promise.all(bodies);
    dom.push(await rows.count());
    idle = seen.size === before ? idle + 1 : 0;
  }
  const endMs = Date.now() - t1;
  dom.push(await rows.count());
  const max = Math.max(...dom);
  note('사전 표', `전체 ${total.toLocaleString('en-US')}건 · 첫 행 ${secs(firstMs)} · 끝까지 내리기 ${secs(endMs)}(받은 ${seen.size}) · 그린 행 최대 ${max}(합격 ≤ ${DOM_MAX})`);
  expect(total, '사전 약 3만 건 규모(폐기 행 제외)').toBeGreaterThanOrEqual(ROWS - 100);
  expect(lastNext, `끝까지 받음 — 받은 ${seen.size}/${total}`).toBeNull();
  expect(seen.size, '받은 고유 행 = 전체').toBe(total);
  expect(max, `DOM 결과 행 최대 ${max} — 가상화(23 §6 #3 약 40행 · ≤ ${DOM_MAX})`).toBeLessThanOrEqual(DOM_MAX);
});

test('[T11][F-1213] 판정 — 용어 자동분석 참고선(300 컬럼 3초 · 1,000 컬럼 10초, 넘으면 P6 결정 후보)', () => {
  expect(judged.f1213, '분석을 쟀다').not.toBeNull();
  expect(judged.f1213).toEqual([]);
});

test('[T11][F-1220] 공통표준 새 판을 읽는 동안 진행 건수가 오른다', () => {
  expect(readSamples.length, '앞 시험이 읽기를 쟀다').toBeGreaterThan(0);
  const mid = readSamples.filter((n) => n > 0 && n < ROWS);
  expect(mid.length, `읽는 동안 받은 진행 건수 표본 ${readSamples.join(' → ')} — 0과 전체 사이 값이 둘 이상`).toBeGreaterThanOrEqual(2);
  expect([...readSamples].sort((x, y) => x - y), '줄지 않음').toEqual(readSamples);
});

test('[T11][SC-10][F-372] 판정 — 사전 검색 23 §6 #1 DB 몫 p95(8종 모두 D-117로 기록 · 경고만 — 측정이 됐는지만 본다)', () => {
  expect(judged.search, '검색을 쟀다').not.toBeNull();
  expect(judged.search).toEqual([]);
});
