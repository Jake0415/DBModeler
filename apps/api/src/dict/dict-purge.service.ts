import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, checkDictPurgeBody, dictPurgeAudit, type Actor, type DictKind, type DictPurgeBlock } from '@neodb/domain';
import { canUser, dictRefText, dictLifeOf, purgeBlock, rediagTargets, type DictRefCounts } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { putOutbox } from '../common/outbox.js';
import { docsVisibleTo, loadRulesCtx } from '../approvals/approvals.sql.js';
import { DICT_TABLES, lockApply } from '../approvals/apply.sql.js';
import { freshMe, freshWriter, type WriteOrigin } from '../dict-batch/dict-batch.sql.js';
import { deleteDocOf } from './dict-life.js';
import { countRefs, termImpact } from './dict-refs.sql.js';
import { readLinked } from './dict-related.sql.js';
import { rediagOutboxes } from './rediag-events.js';
import { badInput, encodePos, parseIfMatchInt, parsePage } from './page-input.js';

const PL = schema.purgeLog, R = schema.itemReservations, D = schema.documents, DG = schema.itemDiags;
type Q = Db | DbTx;
export interface PurgeBlockDto { reason: DictPurgeBlock; refs: DictRefCounts | null; text: string }

/**
 * 영구 삭제(T-P3-202b · MD-24 · FB-4) — 삭제 보관 항목만, DA만(dict.purge — 가드 + 지금 DB로 재검사).
 * 잠금 순서는 결재 반영(apply.sql lockApply 머리)과 같다: 실행자 행 → 권고 잠금(새 번호 채번 — 지운 번호를 영구 삭제 로그로 옮기는 사이 끼지 않게) → 사전 행 FOR UPDATE → 참조 세기 → 지우기.
 */
