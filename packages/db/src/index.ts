import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export * as schema from './schema.js';
export type Db = NodePgDatabase<typeof schema>;

export const DEFAULT_DATABASE_URL = 'postgres://neodb:neodb-dev@localhost:55432/neodb';

/**
 * 마이그레이션 · 시드가 붙을 DB를 한 줄로 알린다(비밀번호 없이). DATABASE_URL이 없으면 기본값(개발 DB)이라 경고한다.
 * 작업 worktree에서 .env를 못 읽어 개발 DB neodb에 붙은 사고(T-P1-03b)의 재발 방지.
 */
export function describeDbTarget(env: { DATABASE_URL?: string } = process.env): string {
  const u = parseDbUrl(env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
  const where = `${u.hostname}:${u.port || '5432'}`;
  const db = decodeURIComponent(u.pathname.replace(/^\//, ''));
  const how = env.DATABASE_URL ? 'DATABASE_URL' : 'DATABASE_URL 없음 — 기본값인 개발 DB입니다. 작업 worktree라면 .env를 확인하세요';
  return `대상 DB: ${db} (${where}, ${how})`;
}

/**
 * DB 주소 해석 — 형식이 틀리면 원문 없는 오류를 던진다(리뷰 TP103b-04).
 * new URL의 ERR_INVALID_URL 오류는 input 속성에 원문(비밀번호 포함)을 담아 console.error로 그대로 찍히므로 잡아서 버린다(cause도 달지 않는다).
 */
function parseDbUrl(raw: string): URL {
  try {
    return new URL(raw);
  } catch {
    throw new Error('DATABASE_URL 형식이 올바르지 않습니다(값은 비밀번호가 담길 수 있어 표시하지 않습니다) — .env의 DATABASE_URL을 확인하세요');
  }
}

/** 로그용 DB 주소 — 비밀번호를 ***로 (호스트 · 포트 · DB 이름 · 사용자는 남긴다) */
function maskDbUrl(u: URL): string {
  const m = new URL(u.href);
  if (m.password) m.password = '***';
  return m.href;
}

/**
 * migrate · seed 같은 스크립트의 실패 로그 — 오류(원인 사슬 포함)의 이름 · 메시지 · 코드 · 상세 · 스택만 글자로 모으고,
 * 그 안의 DATABASE_URL 원문은 가린 주소(비밀번호 ***)로, 비밀번호 글자는 ***로 바꾼다. 오류의 다른 속성(input 등)은 찍지 않는다.
 */
export function formatDbError(e: unknown, env: { DATABASE_URL?: string } = process.env): string {
  const lines: string[] = [];
  let cur: unknown = e;
  for (let depth = 0; cur !== undefined && cur !== null && depth < 5; depth++) {
    if (cur instanceof Error) {
      const extra = cur as Error & { code?: unknown; detail?: unknown; hint?: unknown };
      if (depth > 0) lines.push('원인:');
      lines.push(cur.stack ?? `${cur.name}: ${cur.message}`);
      for (const key of ['code', 'detail', 'hint'] as const) {
        if (typeof extra[key] === 'string' || typeof extra[key] === 'number') lines.push(`  ${key}: ${String(extra[key])}`);
      }
      cur = cur.cause;
    } else {
      lines.push(depth > 0 ? `원인: ${String(cur)}` : String(cur));
      cur = undefined;
    }
  }
  return scrubDbSecrets(lines.join('\n'), env.DATABASE_URL);
}

function scrubDbSecrets(text: string, raw: string | undefined): string {
  if (!raw) return text;
  let out = text;
  let secrets: string[];
  try {
    const u = new URL(raw);
    out = out.split(raw).join(maskDbUrl(u));
    secrets = [u.password, safeDecode(u.password)];
  } catch {
    out = out.split(raw).join('(DATABASE_URL — 표시하지 않음)');
    // 형식이 틀린 주소에서도 '//사용자:비밀번호@' 모양이면 비밀번호를 찾아 가린다
    const pw = /^[^:]+:\/\/[^:/@]*:(.*)@/.exec(raw)?.[1] ?? '';
    secrets = [pw, safeDecode(pw)];
  }
  for (const s of secrets) if (s) out = out.split(s).join('***');
  return out;
}

function safeDecode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

/** 연결 풀 하나 — API · worker · collab가 각자 하나씩 만든다 (풀 크기 상한은 운영에서 조정) */
export function createDb(url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL, max = 10): { db: Db; pool: Pool } {
  parseDbUrl(url); // 형식이 틀리면 원문 없이 여기서 멈춘다(pg가 나중에 원문을 담은 오류를 내지 않게)
  const pool = new Pool({ connectionString: url, max });
  return { db: drizzle(pool, { schema }), pool };
}
export * from './audit.js';
