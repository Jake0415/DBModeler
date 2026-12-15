/**
 * DB에만 있는 테이블 → 업무 영역 가져오기 계획(T-P5-209 · 12-c3-contract §3 · 조각 dbcatImportPreview · dbcatImport) — 순수 계산(DB 없음).
 * - 요청 검사(parseImportBody) · 판정(추가 · 건너뜀 · 뺌 — domain dbcatImportCands) · 관계(스키마.테이블로 부모 식별) · 서명(domain dbcatImportSig)
 * - 모델 초안(ModelDefDraft — model-imports 공개 경로가 계획 · 적용하는 입력, RV-R01 DDL 가져오기와 같은 ‘기존 영역에 추가만’)
 * - 표시 판정(DbcatPerms.import — C3 §1 3단)
 */
import {
  DBCAT_IMPORT_WHY, MODEL_DEF_DRAFT_VER, dbcatExMatcher, dbcatExRules, dbcatImportCands, dbcatImportSig, dbcatWriteGate,
  type Actor, type DbcatData, type DbcatDbms, type DbcatExRules, type DbcatImportVerdict, type ModelDefDraft, type ModelDefDraftColumn, type ModelDefDraftTable, type ModelDefPlan, type PlanRelation,
} from '@neodb/domain';
import { canUser, type PlanArea } from '@neodb/rules';
import { fail } from '../common/errors.js';
import { rulesCtx } from '../model-imports/plan-context.js';
import { UUID_RE } from './dbcat-access.js';

const SIG_RE = /^[0-9a-f]{64}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
const required = (field: string, label: string) => fail('VALIDATION_REQUIRED_INPUT', { label }, { field });
const badFormat = (field: string, label: string) => fail('VALIDATION_FORMAT', { label }, { field });

export interface ImportBody { areaId: string; tables: string[]; sig: string | null; rev: number | null }

/** 요청 본문(DbcatImportPreviewRequest · DbcatImportRequest) — 모르는 칸 400 · 영역 필수 · 형식 400 · 고른 테이블 없음 422 DBCAT_IMPORT_EMPTY */
export function parseImportBody(body: unknown, exec: boolean): ImportBody {
  if (!isObj(body)) throw malformed();
  const allowed = exec ? ['areaId', 'tables', 'sig', 'rev'] : ['areaId', 'tables'];
  for (const k of Object.keys(body)) if (!allowed.includes(k)) throw malformed(k);
  if (body.areaId === undefined || body.areaId === null || body.areaId === '') throw required('areaId', '대상 업무 영역');
  if (typeof body.areaId !== 'string' || !UUID_RE.test(body.areaId)) throw badFormat('areaId', '대상 업무 영역');
  if (body.tables === undefined || body.tables === null || (Array.isArray(body.tables) && !body.tables.length)) throw fail('DBCAT_IMPORT_EMPTY', undefined, { field: 'tables' });
  if (!Array.isArray(body.tables) || body.tables.length > 2000 || body.tables.some((t) => typeof t !== 'string' || t.length < 3 || t.length > 300)) throw badFormat('tables', '가져올 테이블');
  let sig: string | null = null, rev: number | null = null;
  if (exec) {
    if (body.sig === undefined || body.sig === null || body.sig === '') throw required('sig', '계획 서명');
    if (typeof body.sig !== 'string' || !SIG_RE.test(body.sig)) throw badFormat('sig', '계획 서명');
    if (body.rev === undefined || body.rev === null) throw required('rev', '저장본 rev');
    if (typeof body.rev !== 'number' || !Number.isInteger(body.rev) || body.rev < 0) throw badFormat('rev', '저장본 rev');
    sig = body.sig; rev = body.rev;
  }
  return { areaId: body.areaId, tables: [...new Set(body.tables as string[])], sig, rev };
}

export interface PlanTableDto { key: string; s: string; t: string; cm: string; cols: number; verdict: DbcatImportVerdict; why: string | null }
export interface PlanParentDto { kind: 'table' | 'entity'; key: string | null; id: string | null }
export interface PlanRelDto { child: string; k: string; parent: PlanParentDto; ident: boolean; mandatory: boolean }
export interface ImportCountsDto { add: number; skip: number; out: number; rels: number; fkOnly: number }
export interface ImportPlanDto {
  snapshotId: string; sourceId: string; systemCode: string; areaId: string; areaName: string; ver: number; rev: number; sig: string;
  tables: PlanTableDto[]; rels: PlanRelDto[]; counts: ImportCountsDto;
}

