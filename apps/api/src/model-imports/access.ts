/**
 * model-imports 공용 — 권한 판정(가드 다음 서비스 재검사) · 쓰기 트랜잭션 · 감사 · 응답 모양(T-P2-302).
 * catalog.service와 같은 방식: 실행 직전 대상(시스템 · 영역)까지 판정(범위 밖 403 FORBIDDEN_SCOPE · 범위 안 없음 404),
 * 쓰기는 트랜잭션 안에서 업무 잠금 뒤 실행자를 DB에서 다시 읽어 같은 판정(회수 → 403 FORBIDDEN_STALE_PERMISSION · 세션 rev 바뀜 → 401 SESSION_REVOKED).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import { DEFAULT_IMPORT_CHOICES, ROLE_NAME, scopeDeniedDetail, type Actor, type AuditValues, type ImportBasis, type ImportChoices } from '@neodb/domain';
import { canUser, lookupDenyCode, permOf, type PermId } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { loadActorRow, rulesCtx } from './plan-context.js';

export const B = schema.intakeBatches, I = schema.intakeBatchIssues, D = schema.intakeModelDrafts;
export const SYS = schema.systems, AREA = schema.areas, MV = schema.modelVersions, U = schema.users, CB = schema.changeBatches;

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev */
/** 쓰기 요청의 출처 — 감사 IP · 이 요청 세션의 rev · (collab 묶음 요청에 싣는) 사용자 에이전트 · 요청 id */
export interface WriteOrigin { ip: string | null; rev: number | null; ua?: string | null; requestId?: string | null }

/** 업로드 파일 뿌리 — FILES_DIR(운영 /data/files), 없으면 저장소 infra/data/files(설계 222줄). worker read-model-def.ts와 같은 규칙 */
export function filesDir(env: NodeJS.ProcessEnv = process.env): string {
  const v = env.FILES_DIR?.trim();
  return v ? path.resolve(v) : fileURLToPath(new URL('../../../../infra/data/files', import.meta.url));
}

/** 저장 키 → 절대 경로(뿌리 밖이면 거부 — 키는 해시 · 날짜로만 만들고 파일 이름은 경로에 쓰지 않는다) */
export function keyPath(root: string, key: string): string {
  const p = path.resolve(root, key);
  const rel = path.relative(path.resolve(root), p);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`저장 키가 파일 뿌리 밖입니다: ${key}`);
  return p;
}

type Q = Db | DbTx;
export type BatchRow = typeof B.$inferSelect;

export const notFound = () => fail('NOT_FOUND');

/** 거부 코드 → 오류(FORBIDDEN 문구는 가드와 같은 결) */
export function deny(code: 'FORBIDDEN' | 'FORBIDDEN_SCOPE' | 'NOT_FOUND', action: string, pid: PermId, askedSystem?: string | null): AppError {
  if (code === 'NOT_FOUND') return notFound();
  // 범위 거부 detail.systemCode(D-123 ⑤ · F-1297) — 요청에 넣은 시스템 코드 그대로만(있는 · 없는 시스템 같은 모양, 영역 · 묶음 거부는 칸 없음)
  if (code === 'FORBIDDEN_SCOPE') { const detail = scopeDeniedDetail(askedSystem); return fail('FORBIDDEN_SCOPE', { action }, detail ? { detail } : {}); }
  const who = permOf(pid).roles.filter((r) => r !== '*').map((r) => ROLE_NAME[r as keyof typeof ROLE_NAME]).join(' · ') || '사용 중인 계정';
  return fail('FORBIDDEN', { roles: who, action }, { detail: { perm: pid } });
}

