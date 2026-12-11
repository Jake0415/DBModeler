import { Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  CAND_STATES, checkCandGuideBody, checkCandLinkBody, checkCandRegisterBody, checkCandWhyBody, parseCandListQuery, type Actor, type AuditValues, type CandPlaceInput, type CandRegisterItem, type CandState,
} from '@neodb/domain';
import { candDecideNotices, candLinkable, candNameKey, candNewPlaces, candRegisterNotices, candRequesters, candTransition, canUser, canUserSeeDoc, type CandAct, type PermId, type RulesCtx } from '@neodb/rules';
import { decodeCursor, encodeCursor, parseIfMatch } from '../approvals/approvals-input.js';
import { docsVisibleTo, loadDoc, loadHist, loadRulesCtx, toApprovalDoc } from '../approvals/approvals.sql.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import {
  auditCand, C, candDetail, candDtos, liveStandard, loadCand, loadCands, loadHeads, lockCands, notifyCand, PL, placeBys, requestItemName, standardOf, type CandidateDetailDto, type CandidateDto, type CandRow, type Q, type WriteOrigin,
} from './candidates.sql.js';

const A = schema.areas, U = schema.users, I = schema.docItems;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NUL = String.fromCharCode(0);
const badFormat = (field: string) => fail('VALIDATION_FORMAT', { label: '요청' }, { field });
const stale = () => fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
const conflict = (reason: 'state' | 'doc' | 'standard', state: CandState) => fail('CONFLICT_STATE', { action: '후보를 처리' }, { detail: { reason, state } });

