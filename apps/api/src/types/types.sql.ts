import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { insertAudit, schema, writeNotifications, type DbTx } from '@neodb/db';
import { TYPE_REQUEST_STATE_NAME, type Actor, type AuditValues, type Dbms, type LogicalType, type NotifyPrefs, type TypeMap } from '@neodb/domain';
import { canUser, finishNotices, logicalTypeOf, parseDomName, typeResultNotice, typeUsageOf, typeVisibleDomains, type NotifyDraft, type RulesCtx, type TypeSystem, type TypeUsage, type TypeUseAttr, type TypeUseDomain } from '@neodb/rules';
import { entitiesMap } from '@neodb/model-doc';
import * as Y from 'yjs';
import type { Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { SRC_OK, visibleVersions } from '../dict/dict-usage.js';
import { loadDoc } from '../model-imports/plan-context.js';
import { toLogicalType } from './type-rows.js';

/**
 * 데이터 타입 읽기 · 쓰는 곳(T-P3-402).
 * - 화면에 보이는 쓰는 곳 = 판정 투영에서, 볼 수 있는 것만(rules typeUsageOf — R-28).
 * - 막는 판정(usedAnywhere) = **원본에서 전부** — 작업본 문서(지운 항목 · 지운 영역 포함) · 모든 제출 사본 · 사전 도메인. 옮긴 축약명은 logicalTypeOf로 잇는다.
 */
export type Q = Db | DbTx;
/** 요청 하나의 출처 — 감사 IP와 이 요청 세션의 rev */
export interface WriteOrigin { ip: string | null; rev: number | null }

export const LT = schema.logicalTypes, TM = schema.typeMaps;
const SYS = schema.systems, U = schema.users, P = schema.notifyPrefs;
const rowsOf = async <T>(p: Promise<unknown>): Promise<T[]> => ((await p) as { rows: T[] }).rows;
export const textArr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;

export type TypeRow = typeof LT.$inferSelect & { byName: string | null };
export interface SysRow extends TypeSystem { dbmsVersion: string; live: boolean; rules: TypeMap }
/** 한 요청이 보는 세상 — 판정 입력 · 타입 행 · 시스템(저장한 매핑 포함) */
export interface Scene { ctx: RulesCtx; me: Actor; rows: TypeRow[]; types: LogicalType[]; systems: SysRow[] }

export async function loadScene(q: Q, ctx: RulesCtx, me: Actor): Promise<Scene> {
  const rows = (await q.select({ t: LT, byName: U.name }).from(LT).leftJoin(U, eq(U.id, LT.createdBy)).orderBy(asc(LT.ab))).map((r) => ({ ...r.t, byName: r.byName }));
  const systems = (await q.select({ code: SYS.code, name: SYS.name, dbms: SYS.dbms, dbmsVersion: SYS.dbmsVersion, deletedAt: SYS.deletedAt, rules: TM.rules })
    .from(SYS).leftJoin(TM, eq(TM.systemCode, SYS.code)).orderBy(asc(SYS.name), asc(SYS.code)))
    .map(({ deletedAt, rules, ...s }) => ({ ...s, live: !deletedAt, rules: (rules ?? {}) as TypeMap }));
  return { ctx, me, rows, types: rows.map(toLogicalType), systems };
}
export const liveSystems = (s: Scene): SysRow[] => s.systems.filter((x) => x.live);
/** 볼 수 있는 시스템 */
export const seenSystems = (s: Scene): SysRow[] => liveSystems(s).filter((x) => canUser(s.ctx, s.me, 'model.view', { system: x.code }));
/** 볼 수 있는 시스템의 이름 — 아니면 null(R-28) */
export const sysNameOf = (s: Scene) => (code: string): string | null => s.systems.find((x) => x.code === code && canUser(s.ctx, s.me, 'model.view', { system: code }))?.name ?? null;

/* ---------- 쓰는 곳 ---------- */

export interface DomRow extends TypeUseDomain { id: string; src: 'common' | 'org'; dataType: string; ver: number }
/** 사전의 도메인 전부(사용 중지 포함 — 모델이 아직 가리킬 수 있다). lock = 행을 잡는다(id 순) */
export async function loadDomains(q: Q, lock = false): Promise<DomRow[]> {
  const d = schema.domains;
  const sel = q.select({ id: d.id, name: d.name, src: d.src, system: d.targetSystem, dataType: d.dataType, ver: d.ver }).from(d).orderBy(asc(d.id));
  return lock ? await sel.for('update') : await sel;
}
/** 그 타입을 쓰는 도메인 — 옮긴 축약명도 새 타입으로 이어서 */
export const domainsOf = <T extends { name: string }>(types: readonly LogicalType[], domains: readonly T[], ab: string): T[] =>
  domains.filter((d) => { const p = parseDomName(d.name, types)?.ab; return !!p && logicalTypeOf(types, p)?.ab === ab; });
export const seenDomains = (s: Scene, domains: readonly DomRow[]): DomRow[] => domains.filter((d) => typeVisibleDomains(s.ctx, s.me, [d]).length > 0);

/** 속성 — 판정 투영에서, 볼 수 있는 버전 중 영역마다 가장 새것만(사전 사용처와 같은 규칙) */
async function loadUseAttrs(q: Q, s: Scene, domains: readonly DomRow[]): Promise<TypeUseAttr[]> {
  const newest = new Map<string, Awaited<ReturnType<typeof visibleVersions>>[number]>();
  for (const v of await visibleVersions(q, s.ctx, s.me)) if ((newest.get(v.areaId)?.ver ?? 0) < v.ver) newest.set(v.areaId, v);
  const vers = [...newest.values()];
  if (!vers.length) return [];
  const names = new Map(domains.map((d) => [d.id, d.name]));
  const rows = await rowsOf<{ area_id: string; ent: string | null; name: string; t: string | null; domain_id: string | null }>(q.execute(sql`
    with vis as (
      select mv.area_id, mv.ver
      from unnest(${textArr(vers.map((x) => x.areaId))}, ${sql.param(vers.map((x) => x.ver))}::int[], ${textArr(vers.map((x) => x.state))}) as w(a, v, st)
        join model.model_versions mv on mv.area_id = w.a::uuid and mv.ver = w.v and mv.state = w.st
      where ${SRC_OK}
    )
    select a.area_id, e.name as ent, a.name, a.t, a.domain_id from model.attr_idx a join vis on vis.area_id = a.area_id and vis.ver = a.ver
      left join model.entity_idx e on e.area_id = a.area_id and e.ver = a.ver and e.item_id = a.ent_id
    where a.t is not null or a.domain_id is not null
    order by (select ar.name from catalog.areas ar where ar.id = a.area_id), a.area_id, ent, a.name, a.item_id`));
  return rows.map((r) => {
    const v = newest.get(r.area_id)!;
    return { system: v.systemCode, areaName: v.areaName, entity: r.ent ?? '', attr: r.name, type: r.t, domain: r.domain_id ? names.get(r.domain_id) ?? r.domain_id : null };
  });
}

export interface UsageBook { of(ab: string): TypeUsage; domains: DomRow[] }
/** 타입마다 쓰는 곳 — 축약명별로 나눠 두고 rules typeUsageOf에 그 몫만 넘긴다(목록이 타입 × 속성만큼 돌지 않게) */
export async function loadUsage(q: Q, s: Scene): Promise<UsageBook> {
  const domains = await loadDomains(q);
  const live = (ab: string | null | undefined) => (ab ? logicalTypeOf(s.types, ab)?.ab : undefined);
  const ofName = new Map<string, string | undefined>();
  const abOf = (name: string) => {
    if (!ofName.has(name)) ofName.set(name, live(parseDomName(name, s.types)?.ab));
    return ofName.get(name);
  };
  const put = <T>(m: Map<string, T[]>, k: string | undefined, v: T) => {
    if (!k) return;
    const l = m.get(k);
    if (l) l.push(v); else m.set(k, [v]);
  };
  const doms = new Map<string, DomRow[]>(), attrs = new Map<string, TypeUseAttr[]>();
  for (const d of [...domains].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) put(doms, abOf(d.name), d);
  for (const a of await loadUseAttrs(q, s, domains)) for (const k of new Set([live(a.type), a.domain ? abOf(a.domain) : undefined])) put(attrs, k, a);
  return {
    domains,
    of: (ab) => {
      const t = s.types.find((x) => x.ab === ab)!;
      return typeUsageOf(s.ctx, s.me, t, { domains: doms.get(ab) ?? [], attrs: attrs.get(ab) ?? [], types: s.types });
    },
  };
}
/** 그 도메인들을 쓰는 용어 수 — 볼 수 없는 시스템 전용 용어는 세지 않는다 */
export async function countTerms(q: Q, s: Scene, domainIds: readonly string[]): Promise<number> {
  if (!domainIds.length) return 0;
  const [r] = await rowsOf<{ n: number }>(q.execute(sql`select count(*)::int as n from dict.terms where domain_id = any(${textArr(domainIds)})
    and (target_system is null or target_system = any(${textArr(seenSystems(s).map((x) => x.code))}))`));
  return r!.n;
}

/** 작업본 문서 하나가 쓰는 타입 · 도메인 — 지운 엔터티 · 속성도(되살리면 다시 쓴다) */
function scanDoc(doc: Y.Doc, hit: (type: unknown, dom: unknown) => boolean): boolean {
  let found = false;
  entitiesMap(doc).forEach((e) => {
    const attrs = e.get('attrs');
    if (attrs instanceof Y.Map) attrs.forEach((a) => { if (a instanceof Y.Map && hit(a.get('type'), a.get('dom'))) found = true; });
  });
  return found;
}

/** 쓰는 곳이 하나라도 있는가 — 조회 범위를 거르지 않는다(D-110 5). 도메인을 거쳐 쓰는 속성은 도메인에서 이미 걸린다 */
export async function usedAnywhere(q: Q, types: readonly LogicalType[], domains: readonly DomRow[], ab: string): Promise<boolean> {
  if (domainsOf(types, domains, ab).length) return true;
  const alias = new Set(types.filter((t) => logicalTypeOf(types, t.ab)?.ab === ab).map((t) => t.ab));
  const byName = (dom: unknown) => { const p = typeof dom === 'string' ? parseDomName(dom, types)?.ab : undefined; return !!p && alias.has(p); };
  const hit = (type: unknown, dom: unknown) => (typeof type === 'string' && alias.has(type)) || byName(dom);
  // 사본(확정본 · 결재 중 · 끝난 신청) — 사전에 없는 도메인은 이름이 그대로 들어 있을 수 있다
  const snaps = await rowsOf<{ t: string | null; d: string | null }>(q.execute(sql`
    select distinct x #>> '{type}' as t, x #>> '{dom}' as d from model.snapshots s, jsonb_path_query(s.body, '$.entities[*].attrs[*]') x`));
  if (snaps.some((x) => hit(x.t, x.d))) return true;
  for (const v of await rowsOf<{ area_id: string; ver: number }>(q.execute(sql`select area_id, ver from model.model_versions where state <> 'confirmed'`))) {
    const d = await loadDoc(q, v.area_id, Number(v.ver));
    if (!d) continue;
    try {
      if (scanDoc(d.doc, hit)) return true;
    } finally {
      d.doc.destroy();
    }
  }
  return false;
}

/* ---------- 쓰기 도우미(업무 트랜잭션 안) ---------- */

/** 타입 규칙 업무 잠금 — appendTypeLog가 잡는 것과 같은 잠금을 맨 앞에서(타입 저장 · 매핑 저장이 차례로) */
export const lockTypeRules = (tx: DbTx) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('types.rules'))`);

export interface AuditLine { act: string; target: string; why: string; sysCode: string | null; before?: AuditValues | null; after?: AuditValues | null }
/** 감사 한 줄 — 남기지 못하면 업무도 되돌린다 */
export async function auditType(tx: DbTx, me: Actor, origin: WriteOrigin, a: AuditLine): Promise<void> {
  try {
    await insertAudit(tx, { actor: { id: me.id, name: me.name }, for: null, ip: origin.ip, kind: 'admin', ...a, before: a.before ?? null, after: a.after ?? null });
  } catch (e) {
    throw e instanceof AppError ? e : fail('SERVER_AUDIT_FAILED', { verb: '저장' });
  }
}

/** 요청 알림 — 업무 키 `type-req:<id>:<rev>` */
export async function notifyRequest(tx: DbTx, ctx: RulesCtx, r: { id: string; rev: number }, drafts: readonly NotifyDraft[]): Promise<void> {
  const ids = [...new Set(drafts.flatMap((d) => d.to))];
  if (!ids.length) return;
  const prefs = new Map((await tx.select({ id: P.userId, appOff: P.appOff, mailOff: P.mailOff }).from(P).where(inArray(P.userId, ids)))
    .map((x) => [x.id, { appOff: x.appOff as NotifyPrefs['appOff'], mailOff: x.mailOff as NotifyPrefs['mailOff'] }]));
  await writeNotifications(tx, finishNotices(ctx, drafts, `type-req:${r.id}:${r.rev}`, prefs));
}

/** 결과 알림(등록 · 거절) — 요청자가 지금 그 시스템을 볼 수 없으면 시스템 · 타입 이름도 사유도 없는 글로(R-28) */
export function resultNotice(ctx: RulesCtx, r: typeof schema.typeRequests.$inferSelect, x: { ab: string; name: string } | { why: string }, sysName: string): NotifyDraft {
  const full = typeResultNotice({ ...r, system: r.systemCode }, x, sysName);
  if (canUser(ctx, ctx.users.find((u) => u.id === r.by), 'model.view', { system: r.systemCode })) return full;
  return { ...full, title: `타입 추가 요청 ${r.id} ${TYPE_REQUEST_STATE_NAME[r.state]}${r.state === 'registered' ? '됨' : ''}`, body: '지금은 볼 수 없는 시스템의 요청이라 내용을 싣지 않았습니다' };
}

/** 시스템 매핑 칸 바꾸기 — fn이 새 매핑을 돌려준 시스템만 rev +1. 행은 코드 순으로 잡는다 */
export async function changeMaps(tx: DbTx, systems: readonly SysRow[], by: string, fn: (s: { code: string; dbms: Dbms; rules: TypeMap }) => TypeMap | null): Promise<void> {
  const codes = systems.map((s) => s.code).sort();
  const cur = new Map((await tx.select().from(TM).where(inArray(TM.systemCode, codes)).orderBy(asc(TM.systemCode)).for('update')).map((r) => [r.systemCode, r]));
  for (const code of codes) {
    const row = cur.get(code);
    const next = fn({ code, dbms: systems.find((s) => s.code === code)!.dbms, rules: (row?.rules ?? {}) as TypeMap });
    if (!next) continue;
    if (row) await tx.update(TM).set({ rules: next, rev: row.rev + 1, updatedAt: new Date(), updatedBy: by }).where(and(eq(TM.systemCode, code)));
    else await tx.insert(TM).values({ systemCode: code, rules: next, rev: 2, updatedBy: by }); // 행이 없을 때의 rev는 1로 읽힌다
  }
}
