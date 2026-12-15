/**
 * 엔터티 다른 영역으로 옮기기(T-P5-105 · ERD-06 · 목업 model.html askMove 3427 ~ 3497) — API 호출 · 결과 분류 · 문구.
 * - 계획: modelEntitiesGetMovePlan(대상 목록 · 영향 · baseSeq). 실행: modelEntitiesMove(Idempotency-Key + baseSeq).
 * - 결과 불명(연결 끊김 status 0 · 502 · 503 · 504 · 409 CONFLICT_STATE collab_unavailable)은 **같은 Idempotency-Key로** 다시 보낸다(계약 — 같은 키 재시도 = 같은 결과).
 * - 거절 detail(EntityMoveDeny — reason · side · msg)은 창 안에 그 문구(원본 저장 확인 안 됨 = BH-model-510 문구).
 * - 500 SERVER_INTERNAL · SERVER_AUDIT_FAILED = 대상 쪽 실패 — 서버가 원본을 되돌렸다(계약 X-01 → BH-model-424).
 *   그 밖의 실패(원본 반영 거절 등)는 아무것도 옮기지 않았다(BH-model-423).
 */
import type { ApiClient, ApiResult, EntityMovePlan, EntityMoveResult } from '@neodb/api-client';
import { failureSentence } from '../../../session/failure';

export const MOVE_UNSAVED = '연결이 끊겼거나 서버에 저장되지 않은 편집이 있어 지금은 옮길 수 없습니다 — 서버 저장이 확인된 뒤 옮기세요';
export const MOVE_SRC_FAIL = '이 영역을 저장하지 못해 옮기지 않았습니다 — 새로고침한 뒤 다시 하세요';
export const MOVE_TGT_FAIL = '대상 영역에 저장하지 못해 옮기지 않았습니다 — 이 영역은 원래대로 되돌렸습니다';
export const MOVE_UNKNOWN = '옮겼는지 확인하지 못했습니다 — 새로고침해 두 영역을 확인한 뒤 다시 하세요';
/** 403 FORBIDDEN(원본 · 대상 편집 권한 없음) — detail.msg가 없을 때(TP5105-05) */
export const MOVE_FORBIDDEN = '두 영역 모두 모델 편집 권한이 있어야 옮길 수 있습니다 — 권한이 없어 옮기지 않았습니다';
/** 403 FORBIDDEN_SCOPE(업무 범위 밖 영역) */
export const MOVE_FORBIDDEN_SCOPE = '내 업무 범위 밖의 영역이라 옮기지 않았습니다 — 관리자에게 범위를 요청하세요';
export const MOVE_NO_OTHER = '같은 시스템에 다른 업무 영역이 없습니다 — 시스템 홈에서 영역을 먼저 만듭니다.';

export type MoveOutcome =
  | { kind: 'ok'; data: EntityMoveResult }
  /** 창 안에 이유를 띄우고 [옮기기]를 흐리게 */
  | { kind: 'deny'; msg: string }
  /** 토스트로 알리고 창을 닫는다 */
  | { kind: 'fail'; text: string };

type Fail = Extract<ApiResult<unknown>, { ok: false }>;
const detailOf = (r: Fail): Record<string, unknown> => {
  const d = (r.error as { detail?: unknown }).detail;
  return d && typeof d === 'object' ? (d as Record<string, unknown>) : {};
};

/** 결과를 알 수 없어 같은 키로 다시 보내야 하나 */
export function isUnknown(r: Fail): boolean {
  if (r.status === 0 || r.status === 502 || r.status === 503 || r.status === 504) return true;
  return r.error.code === 'CONFLICT_STATE' && detailOf(r).reason === 'collab_unavailable';
}

