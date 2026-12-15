/**
 * dbcat 공용(T-P5-203) — 권한 판정(가드 다음 서비스 재검사) · 시스템 상태 · 응답 모양 · 값 변환.
 * 판정 순서는 model-imports/access.ts와 같다: 실행 직전 대상 시스템까지 판정(범위 밖 403 FORBIDDEN_SCOPE · 없음 404),
 * 쓰기는 트랜잭션 안에서 원천 행을 잠근 뒤 실행자를 DB에서 다시 읽어 같은 판정(회수 → 403 FORBIDDEN_STALE_PERMISSION · 세션 rev 바뀜 → 401 SESSION_REVOKED),
 * 그다음 domain dbcatWriteGate(시스템 없음 · 삭제 · 사용 중지 · 원천 수집 중지 → 409 DBCAT_WRITE_LOCKED detail { reason, why }).
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  DBCAT_ENV_CODES, dbcatExIsDefault, dbcatExRules, dbcatWriteGate, type Actor, type DbcatDbms, type DbcatEnv, type DbcatSourceStatus, type DbcatSysState,
  type DbcatWriteAction, type DbcatWriteGate,
} from '@neodb/domain';
import { canUser, lookupDenyCode, type PermId } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { fail, type AppError } from '../common/errors.js';
import { deny, recheckActor, type WriteOrigin } from '../model-imports/access.js';
import { loadActorRow, rulesCtx } from '../model-imports/plan-context.js';

export const SRC = schema.dbcatSources, SNAP = schema.dbcatSnapshots, PRV = schema.dbcatPreviews;
export const ST = schema.dbcatSnapTables, SC = schema.dbcatSnapColumns, SK = schema.dbcatSnapConstraints;
export const SYS = schema.systems, U = schema.users;
export type Q = Db | DbTx;
export type SourceRow = typeof SRC.$inferSelect;
export type { WriteOrigin };

/** 환경 코드 ↔ 화면 글(원천 id 꼬리 OP · QA · DV) */
const ENV_BY_CODE = Object.fromEntries(Object.entries(DBCAT_ENV_CODES).map(([k, v]) => [v, k])) as Record<string, DbcatEnv>;
export const envOf = (code: string): DbcatEnv => ENV_BY_CODE[code] ?? '운영';
export const statusOf = (s: string): DbcatSourceStatus => (s === 'stopped' ? '중지' : '사용');

const ENV_ORDER: readonly string[] = Object.values(DBCAT_ENV_CODES);
/**
 * 원천 후보 순서 하나(C2X-12 · TP5204-03) — 환경(운영 → 검증 → 개발) → id. 원천 목록 · 시스템 요약 · 산출물 · ddl 패널이 이 순서로 domain dbcatPickSource를 부른다
 * (같은 단계 후보가 둘이면 앞의 것 — 순서가 다르면 화면마다 다른 원천을 고른다).
 */
