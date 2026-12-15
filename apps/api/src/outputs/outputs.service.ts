import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { readPhysBasis, readTypeRuleVer, schema, type DbTx } from '@neodb/db';
import {
  DDL_BASIS_KINDS, DDL_DOWNLOADABLE_BASIS, DDL_PRESETS, DDL_RENDERER_VER, DDL_SCOPES, DEFAULT_NAMING_TEMPLATE, SNAP_HASH_LABEL_RE, ddlFileName, defaultCheckPolicy,
  type Actor, type CheckPolicy, type DdlBasisKind, type DdlPreset, type DdlScope, type NamingTemplate,
} from '@neodb/domain';
import { modelInvariants, toDdlExtra, type LiveItems } from '@neodb/model-doc';
import { complianceJudgeByEnt, complianceOf, ddl, goneTermNames, lookupDenyCode, stdJudge, syncDiff, type ComplianceEntityTerms, type ComplianceJudge, type CompliancePolicy, type DdlExtra, type DdlResult, type ModelCheckModel, type StdAlignTerm } from '@neodb/rules';
import { basisOfBody, checkModelOf, loadStdJudgeInput, mergeExtra } from '../model-versions/model-check.ctx.js';
import { loadDomainSecurity } from '../dict/domain-security.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { deny, recheckActor } from '../model-imports/access.js';
import { systemTypeMap } from '../model-imports/plan-context.js';
import { checkPolicyAt, loadCheckPolicy } from '../rules-policy/policy-read.js';
import { areaFor, baseModel, basisCtx, logicalTypes, modelOfBody, namingOf, resolveBasis, type AreaInfo, type Basis, type BasisCtx, type BasisModel, type BasisQuery, type SystemInfo } from './basis.js';
import {
  contentDisposition, exportAct, exportWhy, insertExport, physLineCount, physLineEntities, piiColumns, safeFilePart, scopedEntities, writeAudit,
} from './outputs.sql.js';
import { pendingDdl, physicalModel, type PhysicalModel } from './phys-pending.js';

type Q = Db | DbTx;

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev */
export interface WriteOrigin { ip: string | null; rev: number | null }
/** 파일 응답 — 컨트롤러가 머리를 붙여 보낸다 */
export interface FileReply { body: Buffer | NodeJS.ReadableStream; contentType: string; disposition: string; exportId: string; bytes: number | null }

export interface DdlOpts { preset: DdlPreset; scope: DdlScope; tables: string[]; comments: boolean; fk: boolean }

/* ---------- 입력 검사 ---------- */

const LABEL: Record<string, string> = { basis: '기준', ver: '확정본 버전', snap: '결재 문서', preset: '프리셋', scope: '범위', tables: '테이블', comments: '주석 포함', fk: 'FK 포함', expectedHash: '사본 해시', reason: '사유', kind: '산출물 종류', appendix: '부록' };
export const badFormat = (field: string) => fail('VALIDATION_FORMAT', { label: LABEL[field] ?? field }, { field });
export const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const one = (q: Record<string, unknown>, k: string): string | undefined => {
  const v = q[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw badFormat(k);
  return v;
};
const enumOf = <T extends string>(v: string | undefined, list: readonly T[], k: string): T | undefined => {
  if (v === undefined) return undefined;
  if (!(list as readonly string[]).includes(v)) throw badFormat(k);
  return v as T;
};
const boolQ = (v: string | undefined, k: string): boolean | undefined => {
  if (v === undefined) return undefined;
  if (v === 'true') return true;
  if (v === 'false') return false;
  throw badFormat(k);
};
const snapOf = (v: unknown, k = 'snap'): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || v.length > 64) throw badFormat(k);
  return v;
};

