import {
  COMMON_GROUP_AREA, DICT_COMPARE_RESULTS, DICT_COMPARE_TEXT, ENTITY_CLASS_INFO, LIBRARY_STATE_TEXT, SYSCOL_CODE_TABLE_SUFFIX, SYSCOL_DROP_WARN, SYSCOL_EXCLUDABLE, SYSCOL_LIMIT,
  SYSCOL_NAME_RE, SYSCOL_NOT_NULL_LATER_WARN, SYSCOL_REG_PREFIX, SUBTYPE_PREMISE_TEXT, UK_PROBLEM_TEXT, isEntityClass, subtypeStrategyOf, type SubtypePremiseCode, isEntityLevel, isEntityType, libraryInUseText,
  type DictCompareChange, type DictComparePoint, type DictCompareResult, type DictCompareRow, type EntityClass, type EntityLevel, type EntityType, type ExportAppendix,
  type ExportAppendixKind, type ExportAppendixWhy, type LibraryEntry, type NamingTemplate, type SubtypeDef, type SubtypeStrategy, type SyscolExcludable, type SystemColumnDef,
  type UkProblem,
} from '@neodb/domain';
import { dictChangeSince } from './dict-changes.js';
import { physName } from './naming.js';

/**
 * W2 판정(T-P5-402) — 33-w2-mockup §3 · 목업 assets/w2.js 규칙 함수를 옮긴 순수 함수. 입력은 모델 문서 스냅샷 모양(EntitySnap · RelationSnap)의 필요한 칸만 받는다
 * (packages/model-doc를 import하지 않는다 — 403이 schema.ts에 칸을 더하면 그 값을 그대로 넘긴다). 칸 뜻은 @neodb/domain model-w2 머리 주석.
 */

export interface W2Attr { id: string; name: string; phys: string; type: string | null; pk: boolean; nn: boolean }
export interface W2Entity {
  id: string; name: string; phys: string; attrs: readonly W2Attr[];
  ref?: { area: string; id: string; ver?: number } | null;
  cls?: string | null; lv?: string | null; ty?: string | null; sub?: SubtypeDef | null; lib?: boolean | null; uks?: ReadonlyArray<readonly string[]> | null;
}
export interface W2Relation { id: string; from: string; to: string }

/* ---------- 분류 · 단계 · 유형 (LG-R09) ---------- */

/** 단계 — 정한 값, 없으면 분류가 정한 단계(K · M 본질적, A 실용적), 둘 다 없으면 null(목업 w2Level) */
export function entityLevelOf(e: Pick<W2Entity, 'cls' | 'lv'>): EntityLevel | null {
  if (isEntityLevel(e.lv)) return e.lv;
  return isEntityClass(e.cls) ? ENTITY_CLASS_INFO[e.cls].level : null;
}
/**
 * 분류 바꾸기(목업 w2SetClass) — 새 분류가 K · M · A면 단계를 그 분류의 단계로 함께 바꾼다. 빈 값('')이면 분류만 지우고 단계는 그대로(정해 둔 값 또는 null).
 * levelChanged = 화면에 보이는 단계가 바뀌었으면 새 단계(토스트 ‘단계를 ‘…’(으)로 맞췄습니다’), 아니면 null.
 */
export function setEntityClass(e: Pick<W2Entity, 'cls' | 'lv'>, c: EntityClass | ''): { cls: EntityClass | null; lv: EntityLevel | null; levelChanged: EntityLevel | null } {
  const was = entityLevelOf(e);
  if (!c) return { cls: null, lv: isEntityLevel(e.lv) ? e.lv : null, levelChanged: null };
  const lv = ENTITY_CLASS_INFO[c].level;
  return { cls: c, lv, levelChanged: lv !== was ? lv : null };
}
/** 유형 — 없거나 모르는 값이면 normal(목업 w2Type) */
export const entityTypeOf = (e: Pick<W2Entity, 'ty'>): EntityType => (isEntityType(e.ty) ? e.ty : 'normal');

/* ---------- 서브타입 (LG-R08) ---------- */

export interface SubtypeIssue { code: 'self' | 'missing' | 'ref' | 'taken' | 'disc' | SubtypePremiseCode; id: string; msg: string }

