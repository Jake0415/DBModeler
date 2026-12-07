// 602 생성물 대기 — D-042
/**
 * 모델 버전 · 확정 신청 · 스냅샷 API 포트(조각 model-versions.openapi.json의 operation 4개 + 회수).
 * T-P2-602(BE)가 아직 없어 main 생성물(src/generated)에 이 operation들이 없다 — 조정자 결정 D-042 ①(D-041과 같은 방식):
 * 응답 형은 @neodb/domain model-snapshot.ts 형을 먼저 쓰고, domain에 없는 것만 조각 스키마 이름 그대로 최소로 손으로 둔다(임시 예외).
 * 602 병합 뒤 생성물 타입 · api.call(operationId)로 바꾼다(604 전 FE 소작업).
 * 계약에 없는 칸(D-042 ②)은 선택 칸 — 있으면 화면이 그리고 없으면 숨김 · ‘—’.
 * 호출은 api-client의 request(같은 오류 좁히기 · 같은 헤더)로만. 회수는 생성물이 있어 api.call('approvalsWithdraw')로.
 */
import type { ApiClient, ApprovalDetail, ClientError } from '@neodb/api-client';
import type { ModelCheckItem, ModelFreezeState, ModelSnapshotKind, ModelSnapshotMeta, ModelSubmitRequest, ModelSubmitResult } from '@neodb/domain';
import type { ModelVersion } from '@neodb/api-client';

/* ---------- 손 타입(조각 스키마 이름 그대로 — 602 생성물로 바꿀 곳) ---------- */

/** ModelFreeze — 고정 중 정보(해시는 내보내지 않음) */
export interface ModelFreeze {
  state: ModelFreezeState;
  seq: number;
  at: string;
  by: string;
  expiresAt: string;
}

/** ModelVersionSummary — snapshot은 review인데 신청자 · 결재선이 아니면 null, docId는 볼 수 없으면 null */
export interface ModelVersionSummary {
  ver: number;
  state: ModelVersion['state'];
  baseVer: number | null;
  rev: number;
  freeze: ModelFreeze | null;
  snapshot: ModelSnapshotMeta | null;
  docId: string | null;
}

/** ModelVersionList — items는 ver 내림차순 */
export interface ModelVersionList {
  items: ModelVersionSummary[];
  latestConfirmed: number | null;
}

/** ModelSnapshot — body = model-doc Snapshot(schemaVer · meta · entities · relations · views · memos) */
export interface ModelSnapshot {
  meta: ModelSnapshotMeta;
  kind: ModelSnapshotKind;
  docId: string | null;
  body: Record<string, unknown>;
}

/** SnapshotItemChange — 비교 기준(신청 때 기록한 직전 확정본) 대비 */
export type SnapshotItemChange = 'add' | 'change' | 'del' | 'same';

/** SnapshotItemRow — [제출 사본 항목] 한 줄 */
export interface SnapshotItemRow {
  entityId: string;
  entity: string;
  table: string;
  attrId: string;
  attr: string;
  column: string;
  type: string | null;
  len: number | null;
  scale: number | null;
  desc: string;
  change: SnapshotItemChange;
}

/** SnapshotItemPage */
export interface SnapshotItemPage {
  items: SnapshotItemRow[];
  nextCursor: string | null;
  total: number;
  snapshotHash: string;
  baseVer: number | null;
  baseHash: string | null;
}

/* ---------- 계약에 없는 칸(선택 — D-042 ②, 보고 → 조정자가 계약 작업으로) ---------- */

/** 모델 결재 문서(ApprovalSummary/Detail)에 있으면 쓰는 칸 — 지금 계약에는 없다 */
export interface ModelDocExtra {
  /** 신청 버전 */
  ver?: number;
  snapshotId?: string;
  /** sha256: 접두 꼴 */
  snapshotHash?: string;
  /** 이전 판(legacy) 사본 — 제출 사본 없음 */
  snapshotLegacy?: boolean;
  /** 신청 시점 모델 검증(BH-approvals-086) */
  check?: { block: number; warn: number; rulesVer: number | null };
  /** 신청 시점 준수율 · 미준수 · 예외 목록(BH-approvals-076) */
  rate?: number;
  bad?: number;
  exList?: Array<{ at: string; item: string; why: string }>;
}
export const modelDocExtra = (d: ApprovalDetail): ModelDocExtra => d as unknown as ModelDocExtra;

/* ---------- 호출 ---------- */

export type PortResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: ClientError };
const wrap = <T>(r: Awaited<ReturnType<ApiClient['request']>>): PortResult<T> => (r.ok ? { ok: true, status: r.status, data: r.data as T } : r);

/** modelVersionsList — GET /api/v1/areas/{areaId}/versions(model.view) */
export async function listVersions(api: ApiClient, areaId: string): Promise<PortResult<ModelVersionList>> {
  return wrap<ModelVersionList>(await api.request('GET', '/api/v1/areas/{areaId}/versions', { path: { areaId } }));
}

/** modelVersionsSubmit — POST …/versions/{ver}/submit(model.submit · Idempotency-Key) */
export async function submitVersion(api: ApiClient, areaId: string, ver: number, body: ModelSubmitRequest, idempotencyKey: string, signal?: AbortSignal): Promise<PortResult<ModelSubmitResult>> {
  return wrap<ModelSubmitResult>(await api.request('POST', '/api/v1/areas/{areaId}/versions/{ver}/submit', { path: { areaId, ver }, body, idempotencyKey, ...(signal ? { signal } : {}) }));
}

/** modelVersionsGetSnapshot — snapshotId 우선, hash만이면 결재 중 > 확정 > 최근, 둘 다 없으면 그 버전의 지금 사본 */
export async function getSnapshot(api: ApiClient, areaId: string, ver: number, pick: { snapshotId?: string | null; hash?: string | null } = {}): Promise<PortResult<ModelSnapshot>> {
  const query: Record<string, string> = {};
  if (pick.snapshotId) query.snapshotId = pick.snapshotId;
  if (pick.hash) query.hash = pick.hash;
  return wrap<ModelSnapshot>(await api.request('GET', '/api/v1/areas/{areaId}/versions/{ver}/snapshot', { path: { areaId, ver }, query }));
}

/** approvalsListSnapshotItems — 못 보면 404 */
export async function listSnapshotItems(api: ApiClient, docId: string, o: { q?: string; changed?: boolean; cursor?: string | null; limit?: number } = {}): Promise<PortResult<SnapshotItemPage>> {
  const query: Record<string, string | number | boolean> = {};
  if (o.q) query.q = o.q;
  if (o.changed) query.changed = true;
  if (o.cursor) query.cursor = o.cursor;
  if (o.limit) query.limit = o.limit;
  return wrap<SnapshotItemPage>(await api.request('GET', '/api/v1/approvals/{docId}/snapshot/items', { path: { docId }, query }));
}

/** 422 VALIDATION_MODEL_CHECK의 항목(서버 결과가 기준) — 모양이 틀리면 null */
export function checkItemsOf(e: ClientError): ModelCheckItem[] | null {
  if (e.code !== 'VALIDATION_MODEL_CHECK') return null;
  const items = (e.detail as { items?: unknown } | undefined)?.items;
  return Array.isArray(items) ? (items as ModelCheckItem[]) : [];
}