/** 기준 쿼리(basis · ver · snap) — 모르는 enum · 숫자 아닌 ver는 400 VALIDATION_FORMAT */
export function parseBasisQuery(q: Record<string, unknown>): BasisQuery {
  const basis = enumOf(one(q, 'basis'), DDL_BASIS_KINDS, 'basis');
  const v = one(q, 'ver');
  if (v !== undefined && (!/^[1-9][0-9]{0,8}$/.test(v))) throw badFormat('ver');
  return { ...(basis ? { basis } : {}), ...(v !== undefined ? { ver: Number(v) } : {}), ...(snapOf(q.snap) ? { snap: snapOf(q.snap)! } : {}) };
}

/** DDL 쿼리 — 기준 + preset · scope · tables(쉼표) · comments · fk */
export function parseDdlQuery(q: Record<string, unknown>): { basis: BasisQuery; opts: DdlOpts } {
  const tables = one(q, 'tables');
  if (tables !== undefined && tables.length > 20000) throw badFormat('tables');
  return {
    basis: parseBasisQuery(q),
    opts: {
      preset: enumOf(one(q, 'preset'), DDL_PRESETS, 'preset') ?? 'create',
      scope: enumOf(one(q, 'scope'), DDL_SCOPES, 'scope') ?? 'area',
      tables: (tables ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      comments: boolQ(one(q, 'comments'), 'comments') ?? true,
      fk: boolQ(one(q, 'fk'), 'fk') ?? true,
    },
  };
}

export interface DownloadInput { basis: BasisQuery; opts: DdlOpts; expectedHash: string; reason: string | null }

/** 내려받기 본문(DdlDownloadRequest) — 객체 아님 · 모르는 칸 · 빠진 필수 칸 · 타입 다름 = VALIDATION_MALFORMED, 값 꼴 = VALIDATION_FORMAT */
export function parseDownload(v: unknown): DownloadInput {
  if (!isObj(v)) throw malformed();
  const keys = ['basis', 'ver', 'snap', 'preset', 'scope', 'tables', 'comments', 'fk', 'expectedHash', 'reason'];
  for (const k of Object.keys(v)) if (!keys.includes(k)) throw malformed(k);
  for (const k of ['preset', 'scope', 'expectedHash']) if (v[k] === undefined || v[k] === null) throw malformed(k);
  if (typeof v.preset !== 'string') throw malformed('preset');
  if (typeof v.scope !== 'string') throw malformed('scope');
  if (typeof v.expectedHash !== 'string') throw malformed('expectedHash');
  if (!SNAP_HASH_LABEL_RE.test(v.expectedHash)) throw badFormat('expectedHash');
  if (v.basis !== undefined && typeof v.basis !== 'string') throw malformed('basis');
  const basis = enumOf(v.basis as string | undefined, DDL_BASIS_KINDS, 'basis');
  if (v.ver !== undefined && (typeof v.ver !== 'number' || !Number.isInteger(v.ver) || v.ver < 1)) throw badFormat('ver');
  if (v.tables !== undefined && (!Array.isArray(v.tables) || v.tables.length > 2000 || v.tables.some((t) => typeof t !== 'string'))) throw malformed('tables');
  for (const k of ['comments', 'fk']) if (v[k] !== undefined && typeof v[k] !== 'boolean') throw malformed(k);
  if (v.reason !== undefined && v.reason !== null && (typeof v.reason !== 'string' || v.reason.length > 500)) throw badFormat('reason');
  const snap = snapOf(v.snap);
  const reason = typeof v.reason === 'string' && v.reason.trim() ? v.reason.trim() : null;
  return {
    basis: { ...(basis ? { basis } : {}), ...(v.ver !== undefined ? { ver: v.ver as number } : {}), ...(snap ? { snap } : {}) },
    opts: {
      preset: enumOf(v.preset, DDL_PRESETS, 'preset')!, scope: enumOf(v.scope, DDL_SCOPES, 'scope')!,
      tables: ((v.tables as string[] | undefined) ?? []).filter(Boolean), comments: (v.comments as boolean | undefined) ?? true, fk: (v.fk as boolean | undefined) ?? true,
    },
    expectedHash: v.expectedHash, reason,
  };
}

/* ---------- 응답 모양 ---------- */

export const basisDto = (b: Basis) => ({
  kind: b.kind, ver: b.ver, docId: b.docId, snapshotHash: b.snapshotHash, official: b.kind === 'confirmed', ...(b.kind === 'ended' && b.step ? { step: b.step } : {}),
});

/** 머리 주석 배지 — 목업 ddl.html 기준 띠(703 가짜 서버 badgeOf와 같은 글) */
export function badgeOf(b: Pick<Basis, 'kind' | 'ver' | 'docId'>): string {
  switch (b.kind) {
    case 'confirmed': return `v${b.ver} 확정본${b.docId ? ` · ${b.docId}` : ''}`;
    case 'work': return `v${b.ver} 작업본`;
    case 'review': return `v${b.ver} 제출 사본 · ${b.docId} — 검토용`;
    default: return `v${b.ver} 제출 사본 · ${b.docId}`;
  }
}

/** 같은 시스템 다른 영역의 최신 확정본 테이블명(임시 이름 고르기 — takenNames) */
async function takenNames(db: Q, area: AreaInfo): Promise<string[]> {
  const AREA = schema.areas, MV = schema.modelVersions, SNAP = schema.snapshots;
  const rows = await db.execute<{ phys: string | null }>(sql`
    select e->>'phys' as phys from ${AREA} a
    join lateral (select v.snapshot_id from ${MV} v where v.area_id = a.id and v.state = 'confirmed' order by v.ver desc limit 1) lv on true
    join ${SNAP} s on s.id = lv.snapshot_id
    cross join lateral jsonb_array_elements(case when jsonb_typeof(s.body->'entities') = 'array' then s.body->'entities' else '[]'::jsonb end) e
    where a.system_code = ${area.systemCode} and a.id <> ${area.id} and a.deleted_at is null`);
  return (rows.rows ?? (rows as unknown as Array<{ phys: string | null }>)).map((r) => r.phys).filter((p): p is string => !!p);
}

export interface BuiltDdl { result: DdlResult; sql: string; lineCount: number; lineEntity: (string | null)[]; namingTemplate: { id: string; ver: number }; namingFallback: boolean; typeRulesVer: number;
  /** 실제로 그린 모델 — 작업본은 마지막 [물리에 반영] 물리 모델(BH-ddl-042) */
  model: BasisModel;
  /** 물리에 반영하지 않은 논리 변경 수 — 작업본이고 반영한 적이 있을 때만 */
  pending?: number }

/**
 * 타입 규칙과 그 판(TP2702-06 · T-P3-402 · D-110 3) — 계산은 늘 지금 타입 · 매핑으로 하므로 사본의 판이 아니라 지금 기관의 판(types.type_log)을 적는다.
 * 타입 · 매핑을 저장할 때마다 판이 오른다. 읽는 사이 판이 바뀌면 다시 읽어 판과 규칙이 어긋나지 않게 한다.
 */
async function typeRulesNow(db: Q, system: Pick<SystemInfo, 'code' | 'dbms'>) {
  for (;;) {
    const ver = await readTypeRuleVer(db);
    const types = await logicalTypes(db), tm = await systemTypeMap(db, system.code, system.dbms);
    if (await readTypeRuleVer(db) === ver) return { ver, types, map: tm.map };
  }
}

/**
 * DDL 파일 이름 — 스키마 · 영역 조각 모두 경로 글자 정리(TP2702-08).
 * 스키마는 본문과 같은 기준(basis.schemaName = 사본 schema_name ?? 지금 시스템 스키마 — BH-ddl-027 · 목업 ddl.html 334, TPG6F10-R1-05)
 */
export const ddlName = (src: Pick<SystemInfo, 'schemaName'>, area: Pick<AreaInfo, 'name'>, ver: number, basis: DdlBasisKind, preset: DdlPreset): string =>
  ddlFileName({ schema: safeFilePart(src.schemaName), area: safeFilePart(area.name), ver, basis, preset });

/** rules ddl() 입력을 모아 만든다 — 사본 행의 판(명명 템플릿)을 다시 읽고, 없으면 시스템의 지금 판(§13.7 — 보고) */
export async function buildDdl(db: Q, area: AreaInfo, system: SystemInfo, b: Basis, opts: DdlOpts): Promise<BuiltDdl> {
  const [rules, base, taken] = await Promise.all([
    typeRulesNow(db, system), opts.preset === 'alter' ? baseModel(db, area.id, b.base) : Promise.resolve(null), takenNames(db, area),
  ]);
  let naming: NamingTemplate | null = await namingOf(db, b.namingTemplate);
  let ref = b.namingTemplate, namingFallback = false;
  if (!naming) {
    namingFallback = true;
    ref = { id: system.namingTemplateId, ver: system.namingTemplateVer };
    naming = (await namingOf(db, ref)) ?? DEFAULT_NAMING_TEMPLATE;
  }
  const pend = await physOf(db, area, b);
  // 문서의 기본값 · UK · 예외 · FK 제외(toDdlExtra)를 실어야 DEFAULT · UNIQUE 절이 나온다 — 확정본 · 제출 사본 · 작업본 · 비교 기준 모두 같은 변환
  const model = pend ? pend.phys.model : judgedModel(b.model);
  const live = { entities: model.entities, relations: model.relations, views: [], memos: [] } as unknown as LiveItems;
  const drawn = ddl({
    model, base: base && judgedModel(base), dbms: system.dbms, schema: b.schemaName, types: rules.types, typeMap: { code: system.code, rules: rules.map }, naming,
    opts: { preset: opts.preset, scope: opts.scope, tables: opts.tables, comments: opts.comments, fk: opts.fk },
    header: {
      system: system.name, area: area.name, badge: badgeOf(b),
      provenance: { kind: b.kind, ver: b.ver, docId: b.docId, snapshotHash: b.snapshotHash, ...(b.kind === 'ended' && b.step ? { step: b.step } : {}) },
      baseVer: b.base?.ver ?? null,
    },
    invariants: modelInvariants(live),
    policy: { ver: (await basisPolicy(db, b)).ver },
    takenNames: taken,
  });
  const result = pend ? pendingDdl(drawn, pend.phys, { pending: pend.pending, schema: b.schemaName }) : drawn;
  const lineEntity = physLineEntities(result.lines);
  const lineCount = physLineCount(result.text);
  if (lineEntity.length !== lineCount) throw new Error(`물리 줄 수가 맞지 않습니다(${lineEntity.length} ≠ ${lineCount})`);
  return { result, sql: result.text, lineCount, lineEntity, namingTemplate: ref, namingFallback, typeRulesVer: rules.ver, model, ...(pend ? { pending: pend.pending } : {}) };
}

const byPhysThenName = (a: { phys: string; name: string; id: string }, b: { phys: string; name: string; id: string }) => {
  if (!!a.phys !== !!b.phys) return a.phys ? -1 : 1;
  const x = a.phys ? a.phys.toUpperCase() : a.name, y = b.phys ? b.phys.toUpperCase() : b.name;
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

/**
 * 판정 모델(F-780 · D-089) — 문서의 표준 표시(속성 s · term · reqDoc · exReason, 엔터티 term · reqDoc · ex)를 model-doc toDdlExtra로 extra에 싣는다.
 * 작업본(toSnapshot)은 extra가 없어 이것 없이는 빈 판정이 됐다. 본문 extra가 있으면 그 위에 문서 표시를 덮는다(신청 검증 checkModelOf와 같은 mergeExtra).
 * 모델 화면도 같은 변환(toDdlExtra)으로 complianceOf를 부른다 — 준수율은 이 판정 한 곳.
 */
export function judgedModel(model: BasisModel): BasisModel {
  const fromDoc = toDdlExtra(model as unknown as Parameters<typeof toDdlExtra>[0]) as DdlExtra;
  const extra = mergeExtra(model.extra, fromDoc);
  return { entities: model.entities, relations: model.relations, ...(extra ? { extra } : {}) };
}

/** 산출물의 검수 기준 — 편집 중 작업본은 지금 판, 확정본 · 제출 사본은 낸 때의 판(check_ver). 기록이 없으면 지금 판 */
async function basisPolicy(db: Q, b: Basis): Promise<CheckPolicy> {
  if (!b.snapshotId || (b.kind === 'work' && b.versionState === 'edit')) return loadCheckPolicy(db);
  const [s] = await db.select({ ver: schema.snapshots.checkVer }).from(schema.snapshots).where(eq(schema.snapshots.id, b.snapshotId));
  return checkPolicyAt(db, s?.ver);
}

/** 준수율 정책 — 검수 기준(없으면 기본 판) + 시스템 DBMS */
export function compliancePolicy(system: SystemInfo, p: CheckPolicy = defaultCheckPolicy()): CompliancePolicy {
  return { ver: p.ver, dbms: system.dbms, fields: p.fields, naming: p.naming as unknown as Record<string, unknown>, model: p.model as unknown as CompliancePolicy['model'] };
}

/** 준수율 입력 — complianceOf(model, {}, 정책, entityTerms, { byEnt })에 그대로 */
export interface ComplianceInput { model: BasisModel; byEnt: Record<string, Record<string, ComplianceJudge>>; entityTerms?: ComplianceEntityTerms }

/**
 * 준수율 입력 만들기 — 판정은 엔터티별(byEnt — 같은 속성 id가 두 엔터티에 있으면 어느 쪽에도 쓰지 않음, F-599).
 * dict(지금 사전 — terms는 판정 입력의 용어 목록 그대로)는 **작업본만** 준다: 삭제된 용어를 쓰는 표준 속성 = 연결 끊김(미준수 — F-809) ·
 * 엔터티 용어가 없어졌거나(사용 중지 · 삭제) 물리명이 테이블명과 다름(F-788 — linkedEntityTerms).
 * 확정본 · 제출 사본은 당시 표준이라 주지 않는다(BH-model-537).
 */
export function complianceInput(raw: BasisModel, dict?: { gone: ReadonlySet<string>; terms: readonly StdAlignTerm[] }, policy: CheckPolicy = defaultCheckPolicy()): ComplianceInput {
  const model = judgedModel(raw);
  return { byEnt: complianceJudgeByEnt(model, dict?.gone), ...(dict ? linkedEntityTerms(model, dict.terms, policy) : { model }) };
}

/**
 * 연결한 엔터티 용어의 준수 — 판정은 worker 투영 · 표준 맞추기와 같은 rules stdJudge(entityTerms)가 한다: 사용 중인 용어만, 물리명은 대소문자 무시.
 * complianceOf는 용어 id로 찾아 물리명을 글자 그대로 견주므로, 엔터티마다 자기 id를 열쇠로 바꾸고 판정 결과를 물리명으로 옮겨 넘긴다
 * (행 없음 = 지금 테이블명 · 용어 없음 = 열쇠 없음(끊김) · 물리명 다름 = 다른 이름).
 */
function linkedEntityTerms(model: BasisModel, terms: readonly StdAlignTerm[], policy: CheckPolicy): { model: BasisModel; entityTerms: ComplianceEntityTerms } {
  const marks = model.extra?.entities ?? {};
  const linked = model.entities.filter((e) => !e.ref && !e.del && Object.hasOwn(marks, e.id) && marks[e.id]?.term);
  const out = Object.create(null) as Record<string, { phys: string }>;
  const ents = Object.assign(Object.create(null), marks) as Record<string, NonNullable<(typeof marks)[string]>>;
  const only = Object.create(null) as Record<string, { term: string }>;
  for (const e of linked) only[e.id] = { term: marks[e.id]!.term! };
  const sub = { entities: linked.map((e) => ({ ...e, attrs: [] })), relations: [], extra: { entities: only } } as unknown as ModelCheckModel;
  const rows = new Map(stdJudge(sub, { entries: [] }, { policy, entityTerms: terms }).map((r) => [r.e, r]));
  for (const e of linked) {
    const r = rows.get(e.id);
    ents[e.id] = { ...marks[e.id], term: e.id };
    if (r?.reason !== 'entity_term_unset') out[e.id] = { phys: r ? `≠ ${e.phys}` : e.phys };
  }
  return { model: { ...model, extra: { ...model.extra, entities: ents } }, entityTerms: out };
}

/** 엔터티별 준수(F-439 · ST-R08) — 같은 complianceOf를 그 엔터티 속성에만. 엔터티 자신의 몫은 빼고 속성 수만 센다 */
export function complianceEntities(i: ComplianceInput, policy: CompliancePolicy) {
  const { model, byEnt } = i;
  const extra = model.extra;
  const ents = model.entities.filter((e) => !e.ref && !e.del);
  const of = (e: BasisModel['entities'][number], attrs: BasisModel['entities'][number]['attrs']) =>
    complianceOf({ entities: [{ ...e, attrs: [...attrs] }], relations: [], ...(extra ? { extra } : {}) }, {}, policy, i.entityTerms, { byEnt });
  return ents.map((e) => {
    const none = of(e, []);
    const all = of(e, e.attrs);
    const violations = e.attrs.filter((a) => !a.del).filter((a) => of(e, [a]).bad > none.bad).map((a) => ({ entityId: e.id, attrId: a.id }));
    return { entityId: e.id, name: e.name, phys: e.phys || null, tot: all.tot - none.tot, bad: all.bad - none.bad, violations };
  }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.entityId < b.entityId ? -1 : 1));
}

/** 지금 사전의 연결 상태 — 삭제된 용어 이름 · 용어 목록 */
async function dictLinksOf(db: Q, model: BasisModel): Promise<{ gone: ReadonlySet<string>; terms: readonly StdAlignTerm[] }> {
  const j = await loadStdJudgeInput(db, judgedModel(model) as unknown as ModelCheckModel);
  return { gone: goneTermNames(j.dict), terms: j.terms };
}

/** 기준 하나의 준수율 — 준수율 조회 · 영역 카드의 미준수 수가 같이 쓴다. 지금 사전은 편집 중 작업본에만 견준다 — 결재 중이면 작업본도 제출 사본과 같은 내용이라 당시 표준 그대로(BH-model-537) */
export async function complianceAt(db: Q, system: SystemInfo, basis: Basis) {
  const rules = await basisPolicy(db, basis);
  const input = complianceInput(basis.model, basis.kind === 'work' && basis.versionState === 'edit' ? await dictLinksOf(db, basis.model) : undefined, rules);
  const policy = compliancePolicy(system, rules);
  return { input, policy, c: complianceOf(input.model, {}, policy, input.entityTerms, { byEnt: input.byEnt }) };
}

/** 작업본의 물리 기준(BH-ddl-042) — 마지막 [물리에 반영] 물리 모델 · 반영하지 않은 논리 변경 수. 작업본이 아니거나 반영한 적이 없으면 null */
async function physOf(db: Q, area: AreaInfo, b: Basis): Promise<{ phys: PhysicalModel; pending: number } | null> {
  if (b.kind !== 'work') return null;
  const ref = basisOfBody(b.model as unknown as Record<string, unknown>);
  const snap = ref ? await readPhysBasis(db, area.id, ref.hash) : null;
  if (!snap) return null;
  const phys = physicalModel(b.model, modelOfBody(snap));
  return { phys: { ...phys, model: judgedModel(phys.model) }, pending: syncDiff(checkModelOf(b.model as unknown as Record<string, unknown>), checkModelOf(snap)).length };
}

/** 범위 · out.export 판정(대상 영역) — 모델러는 담당 시스템만 */
export function exportGate(b: BasisCtx, area: AreaInfo, action: string): void {
  const ctx = { ...b.ctx, systemOfArea: (a: string) => (a === area.id ? area.systemCode : b.ctx.systemOfArea(a)) };
  const d = lookupDenyCode(ctx, b.actor, 'out.export', { area: area.id }, true);
  if (d) throw deny(d, action, 'out.export');
}

@Injectable()
export class OutputsService {
  constructor(@InjectDb() private readonly db: Db) {}

  /**
   * 조회는 읽기 전용 REPEATABLE READ 트랜잭션 하나(TP2702-01) — 버전 상태 · 결재 문서 열람 판정 · 작업본 본문(체크포인트 + 갱신) · 사본을
   * 한 DB 시점에서 읽는다. 상태 edit를 읽은 뒤 제출이 커밋돼도 같은 시점의 본문만 보므로 결재 중 내용이 결재선 밖으로 나가지 않는다.
   */
  private read<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
    return this.db.transaction(fn, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  /** 조회 공통 — 범위 → 기준 사본 */
  private async view(tx: DbTx, me: Actor, areaId: string, q: BasisQuery, action: string) {
    const b = await basisCtx(tx, me);
    const { area, system } = await areaFor(tx, b, areaId, 'model.view', action);
    const basis = await resolveBasis(tx, b, area, system, q);
    return { b, area, system, basis };
  }

  async getDdl(me: Actor, areaId: string, q: Record<string, unknown>) {
    const { basis: bq, opts } = parseDdlQuery(q);
    return this.read(async (tx) => {
    const { area, system, basis } = await this.view(tx, me, areaId, bq, 'DDL을 조회');
    const built = await buildDdl(tx, area, system, basis, opts);
    const scoped = scopedEntities(built.model, opts.scope, opts.tables);
    const pii = piiColumns(scoped, await loadDomainSecurity(tx, area.id));
    const tables = built.model.entities.filter((e) => !e.ref && !e.del).map((e) => ({ id: e.id, phys: e.phys, name: e.name })).sort(byPhysThenName)
      .map((e) => ({ id: e.id, phys: e.phys || null, name: e.name }));
    return {
      basis: basisDto(basis), sql: built.sql, lineCount: built.lineCount, gate: built.result.gate,
      provenance: { snapshotHash: basis.snapshotHash, typeRulesVer: built.typeRulesVer, namingTemplate: built.namingTemplate, rendererVer: DDL_RENDERER_VER },
      fileName: ddlName(basis, area, basis.ver, basis.kind, opts.preset),
      tables, lineEntity: built.lineEntity, piiCount: pii.length, ...(built.pending !== undefined ? { syncPending: built.pending } : {}),
    };
    });
  }

  async getDdlGate(me: Actor, areaId: string, q: Record<string, unknown>) {
    const { basis: bq, opts } = parseDdlQuery(q);
    return this.read(async (tx) => {
      const { area, system, basis } = await this.view(tx, me, areaId, bq, 'DDL 점검을 조회');
      const built = await buildDdl(tx, area, system, basis, opts);
      return { basis: basisDto(basis), gate: built.result.gate };
    });
  }

  async getCompliance(me: Actor, areaId: string, q: Record<string, unknown>) {
    const bq = parseBasisQuery(q);
    return this.read(async (tx) => {
    const { system, basis } = await this.view(tx, me, areaId, bq, '준수율을 조회');
    const { input, policy, c } = await complianceAt(tx, system, basis);
    return { basis: basisDto(basis), ...c, entities: complianceEntities(input, policy) };
    });
  }

  /**
   * DDL 내려받기(BH-ddl-022 ~ 025 · 039 · R-14) — 검사 순서 고정: ① 본문 형식 ② 범위 · out.export · 사본 열람 ③ 없음 ④ 기준 work · ended 409 CONFLICT_STATE
   * ⑤ 해시 · 상태 바뀜 409 CONFLICT_STALE_REVISION ⑥ 게이트 B 차단 409 CONFLICT_GATE_BLOCKED ⑦ 개인정보 사유 400 VALIDATION_REQUIRED_INPUT(reason)
   * ⑧ 실행자 재검사 → 산출물 행(done) → 감사 — 한 트랜잭션.
   */
  async downloadDdl(me: Actor, areaId: string, body: unknown, o: WriteOrigin): Promise<FileReply> {
    const input = parseDownload(body);
    return this.db.transaction(async (tx) => {
      const b = await basisCtx(tx, me);
      const { area, system } = await areaFor(tx, b, areaId, 'model.view', 'DDL을 내려받기');
      exportGate(b, area, 'DDL을 내려받기');
      const basis = await resolveBasis(tx, b, area, system, input.basis, true);
      checkDownloadable(basis, 'DDL을 내려받기');
      if (input.expectedHash !== basis.snapshotHash || (input.basis.basis && input.basis.basis !== basis.kind)) {
        throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { kind: basis.kind, snapshotHash: basis.snapshotHash } });
      }
      const built = await buildDdl(tx, area, system, basis, input.opts);
      const blocks = built.result.gate.block.length;
      if (blocks > 0) throw fail('CONFLICT_GATE_BLOCKED', { count: blocks }, { detail: { block: blocks } });
      const pii = piiColumns(scopedEntities(basis.model, input.opts.scope, input.opts.tables), await loadDomainSecurity(tx, area.id));
      if (pii.length && !input.reason) throw fail('VALIDATION_REQUIRED_INPUT', { label: '사유' }, { field: 'reason', detail: { piiCount: pii.length } });
      await recheckActor(tx, me, o, [{ pid: 'out.export', system: system.code }]);
      const kind = basis.kind as 'confirmed' | 'review';
      const fileName = ddlName(basis, area, basis.ver, kind, input.opts.preset);
      const buf = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(built.sql, 'utf8')]);
      const row = await insertExport(tx, {
        kind: 'ddl', system, areaId: area.id, basis: { ...basis, namingTemplate: built.namingTemplate, typeRulesVer: built.typeRulesVer }, preset: input.opts.preset,
        options: { scope: input.opts.scope, tables: input.opts.tables, comments: input.opts.comments, fk: input.opts.fk },
        fileName, fileSha256: createHash('sha256').update(buf).digest('hex'), bytes: buf.length, lineCount: built.lineCount, piiCols: pii,
        reason: input.reason, by: me.id, status: 'done', rendererVer: DDL_RENDERER_VER,
      });
      await writeAudit(tx, me, o.ip, {
        act: exportAct('ddl', kind), target: fileName, sysCode: system.code,
        why: exportWhy({ system: system.name, lines: built.lineCount, ver: basis.ver, basis: kind, docId: basis.docId, hash: basis.snapshotHash!, pii: pii.length, reason: input.reason }),
      });
      return { body: buf, contentType: 'application/sql; charset=utf-8', disposition: contentDisposition(fileName), exportId: row.id, bytes: buf.length };
    });
  }
}

/** 내려받기 · 만들기 기준 — 확정본 · 결재 중 제출 사본만(M-7). 작업본 · 반려 · 회수는 409 CONFLICT_STATE(detail.step) */
export function checkDownloadable(basis: Basis, action: string): void {
  if (!(DDL_DOWNLOADABLE_BASIS as readonly DdlBasisKind[]).includes(basis.kind) || !basis.snapshotId) {
    throw fail('CONFLICT_STATE', { action }, { detail: { reason: basis.kind, ...(basis.kind === 'ended' && basis.step ? { step: basis.step } : {}) } });
  }
}
