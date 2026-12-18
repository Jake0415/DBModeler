/**
 * 가져오기 요약 띠는 한 번만(목업 standardize.html 118 ~ 123 · F-017) — 짝이 맞은 가져오기 기록은 보여 준 뒤 소비한다.
 * 같은 주소(&imp=)로 다시 열면(새로 고침 · 새 탭) 출처 문구 대신 중립 문구를 보인다. 목업처럼 브라우저 저장소(localStorage)에 소비한 imp를 남긴다.
 * 기록은 importId별 소비 시각이다 — 보관 기간(KEEP_MS) 안의 기록은 개수와 상관없이 지우지 않고, 정리는 기간이 지난 것만(F-1774).
 */
const KEY = 'neodb-std-imp-used';
/** 소비 기록 보관 기간 — 이 기간 안의 이전 링크는 요약을 다시 띄우지 않는다 */
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

type Used = Record<string, number>;

/** 가져오기 ID 정규화 — API(std-align-input.ts)처럼 소문자. 조회 · 소비 판정 · 기록이 모두 이 값을 쓴다(F-1775) */
export const normImportId = (imp: string): string => imp.toLowerCase();

const usedMap = (): Used | null => {
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  let v: unknown;
  try {
    v = JSON.parse(raw ?? '{}');
  } catch {
    return {};
  }
  const now = Date.now();
  // 저장값의 키를 그대로 쓰므로 원형 없는 객체에 담는다(__proto__ 같은 키)
  const out: Used = Object.create(null) as Used;
  // 이전 형식(소비한 ID 배열 — 시각 없음)은 지금 소비한 것으로 읽는다
  if (Array.isArray(v)) {
    for (const x of v) if (typeof x === 'string') out[normImportId(x)] = now;
    return out;
  }
  if (!v || typeof v !== 'object') return {};
  for (const [k, at] of Object.entries(v)) {
    if (typeof at === 'number' && Number.isFinite(at) && now - at < KEEP_MS) out[normImportId(k)] = at;
  }
  return out;
};

const has = (m: Used, imp: string) => Object.prototype.hasOwnProperty.call(m, normImportId(imp));

/** 이 가져오기 요약을 이미 보여 줬나 — null이면 읽기 실패로 판정할 수 없다 */
export const importUsed = (imp: string): boolean | null => {
  const m = usedMap();
  return m ? has(m, imp) : null;
};

/**
 * 같은 목록을 쓰는 모든 탭의 확인 · 기록 · 재확인을 직렬화한다(D-183). 잠금을 기다리다 떠난 화면은 소비하지 않는다.
 * Web Locks가 없으면 종전처럼 그 자리에서 처리한다 — 동시 진입 때는 중복 표시될 수 있다.
 */
export function claimImport(imp: string, active = () => true): boolean | Promise<boolean> {
  const claim = () => {
    if (!active()) return false;
    const m = usedMap();
    if (!m || has(m, imp) || !markImportUsed(imp, m)) return false;
    // 기록이 끝난 뒤 재확인만 실패한 경우에는 기록한 탭이 표시한다.
    return importUsed(imp) ?? true;
  };
  if (!navigator.locks) return claim();
  return navigator.locks.request(KEY, { mode: 'exclusive' }, claim).catch(() => false);
}

/** 보여 준 가져오기 요약을 소비한 것으로 남긴다(여러 번 불러도 같음 · 기간 지난 기록은 읽을 때 빠져 함께 정리된다) */
export const markImportUsed = (imp: string, m = usedMap()): boolean => {
  if (!m) return false;
  const next: Used = { ...m, [normImportId(imp)]: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
};
