import { eq } from 'drizzle-orm';
import { appendTypeLog, schema, type DbTx } from '@neodb/db';
import {
  ERRORS, TYPE_ARG_NAME, TYPE_CONFLICT_MSG, TYPE_SCOPE_COMMON, typeAuditAct, type Actor, type AuditValues, type Dbms, type LogicalType, type TypeConflict, type TypeLogAct,
} from '@neodb/domain';
import type { DenyCode, RulesCtx } from '@neodb/rules';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import type { Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { auditType, loadScene, sysNameOf, type Scene, type TypeRow, type UsageBook, type WriteOrigin } from './types.sql.js';

/** 타입 · 타입 요청 서비스가 같이 쓰는 것 — 본문 해석 · 거절 응답 · 실행자 재검사 · 응답 조립 */
const U = schema.users;
const NUL = String.fromCharCode(0);

/* ---------- 본문 ---------- */

type Check<T> = { ok: true; value: T } | { ok: false; field: string };
const LABEL: Readonly<Record<string, string>> = { ab: '축약명', to: '새 축약명', name: '논리 타입 이름', arg: '인자', phys: '물리 타입', description: '설명', why: '사유', scope: '적용 범위', system: '시스템', where: '쓰려는 곳', requestRev: '요청 rev' };
export const badFormat = (field: string, reason?: string) => fail('VALIDATION_FORMAT', { label: LABEL[field] ?? field }, { field, ...(reason ? { detail: { reason } } : {}) });
const hasNul = (v: unknown): boolean => (typeof v === 'string' ? v.includes(NUL) : !!v && typeof v === 'object' && Object.values(v).some(hasNul));
/** 본문 해석 — 모양이 틀리면 400 MALFORMED, 빠졌거나 빈 글이면 REQUIRED(need에 든 칸), 나머지는 FORMAT. 저장할 수 없는 글자(NUL)도 FORMAT */
export function parsed<T>(raw: unknown, c: Check<T>, need: readonly string[] = []): T {
  if (!c.ok) {
    if (c.field === 'body') throw fail('VALIDATION_MALFORMED');
    const v = (raw as Record<string, unknown>)[c.field];
    if (need.includes(c.field) && (v == null || (typeof v === 'string' && !v.trim()))) throw fail('VALIDATION_REQUIRED_INPUT', { label: LABEL[c.field] ?? c.field }, { field: c.field });
    throw badFormat(c.field);
  }
  const bad = Object.entries(c.value as Record<string, unknown>).find(([, v]) => hasNul(v));
  if (bad) throw badFormat(bad[0]);
  return c.value;
}

/* ---------- 거절 ---------- */

export const notFound = () => fail('NOT_FOUND');
export const stale = (rev: number) => fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev } });
export const conflict = (reason: TypeConflict) => new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE', TYPE_CONFLICT_MSG[reason], undefined, { reason });
/** 겹침 — message = rules의 글 */
export const duplicate = (field: 'ab' | 'name' | 'to', text: string) => new AppError(ERRORS.CONFLICT_DUPLICATE.status, 'CONFLICT_DUPLICATE', text, field);

/**
 * 권한 판정 — 지금 DB의 계정(me)으로. 요청을 시작할 때의 계정(actor)은 됐는데 지금은 안 되면 그사이 회수된 것이다(403 FORBIDDEN_STALE_PERMISSION).
 */
export function assertCan(judge: (u: Actor) => DenyCode | null, me: Actor, actor: Actor, action: string, roles = 'DA'): void {
  if (!judge(me)) return;
  const d = judge(actor);
  if (!d) throw fail('FORBIDDEN_STALE_PERMISSION');
  throw d === 'FORBIDDEN_SCOPE' ? fail('FORBIDDEN_SCOPE', { action }) : fail('FORBIDDEN', { roles, action });
}

