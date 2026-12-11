/**
 * 후보 등록 · 영역 후보 읽기 — 모델 화면 · 표준 맞추기 · 후보 큐가 같이 쓴다(api-client candidates 조각).
 */
import type { ApiClient, CandRegisterItem, CandRegistered, Candidate, CandidatePage, ClientError } from '@neodb/api-client';
import { idemOutcome } from '../../lib/idempotency';
import { actorRefused } from '../../session/actor';
import { failureText } from '../../session/failure';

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

export interface RegisterResult {
  /** 이번 시도에서 등록한 후보 */
  items: CandRegistered['items'];
  /** 이번 시도에서 등록한 발생 위치 수 */
  done: number;
  /** 아직 등록하지 못한 발생 위치 수 */
  left: number;
  /** 첫 실패 — 모두 끝났으면 null */
  failed: { status: number; error: ClientError } | null;
}

/** 앞 요청을 서버가 아직 처리 중(409) — 결과가 확정되지 않았다(표준 맞추기 flow.ts · 체크포인트와 같은 판정) */
const inProgress = (r: { status: number; error: ClientError }): boolean => r.status === 409 && r.error.code === 'CONFLICT_DUPLICATE' && (r.error.detail as { reason?: unknown } | undefined)?.reason === 'idempotency_in_progress';

/**
 * 후보 등록(candidatesRegister) — 묶음마다 멱등 키 하나. 한 묶음이 실패해도 나머지는 보내고(로그인이 끊겼거나 계정이 바뀌었으면 멈춘다),
 * 성공한 것과 실패한 것을 나눠 돌려준다. run()을 다시 부르면 끝난 묶음은 건너뛰고 실패한 묶음만 다시 보낸다 —
 * 결과를 모르는 실패(네트워크 · 5xx · 서버가 같은 키를 처리 중인 409)는 같은 키(두 번 등록되지 않게), 거절이 확정된 실패(그 밖의 4xx)는 새 키로(같은 키면 앞 거절이 그대로 돌아온다).
 */
export function candRegistration(api: ApiClient, items: readonly CandRegisterItem[], newKey: () => string = () => crypto.randomUUID()): { run(): Promise<RegisterResult> } {
  const places = (c: readonly CandRegisterItem[]) => c.reduce((n, x) => n + (x.places?.length ?? 0), 0);
  let chunks = registerChunks(items).map((c) => ({ items: c, key: newKey() }));
  return {
    async run() {
      const out: RegisterResult = { items: [], done: 0, left: 0, failed: null };
      const left: typeof chunks = [];
      let stop = false;
      for (const c of chunks) {
        const r = stop ? null : await api.call('candidatesRegister', { body: { items: c.items }, headers: { 'Idempotency-Key': c.key } });
        if (r?.ok) {
          out.items.push(...r.data.items);
          out.done += places(c.items);
          continue;
        }
        out.left += places(c.items);
        left.push(r && idemOutcome(r) === 'done' && !inProgress(r) ? { ...c, key: newKey() } : c);
        if (!r) continue;
        out.failed ??= { status: r.status, error: r.error };
        if (r.status === 401 || actorRefused(r)) {
          stop = true;
          out.failed = { status: r.status, error: r.error };
        }
      }
      chunks = left;
      return out;
    },
  };
}

/** 실패 알림 — 등록한 수 · 못 한 수 · 이유. 거절(4xx)은 서버 문구를 그대로 보인다 */
export function registerFailText(r: RegisterResult): string {
  const { status, error } = r.failed!;
  const plain = status >= 400 && status < 500 && error.message.split(/\.\s+/).length < 3;
  const text = plain ? `후보를 등록하지 않았습니다 — ${error.message}` : failureText('후보를 등록', error);
  return r.done ? text.replace(/^후보를 등록/, `후보 발생 위치 ${r.done}건을 등록했습니다 — 나머지 ${r.left}건은 등록`) : text;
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
