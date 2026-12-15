import { defaultCheckPolicy, type Dbms, type StdStatus, type UnmappedReason, type UnmappedRow } from '@neodb/domain';
import type { DdlModel, DdlPolicy } from './ddl.js';
import { entitySuffixRe, modelRuleProblems } from './dict-check.js';
import { ownDict, ownGet } from './own-keys.js';
import { STD_NA_RULES, stdNaMatch } from './std-judge.js';

/**
 * 준수율(T-P2-701) — 목업 app.js compOf(1789줄)와 같은 식 하나(모델 · ERD · 산출물 공용).
 * 분모 = 참조 사본 아닌 엔터티 + 판정 대상(na 아님) 속성(지운 항목 제외). 표시가 ok · ex · req가 아닌 속성이 비대상 규칙(policy.naRules ·
 * 기본 STD_NA_RULES)에 맞으면 자동 비대상(na — MD-55 · TPG6F29-03, 결재 기록 stdJudge X-NA-RULE과 같은 기준). 엔터티 = 물리명 있음 · 검수 기준 block 위반 없음이면 준수,
 * 속성 = ok · ex · req 준수(ok인데 연결 끊긴 용어 = 미준수 gone), ok · req인데 검수 기준 block 위반 = 미준수 rule, 판정 없음 = 미준수.
 * rate = floor(준수 / 분모 × 100), 분모 0이면 null(‘미산정’ — 조정자 판단, 목업은 0).
 *
 * 엔터티 판정(MD-54 — 30-metadata-design.md 168줄 · D-074 ‘판정은 한 곳’ · D-089): 물리명 · block 위반 다음에
 * ① 분류어 접미 불일치(검수 기준 entitySuffixLvl = block일 때만 — 다른 이름 규칙처럼 block만 미준수, rule로 센다)
 * ② 엔터티 표준 예외(extra.entities[id].ex) = 준수(ex) ③ 엔터티 용어 연결(extra.entities[id].term) = 준수 — entityTerms(용어 id → 물리명)를 주면
 *    그 용어가 없을 때 미준수(gone) · 테이블명 ≠ 엔터티 용어 물리명이면 미준수 ④ 엔터티 용어 신청 연결(reqDoc) = 준수(req) ⑤ 그 밖(엔터티 용어 미지정) = 미준수.
 * 모델 화면 준수율 막대 · 산출물 준수검사 · 신청 기록(submit meta)이 모두 이 함수를 부른다 — 화면에서 따로 계산하지 않는다(F-780).
 */
export interface ComplianceJudge { s: StdStatus; gone?: boolean }
export interface CompliancePolicy extends DdlPolicy {
  /** 예약어 판정 DBMS(없으면 Oracle) */
  dbms?: Dbms;
  /** 끈 규칙 수를 셀 원본(CheckPolicy 등 — lvl 'off'인 칸 · naming *Lvl · entitySuffixLvl). 없으면 model 규칙만 센다 */
  fields?: Readonly<Record<string, Readonly<Record<string, { lvl: string }>>>>;
  naming?: Readonly<Record<string, unknown>>;
  /** 비대상 규칙(없으면 STD_NA_RULES — stdJudge · modelCheck와 같은 기본 목록) */
  naRules?: readonly string[];
}
export interface ComplianceResult { rate: number | null; bad: number; ex: number; na: number; req: number; tot: number; rule: number; gone: number; off: number }

/** 끈 규칙 수(목업 offRules — 준수율 옆 ‘미적용 규칙 n개’) */
export function offRuleCount(pol: CompliancePolicy | undefined): number {
  if (!pol) return 0;
  let n = 0;
  for (const fs of Object.values(pol.fields ?? {})) for (const r of Object.values(fs)) if (r.lvl === 'off') n++;
  for (const k of ['entity', 'attr'] as const) for (const r of Object.values(pol.model?.[k] ?? {})) if (r && r.lvl === 'off') n++;
  for (const k of ['composeLvl', 'endsWithFormatWordLvl', 'splitSuspectLvl']) if (pol.naming?.[k] === 'off') n++;
  if ((pol.model as { entitySuffixLvl?: string } | undefined)?.entitySuffixLvl === 'off') n++;
  return n;
}

