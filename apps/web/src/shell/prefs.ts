/**
 * 셸 공용 설정(이 브라우저에 저장) — 목업 app.js store 키(dbm-theme · dbm-density · dbm-single-keys · dbm-seen-ver)를 한곳에서.
 * - 한 글자 단축키(V·E·R·M): 저장 키 하나 `neodb-single-keys`(F-675). 예전 결재함 키 `dbm-single-keys`만 있으면 그 값을 이어받고,
 *   옛 키는 결재함이 새 키로 바꿀 때까지 새 키와 같은 값으로 둔다(TP3705-01).
 *   단축키 창(BH-_shell-052) · 모델 캔버스(BH-model-228) · 결재함 한 글자 단축키가 같은 값을 읽는다. 바뀌면 같은 탭에 알린다(useSingleKeys).
 * - 테마: light · dark · system(BH-_shell-042) — 문서 data-theme(tokens.css). system은 OS 설정(prefers-color-scheme)을 따른다.
 * - 표 밀도: compact 32 · default 36 · comfy 44(BH-_shell-077) — 문서 data-density.
 * - 본 제품 버전: 사용자별(제품 정보 창을 열면 기록 — 새 기능 점 · 배지, BH-_shell-040 · 045).
 */
import { useSyncExternalStore } from 'react';

export const SINGLE_KEYS_KEY = 'neodb-single-keys';
const OLD_SINGLE_KEYS = 'dbm-single-keys';
const THEME_KEY = 'neodb-theme';
const DENSITY_KEY = 'neodb-density';
const seenKey = (userId: string) => `neodb-seen-ver-${userId}`;

export type Theme = 'light' | 'dark' | 'system';
export type Density = 'compact' | 'default' | 'comfy';
const THEMES: readonly Theme[] = ['light', 'dark', 'system'];
const DENSITIES: readonly Density[] = ['compact', 'default', 'comfy'];

function get(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function set(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* 저장이 막힌 브라우저 — 이번 화면에서만 */
  }
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

/**
 * 한 글자 단축키 사용(기본 켬). 새 키가 없으면 옛 키 값을 이어받는다.
 * 옛 키는 지우지 않고 새 키와 같은 값으로 둔다 — 결재함(apprRules singleKeysOn, T-P3-018)이 아직 옛 키를 읽는다(TP3705-01 · D-094 덧붙임 1).
 * 018이 새 키로 읽기를 바꾸면 옛 키 맞추기를 지운다.
 */
export function readSingleKeys(): boolean {
  const old = get(OLD_SINGLE_KEYS);
  let v = get(SINGLE_KEYS_KEY);
  if (v === null && old !== null) {
    v = old === '0' ? '0' : '1';
    set(SINGLE_KEYS_KEY, v);
  }
  if (v !== null && old !== v) set(OLD_SINGLE_KEYS, v);
  return v !== '0';
}

export function saveSingleKeys(on: boolean): void {
  const v = on ? '1' : '0';
  set(SINGLE_KEYS_KEY, v);
  set(OLD_SINGLE_KEYS, v);
  emit();
}

function subscribe(f: () => void): () => void {
  listeners.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === SINGLE_KEYS_KEY || e.key === THEME_KEY || e.key === DENSITY_KEY || e.key.startsWith('neodb-seen-ver-')) f();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(f);
    window.removeEventListener('storage', onStorage);
  };
}

/** 한 글자 단축키 사용 — 단축키 창 · 다른 탭에서 바꾸면 따라간다 */
export function useSingleKeys(): boolean {
  return useSyncExternalStore(subscribe, readSingleKeys, () => true);
}

export function readTheme(): Theme {
  const v = get(THEME_KEY);
  return THEMES.includes(v as Theme) ? (v as Theme) : 'light';
}
export function saveTheme(t: Theme): void {
  set(THEME_KEY, t);
  emit();
}
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme, () => 'light' as Theme);
}

const prefersDark = (): boolean => {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
};

/** 문서에 테마를 단다 — system은 OS 설정 */
export function applyTheme(t: Theme): void {
  document.documentElement.dataset.theme = t === 'system' ? (prefersDark() ? 'dark' : 'light') : t;
}

export function readDensity(): Density {
  const v = get(DENSITY_KEY);
  return DENSITIES.includes(v as Density) ? (v as Density) : 'default';
}
export function saveDensity(d: Density): void {
  set(DENSITY_KEY, d);
  emit();
}
export function useDensity(): Density {
  return useSyncExternalStore(subscribe, readDensity, () => 'default' as Density);
}
export function applyDensity(d: Density): void {
  document.documentElement.dataset.density = d;
}

/** 시작 화면(로그인 뒤 첫 화면 — 마이페이지 › 환경, 목업 dbm-start ‘홈 · 결재함 · 최근 업무 영역’). 이 브라우저에 저장, 다음 로그인부터 */
export type StartScreen = 'home' | 'approvals' | 'recent';
const START_KEY = 'neodb-start';
const STARTS: readonly StartScreen[] = ['home', 'approvals', 'recent'];
export const START_NAME: Readonly<Record<StartScreen, string>> = { home: '홈', approvals: '결재함', recent: '최근 업무 영역' };
export function readStart(): StartScreen {
  const v = get(START_KEY);
  return STARTS.includes(v as StartScreen) ? (v as StartScreen) : 'home';
}
export function saveStart(s: StartScreen): void {
  set(START_KEY, s);
}

export function readSeenVersion(userId: string): string {
  return get(seenKey(userId)) ?? '';
}
export function saveSeenVersion(userId: string, version: string): void {
  set(seenKey(userId), version);
  emit();
}
/** 이 사용자가 본 제품 버전 */
export function useSeenVersion(userId: string): string {
  return useSyncExternalStore(subscribe, () => readSeenVersion(userId), () => '');
}
