/**
 * 가져오기 요약 띠는 한 번만(목업 standardize.html 118 ~ 123 · F-017) — 짝이 맞은 가져오기 기록은 보여 준 뒤 소비한다.
 * 같은 주소(&imp=)로 다시 열면(새로 고침 · 새 탭) 출처 문구 대신 중립 문구를 보인다. 목업처럼 브라우저 저장소(localStorage)에 소비한 imp를 남긴다.
 */
const KEY = 'neodb-std-imp-used';
const MAX = 50;

const usedList = (): string[] | null => {
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  try {
    const v: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** 이 가져오기 요약을 이미 보여 줬나 — null이면 읽기 실패로 판정할 수 없다 */
export const importUsed = (imp: string): boolean | null => usedList()?.includes(imp) ?? null;

/**
 * 같은 목록을 쓰는 모든 탭의 확인 · 기록 · 재확인을 직렬화한다(D-183). 잠금을 기다리다 떠난 화면은 소비하지 않는다.
 * Web Locks가 없으면 종전처럼 그 자리에서 처리한다 — 동시 진입 때는 중복 표시될 수 있다.
 */
export function claimImport(imp: string, active = () => true): boolean | Promise<boolean> {
  const claim = () => {
    if (!active()) return false;
    const list = usedList();
    if (!list || list.includes(imp) || !markImportUsed(imp, list)) return false;
    // 기록이 끝난 뒤 재확인만 실패한 경우에는 기록한 탭이 표시한다.
    return importUsed(imp) ?? true;
  };
  if (!navigator.locks) return claim();
  return navigator.locks.request(KEY, { mode: 'exclusive' }, claim).catch(() => false);
}

/** 보여 준 가져오기 요약을 소비한 것으로 남긴다(여러 번 불러도 같음 · 최근 MAX개만) */
export const markImportUsed = (imp: string, list = usedList()): boolean => {
  if (!list) return false;
  const next = list.filter((x) => x !== imp);
  next.push(imp);
  try {
    localStorage.setItem(KEY, JSON.stringify(next.slice(-MAX)));
    return true;
  } catch {
    return false;
  }
};