/** 계획에 들어갈 서브타입 — 같은 영역에 있고 참조가 아니며 슈퍼타입 자신이 아닌 것(고른 순서) */
const planKids = (sup: W2Entity, def: SubtypeDef, entities: readonly W2Entity[]): W2Entity[] =>
  def.kids.map((k) => entities.find((e) => e.id === k && !e.ref)).filter((e): e is W2Entity => !!e && e.id !== sup.id);

/**
 * 전략별 전제(33 §4 · TP5402-03) — split = 계획에 들어갈 서브타입 1개 이상(noKids) · one = 구분 속성이 있고(noDisc) 슈퍼타입 속성이어야(disc) · each = 슈퍼 PK(noPk).
 * 맞으면 null. 다른 전략의 전제는 묻지 않는다. id = 슈퍼타입 id(disc는 구분 속성 id).
 */
export function subtypePremise(sup: W2Entity, def: SubtypeDef, entities: readonly W2Entity[], strat: SubtypeStrategy): SubtypeIssue | null {
  const hit = (code: SubtypePremiseCode): SubtypeIssue => ({ code, id: sup.id, msg: SUBTYPE_PREMISE_TEXT[code] });
  if (strat === 'split') return planKids(sup, def, entities).length ? null : hit('noKids');
  if (strat === 'each') return sup.attrs.some((a) => a.pk) ? null : hit('noPk');
  if (!def.disc) return hit('noDisc');
  return sup.attrs.some((a) => a.id === def.disc) ? null : { code: 'disc', id: def.disc, msg: '구분 속성이 슈퍼타입에 없습니다 — 한 테이블로 합치려면 구분 컬럼이 있어야 합니다' };
}

/**
 * 서브타입 정의 검사(저장 전 — 403 · 405가 부른다) — 자기 자신 · 영역에 없는(지운) 엔터티 · 참조 엔터티 · 이미 다른 슈퍼타입의 서브타입이면 막음,
 * 구분 속성 id가 슈퍼타입에 없으면 막음, 저장된 전략(def.phys, 없으면 one)의 전제(subtypePremise)를 어기면 막음(TP5402-03).
 */
export function subtypeIssues(sup: W2Entity, def: SubtypeDef, entities: readonly W2Entity[]): SubtypeIssue[] {
  const out: SubtypeIssue[] = [];
  const byId = new Map(entities.map((e) => [e.id, e]));
  for (const k of def.kids) {
    const e = byId.get(k);
    if (k === sup.id) out.push({ code: 'self', id: k, msg: '슈퍼타입 자신을 서브타입으로 고를 수 없습니다' });
    else if (!e) out.push({ code: 'missing', id: k, msg: '이 업무 영역에 없는 엔터티입니다' });
    else if (e.ref) out.push({ code: 'ref', id: k, msg: `참조 엔터티 ‘${e.name}’은(는) 서브타입이 될 수 없습니다 — 원본 영역에서 정하세요` });
    else {
      const owner = entities.find((x) => x.id !== sup.id && x.sub?.kids.includes(k));
      if (owner) out.push({ code: 'taken', id: k, msg: `‘${e.name}’은(는) 이미 ‘${owner.name}’의 서브타입입니다` });
    }
  }
  if (def.disc && !sup.attrs.some((a) => a.id === def.disc)) out.push({ code: 'disc', id: def.disc, msg: '구분 속성이 슈퍼타입에 없습니다' });
  const pre = subtypePremise(sup, def, entities, subtypeStrategyOf(def));
  if (pre && pre.code !== 'disc') out.push(pre);
  return out;
}

/**
 * 저장 거부(403 공동 편집 저장 · 405 서버 재검사) — 정의 검사의 첫 문제를 422 MODEL_SUBTYPE_INVALID로. detail = { entityId: 슈퍼타입 id, reason: SubtypeIssue code }. 문제 없으면 null
 */
export function subtypeSaveBlock(sup: W2Entity, def: SubtypeDef, entities: readonly W2Entity[]): { code: 'MODEL_SUBTYPE_INVALID'; status: 422; detail: { entityId: string; reason: SubtypeIssue['code'] }; msg: string } | null {
  const first = subtypeIssues(sup, def, entities)[0];
  return first ? { code: 'MODEL_SUBTYPE_INVALID', status: 422, detail: { entityId: sup.id, reason: first.code }, msg: first.msg } : null;
}

