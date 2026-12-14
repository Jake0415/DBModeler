import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { latestApprovalPolicy, loadJudgeActors, loadJudgeOrgRows, schema, type DbTx } from '@neodb/db';
import {
  APPR_PART_ACTS, APPR_REVIEW_STEPS, APPR_UNDO_HIST_ACT, OPS_GOAL_DEFAULT, apprActLabel, isApprPartAct, approvalModelFields, parseApprovalModelSubmitMeta, type Actor, type ApprovalModelFields, type ApprHistAct, type ApprItemKind, type ApprItemStatus, type ApprovalDoc, type ApprovalPolicy, type DictItemOp, type DictKind,
  type DocHistoryEntry, type DocType, type LineStep, type Role, type Step,
} from '@neodb/domain';
import { apprLiveHist, canUserSeeDoc, rulesCtxFrom, type DocVisibility, type RulesCtx, type VisClause } from '@neodb/rules';
import { todayStr } from '../auth/session.service.js';
import type { Db } from '../common/db.provider.js';

/**
 * 결재 문서 읽기(T-P2-202) — 판정 입력(RulesCtx) 적재 · 열람 범위 → SQL(WHERE) · 문서 · 이력 · 항목 적재.
 * 열람 SQL 대응표는 @neodb/rules appr-visibility.ts 머리 주석(10 ~ 15줄)을 그대로 옮겼다 — 같은 답인지는 통합 시험(box=all ↔ canUserSeeDoc)이 확인한다.
 *   reqIs → d.req = $u · histHas → exists(doc_history h where h.doc_id = d.id and h.who = $u and h.act = any(APPR_PART_ACTS) — 결재 행위 행만, T-P2-G6F16) · ccHas → $u = any(d.cc)
 *   types → d.type = any($) · steps → d.step = any($) · systems 'known' → d.system_code is not null · 배열 → d.system_code = any($)
 *   areas → d.area = any($) · lineHas → $s = any(d.line) · reqNot → d.req <> all($)
 *   lastApproverNot{step, ids} → 그 단계의 마지막 승인 이력(act = 'approve', at 최신)의 who · for_id가 ids에 없음(없으면 참)
 */
type Q = Db | DbTx;

/**
 * 이력 시각(TP4202-R02) — 문서 행 잠금을 얻은 뒤 이 행을 쓰는 순간(clock_timestamp). 열 기본값 now()는 트랜잭션 시작 시각이라,
 * 잠금을 기다리는 사이 확정된 위임 종료(iam.delegations.ended_at — 같은 DB 시계)보다 단계 진입이 앞선 것처럼 기록된다(stepEnteredAt · proxyDenyError).
 * 이력을 쓰는 곳은 모두 이 값을 쓴다 — 한 트랜잭션 안 여러 행(승인 + 할당 필요 등)의 순서(at, id)도 쓴 순서 그대로.
 */
export const histAt = (): SQL => sql`clock_timestamp()`;
const D = schema.documents, H = schema.docHistory, I = schema.docItems, U = schema.users, UR = schema.userRoles, US = schema.userSystems, UA = schema.userAreas;

/* ---------- 열람 범위 → SQL ---------- */

const textArr = (xs: readonly string[]) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;
const anyOf = (col: SQL | typeof D.type, xs: readonly string[]) => (xs.length ? sql`${col} = any(${textArr(xs)})` : sql`false`);

/** 조건 하나(VisClause) → AND 식. 빈 조건은 참 */
export function clauseSql(c: VisClause): SQL {
  const parts: SQL[] = [];
  if (c.reqIs !== undefined) parts.push(sql`${D.req} = ${c.reqIs}`);
  // 실행 취소(T-P3-005 · apprLiveHist): undo 한 줄은 그 사람의 승인 · 반려 한 줄을 지운다(되돌린 승인과 같은 op_id의 reject_items도) — 남은 결재 행위가 있으면 살아 있는 참여
  if (c.histHas !== undefined) parts.push(sql`(select ${liveCountSql} from ${H} h where h.doc_id = ${D.id} and h.who = ${c.histHas}) > 0`);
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
    parts.push(sql`not exists (select 1 from (select h.who, h.for_id from ${H} h where h.doc_id = ${D.id} and h.step = ${l.step} and h.act = 'approve' and ${liveDecisionSql(sql`h`)}
      order by h.at desc, h.id desc limit 1) la where la.who = any(${textArr(l.ids)}) or la.for_id = any(${textArr(l.ids)}))`);
  }
  return parts.length ? sql`(${sql.join(parts, sql` and `)})` : sql`true`;
}

