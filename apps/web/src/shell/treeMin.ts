/**
 * 왼쪽 모델 트리 접힘 — 저장된 사용자 선택이 우선, 없으면 화면 · 역할 · 폭으로 정한 기본값.
 * - 사용자 선택: [«] · [»] · Ctrl+B로 바꿀 때만 사용자별로 저장(목업 dbm-tree-min-<id>). 기본값은 저장하지 않는다
 * - 기본값(defaultTreeMin): 홈은 model.edit를 못 하는 사용자면 접힘(home.html 63줄 E8),
 *   모델 화면은 1920보다 좁고 주소에 tree= 가 없으면 접힘(app.js 3550 · 3551). 그 밖은 펼침
 */
import { useCallback, useEffect, useState } from 'react';

const storeKey = (userId: string) => `neodb-tree-min-${userId}`;

/** 저장된 사용자 선택 — 없으면(또는 못 읽으면) null */
function readStored(userId: string): boolean | null {
  try {
    const v = localStorage.getItem(storeKey(userId));
    return v === null || v === '' ? null : v === '1';
  } catch {
    return null;
  }
}

export interface TreeDefaultInput {
  /** 화면의 목업 파일(screens.ts) — home.html · model.html … */
  mockup: string;
  /** canUser(…, 'model.edit') — 대상 없이 */
  canEditModel: boolean;
  /** 주소에 tree= 가 있나(목업 qs.has('tree')) */
  treeParam: boolean;
  /** 화면 폭(px) — viewportWidth() */
  width: number;
}

/** 저장된 선택이 없을 때의 접힘 — 목업 home.html 63줄 · app.js 3551 */
export function defaultTreeMin(i: TreeDefaultInput): boolean {
  if (i.mockup === 'home.html') return !i.canEditModel;
  if (i.mockup === 'model.html') return !i.treeParam && i.width < 1920;
  return false;
}

/** 목업 Math.min(innerWidth, app.clientWidth || innerWidth) — #app이 그려지기 전이라 문서 폭으로 */
export function viewportWidth(): number {
  return Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth);
}

/**
 * 접힘 상태 + Ctrl+B(트리가 있는 화면에서만, 입력 칸 제외 — app.js 3479).
 * fallback = 저장된 선택이 없을 때의 값(defaultTreeMin). 바꾸면 그때부터 사용자 선택으로 저장한다.
 */
/** auto = 자리가 없어 저절로 접힘(기억하지 않음 — BH-_shell-110). 저장된 선택보다 앞선다 */
export function useTreeMin(userId: string, active: boolean, fallback: boolean, auto = false, onUser?: () => void): [boolean, (v: boolean) => void] {
  // 저장값은 사용자마다 — 같은 셸에서 사용자가 바뀌면(로그아웃 뒤 다른 계정) 그 사용자의 값을 다시 읽는다(F-159)
  const [cur, setCur] = useState(() => ({ userId, stored: readStored(userId) }));
  let stored = cur.stored;
  if (cur.userId !== userId) {
    stored = readStored(userId);
    setCur({ userId, stored });
  }
  const min = auto || (stored ?? fallback);
  const setMin = useCallback(
    (v: boolean) => {
      setCur({ userId, stored: v });
      onUser?.();
      try {
        localStorage.setItem(storeKey(userId), v ? '1' : '0');
      } catch {
        /* 저장 못 해도 화면은 바뀐다 */
      }
    },
    [userId, onUser],
  );
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'b') return;
      const t = e.target as Element | null;
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      setMin(!min);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, min, setMin]);
  return [min, setMin];
}
