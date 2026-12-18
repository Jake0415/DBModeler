import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export * as schema from './schema.js';
export type Db = NodePgDatabase<typeof schema>;

type DbUrlEnv = 'DATABASE_URL' | 'DATABASE_OWNER_URL';

/**
 * DB를 한 줄로 알린다(비밀번호 없이). 작업 worktree에서 .env를 못 읽어 개발 DB neodb에 붙은 사고(T-P1-03b)의 재발 방지.
 * 두 주소 모두 기본값이 없다 — 없으면 appDbUrl · ownerDbUrl처럼 이유를 보이며 멈춘다(리뷰 TP117-01). 소유 주소는 사용자 이름도 알린다.
 */
export function describeDbTarget(env: { DATABASE_URL?: string; DATABASE_OWNER_URL?: string } = process.env, key: DbUrlEnv = 'DATABASE_URL'): string {
  const u = parseDbUrl(key === 'DATABASE_OWNER_URL' ? ownerDbUrl(env) : appDbUrl(env), key);
  const where = `${u.hostname}:${u.port || '5432'}`;
  const db = decodeURIComponent(u.pathname.replace(/^\//, ''));
  if (key === 'DATABASE_OWNER_URL') return `대상 DB: ${db} (${where}, DATABASE_OWNER_URL · 사용자 ${decodeURIComponent(u.username)})`;
  return `대상 DB: ${db} (${where}, DATABASE_URL)`;
}

/**
 * 앱(api · worker · collab)이 붙을 주소 — 앱 계정(neodb_app) DATABASE_URL만(인프라 03 §6.1). 없으면 이유를 보이며 멈춘다(리뷰 TP117-01):
 * 예전에는 개발 DB 슈퍼유저(neodb) 기본값으로 넘어가 감사 행 수정 · 삭제 방지(§14 I-03) 밖에서 돌 수 있었다. 앱 계정 자리에 다른 주소로 넘어가는 길은 없다.
 */
export function appDbUrl(env: { DATABASE_URL?: string } = process.env): string {
  const raw = env.DATABASE_URL?.trim();
  if (!raw) {
    throw new Error('DATABASE_URL이 없습니다 — 앱(api · worker · collab)은 앱 계정(neodb_app) 주소로만 붙습니다. 개발 DB 슈퍼유저 기본값으로 넘어가지 않습니다. '
      + '.env에 DATABASE_URL을 넣거나(.env.example 참고) 작업 worktree라면 scripts/worktree-env.ps1을 다시 실행하세요');
  }
  parseDbUrl(raw, 'DATABASE_URL');
  return raw;
}

/**
 * 마이그레이션 · 시드 · 시험 시드가 쓸 소유 계정(neodb_owner) 주소 — 앱은 DATABASE_URL(neodb_app)을 쓴다(인프라 03 §6.1, T-P1-17).
 * 없으면 이유를 보이며 실패한다: DATABASE_URL(앱 계정)로 넘어가면 앱 계정으로 DDL을 시도하게 되므로 조용히 넘어가지 않는다.
 */
export function ownerDbUrl(env: { DATABASE_OWNER_URL?: string } = process.env): string {
  const raw = env.DATABASE_OWNER_URL?.trim();
  if (!raw) {
    throw new Error('DATABASE_OWNER_URL이 없습니다 — 마이그레이션 · 시드는 소유 계정(neodb_owner) 주소로만 실행합니다. '
      + 'DATABASE_URL(앱 계정)로 넘어가지 않습니다. .env에 DATABASE_OWNER_URL을 넣거나(.env.example 참고) '
      + '작업 worktree라면 scripts/worktree-env.ps1을 다시 실행하세요');
  }
  parseDbUrl(raw, 'DATABASE_OWNER_URL');
  return raw;
}

/**
 * DB 주소 해석 — 형식이 틀리면 원문 없는 오류를 던진다(리뷰 TP103b-04).
 * new URL의 ERR_INVALID_URL 오류는 input 속성에 원문(비밀번호 포함)을 담아 console.error로 그대로 찍히므로 잡아서 버린다(cause도 달지 않는다).
 */
function parseDbUrl(raw: string, key: DbUrlEnv = 'DATABASE_URL'): URL {
  try {
    return new URL(raw);
  } catch {
    throw new Error(`${key} 형식이 올바르지 않습니다(값은 비밀번호가 담길 수 있어 표시하지 않습니다) — .env의 ${key}를 확인하세요`);
  }
}

/**
 * 주소 쿼리에서 값을 가릴 키 — 이름에 pass · secret · token이 들어간 키(대소문자 무관).
 * 근거(pg 8.23 · pg-connection-string 2.14): 쿼리 값을 모두 연결 설정으로 옮기고 `config.password = 쿼리 password || 사용자 정보 칸` —
 * 쿼리 password가 연결 비밀번호이고 사용자 정보 칸보다 우선한다. sslpassword(libpq의 개인 키 암호)는 pg가 쓰지 않지만 libpq 꼴 주소에 적힐 수 있어 함께 가린다.
 * 가리지 않는 키: sslkey · sslcert · sslrootcert(파일 경로 — 내용은 주소에 없고, 경로를 가리면 ‘파일 없음’ 오류를 읽을 수 없다) · user · host · port · options.
 */
const SECRET_QUERY_KEY = /pass|secret|token/i;

/** 쿼리 글자(? 뒤)를 훑어 비밀 키의 값만 ***로 바꾼 쿼리와, 가린 값(주소에 적힌 그대로)을 돌려준다 */
function maskQuery(query: string): { masked: string; secrets: string[] } {
  const secrets: string[] = [];
  const masked = query.split('&').map((pair) => {
    const eq = pair.indexOf('=');
    if (eq < 1 || !SECRET_QUERY_KEY.test(safeDecode(pair.slice(0, eq)))) return pair;
    secrets.push(pair.slice(eq + 1));
    return `${pair.slice(0, eq)}=***`;
  }).join('&');
  return { masked, secrets };
}

/** 로그용 DB 주소 — 사용자 정보 칸 비밀번호와 쿼리의 비밀 값을 ***로 (호스트 · 포트 · DB 이름 · 사용자 · 다른 쿼리 값은 남긴다) */
function maskDbUrl(u: URL): string {
  const m = new URL(u.href);
  if (m.password) m.password = '***';
  if (m.search) m.search = maskQuery(m.search.slice(1)).masked;
  return m.href;
}

/**
 * migrate · seed 같은 스크립트의 실패 로그 — 오류(원인 사슬 포함)의 이름 · 메시지 · 코드 · 상세 · 스택만 글자로 모으고,
 * 그 안의 DATABASE_URL 원문은 가린 주소(비밀번호 ***)로, 비밀번호 글자(사용자 정보 칸 · 쿼리 · PGPASSWORD)는 ***로 바꾼다.
 * 오류의 다른 속성(input 등)은 찍지 않는다.
 */
export function formatDbError(e: unknown, env: DbSecretEnv = process.env): string {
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
  return scrubDbSecrets(lines.join('\n'), env);
}

/** 역할 비밀번호 환경 변수(초기화 SQL · npm run db:roles가 넘긴다 — roles.ts ROLE_PASSWORD_ENV와 같은 이름) */
type RolePasswordEnv = 'NEODB_OWNER_PASSWORD' | 'NEODB_APP_PASSWORD' | 'NEODB_RO_PASSWORD' | 'NEODB_BACKUP_PASSWORD';
const ROLE_PASSWORD_KEYS: readonly RolePasswordEnv[] = ['NEODB_OWNER_PASSWORD', 'NEODB_APP_PASSWORD', 'NEODB_RO_PASSWORD', 'NEODB_BACKUP_PASSWORD'];

type DbSecretEnv = { DATABASE_URL?: string; DATABASE_OWNER_URL?: string; PGPASSWORD?: string } & Partial<Record<RolePasswordEnv, string>>;

function scrubDbSecrets(text: string, env: DbSecretEnv): string {
  let out = text;
  // pg는 주소에 비밀번호가 없으면 PGPASSWORD를 쓴다. 역할 비밀번호 4개는 psql 오류 문맥(ALTER ROLE … PASSWORD)에 섞일 수 있다(리뷰 TP117-05)
  const secrets: string[] = [env.PGPASSWORD, ...ROLE_PASSWORD_KEYS.map((k) => env[k])].filter((v): v is string => Boolean(v));
  for (const key of ['DATABASE_URL', 'DATABASE_OWNER_URL'] as const) {
    const raw = env[key];
    if (!raw) continue;
    // 쿼리 비밀 값 — 주소가 해석되든 안 되든 원문에서 직접 찾는다(? 뒤 ~ # 앞)
    const q = raw.indexOf('?');
    if (q >= 0) secrets.push(...maskQuery(raw.slice(q + 1).split('#')[0] ?? '').secrets.flatMap(secretForms));
    try {
      const u = new URL(raw);
      const masked = maskDbUrl(u);
      out = out.split(raw).join(masked).split(u.href).join(masked); // 원문 꼴 · 정규화된 꼴 둘 다
      secrets.push(...secretForms(u.password), ...maskQuery(u.search.slice(1)).secrets.flatMap(secretForms));
    } catch {
      out = out.split(raw).join(`(${key} — 표시하지 않음)`);
      // 형식이 틀린 주소에서도 '//사용자:비밀번호@' 모양이면 비밀번호를 찾아 가린다
      secrets.push(...secretForms(/^[^:]+:\/\/[^:/@]*:(.*)@/.exec(raw)?.[1] ?? ''));
    }
  }
  // 긴 값부터 — 한 비밀번호가 다른 비밀번호의 일부일 때 나머지 글자가 남지 않게
  for (const s of [...new Set(secrets)].filter(Boolean).sort((a, b) => b.length - a.length)) out = out.split(s).join('***');
  // DATABASE_URL과 다른 주소가 섞여 있어도 주소 모양(scheme://사용자:비밀번호@ · ?비밀키=값)의 비밀 값은 가린다
  return out
    .replace(/(?<![a-z0-9+.-])([a-z][a-z0-9+.-]*:\/\/[^\s:/@]*):[^\s/@]+@/gi, '$1:***@')
    .replace(/([?&][^\s=&#]*(?:pass|secret|token)[^\s=&#]*=)[^\s&#]*/gi, '$1***');
}

/** 비밀 값 하나가 글에 나타날 수 있는 꼴 — 주소에 적힌 그대로 · 퍼센트를 푼 값 · +를 빈칸으로 푼 값(pg가 쿼리를 읽는 방식) · 다시 퍼센트로 적은 값 */
function secretForms(v: string): string[] {
  if (!v) return [];
  const plain = safeDecode(v);
  const form = safeDecode(v.replace(/\+/g, ' '));
  return [v, plain, form, encodeURIComponent(plain), encodeURIComponent(form)];
}

function safeDecode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

/** 풀 설정 환경 변수(F-493) — 질의 시간 제한(ms, 0 = 끔) · TCP keepAlive(on/off) · 첫 keepAlive 탐지까지(ms) */
export type DbPoolEnv = { DB_QUERY_TIMEOUT_MS?: string; DB_KEEPALIVE?: string; DB_KEEPALIVE_DELAY_MS?: string };
export const DB_QUERY_TIMEOUT_MS_DEFAULT = 300_000;
export const DB_KEEPALIVE_DELAY_MS_DEFAULT = 10_000;
export interface DbPoolOptions { query_timeout?: number; keepAlive: boolean; keepAliveInitialDelayMillis: number }

const KEEPALIVE_ON = ['on', 'true', '1'];
const KEEPALIVE_OFF = ['off', 'false', '0'];

/**
 * 풀 클라이언트 설정(F-493 — 403 수정 4 보고): 반만 열린 네트워크(상대가 사라졌는데 연결이 열린 채)에서 질의가 끝나지 않는 문제를 막는다.
 * query_timeout = 클라이언트 쪽 질의 제한(서버 statement_timeout과 별개 — 응답이 오지 않아도 끝낸다) · keepAlive = 죽은 연결을 OS가 알아채게.
 * api · worker · collab가 모두 쓰므로 기본값은 보수적으로(질의 5분 · keepAlive 켬 · 10초) — 반만 열린 연결은 keepAlive가 먼저 잡고, 질의 제한은 끝없이 매달리는 것만 끊는다.
 * 30초로 두면 공통표준 적재(analyze · 대량 넣기)가 부하에서 끊겼다(통합 시험 ‘Query read timeout’). 틀린 값은 조용히 기본값으로 넘기지 않고 멈춘다.
 */
export function dbPoolOptions(env: DbPoolEnv = process.env): DbPoolOptions {
  const ms = (key: keyof DbPoolEnv, def: number): number => {
    const v = env[key]?.trim();
    if (!v) return def;
    if (!/^\d+$/.test(v) || !Number.isSafeInteger(Number(v))) throw new Error(`${key} 값이 틀렸습니다 — 0 이상의 정수(밀리초)로 적으세요`);
    return Number(v);
  };
  const ka = env.DB_KEEPALIVE?.trim().toLowerCase();
  if (ka && !KEEPALIVE_ON.includes(ka) && !KEEPALIVE_OFF.includes(ka)) throw new Error('DB_KEEPALIVE 값이 틀렸습니다 — on 또는 off로 적으세요');
  const timeout = ms('DB_QUERY_TIMEOUT_MS', DB_QUERY_TIMEOUT_MS_DEFAULT);
  return {
    ...(timeout > 0 ? { query_timeout: timeout } : {}),
    keepAlive: !ka || KEEPALIVE_ON.includes(ka),
    keepAliveInitialDelayMillis: ms('DB_KEEPALIVE_DELAY_MS', DB_KEEPALIVE_DELAY_MS_DEFAULT),
  };
}

/**
 * 연결 풀 하나 — API · worker · collab가 각자 하나씩 만든다 (풀 크기 상한은 운영에서 조정).
 * 주소를 주지 않으면 DATABASE_URL(앱 계정)만 — 없으면 풀을 만들지 않고 멈춘다(appDbUrl, 리뷰 TP117-01).
 * 질의 시간 제한 · keepAlive는 dbPoolOptions(환경 변수 — F-493). o.queryTimeoutMs가 있으면 질의 제한만 그 값으로(0 = 끔 — migrate · seed 같은 관리 스크립트).
 */
export function createDb(url: string = appDbUrl(), max = 10, o: { queryTimeoutMs?: number } = {}): { db: Db; pool: Pool } {
  parseDbUrl(url); // 형식이 틀리면 원문 없이 여기서 멈춘다(pg가 나중에 원문을 담은 오류를 내지 않게)
  const po = dbPoolOptions();
  if (o.queryTimeoutMs !== undefined) {
    delete po.query_timeout;
    if (o.queryTimeoutMs > 0) po.query_timeout = o.queryTimeoutMs;
  }
  const pool = new Pool({ connectionString: url, max, ...po });
  return { db: drizzle(pool, { schema }), pool };
}
export * from './audit.js';
export * from './appr.js';
export * from './idempotency.js';
export * from './upgrade-checks.js';
export * from './dict-changes.js';
export * from './dict-publish.js';
export * from './model-store.js';
export * from './work-state.js';
export * from './judge-store.js';
export * from './judge-dict.js';
export * from './term-sig-sources.js';
export * from './phys-basis.js';
export * from './user-areas.js';
export * from './export-render.js';
export * from './notify.js';
export * from './policy-store.js';
export * from './type-store.js';
export * from './judge-ctx.js';
