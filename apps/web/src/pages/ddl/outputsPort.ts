/**
 * outputs API 포트 — DDL 미리보기 · 출력 전 점검(게이트 B) · 내려받기 · 준수율 · 산출물 만들기 · 최근 산출물(operation 8개).
 * 응답 형은 api-client 생성물(T-P2-702가 내보낸 OpenAPI) 그대로, JSON 호출은 api.call(operationId)로만(F-433).
 * 파일 내려받기(outputsDownloadDdl · exportsDownloadFile)는 응답 헤더(Content-Disposition)와 이진 본문이 필요해 같은 출처 fetch로 —
 * 실패 본문은 api-client와 같은 오류 좁히기(toApiError).
 * 오류 detail은 계약이 unknown이라 여기서 좁힌다(702 실제 꼴): 403 FORBIDDEN { reason: 'snapshot', step? } · 409 CONFLICT_STATE { reason, step? } |
 * { status } · 409 CONFLICT_STALE_REVISION { kind, snapshotHash } · 409 CONFLICT_GATE_BLOCKED { block } · 400 VALIDATION_REQUIRED_INPUT(field reason) { piiCount }.
 */
import { currentActor, watchActorFetch } from '../../session/actor';
import {
  actorHeaders,
  toApiError,
  type ApiClient,
  type ApiResult,
  type ClientError,
  type Compliance,
  type DdlDownloadRequest,
  type DdlGateView,
  type DdlView,
  type Export,
  type ExportCreate,
  type ExportPage,
  type OutputsGetDdlData,
} from '@neodb/api-client';
import { apiError, type ApiError, type DdlBasisKind, type DdlPreset, type DdlScope } from '@neodb/domain';

export type { Compliance, ComplianceEntity, DdlBasis, DdlGateView, DdlProvenance, DdlTable, DdlView, Export, ExportPage, GateB, GateBFinding } from '@neodb/api-client';
/** 최근 산출물 한 행 — 생성물 Export */
export type ExportItem = Export;

/** 기준 고르기 — 비우면 서버가 최신 확정본(BH-ddl-032) */
export interface BasisQuery {
  basis?: DdlBasisKind;
  ver?: number;
  snap?: string;
}

export interface DdlOptions {
  preset: DdlPreset;
  scope: DdlScope;
  tables: readonly string[];
  comments: boolean;
  fk: boolean;
}

export type PortResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: ClientError };

/** 내려받은 파일 — 이름은 Content-Disposition(없으면 대신 쓸 이름) */
export type FileResult = { ok: true; status: number; blob: Blob; fileName: string } | { ok: false; status: number; error: ClientError };

const enc = encodeURIComponent;

/** DDL 쿼리 — 경로 기준 + 범위 · 옵션. tables는 선택한 테이블일 때만 쉼표로 */
export function ddlQuery(b: BasisQuery, o: DdlOptions): NonNullable<OutputsGetDdlData['query']> {
  return {
    basis: b.basis,
    ver: b.ver,
    snap: b.snap,
    preset: o.preset,
    scope: o.scope,
    tables: o.scope === 'pick' ? o.tables.join(',') : undefined,
    comments: o.comments,
    fk: o.preset === 'create' ? o.fk : false,
  };
}

const wrap = <T>(r: ApiResult<T>): PortResult<T> => (r.ok ? { ok: true, status: r.status, data: r.data } : r);
const sig = (signal?: AbortSignal) => (signal ? { signal } : {});

export async function getDdl(api: ApiClient, areaId: string, b: BasisQuery, o: DdlOptions, signal?: AbortSignal): Promise<PortResult<DdlView>> {
  return wrap(await api.call('outputsGetDdl', { path: { areaId }, query: ddlQuery(b, o), ...sig(signal) }));
}

export async function getDdlGate(api: ApiClient, areaId: string, b: BasisQuery, o: DdlOptions, signal?: AbortSignal): Promise<PortResult<DdlGateView>> {
  return wrap(await api.call('outputsGetDdlGate', { path: { areaId }, query: ddlQuery(b, o), ...sig(signal) }));
}

export async function getCompliance(api: ApiClient, areaId: string, b: BasisQuery, signal?: AbortSignal): Promise<PortResult<Compliance>> {
  return wrap(await api.call('outputsGetCompliance', { path: { areaId }, query: { basis: b.basis, ver: b.ver, snap: b.snap }, ...sig(signal) }));
}

export async function createExport(api: ApiClient, areaId: string, body: ExportCreate, idempotencyKey: string): Promise<PortResult<Export>> {
  return wrap(await api.call('exportsCreate', { path: { areaId }, body, headers: { 'Idempotency-Key': idempotencyKey } }));
}

export async function listExports(api: ApiClient, areaId: string, signal?: AbortSignal): Promise<PortResult<ExportPage>> {
  return wrap(await api.call('exportsList', { path: { areaId }, query: { limit: 20 }, ...sig(signal) }));
}

export async function getExport(api: ApiClient, id: string, signal?: AbortSignal): Promise<PortResult<Export>> {
  return wrap(await api.call('exportsGet', { path: { id }, ...sig(signal) }));
}