/** nn = 속성의 NOT NULL 그대로 · nullable = 합침(one) 때문에 NULL 허용이 되는 서브타입 고유 컬럼(미리보기 ‘널 허용’ 배지 — DDL은 nn이 있어도 NULL 허용) */
export interface SubtypeCol { attrId: string; phys: string; name: string; type: string; pk: boolean; fk: boolean; nn: boolean; nullable: boolean; /** 출처 엔터티 id */ from: string }
export interface SubtypeTable { entityId: string; phys: string; name: string; cols: SubtypeCol[]; /** each 전략의 서브 테이블 — 슈퍼 PK를 가리키는 FK */ fk?: { name: string; ref: string; cols: string[] } }
/** ok=false — 고른 전략의 전제(subtypePremise)를 어김: 테이블을 내지 않는다(물리 보기 · DDL은 이 슈퍼타입을 막고 issue를 보인다, 미리보기는 warn) */
export type SubtypePlan = { ok: true; tables: SubtypeTable[]; warn: string } | { ok: false; issue: SubtypeIssue; warn: string };

/**
 * 고른 전략으로 만들어질 테이블(목업 w2SubSplit — 미리보기 · 405 DDL · 물리 보기가 같은 판정).
 * 서브타입 테이블 이름 = 서브타입 엔터티의 물리명(엔터티 물리명은 이미 명명 템플릿 · 표준 용어로 정해진다 — LG-R05). 물리명이 비어 있으면 자리 이름 `<슈퍼 기본명>_S<n><접미>`.
 * each의 FK 이름 = 명명 템플릿 fk(ChildTable = 서브 테이블 · ParentTable = 슈퍼 테이블 · Seq = 1), 템플릿을 주지 않으면 `<서브 테이블>_FK1`.
 * 서브타입 고유 컬럼 = 서브타입 엔터티의 PK 아닌 속성(슈퍼 PK를 물려받으므로).
 */
export function subtypePlan(sup: W2Entity, def: SubtypeDef, entities: readonly W2Entity[], relations: readonly W2Relation[], strat: SubtypeStrategy, opts: { tpl?: NamingTemplate; dbms?: string } = {}): SubtypePlan {
  const issue = subtypePremise(sup, def, entities, strat);
  if (issue) return { ok: false, issue, warn: issue.msg };
  const kids = planKids(sup, def, entities);
  const suf = /_[A-Z]$/.exec(sup.phys)?.[0] ?? '';
  const base = suf ? sup.phys.slice(0, -suf.length) : sup.phys;
  const kidPhys = (k: W2Entity, i: number) => (k.phys && k.phys !== '—' ? k.phys : `${base}_S${i + 1}${suf}`);
  const col = (a: W2Attr, from: string, x: Partial<SubtypeCol> = {}): SubtypeCol => ({ attrId: a.id, phys: a.phys, name: a.name, type: a.type ?? '', pk: a.pk, fk: false, nn: a.nn || a.pk, nullable: false, from, ...x });
  const own = (k: W2Entity) => k.attrs.filter((a) => !a.pk);
  let tables: SubtypeTable[];
  let warn = '';
  if (strat === 'split') {
    tables = kids.map((k, i) => ({ entityId: k.id, phys: kidPhys(k, i), name: k.name, cols: [...sup.attrs.map((a) => col(a, sup.id)), ...own(k).map((a) => col(a, k.id))] }));
    const inR = relations.filter((r) => r.from === sup.id && r.to !== sup.id).length;
    if (inR) warn = `슈퍼타입이 부모인 관계 ${inR}개는 분할하면 FK를 둘 테이블이 하나로 정해지지 않습니다 — ‘슈퍼 · 서브 각각 테이블’을 검토하세요`;
  } else if (strat === 'each') {
    const pk = sup.attrs.filter((a) => a.pk);
    tables = [
      { entityId: sup.id, phys: sup.phys, name: sup.name, cols: sup.attrs.map((a) => col(a, sup.id)) },
      ...kids.map((k, i) => {
        const phys = kidPhys(k, i);
        const name = opts.tpl ? physName(opts.tpl.fk, { tableName: phys, childTable: phys, parentTable: sup.phys, seq: 1 }, opts.dbms).name : `${phys}_FK1`;
        return { entityId: k.id, phys, name: k.name, cols: [...pk.map((a) => col(a, sup.id, { pk: true, fk: true, nn: true })), ...own(k).map((a) => col(a, k.id))], fk: { name, ref: sup.phys, cols: pk.map((a) => a.phys) } };
      }),
    ];
  } else {
    tables = [{ entityId: sup.id, phys: sup.phys, name: sup.name, cols: [...sup.attrs.map((a) => col(a, sup.id)), ...kids.flatMap((k) => own(k).map((a) => col(a, k.id, { nullable: true })))] }];
  }
  if (!kids.length) warn = '서브타입이 없습니다';
  return { ok: true, tables, warn };
}

