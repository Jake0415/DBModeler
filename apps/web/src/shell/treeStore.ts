/**
 * 모델 트리 저장 값 · 폭(T-P3-706) — 목업 app.js ST(dbm-tree3-<id>) · UI(dbm-tree-ui-<id>) · dbm-last-area 3018 ~ 3066, 폭 3506 ~ 3527.
 * 모두 사용자마다 이 브라우저에 저장한다. 저장하지 못하면 이번 화면에서만.
 */
import type { Density } from './prefs';

export interface TreeStore {
  /** `<시스템>:<영역>@v<버전>` → 행(nid) → 펼침 */
  tog: Record<string, Record<string, boolean>>;
  /** 사용자가 고른 폭(manual일 때) */
  w: number;
  manual: boolean;
  tab: 'm' | 'd';
  /** 트리 행 간격 — ''이면 표 밀도 설정을 따른다 */
  den: Density | '';
  /** 마지막으로 연 시스템 · 영역 */
  sys: string;
  area: string;
}
const key = (uid: string) => `neodb-tree3-${uid}`;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

export function readTree(uid: string): TreeStore {
  const d: TreeStore = { tog: {}, w: 0, manual: false, tab: 'm', den: '', sys: '', area: '' };
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key(uid)) ?? 'null');
    if (!isObj(v)) return d;
    const tog: TreeStore['tog'] = {};
    if (isObj(v.tog)) for (const [k, t] of Object.entries(v.tog)) if (isObj(t)) tog[k] = Object.fromEntries(Object.entries(t).filter(([, x]) => typeof x === 'boolean')) as Record<string, boolean>;
    return {
      tog,
      w: typeof v.w === 'number' && Number.isFinite(v.w) ? v.w : 0,
      manual: v.manual === true,
      tab: v.tab === 'd' ? 'd' : 'm',
      den: v.den === 'compact' || v.den === 'default' || v.den === 'comfy' ? v.den : '',
      sys: typeof v.sys === 'string' ? v.sys : '',
      area: typeof v.area === 'string' ? v.area : '',
    };
  } catch {
    return d;
  }
}

export function saveTree(uid: string, p: Partial<TreeStore>): void {
  try {
    localStorage.setItem(key(uid), JSON.stringify({ ...readTree(uid), ...p }));
  } catch {
    /* 저장하지 못해도 화면은 바뀐다 */
  }
}

/* ---------- 폭 ---------- */
export const MIN_TREE = 240;
const CANVAS = 760;
/** 기본 폭(목업 TREE_W) — 창 1900 이상 380, 그보다 좁으면 280 */
export const treeBaseW = (win: number): number => (win < 1900 ? 280 : 380);
/** 넓힐 수 있는 끝 — 모델 계열은 캔버스 760을 남기고(열린 오른쪽 패널 빼고), 홈 · 시스템 홈은 400 */
export const maxTreeW = (app: number, panels: number, model: boolean): number => (model ? Math.max(MIN_TREE, app - panels - CANVAS) : 400);
/** 그 폭을 한계 안으로 — 캔버스 760 + 트리 240이 안 들어가면 null(트리가 먼저 접힌다) */
export function fitTree(i: { w: number; app: number; panels: number; model: boolean }): number | null {
  if (i.model && i.app - i.panels - CANVAS < MIN_TREE) return null;
  return Math.round(Math.min(Math.max(i.w, MIN_TREE), maxTreeW(i.app, i.panels, i.model)));
}