/** 옮기기 응답 → 화면 결과(결과 불명은 부르는 쪽이 다시 보낸다) */
export function classifyMove(r: ApiResult<EntityMoveResult>): MoveOutcome {
  if (r.ok) return { kind: 'ok', data: r.data };
  if (isUnknown(r)) return { kind: 'fail', text: MOVE_UNKNOWN };
  const d = detailOf(r);
  if (typeof d.reason === 'string' && typeof d.msg === 'string' && (d.side === 'source' || d.side === 'target')) return { kind: 'deny', msg: d.msg };
  if (r.error.code === 'CONFLICT_STALE_REVISION') return { kind: 'deny', msg: MOVE_UNSAVED };
  // 권한 거절 — 원본 저장 실패가 아니다(TP5105-05)
  if (r.error.code === 'FORBIDDEN_SCOPE') return { kind: 'deny', msg: MOVE_FORBIDDEN_SCOPE };
  if (r.status === 403 || r.error.code === 'FORBIDDEN') return { kind: 'deny', msg: MOVE_FORBIDDEN };
  if (r.status === 500 && (r.error.code === 'SERVER_INTERNAL' || r.error.code === 'SERVER_AUDIT_FAILED')) return { kind: 'fail', text: MOVE_TGT_FAIL };
  if (r.status === 401 || r.error.code.startsWith('SESSION_') || r.error.code === 'AUTH_REQUIRED') return { kind: 'fail', text: failureSentence('옮기지 않았습니다', r.error) };
  return { kind: 'fail', text: MOVE_SRC_FAIL };
}

export interface MoveRun {
  api: ApiClient;
  from: string;
  entityId: string;
  to: string;
  baseSeq: number;
  actor: string;
  /** 한 번 정한 키 — 결과 불명 재시도에 그대로 */
  key: string;
}
/** 다시 보내는 사이 기다림(ms) — 0.5초 · 1.5초 · 3초 */
export const MOVE_RETRY_WAITS: readonly number[] = [500, 1500, 3000];

/** 옮기기 — 결과 불명이면 같은 Idempotency-Key로 몇 번 더 보낸다 */
export async function runMove(m: MoveRun, wait: (ms: number) => Promise<void> = (ms) => new Promise((ok) => setTimeout(ok, ms)), waits: readonly number[] = MOVE_RETRY_WAITS): Promise<MoveOutcome> {
  for (let i = 0; ; i++) {
    const r = await m.api
      .call('modelEntitiesMove', { path: { areaId: m.from, entityId: m.entityId }, body: { to: m.to, baseSeq: m.baseSeq }, headers: { 'Idempotency-Key': m.key, 'X-NeoDB-Actor': m.actor } })
      .catch((): ApiResult<EntityMoveResult> => ({ ok: false, status: 0, error: { code: 'SERVER_INTERNAL', message: '' } as never }));
    if (r.ok || !isUnknown(r) || i >= waits.length) return classifyMove(r);
    await wait(waits[i]!);
  }
}

/** 옮기기 계획(to를 주면 영향 포함) — signal로 중단(창을 닫으면 — TP5105-01) */
export function getMovePlan(api: ApiClient, from: string, entityId: string, to?: string | null, signal?: AbortSignal): Promise<ApiResult<EntityMovePlan>> {
  return api.call('modelEntitiesGetMovePlan', { path: { areaId: from, entityId }, query: to ? { to } : {}, ...(signal ? { signal } : {}) });
}

/** 끝난 토스트(목업 3496) — ‘‘<엔터티>’을(를) <영역>(으)로 옮겼습니다( · 관계 <n>개 끊김)( · <영역>의 참조는 다음 버전에서 갱신)’ */
// 참조 따라감(refsFollowed — 작업 중 영역의 참조가 새 원본으로, 목업 감사 ‘참조 따라감’ 3492)도 알린다(TP5105-03)
export function movedText(name: string, toName: string, r: Pick<EntityMoveResult, 'cut' | 'refsFollowed' | 'refsLater'>): string {
  const followed = r.refsFollowed.map((a) => a.name);
  const later = r.refsLater.map((a) => a.name);
  return `‘${name}’을(를) ${toName}(으)로 옮겼습니다${r.cut ? ` · 관계 ${r.cut}개 끊김` : ''}${followed.length ? ` · ${followed.join(', ')}의 참조는 새 원본을 가리킴` : ''}${later.length ? ` · ${later.join(', ')}의 참조는 다음 버전에서 갱신` : ''}`;
}
