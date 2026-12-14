/**
 * 문제 목록 응답 — 지금 조회자의 영역별 열람 권한으로 다른 영역 정보를 다시 가린다(TP4XLSP-01 · TP4XLSR-02 · 26 §2 R2-01).
 * 저장 행은 올린 사람(재계획이면 그 시점 올린 사람) 권한으로 만들어졌으므로 묶음을 볼 수 있어도 일치한 다른 영역을 못 보는 조회자에게
 * 영역명 · 엔터티명 · 물리명(참조 문제는 부모 컬럼 · 타입 · 키 이름도)이 새지 않게 params · msg를 응답에서만 다시 만든다(저장 원본은 그대로).
 * - EXISTING_SKIPPED: matches · where(F-1407 · XLSP)
 * - SYSTEM_TABLE_TAKEN · ENTITY_NAME_OTHER_AREA: matches · where(F-1480)
 * - REF_*(다른 영역 부모): 못 보는 영역이면 계획이 그 조회자에게 냈을 문제 = REF_OTHER_UNAVAILABLE 숨김 문구로(F-1480)
 */
import {
  MODEL_DEF_HIDDEN_TXT, modelDefAreaWhere, modelDefHiddenRefWhy, modelDefIssueMsg,
  type IssueRow, type ModelDefIssueCode, type ModelDefIssueParams, type ModelDefSkipMatch,
} from '@neodb/rules';

const SKIP = 'EXISTING_SKIPPED';
/** 조회자 기준으로 다시 볼 문제 코드(이 밖의 코드만 있는 쪽은 열람 영역을 읽지 않는다) */
export const VIEWER_CODES = /^(EXISTING_SKIPPED$|SYSTEM_TABLE_TAKEN$|ENTITY_NAME_OTHER_AREA$|REF_)/;
const AREA_CODES: ReadonlySet<string> = new Set(['SYSTEM_TABLE_TAKEN', 'ENTITY_NAME_OTHER_AREA']);
/**
 * 부모와 상관없는 참조 코드(쌍 불완전 · 어디에도 없는 테이블 — 파일이 적은 이름뿐) — 옛 행이어도 그대로.
 * 그 밖 REF_*(부모 컬럼 · 타입 · 키 이름을 담음)는 matches가 없으면 부모 출처를 판정할 수 없으므로 항상 가린다(TP4XLSR 수정 1).
 * 새 행은 계획이 다른 영역 부모면 matches, 파일 · 대상 부모면 빈 matches를 단다.
 */
const REF_NO_PARENT: ReadonlySet<string> = new Set(['REF_PAIR_INCOMPLETE', 'REF_TABLE_NOT_FOUND']);
const UNAVAILABLE = 'REF_OTHER_UNAVAILABLE';
const HIDDEN_REF_TAIL = modelDefHiddenRefWhy().slice('참조 테이블이 '.length);

const blank = (): ModelDefSkipMatch => ({ areaId: '', area: '', entity: '', table: '', why: '', hidden: true });
/** rules planModelDef의 EXISTING_SKIPPED where 한 조각과 같은 모양 */
const txtOf = (m: ModelDefSkipMatch) => (m.hidden ? MODEL_DEF_HIDDEN_TXT : `${m.area} › ${m.entity}${m.table ? ` ${m.table}` : ''}(${m.why})`);
/** 영역 id가 있고 조회자가 그 영역을 볼 때만 그대로 */
const seen = (m: ModelDefSkipMatch | null | undefined, visible: ReadonlySet<string>): m is ModelDefSkipMatch =>
  !!m && !m.hidden && typeof m.areaId === 'string' && m.areaId !== '' && visible.has(m.areaId);
const rawMatches = (p: Record<string, unknown>) => (Array.isArray(p.matches) ? (p.matches as ModelDefSkipMatch[]) : null);
const mask = (raw: readonly ModelDefSkipMatch[], visible: ReadonlySet<string>) => {
  const ms = raw.map((m) => (seen(m, visible) ? m : blank()));
  const keys = ms.map((m) => JSON.stringify(m));
  return ms.filter((_m, k) => keys.indexOf(keys[k]!) === k);
};
const withParams = (r: IssueRow, code: string, params: Record<string, unknown>): IssueRow =>
  ({ ...r, code, params, msg: modelDefIssueMsg(code as ModelDefIssueCode, params as ModelDefIssueParams) });

