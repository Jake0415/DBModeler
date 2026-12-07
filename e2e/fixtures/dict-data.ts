// 표준 사전 E2E · 성능 측정용 합성 데이터 도우미(T-P2-104) — 이 worktree 시나리오 DB에만 쓴다.
// - 넣는 행은 모두 표지가 붙는다: 화면 시험 = id 'E2E104-…'(기관 단어 · 용어, 공통 행정표준코드), 성능 = id 'E2EPERF_…'(기관 용어).
//   끝나면 표지로 지우고(removeMarked · removePerfTerms), 파일 끝 restoreSeed(scenario-db.ts)가 TEMPLATE에서 다시 만든다 — 실행 끝 시드 확인(globalTeardown)과 같다.
// - 쓰기 · ANALYZE는 표 소유자 계정(.env DATABASE_OWNER_URL)으로 — 앱 계정(neodb_app)은 dict 표에 쓰기 권한이 없다.
// - 5만 건 합성은 packages/db/test/integration/dict-search-perf.integration.ts(읽기만)와 같은 규모 · 같은 방식(공통 단어 2 ~ 3개를 이은 이름, 'org' 출처).
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080 — Playwright가 시험으로 모으지 않게).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import pg from 'pg';

const env = () => parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8'));

/** 표 소유자 주소(.env DATABASE_OWNER_URL — 환경 값이 먼저) */
export function ownerUrl(): string {
  const url = process.env.DATABASE_OWNER_URL ?? env().DATABASE_OWNER_URL;
  if (!url) throw new Error('.env에 DATABASE_OWNER_URL이 필요합니다.');
  return url;
}

/** 시험 계정 비밀번호(.env TEST_PASSWORD) — 출력 · 첨부에 남기지 않는다 */
export function testPassword(): string {
  const v = env().TEST_PASSWORD;
  if (!v) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
  return v;
}

export async function withOwner<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: ownerUrl() });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
/** 이름 → 초성(packages/db dict-seed chosung과 같은 규칙: 한글 음절만 초성, 나머지는 그대로) */
export function chosung(name: string): string {
  let out = '';
  for (const ch of name.normalize('NFC')) {
    const n = ch.codePointAt(0)! - 0xac00;
    out += n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : ch;
  }
  return out;
}

/** 시드 이후 GIN 대기 목록 정리 + 통계 갱신(적재 뒤 플래너가 새 건수를 보게) — packages/db settleDictIndexes와 같은 문장 */
export async function settleDict(c: pg.Client): Promise<void> {
  await c.query(`select gin_clean_pending_list(i.indexrelid) from pg_index i join pg_class cl on cl.oid = i.indexrelid
    join pg_namespace n on n.oid = cl.relnamespace join pg_am a on a.oid = cl.relam where n.nspname = 'dict' and a.amname = 'gin'`);
  await c.query('analyze dict.domains, dict.codes, dict.words, dict.terms, dict.entity_terms');
}

// ── 화면 시험용 기관 항목 ──
export const ORG_MARK = 'E2E104-';
/** 기관 항목 3건(단어 2 · 용어 1) — 이름은 공통표준에 없는 ‘이투이’로 시작해 검색 · 출처 거르기 결과가 이 3건뿐이다 */
export const ORG_ITEMS = [
  { table: 'words', id: `${ORG_MARK}W1`, name: '이투이시험', abbr: 'ETEST', eng: 'E2E Test', description: '시험용 기관 단어' },
  { table: 'words', id: `${ORG_MARK}W2`, name: '이투이항목', abbr: 'ETITM', eng: 'E2E Item', description: '시험용 기관 단어' },
  { table: 'terms', id: `${ORG_MARK}T1`, name: '이투이시험항목', abbr: 'ETEST_ETITM', eng: 'E2E Test Item', description: '시험용 기관 용어' },
] as const;
/** 용어는 도메인이 필수(dict.terms.domain_id NOT NULL) — 공통 도메인 하나를 쓴다 */
const ORG_TERM_DOMAIN = '(select id from dict.domains order by id limit 1)';

export async function insertOrgItems(): Promise<void> {
  await withOwner(async (c) => {
    for (const it of ORG_ITEMS) {
      await c.query(
        it.table === 'terms'
          ? `insert into dict.terms (id, src, name, abbr, chosung, eng, description, domain_id) values ($1, 'org', $2, $3, $4, $5, $6, ${ORG_TERM_DOMAIN})`
          : `insert into dict.${it.table} (id, src, name, abbr, chosung, eng, description) values ($1, 'org', $2, $3, $4, $5, $6)`,
        [it.id, it.name, it.abbr, chosung(it.name), it.eng, it.description],
      );
    }
  });
}

