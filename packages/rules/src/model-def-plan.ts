/**
 * 엑셀 정의서 추가 계획 — 목업 import-excel.html check()(305 ~ 399줄) 중 **대상 · 시스템에 따라 달라지는 판정**의 이식(T-P2-302, M-4 · W-3 · W-8 · R2-06).
 * 순수 계산 — worker가 첫 계획을, api가 선택 바꾸기 · 적용 직전 재계획을 **같은 함수로** 계산한다(두 구현 금지).
 * 입력 = 초안 · 파일 문제(번호 포함) · 같은 시스템 영역들의 작업본 · 지운 항목 · 확정본 요약 · DBMS · 타입 매핑 · 선택.
 *
 * 기존 영역 = 추가만: 같은 물리명(또는 논리명)이 시스템에 있으면 건너뜀(EXISTING_SKIPPED — 덮어쓰지 않음), 대상에서 지운 테이블 · 기준 확정본에만 있는 테이블은
 * 되살리기(원래 id), 막힌 테이블은 자동으로 뺀다. 새 영역 = 다른 영역 물리명은 SYSTEM_TABLE_TAKEN(전체 막음, Q-F4 · F-013), 엔터티명은 경고,
 * 막힌 테이블은 [막힌 테이블만 빼고 가져오기](skipBlocked)를 골라야 뺀다. 참조 열 → 관계(파일 · 대상 기존 엔터티 · 다른 영역 확정본) — 문제는 경고 + NOREL.
 * 열람 범위 밖 영역(visible = false)의 이름 · 엔터티는 문구에 넣지 않는다(R2-01) — 응답은 domain viewPlan이 다시 거른다.
 */
import { DBMS_NAME_MAX, type Dbms, type ImportChoices, type ImportIssueLevel, type ImportTarget, type ModelDefDraft, type ModelDefDraftColumn, type ModelDefDraftTable, type ModelDefPlan, type ModelDefPlanTable, type PlanMatch, type PlanRelation, type PlanRevive, type SourceAt, type TypeMap } from '@neodb/domain';
import { baseType, lowName, makeIssue, modelDefIssueMsg, quoteJosa, type ModelDefIssue, type ModelDefIssueCode, type ModelDefIssueParams, type ModelDefSkipMatch } from './model-def-check.js';

export interface PlanAttr { id: string; phys: string; name: string; type: string | null; len: number | null; scale: number | null; pk: boolean; nn: boolean; desc: string }
export interface PlanEntity { id: string; phys: string; name: string; desc: string; ref: boolean; attrs: PlanAttr[] }
export interface PlanDeletedEntity extends PlanEntity { delAt: string }

/** 같은 시스템 영역 하나(대상 영역 포함). visible = 계획을 계산하는 사람(올린 사람)이 열람할 수 있음 */
export interface PlanArea {
  areaId: string;
  name: string;
  visible: boolean;
  /** 작업본(확정 안 된 버전) — 살아 있는 엔터티 · 지운 엔터티. 없으면 null */
  working: { ver: number; entities: PlanEntity[]; deleted: PlanDeletedEntity[] } | null;
  /** 유효 확정본(마지막 확정 버전) — 없으면 null */
  confirmed: { ver: number; entities: PlanEntity[] } | null;
}

/** 파일 문제(저장된 번호) — tables = 이 문제가 막는 테이블 */
export interface PlanFileIssue { n: number; code: string; lv: ImportIssueLevel; whole: boolean; tables: string[] }

export interface ModelDefPlanInput {
  draft: ModelDefDraft;
  fileIssues: readonly PlanFileIssue[];
  target: ImportTarget;
  /** 기존 영역 id(새 영역은 null) */
  areaId: string | null;
  areas: readonly PlanArea[];
  dbms: Dbms;
  /** 문구용 DBMS 표기(예: ‘Oracle 19c’) */
  dbmsLabel: string;
  /** 시스템 타입 매핑의 물리 타입 바탕 이름(systemTypeNames) */
  typeNames: readonly string[];
  choices: ImportChoices;
}

export type NumberedIssue = Omit<ModelDefIssue, 'lv'> & { n: number; lv: ImportIssueLevel };

export interface ModelDefPlanResult {
  plan: ModelDefPlan;
  /** 계획 문제(번호 = 파일 문제 다음부터) */
  issues: NumberedIssue[];
  /** 파일 문제의 단계(err ↔ excluded — 선택 · 대상에 따라) */
  fileLevels: Array<{ n: number; lv: ImportIssueLevel }>;
}