/* ---------- 오류 detail 좁히기(702 실제 꼴) ---------- */

type ErrLike = Pick<ApiError, 'code' | 'detail'> & { field?: string };
const rec = (d: unknown): Record<string, unknown> | null => (d && typeof d === 'object' && !Array.isArray(d) ? (d as Record<string, unknown>) : null);
const endedStepOf = (v: unknown): 'rejected' | 'withdrawn' | undefined => (v === 'rejected' || v === 'withdrawn' ? v : undefined);
const KINDS: readonly string[] = ['confirmed', 'review', 'work', 'ended'];

/** 사본 열람 거절(403 FORBIDDEN detail.reason 'snapshot') — 아니면 null. step = 반려 · 회수 사본의 단계 */
export function snapshotDenied(status: number, e: ErrLike): { step?: 'rejected' | 'withdrawn' } | null {
  const d = rec(e.detail);
  if (status !== 403 || e.code !== 'FORBIDDEN' || d?.reason !== 'snapshot') return null;
  const step = endedStepOf(d.step);
  return step ? { step } : {};
}

/** 409 CONFLICT_STATE의 detail — 기준(work · ended + step) 또는 산출물 상태(status). 다른 코드면 null */
export function stateConflictOf(e: ErrLike): { reason?: 'work' | 'ended'; step?: 'rejected' | 'withdrawn'; status?: string } | null {
  if (e.code !== 'CONFLICT_STATE') return null;
  const d = rec(e.detail) ?? {};
  const reason = d.reason === 'work' || d.reason === 'ended' ? d.reason : undefined;
  const step = endedStepOf(d.step);
  return { ...(reason ? { reason } : {}), ...(step ? { step } : {}), ...(typeof d.status === 'string' ? { status: d.status } : {}) };
}

/** 409 CONFLICT_STALE_REVISION의 detail — 지금 사본 종류 · 해시. 다른 코드면 null */
export function staleOf(e: ErrLike): { kind?: DdlBasisKind; snapshotHash?: string | null } | null {
  if (e.code !== 'CONFLICT_STALE_REVISION') return null;
  const d = rec(e.detail) ?? {};
  return {
    ...(typeof d.kind === 'string' && KINDS.includes(d.kind) ? { kind: d.kind as DdlBasisKind } : {}),
    ...(typeof d.snapshotHash === 'string' || d.snapshotHash === null ? { snapshotHash: d.snapshotHash } : {}),
  };
}

/** 개인정보 사유 요구(400 VALIDATION_REQUIRED_INPUT · field reason)의 개인정보 컬럼 수 — 없으면 null */
export function piiCountOf(e: ErrLike): number | null {
  const n = rec(e.detail)?.piiCount;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
}

/** Content-Disposition의 파일 이름 — filename*=UTF-8''… 먼저, 없으면 filename="…", 둘 다 없으면 fallback */
export function fileNameOf(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1]!.trim());
    } catch {
      /* 잘못된 인코딩 — 아래로 */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/.exec(header);
  return plain ? plain[1]!.trim() : fallback;
}

/** 파일 받기 — 같은 출처 · 쿠키 세션. 실패 본문은 api-client와 같은 오류 좁히기 */
async function fetchFile(url: string, init: RequestInit, fallback: string): Promise<FileResult> {
  let res: Response;
  try {
    // 행위자 거절(409 SESSION_ACTOR_MISMATCH)은 셸에 알린다(F-721 · session/actor)
    res = await watchActorFetch()(url, { credentials: 'same-origin', ...init });
  } catch {
    return { ok: false, status: 0, error: apiError('SERVER_INTERNAL', undefined, { detail: { reason: 'network' } }) };
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      /* 글자 그대로 */
    }
    return { ok: false, status: res.status, error: toApiError(res.status, body, res.headers.get('x-request-id')) };
  }
  return { ok: true, status: res.status, blob: await res.blob(), fileName: fileNameOf(res.headers.get('content-disposition'), fallback) };
}

/** DDL 내려받기 본문(생성물 DdlDownloadRequest) — expectedHash = 미리 본 사본의 snapshotHash(BH-ddl-039, 늘 sha256: + 64자) */
export type DdlDownloadBody = DdlDownloadRequest;

export function downloadDdl(areaId: string, body: DdlDownloadBody, fallback: string): Promise<FileResult> {
  return fetchFile(`/api/v1/areas/${enc(areaId)}/ddl/download`, { method: 'POST', headers: { accept: 'application/sql, application/json', 'content-type': 'application/json', ...actorHeaders(currentActor()) }, body: JSON.stringify(body) }, fallback);
}

export function downloadExportFile(id: string, fallback: string): Promise<FileResult> {
  return fetchFile(`/api/v1/exports/${enc(id)}/file`, { method: 'GET', headers: { accept: '*/*' } }, fallback);
}

/** 받은 파일을 브라우저 저장으로 — 본문은 바꾸지 않는다(BOM은 서버 몫) */
export function saveBlob(blob: Blob, fileName: string): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
