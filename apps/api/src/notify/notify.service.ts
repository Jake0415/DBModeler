import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, sql, type SQL } from 'drizzle-orm';
import { schema } from '@neodb/db';
import {
  DEFAULT_NOTIFY_PREFS, NOTIFY_CHIPS, NOTIFY_LIMITS, SSE_LIMITS, checkNotifyPrefsBody, checkNotifyReadBody, isNotifyId, notifyChipKinds,
  type Actor, type ApprovalDoc, type NotifyChip, type NotifyPrefs,
} from '@neodb/domain';
import { canSeeNotifyTarget, canUser, type NotifyLiveArea, type NotifyTarget, type RulesCtx } from '@neodb/rules';
import { parseIfMatch } from '../approvals/approvals-input.js';
import { DOC_COLS, loadHist, loadRulesCtx, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { sendEventsSignal, type ChangedWhat } from './signal.js';

type Q = Pick<Db, 'select' | 'execute'>;
const N = schema.notifications, P = schema.notifyPrefs, D = schema.documents, A = schema.areas;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type Row = typeof N.$inferSelect;

export interface NotificationDto { id: string; kind: string; title: string; body: string; href: string; at: string; readAt: string | null }
export interface NotifyPrefsDto extends NotifyPrefs { rev: number }
export interface ReplayResult { unread: number; items: NotificationDto[]; /** 다시 보낼 것이 너무 많다 — 목록을 다시 읽어야 한다 */ more: boolean }

const toDto = (r: Row): NotificationDto => ({ id: String(r.id), kind: r.kind, title: r.title, body: r.body, href: r.href, at: r.createdAt.toISOString(), readAt: r.readAt?.toISOString() ?? null });
const badFormat = (field: string, label = '알림') => fail('VALIDATION_FORMAT', { label }, { field });
/** 보관 기간 안 — 정리 작업이 돌기 전이라도 30일이 지난 것은 없는 것으로 */
const fresh = (): SQL => sql`${N.createdAt} > now() - make_interval(days => ${NOTIFY_LIMITS.keepDays})`;
/** 한 번에 읽어 열람을 판정할 줄 수 */
const CHUNK = 200;

/** 목록 질의 — 칩 · 커서(앞 쪽 마지막 알림 id) · 건수 */
export function parseNotifyQuery(q: Record<string, unknown>): { chip: NotifyChip; cursor: number | null; limit: number } {
  const chip = q.chip ?? 'all';
  if (!NOTIFY_CHIPS.some((c) => c.chip === chip)) throw badFormat('chip', '칩');
  if (q.cursor !== undefined && !isNotifyId(q.cursor)) throw badFormat('cursor', '커서');
  const limit = q.limit === undefined ? 50 : typeof q.limit === 'string' && /^\d{1,3}$/.test(q.limit) ? Number(q.limit) : 0;
  if (limit < 1 || limit > 200) throw badFormat('limit', '건수');
  return { chip: chip as NotifyChip, cursor: q.cursor === undefined ? null : Number(q.cursor), limit };
}

/**
 * 열람 판정 한 벌 — 판정 입력(RulesCtx)은 한 번, 결재 문서는 나온 것만 읽어 둔다. 요청 · 신호 하나 동안만 쓴다(권한이 바뀌면 다음 것부터 새로).
 * 판정 = @neodb/rules canSeeNotifyTarget(보낼 때와 같은 함수 — 설계 §13.2).
 */
class Viewer {
  private readonly docs = new Map<string, ApprovalDoc | null>();
  private readonly areas = new Map<string, NotifyLiveArea | null>();
  private constructor(private readonly q: Q, readonly ctx: RulesCtx, private readonly users: ReadonlyMap<string, Actor>) {}

  static async load(q: Q): Promise<Viewer> {
    const { ctx, users } = await loadRulesCtx(q as Db);
    return new Viewer(q, ctx, users);
  }
  private async loadDocs(ids: readonly string[]): Promise<void> {
    const need = [...new Set(ids)].filter((id) => !this.docs.has(id));
    if (!need.length) return;
    const rows = (await this.q.select(DOC_COLS).from(D).where(inArray(D.id, need))) as DocRow[];
    const hist = await loadHist(this.q as Db, rows.map((r) => r.id));
    for (const id of need) this.docs.set(id, null);
    for (const r of rows) this.docs.set(r.id, toApprovalDoc(r, hist.get(r.id) ?? []));
  }
  async doc(id: string): Promise<ApprovalDoc | null> {
    await this.loadDocs([id]);
    return this.docs.get(id) ?? null;
  }
  /** 영역 대상 — 지금 살아 있는 영역의 지금 시스템(지워졌거나 없으면 live: null = 아무도 못 봄). 행에 저장된 system_code는 쓰지 않는다 */
  async area(id: string): Promise<NotifyTarget> {
    await this.loadAreas([id]);
    return { t: 'area', areaId: id, live: this.areas.get(id) ?? null };
  }
  private async loadAreas(ids: readonly string[]): Promise<void> {
    const need = [...new Set(ids)].filter((id) => !this.areas.has(id));
    for (const id of need) this.areas.set(id, null);
    const uuids = need.filter((id) => UUID.test(id)); // area_id 칸은 글자라 uuid가 아닐 수 있다 — 질의가 통째로 실패하지 않게
    if (!uuids.length) return;
    for (const a of await this.q.select({ id: A.id, systemCode: A.systemCode }).from(A).where(and(inArray(A.id, uuids), isNull(A.deletedAt)))) this.areas.set(a.id, { systemCode: a.systemCode });
  }
  can(userId: string, target: NotifyTarget): boolean { return canSeeNotifyTarget(this.ctx, this.users.get(userId), target); }
  /** 사전을 볼 수 있나 — 받는 사람 판정(org 대상: 멈춤 · 기한 지남 제외)과 dict.view를 함께 */
  canDict(userId: string): boolean {
    const u = this.users.get(userId);
    return !!u && canSeeNotifyTarget(this.ctx, u, { t: 'org' }) && canUser(this.ctx, u, 'dict.view');
  }
  /** 볼 수 있는 줄만 */
  async visible(rows: readonly Row[]): Promise<Row[]> {
    await this.loadDocs(rows.flatMap((r) => (r.docId ? [r.docId] : [])));
    await this.loadAreas(rows.flatMap((r) => (r.areaId ? [r.areaId] : [])));
    return rows.filter((r) => this.can(r.userId, r.targetKind === 'doc' ? { t: 'doc', doc: this.docs.get(r.docId!) ?? null }
      : r.targetKind === 'area' ? { t: 'area', areaId: r.areaId!, live: this.areas.get(r.areaId!) ?? null } : { t: r.targetKind }));
  }
}

/**
 * 알림(T-P3-702) — 목록 · 안 읽음 수 · 읽음 · 설정 + SSE가 쓰는 읽기. 계약 조각 notify.openapi.json.
 * 모든 질의는 user_id = 세션 사용자. 남의 id를 보내도 조용히 건너뛴다(있는지 드러내지 않음).
 */
@Injectable()
export class NotifyService {
  constructor(@InjectDb() private readonly db: Db) {}

  private async unreadOf(q: Q, v: Viewer, userId: string): Promise<number> {
    const rows = await q.select().from(N).where(and(eq(N.userId, userId), isNull(N.readAt), fresh()));
    return (await v.visible(rows)).length;
  }

  async list(me: Actor, raw: Record<string, unknown>): Promise<{ items: NotificationDto[]; nextCursor: string | null; unread: number }> {
    const q = parseNotifyQuery(raw);
    const kinds = notifyChipKinds(q.chip);
    const v = await Viewer.load(this.db);
    const got: Row[] = [];
    // 볼 수 없는 줄을 빼고 limit + 1줄이 찰 때까지 이어 읽는다 — 한 쪽이 비어 보이거나 빠지지 않게
    for (let before = q.cursor; got.length <= q.limit;) {
      const rows = await this.db.select().from(N)
        .where(and(eq(N.userId, me.id), fresh(), ...(kinds ? [inArray(N.kind, [...kinds])] : []), ...(before !== null ? [lt(N.id, before)] : [])))
        .orderBy(desc(N.id)).limit(CHUNK);
      got.push(...(await v.visible(rows)));
      if (rows.length < CHUNK) break;
      before = rows[rows.length - 1]!.id;
    }
    const page = got.slice(0, q.limit);
    return { items: page.map(toDto), nextCursor: got.length > q.limit ? String(page[page.length - 1]!.id) : null, unread: await this.unreadOf(this.db, v, me.id) };
  }

  /** 읽음 — 안 읽은 내 것 가운데 볼 수 있는 것만. 바뀐 것이 있으면 같은 사람의 모든 SSE 연결에 read(커밋될 때) */
  async markRead(me: Actor, raw: unknown): Promise<{ unread: number }> {
    const b = checkNotifyReadBody(raw);
    if (!b.ok) throw badFormat(b.field);
    const pick = 'ids' in b.value ? inArray(N.id, b.value.ids.map(Number)) : lte(N.id, Number(b.value.upTo));
    return this.db.transaction(async (tx) => {
      const v = await Viewer.load(tx);
      const seen = await v.visible(await tx.select().from(N).where(and(eq(N.userId, me.id), isNull(N.readAt), fresh(), pick)));
      if (seen.length) {
        const done = await tx.update(N).set({ readAt: sql`now()` }).where(and(eq(N.userId, me.id), isNull(N.readAt), inArray(N.id, seen.map((r) => r.id)))).returning({ id: N.id });
        if (done.length) await sendEventsSignal(tx, { t: 'read', userId: me.id });
      }
      return { unread: await this.unreadOf(tx, v, me.id) };
    });
  }

  /* ---------- 설정 ---------- */

  async getPrefs(me: Actor): Promise<NotifyPrefsDto> {
    const [r] = await this.db.select().from(P).where(eq(P.userId, me.id));
    return r ? prefsDto(r) : { rev: 0, appOff: [...DEFAULT_NOTIFY_PREFS.appOff], mailOff: [...DEFAULT_NOTIFY_PREFS.mailOff] };
  }

  async setPrefs(me: Actor, ifMatch: string | undefined, raw: unknown): Promise<NotifyPrefsDto> {
    const rev = parseIfMatch(ifMatch, 0);
    const b = checkNotifyPrefsBody(raw);
    if (!b.ok) throw badFormat(b.field, '알림 설정');
    const [r] = rev === 0
      ? await this.db.insert(P).values({ userId: me.id, ...b.value }).onConflictDoNothing({ target: P.userId }).returning()
      : await this.db.update(P).set({ ...b.value, rev: sql`${P.rev} + 1`, updatedAt: sql`now()` }).where(and(eq(P.userId, me.id), eq(P.rev, rev))).returning();
    if (!r) throw fail('CONFLICT_STALE_REVISION');
    return prefsDto(r);
  }

  /* ---------- SSE가 쓰는 읽기 ---------- */

  async unread(userId: string): Promise<number> {
    return this.unreadOf(this.db, await Viewer.load(this.db), userId);
  }

  /** 알림 하나 — 그 사람의 것이고 지금 볼 수 있을 때만(신호의 id를 믿지 않는다) */
  async one(userId: string, id: string): Promise<{ item: NotificationDto; unread: number } | null> {
    const [r] = await this.db.select().from(N).where(and(eq(N.id, Number(id)), eq(N.userId, userId), fresh()));
    if (!r) return null;
    const v = await Viewer.load(this.db);
    if (!(await v.visible([r])).length) return null;
    return { item: toDto(r), unread: await this.unreadOf(this.db, v, userId) };
  }

  /** 붙을 때 — 안 읽음 수 + 놓친 알림(after보다 큰 id, 오래된 것부터). 상한을 넘으면 more */
  async replay(userId: string, after: string | null): Promise<ReplayResult> {
    const v = await Viewer.load(this.db);
    const unread = await this.unreadOf(this.db, v, userId);
    if (after === null) return { unread, items: [], more: false };
    const rows = await v.visible(await this.db.select().from(N).where(and(eq(N.userId, userId), gt(N.id, Number(after)), fresh())).orderBy(asc(N.id)));
    return rows.length > SSE_LIMITS.replayMax ? { unread, items: [], more: true } : { unread, items: rows.map(toDto), more: false };
  }

  /** changed를 받을 사람 — 결재 문서는 볼 수 있는 사람, 작성 상태 · 모델 잠금은 그 영역의 model.view */
  async whoSees(what: ChangedWhat, id: string, userIds: readonly string[]): Promise<string[]> {
    const v = await Viewer.load(this.db);
    // 사전 바뀜(F-1159) — 사전을 볼 수 있는(dict.view) 지금 쓸 수 있는 사람. 결재 문서 열람과는 상관없다(내용 없이 종류만 가므로)
    if (what === 'dict') return userIds.filter((u) => v.canDict(u));
    const target: NotifyTarget = what === 'approvals' ? { t: 'doc', doc: await v.doc(id) } : await v.area(id);
    return userIds.filter((u) => v.can(u, target));
  }
}

const prefsDto = (r: typeof P.$inferSelect): NotifyPrefsDto => ({ rev: Number(r.rev), appOff: r.appOff as NotifyPrefs['appOff'], mailOff: r.mailOff as NotifyPrefs['mailOff'] });