/* ---------- UK 묶기 (LG-R05 키 몫) ---------- */

/** UK 이름 — `<테이블>_UK<n>`(@neodb/rules ddl 생성기와 같은 규칙 · 명명 템플릿에는 UK 칸이 없다 — 목업도 같은 꼴) */
export const ukName = (tablePhys: string, n: number): string => `${tablePhys}_UK${n}`;
const setKey = (xs: readonly string[]) => [...xs].sort().join('\u0000');
/** [UK 만들기] 검사(목업 w2UkCheck) — cols = 고른 속성 id(고른 순서). 같은 묶음 비교는 순서 무관. 문제 없으면 null */
export function ukCheck(e: Pick<W2Entity, 'phys' | 'attrs' | 'uks'>, cols: readonly string[]): { problem: UkProblem; msg: string } | null {
  if (!cols.length) return { problem: 'empty', msg: UK_PROBLEM_TEXT.empty };
  const k = setKey(cols);
  if (setKey(e.attrs.filter((a) => a.pk).map((a) => a.id)) === k) return { problem: 'samePk', msg: UK_PROBLEM_TEXT.samePk };
  const hit = (e.uks ?? []).findIndex((u) => setKey(u) === k);
  if (hit >= 0) return { problem: 'dup', msg: UK_PROBLEM_TEXT.dup.replace('{name}', ukName(e.phys, hit + 1)) };
  return null;
}

/* ---------- 시스템 컬럼 세트 (PH-R05 · 33 §3-1) ---------- */

export interface SystemColumnSet { cols: readonly SystemColumnDef[]; excl: readonly SyscolExcludable[]; codeTableRegOnly: boolean }
/**
 * 한 엔터티(물리 테이블)에 붙일 시스템 컬럼(33 §3-1) — 참조 엔터티는 없음, 유형이 제외 유형에 들면 없음, 물리명이 _R로 끝나고 codeTableRegOnly면 REG로 시작하는 컬럼만,
 * 엔터티에 같은 물리명(대소문자 무시) 컬럼이 있으면 그 컬럼은 빼고(엔터티 정의가 이김), 나머지는 세트 순서 그대로 엔터티 컬럼 뒤에 붙인다.
 * 키(PK · FK · UK · 인덱스)에 넣지 않고, 주석 = 용어 이름, 필수 → NOT NULL — 서브타입 전략으로 생기는 테이블에도 테이블마다 이 함수를 쓴다.
 */
export function syscolsFor(e: Pick<W2Entity, 'phys' | 'ty' | 'ref' | 'attrs'>, set: SystemColumnSet): SystemColumnDef[] {
  if (e.ref) return [];
  const ty = entityTypeOf(e);
  if (ty !== 'normal' && (set.excl as readonly string[]).includes(ty)) return [];
  const have = new Set(e.attrs.map((a) => a.phys.toUpperCase()));
  const code = set.codeTableRegOnly && e.phys.toUpperCase().endsWith(SYSCOL_CODE_TABLE_SUFFIX);
  return set.cols.filter((c) => !have.has(c.name.toUpperCase()) && (!code || c.name.toUpperCase().startsWith(SYSCOL_REG_PREFIX)));
}
/** 제외 유형 정규화 — 겹침 제거 · SYSCOL_EXCLUDABLE 순서 */
export const syscolsExcl = (xs: readonly SyscolExcludable[]): SyscolExcludable[] => SYSCOL_EXCLUDABLE.filter((x) => xs.includes(x));