/** 준수율 정책 — 기본 검수 기준(defaultCheckPolicy, P4 전까지 저장 표 없음) + 시스템 DBMS. 산출물 준수검사(API) · 모델 화면이 같은 값을 쓴다(F-780) */
export function defaultCompliancePolicy(dbms: Dbms): CompliancePolicy {
  const p = defaultCheckPolicy();
  return { ver: p.ver, dbms, fields: p.fields, naming: p.naming as unknown as Record<string, unknown>, model: p.model as unknown as CompliancePolicy['model'] };
}

/**
 * 표시 유효성 — 표시 자체로 판단할 수 있는 부분만(TPG6F29-R1-03, std-judge stdJudge의 ms 판정과 같은 기준):
 * ok = 연결 용어 id(term)가 있어야 · ex = 공백을 뺀 사유(exReason)가 있어야 · req = 신청 문서(reqDoc)가 있어야 인정, 아니면 표시 없음(undefined).
 * 사전 조회가 필요한 부분(연결 용어가 사전에 없음 · 삭제됨 · 신청 문서 단계)은 보지 않는다 — F-788(P3), 세 경로 모두 똑같이 안 본다.
 */
export function complianceMarkOf(x: { s?: StdStatus; term?: string; exReason?: string; reqDoc?: string } | undefined): StdStatus | undefined {
  const s = x?.s;
  if (s === 'ok') return x?.term ? s : undefined;
  if (s === 'ex') return x?.exReason?.trim() ? s : undefined;
  if (s === 'req') return x?.reqDoc ? s : undefined;
  return s;
}

/**
 * 판정 맵 — extra.attrs[id].s(문서 표시를 toDdlExtra로 옮긴 값)를 complianceMarkOf로 걸러서. 산출물 준수검사(API judgeOf) · 모델 화면 ·
 * 신청 기록(submitMetaOf)이 같이 쓴다 — 무효 표시는 표시 없음이 되어 비대상 규칙(MD-55)이 먼저 적용된다(TPG6F29-R1-03).
 */
export function complianceJudgeOf(extra: DdlModel['extra']): Record<string, ComplianceJudge> {
  const out: Record<string, ComplianceJudge> = Object.create(null); // 속성 id가 __proto__여도 보통 키로(TP2602s-R2-01)
  for (const [id, x] of Object.entries(extra?.attrs ?? {})) {
    const s = complianceMarkOf(x as Parameters<typeof complianceMarkOf>[0]);
    if (s) out[id] = { s };
  }
  return out;
}

/**
 * 판정 맵(엔터티별) — 엔터티 id → 속성 id → 판정(T-P3-011). complianceOf opts.byEnt · complianceAttrOf(byEnt[엔터티 id])에 넘긴다.
 * - 같은 속성 id가 두 엔터티에 있으면 문서 표시가 어느 쪽 것인지 모르므로 둘 다 표시 없음(F-599 · F-793 — stdJudge dupA와 같은 규칙).
 * - goneTerms(rules goneTermNames)를 주면 표시 ok인데 이름이 사라진 용어인 속성 = 연결 끊김(gone → 미준수, F-809 · BH-model-536). 작업본만 준다 —
 *   확정본 · 제출 사본은 당시 표준이라 주지 않는다(BH-model-537). 안 주면 예전 그대로.
 */
export function complianceJudgeByEnt(model: DdlModel, goneTerms?: ReadonlySet<string>): Record<string, Record<string, ComplianceJudge>> {
  const seen = new Set<string>(), dup = new Set<string>();
  for (const e of model.entities) for (const a of e.attrs) (seen.has(a.id) ? dup : seen).add(a.id);
  const marks = complianceJudgeOf(model.extra);
  const out = ownDict<Record<string, ComplianceJudge>>();
  for (const e of model.entities) {
    if (e.del || e.ref) continue;
    const by = (out[e.id] = ownDict<ComplianceJudge>());
    for (const a of e.attrs) {
      const j = a.del || dup.has(a.id) ? undefined : ownGet(marks, a.id);
      if (j) by[a.id] = j.s === 'ok' && goneTerms?.has(a.name) ? { ...j, gone: true } : j;
    }
  }
  return out;
}