/**
 * 조회자에게 보일 문제 행. 바뀔 것이 없으면 같은 객체를 돌려준다.
 * 영역 id 없는 옛 항목 · matches 없는 옛 행은 일치 영역을 확인할 수 없으므로 계획을 다시 맞춰 보지 않고 항상 가린다(TP4XLSP-R101).
 */
export function issueForViewer(r: IssueRow, visible: ReadonlySet<string>): IssueRow {
  if (!r.params) return r;
  if (r.code === SKIP) return skipForViewer(r, r.params, visible);
  if (AREA_CODES.has(r.code)) return areaForViewer(r, r.params, visible);
  if (r.code.startsWith('REF_')) return refForViewer(r, r.params, visible);
  return r;
}

function skipForViewer(r: IssueRow, p: Record<string, unknown>, visible: ReadonlySet<string>): IssueRow {
  const raw = rawMatches(p);
  if (!raw) return p.where === MODEL_DEF_HIDDEN_TXT ? r : withParams(r, SKIP, { ...p, where: MODEL_DEF_HIDDEN_TXT });
  const matches = mask(raw, visible);
  if (JSON.stringify(matches) === JSON.stringify(raw)) return r;
  return withParams(r, SKIP, { ...p, matches, where: [...new Set(matches.map(txtOf))].join(', ') });
}

/** SYSTEM_TABLE_TAKEN · ENTITY_NAME_OTHER_AREA — where = rules modelDefAreaWhere(가린 matches) */
function areaForViewer(r: IssueRow, p: Record<string, unknown>, visible: ReadonlySet<string>): IssueRow {
  const raw = rawMatches(p);
  if (!raw) {
    const where = modelDefAreaWhere([blank()]);
    return p.where === where ? r : withParams(r, r.code, { ...p, where });
  }
  const matches = mask(raw, visible);
  if (JSON.stringify(matches) === JSON.stringify(raw)) return r;
  return withParams(r, r.code, { ...p, matches, where: modelDefAreaWhere(matches) });
}

/**
 * 참조 문제 — 다른 영역 부모(matches 있음)를 조회자가 못 보면 계획이 그 조회자에게 냈을 문제(REF_OTHER_UNAVAILABLE 숨김 문구)로 바꾼다.
 * 부모 이름 · 컬럼 · 타입 · 키 이름(parent · ref · parentType · missing)은 모두 버린다. 파일 · 대상 부모(빈 matches)는 그대로,
 * matches 없는 옛 행(부모 출처 모름)은 이름 없는 숨김 문구로.
 */
function refForViewer(r: IssueRow, p: Record<string, unknown>, visible: ReadonlySet<string>): IssueRow {
  const raw = rawMatches(p);
  const refTable = typeof p.refTable === 'string' && p.refTable ? p.refTable : undefined;
  if (!raw) {
    if (REF_NO_PARENT.has(r.code)) return r;
    if (r.code === UNAVAILABLE && typeof p.why === 'string' && p.why.endsWith(HIDDEN_REF_TAIL)) return r; // 계획 때 이미 숨김
    return withParams(r, UNAVAILABLE, { why: modelDefHiddenRefWhy(refTable), matches: [blank()] });
  }
  if (raw.every((m) => seen(m, visible))) return r;
  const why = modelDefHiddenRefWhy(refTable);
  // 계획 때 이미 숨김으로 만든 행(jsonb는 키 순서를 바꾸므로 값으로 비교)
  if (r.code === UNAVAILABLE && p.why === why && raw.every((m) => m?.hidden === true)) return r;
  return withParams(r, UNAVAILABLE, { why, ...(refTable ? { refTable } : {}), matches: [blank()] });
}
