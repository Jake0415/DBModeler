// 판정 행 → 투영 행(T-P2-502). @neodb/rules stdJudge 행 + 모델 + 용어 → model.attr_idx · entity_idx 칸(judge-store JudgeAttrRow · JudgeEntityRow).
// 영역 · 버전 · 기준 칸(src_seq · 세 세대)은 judge-store writeJudgeRows가 머리 입력에서 채운다.
import { stdReasonOf } from '@neodb/domain';
import type { JudgeAttrRow, JudgeEntityRow } from '@neodb/db';
import { judgeInputSigs, type ModelCheckModel, type StdAlignTerm, type StdJudgeRow } from '@neodb/rules';
import { compareTermSig, type TermSig } from '@neodb/model-doc';

export interface ProjectedRows { attrs: JudgeAttrRow[]; entities: JudgeEntityRow[] }

const live = (t: StdAlignTerm) => t.ver > 0 && t.status === 'active';
const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

/**
 * 연결 기준 변경(MD-51) — **추정**이다(TPG6F11-06). 설계(MD-50)는 연결할 때 참조 서명(용어 · 단어 · 도메인 · 분류 · 그룹 id + 버전)을 저장하고 지금 서명과 견주지만,
 * 연결 표시(model extra.attrs — term · domain · s · doc · cand · why, @neodb/domain STD_ALIGN_FIELDS)에는 연결 당시 값(서명 · 용어 버전 · 약어)이 없다.
 * 저장 칸은 model-doc 형식과 화면 연결 동작이 함께 바뀌는 일이라 여기서 만들지 않는다(F-696, P3). 그때까지:
 *   연결 표시(extra term)가 있는 준수 행(OK) · 그 용어가 한 번이라도 바뀜(ver > 1) · 물리명 ≠ 지금 용어 약어 → link_basis_changed.
 * 막는 틀린 양성: 용어가 한 번도 바뀌지 않았는데(V1) 물리명만 다른 경우(사전 쪽 기준은 그대로) — 사유를 붙이지 않는다.
 * 못 잡는 경우(서명이 있어야 잡는다): ① 약어는 그대로이고 참조 도메인 · 단어 정의만 바뀜 ② 신청 연결 행(T-DONE — 연결 표시가 term이 아니라 신청 문서)
 *   ③ 용어가 약어 말고 다른 칸만 바뀌었는데(V2 이상) 물리명을 사람이 따로 바꾼 경우는 여전히 이 사유가 붙는다(남는 틀린 양성).
 */
function linkBasisChanged(code: string, linked: string | undefined, t: StdAlignTerm | undefined, phys: string): boolean {
  return code === 'OK' && !!linked && !!t && t.ver > 1 && !same(phys, t.abbr);
}

/**
 * 저장 참조 서명 비교(T-P6-302c · D-188 5항 — F-696 · MD-50 · 51): 연결 칸(term)과 저장 서명(sig)이 있고 지금 서명(now — 같은 스냅샷에서 읽은 용어 판)이 있으면
 * compareTermSig가 changed · relinked → true(연결된 모든 행 — 준수 행만이 아니라 T-DONE 등도), same → false(추정 쓰지 않음).
 * 저장 서명이 없거나(옛 연결) 지금 서명이 없으면(용어 지움 · 서명 맵 없음) null — 호출자가 기존 처리(D-112 추정)를 쓴다.
 */
function sigVerdict(linked: string | undefined, saved: TermSig | undefined, now: ReadonlyMap<string, TermSig> | undefined): boolean | null {
  const cur = linked ? now?.get(linked) : undefined;
  if (!cur) return null;
  const v = compareTermSig(saved, cur);
  return v === 'none' ? null : v !== 'same';
}