export interface SyscolError { field: 'cols' | 'excl'; index?: number; reason: 'tooMany' | 'term' | 'name' | 'type' | 'dupName' | 'value' }
/** 세트 저장 검사(서버 · 화면 같은 판정) — 30줄까지, 용어 · 타입 필수, 컬럼명 규칙(SYSCOL_NAME_RE · 30자), 컬럼명 겹침(대소문자 무시), 제외 유형 값 */
export function syscolsUpdateErrors(cols: readonly SystemColumnDef[], excl: readonly string[]): SyscolError[] {
  const out: SyscolError[] = [];
  if (cols.length > SYSCOL_LIMIT.cols) return [{ field: 'cols', reason: 'tooMany' }];
  const seen = new Set<string>();
  cols.forEach((c, index) => {
    if (!c.term.trim() || [...c.term].length > SYSCOL_LIMIT.term) out.push({ field: 'cols', index, reason: 'term' });
    if (!SYSCOL_NAME_RE.test(c.name) || c.name.length > SYSCOL_LIMIT.name) out.push({ field: 'cols', index, reason: 'name' });
    if (!c.type.trim() || c.type.length > SYSCOL_LIMIT.type) out.push({ field: 'cols', index, reason: 'type' });
    const k = c.name.toUpperCase();
    if (seen.has(k)) out.push({ field: 'cols', index, reason: 'dupName' });
    seen.add(k);
  });
  if (excl.some((x) => !(SYSCOL_EXCLUDABLE as readonly string[]).includes(x))) out.push({ field: 'excl', reason: 'value' });
  return out;
}

export interface SyscolDelta {
  /** ALTER TABLE … ADD — 필수 컬럼도 NULL 허용으로 더하고 경고(이미 행이 있을 수 있다) */
  add: Array<{ col: SystemColumnDef; nullable: boolean; warn?: string }>;
  /** ALTER TABLE … DROP COLUMN — 데이터 손실 경고 */
  drop: Array<{ name: string; warn: string }>;
  /** 타입 · 필수가 바뀜 — ALTER TABLE … MODIFY(방언) */
  modify: SystemColumnDef[];
}
/** 증분 DDL(33 §3-1) — 이전 DDL 기준 세트와 지금 세트의 차이(컬럼명 대소문자 무시) */
export function syscolsDdlDelta(prev: readonly SystemColumnDef[], next: readonly SystemColumnDef[]): SyscolDelta {
  const P = new Map(prev.map((c) => [c.name.toUpperCase(), c]));
  const N = new Set(next.map((c) => c.name.toUpperCase()));
  const d: SyscolDelta = { add: [], drop: [], modify: [] };
  for (const c of next) {
    const p = P.get(c.name.toUpperCase());
    if (!p) d.add.push(c.req ? { col: c, nullable: true, warn: SYSCOL_NOT_NULL_LATER_WARN } : { col: c, nullable: true });
    else if (p.type !== c.type || p.req !== c.req) d.modify.push(c);
  }
  for (const p of prev) if (!N.has(p.name.toUpperCase())) d.drop.push({ name: p.name, warn: SYSCOL_DROP_WARN });
  return d;
}

/* ---------- 공통 엔터티 라이브러리 (RP-R03 · 33 §3-2) ---------- */

export interface LibraryAreaInput {
  id: string; name: string;
  /** 최신 확정본 ver(없으면 0) */
  base: number;
  /** 최신 확정본 엔터티(지운 것 제외 — 없으면 null) · 작업본 엔터티(사용처 · 확정 대기를 읽는다) */
  baseEntities: readonly W2Entity[] | null;
  workEntities: readonly W2Entity[] | null;
}
export interface LibraryCommonEntity { id: string; name: string; phys: string }
/**
 * 라이브러리 행(목업 w2Library — 기준 @neodb/domain LIBRARY_RULE): ① 모든 영역의 최신 확정본에서 lib 등록(reg) → ② 작업본의 확정 대기(pending) · 해제 대기(unreg)
 * → ③ 작업본의 참조(ref) 사용처 집계. 단계를 나눠 영역 순서와 상관없이 사용처가 한 행에 모인다(TP5401-12). 공통 묶음(COMMON_GROUP_AREA) 행은 늘 reg · 판 번호 없음.
 * 정렬: 사용처 많은 순 → 이름(한국어).
 */