/** 목업 RESERVED(check() 앞 — 시스템 예약어 경고) */
export const MODEL_DEF_RESERVED = new Set(['USER', 'DATE', 'LEVEL', 'SIZE', 'COMMENT', 'ORDER', 'GROUP', 'TABLE', 'NUMBER', 'ROWID', 'UID', 'MODE', 'ACCESS', 'FILE', 'SESSION', 'INDEX', 'VIEW']);
/** 범위 밖 일치 안내(R2-01) — API가 조회자 권한으로 다시 가릴 때도 같은 문구 */
export const MODEL_DEF_HIDDEN_TXT = '열람 권한 밖의 업무 영역에 같은 이름이 있습니다';
const HIDDEN_TXT = MODEL_DEF_HIDDEN_TXT;
const HIDDEN_AREA = '열람 권한 밖의 업무 영역';
/** 범위 밖 다른 영역 항목(F-1407 · F-1480) — 이름 · 근거를 비우고 hidden */
const HIDDEN_MATCH = (): ModelDefSkipMatch => ({ areaId: '', area: '', entity: '', table: '', why: '', hidden: true });
const uniqMatches = (sm: ModelDefSkipMatch[]): ModelDefSkipMatch[] => { const k = sm.map((m) => JSON.stringify(m)); return sm.filter((_m, i) => k.indexOf(k[i]!) === i); };

/**
 * SYSTEM_TABLE_TAKEN · ENTITY_NAME_OTHER_AREA의 where(F-1480) — ‘영역 › 엔터티’를 쉼표로, 범위 밖이 섞이면 ‘ 외 열람 권한 밖 영역’, 모두 범위 밖이면 숨김 문구.
 * 계획(올린 사람 권한)과 API 응답(조회자 권한으로 matches를 다시 가린 뒤)이 같은 함수로 만든다.
 */
export function modelDefAreaWhere(ms: readonly ModelDefSkipMatch[]): string {
  const vis = [...new Set(ms.filter((m) => !m.hidden).map((m) => `${m.area} › ${m.entity}`))], hid = ms.some((m) => m.hidden);
  return vis.length ? `${vis.join(', ')}${hid ? ' 외 열람 권한 밖 영역' : ''}` : HIDDEN_AREA;
}
/** 참조 테이블이 범위 밖 영역에만 있을 때의 REF_OTHER_UNAVAILABLE why(R2-01). 이름을 모르는 옛 행은 이름 없이(F-1480) */
export function modelDefHiddenRefWhy(table?: string): string {
  return table ? `참조 테이블 ${quoteJosa(table, '은/는')} ${HIDDEN_AREA}에 있어 참조로 가져올 수 없습니다` : `참조 테이블이 ${HIDDEN_AREA}에 있어 참조로 가져올 수 없습니다`;
}

/** 시스템 타입 매핑(논리 축약 → 규칙) → 물리 타입 바탕 이름(TYPE_NOT_MAPPED 판정) */
export function systemTypeNames(map: TypeMap): string[] {
  return [...new Set(Object.values(map).flat().map((r) => baseType(r.t)).filter(Boolean))].sort();
}

/** 타입 계열(목업 FAM) — S 문자 · N 숫자 · D 날짜, 모르면 '' */
export function typeFamily(t: string): '' | 'S' | 'N' | 'D' {
  const b = baseType(t);
  if (/^(N?VAR)?CHAR|^VARCHAR2|^TEXT|^CLOB|^LONGTEXT|^STRING/.test(b)) return 'S';
  if (/^(NUMBER|NUMERIC|DECIMAL|INT|INTEGER|BIGINT|SMALLINT|FLOAT|DOUBLE|REAL)/.test(b)) return 'N';
  if (/^(DATE|TIMESTAMP|DATETIME|TIME)/.test(b)) return 'D';
  return '';
}

/** 초안 컬럼 표시 타입(목업 tStr) */
export const colType = (c: Pick<ModelDefDraftColumn, 't' | 'len' | 'scale'>): string => (c.t ? `${c.t}${c.len != null ? `(${c.len}${c.scale != null ? `,${c.scale}` : ''})` : ''}` : '—');
/** 모델 속성 표시 타입(목업 aT) */
export const attrType = (a: Pick<PlanAttr, 'type' | 'len' | 'scale'>): string => (a.len != null ? `${baseType(a.type)}(${a.len}${a.scale != null ? `,${a.scale}` : ''})` : a.type ?? '');