/** rev를 바꾸는 이력 act — 사용자 결정 · 실행 취소(신청 submit은 rev 1). 결정 뒤 rev = 1 + 그 행까지 이 act 행 수(문서 rev는 이 행들만 올린다 — approvals.service write · undo) */
export const APPR_REV_ACTS = ['approve', 'reject', 'reject_items', 'withdraw', APPR_UNDO_HIST_ACT] as const;
/**
 * 실행 취소되지 않은 결정 행(별칭 a) — 바로 다음 rev 이력 행이 undo가 아니다. 실행 취소는 문서의 마지막 결정만(결정 뒤 rev = 지금 rev) 되돌리므로
 * 되돌린 결정 바로 다음 rev 행이 늘 그 undo다(@neodb/rules apprLiveHist와 같은 답 — 겹친 실행 취소는 생기지 않는다).
 */
export const liveDecisionSql = (a: SQL) =>
  sql`coalesce((select x.act from ${H} x where x.doc_id = ${a}.doc_id and x.id > ${a}.id and x.act = any(${textArr(APPR_REV_ACTS)}) order by x.id limit 1), '') <> ${APPR_UNDO_HIST_ACT}`;

/**
 * 한 사람 · 한 문서의 살아 있는 결재 행위 수(별칭 h) — 결재 행위(APPR_PART_ACTS) 중 실행 취소되지 않은 행만 센다(@neodb/rules apprLiveHist와 같은 답):
 * 승인 · 반려는 liveDecisionSql, 항목별 반려는 같은 처리 id(op_id) · 같은 사람 · 같은 단계의 승인이 되돌려졌으면 뺀다(TP3004-R1-02 — 따로 끝낸 반려 · op_id 없음은 남는다).
 */
const liveCountSql = sql`count(*) filter (where h.act = any(${textArr(APPR_PART_ACTS)})
  and (h.act not in ('approve', 'reject') or ${liveDecisionSql(sql`h`)})
  and (h.act <> 'reject_items' or h.op_id is null or not exists (select 1 from ${H} a where a.doc_id = h.doc_id and a.id > h.id and a.op_id = h.op_id and a.who = h.who
    and a.step = h.step and a.act = 'approve' and not (${liveDecisionSql(sql`a`)}))))`;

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

/** 정책 판 + 작성 시각 · 작성자 + 운영 목표(0038 goal_pct · sla_days — F-1357 · T-P4-202, 판이 없으면 domain OPS_GOAL_DEFAULT) */
export interface PolicyRow extends ApprovalPolicy { updatedAt: Date | null; updatedBy: string | null; goalPct: number; slaDays: number }

/** 지금 결재 정책(최신 판, 없으면 ver 0 기본 — @neodb/domain DEFAULT_APPROVAL_POLICY · 조각 approvalsGetPolicy) */
export async function loadPolicy(db: Q): Promise<PolicyRow> {
  return policyRowOf(db, await latestApprovalPolicy(db));
}

/** 이미 읽은 정책 판에 작성 시각 · 작성자만 붙인다(판은 다시 고르지 않는다 — TP4002-02) */
async function policyRowOf(db: Q, p: ApprovalPolicy | undefined): Promise<PolicyRow> {
  if (!p) return { ver: 0, finalDict: true, selfAppr: true, updatedAt: null, updatedBy: null, ...OPS_GOAL_DEFAULT };
  const OP = schema.orgPolicies;
  const [m] = await db.select({ at: OP.createdAt, by: OP.createdBy, goalPct: OP.goalPct, slaDays: OP.slaDays }).from(OP).where(eq(OP.ver, p.ver));
  return { ...p, updatedAt: m?.at ?? null, updatedBy: m?.by ?? null, goalPct: m?.goalPct ?? OPS_GOAL_DEFAULT.goalPct, slaDays: m?.slaDays ?? OPS_GOAL_DEFAULT.slaDays };
}

