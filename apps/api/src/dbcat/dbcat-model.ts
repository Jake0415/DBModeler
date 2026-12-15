/**
 * dbcat C2 모델 쪽 입력(T-P5-204) — 시스템의 사용 중인 업무 영역에서 비교 기준 모델(확정본 · 작업본)을 읽어 domain DbcatModelInput으로 바꾼다.
 * 기준: 계약 dbcatGetMatch(05-c2 §3 · C2X-01) · 목업 assets/dbcat.js modelTables · app.js areaView.
 * - 확정본(conf): 영역의 최신 확정 버전 사본. 없으면 noConf(비교에서 빠짐).
 * - 작업본(work): 영역마다 열람 판정(areaView) — 작업 버전 = 작업본, 결재 중 = 제출 사본을 볼 수 있으면 그 사본(작업본 — 결재 중엔 고정), 볼 수 없으면 확정본(이유 글),
 *   열린 버전이 없으면(모두 확정) 최신 확정본. 작업본의 변경 시퀀스(seq)는 ydoc 갱신 · 체크포인트의 마지막 seq(없으면 0).
 * 영역 읽기 · 열람 판정은 outputs resolveBasis 하나(산출물 DDL과 같은 기준 · §13.2). 볼 수 없는 모델은 내용 · 수가 드러나지 않는다.
 * 계획(plan)과 읽기(load)를 나눠, 재사용 키(dbcatMatchRunKey)를 모델을 읽기 전에 만든다.
 */
import { and, asc, desc, eq, isNull, max, ne } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { DbcatBasis, DbcatDbms, DbcatModelArea, DbcatModelColumn, DbcatModelTable, DbcatRunRef, LogicalType, TypeMap } from '@neodb/domain';
import { fkOf, logicalTypeOf, physType, type DdlEntity } from '@neodb/rules';
import { AppError, fail } from '../common/errors.js';
import { modelOfBody, resolveBasis, snapshotRow, type Basis, type BasisCtx, type BasisModel, type SystemInfo } from '../outputs/basis.js';
import type { Q } from './dbcat-access.js';

const AREA = schema.areas, MV = schema.modelVersions, SYS = schema.systems, YU = schema.ydocUpdates, YC = schema.ydocCheckpoints;

export interface AreaRow { id: string; name: string }
export interface ReviewCopy extends AreaRow { docId: string; snapshotId: string }
/** 비교에 쓸 영역 하나 — 실제 비교본(재사용 키 입력) + 본문 읽기 */
export interface PlannedArea { ref: DbcatRunRef & { name: string; label: string }; load: () => Promise<BasisModel>; review?: ReviewCopy }
export interface ModelPlan { areas: PlannedArea[]; noConf: string[] }

/** 시스템의 사용 중인 업무 영역(삭제 · 사용 중지 제외) — 만든 순서(같은 테이블이 두 영역에 있으면 앞 영역 — dup) */
export async function systemAreas(db: Q, code: string): Promise<AreaRow[]> {
  return db.select({ id: AREA.id, name: AREA.name }).from(AREA)
    .where(and(eq(AREA.systemCode, code), isNull(AREA.deletedAt), eq(AREA.off, false))).orderBy(asc(AREA.createdAt), asc(AREA.id));
}

/** resolveBasis에 넘길 시스템 정보 */
export async function systemInfo(db: Q, code: string): Promise<SystemInfo | null> {
  const [s] = await db.select({
    code: SYS.code, name: SYS.name, dbms: SYS.dbms, dbmsVersion: SYS.dbmsVersion, schemaName: SYS.schemaName,
    namingTemplateId: SYS.namingTemplateId, namingTemplateVer: SYS.namingTemplateVer,
  }).from(SYS).where(eq(SYS.code, code));
  return (s as SystemInfo | undefined) ?? null;
}

/** 작업본 변경 시퀀스 — 그 버전의 마지막 갱신 · 체크포인트 seq(없으면 0 = 아직 열지 않음) */
export async function workSeq(db: Q, areaId: string, ver: number): Promise<number> {
  const [[u], [c]] = await Promise.all([
    db.select({ s: max(YU.seq) }).from(YU).where(and(eq(YU.areaId, areaId), eq(YU.ver, ver))),
    db.select({ s: max(YC.seq) }).from(YC).where(and(eq(YC.areaId, areaId), eq(YC.ver, ver))),
  ]);
  return Math.max(Number(u?.s ?? 0), Number(c?.s ?? 0));
}

const HIDDEN = ' — 결재 중 사본은 열람 제한이라 확정본으로 비교';
const isDeny = (e: unknown) => e instanceof AppError && [403, 404].includes(e.getStatus());