/** 실행 직전 재검사 — 사용자 행을 FOR SHARE로 잡은 뒤 다시 읽는다(회수 · 중지는 기다린다). 세션 rev가 다르면 401 */
export async function writer(tx: DbTx, actor: Actor, origin: WriteOrigin): Promise<{ ctx: RulesCtx; me: Actor }> {
  await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
  const { ctx, users } = await loadRulesCtx(tx);
  const me = users.get(actor.id);
  if (!me || origin.rev === null || me.sessRev !== origin.rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
  return { ctx, me };
}
/** 조회하는 사람 — 지금 DB의 계정 */
export async function viewer(q: Db | DbTx, actor: Actor): Promise<{ ctx: RulesCtx; me: Actor }> {
  const { ctx, users } = await loadRulesCtx(q);
  const me = users.get(actor.id);
  if (!me) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
  return { ctx, me };
}
export const sceneOf = async (q: Db | DbTx, actor: Actor): Promise<Scene> => {
  const { ctx, me } = await viewer(q, actor);
  return loadScene(q, ctx, me);
};

/* ---------- 변경 기록 + 감사 ---------- */

/** 변경 기록 한 줄 + 감사 한 줄(같은 트랜잭션). 돌려주는 값 = 적은 뒤의 타입 규칙 판 */
export async function record(
  tx: DbTx, me: Actor, origin: WriteOrigin,
  x: { act: TypeLogAct; abs: string[]; system: string | null; target: string; why: string; detail?: Record<string, unknown>; auditTarget?: string; before?: AuditValues | null; after?: AuditValues | null },
): Promise<number> {
  const ver = await appendTypeLog(tx, { act: x.act, abs: x.abs, systemCode: x.system, target: x.target, why: x.why, detail: x.detail ?? {}, who: me.id, whoName: me.name });
  await auditType(tx, me, origin, { act: typeAuditAct(x.act), target: x.auditTarget ?? x.target, why: x.why, sysCode: x.system, before: x.before ?? null, after: x.after ?? null });
  return ver;
}
/** 시스템 전용이면 그 코드 — 감사 · 변경 기록의 시스템 칸 */
export const systemOf = (t: { scope: string }): string | null => (t.scope === TYPE_SCOPE_COMMON ? null : t.scope);
/** 감사의 전 · 후 값 */
export const auditValues = (t: Pick<TypeRow, 'ab' | 'name' | 'arg' | 'phys' | 'description' | 'status' | 'scope'>): AuditValues => ({
  ab: t.ab, name: t.name, arg: TYPE_ARG_NAME[t.arg], phys: Object.entries(t.phys ?? {}).map(([d, v]) => `${d} ${v}`).join(' · '), description: t.description, status: t.status, scope: t.scope,
});

/* ---------- 응답 ---------- */

export interface DataTypeDto {
  ab: string; name: string; arg: LogicalType['arg']; kind: LogicalType['kind']; dbms: Dbms | null; scope: string; scopeName: string | null; status: LogicalType['status'];
  phys: Partial<Record<Dbms, string>>; description: string; why: string; movedTo: string | null; rev: number; by: string; at: string; usage: { domains: number; attrs: number };
}
/** 타입 한 줄 — 쓰는 곳은 볼 수 있는 것만. 기본 타입(시드)의 등록자는 ‘시스템’(목업 TYPES0) */
export function typeDto(s: Scene, t: TypeRow, book: UsageBook): DataTypeDto {
  const u = book.of(t.ab);
  return {
    ab: t.ab, name: t.name, arg: t.arg, kind: t.kind, dbms: t.dbms, scope: t.scope, scopeName: t.scope === TYPE_SCOPE_COMMON ? null : sysNameOf(s)(t.scope), status: t.status,
    phys: (t.phys ?? {}) as DataTypeDto['phys'], description: t.description, why: t.why, movedTo: t.movedTo, rev: t.rev, by: t.byName ?? '시스템', at: t.createdAt.toISOString(),
    usage: { domains: u.domains.length, attrs: u.attrs },
  };
}