/** 대상 시스템 판정 — 없는 시스템 · 범위 밖 · 권한 없음(lookupDenyCode 규칙) */
export async function systemGate(db: Q, actor: Actor, pids: readonly PermId[], code: string, action: string): Promise<void> {
  const exists = (await db.select({ c: SYS.code }).from(SYS).where(and(eq(SYS.code, code), isNull(SYS.deletedAt)))).length > 0;
  for (const pid of pids) {
    const d = lookupDenyCode(rulesCtx(), actor, pid, { system: code }, exists);
    if (d) throw deny(d, action, pid, code);
  }
}

/** 영역 판정 — 소속 시스템 · 존재(삭제 보관 제외) */
export async function areaGate(db: Q, actor: Actor, pid: PermId, areaId: string, action: string): Promise<{ id: string; systemCode: string; name: string }> {
  const [row] = await db.select({ id: AREA.id, systemCode: AREA.systemCode, name: AREA.name }).from(AREA).where(and(eq(AREA.id, areaId), isNull(AREA.deletedAt)));
  const d = lookupDenyCode(rulesCtx(row ? { [row.id]: row.systemCode } : {}), actor, pid, { area: areaId }, !!row);
  if (d) throw deny(d, action, pid);
  return row!;
}

/** 묶음 조회 권한 — 올린 사람 또는 model.view + 열람 범위(시스템 · 기존 영역). 없음 404 · 범위 밖 403 */
export async function batchForView(db: Q, actor: Actor, id: string | null, action: string): Promise<BatchRow> {
  const [b] = id ? await db.select().from(B).where(eq(B.id, id)) : [];
  if (!b) {
    const d = lookupDenyCode(rulesCtx(), actor, 'model.view', { system: '' }, false);
    if (d && d !== 'NOT_FOUND') throw deny(d, action, 'model.view');
    throw notFound();
  }
  if (b.by === actor.id) return b;
  const target = b.areaId ? { area: b.areaId } : { system: b.systemCode };
  const ctx = rulesCtx(b.areaId ? { [b.areaId]: b.systemCode } : {});
  if (!canUser(ctx, actor, 'model.view', target)) {
    const d = lookupDenyCode(ctx, actor, 'model.view', target, true);
    throw deny(d ?? 'FORBIDDEN_SCOPE', action, 'model.view');
  }
  return b;
}

/** 열람할 수 있는 영역 id(같은 시스템) — 응답에서 범위 밖 이름을 거른다 */
export async function visibleAreas(db: Q, actor: Actor, systemCode: string): Promise<Set<string>> {
  const rows = await db.select({ id: AREA.id }).from(AREA).where(eq(AREA.systemCode, systemCode));
  const ctx = rulesCtx(Object.fromEntries(rows.map((r) => [r.id, systemCode])));
  return new Set(rows.filter((r) => canUser(ctx, actor, 'model.view', { area: r.id })).map((r) => r.id));
}

/**
 * 실행 직전 재검사(같은 트랜잭션) — 실행자 행을 FOR SHARE로 잠근 뒤 다시 읽는다(catalog.service recheckActor와 같은 규칙).
 * 세션 rev 다름 401 SESSION_REVOKED, 권한 · 범위가 없으면 403 FORBIDDEN_STALE_PERMISSION.
 */
