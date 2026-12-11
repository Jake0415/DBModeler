import { Injectable } from '@nestjs/common';
import { and, eq, gte, isNull, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import { CLIENT_AUDIT_EVENTS, CLIENT_AUDIT_EVENT_MAX, CLIENT_AUDIT_RATE, ERD_IMAGE_FORMATS, ERD_IMAGE_MODES, ERD_IMAGE_SCOPES, ERRORS, SYSTEM_CODE_RE, clientAuditRow, type Actor, type ClientAuditAnyEventName, type ClientAuditEventName, type ClientAuditRow, type ErdImageFormat, type ErdImageMode, type ErdImageScope, type ErrorCode } from '@neodb/domain';
import { canUser, type PermId, type RulesCtx } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';

/**
 * 클라이언트 사건 감사(T-P3-005 · F-642 · BH-model-504) — POST /audit/client-events. 계약 조각 client-audit.openapi.json 그대로.
 * 판정 순서: 400 본문(모양 · 사건 · 칸) → 403 사건 권한(지금 DB 계정 — 가드와 같은 권한 id) → 404 영역 · 버전(없음 · 볼 수 없음 — 존재를 드러내지 않음)
 * (import.template_download은 영역 대신 시스템 — 없음 · 삭제 보관 · 볼 수 없음이 모두 404)
 * → 403 FORBIDDEN_SCOPE(볼 수는 있지만 편집 범위 밖 · 담당 시스템 밖 모델러의 내보내기) → 409 횟수 제한(기록 안 함) → 감사 한 줄(work · ok · sysCode = 영역 시스템).
 * 감사 글(act · target · why)은 서버가 clientAuditRow로 만든다 — 시스템 · 모델 이름은 DB 값(입력 이름은 받지 않는다 — 닫힌 스키마).
 */
interface ClientAuditTarget { areaId: string; ver: number }
export type ClientAuditInput =
  | (ClientAuditTarget & { event: 'model.discard_leave'; unsaved: number; keepWhy: string })
  | (ClientAuditTarget & { event: 'model.erd_export'; scope: ErdImageScope; format: ErdImageFormat; mode: ErdImageMode })
  | { event: 'import.template_download'; system: string };
export interface ClientAuditOrigin { ip: string | null }
/** 감사 한 줄 — 글 · 시스템 코드 · after에 싣는 값(event 밖) */
interface EventRow { row: ClientAuditRow; sysCode: string; after: Record<string, string | number> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const err = (code: ErrorCode, message: string, field?: string, detail?: unknown) => new AppError(ERRORS[code].status, code, message, field, detail);
/** 조각 예시 문구 */
export const CLIENT_AUDIT_MSG = {
  event: '기록하지 않았습니다. 알 수 없는 사건입니다',
  areaRequired: '기록하지 않았습니다. 업무 영역이 없습니다',
  systemRequired: '기록하지 않았습니다. 시스템이 없습니다',
  format: (label: string) => `기록하지 않았습니다. ${label} 형식이 맞지 않습니다`,
  required: (label: string) => `기록하지 않았습니다. ${label} 없습니다`,
  /** 사건별 403 — 권한 없음 · 범위 밖(ERD는 화면 막음 문구와 같다 — BH-model-051 · 052) */
  forbidden: {
    'model.discard_leave': '모델을 편집할 수 있는 사람만 기록할 수 있습니다',
    'model.erd_export': 'ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다',
    'import.template_download': '사용 중인 계정만 양식을 내려받을 수 있습니다',
  } satisfies Record<ClientAuditAnyEventName, string>,
  scope: {
    'model.discard_leave': '이 업무 영역을 편집할 권한이 없습니다',
    'model.erd_export': '담당 시스템의 ERD만 내보낼 수 있습니다',
  } satisfies Record<ClientAuditEventName, string>,
  notFound: '업무 영역을 찾을 수 없습니다',
  systemNotFound: '시스템을 찾을 수 없습니다',
  rate: '기록하지 않았습니다. 같은 기록 요청이 너무 잦습니다. 잠시 뒤 다시 하세요',
} as const;

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** 사건마다 받는 칸(event 밖) */
const FIELDS: Record<ClientAuditAnyEventName, readonly string[]> = {
  'model.discard_leave': ['areaId', 'ver', 'unsaved', 'keepWhy'],
  'model.erd_export': ['areaId', 'ver', 'scope', 'format', 'mode'],
  'import.template_download': ['system'],
};
/** 정해진 값 가운데 하나 */
function pick<T extends string>(v: unknown, all: readonly T[], field: string, label: string, josaLabel: string): T {
  if (v === undefined || v === null || v === '') throw err('VALIDATION_REQUIRED_INPUT', CLIENT_AUDIT_MSG.required(josaLabel), field);
  if (typeof v !== 'string' || !(all as readonly string[]).includes(v)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format(label), field);
  return v as T;
}

/** 본문 해석 — 닫힌 스키마(모르는 칸 = 400 VALIDATION_MALFORMED) */
export function parseClientAuditEvent(v: unknown): ClientAuditInput {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw fail('VALIDATION_MALFORMED');
  const o = v as Record<string, unknown>;
  const known = typeof o.event === 'string' && Object.hasOwn(CLIENT_AUDIT_EVENTS, o.event) ? (o.event as ClientAuditAnyEventName) : null;
  // 닫힌 본문 — 사건마다 다른 칸. 모르는 사건이면 어느 사건에도 없는 칸만 먼저 거른다(그다음 사건 오류)
  const allowed = ['event', ...(known ? FIELDS[known] : Object.values(FIELDS).flat())];
  for (const k of Object.keys(o)) if (!allowed.includes(k)) throw fail('VALIDATION_MALFORMED', undefined, { field: k });
  if (!known) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.event, 'event');
  if (known === 'import.template_download') {
    if (o.system === undefined || o.system === null || o.system === '') throw err('VALIDATION_REQUIRED_INPUT', CLIENT_AUDIT_MSG.systemRequired, 'system');
    if (typeof o.system !== 'string' || !SYSTEM_CODE_RE.test(o.system)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('시스템 코드'), 'system');
    return { event: known, system: o.system };
  }
  if (o.areaId === undefined || o.areaId === null || o.areaId === '') throw err('VALIDATION_REQUIRED_INPUT', CLIENT_AUDIT_MSG.areaRequired, 'areaId');
  if (typeof o.areaId !== 'string' || !UUID.test(o.areaId)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('업무 영역'), 'areaId');
  if (o.ver === undefined) throw err('VALIDATION_REQUIRED_INPUT', '기록하지 않았습니다. 모델 버전이 없습니다', 'ver');
  if (!isInt(o.ver, 1, 2_147_483_647)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('모델 버전'), 'ver');
  const target = { areaId: o.areaId.toLowerCase(), ver: o.ver };
  if (known === 'model.erd_export')
    return {
      event: known, ...target,
      scope: pick(o.scope, ERD_IMAGE_SCOPES, 'scope', '범위', '범위가'),
      format: pick(o.format, ERD_IMAGE_FORMATS, 'format', '파일 형식', '파일 형식이'),
      mode: pick(o.mode, ERD_IMAGE_MODES, 'mode', '보기', '보기가'),
    };
  if (o.unsaved === undefined) throw err('VALIDATION_REQUIRED_INPUT', '기록하지 않았습니다. 편집 건수가 없습니다', 'unsaved');
  if (!isInt(o.unsaved, 0, 1_000_000)) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('편집 건수'), 'unsaved');
  const keep = o.keepWhy;
  if (keep !== undefined && (typeof keep !== 'string' || keep.length > CLIENT_AUDIT_EVENT_MAX || keep.includes('\u0000'))) throw err('VALIDATION_FORMAT', CLIENT_AUDIT_MSG.format('보관 못 한 이유'), 'keepWhy');
  return { event: known, ...target, unsaved: o.unsaved, keepWhy: typeof keep === 'string' ? keep : '' };
}