export function orderSources<T extends { env: string; id: string }>(rows: readonly T[]): T[] {
  const rank = (e: string) => { const i = ENV_ORDER.indexOf(e); return i < 0 ? ENV_ORDER.length : i; };
  return [...rows].sort((a, b) => rank(a.env) - rank(b.env) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export const notFound = (): AppError => fail('NOT_FOUND');

/** 원천 id 형식(계약 SourceId) — 틀리면 찾지 못함과 같다 */
export const SOURCE_ID_RE = /^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$/;
export const SNAPSHOT_ID_RE = /^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 시스템 상태 — 영구 삭제(행 없음)면 null. deleted = 삭제 30일 보관 중 */
export async function sysState(db: Q, code: string, lock = false): Promise<(DbcatSysState & { name: string; dbms: DbcatDbms }) | null> {
  const q = db.select({ code: SYS.code, name: SYS.name, dbms: SYS.dbms, off: SYS.off, deletedAt: SYS.deletedAt }).from(SYS).where(eq(SYS.code, code));
  const [r] = lock ? await q.for('share') : await q;
  return r ? { code: r.code, name: r.name, dbms: r.dbms as DbcatDbms, off: r.off, deleted: r.deletedAt != null } : null;
}

/** 대상 시스템 판정(lookupDenyCode) — 권한 없음 403 FORBIDDEN · 범위 밖 403 FORBIDDEN_SCOPE · 범위 안 없음 404 */
export function gateSystem(actor: Actor, pid: PermId, code: string, exists: boolean, action: string): void {
  const d = lookupDenyCode(rulesCtx(), actor, pid, { system: code }, exists);
  if (d) throw deny(d, action, pid, code);
}

/**
 * 조회 판정(TP5203-01 · CAT-9) — 시스템 행이 없으면(영구 삭제) 보관된 원천 · 판은 C1 조회에서 보이지 않는다:
 * 범위 안(기관 전체 조회 포함) 404 NOT_FOUND · 범위 밖 403 FORBIDDEN_SCOPE(원천 목록 dbcatListSources와 같은 판정). 보관 열람은 C3 화면 몫.
 */
export async function gateView(db: Q, actor: Actor, pid: PermId, code: string, action: string): Promise<void> {
  const s = await sysState(db, code);
  gateSystem(actor, pid, code, !!s, action);
}

/** 그 시스템 범위의 권한 판정만(표시용 — 던지지 않음) */
export const canOn = (actor: Actor, pid: PermId, code: string): boolean => canUser(rulesCtx(), actor, pid, { system: code });

/** 쓰기 판정 결과 → 오류(forbidden = 403 FORBIDDEN_STALE_PERMISSION — 가드를 지난 뒤 회수된 경우, 그 밖 = 409 DBCAT_WRITE_LOCKED) */
export function throwGate(g: DbcatWriteGate, action: string): void {
  if (g.ok) return;
  if (g.reason === 'forbidden') throw fail('FORBIDDEN_STALE_PERMISSION');
  throw fail('DBCAT_WRITE_LOCKED', { action }, { detail: { reason: g.reason, why: g.why } });
}

/** 쓰기 직전 판정 — 원천 행을 잠근 트랜잭션에서 부른다(실행자 재확인 → 시스템 상태 → 원천 상태) */
export async function writeRecheck(
  tx: DbTx, actor: Actor, origin: WriteOrigin, a: { action: DbcatWriteAction; pid: PermId; code: string; sourceStatus?: DbcatSourceStatus | null; label: string },
): Promise<DbcatSysState & { name: string; dbms: DbcatDbms }> {
  await recheckActor(tx, actor, origin, [{ pid: a.pid, system: a.code }]);
  const s = await sysState(tx, a.code, true);
  throwGate(dbcatWriteGate({ action: a.action, can: true, sys: s, sourceStatus: a.sourceStatus ?? null }), a.label);
  return s!;
}

/** 원천 읽기 — 없으면 404 */
export async function loadSource(db: Q, id: string, lock: 'update' | 'share' | null = null): Promise<SourceRow> {
  if (!SOURCE_ID_RE.test(id)) throw notFound();
  const q = db.select().from(SRC).where(eq(SRC.id, id));
  const [r] = lock ? await q.for(lock === 'update' ? 'update' : 'share') : await q;
  if (!r) throw notFound();
  return r;
}

export interface SnapRefDto { id: string; seq: number; collectedAt: string }
export interface SourceDto {
  id: string; systemCode: string; env: DbcatEnv; dbms: DbcatDbms; schemas: string[]; status: DbcatSourceStatus; method: 'file';
  ex: { tables: string[]; cols: string[]; views: boolean }; exIsDefault: boolean; snapCount: number; lastSnap: SnapRefDto | null;
  rev: number; createdAt: string; createdBy: string | null; updatedAt: string; updatedBy: string | null;
}

/** 원천 → 응답(판 수 · 마지막 판) */
export async function sourceDto(db: Q, r: SourceRow): Promise<SourceDto> {
  const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(SNAP).where(eq(SNAP.sourceId, r.id));
  const [last] = await db.select({ id: SNAP.id, seq: SNAP.seq, at: SNAP.collectedAt }).from(SNAP).where(eq(SNAP.sourceId, r.id)).orderBy(desc(SNAP.seq)).limit(1);
  const ex = dbcatExRules(r.ex as never);
  return {
    id: r.id, systemCode: r.systemCode, env: envOf(r.env), dbms: r.dbms as DbcatDbms, schemas: [...r.schemas], status: statusOf(r.status), method: 'file',
    ex, exIsDefault: dbcatExIsDefault(ex), snapCount: c?.n ?? 0, lastSnap: last ? { id: last.id, seq: last.seq, collectedAt: last.at.toISOString() } : null,
    rev: Number(r.rev), createdAt: r.createdAt.toISOString(), createdBy: r.createdBy, updatedAt: r.updatedAt.toISOString(), updatedBy: r.updatedBy,
  };
}

/** 판의 원천 · 시스템 — 열람 판정용(없으면 404) */
export async function snapshotOwner(db: Q, snapshotId: string): Promise<{ id: string; sourceId: string; seq: number; systemCode: string }> {
  if (!SNAPSHOT_ID_RE.test(snapshotId)) throw notFound();
  const [r] = await db.select({ id: SNAP.id, sourceId: SNAP.sourceId, seq: SNAP.seq, systemCode: SRC.systemCode })
    .from(SNAP).innerJoin(SRC, eq(SRC.id, SNAP.sourceId)).where(eq(SNAP.id, snapshotId));
  if (!r) throw notFound();
  return r;
}

/**
 * 보관 열람 권한(C3 §1 · §4 · C3-1 · D-164) — dbcat.archive(Admin · 감리, 범위 org). **원천 조회보다 먼저** 부른다:
 * 세션 계정 · DB에서 다시 읽은 계정 모두 있어야 한다 — 없으면 원천이 있는지도 알리지 않고 403 DBCAT_ARCHIVE_FORBIDDEN.
 * (역할이 아예 없는 세션은 가드가 먼저 막고, 컨트롤러 필터가 같은 코드로 바꾼다 — ArchiveDenyFilter)
 */
export async function assertArchiveReader(db: Q, actor: Actor): Promise<void> {
  if (!canUser(rulesCtx(), actor, 'dbcat.archive')) throw fail('DBCAT_ARCHIVE_FORBIDDEN');
  const fresh = await loadActorRow(db, actor.id);
  if (!fresh || !canUser(rulesCtx(), fresh, 'dbcat.archive')) throw fail('DBCAT_ARCHIVE_FORBIDDEN');
}

/** 보관 원천인가(C3 §4) — 영구 삭제 끝(archived_at 있음 · 시스템 행 없음)이 아니면 404 NOT_FOUND(살아 있는 시스템은 원래 화면에서 본다) */
export async function assertArchived(db: Q, sourceId: string): Promise<SourceRow> {
  const r = await loadSource(db, sourceId);
  if (!r.archivedAt || (await sysState(db, r.systemCode))) throw notFound();
  return r;
}

/** 감사 대상 글 */
export const srcTarget = (r: Pick<SourceRow, 'id' | 'systemCode' | 'env'>) => `${r.id} (${r.systemCode} · ${envOf(r.env)})`;

/** 같은 원천의 가장 최근 판 id */
export async function lastSnapshotId(db: Q, sourceId: string): Promise<string | null> {
  const [r] = await db.select({ id: SNAP.id }).from(SNAP).where(and(eq(SNAP.sourceId, sourceId))).orderBy(desc(SNAP.seq)).limit(1);
  return r?.id ?? null;
}
