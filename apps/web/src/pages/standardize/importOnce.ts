/**
 * 가져오기 요약 띠는 한 번만(목업 standardize.html 118 ~ 123 · F-017) — 짝이 맞은 가져오기 기록은 보여 준 뒤 소비한다.
 * 같은 주소(&imp=)로 다시 열면(새로 고침 · 새 탭) 출처 문구 대신 중립 문구를 보인다. 목업처럼 브라우저 저장소(localStorage)에 소비한 imp를 남긴다.
 */
const KEY = 'neodb-std-imp-used';
const MAX = 50;

const store = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

const usedList = (): string[] => {
  try {
    const v: unknown = JSON.parse(store()?.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** 이 가져오기 요약을 이미 보여 줬나 */
export const importUsed = (imp: string): boolean => usedList().includes(imp);

/** 보여 준 가져오기 요약을 소비한 것으로 남긴다(여러 번 불러도 같음 · 최근 MAX개만) */
export const markImportUsed = (imp: string): void => {
  const s = store();
  if (!s) return;
  const list = usedList().filter((x) => x !== imp);
  list.push(imp);
  try {
    s.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch {
    /* 저장소를 못 쓰면 표시만 하고 넘어간다 */
  }
};
