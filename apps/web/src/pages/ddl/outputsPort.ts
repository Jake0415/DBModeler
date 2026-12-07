// 702 생성물 대기 — F-433
/**
 * outputs API 포트 — DDL 미리보기 · 출력 전 점검(게이트 B) · 내려받기 · 준수율 · 산출물 만들기 · 최근 산출물(조각 outputs.openapi.json 8개 operation).
 * T-P2-702(outputs BE)가 아직 없어 main 생성물(src/generated)에 outputs operation이 0개다 — 조정자 결정 D-041 ①:
 * 응답 형은 조각 스키마 이름 그대로 최소로 손으로 두고(임시 예외), 702 병합 뒤 생성물 타입 · api.call(operationId)로 바꾼다(F-433, 704 전).
 * 계약에 없는 세 칸(테이블 목록 · 줄별 엔터티 · 물리 미반영 건수)은 선택 칸 — 있으면 화면이 쓰고 없으면 그 부분을 숨긴다(D-041 ② · F-434).
 * 호출은 api-client의 request(같은 오류 좁히기 · 같은 헤더)로만, 파일 내려받기는 응답 헤더(Content-Disposition)와 이진 본문이 필요해 같은 출처 fetch로.
 */
import { toApiError, type ApiClient, type ClientError } from '@neodb/api-client';
import { apiError, type DdlBasisKind, type DdlPreset, type DdlScope, type ExportStatus, type GateBFix, type GateBLevel, type GateBRuleId } from '@neodb/domain';

export interface DdlBasis {
  kind: DdlBasisKind;
  ver: number;
  docId: string | null;
  snapshotHash: string | null;
  official: boolean;
  /** 계약 밖(선택) — 반려 · 회수 사본의 단계(배지 · 띠의 ‘반려됨 · 회수됨’). 없으면 ‘반려 · 회수’로 쓴다 */
  step?: 'rejected' | 'withdrawn';
}

export interface GateBFinding {
  id: GateBRuleId;
  lvl: GateBLevel;
  msg: string;
  entityId?: string;
  attrId?: string;
  relId?: string;
  fix: GateBFix;
}

export interface GateB {
  block: GateBFinding[];
  warn: GateBFinding[];
  counts: { tables: number; relations: number; block: number; warn: number };
}

export interface DdlProvenance {
  snapshotHash: string | null;
  typeRulesVer: number;
  namingTemplate: { id: string; ver: number };
  rendererVer: number;
}

/** DDL 범위 고르기 상자의 테이블 — 계약 밖(선택, F-434) */
export interface DdlTable {
  id: string;
  phys: string | null;
  name: string;
}

export interface DdlView {
  basis: DdlBasis;
  sql: string;
  lineCount: number;
  gate: GateB;
  provenance: DdlProvenance;
  fileName: string;
  /** 계약 밖(선택, F-434) — 이 영역의 테이블(선택한 테이블 고르기, BH-ddl-007) */
  tables?: DdlTable[];
  /** 계약 밖(선택, F-434) — sql 줄마다 그 줄이 여는 테이블의 엔터티 id(없으면 null — ?focus= 강조, BH-ddl-026) */
  lineEntity?: Array<string | null>;
  /** 계약 밖(선택, F-434) — 물리에 반영하지 않은 논리 변경 건수(작업본, BH-ddl-042) */
  syncPending?: number;
}

export interface DdlGateView {
  basis: DdlBasis;
  gate: GateB;
}

export interface Compliance {
  basis: DdlBasis;
  rate: number | null;
  bad: number;
  ex: number;
  na: number;
  req: number;
  tot: number;
  rule: number;
  gone: number;
  off: number;
}

export interface ExportItem {
  id: string;
  kind: 'ddl' | 'table_def';
  systemCode: string;
  areaId: string;
  ver: number;
  basisKind: 'confirmed' | 'review';
  docId: string | null;
  snapshotHash: string;
  fileName: string;
  by: string;
  at: string;
  status: ExportStatus;
}

export interface ExportPage {
  items: ExportItem[];
  nextCursor: string | null;
}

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
export function ddlQuery(b: BasisQuery, o: DdlOptions): Record<string, string | number | boolean | undefined> {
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

const wrap = <T>(r: Awaited<ReturnType<ApiClient['request']>>): PortResult<T> => (r.ok ? { ok: true, status: r.status, data: r.data as T } : r);

export async function getDdl(api: ApiClient, areaId: string, b: BasisQuery, o: DdlOptions, signal?: AbortSignal): Promise<PortResult<DdlView>> {
  return wrap<DdlView>(await api.request('GET', '/api/v1/areas/{areaId}/ddl', { path: { areaId }, query: ddlQuery(b, o), ...(signal ? { signal } : {}) }));
}

export async function getDdlGate(api: ApiClient, areaId: string, b: BasisQuery, o: DdlOptions, signal?: AbortSignal): Promise<PortResult<DdlGateView>> {
  return wrap<DdlGateView>(await api.request('GET', '/api/v1/areas/{areaId}/ddl/gate', { path: { areaId }, query: ddlQuery(b, o), ...(signal ? { signal } : {}) }));
}

export async function getCompliance(api: ApiClient, areaId: string, b: BasisQuery, signal?: AbortSignal): Promise<PortResult<Compliance>> {
  return wrap<Compliance>(await api.request('GET', '/api/v1/areas/{areaId}/compliance', { path: { areaId }, query: { basis: b.basis, ver: b.ver, snap: b.snap }, ...(signal ? { signal } : {}) }));
}

export async function createExport(api: ApiClient, areaId: string, body: { kind: 'table_def' } & BasisQuery, idempotencyKey: string): Promise<PortResult<ExportItem>> {
  return wrap<ExportItem>(await api.request('POST', '/api/v1/areas/{areaId}/exports', { path: { areaId }, body, idempotencyKey }));
}

export async function listExports(api: ApiClient, areaId: string, signal?: AbortSignal): Promise<PortResult<ExportPage>> {
  return wrap<ExportPage>(await api.request('GET', '/api/v1/areas/{areaId}/exports', { path: { areaId }, query: { limit: 20 }, ...(signal ? { signal } : {}) }));
}

export async function getExport(api: ApiClient, id: string, signal?: AbortSignal): Promise<PortResult<ExportItem>> {
  return wrap<ExportItem>(await api.request('GET', '/api/v1/exports/{id}', { path: { id }, ...(signal ? { signal } : {}) }));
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
    res = await globalThis.fetch(url, { credentials: 'same-origin', ...init });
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

/** DDL 내려받기 본문(조각 DdlDownloadRequest) — expectedHash = 미리 본 사본의 snapshotHash(BH-ddl-039) */
export interface DdlDownloadBody extends BasisQuery {
  preset: DdlPreset;
  scope: DdlScope;
  tables?: string[];
  comments: boolean;
  fk: boolean;
  expectedHash: string;
}

export function downloadDdl(areaId: string, body: DdlDownloadBody, fallback: string): Promise<FileResult> {
  return fetchFile(`/api/v1/areas/${enc(areaId)}/ddl/download`, { method: 'POST', headers: { accept: 'application/sql, application/json', 'content-type': 'application/json' }, body: JSON.stringify(body) }, fallback);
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
