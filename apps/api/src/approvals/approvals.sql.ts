import { and, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { latestApprovalPolicy, schema, type DbTx } from '@neodb/db';
import {
  APPR_REVIEW_STEPS, apprActLabel, approvalModelFields, parseApprovalModelSubmitMeta, type Actor, type ApprovalModelFields, type ApprHistAct, type ApprItemStatus, type ApprovalDoc, type ApprovalPolicy, type DictItemOp, type DictKind,
  type DocHistoryEntry, type DocType, type LineStep, type Role, type Step,
} from '@neodb/domain';
import { canUserSeeDoc, orgPolicyOf, type DocVisibility, type RulesCtx, type VisClause } from '@neodb/rules';
import { todayStr } from '../auth/session.service.js';
import type { Db } from '../common/db.provider.js';

/**
 * 결재 문서 읽기(T-P2-202) — 판정 입력(RulesCtx) 적재 · 열람 범위 → SQL(WHERE) · 문서 · 이력 · 항목 적재.
 * 열람 SQL 대응표는 @neodb/rules appr-visibility.ts 머리 주석(10 ~ 15줄)을 그대로 옮겼다 — 같은 답인지는 통합 시험(box=all ↔ canUserSeeDoc)이 확인한다.
 *   reqIs → d.req = $u · histHas → exists(doc_history h where h.doc_id = d.id and h.who = $u) · ccHas → $u = any(d.cc)
 *   types → d.type = any($) · steps → d.step = any($) · systems 'known' → d.system_code is not null · 배열 → d.system_code = any($)
 *   areas → d.area = any($) · lineHas → $s = any(d.line) · reqNot → d.req <> all($)
 *   lastApproverNot{step, ids} → 그 단계의 마지막 승인 이력(act = 'approve', at 최신)의 who · for_id가 ids에 없음(없으면 참)
 */
type Q = Db | DbTx;
const D = schema.documents, H = schema.docHistory, I = schema.docItems, U = schema.users, UR = schema.userRoles, US = schema.userSystems, UA = schema.userAreas;

/* ---------- 열람 범위 → SQL ---------- */

const textArr = (xs: readonly string[]) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;
const anyOf = (col: SQL | typeof D.type, xs: readonly string[]) => (xs.length ? sql`${col} = any(${textArr(xs)})` : sql`false`);

/** 조건 하나(VisClause) → AND 식. 빈 조건은 참 */
export function clauseSql(c: VisClause): SQL {
  const parts: SQL[] = [];
  if (c.reqIs !== undefined) parts.push(sql`${D.req} = ${c.reqIs}`);
  if (c.histHas !== undefined) parts.push(sql`exists (select 1 from ${H} h where h.doc_id = ${D.id} and h.who = ${c.histHas})`);
  if (c.ccHas !== undefined) parts.push(sql`${c.ccHas} = any(${D.cc})`);
  if (c.types) parts.push(anyOf(sql`${D.type}`, c.types));
  if (c.steps) parts.push(anyOf(sql`${D.step}`, c.steps));
  if (c.systems === 'known') parts.push(sql`${D.systemCode} is not null`);
  else if (c.systems) parts.push(anyOf(sql`${D.systemCode}`, c.systems));
  if (c.areas) parts.push(anyOf(sql`${D.area}`, c.areas));
  if (c.lineHas) parts.push(sql`${c.lineHas} = any(${D.line})`);
  if (c.reqNot?.length) parts.push(sql`${D.req} <> all(${textArr(c.reqNot)})`);
  for (const l of c.lastApproverNot ?? []) {
    if (!l.ids.length) continue;
    parts.push(sql`not exists (select 1 from (select h.who, h.for_id from ${H} h where h.doc_id = ${D.id} and h.step = ${l.step} and h.act = 'approve'
      order by h.at desc, h.id desc limit 1) la where la.who = any(${textArr(l.ids)}) or la.for_id = any(${textArr(l.ids)}))`);
  }
  return parts.length ? sql`(${sql.join(parts, sql` and `)})` : sql`true`;
}

/** 열람 범위 → WHERE 식(none = 거짓 · 조건 중 하나라도 맞으면 참) */
export function visibilitySql(v: DocVisibility): SQL {
  if (v.kind === 'none' || !v.any.length) return sql`false`;
  return sql`(${sql.join(v.any.map(clauseSql), sql` or `)})`;
}

/* ---------- 판정 입력 ---------- */

/**
 * 사용자 전체(활성 · 중지 포함 — 결재 후보 · 위임 계산용). 할당 업무 영역(areas — iam.user_areas, T-P2-605)은 영역 id 문자열(소문자 uuid) 순.
 * 위임(deleg) 표는 아직 없다(P4). 판정마다 같은 트랜잭션에서 다시 읽는다(설계 §13.4 · F7-03).
 */
export async function loadUsers(db: Q): Promise<Array<Actor & { sessRev: number }>> {
  const rows = await db.select({
    u: U,
    roles: sql<Role[]>`coalesce((select array_agg(r.role) from ${UR} r where r.user_id = ${U.id}), '{}')`,
    systems: sql<string[]>`coalesce((select array_agg(y.system_code) from ${US} y where y.user_id = ${U.id}), '{}')`,
    areas: sql<string[]>`coalesce((select array_agg(a.area_id::text order by a.area_id) from ${UA} a where a.user_id = ${U.id}), '{}')`,
  }).from(U);
  return rows.map(({ u, roles, systems, areas }) => ({
    id: u.id, name: u.name, roles, systems, areas, status: u.status, kind: u.kind, until: u.until ?? undefined, viewScope: u.viewScope ?? undefined, pwTemp: u.pwTemp, sessRev: u.sessRev,
  }));
}

export interface PolicyRow extends ApprovalPolicy { updatedAt: Date | null; updatedBy: string | null }

/** 지금 결재 정책(최신 판, 없으면 ver 0 기본 — @neodb/domain DEFAULT_APPROVAL_POLICY · 조각 approvalsGetPolicy) */
export async function loadPolicy(db: Q): Promise<PolicyRow> {
  const p = await latestApprovalPolicy(db);
  if (!p) return { ver: 0, finalDict: true, selfAppr: true, updatedAt: null, updatedBy: null };
  const [m] = await db.select({ at: schema.orgPolicies.createdAt, by: schema.orgPolicies.createdBy }).from(schema.orgPolicies).where(eq(schema.orgPolicies.ver, p.ver));
  return { ...p, updatedAt: m?.at ?? null, updatedBy: m?.by ?? null };
}

/** RulesCtx — 오늘 · 결재 정책(+ 시스템별 모델 최종 승인) · 사용자 전체 · 영역 → 시스템 */
export async function loadRulesCtx(db: Q): Promise<{ ctx: RulesCtx; policy: PolicyRow; users: Map<string, Actor & { sessRev: number }> }> {
  const [policy, users, systems, areas] = await Promise.all([
    loadPolicy(db),
    loadUsers(db),
    db.select({ code: schema.systems.code, finalModel: schema.systems.finalModel }).from(schema.systems).where(isNull(schema.systems.deletedAt)),
    db.select({ id: schema.areas.id, systemCode: schema.areas.systemCode }).from(schema.areas),
  ]);
  const areaSys = new Map(areas.map((a) => [a.id, a.systemCode]));
  const ctx: RulesCtx = { today: todayStr(), org: orgPolicyOf(policy, systems), users, systemOfArea: (a) => areaSys.get(a) ?? null };
  return { ctx, policy, users: new Map(users.map((u) => [u.id, u])) };
}

/* ---------- 문서 ---------- */

export interface DocRow {
  id: string; type: DocType; step: Step; line: LineStep[]; systemCode: string | null; policyVer: number; req: string; cc: string[];
  key: string; area: string | null; title: string; why: string; rev: number; createdAt: Date; doneAt: Date | null;
  /** 모델: 제출한 모델 버전 · 제출 사본(부수 효과 포트 — model-effects.ts). 사전: null */
  modelVer: number | null; snapshotId: string | null; snapshotHash: string | null;
  /** 신청 시각을 DB 정밀도(마이크로초) 그대로 — UTC ISO 'YYYY-MM-DDTHH:MI:SS.ffffffZ'(목록 커서 · 대기함 쪽 나눔. Date는 밀리초로 줄어든다) */
  createdUs: string;
}
export interface HistRow { docId: string; at: Date; step: Step; act: ApprHistAct | 'submit'; who: string; forId: string | null; self: boolean; why: string; items: string[] }
export interface ItemRow {
  key: string; seq: number; kind: DictKind; op: DictItemOp; itemId: string | null; itemVer: number | null; name: string; abbr: string;
  after: Record<string, unknown> | null; before: Record<string, unknown> | null; dep: string[]; status: ApprItemStatus; rejectWhy: string | null;
}

export const DOC_COLS = {
  id: D.id, type: D.type, step: D.step, line: D.line, systemCode: D.systemCode, policyVer: D.policyVer, req: D.req, cc: D.cc,
  key: D.key, area: D.area, title: D.title, why: D.why, rev: D.rev, createdAt: D.createdAt, doneAt: D.doneAt,
  modelVer: D.modelVer, snapshotId: D.snapshotId, snapshotHash: D.snapshotHash,
  createdUs: sql<string>`to_char(${D.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
};

export async function loadDoc(db: Q, id: string, forUpdate = false): Promise<DocRow | undefined> {
  const q = db.select(DOC_COLS).from(D).where(eq(D.id, id));
  const [r] = forUpdate ? await q.for('update') : await q;
  return r as DocRow | undefined;
}

export async function loadHist(db: Q, ids: readonly string[]): Promise<Map<string, HistRow[]>> {
  const out = new Map<string, HistRow[]>(ids.map((i) => [i, []]));
  if (!ids.length) return out;
  const rows = await db.select({ docId: H.docId, at: H.at, step: H.step, act: H.act, who: H.who, forId: H.forId, self: H.self, why: H.why, items: H.items })
    .from(H).where(inArray(H.docId, [...ids])).orderBy(H.at, H.id);
  for (const r of rows) out.get(r.docId)!.push(r as HistRow);
  return out;
}

export async function loadItems(db: Q, id: string): Promise<ItemRow[]> {
  const rows = await db.select({
    key: I.key, seq: I.seq, kind: I.kind, op: I.op, itemId: I.itemId, itemVer: I.itemVer, name: I.name, abbr: I.abbr,
    after: I.after, before: I.before, dep: I.dep, status: I.status, rejectWhy: I.rejectWhy,
  }).from(I).where(eq(I.docId, id)).orderBy(I.seq);
  return rows as ItemRow[];
}

/** 이력 행 → 판정용 이력(rules daIds · bizIds가 ‘승인’ 문구로 단계 승인자를 찾는다 — apprActLabel) */
export const histEntry = (h: HistRow): DocHistoryEntry => ({
  step: h.step,
  act: h.act === 'submit' ? '신청' : apprActLabel(h.step, h.act),
  whoId: h.who,
  ...(h.forId ? { forId: h.forId } : {}),
  ...(h.self ? { self: true } : {}),
});

/** 문서 행 + 이력 → 판정용 ApprovalDoc(시스템 = 신청 당시 스냅샷) */
export const toApprovalDoc = (d: DocRow, hist: readonly HistRow[]): ApprovalDoc => ({
  id: d.id, type: d.type, step: d.step, req: d.req, cc: [...d.cc], line: [...d.line],
  ...(d.area ? { area: d.area } : {}),
  ...(d.systemCode ? { sysAt: { code: d.systemCode } } : {}),
  hist: hist.map(histEntry),
});

/** 목록 정렬 — 신청 시각 최신 → 신청번호 큰 것. 커서 = 그 페이지 마지막 (시각 — 마이크로초 그대로(createdUs), 번호). 키셋 비교도 (시각, 번호) */
export const LIST_ORDER = [desc(D.createdAt), desc(D.id)] as const;
export const afterCursor = (c: { at: string; id: string }) => sql`(${D.createdAt}, ${D.id}) < (${c.at}::timestamptz, ${c.id})`;

/* ---------- 사전 상세 진행 중 신청(dict.service pending) ---------- */

/** 사전 상세 pending 한 칸 — 볼 수 없는 결재 중 문서는 visible: false로 ‘다른 신청이 진행 중’만(번호 · 단계 · 신청자 숨김, R-07) */
export interface DictPending { visible: boolean; docId: string | null; step: Step | null; op: DictItemOp | null; req: string | null; reqName: string | null }

/**
 * 그 항목(종류 · ID)을 수정 예약한 결재 중 문서 — 열람 판정(canUserSeeDoc)을 거친다. 신규(추가) 예약은 아직 항목 ID가 없어 해당 없음.
 * 예약은 결재 중 문서에만 남는다(반려 · 회수 · 반영 때 같은 트랜잭션에서 해제) — 그래도 단계로 한 번 더 거른다.
 */
export async function pendingForItem(db: Q, actor: Actor, kind: DictKind, itemId: string): Promise<DictPending[]> {
  const R = schema.itemReservations;
  const rows = await db.select({ ...DOC_COLS, op: I.op })
    .from(R).innerJoin(D, eq(D.id, R.docId)).innerJoin(I, and(eq(I.docId, R.docId), eq(I.key, R.itemKey)))
    .where(and(eq(R.res, 'edit'), eq(R.kind, kind), eq(R.itemId, itemId), inArray(D.step, [...APPR_REVIEW_STEPS])))
    .orderBy(D.createdAt, D.id);
  if (!rows.length) return [];
  const { ctx, users } = await loadRulesCtx(db);
  const hist = await loadHist(db, rows.map((r) => r.id));
  const me = users.get(actor.id) ?? actor;
  return rows.map((r) => {
    const visible = canUserSeeDoc(ctx, me, toApprovalDoc(r as DocRow, hist.get(r.id) ?? []));
    return visible
      ? { visible, docId: r.id, step: r.step as Step, op: r.op as DictItemOp, req: r.req, reqName: users.get(r.req)?.name ?? null }
      : { visible, docId: null, step: null, op: null, req: null, reqName: null };
  });
}

/** 신청번호 REQ-<연도>-<4자리 이상> — 부르는 쪽이 'appr:doc-id' 권고 잠금을 먼저 잡는다(목업 nextDocId). 사전 신청 · 모델 확정 신청(602)이 같은 번호 줄을 쓴다 */
export async function nextApprDocId(tx: DbTx): Promise<string> {
  const y = new Date().getFullYear();
  const { rows } = await tx.execute<{ n: number | null }>(sql`select max(substring(id from ${`^REQ-${y}-(\\d+)$`})::int) as n from appr.documents where id ~ ${`^REQ-${y}-\\d+$`}`);
  return `REQ-${y}-${String(Number(rows[0]?.n ?? 0) + 1).padStart(4, '0')}`;
}

/**
 * 결재 상세 모델 칸(F-519 — @neodb/domain approvalModelFields). 연결 용어 신청(submit_meta.linkedReqs)의 사전 문서는 **열람자가 볼 수 있는 것만**
 * (canUserSeeDoc — 설계 §13.2) 지금 단계를 넘긴다 — 못 보거나 없으면 docId · step 둘 다 null(TP2602a2-01 — 숨겨진 사전 결재의 존재 · 진행을 드러내지 않음).
 */
export async function modelFieldsOf(db: Q, ctx: RulesCtx, me: Actor, d: DocRow): Promise<ApprovalModelFields | Record<string, never>> {
  const [r] = await db.select({ snapshotLegacy: D.snapshotLegacy, submitMeta: D.submitMeta }).from(D).where(eq(D.id, d.id));
  const meta = parseApprovalModelSubmitMeta(r?.submitMeta ?? null);
  const ids = [...new Set((meta?.linkedReqs ?? []).map((l) => l.docId).filter((x): x is string => !!x))];
  const visible: Record<string, Step> = {};
  if (ids.length) {
    const docs = (await db.select(DOC_COLS).from(D).where(inArray(D.id, ids))) as DocRow[];
    const hist = await loadHist(db, docs.map((x) => x.id));
    for (const x of docs) if (canUserSeeDoc(ctx, me, toApprovalDoc(x, hist.get(x.id) ?? []))) visible[x.id] = x.step;
  }
  return approvalModelFields({ type: d.type, modelVer: d.modelVer, snapshotId: d.snapshotId, snapshotHash: d.snapshotHash, snapshotLegacy: r?.snapshotLegacy ?? false, submitMeta: r?.submitMeta ?? null }, visible);
}