export function entityLibrary(areas: readonly LibraryAreaInput[], common: readonly LibraryCommonEntity[] = []): LibraryEntry[] {
  const lib = new Map<string, LibraryEntry>();
  const key = (a: string, id: string) => `${a}\u0000${id}`;
  const names = new Map(areas.map((a) => [a.id, a]));
  for (const c of common) lib.set(key(COMMON_GROUP_AREA, c.id), { areaId: COMMON_GROUP_AREA, areaName: '공통 영역', entityId: c.id, name: c.name, phys: c.phys, base: 0, reg: true, common: true, uses: [], stale: 0 });
  const ent = (areaId: string, x: { id: string; name: string; phys: string }): LibraryEntry => {
    const k = key(areaId, x.id);
    let o = lib.get(k);
    if (!o) {
      const src = names.get(areaId);
      o = { areaId, areaName: src?.name ?? areaId, entityId: x.id, name: x.name, phys: x.phys, base: src?.base ?? 0, reg: false, uses: [], stale: 0 };
      lib.set(k, o);
    }
    return o;
  };
  for (const a of areas) for (const x of a.baseEntities ?? []) if (x.lib && !x.ref) ent(a.id, x).reg = true;
  for (const a of areas) {
    for (const x of a.workEntities ?? []) {
      if (x.ref) continue;
      const o = lib.get(key(a.id, x.id));
      if (x.lib && !o) ent(a.id, x).pending = true;
      else if (o && o.reg && !x.lib) o.unreg = true;
    }
  }
  for (const a of areas) {
    for (const x of a.workEntities ?? []) {
      if (!x.ref) continue;
      if (x.ref.area === COMMON_GROUP_AREA) {
        const c = lib.get(key(COMMON_GROUP_AREA, x.ref.id));
        if (c) c.uses.push({ areaId: a.id, areaName: a.name, ver: 0, stale: false, common: true });
        continue;
      }
      ent(x.ref.area, { id: x.ref.id, name: x.name, phys: x.phys }).uses.push({ areaId: a.id, areaName: a.name, ver: x.ref.ver ?? 0, stale: false });
    }
  }
  const out = [...lib.values()];
  for (const o of out) {
    for (const u of o.uses) u.stale = !u.common && !o.common && o.base > u.ver;
    o.stale = o.uses.filter((u) => u.stale).length;
  }
  return out.sort((a, b) => b.uses.length - a.uses.length || a.name.localeCompare(b.name, 'ko'));
}
/**
 * [참조로 가져오기] 막는 이유(없으면 null) — 원본 최신 확정본에 등록 안 됨(해제 확정 · 사용처만 남은 행) · 확정 대기 · 같은 영역(원본) · 대상 영역에 이미 같은 원본의 참조가 있음.
 * 서버(404)는 가져오기 저장 때 같은 판정을 다시 한다 — 막히면 409 CONFLICT_STATE detail { reason }.
 */
export function libraryImportBlock(row: LibraryEntry, targetAreaId: string, targetEntities: readonly W2Entity[]): string | null {
  if (row.pending && !row.reg) return LIBRARY_STATE_TEXT.pending;
  if (!row.reg) return LIBRARY_STATE_TEXT.cannotImport;
  if (row.areaId === targetAreaId) return '이 영역의 원본';
  if (targetEntities.some((e) => e.ref && e.ref.area === row.areaId && e.ref.id === row.entityId)) return '이 영역에 이미 같은 엔터티가 있습니다';
  return null;
}
/** 등록 해제 막음 — 사용처가 있으면 409 LIBRARY_IN_USE(detail { count }) · 거부 토스트 문구(BH-model-549) */
export function libraryUnregisterBlock(row: LibraryEntry): { code: 'LIBRARY_IN_USE'; count: number; msg: string } | null {
  return row.uses.length ? { code: 'LIBRARY_IN_USE', count: row.uses.length, msg: libraryInUseText(row.uses.length) } : null;
}
/**
 * 변경 알림 대상(RP-R03 — 404 notify 토픽 model.lib_changed): 원본 영역 srcAreaId가 ver로 새로 확정되면, 그 영역의 등록 엔터티(reg)를 ver보다 옛 판으로 참조하는 영역마다 엔터티 묶음.
 * 받는 사람은 영역 담당 모델러(@neodb/rules libChangedNotices). 영역 id 순.
 */
