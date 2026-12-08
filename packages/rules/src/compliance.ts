import type { Dbms, StdStatus } from '@neodb/domain';
import type { DdlModel, DdlPolicy } from './ddl.js';
import { modelRuleProblems } from './dict-check.js';
import { ownGet } from './own-keys.js';

/**
 * 준수율(T-P2-701) — 목업 app.js compOf(1789줄)와 같은 식 하나(모델 · ERD · 산출물 공용).
 * 분모 = 참조 사본 아닌 엔터티 + 판정 대상(na 아님) 속성(지운 항목 제외). 엔터티 = 물리명 있음 · 검수 기준 block 위반 없음이면 준수,
 * 속성 = ok · ex · req 준수(ok인데 연결 끊긴 용어 = 미준수 gone), ok · req인데 검수 기준 block 위반 = 미준수 rule, 판정 없음 = 미준수.
 * rate = floor(준수 / 분모 × 100), 분모 0이면 null(‘미산정’ — 조정자 판단, 목업은 0).
 */
export interface ComplianceJudge { s: StdStatus; gone?: boolean }
export interface CompliancePolicy extends DdlPolicy {
  /** 예약어 판정 DBMS(없으면 Oracle) */
  dbms?: Dbms;
  /** 끈 규칙 수를 셀 원본(CheckPolicy 등 — lvl 'off'인 칸 · naming *Lvl · entitySuffixLvl). 없으면 model 규칙만 센다 */
  fields?: Readonly<Record<string, Readonly<Record<string, { lvl: string }>>>>;
  naming?: Readonly<Record<string, unknown>>;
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

export function complianceOf(model: DdlModel, judge: Readonly<Record<string, ComplianceJudge>>, policy?: CompliancePolicy): ComplianceResult {
  const r: ComplianceResult = { rate: null, bad: 0, ex: 0, na: 0, req: 0, tot: 0, rule: 0, gone: 0, off: offRuleCount(policy) };
  let ok = 0;
  const dbms = policy?.dbms ?? 'Oracle';
  const RB = (kind: 'entity' | 'attr', name: string, phys: string) => {
    if (!policy) return false;
    const m = policy.model?.[kind];
    return [...modelRuleProblems(kind, 'name', m?.name, name, policy.ver, dbms), ...modelRuleProblems(kind, 'phys', m?.phys, phys, policy.ver, dbms)].some((p) => p.lvl === 'block');
  };
  for (const e of model.entities) {
    if (e.del || e.ref) continue;
    r.tot++;
    if (!e.phys || e.phys === '—') r.bad++;
    else if (RB('entity', e.name, e.phys)) { r.bad++; r.rule++; } else ok++;
    for (const a of e.attrs) {
      if (a.del) continue;
      const j = ownGet(judge, a.id);
      const s = j?.s;
      if (s === 'na') { r.na++; continue; }
      r.tot++;
      if ((s === 'ok' || s === 'req') && RB('attr', a.name, a.phys)) { r.bad++; r.rule++; } else if (s === 'ok' && j?.gone) { r.bad++; r.gone++; } else if (s === 'ok') ok++;
      else if (s === 'ex') { ok++; r.ex++; } else if (s === 'req') { ok++; r.req++; } else r.bad++;
    }
  }
  r.rate = r.tot ? Math.floor((ok / r.tot) * 100) : null;
  return r;
}
