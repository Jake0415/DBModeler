/**
 * 기준 사본 고르기 · 열람 판정(T-P2-702) — 조회 · 게이트 B · 준수율 · DDL 내려받기 · 테이블 정의서 만들기가 모두 이 한 함수(resolveBasis)를 쓴다.
 * 기준: 설계 §5.5(공식 DDL = 확정 스냅샷 M-7) · §13.2(열람 범위 — 산출물에도) · §13.7(같은 사본 · 같은 판이면 같은 결과), 02-flows §5.5, 계약 DdlBasis.
 * 순서: 영역 열람 범위(403 FORBIDDEN_SCOPE) → ① snap(결재 문서 id) → ② basis=confirmed&ver → ③ basis=work → ④ 기본값.
 * 결재 문서 열람은 @neodb/rules canUserSeeDoc(결재 중 = 신청자 · 결재선, 끝난 문서 = 조회 범위 결재 역할 · 참조자 · 참여자).
 */
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  snapHashLabel, type Actor, type DdlBasisKind, type DdlEndedStep, type NamingTemplate, type Step,
} from '@neodb/domain';
import { docFromBase, toSnapshot } from '@neodb/model-doc';
import { canUserSeeDoc, lookupDenyCode, type DdlAttr, type DdlEntity, type DdlExtra, type DdlRelation, type PermId, type RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { loadHist, loadRulesCtx, toApprovalDoc, DOC_COLS, type DocRow } from '../approvals/approvals.sql.js';
import { deny } from '../model-imports/access.js';
import { loadDoc } from '../model-imports/plan-context.js';

type Q = Db | DbTx;
const SYS = schema.systems, AREA = schema.areas, MV = schema.modelVersions, SNAP = schema.snapshots, D = schema.documents, NT = schema.namingTemplates;

export const REVIEW_STEPS: readonly Step[] = ['da', 'biz', 'final'];
const isReview = (s: Step) => REVIEW_STEPS.includes(s);

export interface BasisQuery { basis?: DdlBasisKind; ver?: number; snap?: string }

export interface AreaInfo { id: string; name: string; systemCode: string }
export interface SystemInfo {
  code: string; name: string; dbms: 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL'; dbmsVersion: string; schemaName: string;
  namingTemplateId: string; namingTemplateVer: number;
}

/** 스냅샷 본문(model-doc Snapshot JSON) → rules DdlModel(구조적 부분집합). 본문 `extra`(있으면)는 기본값 · 표준 상태 출처 */
export type BasisAttr = DdlAttr & { dom?: string | null };
export type BasisEntity = Omit<DdlEntity, 'attrs'> & { attrs: BasisAttr[] };
export interface BasisModel { entities: BasisEntity[]; relations: DdlRelation[]; extra?: DdlExtra }

export interface SnapshotRow {
  id: string; areaId: string; ver: number; hash: string; body: Record<string, unknown>; typeRulesVer: number;
  namingTemplateId: string | null; namingTemplateVer: number | null; baseVer: number | null; baseHash: string | null; origin: 'submit' | 'legacy';
  /** 제출 당시 시스템 스키마(0019 · BH-ddl-027) — 그 이전 사본은 null */
  schemaName: string | null;
}

export interface Basis {
  kind: DdlBasisKind;
  ver: number;
  /** 응답 docId(F-449 — 호출자가 열람할 수 있을 때만) */
  docId: string | null;
  /** 사본 행 id — 작업본 · 사본 행 없는 이전 판 문서는 null */
  snapshotId: string | null;
  /** 64자(DB 꼴) — 작업본은 null */
  snapshotHex: string | null;
  /** sha256: 접두 꼴(API) — 작업본은 null */
  snapshotHash: string | null;
  official: boolean;
  step?: DdlEndedStep;
  model: BasisModel;
  /** 사본 행의 판(§13.7) — 작업본은 0 · 시스템의 지금 명명 템플릿 */
  typeRulesVer: number;
  namingTemplate: { id: string; ver: number };
  /** DDL 스키마(BH-ddl-027 · ddl.html 201 sysAt.schema) — 사본 기준은 제출 당시 스키마(사본 schema_name), 없으면(0019 이전 · 작업본) 지금 시스템 스키마 */
  schemaName: string;
  origin: 'submit' | 'legacy' | 'work';
  /** ALTER 비교 기준(사본 행 base_ver · base_hash) — 작업본은 최신 확정본 */
  base: { ver: number; hex: string } | null;
  /** 결재 중 · 반려 · 회수 · 확정 문서의 행(열람 판정에 쓴 문서) — 감사 문구 · 재검사 */
  doc: DocRow | null;
  /** 이 기준이 기대는 버전 상태(내려받기 재검사 — 그사이 바뀌었는지) */
  versionState: 'edit' | 'review' | 'confirmed' | null;
}

export interface BasisCtx { ctx: RulesCtx; actor: Actor }

const EMPTY_MODEL = (): BasisModel => ({ entities: [], relations: [] }) as unknown as BasisModel;

/** 스냅샷 본문 → DdlModel — 이전 판(legacy · 빈 제출본)은 빈 모델 */
export function modelOfBody(body: Record<string, unknown> | null | undefined): BasisModel {
  const b = body ?? {};
  const entities = Array.isArray(b.entities) ? b.entities : [];
  const relations = Array.isArray(b.relations) ? b.relations : [];
  const extra = b.extra && typeof b.extra === 'object' ? b.extra : undefined;
  return { entities, relations, ...(extra ? { extra } : {}) } as unknown as BasisModel;
}

const SNAP_COLS = {
  id: SNAP.id, areaId: SNAP.areaId, ver: SNAP.ver, hash: SNAP.hash, body: SNAP.body, typeRulesVer: SNAP.typeRulesVer,
  namingTemplateId: SNAP.namingTemplateId, namingTemplateVer: SNAP.namingTemplateVer, baseVer: SNAP.baseVer, baseHash: SNAP.baseHash, origin: SNAP.origin,
  schemaName: SNAP.schemaName,
};
export async function snapshotRow(db: Q, id: string): Promise<SnapshotRow | null> {
  const [r] = await db.select(SNAP_COLS).from(SNAP).where(eq(SNAP.id, id));
  return (r as SnapshotRow | undefined) ?? null;
}

/**
 * 영역 + 시스템 — 없거나(삭제 보관 포함) 범위 밖이면 404 · 403 FORBIDDEN_SCOPE(lookupDenyCode 규칙).
 * includeHeld = 삭제(30일 보관) 영역도 대상으로(T-P6-405 · D-190 — 모델 버전 목록 조회만. 쓰기 · 산출물은 지금처럼 404)
 */
export async function areaFor(db: Q, b: BasisCtx, areaId: string, pid: PermId, action: string, includeHeld = false): Promise<{ area: AreaInfo; system: SystemInfo }> {
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(areaId);
  const byId = eq(AREA.id, areaId.toLowerCase());
  const [row] = valid ? await db.select({ id: AREA.id, name: AREA.name, systemCode: AREA.systemCode }).from(AREA).where(includeHeld ? byId : and(byId, isNull(AREA.deletedAt))) : [];
  const ctx: RulesCtx = { ...b.ctx, systemOfArea: (a) => (row && a === row.id ? row.systemCode : b.ctx.systemOfArea(a)) };
  const d = lookupDenyCode(ctx, b.actor, pid, row ? { area: row.id } : { system: '' }, !!row);
  if (d) throw deny(d, action, pid);
  const [s] = await db.select({
    code: SYS.code, name: SYS.name, dbms: SYS.dbms, dbmsVersion: SYS.dbmsVersion, schemaName: SYS.schemaName,
    namingTemplateId: SYS.namingTemplateId, namingTemplateVer: SYS.namingTemplateVer,
  }).from(SYS).where(eq(SYS.code, row!.systemCode));
  if (!s) throw fail('NOT_FOUND');
  return { area: row!, system: s as SystemInfo };
}

/** 문서 열람 — 판정용 ApprovalDoc(이력 포함)으로 canUserSeeDoc */
async function canSee(db: Q, b: BasisCtx, d: DocRow): Promise<boolean> {
  const hist = await loadHist(db, [d.id]);
  return canUserSeeDoc(b.ctx, b.actor, toApprovalDoc(d, hist.get(d.id) ?? []));
}

const forbiddenCopy = (step?: DdlEndedStep) =>
  fail('FORBIDDEN', { roles: '신청자 · 결재 담당자', action: '이 제출 사본을 열람' }, { detail: { reason: 'snapshot', ...(step ? { step } : {}) } });

const endedStep = (s: Step): DdlEndedStep | undefined => (s === 'rejected' || s === 'withdrawn' ? s : undefined);

/** 확정본 docId(F-449) — 이 사본을 가리키는 완료 문서 중 호출자가 열람할 수 있는 가장 최근(at · id 내림차순), 없으면 null */
export async function confirmedDoc(db: Q, b: BasisCtx, snapshotId: string): Promise<DocRow | null> {
  const rows = (await db.select(DOC_COLS).from(D).where(and(eq(D.snapshotId, snapshotId), eq(D.type, 'model'), eq(D.step, 'done'))).orderBy(desc(D.createdAt), desc(D.id))) as DocRow[];
  for (const r of rows) if (await canSee(db, b, r)) return r;
  return null;
}

/** 버전 행을 읽는다(내려받기 · 만들기는 FOR SHARE — 그사이 상태가 바뀌지 않게) */
async function versionRow(db: Q, areaId: string, ver: number, lock: boolean) {
  const q = db.select({ ver: MV.ver, state: MV.state, snapshotId: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
  const [r] = lock ? await q.for('share') : await q;
  return r ?? null;
}

/** 결재 중 작업 버전의 진행 중 문서(그 버전의 제출 사본을 가리키는) */
async function reviewDocOf(db: Q, areaId: string, snapshotId: string | null, lock: boolean): Promise<DocRow | null> {
  if (!snapshotId) return null;
  const q = db.select(DOC_COLS).from(D).where(and(eq(D.snapshotId, snapshotId), eq(D.type, 'model'), eq(D.area, areaId), inArray(D.step, [...REVIEW_STEPS]))).orderBy(desc(D.createdAt), desc(D.id)).limit(1);
  const [r] = lock ? await q.for('share') : await q;
  return (r as DocRow | undefined) ?? null;
}

/** 직전 확정본(작업본 ALTER 비교 · 기본값) */
async function latestConfirmed(db: Q, areaId: string, lock: boolean) {
  const q = db.select({ ver: MV.ver, state: MV.state, snapshotId: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.state, 'confirmed'))).orderBy(desc(MV.ver)).limit(1);
  const [r] = lock ? await q.for('share') : await q;
  return r ?? null;
}

const fromSnapshot = (s: SnapshotRow, sys: SystemInfo) => ({
  snapshotId: s.id, snapshotHex: s.hash, snapshotHash: snapHashLabel(s.hash), model: modelOfBody(s.body), typeRulesVer: s.typeRulesVer,
  namingTemplate: s.namingTemplateId && s.namingTemplateVer ? { id: s.namingTemplateId, ver: s.namingTemplateVer } : { id: sys.namingTemplateId, ver: sys.namingTemplateVer },
  origin: s.origin, base: s.baseVer !== null && s.baseHash ? { ver: s.baseVer, hex: s.baseHash } : null, schemaName: s.schemaName ?? sys.schemaName,
});

async function confirmedBasis(db: Q, b: BasisCtx, sys: SystemInfo, ver: number, snapshotId: string): Promise<Basis> {
  const s = await snapshotRow(db, snapshotId);
  if (!s) throw new Error(`확정 버전 v${ver}의 스냅샷 ${snapshotId}이 없습니다`);
  const doc = await confirmedDoc(db, b, s.id);
  return { kind: 'confirmed', ver, docId: doc?.id ?? null, official: true, doc, versionState: 'confirmed', ...fromSnapshot(s, sys) };
}

/**
 * 아직 열지 않은 작업 버전의 본문 — apps/collab store.baseSnapshot · area-work baseSnaps와 같은 규칙: base_ver, 없으면 그보다 앞선 마지막 확정 버전의 사본.
 * 해석도 공동 편집이 처음 열 때와 **같은 함수**(docFromBase → toSnapshot — T-P3-052 수정 2): 확정본에만 있는 칸(extra 등)은 작업본에 없다. 그래서 열기 전 · 연 뒤 DDL이 같다.
 * 기준이 없으면(첫 버전) null · 공동 편집이 열지 못하는 본문(모양이 틀림 · 지원하지 않는 schemaVer)도 null(빈 모델)
 */
async function unopenedBody(db: Q, areaId: string, ver: number): Promise<BasisModel | null> {
  const r = await db.execute<{ body: Record<string, unknown> }>(sql`
    select s.body from ${MV} v
      join ${MV} b on b.area_id = v.area_id and b.state = 'confirmed'
       and b.ver = coalesce(v.base_ver, (select max(p.ver) from ${MV} p where p.area_id = v.area_id and p.ver < v.ver and p.state = 'confirmed'))
      join ${SNAP} s on s.id = b.snapshot_id
     where v.area_id = ${areaId} and v.ver = ${ver}`);
  const row = (r.rows ?? (r as unknown as Array<{ body: Record<string, unknown> }>))[0];
  if (!row) return null;
  let d: ReturnType<typeof docFromBase>;
  try {
    d = docFromBase(row.body, { systemCode: '', area: areaId, ver });
  } catch {
    return null;
  }
  try {
    return toSnapshot(d) as unknown as BasisModel;
  } finally {
    d.destroy();
  }
}

/** 작업본 — 문서(체크포인트 + 갱신) → toSnapshot. 결재 중 버전이면 그 문서를 볼 수 있는 사람만(§13.2 — 고정된 작업본 = 제출 사본 내용) */
async function workBasis(db: Q, b: BasisCtx, area: AreaInfo, sys: SystemInfo, lock: boolean): Promise<Basis> {
  const q = db.select({ ver: MV.ver, state: MV.state, snapshotId: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, area.id), ne(MV.state, 'confirmed'))).limit(1);
  const [open] = lock ? await q.for('share') : await q;
  if (!open) throw fail('NOT_FOUND');
  if (open.state === 'review') {
    const doc = await reviewDocOf(db, area.id, open.snapshotId, lock);
    if (!doc || !(await canSee(db, b, doc))) throw forbiddenCopy();
  }
  const st = await loadDoc(db, area.id, open.ver);
  // 저장된 것이 없는 작업 버전(아직 열지 않은 새 버전) = 공동 편집이 처음 열 때의 본문(기준 확정본 — TP3052-03, 영역 tables와 같은 규칙)
  const model = st ? (toSnapshot(st.doc) as unknown as BasisModel) : ((await unopenedBody(db, area.id, open.ver)) ?? EMPTY_MODEL());
  const conf = await latestConfirmed(db, area.id, false);
  const confSnap = conf?.snapshotId ? await snapshotRow(db, conf.snapshotId) : null;
  return {
    kind: 'work', ver: open.ver, docId: null, snapshotId: null, snapshotHex: null, snapshotHash: null, official: false, model, typeRulesVer: 0,
    namingTemplate: { id: sys.namingTemplateId, ver: sys.namingTemplateVer }, schemaName: sys.schemaName, origin: 'work',
    base: confSnap ? { ver: confSnap.ver, hex: confSnap.hash } : null, doc: null, versionState: open.state,
  };
}

/** 결재 문서(snap) 하나의 사본 — 이 영역 · 모델 문서가 아니면 404, 볼 수 없으면 403 FORBIDDEN(+ step) */
async function docBasis(db: Q, b: BasisCtx, area: AreaInfo, sys: SystemInfo, docId: string, lock: boolean): Promise<Basis> {
  const q = db.select(DOC_COLS).from(D).where(eq(D.id, docId));
  const [d] = (lock ? await q.for('share') : await q) as DocRow[];
  if (!d || d.type !== 'model' || d.area !== area.id) throw fail('NOT_FOUND');
  const step = endedStep(d.step);
  const kind: DdlBasisKind = isReview(d.step) ? 'review' : step ? 'ended' : 'confirmed';
  const [link] = await db.select({ snapshotId: D.snapshotId, snapshotHash: D.snapshotHash }).from(D).where(eq(D.id, d.id));
  const s = link?.snapshotId ? await snapshotRow(db, link.snapshotId) : null;
  // TP2702-02 — 문서의 영역뿐 아니라 연결된 사본의 영역 · 해시도 요청 영역 · 문서 연결과 같아야 한다(본문을 쓰기 전에). 다르면 404
  if (s && (s.areaId !== area.id || s.hash !== link!.snapshotHash)) throw fail('NOT_FOUND');
  if (kind === 'confirmed' && s) {
    // TP2702-03 — 완료 문서로 골라도 확정본 규칙(F-449): 범위 안이면 열고, docId = 같은 사본을 가리키는 완료 문서 중 열람할 수 있는 가장 최근(없으면 null)
    const v = await versionRow(db, area.id, s.ver, lock);
    const shown = await confirmedDoc(db, b, s.id);
    return { kind, ver: s.ver, docId: shown?.id ?? null, official: true, doc: shown, versionState: v?.state ?? null, ...fromSnapshot(s, sys) };
  }
  if (!(await canSee(db, b, d))) throw forbiddenCopy(step);
  if (!s) {
    // 사본 행이 없는 이전 판 문서(0009 — snapshot_legacy, 해시만) — 빈 모델로 보여 준다(게이트 B GB-EMPTY가 막는다)
    const hex = link?.snapshotHash ?? null;
    const [mv] = await db.select({ ver: MV.ver }).from(MV).where(eq(MV.areaId, area.id)).orderBy(desc(MV.ver)).limit(1);
    return {
      kind, ver: mv?.ver ?? 1, docId: d.id, snapshotId: null, snapshotHex: hex, snapshotHash: hex ? snapHashLabel(hex) : null, official: kind === 'confirmed',
      ...(kind === 'ended' && step ? { step } : {}), model: EMPTY_MODEL(), typeRulesVer: 0, namingTemplate: { id: sys.namingTemplateId, ver: sys.namingTemplateVer },
      schemaName: sys.schemaName, origin: 'legacy', base: null, doc: d, versionState: null,
    };
  }
  const v = await versionRow(db, area.id, s.ver, lock);
  return {
    kind, ver: s.ver, docId: d.id, official: kind === 'confirmed', ...(kind === 'ended' && step ? { step } : {}), doc: d,
    versionState: v?.state ?? null, ...fromSnapshot(s, sys),
  };
}

/**
 * 기준 사본 고르기(BH-ddl-001 · 005 · 032 · 034 · 035 · 038). 영역 열람 범위는 호출 쪽(areaFor)이 먼저 본다.
 * lock = 내려받기 · 만들기(같은 트랜잭션에서 문서 · 버전 행을 FOR SHARE).
 */
export async function resolveBasis(db: Q, b: BasisCtx, area: AreaInfo, sys: SystemInfo, q: BasisQuery, lock = false): Promise<Basis> {
  if (q.snap) return docBasis(db, b, area, sys, q.snap, lock);
  if (q.basis === 'confirmed') {
    if (!q.ver) throw fail('VALIDATION_FORMAT', { label: '확정본 버전' }, { field: 'ver' });
    const v = await versionRow(db, area.id, q.ver, lock);
    if (!v || v.state !== 'confirmed' || !v.snapshotId) throw fail('NOT_FOUND');
    return confirmedBasis(db, b, sys, v.ver, v.snapshotId);
  }
  if (q.basis === 'work') return workBasis(db, b, area, sys, lock);
  if (q.basis === 'review' || q.basis === 'ended') {
    // 결재 문서 없이 review · ended — 결재 중 작업 버전의 제출 사본(review)만 고를 수 있다. ended는 어느 문서인지 snap이 필요
    if (q.basis === 'ended') throw fail('VALIDATION_FORMAT', { label: '결재 문서' }, { field: 'snap' });
    const [open] = await db.select({ ver: MV.ver, state: MV.state, snapshotId: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, area.id), eq(MV.state, 'review'))).limit(1);
    const doc = open ? await reviewDocOf(db, area.id, open.snapshotId, false) : null;
    if (!doc) throw fail('NOT_FOUND');
    return docBasis(db, b, area, sys, doc.id, lock);
  }
  // ④ 기본값 — 최신 확정본 → (결재 중이고 볼 수 있으면) 제출 사본 → 작업본
  const conf = await latestConfirmed(db, area.id, lock);
  if (conf?.snapshotId) return confirmedBasis(db, b, sys, conf.ver, conf.snapshotId);
  const [open] = await db.select({ ver: MV.ver, state: MV.state, snapshotId: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, area.id), eq(MV.state, 'review'))).limit(1);
  if (open) {
    const doc = await reviewDocOf(db, area.id, open.snapshotId, false);
    if (doc && (await canSee(db, b, doc))) return docBasis(db, b, area, sys, doc.id, lock);
  }
  return workBasis(db, b, area, sys, lock);
}