/** 영역마다 실제 비교본을 정한다(모델 본문은 아직 읽지 않음) */
export async function planModel(db: Q, b: BasisCtx, sys: SystemInfo, areas: readonly AreaRow[], basis: DbcatBasis): Promise<ModelPlan> {
  const out: PlannedArea[] = [], noConf: string[] = [];
  for (const a of areas) {
    const info = { id: a.id, name: a.name, systemCode: sys.code };
    const [conf] = await db.select({ ver: MV.ver, snapshotId: MV.snapshotId }).from(MV).where(and(eq(MV.areaId, a.id), eq(MV.state, 'confirmed'))).orderBy(desc(MV.ver)).limit(1);
    const confRef = (label: string, ver: number | null = conf?.ver ?? null): PlannedArea => ({
      ref: { area: a.id, name: a.name, ver, label, basis: 'conf', seq: null },
      load: async () => {
        const s = conf?.snapshotId ? await snapshotRow(db, conf.snapshotId) : null;
        return modelOfBody(s?.body);
      },
    });
    if (basis === 'conf') {
      if (conf?.snapshotId) out.push(confRef(`v${conf.ver} 확정본`));
      else noConf.push(a.name);
      continue;
    }
    const [open] = await db.select({ ver: MV.ver, state: MV.state }).from(MV).where(and(eq(MV.areaId, a.id), ne(MV.state, 'confirmed'))).limit(1);
    if (!open) {
      if (conf?.snapshotId) out.push(confRef(`v${conf.ver} 확정본`));
      continue;
    }
    if (open.state === 'review') {
      let seen: Basis | null = null;
      try {
        seen = await resolveBasis(db, b, info, sys, { basis: 'review' });
      } catch (e) {
        if (!isDeny(e)) throw e;
      }
      if (!seen?.docId || !seen.snapshotId) {
        out.push(conf?.snapshotId ? confRef(`v${conf.ver} 확정본 (v${open.ver} 결재 중)${HIDDEN}`) : { ...confRef(`v${open.ver} 결재 중 · 열람 제한${HIDDEN}`, null), load: async () => modelOfBody(null) });
        continue;
      }
      const { model, docId, snapshotId } = seen;
      out.push({ ref: { area: a.id, name: a.name, ver: open.ver, label: `v${open.ver} 작업본 (결재 중)`, basis: 'work', seq: await workSeq(db, a.id, open.ver) }, load: async () => model, review: { ...a, docId, snapshotId } });
      continue;
    }
    out.push({
      ref: { area: a.id, name: a.name, ver: open.ver, label: `v${open.ver} 작업본`, basis: 'work', seq: await workSeq(db, a.id, open.ver) },
      load: async () => (await resolveBasis(db, b, info, sys, { basis: 'work' })).model,
    });
  }
  return { areas: out, noConf };
}

/**
 * 결재 중 사본 열람 재판정(TP5204-01 · C2X-01) — 계산에 쓴 결재 중 사본(review 영역)을 지금 계정(b)으로 다시 판정한다.
 * 하나라도 볼 수 없게 됐으면(403 · 결재가 끝나 사본이 바뀐 404 포함) 403 FORBIDDEN — 회수된 사본을 빼고 다시 계산하지 않는다.
 */
export async function recheckReview(db: Q, b: BasisCtx, sys: SystemInfo, copies: readonly ReviewCopy[]): Promise<void> {
  for (const copy of copies) {
    try {
      const current = await resolveBasis(db, b, { id: copy.id, name: copy.name, systemCode: sys.code }, sys, { basis: 'review' });
      if (current.docId === copy.docId && current.snapshotId === copy.snapshotId) continue;
    } catch (e) {
      if (e instanceof AppError && e.getStatus() === 403) throw e;
      if (!isDeny(e)) throw e;
    }
    throw fail('FORBIDDEN', { roles: '신청자 · 결재 담당자', action: '이 제출 사본을 열람' }, { detail: { reason: 'snapshot' } });
  }
}

/** 물리 타입 계산 맥락(시스템 DBMS · 타입 매핑) */
export interface TypeCtx { dbms: DbcatDbms; code: string; map: TypeMap; types: readonly LogicalType[] }

/** 모델 속성의 이 시스템 물리 타입 글(DDL과 같은 계산 — 못 구하면 빈 글) */
export function physTypeText(a: { type: string | null; len: number | null; scale: number | null }, t: TypeCtx): string {
  if (!a.type) return '';
  const lt = logicalTypeOf(t.types, a.type);
  const p = lt ? physType(lt, a.len, a.scale, t.dbms, { code: t.code, rules: t.map }) : null;
  return p?.type ?? '';
}

/**
 * 모델 본문 → 비교 테이블(목업 modelTables) — 지운 엔터티 · 속성 · 참조 엔터티 제외, 물리명이 없거나 ‘—’면 비교하지 않는다(domain이 거른다).
 * FK = 관계의 FK 짝이 온전한(fkOf ok) 자식 속성.
 */
export function modelTables(m: BasisModel, t: TypeCtx): DbcatModelTable[] {
  const ents = (m.entities ?? []).filter((e) => e && !e.del).map((e) => ({ ...e, attrs: (e.attrs ?? []).filter((a) => a && !a.del) }));
  const byId = new Map(ents.map((e) => [e.id, e as DdlEntity]));
  const fk = new Set<object>();
  for (const r of m.relations ?? []) {
    if (!r || r.del) continue;
    const f = fkOf(r, byId, m.extra ?? {});
    if (f.st === 'ok') for (const a of f.ca) fk.add(a);
  }
  return ents.filter((e) => !e.ref).map((e) => ({
    t: String(e.phys ?? ''),
    n: e.name,
    cols: e.attrs.map((a): DbcatModelColumn => ({ c: String(a.phys ?? ''), n: a.name, raw: physTypeText(a, t), pk: !!a.pk, nn: !!a.nn, fk: fk.has(a) })),
  }));
}

/** 계획 → domain 입력(영역 본문을 차례로 읽는다) */
export async function loadModel(plan: ModelPlan, t: TypeCtx): Promise<{ areas: DbcatModelArea[]; noConf: string[] }> {
  const areas: DbcatModelArea[] = [];
  for (const p of plan.areas) {
    const m = await p.load();
    areas.push({ area: p.ref.area, name: p.ref.name, ver: p.ref.ver, label: p.ref.label, basis: p.ref.basis, seq: p.ref.seq, tables: modelTables(m, t) });
  }
  return { areas, noConf: plan.noConf.slice() };
}