@Injectable()
export class ClientAuditService {
  constructor(@InjectDb() private readonly db: Db) {}

  async record(actor: Actor, raw: unknown, origin: ClientAuditOrigin): Promise<void> {
    const input = parseClientAuditEvent(raw);
    const perm = CLIENT_AUDIT_EVENTS[input.event].perm as PermId;
    const E = schema.auditEvents;
    await this.db.transaction(async (tx) => {
      // 같은 사람 · 같은 사건 횟수 판정을 줄 세운다(동시 요청이 함께 한도를 넘지 않게)
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`client-audit:${actor.id}:${input.event}`}, 0))`);
      const { ctx, users } = await loadRulesCtx(tx);
      const me = users.get(actor.id);
      if (!me || !canUser(baseCtx(), me, perm)) {
        // 가드는 사건 권한 가운데 하나만 봤다 — 세션 계정에도 없으면 403 FORBIDDEN, 있었는데 지금 없으면 그사이 회수된 것
        if (!canUser(baseCtx(), actor, perm)) throw err('FORBIDDEN', CLIENT_AUDIT_MSG.forbidden[input.event]);
        throw fail('FORBIDDEN_STALE_PERMISSION');
      }
      const { row, sysCode, after } = input.event === 'import.template_download' ? await this.systemEvent(tx, ctx, me, input) : await this.areaEvent(tx, ctx, me, perm, input);
      const since = new Date(Date.now() - CLIENT_AUDIT_RATE.perSec * 1000);
      const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(E)
        .where(and(eq(E.actorId, me.id), eq(E.act, row.act), sql`${E.after}->>'event' = ${input.event}`, gte(E.at, since))); // 산출물 API의 ‘내려받기 — ERD’는 세지 않는다(event 칸이 없다)
      if (Number(n) >= CLIENT_AUDIT_RATE.max) throw err('CONFLICT_STATE', CLIENT_AUDIT_MSG.rate, undefined, { reason: 'rate' });
      try {
        await insertAudit(tx, { actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'work', act: row.act, target: row.target, why: row.why, sysCode, after: { event: input.event, ...after } });
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '기록' });
      }
    });
  }

  /** 영역 · 버전이 대상인 사건 — 볼 수 없으면 404, 볼 수는 있지만 범위 밖이면 403 */
  private async areaEvent(tx: DbTx, ctx: RulesCtx, me: Actor, perm: PermId, input: Exclude<ClientAuditInput, { event: 'import.template_download' }>): Promise<EventRow> {
    const A = schema.areas, S = schema.systems, MV = schema.modelVersions;
    const [area] = await tx.select({ id: A.id, name: A.name, sysCode: A.systemCode, sysName: S.name }).from(A).innerJoin(S, eq(S.code, A.systemCode))
      .where(and(eq(A.id, input.areaId), isNull(A.deletedAt)));
    if (!area || !canUser(ctx, me, 'model.view', { area: area.id })) throw err('NOT_FOUND', CLIENT_AUDIT_MSG.notFound);
    const [v] = await tx.select({ ver: MV.ver }).from(MV).where(and(eq(MV.areaId, area.id), eq(MV.ver, input.ver)));
    if (!v) throw err('NOT_FOUND', '모델 버전을 찾을 수 없습니다');
    if (!canUser(ctx, me, perm, { area: area.id })) throw err('FORBIDDEN_SCOPE', CLIENT_AUDIT_MSG.scope[input.event]);
    const named = { sys: area.sysName, model: area.name };
    const at = { area: area.id, ver: input.ver };
    return input.event === 'model.erd_export'
      ? { row: clientAuditRow(input.event, { ...named, scope: input.scope, format: input.format, mode: input.mode }), sysCode: area.sysCode, after: { ...at, scope: input.scope, format: input.format, mode: input.mode } }
      : { row: clientAuditRow(input.event, { ...named, ver: input.ver, unsaved: input.unsaved, keepWhy: input.keepWhy }), sysCode: area.sysCode, after: at };
  }

  /** 시스템이 대상인 사건 — 없거나 삭제 보관 중이거나 볼 수 없으면 같은 404(있다는 것을 알리지 않는다) */
  private async systemEvent(tx: DbTx, ctx: RulesCtx, me: Actor, input: Extract<ClientAuditInput, { event: 'import.template_download' }>): Promise<EventRow> {
    const S = schema.systems;
    const [sys] = await tx.select({ code: S.code, name: S.name }).from(S).where(and(eq(S.code, input.system), isNull(S.deletedAt)));
    if (!sys || !canUser(ctx, me, 'model.view', { system: sys.code })) throw err('NOT_FOUND', CLIENT_AUDIT_MSG.systemNotFound);
    return { row: clientAuditRow(input.event, { system: sys.code, sys: sys.name }), sysCode: sys.code, after: { system: sys.code } };
  }
}