type Check<T> = { ok: true; value: T } | { ok: false; field: string };
/** 본문 해석 — 형식 오류 · NUL(저장할 수 없는 글자)은 400 VALIDATION_FORMAT */
function parsed<T>(c: Check<T>): T {
  if (!c.ok) throw badFormat(c.field);
  const walk = (v: unknown, field: string): void => {
    if (typeof v === 'string') { if (v.includes(NUL)) throw badFormat(field); } else if (Array.isArray(v)) v.forEach((x) => walk(x, field)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(c.value, 'items');
  return c.value;
}
/** 등록 본문 — 영역 id는 소문자로(DB uuid 글자와 같게), 정규화하면 빈 이름은 400 */
function parseRegister(raw: unknown): CandRegisterItem[] {
  const { items } = parsed(checkCandRegisterBody(raw));
  if (items.some((x) => !candNameKey(x.name))) throw badFormat('name');
  return items.map((x) => ({ ...x, places: x.places.map((p) => ({ ...p, areaId: p.areaId.toLowerCase() })) }));
}

export interface CandidatePageDto { items: CandidateDto[]; nextCursor: string | null; total: number; counts: Record<CandState | 'all', number> }
export interface CandRegisteredDto { items: Array<{ candidate: CandidateDto; created: boolean; reopened: boolean; added: number }> }
export interface CandidateDecidedDto { candidate: CandidateDetailDto; notified: number }
/** 처리 하나의 결과 — 바꿀 칸 · 감사 · 알릴 내용(null = 알림 없음) */
interface Decision { act: CandAct; audit: 'link' | 'rejected' | 'guided' | 'reopen'; set: Partial<typeof C.$inferInsert>; why: string; after: AuditValues; notice: Parameters<typeof candDecideNotices>[1] | null }
interface Scene { tx: DbTx; ctx: RulesCtx; me: Actor; cand: CandRow }

/**
 * 후보 큐(T-P3-202a · MD-42 · 43) — 계약 조각 candidates.openapi.json. 상태는 저장하지 않고 계산한다(candidates.sql.ts).
 * 쓰기 순서: 후보 행 잠금 → 실행자 재검사(지금 DB의 계정) → 판정(rev → 상태 → 대상) → 후보 · 감사 · 알림을 한 트랜잭션에.
 */
@Injectable()
export class CandidatesService {
  constructor(@InjectDb() private readonly db: Db) {}

  /* ---------- 공통 ---------- */

  /** 읽기 — 한 스냅샷에서 */
  private read<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
    return this.db.transaction(fn, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }
  private async viewer(q: Q, actor: Actor): Promise<{ ctx: RulesCtx; me: Actor }> {
    const { ctx, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    if (!me || !canUser(ctx, me, 'dict.view')) throw stale();
    return { ctx, me };
  }
  /** 실행 직전 재검사 — 사용자 행을 FOR SHARE로 잡은 뒤 다시 읽는다. 세션 rev가 다르면 401, 권한을 잃었으면(임시 비밀번호 막음 포함) 403 */
  private async writer(tx: DbTx, actor: Actor, origin: WriteOrigin, pid: PermId): Promise<{ ctx: RulesCtx; me: Actor }> {
    await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
    const { ctx, users } = await loadRulesCtx(tx);
    const me = users.get(actor.id);
    if (!me || origin.rev === null || me.sessRev !== origin.rev) throw stale();
    if (!canUser(ctx, me, pid)) throw fail('FORBIDDEN_STALE_PERMISSION');
    return { ctx, me };
  }

  /* ---------- 조회 ---------- */

  async list(actor: Actor, raw: Record<string, unknown>): Promise<CandidatePageDto> {
    const query = parsed(parseCandListQuery(raw));
    const after = query.cursor === null ? null : decodeCursor(query.cursor);
    const area = query.area?.toLowerCase() ?? null;
    return this.read(async (tx) => {
      const { ctx, me } = await this.viewer(tx, actor);
      if (area) await this.assertAreas(tx, ctx, me, [area], 'model.view', '목록을 조회');
      const heads = await loadHeads(tx, area);
      const counts = Object.fromEntries([['all', heads.length], ...CAND_STATES.map((s) => [s, 0])]) as CandidatePageDto['counts'];
      for (const h of heads) counts[h.state] += 1;
      const hits = query.state === 'all' ? heads : heads.filter((h) => h.state === query.state);
      const rest = after ? hits.filter((h) => h.at > after.at || (h.at === after.at && h.id > after.id)) : hits;
      const page = rest.slice(0, query.limit), last = page.at(-1);
      const rows = page.length ? new Map((await loadCands(tx, inArray(C.id, page.map((h) => h.id)))).map((r) => [r.id, r])) : new Map<string, CandRow>();
      return {
        items: await candDtos(tx, ctx, me, page.map((h) => rows.get(h.id)!), area),
        nextCursor: last && rest.length > page.length ? encodeCursor(last.at, last.id) : null, total: hits.length, counts,
      };
    });
  }

  async get(actor: Actor, id: string): Promise<CandidateDetailDto> {
    if (!UUID.test(id)) throw badFormat('id');
    return this.read(async (tx) => {
      const { ctx, me } = await this.viewer(tx, actor);
      const cand = await loadCand(tx, id);
      if (!cand) throw fail('NOT_FOUND');
      return candDetail(tx, ctx, me, cand);
    });
  }

  /** 업무 영역마다 살아 있고 권한 범위 안인가 — 없는 영역도 범위 밖과 같은 403(존재를 드러내지 않는다) */
  private async assertAreas(q: Q, ctx: RulesCtx, me: Actor, areaIds: readonly string[], pid: PermId, action: string, lock = false): Promise<void> {
    if (!areaIds.length) return;
    const sel = q.select({ id: A.id }).from(A).where(and(inArray(A.id, [...areaIds]), isNull(A.deletedAt))).orderBy(asc(A.id));
    const live = new Set((lock ? await sel.for('key share') : await sel).map((a) => a.id));
    if (areaIds.some((a) => !live.has(a) || !canUser(ctx, me, pid, { area: a }))) throw fail('FORBIDDEN_SCOPE', { action });
  }

  /* ---------- 등록 ---------- */

  /** 멱등 키를 차지 · 재생하기 전의 범위 검사(@IdempotencyScope) — 담당을 잃은 사람에게 저장된 응답을 다시 주지 않는다 */
  async assertRegisterScope(actor: Actor, raw: unknown): Promise<void> {
    const { ctx, users } = await loadRulesCtx(this.db);
    const me = users.get(actor.id);
    if (!me || !canUser(ctx, me, 'dict.request')) throw fail('FORBIDDEN_STALE_PERMISSION');
    let items: CandRegisterItem[];
    try { items = parseRegister(raw); } catch { return; } // 형식 오류는 처리기가 400으로
    await this.assertAreas(this.db, ctx, me, areasOf(items), 'model.edit', '후보를 등록');
  }

  /** 멱등 재생 본문 — 저장된 신청 번호(doc)를 지금 열람 권한으로 다시 가린다(TP3202a-01). 그 밖의 칸은 열람 범위와 상관없는 기관 공통 값이다 */
  async replayRegistered(actor: Actor, body: unknown): Promise<CandRegisteredDto> {
    const r = body as CandRegisteredDto;
    const visible = await docsVisibleTo(this.db, actor.id, r.items.map((x) => x.candidate.doc?.id));
    const mask = (c: CandidateDto): CandidateDto => (c.doc?.id && !visible.get(c.doc.id) ? { ...c, doc: { id: null, visible: false } } : c);
    return { items: r.items.map((x) => ({ ...x, candidate: mask(x.candidate) })) };
  }

  async register(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<CandRegisteredDto> {
    const items = parseRegister(raw);
    // 같은 (종류, 이름)끼리 묶고 한 순서로 — 동시 등록이 서로 반대 순서로 잠그지 않게
    const groups = new Map<string, { kind: CandRegisterItem['kind']; nameKey: string; at: number[] }>();
    items.forEach((x, i) => {
      const nameKey = candNameKey(x.name), k = JSON.stringify([x.kind, nameKey]);
      const g = groups.get(k) ?? { kind: x.kind, nameKey, at: [] };
      g.at.push(i);
      groups.set(k, g);
    });
    const ordered = [...groups.values()].sort((a, b) => (a.kind === b.kind ? Buffer.compare(Buffer.from(a.nameKey), Buffer.from(b.nameKey)) : a.kind < b.kind ? -1 : 1));
    return this.db.transaction(async (tx) => {
      const locked: Array<(typeof ordered)[number] & { id: string; created: boolean }> = [];
      for (const g of ordered) {
        const first = items[g.at[0]!]!;
        // 있으면 그 행을 잠그기만 한다(값은 그대로) — xmax = 0이면 새로 넣은 행
        const [r] = await tx.insert(C).values({ kind: g.kind, name: first.name, nameKey: g.nameKey, abbr: first.abbr, why: first.why, createdBy: actor.id })
          .onConflictDoUpdate({ target: [C.kind, C.nameKey], set: { updatedAt: sql`${C.updatedAt}` } }).returning({ id: C.id, created: sql<boolean>`xmax = 0` });
        locked.push({ ...g, ...r! });
      }
      const { ctx, me } = await this.writer(tx, actor, origin, 'dict.request');
      await this.assertAreas(tx, ctx, me, areasOf(items), 'model.edit', '후보를 등록', true);
      const out = new Map<number, { id: string; created: boolean; reopened: boolean; added: number }>();
      for (const g of locked) {
        const r = await this.registerOne(tx, ctx, me, origin, g.id, g.created, g.at.map((i) => items[i]!));
        g.at.forEach((i, n) => out.set(i, { id: g.id, created: g.created && n === 0, reopened: r.reopened, added: r.added[n]! }));
      }
      const dto = new Map((await candDtos(tx, ctx, me, await loadCands(tx, inArray(C.id, locked.map((g) => g.id))))).map((d) => [d.id, d]));
      return { items: items.map((_, i) => { const { id, ...r } = out.get(i)!; return { candidate: dto.get(id)!, ...r }; }) };
    });
  }

  /** 잠근 후보 하나에 발생 위치를 더한다 — 바뀐 것이 있을 때만 rev · 감사 · 알림 */
  private async registerOne(tx: DbTx, ctx: RulesCtx, me: Actor, origin: WriteOrigin, id: string, created: boolean, items: readonly CandRegisterItem[]): Promise<{ added: number[]; reopened: boolean }> {
    const cand = (await loadCand(tx, id))!;
    const have: Array<Pick<CandPlaceInput, 'entId' | 'attrId'> & { areaId: string | null }> = await tx.select({ areaId: PL.areaId, entId: PL.entId, attrId: PL.attrId }).from(PL).where(eq(PL.candId, id));
    const before = have.length, fresh: CandPlaceInput[] = [], added: number[] = [];
    for (const x of items) {
      const ps = candNewPlaces(have, x.places);
      have.push(...ps);
      fresh.push(...ps);
      added.push(ps.length);
    }
    for (let i = 0; i < fresh.length; i += 1000) await tx.insert(PL).values(fresh.slice(i, i + 1000).map((p) => ({ ...p, candId: id, by: me.id })));
    const live = cand.state !== 'done' || await liveStandard(tx, cand.kind, cand.nameKey);
    const reopened = cand.state !== 'open' && candTransition(cand.state, 'register', { newPlaces: fresh.length, live }) === 'open';
    if (!created && !fresh.length && !reopened) return { added, reopened };
    const rev = created ? cand.rev : cand.rev + 1;
    if (!created) {
      const open = !reopened ? {} : cand.closed ? OPENED : { docId: null, docItemKey: null };
      await tx.update(C).set({ ...open, rev, updatedAt: sql`now()` }).where(eq(C.id, id));
    }
    await auditCand(tx, me, origin, { act: 'register', name: cand.name, why: items[0]!.why, after: { kind: cand.kind, placesAdded: fresh.length, reopened } });
    const at = fresh[0];
    await notifyCand(tx, ctx, { id, rev }, candRegisterNotices(ctx, cand, { by: me, places: before + fresh.length, place: at ? { entName: at.entName, attrName: at.attrName } : null }));
    return { added, reopened };
  }

  /* ---------- 처리(cand.decide) ---------- */

  link(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<CandidateDecidedDto> {
    const b = parsed(checkCandLinkBody(raw));
    return this.decide(actor, id, ifMatch, origin, 'link', async ({ tx, ctx, me, cand }) => {
      // 결재 전이와 겹치지 않게 문서 행을 잡고 본다. 볼 수 없는 신청은 없는 신청과 같은 409
      await tx.select({ id: schema.documents.id }).from(schema.documents).where(eq(schema.documents.id, b.docId)).for('share');
      const doc = await loadDoc(tx, b.docId);
      const see = doc && canUserSeeDoc(ctx, me, toApprovalDoc(doc, (await loadHist(tx, [doc.id])).get(doc.id) ?? []));
      const [x] = see ? await tx.select({ kind: I.kind, op: I.op, name: I.name, after: I.after, status: I.status }).from(I).where(and(eq(I.docId, b.docId), eq(I.key, b.itemKey))) : [];
      if (!doc || doc.type !== 'dict' || !x || x.kind === 'class' || !candLinkable(cand, doc.step, { ...x, kind: x.kind, name: requestItemName(x) })) throw conflict('doc', cand.state);
      return { act: 'link', audit: 'link', set: { docId: b.docId, docItemKey: b.itemKey }, why: '', after: { state: 'converting', docId: b.docId, itemKey: b.itemKey }, notice: { linkedTo: b.docId } };
    });
  }

  reject(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<CandidateDecidedDto> {
    const { why } = parsed(checkCandWhyBody(raw));
    return this.decide(actor, id, ifMatch, origin, 'reject', ({ me }) => Promise.resolve({
      act: 'reject', audit: 'rejected', set: { closed: 'rejected', closedWhy: why, closedBy: me.id, closedAt: new Date() }, why, after: { state: 'rejected' }, notice: 'rejected',
    }));
  }

  guide(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<CandidateDecidedDto> {
    const { why, itemId } = parsed(checkCandGuideBody(raw));
    return this.decide(actor, id, ifMatch, origin, 'guide', async ({ tx, me, cand }) => {
      const std = await standardOf(tx, cand.kind, itemId, true);
      if (!std || std.status !== 'active') throw conflict('standard', cand.state);
      return {
        act: 'guide', audit: 'guided', why, after: { state: 'guided', itemId: std.id }, notice: 'guided',
        set: { closed: 'guided', closedWhy: why, closedBy: me.id, closedAt: new Date(), guideItemId: std.id, guideName: std.name, guideAbbr: std.abbr },
      };
    });
  }

  reopen(actor: Actor, id: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<CandidateDecidedDto> {
    return this.decide(actor, id, ifMatch, origin, 'reopen', () => Promise.resolve({ act: 'reopen', audit: 'reopen', set: OPENED, why: '', after: { state: 'open' }, notice: null }));
  }

  private async decide(actor: Actor, id: string, ifMatch: string | undefined, origin: WriteOrigin, act: CandAct, make: (s: Scene) => Promise<Decision>): Promise<CandidateDecidedDto> {
    if (!ifMatch?.trim()) throw fail('VALIDATION_REQUIRED_INPUT', { label: '요청' }, { field: 'If-Match' });
    const { rev } = this.target(id, ifMatch, act);
    return this.db.transaction(async (tx) => {
      await lockCands(tx, [id]);
      const { ctx, me } = await this.writer(tx, actor, origin, 'cand.decide');
      const cand = await loadCand(tx, id);
      if (!cand) throw fail('NOT_FOUND');
      if (cand.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cand.rev } });
      if (!candTransition(cand.state, act)) throw conflict('state', cand.state);
      const d = await make({ tx, ctx, me, cand });
      await tx.update(C).set({ ...d.set, rev: rev + 1, updatedAt: sql`now()` }).where(eq(C.id, id));
      await auditCand(tx, me, origin, { act: d.audit, name: cand.name, why: d.why, before: { state: cand.state }, after: d.after });
      const notified = d.notice ? await notifyCand(tx, ctx, { id, rev: rev + 1 }, candDecideNotices(cand, d.notice, me, candRequesters(cand.createdBy, await placeBys(tx, id)))) : 0;
      return { candidate: await candDetail(tx, ctx, me, (await loadCand(tx, id))!), notified };
    });
  }

  /** 경로 id · If-Match 형식 — 다시 열기는 조각에 VALIDATION_FORMAT이 없어 VALIDATION_MALFORMED로 */
  private target(id: string, ifMatch: string, act: CandAct): { rev: number } {
    try {
      if (!UUID.test(id)) throw badFormat('id');
      return { rev: parseIfMatch(ifMatch) };
    } catch (e) {
      if (act !== 'reopen' || !(e instanceof AppError)) throw e;
      throw fail('VALIDATION_MALFORMED');
    }
  }
}

/** 닫은 기록을 비우는 칸 */
const OPENED = { closed: null, closedWhy: null, closedBy: null, closedAt: null, guideItemId: null, guideName: null, guideAbbr: null };
const areasOf = (items: readonly CandRegisterItem[]): string[] => [...new Set(items.flatMap((x) => x.places.map((p) => p.areaId)))].sort();