/** 공통 행정표준코드 n건(이름 ‘이투이코드{번호}’) — 코드 목록이 한 쪽(200건)을 넘어 이어 받기를 시험할 때(F-314 · L-7) */
export async function insertCommonCodes(n: number): Promise<void> {
  await withOwner(async (c) => {
    const ids: string[] = [], names: string[] = [], abbrs: string[] = [], chos: string[] = [];
    for (let i = 1; i <= n; i++) {
      const name = `이투이코드${String(i).padStart(3, '0')}`;
      ids.push(`${ORG_MARK}C${String(i).padStart(3, '0')}`); names.push(name); abbrs.push(`ETCD${String(i).padStart(3, '0')}`); chos.push(chosung(name));
    }
    await c.query(
      `insert into dict.codes (id, src, edition_ver, name, abbr, chosung, code_type) select a, 'common', '2025.11', b, c, d, '행정표준'
         from unnest($1::text[], $2::text[], $3::text[], $4::text[]) as t(a, b, c, d)`,
      [ids, names, abbrs, chos],
    );
  });
}

/** 화면 시험 표지 행(기관 단어 · 용어 · 합성 코드)을 지운다 */
export async function removeMarked(): Promise<void> {
  await withOwner(async (c) => {
    for (const t of ['words', 'terms', 'codes']) await c.query(`delete from dict.${t} where id like $1`, [`${ORG_MARK}%`]);
  });
}

// ── 성능 측정용 5만 건 ──
export const PERF_MARK = 'E2EPERF_';
export const PERF_TOTAL = 50_000;
/** 합성 행 id 모양 — 접두 E2EPERF_ + 6자리 번호(LIKE의 _ 와일드카드를 피해 정규식으로, TP2104-05) */
export const PERF_ID_RE = '^E2EPERF_[0-9]{6}$';

/** dict 5개 표 전체 건수(공통 + 기관) — 측정 규모 */
export async function dictTotal(c: pg.Client): Promise<number> {
  const r = await c.query<{ n: number }>(
    `select ((select count(*) from dict.words) + (select count(*) from dict.terms) + (select count(*) from dict.domains)
       + (select count(*) from dict.codes) + (select count(*) from dict.entity_terms))::int as n`,
  );
  return r.rows[0]!.n;
}

/** 고정 씨앗 난수(측정을 다시 돌려도 같은 데이터 · 같은 검색어) */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 합성 기관 용어를 넣어 dict 전체를 PERF_TOTAL건으로 — 걸린 시간(ms)과 넣은 건수 */
export async function loadPerfTerms(): Promise<{ added: number; ms: number }> {
  return withOwner(async (c) => {
    const t0 = Date.now();
    const need = PERF_TOTAL - (await dictTotal(c));
    if (need <= 0) return { added: 0, ms: 0 };
    const words = (await c.query<{ name: string; abbr: string }>(`select name, abbr from dict.words where src = 'common' and abbr <> '' and name ~ '^[가-힣]+$'`)).rows;
    const domains = (await c.query<{ id: string }>(`select id from dict.domains order by id`)).rows.map((r) => r.id);
    const r = rng(7);
    const cols: string[][] = [[], [], [], [], []];
    for (let i = 0; i < need; i++) {
      const parts = Array.from({ length: 2 + Math.floor(r() * 2) }, () => words[Math.floor(r() * words.length)]!);
      const name = parts.map((p) => p.name).join('');
      cols[0]!.push(`${PERF_MARK}${String(i + 1).padStart(6, '0')}`);
      cols[1]!.push(name);
      cols[2]!.push(parts.map((p) => p.abbr).join('_'));
      cols[3]!.push(chosung(name));
      cols[4]!.push(domains[i % domains.length]!);
    }
    for (let i = 0; i < need; i += 5000) {
      await c.query(
        `insert into dict.terms (id, src, name, abbr, chosung, domain_id) select a, 'org', b, c, d, e from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[]) as t(a, b, c, d, e)`,
        cols.map((col) => col.slice(i, i + 5000)),
      );
    }
    await settleDict(c);
    return { added: need, ms: Date.now() - t0 };
  });
}

export async function removePerfTerms(): Promise<number> {
  return withOwner(async (c) => {
    // 지울 범위: 기관 출처(src = 'org') + 합성 id 모양(E2EPERF_ + 6자리)만 — 공통표준 · 다른 기관 행은 건드리지 않는다
    const r = await c.query(`delete from dict.terms where src = 'org' and id ~ $1`, [PERF_ID_RE]);
    await settleDict(c);
    return r.rowCount ?? 0;
  });
}