const tx = (x: unknown) => String(x ?? '').trim();

/** 파일 테이블과 엔터티의 다른 점(목업 diffOf — 26 §8-2 · WC-07) */
export function draftDiff(t: ModelDefDraftTable, e: PlanEntity): string[] {
  const out: string[] = [];
  const A = e.attrs.filter((a) => a.phys && a.phys !== '—');
  if (tx(t.logical) !== tx(e.name)) out.push(`테이블 논리명 ${tx(e.name) || '빈칸'} → 파일 ${tx(t.logical) || '빈칸'}`);
  if (tx(t.desc) !== tx(e.desc)) out.push('테이블 설명이 다릅니다');
  for (const c of t.columns) {
    const a = A.find((x) => lowName(x.phys) === lowName(c.phys));
    if (!a) { out.push(`컬럼 추가 ${c.phys}(${c.logical}) — 파일에만 있음`); continue; }
    const at = attrType(a), ct = colType(c);
    if (baseType(a.type) !== baseType(c.t)) out.push(`${c.phys} 타입 ${at} → 파일 ${ct}`);
    else if (String(a.len ?? '') !== String(c.len ?? '') || String(a.scale ?? '') !== String(c.scale ?? '')) out.push(`${c.phys} 길이 ${at} → 파일 ${ct}`);
    if (a.pk !== c.pk) out.push(`${c.phys} PK ${a.pk ? '예' : '아니오'} → 파일 ${c.pk ? '예' : '아니오'}`);
    if ((a.nn || a.pk) !== (c.required || c.pk)) out.push(`${c.phys} 필수 ${a.nn || a.pk ? '예' : '아니오'} → 파일 ${c.required || c.pk ? '예' : '아니오'}`);
    if (tx(a.name) !== tx(c.logical)) out.push(`${c.phys} 논리명 ${tx(a.name)} → 파일 ${tx(c.logical)}`);
    if (tx(a.desc) !== tx(c.desc)) out.push(`${c.phys} 설명이 다릅니다`);
  }
  for (const a of A) if (!t.columns.some((c) => lowName(c.phys) === lowName(a.phys))) out.push(`컬럼 빠짐 ${a.phys}(${a.name}) — 파일에 없음`);
  return out;
}

interface SysEnt { area: PlanArea; source: 'working' | 'confirmed'; ver: number | null; e: PlanEntity; label: string }
interface Parent { kind: 'file' | 'target' | 'other'; p: string; areaId: string | null; id: string | null; ok: boolean; hidden?: boolean; why: string; areaLabel: string; cols: Array<{ p: string; t: string; pk: boolean }>; asked?: string; en?: string }

const BLOCK_CODES_DUP = /^(DUP_|CASE_ONLY_DIFF$|SYSTEM_TABLE_TAKEN$)/;

/**
 * 추가 계획 — 같은 입력 = 같은 계획(순서 포함). 계획 문제 번호는 파일 문제 다음부터.
 */