@Injectable()
export class DictPurgeService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async check(actor: Actor, kind: DictKind, id: string) {
    this.guard(actor);
    await freshMe(this.db, actor, ['dict.purge']);
    const t = DICT_TABLES[kind];
    const [row] = await this.db.select({ name: t.name, ver: t.ver, status: t.status }).from(t).where(eq(t.id, id));
    if (!row) throw fail('NOT_FOUND');
    const doc = await deleteDocOf(this.db, kind, id);
    const { block } = await this.blockOf(this.db, kind, id, row, doc);
    const impact = kind === 'term' || kind === 'entity-term' ? await termImpact(this.db, kind, id, row.name) : null;
    return { name: row.name, ver: row.ver, block, impact, doc: await this.docRef(actor.id, doc) };
  }

  async purge(actor: Actor, kind: DictKind, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin) {
    this.guard(actor);
    const ver = parseIfMatchInt(ifMatch);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw fail('VALIDATION_MALFORMED');
    const body = checkDictPurgeBody(raw);
    if (!body.ok) throw badInput(body.field);
    const { confirmName, why } = body.value;
    const entry = await this.db.transaction(async (tx) => {
      const { me } = await freshWriter(tx, actor, origin, ['dict.purge']);
      await lockApply(tx, [`dict.org_id:${kind}`]);
      const t = DICT_TABLES[kind];
      const [row] = await tx.select({ name: t.name, ver: t.ver, status: t.status }).from(t).where(eq(t.id, id)).for('update');
      if (!row) throw fail('NOT_FOUND');
      if (row.ver !== ver) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { ver: row.ver } });
      const doc = await deleteDocOf(tx, kind, id);
      const { block } = await this.blockOf(tx, kind, id, row, doc);
      if (block) throw fail('CONFLICT_STATE', { action: '항목을 영구 삭제' }, { detail: block });
      if (confirmName !== row.name) throw badInput('confirmName', '이름 확인');
      // 지운 뒤에는 이어진 항목을 찾을 수 없으므로 먼저 모두 읽는다(outbox에는 나눠 넣는다)
      const rediag = rediagTargets([{ kind, id }], await readLinked(tx, { kind, id }));
      await tx.delete(DG).where(and(eq(DG.kind, kind), eq(DG.itemId, id)));
      await tx.delete(t).where(eq(t.id, id));
      const [log] = await tx.insert(PL).values({ kind, itemId: id, name: row.name, ver: row.ver, who: me.id, whoName: me.name, why, docId: doc }).returning();
      try {
        await insertAudit(tx, { ...dictPurgeAudit({ kind, id, name: row.name, ver: row.ver, why, docId: doc }), actor: { id: me.id, name: me.name }, ip: origin.ip });
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '영구 삭제' });
      }
      for (const e of rediagOutboxes(`dict.purged:${kind}:${id}`, rediag)) await putOutbox(tx, e);
      return log!;
    });
    return this.entryDto(entry, await docsVisibleTo(this.db, actor.id, [entry.docId]));
  }

  /** 영구 삭제 로그 — 최근 순. dict.purge 또는 audit.view */
  async log(actor: Actor, query: Record<string, unknown>) {
    const pids = ['dict.purge', 'audit.view'] as const;
    if (!pids.some((p) => canUser(baseCtx(), actor, p))) throw fail('FORBIDDEN', { roles: 'DA · Admin · 기관 담당자 · 감리', action: '영구 삭제 로그를 조회' });
    const me = (await loadRulesCtx(this.db)).users.get(actor.id);
    if (!me || !pids.some((p) => canUser(baseCtx(), me, p))) throw fail('FORBIDDEN_STALE_PERMISSION');
    const { limit, pos } = parsePage(query);
    // 로그 번호 내림차순 = 최근 순(추가만 하는 표)
    const rows = await this.db.select().from(PL).where(pos === null ? undefined : lt(PL.id, pos)).orderBy(desc(PL.id)).limit(limit + 1);
    const page = rows.slice(0, limit);
    const [n] = await this.db.select({ n: sql<number>`count(*)::int` }).from(PL);
    const seen = await docsVisibleTo(this.db, actor.id, page.map((r) => r.docId));
    return { items: page.map((r) => this.entryDto(r, seen)), nextCursor: rows.length > limit ? encodePos(page[page.length - 1]!.id) : null, total: n!.n };
  }

  /** 막는 이유 — 참조는 상태 · 진행 중 신청으로 막히지 않을 때만 센다(모델 원본을 읽는 비싼 일) */
  private async blockOf(q: Q, kind: DictKind, id: string, row: { name: string; status: 'active' | 'retired' }, doc: string | null): Promise<{ block: PurgeBlockDto | null }> {
    const none: DictRefCounts = { models: 0, terms: 0, domains: 0, codes: 0, archived: 0 };
    const life = dictLifeOf(row.status, doc !== null);
    const [p] = await q.select({ id: R.docId }).from(R).innerJoin(D, eq(D.id, R.docId)).where(and(eq(R.res, 'edit'), eq(R.kind, kind), eq(R.itemId, id), inArray(D.step, [...APPR_REVIEW_STEPS]))).limit(1);
    const early = purgeBlock({ kind, life, pending: !!p, refs: none });
    if (early) return { block: { reason: early, refs: null, text: '' } };
    const refs = await countRefs(q, kind, id, row.name);
    const reason = purgeBlock({ kind, life, pending: false, refs });
    return { block: reason ? { reason, refs, text: dictRefText(refs) } : null };
  }

  private guard(actor: Actor): void {
    if (!canUser(baseCtx(), actor, 'dict.purge')) throw fail('FORBIDDEN', { roles: 'DA', action: '항목을 영구 삭제' });
  }
  private async docRef(viewer: string, doc: string | null) {
    return doc === null ? null : { id: doc, visible: (await docsVisibleTo(this.db, viewer, [doc])).get(doc) === true };
  }
  private entryDto(r: typeof PL.$inferSelect, seen: ReadonlyMap<string, boolean>) {
    return {
      id: String(r.id), at: r.at.toISOString(), kind: r.kind, itemId: r.itemId, name: r.name, who: { id: r.who, name: r.whoName }, why: r.why,
      doc: r.docId === null ? null : { id: r.docId, visible: seen.get(r.docId) === true },
    };
  }
}
