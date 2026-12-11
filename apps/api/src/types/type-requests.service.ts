import { Injectable } from '@nestjs/common';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { nextTypeRequestId, schema, type DbTx } from '@neodb/db';
import { TYPE_REQUEST_ID_RE, checkTypeRequestBody, checkTypeWhyBody, type Actor } from '@neodb/domain';
import { canUser, typeRequestDenyCode, typeRequestHandleDenyCode, typeRequestNotices, typeResultNotice, type RulesCtx } from '@neodb/rules';
import { parseIfMatch } from '../approvals/approvals-input.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { assertCan, badFormat, conflict, notFound, parsed, record, stale, viewer, writer } from './types.base.js';
import { R, closeRequest, lockRequest, requestDto, type RequestRow, type TypeRequestDto } from './type-requests.sql.js';
import { auditType, lockTypeRules, notifyRequest, type Q, type WriteOrigin } from './types.sql.js';

const SYS = schema.systems;
const LIST_MAX = 200;
const target = (r: Pick<RequestRow, 'id' | 'phys'>) => `${r.id} · ${r.phys}`;

/** 타입 추가 요청(T-P3-402) — 모델러가 보내고 그 시스템의 담당 DA가 등록(typesCreate의 requestId) · 거절, 요청자가 회수. 알림 · 감사는 같은 트랜잭션 */
@Injectable()
export class TypeRequestsService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** type.add는 모두, 그 밖은 자기 것(rules typeRequestVisible과 같은 기준 — 최근 200건까지, 수는 전체) */
  async list(actor: Actor): Promise<{ items: TypeRequestDto[]; open: number; total: number }> {
    return this.db.transaction(async (tx) => {
      const { ctx, me } = await viewer(tx, actor);
      const mine = canUser(ctx, me, 'type.add') ? undefined : eq(R.by, me.id);
      const [n] = await tx.select({ total: sql<number>`count(*)::int`, open: sql<number>`(count(*) filter (where ${R.state} = 'open'))::int` }).from(R).where(mine);
      const rows = await tx.select({ r: R, name: SYS.name }).from(R).innerJoin(SYS, eq(SYS.code, R.systemCode)).where(mine).orderBy(desc(R.at), desc(R.id)).limit(LIST_MAX);
      return { items: rows.map((x) => requestDto(ctx, me, x.r, x.name)), open: n!.open, total: n!.total };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  /** 멱등 키를 차지 · 재생하기 전의 범위 검사(@IdempotencyScope) */
  async assertCreateScope(actor: Actor, raw: unknown): Promise<void> {
    const c = checkTypeRequestBody(raw);
    if (!c.ok) return; // 형식 오류는 처리기가 400으로
    const { ctx, me } = await viewer(this.db, actor);
    this.canAsk(ctx, me, actor, c.value.system);
  }
  private canAsk(ctx: RulesCtx, me: Actor, actor: Actor, system: string): void {
    assertCan((u) => typeRequestDenyCode(ctx, u, system), me, actor, '타입 추가를 요청', '모델러');
  }

  async create(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<TypeRequestDto> {
    const b = parsed(raw, checkTypeRequestBody(raw), ['system', 'phys', 'why']);
    return this.db.transaction(async (tx) => {
      const { ctx, me } = await writer(tx, actor, origin);
      this.canAsk(ctx, me, actor, b.system);
      const [sys] = await tx.select({ name: SYS.name }).from(SYS).where(and(eq(SYS.code, b.system), isNull(SYS.deletedAt)));
      if (!sys) throw badFormat('system', '없는 시스템입니다');
      const [r] = await tx.insert(R).values({
        id: await nextTypeRequestId(tx, new Date(Date.now() + 9 * 3600_000).getUTCFullYear()), systemCode: b.system, phys: b.phys, place: b.where, why: b.why, by: me.id, byName: me.name,
      }).returning();
      await auditType(tx, me, origin, { act: '데이터 타입 — 추가 요청', target: target(r!), why: b.why, sysCode: b.system });
      await notifyRequest(tx, ctx, r!, typeRequestNotices(ctx, { ...r!, system: r!.systemCode }, sys.name));
      return requestDto(ctx, me, r!, sys.name);
    });
  }

  /** 거절 — 변경 기록(reject — 판은 그대로) · 감사 · 요청자 알림 */
  async reject(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<TypeRequestDto> {
    const rev = parseIfMatch(ifMatch), { why } = parsed(raw, checkTypeWhyBody(raw), ['why']);
    return this.db.transaction(async (tx) => {
      // 타입 저장과 같은 순서(타입 규칙 잠금 → 실행자 → 요청 행) — 변경 기록이 이 잠금을 쓴다
      await lockTypeRules(tx);
      const { ctx, me } = await writer(tx, actor, origin);
      const r = await this.open(tx, id, rev, (x) => assertCan((u) => typeRequestHandleDenyCode(ctx, u, x.systemCode), me, actor, '요청을 처리'));
      const done = await closeRequest(tx, r, me, { state: 'rejected', rejectWhy: why });
      await record(tx, me, origin, { act: 'reject', abs: [], system: r.systemCode, target: target(r), why });
      const name = await this.sysName(tx, r.systemCode);
      await notifyRequest(tx, ctx, done, [typeResultNotice({ ...done, system: done.systemCode }, { why }, name)]);
      return requestDto(ctx, me, done, name);
    });
  }

  async withdraw(actor: Actor, id: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<TypeRequestDto> {
    const rev = this.revOf(ifMatch);
    return this.db.transaction(async (tx) => {
      const { ctx, me } = await writer(tx, actor, origin);
      if (!canUser(ctx, me, 'type.request')) throw fail('FORBIDDEN_STALE_PERMISSION');
      // 남의 요청은 없는 것과 같다
      const r = await this.open(tx, id, rev, (x) => { if (x.by !== me.id) throw notFound(); });
      const done = await closeRequest(tx, r, me, { state: 'withdrawn' });
      await auditType(tx, me, origin, { act: '데이터 타입 — 요청 회수', target: target(r), why: '', sysCode: r.systemCode });
      return requestDto(ctx, me, done, await this.sysName(tx, r.systemCode));
    });
  }

  /** 잠근 대기 요청 — 404 → 권한 → rev → 상태 */
  private async open(tx: DbTx, id: string, rev: number, allow: (r: RequestRow) => void): Promise<RequestRow> {
    const r = TYPE_REQUEST_ID_RE.test(id) ? await lockRequest(tx, id) : undefined;
    if (!r) throw notFound();
    allow(r);
    if (r.rev !== rev) throw stale(r.rev);
    if (r.state !== 'open') throw conflict('request_closed');
    return r;
  }
  private async sysName(q: Q, code: string): Promise<string> {
    const [s] = await q.select({ name: SYS.name }).from(SYS).where(eq(SYS.code, code));
    return s!.name;
  }
  /** 회수의 If-Match — 계약에 VALIDATION_FORMAT이 없어 꼴이 틀리면 VALIDATION_MALFORMED */
  private revOf(ifMatch: string | undefined): number {
    if (!ifMatch?.trim()) return parseIfMatch(ifMatch);
    try { return parseIfMatch(ifMatch); } catch { throw fail('VALIDATION_MALFORMED'); }
  }
}
