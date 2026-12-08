// 판정 행 → 투영 행(T-P2-502). @neodb/rules stdJudge 행 + 모델 + 용어 → model.attr_idx · entity_idx 칸(judge-store JudgeAttrRow · JudgeEntityRow).
import type { JudgeAttrRow, JudgeEntityRow } from '@neodb/db';
import type { ModelCheckModel, StdAlignTerm, StdJudgeRow } from '@neodb/rules';

export interface ProjectedRows { attrs: JudgeAttrRow[]; entities: JudgeEntityRow[] }

export function projectRows(_rows: readonly StdJudgeRow[], _model: ModelCheckModel, _terms: readonly StdAlignTerm[], _systemCode: string): ProjectedRows {
  return { attrs: [], entities: [] };
}
