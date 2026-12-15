// 알림 판정 입력 읽기(T-P3-702) — 사용자 전체 · 결재 정책 · 영역 → 시스템(RulesCtx) · 결재 문서.
// apps/api approvals.sql.ts loadRulesCtx · toApprovalDoc과 같은 내용(앱끼리 가져올 수 없음 — intake/plan-context.ts와 같은 사정).
import { asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { latestApprovalPolicy, schema, type Db, type DbTx } from '@neodb/db';
import { apprActLabel, isApprPartAct, kstDate, type Actor, type ApprHistAct, type LineStep, type NotifyPrefs, type Role, type Step } from '@neodb/domain';
import { apprLiveHist, orgPolicyOf, type NotifyApprDoc, type NotifyLiveArea, type RulesCtx } from '@neodb/rules';
import type { NotifyHistRow, NotifyItemRow } from './appr-event.js';

type Q = Db | DbTx;
const U = schema.users, UR = schema.userRoles, US = schema.userSystems, UA = schema.userAreas, D = schema.documents, H = schema.docHistory, I = schema.docItems, P = schema.notifyPrefs;

/**
 * 기관 기준 오늘 = KST 날짜(TP4303-07 · docs/arch/05-api-contract.md 354줄 — 만료 작업 · 메일 발송과 같은 domain kstDate). 서버 시간대를 따르지 않는다:
 * UTC 서버에서 KST 자정을 넘긴 뒤 기한이 지난 계정을 받는 사람으로 세지 않게. now = 주입한 시계(시험)
 */
export async function loadNotifyCtx(db: Q, now: Date = new Date()): Promise<RulesCtx> {
  const policy = await latestApprovalPolicy(db);
  const users = await db.select({
    u: U,
    roles: sql<Role[]>`coalesce((select array_agg(r.role) from ${UR} r where r.user_id = ${U.id}), '{}')`,
    systems: sql<string[]>`coalesce((select array_agg(y.system_code) from ${US} y where y.user_id = ${U.id}), '{}')`,
    areas: sql<string[]>`coalesce((select array_agg(a.area_id::text order by a.area_id) from ${UA} a where a.user_id = ${U.id}), '{}')`,
  }).from(U);
  const systems = await db.select({ code: schema.systems.code, finalModel: schema.systems.finalModel }).from(schema.systems).where(isNull(schema.systems.deletedAt));
  const areaSys = new Map((await db.select({ id: schema.areas.id, code: schema.areas.systemCode }).from(schema.areas)).map((a) => [a.id, a.code]));
  return {
    today: kstDate(now), org: orgPolicyOf(policy, systems), systemOfArea: (a) => areaSys.get(a) ?? null,
    users: users.map(({ u, roles, systems: sys, areas }): Actor => ({ id: u.id, name: u.name, roles, systems: sys, areas, status: u.status, kind: u.kind, until: u.until ?? undefined, viewScope: u.viewScope ?? undefined, pwTemp: u.pwTemp })),
  };
}

export interface LoadedDoc { doc: NotifyApprDoc; batchId: string | null; hist: NotifyHistRow[]; items: NotifyItemRow[] }

export async function loadApprDoc(db: Q, id: string): Promise<LoadedDoc | null> {
  const [d] = await db.select().from(D).where(eq(D.id, id));
  if (!d) return null;
  const rows = await db.select({ id: H.id, act: H.act, who: H.who, forId: H.forId, self: H.self, step: H.step, why: H.why, items: H.items, opId: H.opId }).from(H).where(eq(H.docId, id)).orderBy(asc(H.at), asc(H.id));
  const items = await db.select({ key: I.key, name: I.name, op: I.op, status: I.status }).from(I).where(eq(I.docId, id)).orderBy(asc(I.seq));
  const live = apprLiveHist(rows.map((h) => ({ ...h, step: h.step as Step, whoId: h.who }))).filter((h) => isApprPartAct(h.act));
  return {
    batchId: d.batchId, items, hist: rows.map((h) => ({ ...h, id: Number(h.id) })),
    doc: {
      id: d.id, type: d.type, step: d.step as Step, req: d.req, cc: [...d.cc], line: [...d.line] as LineStep[], title: d.title,
      ...(d.area ? { area: d.area } : {}), ...(d.systemCode ? { sysAt: { code: d.systemCode } } : {}), ...(d.modelVer !== null ? { modelVer: d.modelVer } : {}),
      hist: live.map((h) => ({ step: h.step, act: apprActLabel(h.step, h.act as ApprHistAct), whoId: h.who, ...(h.forId ? { forId: h.forId } : {}), ...(h.self ? { self: true } : {}) })),
    },
  };
}

/** 지금 살아 있는 영역(지워졌거나 없으면 null) — live = 지금 소속 시스템(@neodb/rules NotifyLiveArea) */
export async function loadArea(db: Q, id: string): Promise<{ areaId: string; areaName: string; live: NotifyLiveArea; owner: string | null } | null> {
  const A = schema.areas;
  const [a] = await db.select({ areaId: A.id, areaName: A.name, systemCode: A.systemCode, owner: A.owner, deletedAt: A.deletedAt }).from(A).where(eq(A.id, id));
  return a && !a.deletedAt ? { areaId: a.areaId, areaName: a.areaName, live: { systemCode: a.systemCode }, owner: a.owner } : null;
}

/** 끈 것만 — 행이 없는 사람은 모두 받음 */
export async function loadPrefs(db: Q, ids: readonly string[]): Promise<Map<string, NotifyPrefs>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: P.userId, appOff: P.appOff, mailOff: P.mailOff }).from(P).where(inArray(P.userId, [...ids]));
  return new Map(rows.map((r) => [r.id, { appOff: r.appOff as NotifyPrefs['appOff'], mailOff: r.mailOff as NotifyPrefs['mailOff'] }]));
}

