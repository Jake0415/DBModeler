/**
 * 표준 맞추기 판정 입력 읽기(T-P2-503b) — 문서 · 세대 · 사전 · 타입 매핑 · 정책.
 * 미리보기 · 적용은 이 모든 것을 **한 REPEATABLE READ 트랜잭션**에서 읽는다(502와 같은 이유 — 기준과 데이터가 어긋나지 않게, 설계 §13.3 ‘원본에서 다시 계산’).
 * 사전(stdJudge dict)은 602 loadStdJudgeInput을 그대로 쓴다(D-055 ③). 처리 계산 사전(rules StdAlignDict)은 여기서: 이름 · id로 고른 용어 · 엔터티 용어 + 도메인 → 모델 타입.
 */
import { and, eq, sql } from 'drizzle-orm';
import { readJudgeGens, schema, type DbTx } from '@neodb/db';
import { JUDGE_RULES_VER, type JudgeBasis, type StdAlignPick } from '@neodb/domain';
import { toSnapshot } from '@neodb/model-doc';
import type { CheckCtxInput, ModelCheckModel, StdAlignDict, StdAlignTerm, StdJudgeDict, StdJudgeDoc } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { loadDoc, systemTypeMap } from '../model-imports/plan-context.js';
import { loadStdJudgeInput } from '../model-versions/model-check.ctx.js';
import { domainModelType, modelOfSnapshot } from './std-align-calc.js';

type Q = Db | DbTx;
const MV = schema.modelVersions, SYS = schema.systems;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;

export interface VersionRow { state: 'edit' | 'review' | 'confirmed'; frozenSeq: number | null; freezeExpiresAt: Date | null }

export async function versionRow(db: Q, areaId: string, ver: number): Promise<VersionRow | null> {
  const [v] = await db.select({ state: MV.state, frozenSeq: MV.frozenSeq, freezeExpiresAt: MV.freezeExpiresAt }).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
  return v ?? null;
}

export async function systemDbms(db: Q, code: string): Promise<string> {
  const [s] = await db.select({ dbms: SYS.dbms }).from(SYS).where(eq(SYS.code, code));
  return s?.dbms ?? 'Oracle';
}

/** 작업본 최신(체크포인트 + 뒤 갱신) → 판정 입력 모델 · 순번. 문서가 아직 없으면 빈 모델 · 순번 0 */
export async function loadWorkModel(db: Q, areaId: string, ver: number): Promise<{ model: ModelCheckModel; seq: number }> {
  const d = await loadDoc(db, areaId, ver);
  if (!d) return { model: { entities: [], relations: [] } as unknown as ModelCheckModel, seq: 0 };
  try {
    return { model: modelOfSnapshot(toSnapshot(d.doc)), seq: d.seq };
  } finally {
    d.doc.destroy();
  }
}

/** 처리 계산 사전 — 이름(모델 · 고른 행 제안) · id(고른 용어 · 연결 용어)로 고른 용어 · 엔터티 용어, 그 도메인들의 모델 타입(시스템 매핑에 있는 논리 타입만) */
export async function loadAlignDict(db: Q, model: ModelCheckModel, picks: readonly StdAlignPick[], systemCode: string, dbms: string): Promise<StdAlignDict> {
  const names = new Set<string>(), ids = new Set<string>(), domIds = new Set<string>();
  for (const e of model.entities) {
    if (e.name) names.add(e.name);
    for (const a of e.attrs) if (a.name) names.add(a.name);
  }
  for (const x of Object.values(model.extra?.attrs ?? {})) if (x?.term) ids.add(x.term);
  for (const x of Object.values(model.extra?.entities ?? {})) if (x?.term) ids.add(x.term);
  for (const p of picks) {
    if (p.termId) ids.add(p.termId);
    if (p.proposal?.name) names.add(p.proposal.name);
    if (p.proposal?.domainId) domIds.add(p.proposal.domainId);
  }
  const terms = await alignTerms(db, [...names], [...ids]);
  for (const t of terms) if (t.domainId) domIds.add(t.domainId);
  return { terms, domainTypes: await domainTypes(db, [...domIds], systemCode, dbms) };
}

export async function alignTerms(db: Q, names: readonly string[], ids: readonly string[]): Promise<StdAlignTerm[]> {
  if (!names.length && !ids.length) return [];
  const t = rowsOf<{ id: string; name: string; abbr: string; domain_id: string; code_id: string | null; ver: number; status: StdAlignTerm['status'] }>(await db.execute(sql`
    select id, name, abbr, domain_id, code_id, ver, status from dict.terms where name = any(${tarr(names)}) or id = any(${tarr(ids)})`));
  const e = rowsOf<{ id: string; name: string; abbr: string; ver: number; status: StdAlignTerm['status'] }>(await db.execute(sql`
    select id, name, abbr, ver, status from dict.entity_terms where name = any(${tarr(names)}) or id = any(${tarr(ids)})`));
  return [
    ...t.map((r) => ({ id: r.id, kind: 'term' as const, name: r.name, abbr: r.abbr, domainId: r.domain_id, codeId: r.code_id, ver: Number(r.ver), status: r.status })),
    ...e.map((r) => ({ id: r.id, kind: 'entity-term' as const, name: r.name, abbr: r.abbr, domainId: null, ver: Number(r.ver), status: r.status })),
  ];
}

async function domainTypes(db: Q, ids: readonly string[], systemCode: string, dbms: string): Promise<StdAlignDict['domainTypes']> {
  if (!ids.length) return {};
  const rows = rowsOf<{ id: string; name: string; data_type: string; length: number | null; scale: number | null }>(await db.execute(sql`
    select id, name, data_type, length, scale from dict.domains where id = any(${tarr(ids)})`));
  const abs = new Set(Object.keys((await systemTypeMap(db, systemCode, dbms)).map));
  const out: Record<string, { t: string | null; len: number | null; scale: number | null }> = {};
  for (const r of rows) {
    const ty = domainModelType({ name: r.name, dataType: r.data_type, length: r.length === null ? null : Number(r.length), scale: r.scale === null ? null : Number(r.scale) }, abs);
    if (ty) out[r.id] = ty;
  }
  return out;
}

/** 지금 기준 — 작업본 순번 · 세 세대 · 판정 규칙 판 */
export async function basisNow(db: Q, srcSeq: number | null): Promise<JudgeBasis> {
  const g = await readJudgeGens(db);
  return { srcSeq, dictGen: g.dict, typeGen: g.type, policyGen: g.policy, rulesVer: JUDGE_RULES_VER };
}

export interface JudgeInput { dict: StdJudgeDict; docs: Record<string, StdJudgeDoc> }
export const judgeInput = (db: Q, model: ModelCheckModel): Promise<JudgeInput> => loadStdJudgeInput(db, model);
export const ctxOf = (j: JudgeInput): CheckCtxInput => ({ dict: j.dict.entries, open: j.dict.open ?? [] });