/** 엔터티 용어 id → 물리명(테이블명 비교용 — 사전을 읽을 수 있는 쪽만 준다) */
export type ComplianceEntityTerms = Readonly<Record<string, { phys: string }>>;

/** 분류어 접미 불일치가 block인지(검수 기준 model.entitySuffix · entitySuffixLvl — modelCheck entityRuleProblems와 같은 끝 맞춤) */
function suffixBlock(pol: CompliancePolicy | undefined, name: string): boolean {
  const m = pol?.model as { entitySuffix?: ReadonlyArray<{ w: string; a: string }>; entitySuffixLvl?: string } | undefined;
  if (!m || m.entitySuffixLvl !== 'block' || !m.entitySuffix?.length || !name) return false;
  return !entitySuffixRe({ model: { entitySuffix: m.entitySuffix } } as unknown as Parameters<typeof entitySuffixRe>[0]).test(name);
}

/** 검수 기준 이름 · 물리명 규칙의 block 위반이 있는지 */
function ruleBlock(policy: CompliancePolicy | undefined, kind: 'entity' | 'attr', name: string, phys: string): boolean {
  if (!policy) return false;
  const dbms = policy.dbms ?? 'Oracle';
  const m = policy.model?.[kind];
  return [...modelRuleProblems(kind, 'name', m?.name, name, policy.ver, dbms), ...modelRuleProblems(kind, 'phys', m?.phys, phys, policy.ver, dbms)].some((p) => p.lvl === 'block');
}

/** 속성 하나의 준수 판정 — na(분모 제외) · ok · ex · req(준수) · rule · gone · bad(미준수). complianceOf 집계와 모델 화면 ‘미준수’ 이동(firstBad)이 같이 쓴다(TPG6F29-R1-06) */
export type ComplianceAttrState = 'na' | 'ok' | 'ex' | 'req' | 'rule' | 'gone' | 'bad';
export function complianceAttrOf(a: DdlModel['entities'][number]['attrs'][number], judge: Readonly<Record<string, ComplianceJudge>>, policy?: CompliancePolicy): ComplianceAttrState {
  const j = ownGet(judge, a.id);
  const s = j?.s;
  // 자동 비대상(MD-55 · TPG6F29-03): 표시가 ok · ex · req · na가 아니면 비대상 규칙에 맞는 속성은 평가 대상이 아니다(stdJudge X-NA-RULE과 같은 순서)
  if (s === 'na' || (s !== 'ok' && s !== 'ex' && s !== 'req' && stdNaMatch(a, policy?.naRules ?? STD_NA_RULES))) return 'na';
  if ((s === 'ok' || s === 'req') && ruleBlock(policy, 'attr', a.name, a.phys)) return 'rule';
  if (s === 'ok') return j?.gone ? 'gone' : 'ok';
  if (s === 'ex' || s === 'req') return s;
  return 'bad';
}