export interface PlanImportInput {
  snap: { id: string; sourceId: string; systemCode: string };
  src: { dbms: DbcatDbms; schemas: readonly string[]; ex?: Partial<DbcatExRules> | null };
  data: DbcatData;
  area: { id: string; name: string };
  ver: number;
  rev: number;
  /** 같은 시스템 모든 영역(작업본 · 확정본 · 열람 여부) — model-imports loadPlanContext */
  areas: readonly PlanArea[];
  tables: readonly string[];
}

/**
 * 같은 시스템 모든 영역(작업본 · 확정본)의 엔터티 물리명 대문자 집합 — 후보(dbcatListImportCandidates)와 계획(planImport 건너뜀 판정)이 같은 기준(T-P5-214 · F-1665).
 */
export function sysPhysUpper(areas: readonly PlanArea[]): Set<string> {
  const out = new Set<string>();
  for (const a of areas) for (const e of [...(a.working?.entities ?? []), ...(a.confirmed?.entities ?? [])]) out.add(String(e.phys).toUpperCase());
  return out;
}

const NUM = /^(NUMBER|NUMERIC|DECIMAL|DEC|FLOAT|INTEGER|INT|SMALLINT|BIGINT)$/i;
const DRAFT_SHEET = 'DB 카탈로그';
const up = (x: string) => String(x).toUpperCase();

/**
 * 계획 + 초안. 판정(§3-1 · §3-2): 뷰 · 구체화 뷰 · 제외 규칙(테이블) = 뺌, 같은 시스템 어느 영역의 작업본 · 확정본에 같은 물리명(대소문자 무시) = 건너뜀
 * (열람 밖 영역은 이름 대신 ‘열람 권한 밖의 업무 영역’), 같은 물리명이 앞 스키마에 있으면 건너뜀(앞 하나만), 나머지 추가.
 * 관계(§3-3): FK가 함께 가져오는 테이블(스키마까지 같음) 또는 대상 영역 작업본의 기존 엔터티(물리명)를 가리키면 관계, 아니면 ‘FK 후보’만(counts.fkOnly).
 * 판에 없는 테이블을 고르면 400 VALIDATION_FORMAT. 추가 0의 422 DBCAT_IMPORT_EMPTY는 부르는 쪽이 assertImportable로(실행은 서명 비교 뒤).
 * apply = 같은 판정 · 관계의 적용 계획(ModelDefPlan) — model-imports가 그대로 저장 · collab으로 보낸다(미리보기 건수 = 실제 반영 = 감사 건수).
 */
