import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { judgeIdKey, judgeNameKey, type Actor, type DictKind } from '@neodb/domain';
import { visibleSystems, type RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { docsOfSnapshots } from '../model-versions/model-versions.sql.js';
import { snapshotDocAccess } from '../model-versions/visible-doc.js';

/**
 * 사전 항목 사용처(T-P2-G6F11 — 목업 app.js usageOf · dictionary.html usageHtml ‘위치 › 엔터티 · 컬럼’).
 * 원천 = 판정 투영(설계 §13.3 — model.judge_refs 역참조 색인 → attr_idx · entity_idx). 투영은 조회용이라 삭제 제한 같은 판정은 원본에서 다시 한다.
 * - 키: 항목 id(judgeIdKey) + 용어 · 엔터티 용어는 이름 키도(같은 이름을 쓰는 속성 — 목업 byName). 색인 judge_refs_ref_idx(ref_kind, ref_key)를 탄다.
 * - 열람(§13.2 · R-11): 실행자가 **볼 수 있는 버전을 먼저 고른 뒤**(visibleVersions — 범위 밖 시스템 · 지운 영역 · 남의 결재 중 사본 제외) 그 안에서만 역참조를 읽는다.
 *   신청자 · 결재선 밖의 사람에게 결재 중 사본의 엔터티명 · 컬럼명은 보이지 않고(마지막 확정본 · 작업본만), 건수에도 세지 않는다.
 * - 상세 목록은 영역마다 볼 수 있는 **가장 새 버전**의 행, 영향 집계(doc-impact)는 볼 수 있는 버전 전부를 상태별로.
 */
export interface DictUsage {
  /** attr = 모델 속성(컬럼) · entity = 엔터티(테이블) */
  kind: 'attr' | 'entity';
  systemCode: string;
  areaId: string;
  areaName: string;
  ver: number;
  /** 그 버전의 상태 — edit(작업본) · review(결재 중) · confirmed(확정본). 목업 ‘담기 전에 영향(작업본 · 결재 중 · 확정본)’ */
  state: 'edit' | 'review' | 'confirmed';
  entityId: string;
  entityName: string;
  /** 속성 id(엔터티 행은 엔터티 id) */
  itemId: string;
  name: string;
  phys: string;
  /** 결재 문서 번호(T-P3-040 · F-1069 — 목업 app.js 688 결재 중 줄) — state = review면 그 버전을 올린 진행 중 문서 중 실행자가 볼 수 있는 가장 최근 것, 그 밖은 null.
   *  결재 중 사본을 볼 수 없는 사람에게는 행 자체가 없다(visibleVersions) — 번호도 같은 가림 규칙. */
  docId: string | null;
}
export interface DictUsageList { items: DictUsage[]; total: number }

/** 사전 종류 → 역참조 색인 종류(model.judge_refs.ref_kind) */
const refKind = (kind: DictKind): string => (kind === 'entity-term' ? 'entity_term' : kind);
/** 이름으로도 거는 종류 — 용어 이름 = 속성 이름, 엔터티 용어 이름 = 엔터티 이름 */
const BY_NAME: ReadonlySet<DictKind> = new Set<DictKind>(['term', 'entity-term']);

/** 상세에 싣는 사용처 최대 건수(total은 볼 수 있는 전체 수) */
export const USAGE_MAX = 50;

type Row = { kind: 'attr' | 'entity'; area_id: string; ver: number; ent_id: string; ent_name: string | null; item_id: string; name: string; phys: string };

export function usageKeys(kind: DictKind, item: { id: string | null; name: string }): string[] {
  return [...(item.id ? [judgeIdKey(item.id)] : []), ...(BY_NAME.has(kind) && item.name ? [judgeNameKey(item.name)] : [])];
}

type VerRow = { area_id: string; ver: number; state: DictUsage['state']; snapshot_id: string | null; system_code: string; area_name: string };
export interface VisibleVersion { areaId: string; ver: number; state: DictUsage['state']; systemCode: string; areaName: string; /** review면 볼 수 있는 진행 중 문서 번호, 그 밖은 null */ docId: string | null }

/**
 * 실행자가 볼 수 있는 모델 버전(투영이 있는 것) — 사용처를 읽기 **전에** 고른다(TPG6F11-01, 설계 §13.2).
 * ① 지운 영역 제외 ② 조회 범위(model.view) 밖 시스템 제외 ③ 결재 중(review) 버전은 그 제출 사본의 진행 중 결재 문서를 볼 수 있는 사람(신청자 · 결재선)만 —
 *    모델 버전 조회 · 표준 맞추기 목록과 같은 함수(model-versions visible-doc snapshotDocAccess · 지금 DB의 계정). 그 밖의 사람은 확정본 · 작업본만.
 */
export async function visibleVersions(q: Db | DbTx, ctx: RulesCtx, actor: Actor): Promise<VisibleVersion[]> {
  const r = await q.execute(sql`
    select h.area_id, h.ver, mv.state, mv.snapshot_id, ar.system_code, ar.name as area_name
    from model.judge_heads h join model.model_versions mv on mv.area_id = h.area_id and mv.ver = h.ver
      join catalog.areas ar on ar.id = h.area_id and ar.deleted_at is null`);
  const all = (r as unknown as { rows: VerRow[] }).rows;
  const vis = new Set(visibleSystems(ctx, actor, 'model.view', [...new Set(all.map((x) => x.system_code))]));
  const inScope = all.filter((x) => vis.has(x.system_code));
  const review = inScope.filter((x) => x.state === 'review');
  const seenReview = new Map<string, string | null>();
  if (review.length) {
    const { ctx: rctx, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    const snaps = review.map((x) => x.snapshot_id).filter((x): x is string => !!x);
    const docs = await docsOfSnapshots(q, snaps);
    for (const v of review) {
      const acc = v.snapshot_id ? snapshotDocAccess(rctx, me, { snapshotId: v.snapshot_id, version: { state: v.state, snapshotId: v.snapshot_id }, docs: docs.get(v.snapshot_id) ?? [] }) : null;
      // 번호 = 열람 판정이 고른 그 문서(볼 수 있는 진행 중 문서 중 가장 최근) — 볼 수 없는 문서 번호는 내보내지 않는다
      if (acc) seenReview.set(`${v.area_id}:${v.ver}`, acc.kind === 'review' ? acc.docId : null);
    }
  }
  return inScope.filter((x) => x.state !== 'review' || seenReview.has(`${x.area_id}:${x.ver}`))
    .map((x) => ({ areaId: x.area_id, ver: Number(x.ver), state: x.state, systemCode: x.system_code, areaName: x.area_name, docId: x.state === 'review' ? seenReview.get(`${x.area_id}:${x.ver}`) ?? null : null }));
}

/**
 * 투영 원본 대조(TPG6F16-01) — 그 버전의 투영 머리가 **열람 판정을 통과한 원본**에서 지어졌을 때만 행을 읽는다(mv = model.model_versions 별칭).
 * 유효 원본: edit = 작업본(src_kind work) · review · confirmed = 지금 버전의 사본(snapshot_id)의 해시와 같은 사본(src_kind snap · snap_hash).
 * 같은 버전을 다시 제출하면 사본 id · 해시가 바뀌는데 투영은 비동기로 다시 지어진다 — 그 사이 남은 옛 사본(또는 작업본)의 투영은 **건수에서 뺀다**
 * (다른 버전으로 대신 세거나 옛 수를 내지 않는다 — 다시 지으면 다시 센다). judge-store validSource와 같은 짝.
 */
export const SRC_OK = sql`exists (
  select 1 from model.judge_heads jh left join model.snapshots js on js.id = mv.snapshot_id
  where jh.area_id = mv.area_id and jh.ver = mv.ver
    and case when mv.state = 'edit' then jh.src_kind = 'work' else jh.src_kind = 'snap' and js.hash is not null and jh.snap_hash = js.hash end)`;

/**
 * 사용처 행 — 볼 수 있는 버전 안에서만 역참조를 읽는다. all = 볼 수 있는 버전 전부(작업본 · 결재 중 · 확정본 — 영향 집계용),
 * current = 영역마다 볼 수 있는 가장 새 버전의 행(상세 ‘사용처’ · 사용 여부). 순서 = 시스템 · 영역 · 버전(새것 먼저) · 엔터티 · 이름.
 */
export async function loadUsageRows(db: Db | DbTx, ctx: RulesCtx, actor: Actor, kind: DictKind, item: { id: string | null; name: string }): Promise<{ all: DictUsage[]; current: DictUsage[] }> {
  const keys = usageKeys(kind, item);
  if (!keys.length) return { all: [], current: [] };
  // 열람 판정(버전 상태 · 결재 문서)과 투영 읽기를 **같은 스냅샷**으로(TPG6F11-R1-01): 읽기 전용 REPEATABLE READ 트랜잭션 하나.
  // 두 읽기 사이에 그 버전이 작업본 → 결재 사본으로 바뀌어도 사본의 내용이 앞 판정을 이어받지 않는다. 이미 트랜잭션 안(DbTx)이면 그 트랜잭션의 스냅샷을 쓴다.
  return inSnapshot(db, (q) => usageRowsIn(q, ctx, actor, kind, keys));
}

const SNAPSHOT = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;
/** 부른 쪽이 이미 트랜잭션이면 그대로, 아니면 읽기 전용 REPEATABLE READ 트랜잭션을 연다 */
export function inSnapshot<T>(db: Db | DbTx, fn: (q: Db | DbTx) => Promise<T>): Promise<T> {
  return 'rollback' in db ? fn(db) : (db as Db).transaction((tx) => fn(tx as unknown as DbTx), SNAPSHOT);
}

async function usageRowsIn(q: Db | DbTx, ctx: RulesCtx, actor: Actor, kind: DictKind, keys: readonly string[]): Promise<{ all: DictUsage[]; current: DictUsage[] }> {
  const vers = await visibleVersions(q, ctx, actor);
  return (await usageRowsMany(q, vers, [{ kind, keys }]))[0]!;
}

/**
 * 여러 항목의 사용처 행을 한 문장으로(F-731 ① · TPG6F16-05) — 볼 수 있는 버전(vers — 부르는 쪽이 같은 스냅샷에서 한 번 고른 것) 안에서 항목마다
 * loadUsageRows와 같은 행 · 같은 순서. 결과는 입력 순서 그대로. 키는 (항목 번호, 역참조 종류, 키) 목록 하나로 넘긴다
 */
export async function usageRowsMany(q: Db | DbTx, vers: readonly VisibleVersion[], items: ReadonlyArray<{ kind: DictKind; keys: readonly string[] }>): Promise<Array<{ all: DictUsage[]; current: DictUsage[] }>> {
  const out = items.map(() => ({ all: [] as DictUsage[], current: [] as DictUsage[] }));
  const want = items.flatMap((it, i) => it.keys.map((key) => ({ i, rk: refKind(it.kind), key })));
  if (!vers.length || !want.length) return out;
  const r = await q.execute(sql`
    with vis as (
      -- 판정한 그 상태 그대로인 버전만(같은 SQL에서 한 번 더 — 스냅샷이 어긋나는 경로가 생겨도 상태가 바뀐 버전의 행은 나오지 않는다)
      select t.a::uuid as area_id, t.v as ver
      from unnest(${sql.param(vers.map((x) => x.areaId))}::text[], ${sql.param(vers.map((x) => x.ver))}::int[], ${sql.param(vers.map((x) => x.state))}::text[]) as t(a, v, s)
        join model.model_versions mv on mv.area_id = t.a::uuid and mv.ver = t.v and mv.state = t.s
      where ${SRC_OK}
    ), want as (
      select * from unnest(${sql.param(want.map((x) => x.i))}::int[], ${sql.param(want.map((x) => x.rk))}::text[], ${sql.param(want.map((x) => x.key))}::text[]) as w(i, ref_kind, ref_key)
    ), hit as (
      select distinct w.i, r.area_id, r.ver, r.item_id
      from want w join model.judge_refs r on r.ref_kind = w.ref_kind and r.ref_key = w.ref_key
        join vis on vis.area_id = r.area_id and vis.ver = r.ver
    )
    select h.i, 'attr' as kind, a.area_id, a.ver, a.ent_id, e.name as ent_name, a.item_id, a.name, a.phys
    from hit h join model.attr_idx a on a.area_id = h.area_id and a.ver = h.ver and a.item_id = h.item_id
      left join model.entity_idx e on e.area_id = a.area_id and e.ver = a.ver and e.item_id = a.ent_id
    union all
    select h.i, 'entity', e.area_id, e.ver, e.item_id, e.name, e.item_id, e.name, e.phys
    from hit h join model.entity_idx e on e.area_id = h.area_id and e.ver = h.ver and e.item_id = h.item_id`);
  const byVer = new Map(vers.map((v) => [`${v.areaId}:${v.ver}`, v]));
  const newest = new Map<string, number>();
  for (const v of vers) newest.set(v.areaId, Math.max(newest.get(v.areaId) ?? 0, v.ver));
  for (const x of (r as unknown as { rows: Array<Row & { i: number }> }).rows) {
    const v = byVer.get(`${x.area_id}:${Number(x.ver)}`);
    const o = out[Number(x.i)];
    if (v && o) o.all.push({ kind: x.kind, systemCode: v.systemCode, areaId: x.area_id, areaName: v.areaName, ver: v.ver, state: v.state, entityId: x.ent_id, entityName: x.ent_name ?? '', itemId: x.item_id, name: x.name, phys: x.phys, docId: v.docId });
  }
  for (const o of out) {
    o.all.sort((a, b) => cmp(a.systemCode, b.systemCode) || cmp(a.areaName, b.areaName) || cmp(a.areaId, b.areaId) || b.ver - a.ver || cmp(a.entityName, b.entityName) || cmp(a.name, b.name) || cmp(a.itemId, b.itemId));
    o.current = o.all.filter((x) => newest.get(x.areaId) === x.ver);
  }
  return out;
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * 사용처 목록(상세) — 영역마다 볼 수 있는 가장 새 버전의 행. limit을 넘는 행은 total에만 센다(목록 · 건수 · 자르기 모두 같은 열람 필터 뒤).
 */
export async function loadUsages(q: Db | DbTx, ctx: RulesCtx, actor: Actor, kind: DictKind, item: { id: string | null; name: string }, limit = USAGE_MAX): Promise<DictUsageList> {
  const { current } = await loadUsageRows(q, ctx, actor, kind, item);
  return { total: current.length, items: current.slice(0, limit) };
}

/**
 * 검색 한 쪽의 사용 수(DictSearchItem.use — T-P2-G6F16) — 상세 usageTotal과 같은 규칙을 여러 항목에 한 번에:
 * 볼 수 있는 버전을 먼저 고르고(visibleVersions — 범위 밖 시스템 · 지운 영역 · 남의 결재 중 사본 제외) 영역마다 가장 새 버전 안에서만 역참조를 센다.
 * 키 = `${kind}:${id}`. 쓰는 곳이 없는 항목은 맵에 없다(0).
 */
export async function loadUseCounts(db: Db | DbTx, ctx: RulesCtx, actor: Actor, items: ReadonlyArray<{ kind: DictKind; id: string; name: string }>): Promise<Map<string, number>> {
  if (!items.length) return new Map();
  return inSnapshot(db, async (q) => {
    const out = new Map<string, number>();
    const vers = await visibleVersions(q, ctx, actor);
    const newest = new Map<string, VisibleVersion>();
    for (const v of vers) if ((newest.get(v.areaId)?.ver ?? 0) < v.ver) newest.set(v.areaId, v);
    const cur = [...newest.values()];
    if (!cur.length) return out;
    const keys = items.flatMap((it, i) => usageKeys(it.kind, it).map((k) => ({ i, rk: refKind(it.kind), key: k })));
    if (!keys.length) return out;
    // T-P3-118: 키(want)에서 출발해 키마다 역참조 색인(judge_refs_ref_idx)을 탄다(LATERAL) — 예전 join은 vis(unnest) 추정이 1행이라
    // 볼 수 있는 버전의 역참조 전부(모델 컬럼 4,300개 = 2.8만 행)를 키 목록(약 200)과 하나씩 맞춰(약 590만 번) 쪽마다 0.5 ~ 2초가 걸렸다.
    // 세는 규칙은 그대로: 볼 수 있는 가장 새 버전(vis) 안 · 속성 · 엔터티 색인에 있는 항목만 · 키(i)마다 (영역, 버전, 항목) 한 번.
    const r = await q.execute(sql`
      with vis as (
        select t.a::uuid as area_id, t.v as ver
        from unnest(${sql.param(cur.map((x) => x.areaId))}::text[], ${sql.param(cur.map((x) => x.ver))}::int[], ${sql.param(cur.map((x) => x.state))}::text[]) as t(a, v, s)
          join model.model_versions mv on mv.area_id = t.a::uuid and mv.ver = t.v and mv.state = t.s
        where ${SRC_OK}
      ), want as (
        select * from unnest(${sql.param(keys.map((x) => x.i))}::int[], ${sql.param(keys.map((x) => x.rk))}::text[], ${sql.param(keys.map((x) => x.key))}::text[]) as w(i, ref_kind, ref_key)
      ), hit as (
        select distinct w.i, r.area_id, r.ver, r.item_id
        from want w cross join lateral (
          select r.area_id, r.ver, r.item_id from model.judge_refs r
          where r.ref_kind = w.ref_kind and r.ref_key = w.ref_key
            and exists (select 1 from vis where vis.area_id = r.area_id and vis.ver = r.ver)
        ) r
      )
      select h.i, count(*)::int as n from hit h
      where exists (select 1 from model.attr_idx a where a.area_id = h.area_id and a.ver = h.ver and a.item_id = h.item_id)
         or exists (select 1 from model.entity_idx e where e.area_id = h.area_id and e.ver = h.ver and e.item_id = h.item_id)
      group by h.i`);
    for (const x of (r as unknown as { rows: Array<{ i: number; n: number }> }).rows) {
      const it = items[Number(x.i)];
      if (it) out.set(`${it.kind}:${it.id}`, Number(x.n));
    }
    return out;
  });
}

/**
 * 호출자가 볼 수 있는 모델에서 쓰는 참조 키 전부(검색 필터 st=unused — T-P3-008) — ‘역참조 종류|키’(예 term|id:T-1 · term|name:고객번호).
 * loadUseCounts와 같은 규칙: 볼 수 있는 버전 → 영역마다 가장 새 버전 → 속성 · 엔터티 색인에 있는 역참조만. 사전 종류(단어 · 도메인 · 용어 · 엔터티 용어 · 코드)만.
 */
export async function loadUsedRefKeys(db: Db | DbTx, ctx: RulesCtx, actor: Actor): Promise<string[]> {
  return inSnapshot(db, async (q) => {
    const vers = await visibleVersions(q, ctx, actor);
    const newest = new Map<string, VisibleVersion>();
    for (const v of vers) if ((newest.get(v.areaId)?.ver ?? 0) < v.ver) newest.set(v.areaId, v);
    const cur = [...newest.values()];
    if (!cur.length) return [];
    const r = await q.execute(sql`
      with vis as (
        select t.a::uuid as area_id, t.v as ver
        from unnest(${sql.param(cur.map((x) => x.areaId))}::text[], ${sql.param(cur.map((x) => x.ver))}::int[], ${sql.param(cur.map((x) => x.state))}::text[]) as t(a, v, s)
          join model.model_versions mv on mv.area_id = t.a::uuid and mv.ver = t.v and mv.state = t.s
        where ${SRC_OK}
      )
      select distinct r.ref_kind || '|' || r.ref_key as k
      from model.judge_refs r join vis on vis.area_id = r.area_id and vis.ver = r.ver
      where r.ref_kind = any(${sql.param(DICT_REF_KINDS)}::text[])
        and (exists (select 1 from model.attr_idx a where a.area_id = r.area_id and a.ver = r.ver and a.item_id = r.item_id)
          or exists (select 1 from model.entity_idx e where e.area_id = r.area_id and e.ver = r.ver and e.item_id = r.item_id))`);
    return (r as unknown as { rows: Array<{ k: string }> }).rows.map((x) => x.k);
  });
}
const DICT_REF_KINDS = (['word', 'domain', 'term', 'entity-term', 'code'] as const).map(refKind);
