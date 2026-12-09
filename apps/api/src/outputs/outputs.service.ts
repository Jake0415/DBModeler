import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  DDL_BASIS_KINDS, DDL_DOWNLOADABLE_BASIS, DDL_PRESETS, DDL_RENDERER_VER, DDL_SCOPES, DEFAULT_NAMING_TEMPLATE, SNAP_HASH_LABEL_RE, ddlFileName, defaultCheckPolicy,
  type Actor, type DdlBasisKind, type DdlPreset, type DdlScope, type NamingTemplate,
} from '@neodb/domain';
import { modelInvariants, toDdlExtra, type LiveItems } from '@neodb/model-doc';
import { complianceJudgeOf, complianceOf, ddl, defaultCompliancePolicy, lookupDenyCode, type ComplianceJudge, type CompliancePolicy, type DdlExtra, type DdlResult } from '@neodb/rules';
import { mergeExtra } from '../model-versions/model-check.ctx.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { deny, recheckActor } from '../model-imports/access.js';
import { systemTypeMap } from '../model-imports/plan-context.js';
import { areaFor, baseModel, basisCtx, logicalTypes, namingOf, resolveBasis, type AreaInfo, type Basis, type BasisCtx, type BasisModel, type BasisQuery, type SystemInfo } from './basis.js';
import {
  contentDisposition, exportAct, exportWhy, insertExport, personalDomains, physLineCount, physLineEntities, piiColumns, safeFilePart, scopedEntities, writeAudit,
} from './outputs.sql.js';

type Q = Db | DbTx;

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev */
export interface WriteOrigin { ip: string | null; rev: number | null }
/** 파일 응답 — 컨트롤러가 머리를 붙여 보낸다 */
export interface FileReply { body: Buffer | NodeJS.ReadableStream; contentType: string; disposition: string; exportId: string; bytes: number | null }

export interface DdlOpts { preset: DdlPreset; scope: DdlScope; tables: string[]; comments: boolean; fk: boolean }

/* ---------- 입력 검사 ---------- */

const LABEL: Record<string, string> = { basis: '기준', ver: '확정본 버전', snap: '결재 문서', preset: '프리셋', scope: '범위', tables: '테이블', comments: '주석 포함', fk: 'FK 포함', expectedHash: '사본 해시', reason: '사유', kind: '산출물 종류' };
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

export interface BuiltDdl { result: DdlResult; sql: string; lineCount: number; lineEntity: (string | null)[]; namingTemplate: { id: string; ver: number }; namingFallback: boolean; typeRulesVer: number }

/**
 * 실제 적용한 타입 규칙 판(TP2702-06) — 타입 규칙 판 이력(P3)이 없어 사본의 판(type_rules_ver)으로 다시 계산할 수 없다.
 * 계산은 늘 지금 시스템 타입 매핑(type_maps.rev, 저장한 매핑이 없으면 기본 규칙 = 0)으로 하므로 기록 · 응답도 그 판을 쓴다.
 */
export const appliedTypeRulesVer = (rev: number | null): number => rev ?? 0;

/**
 * DDL 파일 이름 — 스키마 · 영역 조각 모두 경로 글자 정리(TP2702-08).
 * 스키마는 본문과 같은 기준(basis.schemaName = 사본 schema_name ?? 지금 시스템 스키마 — BH-ddl-027 · 목업 ddl.html 334, TPG6F10-R1-05)
 */
export const ddlName = (src: Pick<SystemInfo, 'schemaName'>, area: Pick<AreaInfo, 'name'>, ver: number, basis: DdlBasisKind, preset: DdlPreset): string =>
  ddlFileName({ schema: safeFilePart(src.schemaName), area: safeFilePart(area.name), ver, basis, preset });