export function complianceOf(model: DdlModel, judge: Readonly<Record<string, ComplianceJudge>>, policy?: CompliancePolicy, entityTerms?: ComplianceEntityTerms, opts: { byEnt?: Readonly<Record<string, Readonly<Record<string, ComplianceJudge>>>> } = {}): ComplianceResult {
  const r: ComplianceResult = { rate: null, bad: 0, ex: 0, na: 0, req: 0, tot: 0, rule: 0, gone: 0, off: offRuleCount(policy) };
  let ok = 0;
  const RB = (kind: 'entity' | 'attr', name: string, phys: string) => ruleBlock(policy, kind, name, phys);
  for (const e of model.entities) {
    if (e.del || e.ref) continue;
    r.tot++;
    const em = ownGet(model.extra?.entities, e.id);
    if (!e.phys || e.phys === '—') r.bad++;
    else if (RB('entity', e.name, e.phys) || suffixBlock(policy, e.name)) { r.bad++; r.rule++; }
    else if (em?.ex) { ok++; r.ex++; }
    else if (em?.term) {
      const t = entityTerms ? ownGet(entityTerms, em.term) : undefined;
      if (entityTerms && !t) { r.bad++; r.gone++; } else if (t?.phys && t.phys !== e.phys) r.bad++; else ok++;
    } else if (em?.reqDoc) { ok++; r.req++; } else r.bad++;
    // byEnt를 주면 그 엔터티 것만 본다(없는 엔터티 = 판정 없음) — judge(속성 id 키)는 보지 않는다
    const own = opts.byEnt ? ownGet(opts.byEnt, e.id) ?? {} : judge;
    for (const a of e.attrs) {
      if (a.del) continue;
      const st = complianceAttrOf(a, own, policy);
      if (st === 'na') { r.na++; continue; }
      r.tot++;
      if (st === 'rule') { r.bad++; r.rule++; } else if (st === 'gone') { r.bad++; r.gone++; } else if (st === 'ok') ok++;
      else if (st === 'ex') { ok++; r.ex++; } else if (st === 'req') { ok++; r.req++; } else r.bad++;
    }
  }
  r.rate = r.tot ? Math.floor((ok / r.tot) * 100) : null;
  return r;
}

/**
 * 미매핑 목록(OUT-R05 부록 B — T-P5-402, 목업 w2Unmapped) — complianceOf가 미준수로 세는 항목만 같은 판정으로 늘어놓는다(따로 계산하지 않는다 — F-780).
 * 엔터티 행(attrId null): 물리명 없음 · 미준수(bad) · 검수 기준 block 위반(rule) · 연결 용어가 사전에 없음(gone). 속성 행: rule · gone · bad(표시가 unreg면 unreg ‘미등록’).
 * 참조 사본 · 지운 항목 · 준수(ok · ex · req) · 비대상(na)은 빠진다. cand = 후보 연결(extra.attrs[id].cand) — 비고 ‘후보 있음’. 순서 = 엔터티 순, 엔터티 행이 그 속성들 앞.
 */
export function complianceUnmapped(model: DdlModel, judge: Readonly<Record<string, ComplianceJudge>>, policy?: CompliancePolicy, entityTerms?: ComplianceEntityTerms, opts: { byEnt?: Readonly<Record<string, Readonly<Record<string, ComplianceJudge>>>> } = {}): UnmappedRow[] {
  const out: UnmappedRow[] = [];
  for (const e of model.entities) {
    if (e.del || e.ref) continue;
    const em = ownGet(model.extra?.entities, e.id);
    let er: UnmappedReason | null = null;
    if (!e.phys || e.phys === '—') er = 'bad';
    else if (ruleBlock(policy, 'entity', e.name, e.phys) || suffixBlock(policy, e.name)) er = 'rule';
    else if (em?.ex) er = null;
    else if (em?.term) {
      const t = entityTerms ? ownGet(entityTerms, em.term) : undefined;
      er = entityTerms && !t ? 'gone' : t?.phys && t.phys !== e.phys ? 'bad' : null;
    } else if (!em?.reqDoc) er = 'bad';
    if (er) out.push({ entityId: e.id, attrId: null, label: `${e.name} (엔터티)`, phys: e.phys || '—', reason: er, cand: false });
    const own = opts.byEnt ? ownGet(opts.byEnt, e.id) ?? {} : judge;
    for (const a of e.attrs) {
      if (a.del) continue;
      const st = complianceAttrOf(a, own, policy);
      if (st !== 'rule' && st !== 'gone' && st !== 'bad') continue;
      const reason: UnmappedReason = st === 'bad' ? (ownGet(own, a.id)?.s === 'unreg' ? 'unreg' : 'bad') : st;
      out.push({ entityId: e.id, attrId: a.id, label: `${e.name}.${a.name}`, phys: a.phys || '—', reason, cand: ownGet(model.extra?.attrs, a.id)?.cand === true });
    }
  }
  return out;
}
