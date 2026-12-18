// 영역 상태 바뀜 알림 경로(T-P6-407 · D-194 ②) — POST {COLLAB_RPC_PREFIX}/area-docs/state · 본문 { areaId } · 응답 200 { docs: 다시 판정한 열린 문서 수 }.
// api가 영역 사용 중지 · 다시 사용 · 삭제 · 되살리기 · 영구 삭제를 커밋한 뒤 보낸다. 본문은 알림일 뿐 — 그 영역의 열린 문서마다
// 영역 행을 DB로 다시 읽어(Store.readAreaState) 조회 전용을 켜거나 끄고, 바뀐 연결에 state 알림을 보낸다(DocCtl.applyAreaState).
// 알림이 오지 않아도 쓰기 메시지마다 같은 확인을 한다(server.ts beforeHandleMessage — 안전망).
// 경로 · 형식은 api(area-doc.port.ts AREA_STATE_PATH)와 같다 — 같음은 시험이 본다(packages에 두지 않은 이유: worktree가 main packages 빌드를 읽음 — T-P6-407 보고).
import { COLLAB_RPC_PREFIX } from '@neodb/domain';
import type { DocCtl } from './doc-ctl.js';
import type { RpcReply, RpcRoute } from './rpc/server.js';
import type { Store } from './store.js';

export const AREA_STATE_PATH = `${COLLAB_RPC_PREFIX}/area-docs/state`;
export interface AreaStateRequest { areaId: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 본문 = { areaId: uuid } 하나만. 다르면 null */
export function parseAreaStateRequest(v: unknown): AreaStateRequest | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== 'areaId') || typeof o.areaId !== 'string' || !UUID.test(o.areaId)) return null;
  return { areaId: o.areaId };
}

/**
 * 저장 트랜잭션이 잠근 영역 행이 사용 중지 · 삭제 · 영구 삭제였다(TP6407-01 — Store.saveBatch). 아무 행도 넣지 않고 되돌렸다(커밋 안 됨 · ACK 없음).
 * state = 잠근 행의 값(행 없음 = null) — DocCtl이 그 값으로 다시 판정한다
 */
export class AreaClosedError extends Error {
  constructor(readonly state: { off: boolean; deleted: boolean } | null) {
    super(`영역이 ${state === null ? '영구 삭제' : state.deleted ? '삭제' : '사용 중지'}되어 저장을 거절함`);
    this.name = 'AreaClosedError';
  }
}

export interface AreaStateDeps {
  ctls: ReadonlyMap<string, DocCtl>;
  store: Pick<Store, 'readAreaState'>;
  log?: (m: string) => void;
}

/** 그 영역의 열린 문서들을 DB 영역 행으로 다시 판정한다 — 다시 판정한 문서 수 */
export async function refreshAreaDocs(deps: AreaStateDeps, areaId: string): Promise<number> {
  const id = areaId.toLowerCase();
  const docs = [...deps.ctls.values()].filter((c) => c.areaId.toLowerCase() === id && !c.dead);
  if (docs.length === 0) return 0;
  const s = await deps.store.readAreaState(areaId);
  for (const ctl of docs) ctl.applyAreaState(s);
  return docs.length;
}

export async function runAreaState(deps: AreaStateDeps, body: unknown): Promise<RpcReply> {
  const r = parseAreaStateRequest(body);
  if (!r) return { status: 400, body: { code: 'bad_request', message: '영역 상태 알림 형식이 계약({ areaId })과 다릅니다' } };
  try {
    return { status: 200, body: { docs: await refreshAreaDocs(deps, r.areaId) } };
  } catch (e) {
    deps.log?.(`[collab] 영역 상태 다시 읽기 실패 ${r.areaId} — ${(e as Error).message}`);
    return { status: 503, body: { code: 'unavailable', message: '영역 상태를 읽을 수 없음' } };
  }
}

export function areaStateRoute(deps: AreaStateDeps): RpcRoute {
  return {
    match: (path) => (path === AREA_STATE_PATH ? {} : null),
    maxBytes: 4 * 1024,
    handle: async ({ body }) => runAreaState(deps, body),
  };
}