export function planModelDef(input: ModelDefPlanInput): ModelDefPlanResult {
  const { draft, target, choices } = input;
  const isNew = target === 'new_area';
  const tgt = isNew ? null : input.areas.find((a) => a.areaId === input.areaId) ?? null;
  const maxLen = DBMS_NAME_MAX[input.dbms] ?? 30;
  const dbmsShort = input.dbmsLabel.split(' ')[0] || input.dbms;
  const typeSet = new Set(input.typeNames.map(baseType));
  const issues: ModelDefIssue[] = [];
  const W = (code: ModelDefIssueCode, at: SourceAt, col: string, params: ModelDefIssueParams = {}, tables: string[] = []) => { const i = makeIssue(code, at, col, params, tables); issues.push(i); return i; };

  // 파일 문제가 막는 테이블
  const blockedBy = new Map<string, { ns: number[]; dup: boolean }>();
  const mark = (phys: string, n: number, dup: boolean) => { const b = blockedBy.get(phys) ?? { ns: [], dup: false }; b.ns.push(n); b.dup ||= dup; blockedBy.set(phys, b); };
  for (const f of input.fileIssues) if (!f.whole && (f.lv === 'err' || f.lv === 'excluded')) for (const p of f.tables) mark(p, f.n, BLOCK_CODES_DUP.test(f.code));

  // 이름 길이 · 예약어 · 타입 매핑(시스템 따라 — 목업 check() 안 · 333줄)
  for (const t of draft.tables) {
    for (const c of t.columns) {
      if (c.t && typeSet.size && !typeSet.has(baseType(c.t))) W('TYPE_NOT_MAPPED', c.at, '컬럼 타입', { type: quoteJosa(baseType(c.t), '은/는'), dbms: input.dbmsLabel });
      if (c.phys.length > maxLen) W('NAME_TOO_LONG', c.at, '컬럼 물리명', { max: maxLen, dbms: dbmsShort });
      if (MODEL_DEF_RESERVED.has(c.phys.toUpperCase())) W('RESERVED_WORD', c.at, '컬럼 물리명', { name: quoteJosa(c.phys, '은/는') });
    }
    if (t.phys.length > maxLen) W('NAME_TOO_LONG', t.at, '테이블 물리명', { max: maxLen, dbms: dbmsShort });
    if (MODEL_DEF_RESERVED.has(t.phys.toUpperCase())) W('RESERVED_WORD', t.at, '테이블 물리명', { name: quoteJosa(t.phys, '은/는') });
  }

  // 같은 시스템 엔터티(작업본 = 모든 영역, 확정본 = 새 영역 판정에서만 — F-08)
  const working: SysEnt[] = input.areas.flatMap((a) => (a.working?.entities ?? []).filter((e) => !e.ref).map((e) => ({ area: a, source: 'working' as const, ver: null, e, label: a.name })));
  const confirmed: SysEnt[] = input.areas.flatMap((a) => (a.confirmed?.entities ?? []).filter((e) => !e.ref).map((e) => ({ area: a, source: 'confirmed' as const, ver: a.confirmed!.ver, e, label: `${a.name} 확정본 v${a.confirmed!.ver}` })));
  const fin = (t: ModelDefDraftTable) => lowName(t.logical);
  // F-1480 — 다른 영역 일치를 구조화 값으로도(API가 조회자 권한으로 다시 가리는 열쇠 = areaId). where는 같은 값으로 만든 호환 문자열
  const areaMatches = (es: SysEnt[]) => uniqMatches(es.map((x) => (x.area.visible ? { areaId: x.area.areaId, area: x.label, entity: x.e.name, table: x.e.phys, why: '', hidden: false } : HIDDEN_MATCH())));
  const whereOf = (es: SysEnt[]) => { const matches = areaMatches(es); return { where: modelDefAreaWhere(matches), matches }; };
  const toMatch = (x: SysEnt, samePhys: boolean, t: ModelDefDraftTable): PlanMatch => ({ areaId: x.area.areaId, entityId: x.e.id, source: x.source, ver: x.ver, samePhys, fileDiff: draftDiff(t, x.e) });
  const dedupe = (ms: PlanMatch[]) => ms.filter((m, i) => ms.findIndex((y) => y.areaId === m.areaId && y.entityId === m.entityId) === i);

  const matchesOf = new Map<string, PlanMatch[]>();
  const exist = new Set<string>();
  const sysTaken = new Map<string, number>();
  const extraIssues = new Map<string, ModelDefIssue[]>();
  const attach = (phys: string, i: ModelDefIssue) => { const l = extraIssues.get(phys) ?? []; l.push(i); extraIssues.set(phys, l); };
  if (isNew) {
    const EX = [...working, ...confirmed];
    for (const t of draft.tables) {
      const ph = EX.filter((x) => x.e.phys && lowName(x.e.phys) === lowName(t.phys));
      const lg = EX.filter((x) => !ph.includes(x) && lowName(x.e.name) === fin(t));
      if (ph.length) {
        matchesOf.set(t.phys, dedupe(ph.map((x) => toMatch(x, true, t))));
        const i = W('SYSTEM_TABLE_TAKEN', t.at, '테이블 물리명', { table: t.phys, ...whereOf(ph) }, [t.phys]);
        attach(t.phys, i);
        sysTaken.set(t.phys, 1);
      }
      if (lg.length) W('ENTITY_NAME_OTHER_AREA', t.at, '테이블 논리명', { name: t.logical, ...whereOf(lg) });
    }
  } else {
    for (const t of draft.tables) {
      const hit = working.filter((x) => (x.e.phys && lowName(x.e.phys) === lowName(t.phys)) || lowName(x.e.name) === fin(t));
      if (!hit.length) continue;
      exist.add(t.phys);
      const blankNote = t.logical === t.phys ? ' — 빈 논리명은 물리명으로 저장' : '';
      const why = (x: SysEnt) => [x.e.phys && lowName(x.e.phys) === lowName(t.phys) ? '물리명 일치' : '', lowName(x.e.name) === fin(t) ? `논리명 일치${blankNote}` : ''].filter(Boolean).join(' · ');
      const txt = [...new Set(hit.map((x) => (x.area.visible ? `${x.label} › ${x.e.name}${x.e.phys ? ` ${x.e.phys}` : ''}(${why(x)})` : HIDDEN_TXT)))].join(', ');
      matchesOf.set(t.phys, dedupe(hit.map((x) => toMatch(x, !!x.e.phys && lowName(x.e.phys) === lowName(t.phys), t))));
      // F-1407 — 같은 일치 항목을 구조화 값으로도(FE가 where를 잘라 읽지 않게). 범위 밖은 이름 · 근거를 비우고 한 번만
      const matches = uniqMatches(hit.map((x) => (x.area.visible ? { areaId: x.area.areaId, area: x.label, entity: x.e.name, table: x.e.phys, why: why(x), hidden: false } : HIDDEN_MATCH())));
      attach(t.phys, W('EXISTING_SKIPPED', t.at, '테이블', { table: t.phys, name: t.logical, where: txt, matches }));
    }
  }

  // 되살리기 후보(W-3) — 대상에서 지운 테이블(최근 것 먼저) · 대상 확정본에만 있는 테이블
  const revives = new Map<string, PlanRevive>();
  if (tgt) {
    const live = new Set((tgt.working?.entities ?? []).filter((e) => e.phys).map((e) => lowName(e.phys)));
    const ids = new Set([...(tgt.working?.entities ?? []), ...(tgt.working?.deleted ?? [])].map((e) => e.id));
    const cands: Array<{ phys: string; r: PlanRevive }> = [];
    for (const e of [...(tgt.working?.deleted ?? [])].filter((x) => !x.ref && x.phys && !live.has(lowName(x.phys))).sort((a, b) => (a.delAt < b.delAt ? 1 : a.delAt > b.delAt ? -1 : 0))) {
      if (!cands.some((c) => lowName(c.phys) === lowName(e.phys))) cands.push({ phys: e.phys, r: { source: 'deleted', entityId: e.id, ver: null } });
    }
    for (const e of tgt.confirmed?.entities ?? []) {
      if (e.ref || !e.phys || live.has(lowName(e.phys)) || ids.has(e.id) || cands.some((c) => lowName(c.phys) === lowName(e.phys))) continue;
      cands.push({ phys: e.phys, r: { source: 'confirmed', entityId: e.id, ver: tgt.confirmed!.ver } });
    }
    for (const t of draft.tables) {
      if (exist.has(t.phys)) continue;
      const h = cands.find((c) => lowName(c.phys) === lowName(t.phys));
      if (h) revives.set(t.phys, h.r);
    }
  }

  const isOk = (t: ModelDefDraftTable) => !exist.has(t.phys) && !blockedBy.has(t.phys) && !sysTaken.has(t.phys);
  const wide = isNew && !choices.skipBlocked;

  // 관계(26 §4) — 부모: 이 파일 → 대상 영역 기존 엔터티 → 다른 영역 확정본(Z-06)
  const T = new Map(draft.tables.map((t) => [t.phys, t]));
  const findParent = (name: string): Parent | null => {
    const t = T.get(name) ?? draft.tables.find((x) => lowName(x.phys) === lowName(name));
    if (t && (isOk(t) || wide)) return { kind: 'file', p: t.phys, areaId: null, id: null, ok: true, why: '', areaLabel: '', cols: t.columns.map((c) => ({ p: c.phys, t: colType(c), pk: c.pk })) };
    if (tgt) {
      // D-145(BH-import-excel-083): 물리명이 같은 대상 엔터티, 없으면 이 파일 테이블이 대상 영역과 일치해 건너뛰어졌을 때 그 일치 엔터티(논리명 일치 포함)
      const tes = tgt.working?.entities ?? [];
      const skipHit = t && exist.has(t.phys) ? matchesOf.get(t.phys)?.find((m) => m.areaId === tgt.areaId && m.source === 'working') : undefined;
      const te = tes.find((e) => lowName(e.phys) === lowName(name)) ?? (skipHit ? tes.find((e) => e.id === skipHit.entityId) : undefined);
      if (te) return { kind: 'target', p: te.phys, areaId: tgt.areaId, id: te.id, ok: true, why: '', areaLabel: tgt.name, cols: te.attrs.map((a) => ({ p: a.phys, t: attrType(a), pk: a.pk })) };
    }
    // 다른 영역 — 올린 사람이 열람할 수 있는 영역만 부모로(TP2302-04 · §13.2 · 26 §2 R2-01). 볼 수 없는 영역에만 있으면 이름 · 컬럼 · 타입을 쓰지 않고 not_visible
    let fallback: Parent | null = null, hiddenHit = false;
    for (const a of input.areas) {
      if (a.areaId === input.areaId) continue;
      const hit = (es: PlanEntity[] | undefined) => es?.find((e) => !e.ref && lowName(e.phys) === lowName(name));
      if (!a.visible) { if (hit(a.confirmed?.entities) || hit(a.working?.entities)) hiddenHit = true; continue; }
      const ce = hit(a.confirmed?.entities);
      if (ce) return { kind: 'other', p: ce.phys, areaId: a.areaId, id: ce.id, ok: true, hidden: false, why: '', areaLabel: a.name, asked: name, en: ce.name, cols: ce.attrs.map((x) => ({ p: x.phys, t: attrType(x), pk: x.pk })) };
      if (!fallback) {
        const oe = hit(a.working?.entities);
        if (oe) fallback = {
          kind: 'other', p: oe.phys, areaId: a.areaId, id: null, ok: false, hidden: false, areaLabel: a.name, asked: name, en: oe.name,
          why: a.confirmed ? `${a.name} 확정본에 이 테이블이 없습니다(작업 중에 새로 만든 테이블)` : `${a.name}에 확정본이 없어 참조할 수 없습니다`,
          cols: oe.attrs.map((x) => ({ p: x.phys, t: attrType(x), pk: x.pk })),
        };
      }
    }
    if (fallback) return fallback;
    if (hiddenHit) return { kind: 'other', p: name, areaId: null, id: null, ok: false, hidden: true, areaLabel: HIDDEN_AREA, why: modelDefHiddenRefWhy(name), cols: [], asked: name };
    return null;
  };
  // F-1480 — 다른 영역 부모의 참조 문제에는 그 영역 정보를 구조화 값으로(refTable = 파일이 적은 참조 테이블 — API가 가릴 때 숨김 문구에 쓴다)
  // 파일 · 대상 부모 = 빈 matches(다른 영역 정보 없음이 확실 — API가 출처 없는 옛 행과 구별해 그대로 보인다, TP4XLSR 수정 1)
  const refOf = (par: Parent): ModelDefIssueParams => (par.kind !== 'other' ? { matches: [] } : {
    refTable: par.asked ?? par.p,
    matches: [par.hidden || !par.areaId ? HIDDEN_MATCH() : { areaId: par.areaId, area: par.areaLabel, entity: par.en ?? '', table: par.p, why: '', hidden: false }],
  });
  const asRef = new Set(choices.asReference.map(lowName));
  const relations: PlanRelation[] = [];
  for (const t of draft.tables) {
    const groups = new Map<string, Array<{ par: Parent; cols: Array<{ c: ModelDefDraftColumn; pc: string }> }>>();
    for (const c of t.columns) {
      const rt = c.fkCand?.table ?? '', rc = c.fkCand?.column ?? '';
      if (!rt && !rc) continue;
      if (!rt || !rc) { W('REF_PAIR_INCOMPLETE', c.at, rt ? '참조 컬럼' : '참조 테이블'); continue; }
      const par = findParent(rt);
      if (!par) { W('REF_TABLE_NOT_FOUND', c.at, '참조 테이블', { table: quoteJosa(rt, '이/가'), inTarget: tgt ? ' 대상 영역에도' : '' }); continue; }
      if (par.hidden) { W('REF_OTHER_UNAVAILABLE', c.at, '참조 테이블', { why: par.why, ...refOf(par) }); continue; }
      const pc = par.cols.find((x) => lowName(x.p) === lowName(rc));
      if (!pc) { W('REF_COLUMN_NOT_FOUND', c.at, '참조 컬럼', { column: quoteJosa(rc, '이/가'), parent: par.p, ...refOf(par) }); continue; }
      if (!pc.pk) { W('REF_NOT_PK', c.at, '참조 컬럼', { ref: quoteJosa(`${par.p}.${pc.p}`, '이/가'), ...refOf(par) }); continue; }
      const ct = colType(c), f1 = typeFamily(ct), f2 = typeFamily(pc.t);
      if (f1 && f2 && f1 !== f2) { W('REF_TYPE_MISMATCH', c.at, '컬럼 타입', { type: ct, parentType: pc.t, ...refOf(par) }); continue; }
      if (!f1 || !f2) { W('REF_TYPE_UNKNOWN', c.at, '컬럼 타입', { type: ct, parentType: pc.t, ...refOf(par) }); continue; }
      const key = `${lowName(par.p)}|${par.areaId ?? ''}`;
      const gs = groups.get(key) ?? [];
      groups.set(key, gs);
      let g = gs[gs.length - 1];
      if (!g || g.cols.some((x) => x.pc === pc.p)) { g = { par, cols: [] }; gs.push(g); }
      g.cols.push({ c, pc: pc.p });
    }
    for (const gs of groups.values()) for (const g of gs) {
      const parPk = g.par.cols.filter((x) => x.pk).map((x) => x.p), missing = parPk.filter((p) => !g.cols.some((x) => x.pc === p));
      if (missing.length) { W('REF_PARTIAL_PK', g.cols[0]!.c.at, '참조 컬럼', { parent: g.par.p, count: parPk.length, missing: missing.join(', '), ...refOf(g.par) }); continue; }
      const status = isOk(t) || wide ? 'new' : 'skip';
      const take = g.par.kind !== 'other' ? true : g.par.ok && !g.par.hidden && asRef.has(lowName(g.par.p));
      const rel: PlanRelation = {
        child: t.phys, parentKind: g.par.kind, parentPhys: g.par.p, parentAreaId: g.par.areaId, parentEntityId: g.par.id,
        columns: g.cols.map((x) => ({ col: x.c.phys, parentCol: x.pc })), status, take,
      };
      if (status === 'new' && g.par.kind === 'other' && !g.par.ok) W('REF_OTHER_UNAVAILABLE', g.cols[0]!.c.at, '참조 테이블', { why: g.par.why, ...refOf(g.par) });
      else if (status === 'new' && g.par.kind === 'other' && !take) W('REF_OTHER_NOT_TAKEN', g.cols[0]!.c.at, '참조 테이블', { area: g.par.areaLabel, parent: g.par.p, ...refOf(g.par) });
      relations.push(rel);
    }
  }

  // 번호 · 단계(W-8: 전체 막음 · 새 영역 선택 없음 = 막힘, 아니면 행 단위 오류는 ‘오류 · 제외’)
  const first = input.fileIssues.reduce((m, f) => Math.max(m, f.n), 0) + 1;
  const numbered = issues.map((i, k) => ({ ...i, n: first + k }));
  const allIssues: Array<{ n: number; lv: string; whole: boolean }> = [...input.fileIssues, ...numbered];
  const blocking = allIssues.filter((i) => i.lv !== 'warn' && i.lv !== 'skip' && i.whole).length;
  const errors = allIssues.filter((i) => (i.lv === 'err' || i.lv === 'excluded') && !i.whole).length;
  const outTables = draft.tables.filter((t) => !exist.has(t.phys) && !isOk(t)).length;
  const stop = blocking > 0 || (isNew && !choices.skipBlocked && (outTables > 0 || errors > 0));
  const rowLv = (whole: boolean): ImportIssueLevel => (whole || stop ? 'err' : 'excluded');
  const fileLevels = input.fileIssues.map((f) => ({ n: f.n, lv: f.lv === 'err' || f.lv === 'excluded' ? rowLv(f.whole) : f.lv }));
  const planIssues: NumberedIssue[] = numbered.map((i) => ({ ...i, lv: i.lv === 'err' ? rowLv(i.whole) : i.lv }));
  const nOf = new Map(issues.map((i, k) => [i, first + k]));

  const tables: ModelDefPlanTable[] = draft.tables.map((t) => {
    const rv = revives.get(t.phys) ?? null;
    const reviveChoice = rv ? (choices.revive[t.phys] === 'new' ? 'new' : 'revive') : null;
    const action = exist.has(t.phys) ? 'skip' : !isOk(t) ? 'exclude' : reviveChoice === 'revive' ? 'revive' : 'add';
    const ns = [...(blockedBy.get(t.phys)?.ns ?? []), ...(extraIssues.get(t.phys) ?? []).map((i) => nOf.get(i)!)].sort((a, b) => a - b);
    return { phys: t.phys, action, matches: matchesOf.get(t.phys) ?? [], revive: action === 'skip' ? null : rv, reviveChoice: action === 'skip' ? null : reviveChoice, issues: ns };
  });
  const applied = tables.filter((t) => t.action === 'add' || t.action === 'revive');
  const appliedSet = new Set(applied.map((t) => t.phys));
  const summary = {
    ok: applied.length,
    excluded: tables.filter((t) => t.action === 'exclude').length,
    dup: tables.filter((t) => t.action === 'exclude' && (blockedBy.get(t.phys)?.dup || sysTaken.has(t.phys))).length,
    skipped: tables.filter((t) => t.action === 'skip').length,
    revived: tables.filter((t) => t.action === 'revive').length,
    columns: draft.tables.filter((t) => appliedSet.has(t.phys)).reduce((n, t) => n + t.columns.length, 0),
    relations: relations.filter((r) => r.status === 'new' && r.take).length,
    blocking, errors,
    warns: allIssues.filter((i) => i.lv === 'warn').length,
  };
  return { plan: { target, areaId: isNew ? null : input.areaId, tables, relations, summary }, issues: planIssues, fileLevels };
}

