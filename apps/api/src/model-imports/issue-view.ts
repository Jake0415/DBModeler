/**
 * 문제 목록 응답 — 지금 조회자의 영역별 열람 권한으로 EXISTING_SKIPPED 근거를 다시 가린다(TP4XLSP-01 · 26 §2 R2-01).
 * 저장 행은 올린 사람(재계획이면 그 시점 올린 사람) 권한으로 만들어졌으므로 묶음을 볼 수 있어도 일치한 다른 영역을 못 보는 조회자에게
 * 영역명 · 엔터티명 · 물리명이 새지 않게 matches · where · msg를 응답에서만 다시 만든다(저장 원본은 그대로).
 */
import type { ModelDefPlan } from '@neodb/domain';
import { MODEL_DEF_HIDDEN_TXT, modelDefIssueMsg, type IssueRow, type ModelDefIssueParams, type ModelDefSkipMatch } from '@neodb/rules';

const SKIP = 'EXISTING_SKIPPED';
const blank = (): ModelDefSkipMatch => ({ areaId: '', area: '', entity: '', table: '', why: '', hidden: true });
/** rules planModelDef의 where 한 조각과 같은 모양 */
const txtOf = (m: ModelDefSkipMatch) => (m.hidden ? MODEL_DEF_HIDDEN_TXT : `${m.area} › ${m.entity}${m.table ? ` ${m.table}` : ''}(${m.why})`);

/**
 * 조회자에게 보일 문제 행. 바뀔 것이 없으면 같은 객체를 돌려준다.
 * 영역 id 없는 옛 행(F-1407 이전 · where만)은 계획의 일치 영역을 조회자가 다 볼 때만 그대로, 아니면 숨김 안내만(판정 못 하면 가림).
 */
export function issueForViewer(r: IssueRow, visible: ReadonlySet<string>, plan: ModelDefPlan | null): IssueRow {
  if (r.code !== SKIP || !r.params) return r;
  const p = r.params;
  const phys = typeof p.table === 'string' ? p.table : r.tablePhys;
  const t = phys == null ? undefined : plan?.tables.find((x) => x.phys === phys);
  const allSeen = !!t && t.matches.every((m) => visible.has(m.areaId));
  const raw = Array.isArray(p.matches) ? (p.matches as ModelDefSkipMatch[]) : null;
  if (!raw) {
    if (allSeen) return r;
    const params = { ...p, where: MODEL_DEF_HIDDEN_TXT };
    return { ...r, params, msg: modelDefIssueMsg(SKIP, params as ModelDefIssueParams) };
  }
  const ms = raw.map((m) => (!m || m.hidden ? blank() : (m.areaId ? visible.has(m.areaId) : allSeen) ? m : blank()));
  const keys = ms.map((m) => JSON.stringify(m));
  const matches = ms.filter((_m, k) => keys.indexOf(keys[k]!) === k);
  if (JSON.stringify(matches) === JSON.stringify(raw)) return r;
  const params = { ...p, matches, where: [...new Set(matches.map(txtOf))].join(', ') };
  return { ...r, params, msg: modelDefIssueMsg(SKIP, params as ModelDefIssueParams) };
}