type EntJudge = Pick<JudgeEntityRow, 'st' | 'code' | 'reason'>;
/**
 * 투영 행 — 살아 있는(지운 표시 없음 · 참조 아님) 엔터티마다 entity_idx 한 행, 그 아래 살아 있는 속성마다 attr_idx 한 행(§13.1 liveItems).
 * - 속성: st · code · cand · gone = 판정 행, reason = domain stdReasonOf(code, false), s = 저장된 표준 표시(extra s — 없으면 판정이 옮긴 값),
 *   term_id = extra 연결 용어, 없으면 같은 이름의 살아 있는 용어(judgeRefs와 같은 규칙) · domain_id = extra 도메인, 없으면 그 용어의 도메인. xt = null(F-482 — 602 몫).
 * - 엔터티: 판정 행(테이블명 없음 · 연결 신청 · MD-54 사유 — stdJudge entityTerms)이 있으면 그 값(사유는 행의 reason 먼저), 문제가 없어 행이 없으면 st · code · reason = null. term_id = extra 연결 엔터티 용어, 없으면 같은 이름의 살아 있는 엔터티 용어.
 */
export function projectRows(rows: readonly StdJudgeRow[], model: ModelCheckModel, terms: readonly StdAlignTerm[], systemCode: string, sigNow?: ReadonlyMap<string, TermSig>): ProjectedRows {
  // 판정은 (엔터티, 속성) 복합 키로 붙인다(TPG6F26-02 — 같은 속성 id가 두 엔터티에 있어도 마지막 판정이 다른 행에 붙지 않게)
  const byAttr = new Map<string, StdJudgeRow>();
  const ak = (e: string, a: string) => JSON.stringify([e, a]);
  const byEnt = new Map<string, StdJudgeRow>();
  for (const r of rows) {
    if (r.entRow) byEnt.set(r.e, r);
    else if (r.ai !== null) byAttr.set(ak(r.e, r.ai), r);
  }
  const ex = model.extra ?? {};
  // 판정 입력 지문(T-P2-G6F26 · D-086) — 판정(rows)을 낸 바로 이 model에서 만든다(판정 뒤 문서를 다시 읽지 않는다)
  const sigs = judgeInputSigs(model);
  const termOf = (kind: StdAlignTerm['kind'], name: string, id: string | undefined) =>
    id !== undefined ? terms.find((t) => t.id === id) : terms.find((t) => t.kind === kind && t.name === name && live(t));
  const attrs: JudgeAttrRow[] = [];
  const projected = new Set<string>();
  const entities: JudgeEntityRow[] = [];
  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    const ej = byEnt.get(e.id);
    const etid = ex.entities?.[e.id]?.term;
    const et = termOf('entity-term', e.name, etid);
    const judge: EntJudge = ej ? { st: ej.st, code: ej.code, reason: ej.reason ?? stdReasonOf(ej.code, true) } : { st: null, code: null, reason: null };
    if (sigVerdict(etid, ex.entities?.[e.id]?.sig, sigNow)) judge.reason = 'link_basis_changed';
    entities.push({ itemId: e.id, systemCode, name: e.name, phys: e.phys ?? '', termId: etid ?? et?.id ?? null, ...judge, sig: sigs.entities[e.id] ?? null });
    for (const a of e.attrs) {
      if (a.del != null) continue;
      // 투영 열쇠는 (영역, 버전, 속성 id) — 같은 속성 id는 문서 순서 첫 엔터티 행만 투영(D-086 덧붙임 · F-776: 둘째 이후 행은 서버 판정 없음 → 화면 문서 표시)
      if (projected.has(a.id)) continue;
      projected.add(a.id);
      const j = byAttr.get(ak(e.id, a.id));
      if (!j) continue;
      const x = ex.attrs?.[a.id];
      const t = termOf('term', a.name, x?.term);
      const bySig = sigVerdict(x?.term, x?.sig, sigNow);
      const basisChanged = bySig ?? linkBasisChanged(j.code, x?.term, t, a.phys ?? '');
      attrs.push({
        itemId: a.id, entId: e.id, name: a.name, phys: a.phys ?? '', t: a.type ?? null, len: a.len ?? null, scale: a.scale ?? null,
        termId: x?.term ?? t?.id ?? null, domainId: x?.domain ?? t?.domainId ?? null,
        st: j.st, code: j.code, reason: basisChanged ? 'link_basis_changed' : stdReasonOf(j.code, false), cand: j.cand ?? null, s: x?.s ?? j.s, gone: !!j.gone, xt: null, sig: sigs.byEnt[e.id]?.[a.id] ?? null,
      });
    }
  }
  return { attrs, entities };
}