export async function recheckActor(tx: DbTx, actor: Actor, origin: WriteOrigin, checks: ReadonlyArray<{ pid: PermId; system: string }>): Promise<void> {
  await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
  const fresh = await loadActorRow(tx, actor.id);
  if (!fresh || origin.rev === null || fresh.sessRev !== origin.rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
  for (const c of checks) if (!canUser(rulesCtx(), fresh, c.pid, { system: c.system })) throw fail('FORBIDDEN_STALE_PERMISSION');
}

/** 쓰기 권한 목록 — model.edit, 새 영역 대상이면 추가로 area.create(목업 153 · 629줄) */
export const writePerms = (target: string): PermId[] => (target === 'new_area' ? ['model.edit', 'area.create'] : ['model.edit']);

export async function audit(tx: DbTx, actor: Actor, origin: WriteOrigin, a: { act: string; target: string; why: string; sysCode: string; before?: AuditValues | null; after?: AuditValues | null }, verb: string): Promise<void> {
  try {
    await insertAudit(tx, { actor: { id: actor.id, name: actor.name }, ip: origin.ip, kind: 'work', act: a.act, target: a.target, why: a.why, sysCode: a.sysCode, before: a.before ?? null, after: a.after ?? null });
  } catch {
    throw fail('SERVER_AUDIT_FAILED', { verb });
  }
}

export function uniqueViolation(e: unknown): string | null {
  let c: unknown = e;
  for (let i = 0; i < 4 && c && typeof c === 'object'; i++) {
    const o = c as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (o.code === '23505') return typeof o.constraint === 'string' ? o.constraint : '';
    c = o.cause;
  }
  return null;
}

/** 대상 영역의 열린 버전 — edit만 쓸 수 있다(review 409 LOCK_HELD · 확정본만 409 CONFLICT_STATE) */
export async function openVersion(db: Q, areaId: string, action: string, lock = false): Promise<{ ver: number; state: 'edit' }> {
  const q = db.select({ ver: MV.ver, state: MV.state }).from(MV).where(and(eq(MV.areaId, areaId), inArray(MV.state, ['edit', 'review'])));
  const [v] = lock ? await q.for('update') : await q;
  if (!v) throw fail('CONFLICT_STATE', { action }, { detail: { reason: 'confirmed' } });
  if (v.state === 'review') throw fail('LOCK_HELD', undefined, { detail: { reason: 'review' } });
  return { ver: v.ver, state: 'edit' };
}

// ---- 응답 모양(조각 ModelImport)

export interface ModelImportDto {
  id: string; kind: BatchRow['kind']; systemCode: string; target: 'new_area' | 'existing_area'; areaId: string | null; areaName: string | null;
  status: BatchRow['status']; progress: number; errorCode: string | null; rev: number; by: string; byName: string;
  createdAt: string; updatedAt: string; appliedAt: string | null; changeBatchId: string | null;
  fileName: string; fileSha256: string; fileBytes: number; baseVer: number | null; baseSeq: number | null; basis: ImportBasis; choices: ImportChoices;
}

const EMPTY_BASIS: ImportBasis = { namingTemplateId: null, namingTemplateVer: null, typeMapRev: null, editionVer: null, rulesVer: null, dictRev: null };

/** 응답 근거 — 계약 ImportBasis 칸만(T-P5-209: dbcat 묶음은 저장 근거에 판 · 원천 id를 더 적는다 — 응답 모양 밖이라 뺀다) */
function basisOf(v: unknown): ImportBasis {
  const b = (v ?? {}) as Partial<ImportBasis>;
  return Object.fromEntries(Object.keys(EMPTY_BASIS).map((k) => [k, b[k as keyof ImportBasis] ?? null])) as unknown as ImportBasis;
}

export function toDto(b: BatchRow, byName: string): ModelImportDto {
  return {
    id: b.id, kind: b.kind, systemCode: b.systemCode, target: b.target, areaId: b.areaId, areaName: b.areaName, status: b.status, progress: b.progress,
    errorCode: b.errorCode, rev: b.rev, by: b.by, byName, createdAt: b.createdAt.toISOString(), updatedAt: b.updatedAt.toISOString(),
    appliedAt: b.appliedAt ? b.appliedAt.toISOString() : null, changeBatchId: b.changeBatchId, fileName: b.fileName, fileSha256: b.fileSha256,
    fileBytes: b.fileBytes, baseVer: b.baseVer, baseSeq: b.baseSeq,
    basis: basisOf(b.basis), choices: { ...DEFAULT_IMPORT_CHOICES, ...(b.choices as Partial<ImportChoices>) },
  };
}

export async function userName(db: Q, id: string): Promise<string> {
  const [u] = await db.select({ name: U.name }).from(U).where(eq(U.id, id));
  return u?.name ?? id;
}