export function planImport(i: PlanImportInput): { plan: ImportPlanDto; draft: ModelDefDraft; apply: ModelDefPlan } {
  const byKey = new Map(i.data.tables.map((t) => [`${t.s}.${t.t}`, t]));
  const missing = i.tables.filter((k) => !byKey.has(k));
  if (missing.length) throw fail('VALIDATION_FORMAT', { label: '가져올 테이블' }, { field: 'tables', detail: { missing: missing.slice(0, 20) } });
  // 같은 시스템 영역의 물리명 → 처음 만난 영역(작업본 · 확정본 — 대소문자 무시)
  const physArea = new Map<string, PlanArea>();
  for (const a of i.areas) for (const e of [...(a.working?.entities ?? []), ...(a.confirmed?.entities ?? [])]) if (!physArea.has(up(e.phys))) physArea.set(up(e.phys), a);
  const cands = new Map(dbcatImportCands(i.data, i.src, new Set(physArea.keys())).map((c) => [c.key, c]));
  const X = dbcatExMatcher(dbcatExRules(i.src.ex ?? null));
  const cols = new Map<string, DbcatData['columns']>();
  for (const c of i.data.columns) { const k = `${c.s}.${c.t}`; const l = cols.get(k); if (l) l.push(c); else cols.set(k, [c]); }

  const tables: PlanTableDto[] = [...i.tables].sort().map((key) => {
    const t = byKey.get(key)!;
    const base = { key, s: t.s, t: t.t, cm: t.cm || '', cols: cols.get(key)?.length ?? 0 };
    if (t.ty !== 'TABLE') return { ...base, verdict: 'out', why: '뷰 · 구체화 뷰는 가져오지 않습니다' };
    if (X.table(t.t)) return { ...base, verdict: 'out', why: '비교 제외 규칙에 걸린 테이블입니다' };
    const a = physArea.get(up(t.t));
    if (a) return { ...base, verdict: 'skip', why: `같은 물리명이 ${a.visible ? `업무 영역 ‘${a.name}’` : DBCAT_IMPORT_WHY.hiddenArea}에 있습니다` };
    const c = cands.get(key);
    if (c?.dup) return { ...base, verdict: 'skip', why: c.dup };
    return { ...base, verdict: 'add', why: null };
  });
  // 추가 0이어도 계획은 낸다 — 실행은 서명 · rev 비교(409 DBCAT_IMPORT_STALE)가 먼저, 그다음 assertImportable(TP5209-03 · C3 §3-4 · §5)
  const adds = tables.filter((t) => t.verdict === 'add');

  const addKeys = new Set(adds.map((t) => t.key));
  const addNames = new Set(adds.map((t) => up(t.t)));
  const target = i.areas.find((a) => a.areaId === i.area.id);
  const targetEnt = new Map((target?.working?.entities ?? []).map((e) => [up(e.phys), e]));
  const rels: PlanRelDto[] = [];
  /** 적용 계획의 관계(미리보기 rels와 같은 순서 · 같은 수 — TP5209-02) */
  const applyRels: PlanRelation[] = [];
  let fkOnly = 0;
  /** 이미 센 관계의 연결 열쇠(자식 · 부모 · FK 짝 — TP5209-02) */
  const linked = new Set<string>();
  /** 자식 컬럼(키) → 초안 fkCand */
  const fkCand = new Map<string, { table: string; column: string | null } | null>();
  for (const t of adds) {
    const pk = new Set(i.data.cons.filter((k) => k.s === t.s && k.t === t.t && k.ty === 'P').map((k) => k.c));
    const colOf = new Map((cols.get(t.key) ?? []).map((c) => [c.c, c]));
    const fks = new Map<string, DbcatData['cons']>();
    for (const k of i.data.cons) if (k.s === t.s && k.t === t.t && k.ty === 'R') { const l = fks.get(k.k); if (l) l.push(k); else fks.set(k.k, [k]); }
    for (const [name, parts] of [...fks.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
      const p0 = parts[0]!;
      const pkey = `${p0.rs}.${p0.rt}`;
      const fkCols = [...parts].sort((a, b) => a.pos - b.pos);
      let parent: PlanParentDto | null = null;
      let applyParent: Pick<PlanRelation, 'parentKind' | 'parentPhys' | 'parentAreaId' | 'parentEntityId'> | null = null;
      // 연결 컬럼(자식 → 부모)이 모두 실제로 있어야 관계 — collab buildImport가 잇지 못하는 관계(부모 컬럼 없음)는 세지 않고 FK 후보만(TP5209-02)
      if (addKeys.has(pkey)) {
        const pcols = new Set((cols.get(pkey) ?? []).map((c) => up(c.c)));
        if (fkCols.every((k) => k.rc && pcols.has(up(k.rc)))) {
          parent = { kind: 'table', key: pkey, id: null };
          applyParent = { parentKind: 'file', parentPhys: p0.rt, parentAreaId: null, parentEntityId: null };
        }
      } else if (!addNames.has(up(p0.rt)) && targetEnt.has(up(p0.rt))) {
        const e = targetEnt.get(up(p0.rt))!;
        const pcols = new Set(e.attrs.map((a) => up(a.phys)));
        if (fkCols.every((k) => k.rc && pcols.has(up(k.rc)))) {
          parent = { kind: 'entity', key: null, id: e.id };
          applyParent = { parentKind: 'target', parentPhys: e.phys, parentAreaId: i.area.id, parentEntityId: e.id };
        }
      }
      // 이름만 다르고 부모 · 연결 컬럼 짝이 같은 FK는 관계 한 건(TP5209-02) — collab buildImport가 같은 부모 · 자식 · FK 짝 관계를 건너뛰는 것과 같은 열쇠.
      // 두 번째부터는 관계로도 FK 후보로도 세지 않는다(미리보기 = 보낸 계획 = 모델 = 감사 건수)
      if (parent && applyParent) {
        const pairs = fkCols.map((k) => JSON.stringify([up(k.c), up(k.rc)])).sort();
        const linkKey = JSON.stringify([t.key, parent, pairs]);
        if (linked.has(linkKey)) continue;
        linked.add(linkKey);
        rels.push({ child: t.key, k: name, parent, ident: fkCols.every((k) => pk.has(k.c)), mandatory: fkCols.every((k) => pk.has(k.c) || colOf.get(k.c)?.nl === 'N') });
        applyRels.push({ child: t.t, ...applyParent, columns: fkCols.map((k) => ({ col: k.c, parentCol: k.rc })), status: 'new', take: true });
      } else fkOnly += 1;
      // 초안 FK 후보: 부모를 이었거나, 같은 이름의 다른 스키마 테이블을 함께 가져오지 않을 때만(부모를 잘못 잇지 않게 — §3-3)
      const safe = parent !== null || !addNames.has(up(p0.rt));
      for (const k of fkCols) fkCand.set(`${t.key}\u0000${k.c}`, safe ? { table: p0.rt, column: k.rc || null } : null);
    }
  }

  const sig = dbcatImportSig({
    src: i.snap.sourceId, snap: i.snap.id, sys: i.snap.systemCode, area: i.area.id, ver: i.ver, rev: i.rev,
    tables: tables.map((t) => ({ key: t.key, verdict: t.verdict })),
    rels: rels.map((r) => ({ child: r.child, k: r.k, parent: r.parent.kind === 'table' ? { kind: 'table' as const, key: r.parent.key! } : { kind: 'entity' as const, id: r.parent.id! } })),
  });
  const counts: ImportCountsDto = {
    add: adds.length, skip: tables.filter((t) => t.verdict === 'skip').length, out: tables.filter((t) => t.verdict === 'out').length, rels: rels.length, fkOnly,
  };

  let row = 0;
  const draftTables: ModelDefDraftTable[] = adds.map((t) => {
    const pk = new Set(i.data.cons.filter((k) => k.s === t.s && k.t === t.t && k.ty === 'P').map((k) => k.c));
    const at = { sheet: DRAFT_SHEET, row: ++row };
    const columns: ModelDefDraftColumn[] = [...(cols.get(t.key) ?? [])]
      .sort((a, b) => (a.i ?? Number.MAX_SAFE_INTEGER) - (b.i ?? Number.MAX_SAFE_INTEGER) || (a.c < b.c ? -1 : a.c > b.c ? 1 : 0))
      .map((c) => {
        const num = c.p != null && (NUM.test(c.dt) || c.len == null);
        return {
          phys: c.c, logical: c.cm || c.c, t: c.dt,
          len: num ? String(c.p) : c.len != null ? String(c.len) : null, scale: num && c.sc != null ? String(c.sc) : null,
          pk: pk.has(c.c), required: pk.has(c.c) || c.nl === 'N', defaultValue: c.df ? c.df : null, desc: null,
          fkCand: fkCand.get(`${t.key}\u0000${c.c}`) ?? null, at: { sheet: DRAFT_SHEET, row: ++row },
        };
      });
    return { phys: t.t, logical: t.cm || t.t, desc: null, logicalAlts: [], descAlts: [], columns, at };
  });

  // 적용 계획(TP5209-02) — 미리보기와 같은 판정 · 관계를 그대로 저장 · collab으로 보낸다(실행 때 model-imports 계획기로 관계를 다시 판정하지 않음)
  const apply: ModelDefPlan = {
    target: 'existing_area', areaId: i.area.id,
    tables: adds.map((t) => ({ phys: t.t, action: 'add', matches: [], revive: null, reviveChoice: null, issues: [] })),
    relations: applyRels,
    summary: {
      ok: counts.add, excluded: counts.out, dup: 0, skipped: counts.skip, revived: 0,
      columns: draftTables.reduce((n, t) => n + t.columns.length, 0), relations: counts.rels, blocking: 0, errors: 0, warns: 0,
    },
  };

  return {
    plan: {
      snapshotId: i.snap.id, sourceId: i.snap.sourceId, systemCode: i.snap.systemCode, areaId: i.area.id, areaName: i.area.name, ver: i.ver, rev: i.rev, sig,
      tables, rels, counts,
    },
    draft: { ver: MODEL_DEF_DRAFT_VER, tables: draftTables },
    apply,
  };
}

/** 가져올 테이블이 0이면 422 DBCAT_IMPORT_EMPTY — 미리보기는 계획 직후, 실행은 서명 · rev 비교 뒤(C3 §5 · TP5209-03) */
export function assertImportable(plan: ImportPlanDto): void {
  if (plan.counts.add < 1) throw fail('DBCAT_IMPORT_EMPTY', undefined, { field: 'tables' });
}

/**
 * 표시 판정 DbcatPerms.import(C3 §1 3단 · 조각 DbcatImportGate) — 역할 없음 role=false(숨김 + 안내),
 * 역할은 있으나 담당 밖 · 시스템 사용 중지 · 삭제 · 편집할 수 있는 영역 없음 → why(흐리게). 최신 판 여부는 판을 고른 화면이 본다.
 */
export function importGateOf(actor: Actor, sys: { code: string; off: boolean; deleted: boolean }, editableAreas: number): { role: boolean; why: string | null } {
  if (!canUser(rulesCtx(), actor, 'dbcat.import')) return { role: false, why: DBCAT_IMPORT_WHY.role };
  if (!canUser(rulesCtx(), actor, 'dbcat.import', { system: sys.code })) return { role: true, why: DBCAT_IMPORT_WHY.scope };
  const g = dbcatWriteGate({ action: 'source', can: true, sys: { code: sys.code, off: sys.off, deleted: sys.deleted } });
  if (!g.ok) return { role: true, why: g.why };
  if (editableAreas < 1) return { role: true, why: DBCAT_IMPORT_WHY.noArea };
  return { role: true, why: null };
}
