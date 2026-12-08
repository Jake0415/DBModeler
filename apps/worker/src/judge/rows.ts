// 판정 행 → 투영 행(T-P2-502). @neodb/rules stdJudge 행 + 모델 + 용어 → model.attr_idx · entity_idx 칸(judge-store JudgeAttrRow · JudgeEntityRow).
// 영역 · 버전 · 기준 칸(src_seq · 세 세대)은 judge-store writeJudgeRows가 머리 입력에서 채운다.
import { stdReasonOf } from '@neodb/domain';
import type { JudgeAttrRow, JudgeEntityRow } from '@neodb/db';
import type { ModelCheckModel, StdAlignTerm, StdJudgeRow } from '@neodb/rules';

export interface ProjectedRows { attrs: JudgeAttrRow[]; entities: JudgeEntityRow[] }

const live = (t: StdAlignTerm) => t.ver > 0 && t.status === 'active';
const same = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();
/** 물리명 → [줄기, 분류어 접미] — 마지막 '_' 뒤가 접미(없으면 접미 빈 값) */
const stemOf = (phys: string): [string, string] => {
  const p = phys.trim().toUpperCase();
  const i = p.lastIndexOf('_');
  return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)];
};

type EntJudge = Pick<JudgeEntityRow, 'st' | 'code' | 'reason'>;
/**
 * 테이블명이 있는 엔터티의 판정 사유(MD-54 ★ — 30-metadata-design 168 · 장부 G6B16 결정). rules stdJudge는 테이블명이 있으면 엔터티 행을 내지 않으므로 투영이 더한다:
 * 엔터티 용어 없음 = 엔터티 용어 미지정(E-NAME — 테이블명 없는 엔터티와 같은 코드) · 용어 물리명과 줄기가 다름 = 테이블명≠엔터티 용어 물리명 ·
 * 줄기는 같고 접미만 다름 = 분류어 접미 불일치(둘 다 규칙 위반 P-RULE). 물리명이 용어 약어와 같으면 사유 없음(판정 칸 null — 목록에 나오지 않는다).
 */
export function entityReasonOf(phys: string, term: StdAlignTerm | undefined): EntJudge {
  if (!term) return { st: 'comb', code: 'E-NAME', reason: 'entity_term_unset' };
  if (same(phys, term.abbr)) return { st: null, code: null, reason: null };
  const [ps, px] = stemOf(phys), [ts, tx] = stemOf(term.abbr);
  return { st: 'rule', code: 'P-RULE', reason: ps === ts && px !== tx ? 'class_suffix_mismatch' : 'table_ne_entity_term' };
}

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
    const et = termOf('entity-term', e.name, etid);
    // 판정 행(테이블명 없음 · 연결 신청)이 있으면 그 판정, 없으면(테이블명 있음) 엔터티 용어와 견준 사유(MD-54)
    const judge: EntJudge = ej ? { st: ej.st, code: ej.code, reason: stdReasonOf(ej.code, true) }
      : (e.phys ?? '').trim() ? entityReasonOf(e.phys ?? '', et && live(et) ? et : undefined) : { st: null, code: null, reason: null };
    entities.push({ itemId: e.id, systemCode, name: e.name, phys: e.phys ?? '', termId: etid ?? et?.id ?? null, ...judge });
    for (const a of e.attrs) {
      if (a.del != null) continue;
      const j = byAttr.get(a.id);
      if (!j) continue;
      const x = ex.attrs?.[a.id];
      const t = termOf('term', a.name, x?.term);
      attrs.push({
        itemId: a.id, entId: e.id, name: a.name, phys: a.phys ?? '', t: a.type ?? null, len: a.len ?? null, scale: a.scale ?? null,
        termId: x?.term ?? t?.id ?? null, domainId: x?.domain ?? t?.domainId ?? null,
        // MD-51: 연결 표시(extra term)가 있는 준수 행인데 물리명이 지금 용어 약어와 다르면 사전 쪽 기준이 바뀐 것 — 모델은 그대로 두고 사유만
        st: j.st, code: j.code, reason: j.code === 'OK' && x?.term && t && !same(a.phys ?? '', t.abbr) ? 'link_basis_changed' : stdReasonOf(j.code, false), cand: j.cand ?? null, s: x?.s ?? j.s, gone: !!j.gone, xt: null,
      });
    }
  }
  return { attrs, entities };
}