/** 후보 재검토(MD-43) 한 영역 — 그 영역에서 나온 후보 가운데 이 문서로 반영된 이름(가나다 순) */
export interface CandReviewArea { areaId: string; areaName: string; live: NotifyLiveArea; names: string[] }

// 열람권 없는 받는 사람 문구(candReviewBlindText)는 @neodb/domain notify.ts로 옮겼다(F-1530 · T-P5-001) — handlers.ts가 domain 것을 쓴다

/** loadCandReview 질의 한 줄 — 후보 하나의 발생 위치 영역(같은 후보 · 영역은 여러 줄일 수 있다) */
export type CandReviewRow = { area_id: string; area_name: string; system_code: string; cand_id: string; name: string };

/**
 * 영역별로 묶는다(F-1528) — 후보 ID 기준으로 한 번씩: 같은 영역에 같은 이름의 단어 후보 · 용어 후보가 함께 반영되면 두 건(이름도 두 번), 같은 후보의
 * 여러 발생 위치는 한 건. 이름은 가나다 순, 영역은 id 순.
 */
export function groupCandReview(rows: readonly CandReviewRow[]): CandReviewArea[] {
  const by = new Map<string, CandReviewArea & { cands: Map<string, string> }>();
  for (const r of rows) {
    const g = by.get(r.area_id) ?? by.set(r.area_id, { areaId: r.area_id, areaName: r.area_name, live: { systemCode: r.system_code }, names: [], cands: new Map() }).get(r.area_id)!;
    g.cands.set(r.cand_id, r.name);
  }
  return [...by.values()]
    .map(({ cands, ...g }) => ({ ...g, names: [...cands.values()].sort((x, y) => x.localeCompare(y, 'ko')) }))
    .sort((x, y) => x.areaId.localeCompare(y.areaId));
}

/**
 * 이 문서로 반영된 후보(연결 항목 applied · DA가 닫지 않음)의 발생 위치를 지금 살아 있는 영역별로 묶는다(MD-43 · T-P4-G6S9).
 * 지운 영역 · 사용 중지(off — 읽기 전용) 영역 · 영역 없는 위치(영역이 지워져 null)는 뺀다. 같은 후보가 한 영역에 여러 위치여도 한 건 — 후보 ID 기준(F-1528, groupCandReview).
 */
export async function loadCandReview(db: Q, docId: string): Promise<CandReviewArea[]> {
  const rows = (await db.execute<CandReviewRow>(sql`
    select distinct a.id::text as area_id, a.name as area_name, a.system_code, c.id::text as cand_id, c.name
      from dict.candidates c
      join appr.doc_items i on i.doc_id = c.doc_id and i.key = c.doc_item_key
      join dict.candidate_places p on p.cand_id = c.id
      join catalog.areas a on a.id = p.area_id
     where c.doc_id = ${docId} and c.closed is null and i.status = 'applied' and a.deleted_at is null and not a.off`)).rows;
  return groupCandReview(rows);
}

/**
 * 영역 담당 모델러(T-P5-404 · rules libChangedNotices의 modelers) — 영역 담당(catalog.areas.owner) + 할당(iam.user_areas). id 순 · 겹침 없음.
 * 권한(model.edit) · 열람은 rules가 다시 거른다 — 여기서는 후보만.
 */
export async function loadAreaModelers(db: Q, areaId: string): Promise<string[]> {
  const rows = (await db.execute<{ id: string }>(sql`
    select owner as id from catalog.areas where id = ${areaId}::uuid and owner is not null
    union select user_id as id from iam.user_areas where area_id = ${areaId}::uuid`)).rows;
  return [...new Set(rows.map((r) => r.id))].sort();
}

/**
 * 원본 영역 확정본(ver)의 엔터티 이름(T-P5-404 — 알림 문구). 그 판이 확정본이 아니거나 사본이 없으면 빈 맵(부르는 쪽이 id를 그대로 쓴다).
 * 지운 엔터티(del)도 이름은 싣는다 — 알림은 그 판의 등록 엔터티만 가리킨다(rules libraryNotifyTargets).
 */
export async function loadConfirmedEntityNames(db: Q, areaId: string, ver: number): Promise<Map<string, string>> {
  const rows = (await db.execute<{ id: string; name: string }>(sql`
    select e->>'id' as id, coalesce(e->>'name', '') as name
      from model.model_versions v join model.snapshots s on s.id = v.snapshot_id
      cross join lateral jsonb_array_elements(case when jsonb_typeof(s.body->'entities') = 'array' then s.body->'entities' else '[]'::jsonb end) e
     where v.area_id = ${areaId}::uuid and v.ver = ${ver} and v.state = 'confirmed'`)).rows;
  return new Map(rows.filter((r) => r.id).map((r) => [r.id, r.name || r.id]));
}