/** 비교 기준 사본(ALTER) — 그 버전의 확정 스냅샷 중 해시가 같은 것(없으면 null → rules가 주석 + 전체 CREATE) */
export async function baseModel(db: Q, areaId: string, base: { ver: number; hex: string } | null): Promise<BasisModel | null> {
  if (!base) return null;
  const [r] = await db.select({ body: SNAP.body }).from(SNAP).where(and(eq(SNAP.areaId, areaId), eq(SNAP.ver, base.ver), eq(SNAP.hash, base.hex))).orderBy(desc(SNAP.at)).limit(1);
  return r ? modelOfBody(r.body) : null;
}

/** 실행자 · 결재 판정 맥락(사용자 · 기관 정책 · 영역 → 시스템) — approvals.sql loadRulesCtx */
export async function basisCtx(db: Q, actor: Actor): Promise<BasisCtx> {
  const { ctx } = await loadRulesCtx(db);
  return { ctx, actor };
}

/** 명명 템플릿 — 사본 행의 판을 다시 읽는다. 그 판 행이 없으면 null(호출 쪽이 지금 판으로) */
export async function namingOf(db: Q, ref: { id: string; ver: number }): Promise<NamingTemplate | null> {
  const [r] = await db.select({ table: NT.tablePattern, pk: NT.pkPattern, fk: NT.fkPattern, index: NT.indexPattern }).from(NT).where(and(eq(NT.id, ref.id), eq(NT.ver, ref.ver)));
  return r ?? null;
}

/** 논리 타입 목록(types.logical_types) — 옮긴 축약명을 잇도록 movedTo까지(D-110) */
export { loadLogicalTypes as logicalTypes } from '../types/type-rows.js';