// ---- 저장 행(intake.batch_issues) — worker 첫 계획 · api 재계획이 같은 변환을 쓴다

/** 계획이 내는 문제 코드 — 재계획 때 갈아 끼운다(나머지 = 파일 문제, 단계만 바뀐다) */
export const PLAN_ISSUE_CODES: ReadonlySet<string> = new Set([
  'SYSTEM_TABLE_TAKEN', 'ENTITY_NAME_OTHER_AREA', 'EXISTING_SKIPPED', 'TYPE_NOT_MAPPED', 'NAME_TOO_LONG', 'RESERVED_WORD',
  'REF_PAIR_INCOMPLETE', 'REF_TABLE_NOT_FOUND', 'REF_COLUMN_NOT_FOUND', 'REF_NOT_PK', 'REF_TYPE_MISMATCH', 'REF_TYPE_UNKNOWN', 'REF_PARTIAL_PK', 'REF_OTHER_UNAVAILABLE', 'REF_OTHER_NOT_TAKEN',
]);

/** batch_issues 한 행(조각 ImportIssue와 같은 칸). params.tables = 막는 테이블(재계획 입력) */
export interface IssueRow {
  n: number; lv: ImportIssueLevel; whole: boolean; sheet: string; row: number; col: string; code: string; msg: string;
  params: Record<string, unknown> | null; tablePhys: string | null;
}

