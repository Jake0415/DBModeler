import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import pg from 'pg';
import { pinnedPostgresImage } from '../../../../apps/api/test/integration/pg.js';

// [T-P2-010] 운영 DB 로캘 — infra/compose.prod.yml의 POSTGRES_INITDB_ARGS 그대로 클러스터를 만들어
// ① pg_trgm이 한글 trigram을 뽑는지(C 로캘이면 show_trgm('고객번') = {} — 사전 한글 검색이 색인을 못 쓴다, 검색 성능 23 §6-1)
// ② 정렬은 C 그대로(바이트 순)인지 확인한다. 인자를 compose 파일에서 읽으므로 누가 --locale=C로 되돌리면 이 시험이 실패한다.

const root = fileURLToPath(new URL('../../../../', import.meta.url));

/** compose.prod.yml의 neodb-postgres POSTGRES_INITDB_ARGS 값 */
function prodInitdbArgs(composeText = readFileSync(`${root}infra/compose.prod.yml`, 'utf8')): string {
  const m = /^\s*POSTGRES_INITDB_ARGS:\s*"([^"]+)"\s*$/m.exec(composeText);
  if (!m) throw new Error('infra/compose.prod.yml에서 POSTGRES_INITDB_ARGS를 찾지 못했습니다');
  return m[1];
}

describe('[T-P2-010] 운영 initdb 인자로 만든 클러스터 — 한글 trigram · C 정렬', () => {
  let container: StartedPostgreSqlContainer;
  let client: pg.Client;

  beforeAll(async () => {
    // --auth-local=peer라 진입 스크립트의 소켓 접속(OS 사용자 postgres)과 DB 사용자가 같아야 한다 → postgres
    container = await new PostgreSqlContainer(pinnedPostgresImage())
      .withDatabase('neodb').withUsername('postgres').withPassword('locale-it-pw')
      .withEnvironment({ POSTGRES_INITDB_ARGS: prodInitdbArgs() })
      .start();
    client = new pg.Client({ connectionString: container.getConnectionUri() });
    await client.connect();
    await client.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });
  afterAll(async () => {
    await client?.end();
    await container?.stop();
  });

  it('[T-P2-010] 인자 — 정렬은 C, 문자 분류는 C.utf8(builtin 공급자 · --locale=C 아님)', () => {
    const args = prodInitdbArgs();
    expect(args).toMatch(/--encoding=UTF8(\s|$)/);
    expect(args).toMatch(/--lc-collate=C(\s|$)/);
    expect(args).toMatch(/--lc-ctype=C\.utf8(\s|$)/);
    expect(args).not.toMatch(/--locale=|--locale-provider=builtin/);
  });

  it('[T-P2-010] 데이터베이스 로캘 — datcollate = C · datctype = C.utf8 · UTF8', async () => {
    const r = await client.query<{ datcollate: string; datctype: string; enc: string }>(
      "SELECT datcollate, datctype, pg_encoding_to_char(encoding) AS enc FROM pg_database WHERE datname = 'neodb'",
    );
    expect(r.rows[0]).toEqual({ datcollate: 'C', datctype: 'C.utf8', enc: 'UTF8' });
  });

  it("[T-P2-010] show_trgm('고객번')이 비지 않는다 — 한글 3글자 trigram", async () => {
    const r = await client.query<{ t: string[] }>("SELECT show_trgm('고객번') AS t");
    // 다중 바이트 trigram은 해시(0x…)로 보인다 — 개발 DB(en_US.utf8)와 같은 4개('  고' · ' 고객' · '고객번' · '객번 ')
    expect(r.rows[0].t).toHaveLength(4);
    // 색인 판정에 쓰는 유사도도 한글로 동작한다(C 로캘이면 0)
    const w = await client.query<{ ws: number; hit: boolean }>("SELECT word_similarity('고객번', '고객번호 관리') AS ws, '고객번호' LIKE '%고객번%' AS hit");
    expect(w.rows[0].hit).toBe(true);
    expect(w.rows[0].ws).toBeGreaterThanOrEqual(0.75); // 4개 중 3개 일치('객번 '만 단어 끝이 달라 빠짐)
    // 초성 3자 검색도 같은 색인을 쓴다
    const c = await client.query<{ t: string[] }>("SELECT show_trgm('ㄱㄱㅂ') AS t");
    expect(c.rows[0].t).toHaveLength(4);
  });

  it("[T-P2-010] 정렬은 C와 같다 — '가' < '나' · 'B' < 'a'(바이트 순) · COLLATE \"C\"와 같은 순서", async () => {
    const r = await client.query<{ ko: boolean; bytewise: boolean }>("SELECT '가' < '나' AS ko, 'B' < 'a' AS bytewise");
    expect(r.rows[0]).toEqual({ ko: true, bytewise: true });
    const words = ['나', 'a', '가', 'B', 'ㄱ', 'Z', '고객'];
    const values = words.map((_, i) => `($${i + 1})`).join(',');
    const def = await client.query<{ w: string }>(`SELECT w FROM (VALUES ${values}) v(w) ORDER BY w`, words);
    const c = await client.query<{ w: string }>(`SELECT w FROM (VALUES ${values}) v(w) ORDER BY w COLLATE "C"`, words);
    expect(def.rows.map((x) => x.w)).toEqual(c.rows.map((x) => x.w));
  });
});
