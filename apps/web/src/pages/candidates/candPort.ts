/**
 * 후보 등록 · 영역 후보 읽기 — 모델 화면 · 표준 맞추기 · 후보 큐가 같이 쓴다(api-client candidates 조각).
 */
import type { ApiClient, CandRegisterItem, CandRegistered, Candidate, CandidatePage, ClientError } from '@neodb/api-client';

export const CAND_KEY = ['candidates'] as const;
export const areaCandKey = (uid: string, areaId: string) => [...CAND_KEY, 'area', uid, areaId] as const;

/** 계약 한도 — 한 요청 항목 100건 · 항목 하나의 발생 위치 200곳 */
export const MAX_ITEMS = 100;
export const MAX_PLACES = 200;

/** 한도에 맞춰 나눈 요청 묶음 — 같은 이름의 위치가 많으면 항목을 나눈다(서버가 같은 후보에 더한다) */
export function registerChunks(items: readonly CandRegisterItem[]): CandRegisterItem[][] {
  const flat = items.flatMap((x): CandRegisterItem[] => {
    const ps = x.places ?? [];
    if (ps.length <= MAX_PLACES) return [x];
    const out: CandRegisterItem[] = [];
    for (let i = 0; i < ps.length; i += MAX_PLACES) out.push({ ...x, places: ps.slice(i, i + MAX_PLACES) });
    return out;
  });
  const out: CandRegisterItem[][] = [];
  for (let i = 0; i < flat.length; i += MAX_ITEMS) out.push(flat.slice(i, i + MAX_ITEMS));
  return out;
}

export type RegisterResult = { ok: true; items: CandRegistered['items'] } | { ok: false; status: number; error: ClientError };

/**
 * 후보 등록(candidatesRegister) 한 번의 시도 — 묶음마다 멱등 키 하나를 정해 두고, 실패 뒤 run()을 다시 부르면 끝난 묶음은 건너뛰고
 * 같은 키 · 같은 본문으로 이어서 보낸다(결과를 모르는 실패를 다시 보내도 두 번 등록되지 않는다).
 */
export function candRegistration(api: ApiClient, items: readonly CandRegisterItem[], newKey: () => string = () => crypto.randomUUID()): { run(): Promise<RegisterResult> } {
  const chunks = registerChunks(items).map((c) => ({ items: c, key: newKey(), done: null as CandRegistered['items'] | null }));
  return {
    async run() {
      for (const c of chunks) {
        if (c.done) continue;
        const r = await api.call('candidatesRegister', { body: { items: c.items }, headers: { 'Idempotency-Key': c.key } });
        if (!r.ok) return { ok: false, status: r.status, error: r.error };
        c.done = r.data.items;
      }
      return { ok: true, items: chunks.flatMap((c) => c.done ?? []) };
    },
  };
}

/** 이 영역에서 나온 후보 전부(상태 구분 없이 · here 포함)와 상태별 수. 읽지 못하면 null */
export async function areaCands(api: ApiClient, areaId: string, signal?: AbortSignal): Promise<{ items: Candidate[]; counts: CandidatePage['counts'] } | null> {
  const items: Candidate[] = [];
  let counts: CandidatePage['counts'] | null = null;
  let cursor: string | null = null;
  do {
    const r: Awaited<ReturnType<typeof page>> = await page(api, areaId, cursor, signal);
    if (!r.ok) return null;
    items.push(...r.data.items);
    counts ??= r.data.counts;
    cursor = r.data.nextCursor;
  } while (cursor);
  return { items, counts };
}
const page = (api: ApiClient, area: string, cursor: string | null, signal?: AbortSignal) =>
  api.call('candidatesList', { query: { area, state: 'all', limit: 200, ...(cursor ? { cursor } : {}) }, ...(signal ? { signal } : {}) });