/** RulesCtx — 오늘 · 결재 정책(+ 시스템별 모델 최종 승인) · 사용자 전체 · 영역 → 시스템 */
export async function loadRulesCtx(db: Q): Promise<{ ctx: RulesCtx; policy: PolicyRow; users: Map<string, Actor & { sessRev: number }> }> {
  // 판정 문맥 조립은 공용(F-999 · T-P4-001 — @neodb/db loadJudge* 읽기 + @neodb/rules rulesCtxFrom 조립, worker와 같은 함수)
  // 결재선 계산(ctx.org)과 문서 · 감사의 policyVer는 같은 조회에서 얻은 정책 판 하나(설계 §13.4 결재선 스냅샷 · TP4002-02) — 정책을 따로 다시 읽지 않는다
  const [org, actors] = await Promise.all([loadJudgeOrgRows(db), loadJudgeActors(db)]);
  const policy = await policyRowOf(db, org.policy);
  const { ctx, users } = rulesCtxFrom(todayStr(), org, actors);
  return { ctx, policy, users };
}

/* ---------- 문서 ---------- */

export interface DocRow {
  id: string; type: DocType; step: Step; line: LineStep[]; systemCode: string | null; policyVer: number; req: string; cc: string[];
  key: string; area: string | null; title: string; why: string; rev: number; createdAt: Date; doneAt: Date | null;
  /** 모델: 제출한 모델 버전 · 제출 사본(부수 효과 포트 — model-effects.ts). 사전: null */
  modelVer: number | null; snapshotId: string | null; snapshotHash: string | null;
  /** 엑셀 일괄 문서(T-P3-103) — 묶음 · 부분. 바구니 문서는 null */
  batchId?: string | null; batchPart?: number | null;
  /** 공통표준 신청 문서(T-P3-602a)의 묶음 — 그 밖은 null */
  commonBatchId?: string | null;
  /** 사전: 신청 시점 검수 기준 판(0022 — BH-approvals-081). 모델 문서 · 0022 전 문서는 null */
  checkVer?: number | null;
  /** 신청 시각을 DB 정밀도(마이크로초) 그대로 — UTC ISO 'YYYY-MM-DDTHH:MI:SS.ffffffZ'(목록 커서 · 대기함 쪽 나눔. Date는 밀리초로 줄어든다) */
  createdUs: string;
}
export interface HistRow { id?: number; docId: string; at: Date; step: Step; act: ApprHistAct | 'submit'; who: string; forId: string | null; self: boolean; why: string; items: string[]; opId?: string | null }
export interface ItemRow {
  key: string; seq: number; kind: ApprItemKind; op: DictItemOp; itemId: string | null; itemVer: number | null; name: string; abbr: string;
  after: Record<string, unknown> | null; before: Record<string, unknown> | null; dep: string[]; status: ApprItemStatus; rejectWhy: string | null;
  /** 분류 사용 중지의 사유 — 그 밖은 null */
  why: string | null;
}

export const DOC_COLS = {
  id: D.id, type: D.type, step: D.step, line: D.line, systemCode: D.systemCode, policyVer: D.policyVer, req: D.req, cc: D.cc,
  key: D.key, area: D.area, title: D.title, why: D.why, rev: D.rev, createdAt: D.createdAt, doneAt: D.doneAt,
  modelVer: D.modelVer, snapshotId: D.snapshotId, snapshotHash: D.snapshotHash, batchId: D.batchId, batchPart: D.batchPart, commonBatchId: D.commonBatchId, checkVer: D.checkVer,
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
  const rows = await db.select({ id: H.id, docId: H.docId, at: H.at, step: H.step, act: H.act, who: H.who, forId: H.forId, self: H.self, why: H.why, items: H.items, opId: H.opId })
    .from(H).where(inArray(H.docId, [...ids])).orderBy(H.at, H.id);
  for (const r of rows) out.get(r.docId)!.push(r as HistRow);
  return out;
}

