import type { ModelCheckModel } from './model-check.js';
import { ownDict } from './own-keys.js';

/**
 * 판정 입력 지문(T-P2-G6F26 · D-086) — std-judge(stdJudge)와 투영(apps/worker judge rows)이 **그 행 판정에 읽는 문서 칸만**으로 만든 안정 문자열.
 * 서버(투영이 판정과 같은 모델에서 sig를 함께 저장)와 화면(지금 문서 행의 지문)이 같은 함수를 써서, 서버 판정이 지금 문서 행을 반영했는지 확정한다.
 * 사전 · 검수 기준 · 신청 문서 상태처럼 문서 밖 입력은 담지 않는다(그 변경은 투영 세대 gens가 다룬다).
 *
 * 속성 행이 담는 칸(std-judge.ts):
 * - 엔터티 이름 — 행 키 · 제안 키 `엔터티명.속성명`(P[`${e.name}.${a.name}`])
 * - 논리명 · 물리명 — 비대상 규칙 stdNaMatch(phys · name) · 검수 기준 attrRuleProblems(name · phys) · 단어 분해 decomposeName(name) · 용어 찾기(name)
 * - 표준 표시 s(extra.attrs[id].s) — 같은 속성 id가 두 엔터티 이상이면 표시를 읽지 않는다(dupA)
 * - s = ok일 때 연결 용어 term(okTerm) · s = ex일 때 사유가 있는지(exReason.trim()) · s = req일 때 연결 신청 문서 reqDoc(linkState)
 *   (투영 reason linkBasisChanged가 읽는 물리명 · term도 위에 들어 있다)
 * 엔터티 행이 담는 칸: 이름 · 테이블명(noPhys · 투영 entityReasonOf) · 연결 신청 문서 reqDoc · 엔터티 용어 term(투영 termOf).
 * 지운 · 참조 엔터티와 지운 속성은 판정 행이 없으므로 지문도 없다.
 */
export interface JudgeSigMark { s?: string | null; term?: string | null; exReason?: string | null; reqDoc?: string | null }

const sig = (v: ReadonlyArray<string | boolean | null>): string => JSON.stringify(v);

/** 속성 행 지문 — mark = 그 속성의 표준 표시(같은 id가 여러 엔터티에 있으면 undefined로 — std-judge dupA) */
export function attrJudgeSig(entName: string, a: { name: string; phys?: string | null }, mark: JudgeSigMark | null | undefined): string {
  const s = mark?.s ?? null;
  return sig([
    'a', entName, a.name, a.phys ?? '', s,
    s === 'ok' ? (mark?.term ?? null) : null,
    s === 'ex' ? !!mark?.exReason?.trim() : null,
    s === 'req' ? (mark?.reqDoc ?? null) : null,
  ]);
}

/** 엔터티 행 지문 */
export function entityJudgeSig(e: { name: string; phys?: string | null }, mark: { reqDoc?: string | null; term?: string | null } | null | undefined): string {
  return sig(['e', e.name, e.phys ?? '', mark?.reqDoc ?? null, mark?.term ?? null]);
}

export interface JudgeInputSigs {
  /** 속성 id → 지문(같은 id가 여러 엔터티에 있으면 마지막 — 투영 attr_idx 열쇠와 같다) */
  attrs: Record<string, string>;
  /** 엔터티 id → 속성 id → 지문 */
  byEnt: Record<string, Record<string, string>>;
  /** 엔터티 id → 지문 */
  entities: Record<string, string>;
}

/** 모델(stdJudge 입력과 같은 모양 — model.extra에 문서 표시) → 행마다 판정 입력 지문 */
export function judgeInputSigs(model: ModelCheckModel): JudgeInputSigs {
  const ex = model.extra ?? {};
  const seen = new Set<string>(), dup = new Set<string>();
  for (const e of model.entities) for (const a of e.attrs) (seen.has(a.id) ? dup : seen).add(a.id);
  const out: JudgeInputSigs = { attrs: ownDict<string>(), byEnt: ownDict<Record<string, string>>(), entities: ownDict<string>() };
  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    out.entities[e.id] = entityJudgeSig(e, ex.entities?.[e.id]);
    const byA = (out.byEnt[e.id] ??= ownDict<string>());
    for (const a of e.attrs) {
      if (a.del != null) continue;
      const v = attrJudgeSig(e.name, a, dup.has(a.id) ? undefined : ex.attrs?.[a.id]);
      byA[a.id] = v;
      out.attrs[a.id] = v;
    }
  }
  return out;
}
