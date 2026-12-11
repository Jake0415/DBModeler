import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import {
  APPR_REVIEW_STEPS, DOMAIN_GROUP_ACT_NAME, DOMAIN_GROUP_LIMITS, ERRORS, checkDomainGroupBody, checkDomainGroupStatusBody,
  type Actor, type AuditValues, type CheckType, type DomainGroupAct, type DomainGroupStatus,
} from '@neodb/domain';
import { canUser, domainGroupBlocks, domainGroupFormProblems, parseDomName, type DomainGroupBlocks, type PermId } from '@neodb/rules';
import { classFwSql } from '../approvals/class-items.js';
import { docsVisibleTo } from '../approvals/approvals.sql.js';
import { baseCtx } from '../auth/guards.js';
import { DB, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { freshMe, freshWriter, type WriteOrigin } from '../dict-batch/dict-batch.sql.js';
import { badInput, parseIfMatchInt } from './page-input.js';

const DG = schema.domainGroups, LOG = schema.domainGroupLog;
/** 그룹 쓰기를 차례로 세우는 잠금 — 이름이 대소문자 없이 겹치지 않아야 하는데 DB 고유 색인은 글자 그대로만 본다 */
const GROUP_LOCK = 'dict.domain_groups';
const ORG_GROUP = { prefix: 'DG-O', width: 2 } as const;
const NUL = String.fromCharCode(0);

type Q = Db | DbTx;
type Src = 'common' | 'org';
type Reason = 'common' | 'name_locked' | 'in_use' | 'pending' | 'same';
export interface ClassDto {
  id: string; ver: number; src: Src; groupId: string; name: string; fw: string; description: string; status: DomainGroupStatus;
  domainCount: number; termCount: number; request: { doc: string | null; op: 'change' | 'retire' } | null;
}
export interface GroupDto {
  id: string; rev: number; src: Src; name: string; description: string; status: DomainGroupStatus; domainCount: number; termCount: number; classes: ClassDto[]; blocks: DomainGroupBlocks;
}
export interface PendingDto { doc: string | null; groupId: string; name: string; fw: string; description: string }
export interface RefDto { id: string; name: string }
export interface LogDto { at: string; act: DomainGroupAct; target: string; detail: Record<string, [string, string]>; why: string; by: { id: string; name: string | null } }
export interface HistoryDto { ver: number | null; op: 'add' | 'change' | 'retire'; doc: string; at: string; by: { id: string; name: string | null }; why: string | null; diff: Array<{ field: 'name' | 'fw' | 'group' | 'description'; before: string; after: string }> }

const all = async <T>(q: Q, s: ReturnType<typeof sql>): Promise<T[]> => ((await q.execute(s)) as unknown as { rows: T[] }).rows;
const conflict = (reason: Reason, message: string) => new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE', message, undefined, { reason });
const SAME = '바뀐 내용이 없습니다';

type Check<T> = { ok: true; value: T } | { ok: false; field: string };
function parsed<T>(raw: unknown, check: (v: unknown) => Check<T>): T {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw fail('VALIDATION_MALFORMED');
  const c = check(raw);
  if (!c.ok) throw badInput(c.field, '도메인 그룹');
  const nul = Object.entries(raw).find(([, v]) => typeof v === 'string' && v.includes(NUL));
  if (nul) throw badInput(nul[0], '도메인 그룹');
  return c.value;
}

/** 그룹 · 분류 전부 + 분류마다 도메인 · 용어 + 진행 중 신청 */
async function loadTree(q: Q) {
  const groups = await all<{ id: string; rev: string; src: Src; name: string; description: string; status: DomainGroupStatus }>(q, sql`select id, rev, src, name, description, status from dict.domain_groups order by src, name collate "C", id`);
  const classes = await all<{ id: string; ver: number; src: Src; grp: string; name: string; fw: string; description: string; status: DomainGroupStatus }>(
    q, sql`select c.id, c.ver, c.src, c.group_id as grp, c.name, ${classFwSql} as fw, c.description, c.status from dict.domain_classes c order by c.name collate "C", c.id`);
  const types = await all<{ ab: string }>(q, sql`select ab from types.logical_types`);
  const doms = await all<{ id: string; name: string; grp: string | null; terms: number }>(q, sql`select d.id, d.name, d.group_id as grp, count(t.id)::int as terms
    from dict.domains d left join dict.terms t on t.domain_id = d.id and t.status = 'active' where d.status = 'active' group by d.id order by d.name collate "C", d.id`);
  const open = await all<{ doc: string; op: 'add' | 'change' | 'retire'; item_id: string | null; name: string; after: Record<string, unknown> | null }>(q, sql`select i.doc_id as doc, i.op, i.item_id, i.name, i.after
    from appr.doc_items i join appr.documents d on d.id = i.doc_id
    where i.kind = 'class' and i.status = 'pending' and d.type = 'dict' and d.step = any(${sql.param([...APPR_REVIEW_STEPS])}::text[]) order by i.doc_id, i.seq`);
  const byName = new Map<string, typeof doms>();
  for (const d of doms) {
    const cls = parseDomName(d.name, types as unknown as CheckType[])?.cls;
    if (!cls) continue;
    const l = byName.get(cls);
    if (l) l.push(d); else byName.set(cls, [d]);
  }
  // 사용 중지한 이름을 다시 추가했으면 도메인은 쓰는 중인 분류의 것
  const live = new Set(classes.filter((c) => c.status === 'active').map((c) => c.name));
  const domainsOf = (c: { name: string; status: string }) => (c.status !== 'active' && live.has(c.name) ? [] : byName.get(c.name) ?? []);
  return { groups, classes, doms, open, domainsOf };
}
type Tree = Awaited<ReturnType<typeof loadTree>>;
const termsOf = (doms: ReadonlyArray<{ terms: number }>) => doms.reduce((n, d) => n + d.terms, 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function groupDomains(t: Tree, id: string): Tree['doms'] {
  const ids = new Set(t.classes.filter((c) => c.grp === id).flatMap((c) => t.domainsOf(c).map((d) => d.id)));
  return t.doms.filter((d) => d.grp === id || ids.has(d.id));
}
/** 그 그룹을 가리키는 진행 중 분류 신청(추가 · 옮김) 이름 */
const pendingOf = (t: Tree, id: string): string[] => t.open.filter((o) => o.op !== 'retire' && o.after?.groupId === id).map((o) => str(o.after?.name) || o.name);

function blocksOf(t: Tree, g: { id: string; src: Src; status: DomainGroupStatus }): DomainGroupBlocks {
  return domainGroupBlocks({ src: g.src, status: g.status, classes: t.classes.filter((c) => c.grp === g.id), domains: groupDomains(t, g.id).length, pending: pendingOf(t, g.id) });
}
function classDto(t: Tree, c: Tree['classes'][number], seen: ReadonlyMap<string, boolean>): ClassDto {
  const doms = t.domainsOf(c);
  const r = t.open.find((o) => o.op !== 'add' && o.item_id === c.id);
  return {
    id: c.id, ver: Number(c.ver), src: c.src, groupId: c.grp, name: c.name, fw: c.fw, description: c.description, status: c.status,
    domainCount: doms.length, termCount: termsOf(doms), request: r ? { doc: seen.get(r.doc) ? r.doc : null, op: r.op as 'change' | 'retire' } : null,
  };
}
function groupDto(t: Tree, g: Tree['groups'][number], seen: ReadonlyMap<string, boolean>): GroupDto {
  const doms = groupDomains(t, g.id);
  return {
    id: g.id, rev: Number(g.rev), src: g.src, name: g.name, description: g.description, status: g.status, domainCount: doms.length, termCount: termsOf(doms),
    classes: t.classes.filter((c) => c.grp === g.id).map((c) => classDto(t, c, seen)), blocks: blocksOf(t, g),
  };
}
const iso = (d: Date | string): string => new Date(d).toISOString();

/**
 * 도메인 그룹 · 분류(T-P3-302 · SC-17) — 계약 조각 domain-groups.openapi.json. 보기 dict.view, 그룹 쓰기 dict.group(가드 + 지금 DB로 재검사).
 * 그룹은 결재 없이 바로 고친다: 그룹 행을 잡고 rules domainGroupBlocks · domainGroupFormProblems로 다시 확인 → rev + 1 · 변경 기록 · 감사를 한 트랜잭션에.
 * 분류는 사전 신청(approvals/class-items.ts)이고 여기는 보기만. 그룹 · 분류만 바뀌는 것은 모델 판정에 쓰이지 않아 판정 세대를 올리지 않는다.
 */
@Injectable()
export class DomainGroupsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private guard(actor: Actor, perm: PermId): void {
    if (!canUser(baseCtx(), actor, perm)) throw fail('FORBIDDEN');
  }

  /** 한 시점의 트리 — 목록 · 상세는 여러 문장을 읽으므로 같은 스냅숏에서 */
  private read<T>(actor: Actor, f: (tx: DbTx, t: Tree, seen: Map<string, boolean>) => Promise<T>): Promise<T> {
    this.guard(actor, 'dict.view');
    return this.db.transaction(async (tx) => {
      await freshMe(tx, actor, ['dict.view']);
      const t = await loadTree(tx);
      return f(tx, t, await docsVisibleTo(tx, actor.id, t.open.map((o) => o.doc)));
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  list(actor: Actor): Promise<{ items: GroupDto[]; pending: PendingDto[] }> {
    return this.read(actor, async (_tx, t, seen) => ({
      items: t.groups.map((g) => groupDto(t, g, seen)),
      pending: t.open.filter((o) => o.op === 'add').map((o): PendingDto => {
        const ok = !!seen.get(o.doc);
        return { doc: ok ? o.doc : null, groupId: str(o.after?.groupId), name: str(o.after?.name) || o.name, fw: ok ? str(o.after?.fw) : '', description: ok ? str(o.after?.description) : '' };
      }),
    }));
  }

  get(actor: Actor, id: string): Promise<{ group: GroupDto; domains: RefDto[]; log: LogDto[] }> {
    return this.read(actor, async (tx, t, seen) => {
      const g = t.groups.find((x) => x.id === id);
      if (!g) throw fail('NOT_FOUND');
      const log = await all<{ at: Date; act: DomainGroupAct; target: string; detail: Record<string, [string, string]>; why: string; who: string; name: string | null }>(tx, sql`select l.at, l.act, l.target, l.detail, l.why, l.who, u.name
        from dict.domain_group_log l left join iam.users u on u.id = l.who where l.group_id = ${id} order by l.id desc limit ${DOMAIN_GROUP_LIMITS.log}`);
      return {
        group: groupDto(t, g, seen), domains: groupDomains(t, id).slice(0, DOMAIN_GROUP_LIMITS.domains).map((d) => ({ id: d.id, name: d.name })),
        log: log.map((l) => ({ at: iso(l.at), act: l.act, target: l.target, detail: l.detail, why: l.why, by: { id: l.who, name: l.name } })),
      };
    });
  }

  getClass(actor: Actor, id: string): Promise<{ class: ClassDto; group: { id: string; name: string; src: Src }; domains: RefDto[]; terms: RefDto[]; history: HistoryDto[] }> {
    return this.read(actor, async (tx, t, seen) => {
      const c = t.classes.find((x) => x.id === id);
      if (!c) throw fail('NOT_FOUND');
      const g = t.groups.find((x) => x.id === c.grp)!;
      const doms = t.domainsOf(c);
      const terms = doms.length ? await all<RefDto>(tx, sql`select id, name from dict.terms where status = 'active' and domain_id = any(${sql.param(doms.map((d) => d.id))}::text[]) order by name collate "C", id limit ${DOMAIN_GROUP_LIMITS.terms}`) : [];
      // 새 분류는 신청에 id가 없어 반영 뒤 값(after.id)으로 찾는다
      const hist = await all<{ doc: string; op: HistoryDto['op']; before: Record<string, unknown> | null; after: Record<string, unknown> | null; why: string | null; at: Date; req: string; name: string | null }>(tx, sql`select i.doc_id as doc, i.op, i.before, i.after, i.why, d.done_at as at, d.req, u.name
        from appr.doc_items i join appr.documents d on d.id = i.doc_id left join iam.users u on u.id = d.req
        where i.kind = 'class' and i.status = 'applied' and coalesce(i.item_id, i.after->>'id') = ${id} order by (i.after->>'ver')::int desc limit ${DOMAIN_GROUP_LIMITS.log}`);
      const groupName = (v: unknown) => t.groups.find((x) => x.id === v)?.name ?? str(v);
      return {
        class: classDto(t, c, seen), group: { id: g.id, name: g.name, src: g.src }, domains: doms.slice(0, DOMAIN_GROUP_LIMITS.domains).map((d) => ({ id: d.id, name: d.name })), terms,
        history: hist.map((h) => ({
          ver: Number(h.after?.ver) || null, op: h.op, doc: h.doc, at: iso(h.at), by: { id: h.req, name: h.name }, why: h.op === 'retire' ? h.why : null,
          diff: h.op === 'retire' ? [] : (['name', 'fw', 'groupId', 'description'] as const).flatMap((k) => {
            const text = (o: Record<string, unknown> | null) => (k === 'groupId' ? groupName(o?.[k]) : str(o?.[k]));
            const before = text(h.before), after = text(h.after);
            return before === after ? [] : [{ field: k === 'groupId' ? 'group' as const : k, before, after }];
          }),
        })),
      };
    });
  }

  /* ---------- 쓰기(dict.group) ---------- */

  /** 멱등 응답을 다시 줄 때도 지금 권한을 본다 */
  async assertEditor(actor: Actor): Promise<void> {
    await freshMe(this.db, actor, ['dict.group']);
  }

  private async write(actor: Actor, origin: WriteOrigin, f: (tx: DbTx, me: Actor) => Promise<string>): Promise<GroupDto> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${GROUP_LOCK}))`);
      const { me } = await freshWriter(tx, actor, origin, ['dict.group']);
      const id = await f(tx, me);
      const t = await loadTree(tx);
      return groupDto(t, t.groups.find((g) => g.id === id)!, await docsVisibleTo(tx, me.id, t.open.map((o) => o.doc)));
    });
  }
  /** 고칠 그룹 — 행 잠금 · 없으면 404 · rev가 다르면 409. 분류 신청(그룹 행 공유 잠금)이 끝난 뒤의 트리를 준다 */
  private async locked(tx: DbTx, id: string, rev: number) {
    const [g] = await tx.select().from(DG).where(eq(DG.id, id)).for('update');
    if (!g) throw fail('NOT_FOUND');
    if (g.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: g.rev } });
    const t = await loadTree(tx);
    return { g, t, blocks: blocksOf(t, g) };
  }
  private assertName(t: Pick<Tree, 'groups'>, x: { name: string; description: string }, self?: string): void {
    const dup = domainGroupFormProblems({ name: x.name, description: '' }, t.groups.filter((g) => g.id !== self).map((g) => ({ ...g, description: '' })))[0];
    if (dup) throw new AppError(ERRORS.CONFLICT_DUPLICATE.status, 'CONFLICT_DUPLICATE', dup, 'name', { reason: 'name' });
  }
  private async record(tx: DbTx, me: Actor, origin: WriteOrigin, a: { act: DomainGroupAct; id: string; target: string; detail?: Record<string, [string, string]>; why: string; before?: AuditValues; after: AuditValues }): Promise<void> {
    await tx.insert(LOG).values({ groupId: a.id, act: a.act, target: a.target, detail: a.detail ?? {}, why: a.why, who: me.id, whoName: me.name });
    const act = DOMAIN_GROUP_ACT_NAME[a.act];
    try {
      await insertAudit(tx, { actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'work', act, target: a.target, why: a.why, sysCode: null, before: a.before ?? null, after: { id: a.id, ...a.after } });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: act });
    }
  }
  private async bump(tx: DbTx, id: string, rev: number, set: Partial<{ name: string; description: string; status: DomainGroupStatus }>): Promise<void> {
    await tx.update(DG).set({ ...set, rev: rev + 1 }).where(and(eq(DG.id, id), eq(DG.rev, rev)));
  }

  async create(actor: Actor, raw: unknown, origin: WriteOrigin): Promise<GroupDto> {
    this.guard(actor, 'dict.group');
    const x = parsed(raw, checkDomainGroupBody);
    return this.write(actor, origin, async (tx, me) => {
      this.assertName({ groups: (await loadTree(tx)).groups }, x);
      const [last] = await all<{ n: number }>(tx, sql`select coalesce(max(substring(id from ${ORG_GROUP.prefix.length + 1}::int)::int), 0)::int as n from dict.domain_groups where id ~ ${`^${ORG_GROUP.prefix}[0-9]{1,9}$`}`);
      const id = `${ORG_GROUP.prefix}${String(last!.n + 1).padStart(ORG_GROUP.width, '0')}`;
      await tx.insert(DG).values({ id, src: 'org', name: x.name, description: x.description });
      await this.record(tx, me, origin, { act: 'add', id, target: x.name, why: x.why, after: { name: x.name, description: x.description } });
      return id;
    });
  }

  async update(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<GroupDto> {
    this.guard(actor, 'dict.group');
    const x = parsed(raw, checkDomainGroupBody);
    const rev = parseIfMatchInt(ifMatch);
    return this.write(actor, origin, async (tx, me) => {
      const { g, t, blocks } = await this.locked(tx, id, rev);
      if (blocks.edit) throw conflict('common', blocks.edit);
      if (x.name !== g.name && blocks.name) throw conflict('name_locked', blocks.name);
      this.assertName(t, x, id);
      const detail: Record<string, [string, string]> = { ...(x.name !== g.name ? { name: [g.name, x.name] } : {}), ...(x.description !== g.description ? { description: [g.description, x.description] } : {}) };
      if (!Object.keys(detail).length) throw conflict('same', SAME);
      await this.bump(tx, id, rev, { name: x.name, description: x.description });
      await this.record(tx, me, origin, {
        act: 'edit', id, target: x.name === g.name ? g.name : `${g.name} → ${x.name}`, detail, why: x.why,
        before: { name: g.name, description: g.description }, after: { name: x.name, description: x.description },
      });
      return id;
    });
  }

  async setStatus(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<GroupDto> {
    this.guard(actor, 'dict.group');
    const x = parsed(raw, checkDomainGroupStatusBody);
    const rev = parseIfMatchInt(ifMatch);
    return this.write(actor, origin, async (tx, me) => {
      const { g, t, blocks } = await this.locked(tx, id, rev);
      if (g.src === 'common') throw conflict('common', blocks.status ?? SAME);
      if (g.status === x.status) throw conflict('same', SAME);
      if (blocks.status) throw conflict(t.classes.some((c) => c.grp === id && c.status === 'active') ? 'in_use' : 'pending', blocks.status);
      await this.bump(tx, id, rev, { status: x.status });
      await this.record(tx, me, origin, { act: x.status === 'retired' ? 'retire' : 'reuse', id, target: g.name, why: x.why, before: { status: g.status }, after: { status: x.status } });
      return id;
    });
  }
}
