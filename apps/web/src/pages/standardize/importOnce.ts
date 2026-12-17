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

/** 아직 소비 전이면 소비로 남기고 true — 저장소를 못 쓰면 표시만 한다(true) */
const take = (imp: string): boolean => {
  if (importUsed(imp)) return false;
  markImportUsed(imp);
  return true;
};

/** 저장소 표지로 얻는 중인 다른 탭 — 이 시간보다 오래된 표지는 사라진 탭으로 본다 */
const OWN_STALE_MS = 5000;
/** 표지를 남긴 뒤 다른 탭이 덮어쓰는지 기다리는 시간 */
const OWN_WAIT_MS = 60;

/** 잠금이 없는 브라우저(보안 맥락이 아닌 http 등) — 표지를 남기고 잠시 뒤 그대로면 얻는다(나중에 쓴 탭이 이기고 앞 탭은 진다) */
async function claimByMark(imp: string): Promise<boolean> {
  const s = store();
  if (!s) return true;
  if (importUsed(imp)) return false;
  const k = `${KEY}-own:${imp}`;
  const me = `${Math.random().toString(36).slice(2)}|${Date.now()}`;
  try {
    const cur = s.getItem(k);
    if (cur && Date.now() - Number(cur.split('|')[1]) < OWN_STALE_MS) return false;
    s.setItem(k, me);
  } catch {
    return take(imp);
  }
  await new Promise((r) => setTimeout(r, OWN_WAIT_MS));
  if (s.getItem(k) !== me) return false;
  const ok = take(imp);
  s.removeItem(k);
  return ok;
}

/**
 * 짝이 맞은 요약을 이 탭이 보여도 되나(TP6R06-02) — 응답을 받은 뒤 표시 직전에 탭 사이에서 한 곳만 얻는다.
 * navigator.locks가 있으면 그 잠금 안에서 확인 · 소비, 없으면 저장소 표지로. 얻으면 그 자리에서 소비로 남긴다.
 */
export async function claimImport(imp: string): Promise<boolean> {
  const locks = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { locks?: { request(name: string, fn: () => Promise<boolean>): Promise<boolean> } }).locks;
  if (locks?.request) {
    try {
      return await locks.request(`${KEY}:${imp}`, async () => take(imp));
    } catch {
      /* 잠금 실패 — 표지로 */
    }
  }
  return claimByMark(imp);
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