export function libraryNotifyTargets(rows: readonly LibraryEntry[], srcAreaId: string, ver: number): Array<{ areaId: string; entityIds: string[] }> {
  const by = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.areaId !== srcAreaId || !r.reg) continue;
    for (const u of r.uses) if (!u.common && u.ver < ver) (by.get(u.areaId) ?? by.set(u.areaId, new Set()).get(u.areaId)!).add(r.entityId);
  }
  return [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([areaId, s]) => ({ areaId, entityIds: [...s].sort() }));
}

/* ---------- 논리 변경 반영 미리보기 (BH-model-559) ---------- */

export interface SyncDiffRow { kind: 'E' | 'A' | 'R'; op: 'add' | 'del' | 'chg'; en: string; a?: string; msg: string }
const SYNC_KIND = { E: '엔터티(테이블)', A: '속성(컬럼)', R: '관계(FK)' } as const;
const SYNC_OP = { add: '추가', del: '삭제', chg: '변경' } as const;
/** 물리 반영 대기 행을 종류(엔터티 · 속성 · 관계) · 작업별로 묶는다(목업 w2SyncGroups) — 반영 실행은 기존 modelVersionsReflectPhys */
export function syncDiffGroups(rows: readonly SyncDiffRow[]): Array<{ k: SyncDiffRow['kind']; name: string; rows: Array<{ op: string; en: string; a?: string; msg: string }> }> {
  return (['E', 'A', 'R'] as const)
    .map((k) => ({ k, name: SYNC_KIND[k], rows: rows.filter((d) => d.kind === k).map((d) => ({ op: SYNC_OP[d.op], en: d.en, ...(d.a !== undefined ? { a: d.a } : {}), msg: d.msg.replace(/ — 물리에 반영 대기$/u, '') })) }))
    .filter((g) => g.rows.length > 0);
}

/* ---------- 산출물 부록 (OUT-R05 · OUT-R03) ---------- */

const IMAGE_FORMATS = new Set(['png', 'svg']);
/** 부록을 넣지 않는 이유(목업 w2ApxWhy) — kind = 산출물 종류(ExportCreate.kind), format = 파일 형식. 이유가 없으면 null */
export function exportAppendixWhy(kind: string, format: string, ap: ExportAppendixKind): ExportAppendixWhy | null {
  if (IMAGE_FORMATS.has(format)) return 'image';
  if (kind === 'compliance') return ap === 'rate' ? 'dupRate' : 'dupUnmap';
  return null;
}
/** 실제 넣을 부록 — 요청에서 고른 것 가운데 이유가 없는 것만. dropped = 고른 것 중 빠진 것과 이유(만든 행의 options.appendix에 남는다) */
export function exportAppendixEffective(kind: string, format: string, req: ExportAppendix | undefined): { rate: boolean; unmap: boolean; dropped: Partial<Record<ExportAppendixKind, ExportAppendixWhy>> } {
  const dropped: Partial<Record<ExportAppendixKind, ExportAppendixWhy>> = {};
  const pick = (ap: ExportAppendixKind): boolean => {
    if (!req?.[ap]) return false;
    const why = exportAppendixWhy(kind, format, ap);
    if (why) dropped[ap] = why;
    return !why;
  };
  return { rate: pick('rate'), unmap: pick('unmap'), dropped };
}

/* ---------- 사전 시점 비교 (SC-16 W2 · 33 §3-4) ---------- */