/** rules ddl() 입력을 모아 만든다 — 사본 행의 판(명명 템플릿)을 다시 읽고, 없으면 시스템의 지금 판(§13.7 — 보고) */
export async function buildDdl(db: Q, area: AreaInfo, system: SystemInfo, b: Basis, opts: DdlOpts): Promise<BuiltDdl> {
  const [types, tm, base, taken] = await Promise.all([
    logicalTypes(db), systemTypeMap(db, system.code, system.dbms), opts.preset === 'alter' ? baseModel(db, area.id, b.base) : Promise.resolve(null), takenNames(db, area),
  ]);
  let naming: NamingTemplate | null = await namingOf(db, b.namingTemplate);
  let ref = b.namingTemplate, namingFallback = false;
  if (!naming) {
    namingFallback = true;
    ref = { id: system.namingTemplateId, ver: system.namingTemplateVer };
    naming = (await namingOf(db, ref)) ?? DEFAULT_NAMING_TEMPLATE;
  }
  const live = { entities: b.model.entities, relations: b.model.relations, views: [], memos: [] } as unknown as LiveItems;
  const result = ddl({
    model: b.model, base, dbms: system.dbms, schema: b.schemaName, types, typeMap: { code: system.code, rules: tm.map }, naming,
    opts: { preset: opts.preset, scope: opts.scope, tables: opts.tables, comments: opts.comments, fk: opts.fk },
    header: {
      system: system.name, area: area.name, badge: badgeOf(b),
      provenance: { kind: b.kind, ver: b.ver, docId: b.docId, snapshotHash: b.snapshotHash, ...(b.kind === 'ended' && b.step ? { step: b.step } : {}) },
      baseVer: b.base?.ver ?? null,
    },
    invariants: modelInvariants(live),
    policy: { ver: defaultCheckPolicy().ver },
    takenNames: taken,
  });
  const lineEntity = physLineEntities(result.lines);
  const lineCount = physLineCount(result.text);
  if (lineEntity.length !== lineCount) throw new Error(`물리 줄 수가 맞지 않습니다(${lineEntity.length} ≠ ${lineCount})`);
  return { result, sql: result.text, lineCount, lineEntity, namingTemplate: ref, namingFallback, typeRulesVer: appliedTypeRulesVer(tm.rev) };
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

/** 준수율 판정 출처 — 판정 모델(judgedModel)의 extra.attrs[].s(없으면 빈 판정 = rules 규칙대로 미준수) */
export function judgeOf(model: BasisModel): Record<string, ComplianceJudge> {
  return complianceJudgeOf(judgedModel(model).extra);
}

/** 준수율 정책 — rules defaultCompliancePolicy(모델 화면과 같은 값) */
export function compliancePolicy(system: SystemInfo): CompliancePolicy {
  return defaultCompliancePolicy(system.dbms);
}

/** 엔터티별 준수(F-439 · ST-R08) — 같은 complianceOf를 그 엔터티 속성에만. 엔터티 자신의 몫은 빼고 속성 수만 센다 */
export function complianceEntities(model: BasisModel, judge: Record<string, ComplianceJudge>, policy: CompliancePolicy) {
  const extra = model.extra;
  const ents = model.entities.filter((e) => !e.ref && !e.del);
  const of = (e: BasisModel['entities'][number], attrs: BasisModel['entities'][number]['attrs']) =>
    complianceOf({ entities: [{ ...e, attrs: [...attrs] }], relations: [], ...(extra ? { extra } : {}) }, judge, policy);
  return ents.map((e) => {
    const none = of(e, []);
    const all = of(e, e.attrs);
    const violations = e.attrs.filter((a) => !a.del).filter((a) => of(e, [a]).bad > none.bad).map((a) => ({ entityId: e.id, attrId: a.id }));
    return { entityId: e.id, name: e.name, phys: e.phys || null, tot: all.tot - none.tot, bad: all.bad - none.bad, violations };
  }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.entityId < b.entityId ? -1 : 1));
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
    const scoped = scopedEntities(basis.model, opts.scope, opts.tables);
    const pii = piiColumns(scoped, await personalDomains(tx));
    const tables = basis.model.entities.filter((e) => !e.ref && !e.del).map((e) => ({ id: e.id, phys: e.phys, name: e.name })).sort(byPhysThenName)
      .map((e) => ({ id: e.id, phys: e.phys || null, name: e.name }));
    return {
      basis: basisDto(basis), sql: built.sql, lineCount: built.lineCount, gate: built.result.gate,
      provenance: { snapshotHash: basis.snapshotHash, typeRulesVer: built.typeRulesVer, namingTemplate: built.namingTemplate, rendererVer: DDL_RENDERER_VER },
      fileName: ddlName(basis, area, basis.ver, basis.kind, opts.preset),
      tables, lineEntity: built.lineEntity, piiCount: pii.length,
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
    const model = judgedModel(basis.model);
    const judge = judgeOf(model);
    const policy = compliancePolicy(system);
    const c = complianceOf(model, judge, policy);
    return { basis: basisDto(basis), ...c, entities: complianceEntities(model, judge, policy) };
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
      const pii = piiColumns(scopedEntities(basis.model, input.opts.scope, input.opts.tables), await personalDomains(tx));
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
