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

/**
 * 짝이 맞은 요약을 이 탭이 보여도 되나(TP6R06-02 · RR1-01 · RR1-02) — 띠를 그리는 그 자리에서 확인하고 소비한다.
 * 목업처럼 읽기 · 지우기를 한 번에(동기) 해 기다리는 틈이 없다 — 얻는 도중 화면을 떠나 소비만 되고 아무 탭도 못 보이는 경로가 없다.
 * 공유 저장소에 소비를 남긴 것이 확인될 때만 얻는다 — 저장소를 못 쓰면(없음 · 거부 · 가득) 어느 탭도 얻지 못하고 중립 문구(목업: 기록이 없으면 중립).
 */
export function claimImport(imp: string): boolean {
  if (importUsed(imp)) return false;
  markImportUsed(imp);
  // 다시 읽어 남은 것을 확인 — 저장소가 없거나 읽기 · 쓰기가 실패했으면 false
  return importUsed(imp);
}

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