const ms = (s: string) => Date.parse(s);
/**
 * (A, B] 사이 반영 변경을 반영 시각 → 같은 시각이면 반영 순번(seq) 순으로 늘어놓고 항목 · 종류별로 합친다(목업 w2DictCompare). 시각은 ISO 문자열(시각 비교는 Date 값으로).
 * 결과(먼저 맞는 것): 마지막 delete → archived, 구간 안 add가 있고 마지막 retire → added_retired, add가 있으면 added, 마지막 retire → retired, 그 밖 changed.
 * det = 필드마다 첫 변경의 이전 값 → 마지막 변경의 새 값(‘필드: a → b’를 ‘ / ’로). 행 순서 = 항목이 처음 나온 반영 순.
 */
export function dictCompare(changes: readonly DictCompareChange[], aAt: string, bAt: string): { why: string; rows: DictCompareRow[]; sum: Record<DictCompareResult, number> } {
  const sum = Object.fromEntries(DICT_COMPARE_RESULTS.map((k) => [k, 0])) as Record<DictCompareResult, number>;
  const a = ms(aAt), b = ms(bAt);
  if (!(a < b)) return { why: DICT_COMPARE_TEXT.order, rows: [], sum };
  const inR = changes.filter((c) => ms(c.at) > a && ms(c.at) <= b).sort((x, y) => ms(x.at) - ms(y.at) || x.seq - y.seq);
  const by = new Map<string, DictCompareChange[]>();
  for (const c of inR) {
    const k = `${c.itemId ?? c.item}\u0000${c.kind}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(c);
  }
  const rows = [...by.values()].map((L): DictCompareRow => {
    const f = L[0]!, l = L[L.length - 1]!, added = L.some((c) => c.act === 'add');
    const res: DictCompareResult = l.act === 'delete' ? 'archived' : added ? (l.act === 'retire' ? 'added_retired' : 'added') : l.act === 'retire' ? 'retired' : 'changed';
    const flds = new Map<string, [string, string]>();
    for (const c of L) for (const [k, was, now] of c.fields) { const x = flds.get(k); if (x) x[1] = now; else flds.set(k, [was, now]); }
    const det = [...flds.entries()].map(([k, [x, y]]) => `${k}: ${x === '' ? '(빈 값)' : x} → ${y}`).join(' / ');
    sum[res]++;
    return { item: l.item, itemId: f.itemId, kind: f.kind, res, n: L.length, det, last: l.at, docs: [...new Set(L.map((c) => c.docId).filter((d): d is string => !!d))] };
  });
  return { why: '', rows, sum };
}
/**
 * 시점 목록(목업 w2DictPoints) — 처음(start) · 공표 차수(pub<n> — 공표 시각) · 30일 전 · 7일 전(d30 · d7 — 한국 날짜 0시, dictChangeSince와 같은 계산) · 지금(now), 시각 순.
 * start의 at = 1970-01-01T00:00:00.000Z, now의 at = 부른 시각.
 */
export function dictComparePoints(pubs: ReadonlyArray<{ round: number; at: string }>, now: Date): DictComparePoint[] {
  const P: DictComparePoint[] = [{ v: 'start', at: new Date(0).toISOString(), label: '처음(기록 시작)' }];
  for (const p of pubs) P.push({ v: `pub${p.round}`, at: p.at, label: `제정 ${p.round}차 공표` });
  for (const n of ['30', '7'] as const) P.push({ v: `d${n}`, at: dictChangeSince(n, now)!.toISOString(), label: `${n}일 전` });
  P.push({ v: 'now', at: now.toISOString(), label: '지금' });
  return P.sort((x, y) => ms(x.at) - ms(y.at) || (x.v < y.v ? -1 : 1));
}
/** 시점 값 → 시각(ISO). 목록 값(start · now · pub<n> · d7 · d30)은 목록에서, ISO 날짜-시각은 그대로(UTC로). 모르는 값 · 없는 차수는 null(400 VALIDATION_FORMAT) */
export function dictPointAt(v: string, points: readonly DictComparePoint[]): string | null {
  const hit = points.find((p) => p.v === v);
  if (hit) return hit.at;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) && /(Z|[+-]\d{2}:\d{2})$/.test(v)) {
    const t = ms(v);
    return Number.isNaN(t) ? null : new Date(t).toISOString();
  }
  return null;
}