export async function loadItems(db: Q, id: string): Promise<ItemRow[]> {
  const rows = await db.select({
    key: I.key, seq: I.seq, kind: I.kind, op: I.op, itemId: I.itemId, itemVer: I.itemVer, name: I.name, abbr: I.abbr,
    after: I.after, before: I.before, dep: I.dep, status: I.status, rejectWhy: I.rejectWhy, why: I.why,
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

/**
 * 문서 행 + 이력 → 판정용 ApprovalDoc(시스템 = 신청 당시 스냅샷).
 * 판정용 이력에는 결재 행위 행(@neodb/domain APPR_PART_ACTS)만 넣는다 — 의견 comment · 신청 submit · 서버 이력은 ‘이미 처리한 사람’(열람 판정)으로 세지 않는다(T-P2-G6F16 · 조각 approvalsGet 설명).
 * 단계 승인자 찾기(rules daIds · bizIds)는 approve 행만 보므로 그대로다.
 */
export const toApprovalDoc = (d: DocRow, hist: readonly HistRow[]): ApprovalDoc => ({
  id: d.id, type: d.type, step: d.step, req: d.req, cc: [...d.cc], line: [...d.line],
  ...(d.area ? { area: d.area } : {}),
  ...(d.systemCode ? { sysAt: { code: d.systemCode } } : {}),
  // 실행 취소한 결정(undo 행과 되돌린 승인 · 반려)은 판정에서 뺀다(@neodb/rules apprLiveHist — T-P3-005)
  hist: apprLiveHist(hist.map((h) => ({ ...h, whoId: h.who }))).filter((h) => isApprPartAct(h.act)).map(histEntry),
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

/* ---------- T-P2-G6F16: 건수 · 처리 이력 · 진행 중 신청(묶음) ---------- */

const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;

/**
 * 문서 건수(ApprovalSummary.n — 목업 approvals.html 272줄 d.n): 사전 = 신청 항목 수(항목별 반려 포함), 모델 = 제출 사본의 엔터티 수(지운 것 제외 — 사본이 없는 옛 문서는 0).
 * 한 쪽의 문서를 한 문장으로 센다.
 */
export async function docCounts(db: Q, ids: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>(ids.map((i) => [i, 0]));
  if (!ids.length) return out;
  const r = await db.execute(sql`
    select d.id, case when d.type = 'dict' then (select count(*) from appr.doc_items i where i.doc_id = d.id)
      else coalesce((select count(*) from model.snapshots s,
        jsonb_array_elements(case when jsonb_typeof(s.body -> 'entities') = 'array' then s.body -> 'entities' else '[]'::jsonb end) e
        where s.id = d.snapshot_id and coalesce(jsonb_typeof(e -> 'del'), 'null') = 'null'), 0) end::int as n
    from appr.documents d where d.id = any(${textArr(ids)})`);
  for (const x of rowsOf<{ id: string; n: number }>(r)) out.set(x.id, Number(x.n));
  return out;
}

/**
 * 목록 docVisible(F-437 · F-741 · T-P3-005): 문서 번호마다 호출자가 그 결재 문서를 열람할 수 있나(@neodb/rules canUserSeeDoc — 결재 상세와 같은 판정 · 지금 DB의 계정).
 * 번호는 그대로 보이고(F-437 판정 ‘번호만 허용’) 링크 여부만 이것으로. 없는 문서 · 계정 행 없음 = false. 판정 입력은 한 번만 읽는다.
 */
export async function docsVisibleTo(db: Q, viewerId: string, ids: readonly (string | null | undefined)[]): Promise<Map<string, boolean>> {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))];
  const out = new Map<string, boolean>(uniq.map((i) => [i, false]));
  if (!uniq.length) return out;
  const [{ ctx, users }, docs, hist] = await Promise.all([loadRulesCtx(db), db.select(DOC_COLS).from(D).where(inArray(D.id, uniq)), loadHist(db, uniq)]);
  const me = users.get(viewerId);
  for (const d of docs as DocRow[]) out.set(d.id, !!me && canUserSeeDoc(ctx, me, toApprovalDoc(d, hist.get(d.id) ?? [])));
  return out;
}

/** 이 계정이 처리한 문서가 하나라도 있는지(ApprovalPage.handledAny — 결재 행위 행 APPR_PART_ACTS만, 대리 처리는 실제 처리한 사람 who) — EXISTS 한 번 */
export async function handledAnyOf(db: Q, userId: string): Promise<boolean> {
  // 실행 취소(T-P3-005): 문서마다 결재 행위 수 − undo 수 > 0인 문서가 있을 때만
  const r = await db.execute(sql`select exists (select 1 from appr.doc_history h where h.who = ${userId} group by h.doc_id
    having ${liveCountSql} > 0) as any`);
  return rowsOf<{ any: boolean }>(r)[0]?.any === true;
}

/** 모델 문서의 제출 사본 — 본문 · 신청 시점 검수 기준 판 · 그 시스템 DBMS(조회 재검사 · rulesVerAtSubmit). 사본이 없으면 undefined */
export async function loadDocSnapshot(db: Q, snapshotId: string | null): Promise<{ areaId: string; body: Record<string, unknown>; checkVer: number | null; dbms: string | null } | undefined> {
  if (!snapshotId) return undefined;
  const r = await db.execute(sql`select s.area_id, s.body, s.check_ver, y.dbms from model.snapshots s left join catalog.areas a on a.id = s.area_id
    left join catalog.systems y on y.code = a.system_code where s.id = ${snapshotId}::uuid`);
  const s = rowsOf<{ area_id: string; body: Record<string, unknown>; check_ver: number | null; dbms: string | null }>(r)[0];
  return s ? { areaId: s.area_id, body: s.body, checkVer: s.check_ver === null ? null : Number(s.check_ver), dbms: s.dbms } : undefined;
}

/** 검색 목록 한 항목의 진행 중 신청(DictSearchItem pending · pendingDoc · pendingMine) */
export interface ItemPending { pending: boolean; pendingDoc: string | null; pendingMine: boolean }

/**
 * 여러 항목(종류 · ID)의 진행 중 수정 신청을 한 번에(사전 검색 한 쪽) — pendingForItem과 같은 기준: 수정 예약이 걸린 결재 중 문서.
 * 여부(pending)는 문서를 볼 수 없어도 싣고, 신청번호(pendingDoc)는 열람 판정(canUserSeeDoc)을 통과한 문서만(가장 먼저 올린 것). 내 신청 = 그 문서의 신청자가 나.
 * 키 = `${kind}:${id}`. 걸린 것이 없는 항목은 맵에 없다.
 */
export async function pendingForItems(db: Q, ctx: RulesCtx, me: Actor, items: ReadonlyArray<{ kind: DictKind; id: string }>): Promise<Map<string, ItemPending>> {
  const out = new Map<string, ItemPending>();
  if (!items.length) return out;
  const R = schema.itemReservations;
  const rows = await db.select({ ...DOC_COLS, rKind: R.kind, rItem: R.itemId })
    .from(R).innerJoin(D, eq(D.id, R.docId))
    .where(and(eq(R.res, 'edit'), inArray(R.itemId, [...new Set(items.map((x) => x.id))]), inArray(D.step, [...APPR_REVIEW_STEPS])))
    .orderBy(D.createdAt, D.id);
  if (!rows.length) return out;
  const want = new Set(items.map((x) => `${x.kind}:${x.id}`));
  const hist = await loadHist(db, [...new Set(rows.map((r) => r.id))]);
  for (const r of rows) {
    const k = `${r.rKind}:${r.rItem}`;
    if (!want.has(k)) continue;
    const cur = out.get(k) ?? { pending: true, pendingDoc: null, pendingMine: false };
    const seen = canUserSeeDoc(ctx, me, toApprovalDoc(r as unknown as DocRow, hist.get(r.id) ?? []));
    out.set(k, { pending: true, pendingDoc: cur.pendingDoc ?? (seen ? r.id : null), pendingMine: cur.pendingMine || r.req === me.id });
  }
  return out;
}
