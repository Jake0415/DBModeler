// 판정 행 → 투영 행(T-P2-502). @neodb/rules stdJudge 행 + 모델 + 용어 → model.attr_idx · entity_idx 칸(judge-store JudgeAttrRow · JudgeEntityRow).
// 영역 · 버전 · 기준 칸(src_seq · 세 세대)은 judge-store writeJudgeRows가 머리 입력에서 채운다.
import { stdReasonOf } from '@neodb/domain';
import type { JudgeAttrRow, JudgeEntityRow } from '@neodb/db';
import type { ModelCheckModel, StdAlignTerm, StdJudgeRow } from '@neodb/rules';

export interface ProjectedRows { attrs: JudgeAttrRow[]; entities: JudgeEntityRow[] }

const live = (t: StdAlignTerm) => t.ver > 0 && t.status === 'active';

/**
 * 투영 행 — 살아 있는(지운 표시 없음 · 참조 아님) 엔터티마다 entity_idx 한 행, 그 아래 살아 있는 속성마다 attr_idx 한 행(§13.1 liveItems).
 * - 속성: st · code · cand · gone = 판정 행, reason = domain stdReasonOf(code, false), s = 저장된 표준 표시(extra s — 없으면 판정이 옮긴 값),
 *   term_id = extra 연결 용어, 없으면 같은 이름의 살아 있는 용어(judgeRefs와 같은 규칙) · domain_id = extra 도메인, 없으면 그 용어의 도메인. xt = null(F-482 — 602 몫).
 * - 엔터티: 테이블명이 있으면 판정 행이 없어 st · code · reason = null. term_id = extra 연결 엔터티 용어, 없으면 같은 이름의 살아 있는 엔터티 용어.
 */
export function projectRows(rows: readonly StdJudgeRow[], model: ModelCheckModel, terms: readonly StdAlignTerm[], systemCode: string): ProjectedRows {
  const byAttr = new Map<string, StdJudgeRow>();
  const byEnt = new Map<string, StdJudgeRow>();
  for (const r of rows) {
    if (r.entRow) byEnt.set(r.e, r);
    else if (r.ai !== null) byAttr.set(r.ai, r);
  }
  const ex = model.extra ?? {};
  const termOf = (kind: StdAlignTerm['kind'], name: string, id: string | undefined) =>
    id !== undefined ? terms.find((t) => t.id === id) : terms.find((t) => t.kind === kind && t.name === name && live(t));
  const attrs: JudgeAttrRow[] = [];
  const entities: JudgeEntityRow[] = [];
  for (const e of model.entities) {
    if (e.del != null || e.ref) continue;
    const ej = byEnt.get(e.id);
    const etid = ex.entities?.[e.id]?.term;
    entities.push({
      itemId: e.id, systemCode, name: e.name, phys: e.phys ?? '', termId: etid ?? termOf('entity-term', e.name, undefined)?.id ?? null,
      st: ej?.st ?? null, code: ej?.code ?? null, reason: ej ? stdReasonOf(ej.code, true) : null,
    });
    for (const a of e.attrs) {
      if (a.del != null) continue;
      const j = byAttr.get(a.id);
      if (!j) continue;
      const x = ex.attrs?.[a.id];
      const t = termOf('term', a.name, x?.term);
      attrs.push({
        itemId: a.id, entId: e.id, name: a.name, phys: a.phys ?? '', t: a.type ?? null, len: a.len ?? null, scale: a.scale ?? null,
        termId: x?.term ?? t?.id ?? null, domainId: x?.domain ?? t?.domainId ?? null,
        st: j.st, code: j.code, reason: stdReasonOf(j.code, false), cand: j.cand ?? null, s: x?.s ?? j.s, gone: !!j.gone, xt: null,
      });
    }
  }
  return { attrs, entities };
}
