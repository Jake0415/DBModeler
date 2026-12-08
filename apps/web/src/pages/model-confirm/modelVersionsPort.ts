/**
 * 모델 버전 · 확정 신청 · 스냅샷 API 포트(조각 model-versions.openapi.json의 operation 4개 — T-P2-603w: 602 생성물로 바꿈, D-042 ① 임시 손 타입 정리).
 * 형은 모두 @neodb/api-client 생성물(src/generated)이고 호출은 api.call(operationId) — 메서드 · 주소 · 오류 좁히기는 계약(OPERATIONS)에서.
 * 회수는 생성물 api.call('approvalsWithdraw')(WithdrawDialog).
 */
import type { ApiClient, ApiResult, ClientError, ModelSubmitRequest, ModelSubmitResult, ModelSnapshot, ModelVersionList, SnapshotItemPage } from '@neodb/api-client';
import type { ModelCheckItem } from '@neodb/domain';

export type { ModelFreeze, ModelSnapshot, ModelVersionList, ModelVersionSummary, SnapshotItemChange, SnapshotItemPage, SnapshotItemRow } from '@neodb/api-client';

/** 포트 결과 — ApiResult와 같되 etag는 선택(시험 · 부르는 쪽이 etag를 쓰지 않음) */
export type PortResult<T> = { ok: true; status: number; data: T; etag?: string | null } | Extract<ApiResult<T>, { ok: false }>;

/** modelVersionsList — GET /api/v1/areas/{areaId}/versions(model.view) */
export function listVersions(api: ApiClient, areaId: string): Promise<PortResult<ModelVersionList>> {
  return api.call('modelVersionsList', { path: { areaId } });
}

/** modelVersionsSubmit — POST …/versions/{ver}/submit(model.submit · Idempotency-Key) → 201 ModelSubmitResult */
export function submitVersion(api: ApiClient, areaId: string, ver: number, body: ModelSubmitRequest, idempotencyKey: string): Promise<PortResult<ModelSubmitResult>> {
  return api.call('modelVersionsSubmit', { path: { areaId, ver }, body, headers: { 'Idempotency-Key': idempotencyKey } });
}

/** modelVersionsGetSnapshot — snapshotId 우선, hash만이면 결재 중 > 확정 > 최근, 둘 다 없으면 그 버전의 지금 사본 */
export function getSnapshot(api: ApiClient, areaId: string, ver: number, pick: { snapshotId?: string | null; hash?: string | null } = {}): Promise<PortResult<ModelSnapshot>> {
  const query: { snapshotId?: string; hash?: string } = {};
  if (pick.snapshotId) query.snapshotId = pick.snapshotId;
  if (pick.hash) query.hash = pick.hash;
  return api.call('modelVersionsGetSnapshot', { path: { areaId, ver }, query });
}

/** approvalsListSnapshotItems — 못 보면 404 */
export function listSnapshotItems(api: ApiClient, docId: string, o: { q?: string; changed?: boolean; cursor?: string | null; limit?: number } = {}): Promise<PortResult<SnapshotItemPage>> {
  const query: { q?: string; changed?: boolean; cursor?: string; limit?: number } = {};
  if (o.q) query.q = o.q;
  if (o.changed) query.changed = true;
  if (o.cursor) query.cursor = o.cursor;
  if (o.limit) query.limit = o.limit;
  return api.call('approvalsListSnapshotItems', { path: { docId }, query });
}

/** 422 VALIDATION_MODEL_CHECK의 항목(서버 결과가 기준) — 모양이 틀리면 빈 목록, 다른 오류면 null */
export function checkItemsOf(e: ClientError): ModelCheckItem[] | null {
  if (e.code !== 'VALIDATION_MODEL_CHECK') return null;
  const items = (e.detail as { items?: unknown } | undefined)?.items;
  return Array.isArray(items) ? (items as ModelCheckItem[]) : [];
}