const rowOf = (i: Omit<ModelDefIssue, 'lv'>, n: number, lv: ImportIssueLevel): IssueRow => {
  const params: Record<string, unknown> = { ...i.params };
  if (i.tables.length) params.tables = i.tables;
  return { n, lv, whole: i.whole, sheet: i.sheet, row: i.row, col: i.col, code: i.code, msg: modelDefIssueMsg(i.code, i.params), params: Object.keys(params).length ? params : null, tablePhys: i.tablePhys };
};

/** 첫 계획 — 파일 문제(번호 1부터, 검사 순서) + 계획 문제 */
export function firstIssueRows(fileIssues: readonly ModelDefIssue[], res: ModelDefPlanResult): IssueRow[] {
  const lv = new Map(res.fileLevels.map((f) => [f.n, f.lv]));
  return [...fileIssues.map((i, k) => rowOf(i, k + 1, lv.get(k + 1) ?? i.lv)), ...res.issues.map((i) => rowOf(i, i.n, i.lv))];
}

/** 저장 행 → 계획 입력의 파일 문제(계획 문제 코드는 뺀다) */
export function planFileIssuesOf(rows: readonly IssueRow[]): PlanFileIssue[] {
  return rows.filter((r) => !PLAN_ISSUE_CODES.has(r.code)).map((r) => ({
    n: r.n, code: r.code, lv: r.lv, whole: r.whole,
    tables: Array.isArray(r.params?.tables) ? (r.params!.tables as unknown[]).map(String) : r.tablePhys ? [r.tablePhys] : [],
  }));
}

/** 재계획 — 파일 문제는 그대로(단계만 새로), 계획 문제는 갈아 끼운다 */
export function replanIssueRows(rows: readonly IssueRow[], res: ModelDefPlanResult): IssueRow[] {
  const lv = new Map(res.fileLevels.map((f) => [f.n, f.lv]));
  const file = rows.filter((r) => !PLAN_ISSUE_CODES.has(r.code)).map((r) => ({ ...r, lv: lv.get(r.n) ?? r.lv }));
  return [...file, ...res.issues.map((i) => rowOf(i, i.n, i.lv))];
}
