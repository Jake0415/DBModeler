import type { DdlExtra } from './ddl.js';
import type { ModelCheckModel } from './model-check.js';
import { ownDict } from './own-keys.js';
import { sha256Hex } from './snapshot-hash.js';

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
 * - 저장한 참조 서명 sig.h(extra.attrs[id].sig — T-P6-302b · D-188 5항, 표준 상태와 상관없이) — 있을 때만 끝에 더한다
 * 엔터티 행이 담는 칸: 이름 · 테이블명(noPhys · 투영 entityReasonOf) · 연결 신청 문서 reqDoc · 엔터티 용어 term(투영 termOf).
 * 지운 · 참조 엔터티와 지운 속성은 판정 행이 없으므로 지문도 없다.
 */
export interface JudgeSigMark {
  s?: string | null; term?: string | null; exReason?: string | null; reqDoc?: string | null;
  /** T-P6-302b · D-188 5항: 저장한 참조 서명 — h를 지문에 넣는다(다시 연결하면 재판정). 없으면 옛 지문 그대로 */
  sig?: { h: string } | null;
}

/**
 * 지문 = 정규화한 입력(JSON 배열)의 SHA-256 앞 32자(16진수, TPG6F26-01). 원문(신청 문서 ID · 이름 · 용어 id)을 응답에 싣지 않는다 — 열람 불가 문서 ID가 sig로 새지 않게.
 * 순수 JS sha256(snapshot-hash)이라 브라우저 · Node에서 동기로 같은 값.
 */
const sig = (v: ReadonlyArray<string | boolean | null>): string => sha256Hex(JSON.stringify(v)).slice(0, 32);

/** 속성 행 지문 — mark = 그 속성의 표준 표시(같은 id가 여러 엔터티에 있으면 undefined로 — std-judge dupA) */
export function attrJudgeSig(entName: string, a: { name: string; phys?: string | null }, mark: JudgeSigMark | null | undefined): string {
  const s = mark?.s ?? null;
  const h = typeof mark?.sig?.h === 'string' ? mark.sig.h : null;
  return sig([
    'a', entName, a.name, a.phys ?? '', s,
    s === 'ok' ? (mark?.term ?? null) : null,
    s === 'ex' ? !!mark?.exReason?.trim() : null,
    s === 'req' ? (mark?.reqDoc ?? null) : null,
    // 저장 서명이 있을 때만 칸을 더한다 — 서명 없는 옛 연결의 지문(이미 저장한 투영 행)이 바뀌지 않게
    ...(h !== null ? [h] : []),
  ]);
}

/** 엔터티 행 지문 */
export function entityJudgeSig(e: { name: string; phys?: string | null }, mark: { reqDoc?: string | null; term?: string | null } | null | undefined): string {
  return sig(['e', e.name, e.phys ?? '', mark?.reqDoc ?? null, mark?.term ?? null]);
}

/**
 * 행마다 판정 입력 지문 — 속성 행은 (엔터티 id, 속성 id) 복합 키(TPG6F26-02: 같은 속성 id가 두 엔터티에 있어도 행마다 따로).
 * 투영 attr_idx는 속성 id 열쇠라 같은 id는 문서 순서 첫 엔터티 행만 저장한다(F-776) — 화면은 목록 행 entityId로 맞춰 본다.
 */
export interface JudgeInputSigs {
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
  const out: JudgeInputSigs = { byEnt: ownDict<Record<string, string>>(), entities: ownDict<string>() };
  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    out.entities[e.id] = entityJudgeSig(e, ex.entities?.[e.id]);
    const byA = (out.byEnt[e.id] ??= ownDict<string>());
    for (const a of e.attrs) {
      if (a.del != null) continue;
      byA[a.id] = attrJudgeSig(e.name, a, dup.has(a.id) ? undefined : ex.attrs?.[a.id]);
    }
  }
  return out;
}

/**
 * 판정 입력 extra 병합(TPG6F26-03) — 사본 본문 extra(base — 이전 판 · 직접 만든 사본) 위에 문서 표시(doc — model-doc toDdlExtra)를 항목(id) · 칸 단위로 덮는다.
 * worker 투영(modelOfSnapshot)과 화면 지문(표 보기 docSigs)이 이 함수 하나를 써서 같은 우선순위로 판정 입력을 만든다(api model-check.ctx mergeExtra와 같은 규칙).
 * 문서 표시가 없으면 base 그대로 · 결과가 비면 undefined.
 */
export function mergeDdlExtra(base: DdlExtra | undefined, doc: DdlExtra): DdlExtra | undefined {
  if (!Object.keys(doc).length) return base;
  const out: Record<string, Record<string, object>> = {};
  for (const k of ['attrs', 'entities', 'relations'] as const) {
    const sec: Record<string, object> = { ...((base?.[k] ?? {}) as Record<string, object>) };
    for (const [id, v] of Object.entries((doc[k] ?? {}) as Record<string, object>)) sec[id] = { ...(sec[id] ?? {}), ...v };
    if (Object.keys(sec).length) out[k] = sec;
  }
  return Object.keys(out).length ? (out as DdlExtra) : undefined;
}
