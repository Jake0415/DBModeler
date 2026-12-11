import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { insertAudit, publishDict, readPublishState, readUnpublished, schema, writeNotifications } from '@neodb/db';
import { checkDictPublishBody, DICT_PUBLISH_ACT, dictPublishRowName, type Actor, type NotifyPrefs } from '@neodb/domain';
import { canUser, dictPublishedNotices, finishNotices, publishSummary, publishTargetHash } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { docsVisibleTo } from '../approvals/approvals.sql.js';
import { freshWriter, type WriteOrigin } from '../dict-batch/dict-batch.sql.js';
import { badInput, encodePos, parseIfMatchInt, parsePage, parseRound } from '../dict/page-input.js';

const P = schema.publications, PI = schema.publicationItems, DI = schema.docItems, D = schema.documents, NP = schema.notifyPrefs;

const dto = (p: typeof P.$inferSelect) => ({
  round: p.round, at: p.at.toISOString(), by: { id: p.by, name: p.byName }, why: p.why, changes: p.changes, items: p.items, adds: p.adds, chgs: p.chgs, rets: p.rets,
});

/**
 * 공표 차수(T-P3-202b · FB-6) — 조회는 dict.view, 공표는 dict.publish(가드 + 트랜잭션 안에서 지금 DB로 재검사).
 * 공표 한 번 = 한 트랜잭션: 실행자 재검사 → @neodb/db publishDict(공표끼리 자문 잠금 · 차수 · 대상 확인 · 저장 · 제정차수) → 감사 → 모두에게 알림. 되돌리기 없음.
 */
@Injectable()
export class PublicationsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async state(actor: Actor) {
    this.view(actor);
    // 차수와 대상을 같은 스냅샷에서 — 그사이 공표가 끼면 옛 차수에 빈 대상이 짝지어진다
    const [s, rows] = await this.db.transaction(async (tx) => [await readPublishState(tx), await readUnpublished(tx)] as const, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    return { round: s.round, at: s.at, by: s.by === null ? null : { id: s.by, name: s.byName }, why: s.why, pending: { targetHash: publishTargetHash(rows), ...publishSummary(rows) } };
  }

  async list(actor: Actor, query: Record<string, unknown>) {
    this.view(actor);
    const { limit, pos } = parsePage(query);
    const rows = await this.db.select().from(P).where(pos === null ? undefined : lt(P.round, pos)).orderBy(desc(P.round)).limit(limit + 1);
    const page = rows.slice(0, limit);
    return { items: page.map(dto), nextCursor: rows.length > limit ? encodePos(page[page.length - 1]!.round) : null };
  }

  /** 차수 하나 — 실린 변경은 공표 때 고정되어 있어 건너뛸 줄 수로 쪽을 나눠도 흔들리지 않는다 */
  async get(actor: Actor, rawRound: string, query: Record<string, unknown>) {
    this.view(actor);
    const round = parseRound(rawRound, 'round');
    const { limit, pos } = parsePage(query);
    const offset = pos ?? 0;
    const [p] = await this.db.select().from(P).where(eq(P.round, round));
    if (!p) throw fail('NOT_FOUND');
    const rows = await this.db.select({ docId: PI.docId, itemKey: PI.itemKey, kind: PI.kind, itemId: PI.itemId, name: PI.name, act: PI.act }).from(PI)
      .innerJoin(DI, and(eq(DI.docId, PI.docId), eq(DI.key, PI.itemKey))).innerJoin(D, eq(D.id, PI.docId))
      .where(eq(PI.round, round)).orderBy(desc(D.doneAt), desc(PI.docId), desc(DI.seq)).limit(limit + 1).offset(offset);
    const page = rows.slice(0, limit);
    const seen = await docsVisibleTo(this.db, actor.id, page.map((x) => x.docId));
    return { ...dto(p), changeItems: page.map((x) => ({ ...x, docVisible: seen.get(x.docId) === true })), nextCursor: rows.length > limit ? encodePos(offset + limit) : null };
  }

  async create(actor: Actor, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin) {
    if (!canUser(baseCtx(), actor, 'dict.publish')) throw fail('FORBIDDEN', { roles: 'DA', action: '공표' });
    const expectRound = parseIfMatchInt(ifMatch);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw fail('VALIDATION_MALFORMED');
    const body = checkDictPublishBody(raw);
    if (!body.ok) throw badInput(body.field);
    const { why, targetHash } = body.value;
    const out = await this.db.transaction(async (tx) => {
      const { rctx, me } = await freshWriter(tx, actor, origin, ['dict.publish']);
      const r = await publishDict(tx, { by: me.id, byName: me.name, why, expectRound, expectHash: targetHash, hashOf: publishTargetHash, summaryOf: publishSummary });
      if (!r.ok) return r;
      try {
        await insertAudit(tx, {
          actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'work', act: DICT_PUBLISH_ACT, target: dictPublishRowName(r.round), why, sysCode: null,
          before: { round: expectRound }, after: { round: r.round, ...r.summary },
        });
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '공표' });
      }
      const drafts = dictPublishedNotices(rctx, r.round, why, me.id);
      const to = [...new Set(drafts.flatMap((d) => d.to))];
      const prefs = to.length ? await tx.select({ id: NP.userId, appOff: NP.appOff, mailOff: NP.mailOff }).from(NP).where(inArray(NP.userId, to)) : [];
      await writeNotifications(tx, finishNotices(rctx, drafts, `publish:${r.round}`, new Map(prefs.map((p) => [p.id, { appOff: p.appOff as NotifyPrefs['appOff'], mailOff: p.mailOff as NotifyPrefs['mailOff'] }]))));
      return { ...r, by: { id: me.id, name: me.name } };
    });
    if (out.ok) return { round: out.round, at: out.at, by: out.by, why, ...out.summary };
    if (out.reason === 'empty') throw fail('CONFLICT_STATE', { action: '공표' }, { detail: { reason: 'empty' } });
    throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { reason: out.reason, state: await this.state(actor) } });
  }

  private view(actor: Actor): void {
    if (!canUser(baseCtx(), actor, 'dict.view')) throw fail('FORBIDDEN', { roles: '로그인한 사용자', action: '공표 차수를 조회' });
  }
}
