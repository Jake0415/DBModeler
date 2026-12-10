import { Injectable } from '@nestjs/common';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { insertAudit, schema } from '@neodb/db';
import { CLIENT_AUDIT_EVENTS, CLIENT_AUDIT_EVENT_MAX, CLIENT_AUDIT_RATE, ERRORS, clientAuditRow, type Actor, type ClientAuditEventName, type ErrorCode } from '@neodb/domain';
import { canUser, type PermId } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';

/**
 * 클라이언트 사건 감사(T-P3-005 · F-642 · BH-model-504) — POST /audit/client-events. 계약 조각 client-audit.openapi.json 그대로.
 * 판정 순서: 400 본문(모양 · 사건 · 칸) → 403 사건 권한(지금 DB 계정 — 가드와 같은 권한 id) → 404 영역 · 버전(없음 · 볼 수 없음 — 존재를 드러내지 않음)
 * → 403 FORBIDDEN_SCOPE(볼 수는 있지만 편집 범위 밖) → 409 횟수 제한(기록 안 함) → 감사 한 줄(work · ok · sysCode = 영역 시스템).
 * 감사 글(act · target · why)은 서버가 clientAuditRow로 만든다 — 시스템 · 모델 이름은 DB 값(입력 이름은 받지 않는다 — 닫힌 스키마).
 */
export interface ClientAuditInput { event: ClientAuditEventName; areaId: string; ver: number; unsaved: number; keepWhy: string }
export interface ClientAuditOrigin { ip: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const err = (code: ErrorCode, message: string, field?: string, detail?: unknown) => new AppError(ERRORS[code].status, code, message, field, detail);
/** 조각 예시 문구 */
export const CLIENT_AUDIT_MSG = {
  event: '기록하지 않았습니다. 알 수 없는 사건입니다',
  areaRequired: '기록하지 않았습니다. 업무 영역이 없습니다',
  format: (label: string) => `기록하지 않았습니다. ${label} 형식이 맞지 않습니다`,
  forbidden: '모델을 편집할 수 있는 사람만 기록할 수 있습니다',
  scope: '이 업무 영역을 편집할 권한이 없습니다',
  notFound: '업무 영역을 찾을 수 없습니다',
  rate: '기록하지 않았습니다. 같은 기록 요청이 너무 잦습니다. 잠시 뒤 다시 하세요',
} as const;

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** 본문 해석 — 닫힌 스키마(모르는 칸 = 400 VALIDATION_MALFORMED) */
export function parseClientAuditEvent(v: unknown): ClientAuditInput {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw fail('VALIDATION_MALFORMED');
  const o = v as Record<string, unknown>;
  const allowed = ['event', 'areaId', 'ver', 'unsaved', 'keepWhy'];
  for (const k of Object.keys(o)) if (!allowed.includes(k)) throw fail('VALIDATION_MALFORMED', undefined, { field: k });
  if (typeof o.event !== 'string' || !Object.hasOwn(CLIENT_AUDIT_EVENTS, o.event)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.event, 'event');
  if (o.areaId === undefined || o.areaId === null || o.areaId === '') throw err('VALIDATION_REQUIRED_INPUT', CLIENT_AUDIT_MSG.areaRequired, 'areaId');
  if (typeof o.areaId !== 'string' || !UUID.test(o.areaId)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('업무 영역'), 'areaId');
  if (o.ver === undefined) throw err('VALIDATION_REQUIRED_INPUT', '기록하지 않았습니다. 모델 버전이 없습니다', 'ver');
  if (!isInt(o.ver, 1, 2_147_483_647)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('모델 버전'), 'ver');
  if (o.unsaved === undefined) throw err('VALIDATION_REQUIRED_INPUT', '기록하지 않았습니다. 편집 건수가 없습니다', 'unsaved');
  if (!isInt(o.unsaved, 0, 1_000_000)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('편집 건수'), 'unsaved');
  const keep = o.keepWhy;
  if (keep !== undefined && (typeof keep !== 'string' || keep.length > CLIENT_AUDIT_EVENT_MAX || keep.includes('\u0000'))) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('보관 못 한 이유'), 'keepWhy');
  return { event: o.event as ClientAuditEventName, areaId: o.areaId.toLowerCase(), ver: o.ver, unsaved: o.unsaved, keepWhy: typeof keep === 'string' ? keep : '' };
}

@Injectable()
export class ClientAuditService {
  constructor(@InjectDb() private readonly db: Db) {}

  async record(actor: Actor, raw: unknown, origin: ClientAuditOrigin): Promise<void> {
    const input = parseClientAuditEvent(raw);
    const perm = CLIENT_AUDIT_EVENTS[input.event].perm as PermId;
    const A = schema.areas, S = schema.systems, MV = schema.modelVersions, E = schema.auditEvents;
    await this.db.transaction(async (tx) => {
      // 같은 사람 · 같은 사건 횟수 판정을 줄 세운다(동시 요청이 함께 한도를 넘지 않게)
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`client-audit:${actor.id}:${input.event}`}, 0))`);
      const { ctx, users } = await loadRulesCtx(tx);
      const me = users.get(actor.id);
      if (!me || !canUser(baseCtx(), me, perm)) throw fail('FORBIDDEN_STALE_PERMISSION');
      const [area] = await tx.select({ id: A.id, name: A.name, sysCode: A.systemCode, sysName: S.name }).from(A).innerJoin(S, eq(S.code, A.systemCode))
        .where(and(eq(A.id, input.areaId), isNull(A.deletedAt)));
      if (!area || !canUser(ctx, me, 'model.view', { area: area.id })) throw err('NOT_FOUND', CLIENT_AUDIT_MSG.notFound);
      const [v] = await tx.select({ ver: MV.ver }).from(MV).where(and(eq(MV.areaId, area.id), eq(MV.ver, input.ver)));
      if (!v) throw err('NOT_FOUND', '모델 버전을 찾을 수 없습니다');
      if (!canUser(ctx, me, perm, { area: area.id })) throw err('FORBIDDEN_SCOPE', CLIENT_AUDIT_MSG.scope);
      const row = clientAuditRow(input.event, { sys: area.sysName, model: area.name, ver: input.ver, unsaved: input.unsaved, keepWhy: input.keepWhy });
      const since = new Date(Date.now() - CLIENT_AUDIT_RATE.perSec * 1000);
      const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(E)
        .where(and(eq(E.actorId, me.id), eq(E.act, row.act), gte(E.at, since)));
      if (Number(n) >= CLIENT_AUDIT_RATE.max) throw err('CONFLICT_STATE', CLIENT_AUDIT_MSG.rate, undefined, { reason: 'rate' });
      try {
        await insertAudit(tx, { actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'work', act: row.act, target: row.target, why: row.why, sysCode: area.sysCode, after: { event: input.event, area: area.id, ver: input.ver } });
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '기록' });
      }
    });
  }
}
