/**
 * DB 카탈로그(SC-50) 서버 부르기 — 계약 조각 packages/api-client/contract/fragments/dbcat.openapi.json.
 * 이 조각은 서버(T-P5-203)가 경로를 열 때 api-client 생성물(operations.gen)에 들어간다. 그 전까지는 api-client의
 * request(메서드 · 경로 틀)로 같은 경로를 부르고, 응답 모양은 조각의 스키마 이름 그대로 아래에 옮겨 둔다.
 * 203 병합 뒤: 아래 타입을 '@neodb/api-client'의 생성 타입으로, 각 함수를 api.call('<operationId>')로 바꾼다(경로 · 본문은 같다).
 */
import type { ApiClient, ApiResult } from '@neodb/api-client';

/* ---------- 응답 모양(조각의 스키마 이름 그대로) ---------- */
export type DbcatEnv = '운영' | '검증' | '개발';
export type DbcatDbms = 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL';
export type DbcatSourceStatus = '사용' | '중지';
export type DbcatGateReason = 'forbidden' | 'sys_missing' | 'sys_deleted' | 'sys_off' | 'redirect' | 'src_stopped';
export interface DbcatGate {
  ok: boolean;
  reason: DbcatGateReason | null;
  why: string | null;
}
export interface DbcatPerms {
  collect: DbcatGate;
  source: boolean;
}
export interface DbcatSysRef {
  code: string;
  name: string;
  dbms: DbcatDbms;
  off: boolean;
  deleted: boolean;
}
export interface DbcatSnapRef {
  id: string;
  seq: number;
  collectedAt: string;
}
export interface DbcatExRules {
  tables: string[];
  cols: string[];
  views: boolean;
}
export interface DbcatSource {
  id: string;
  systemCode: string;
  env: DbcatEnv;
  dbms: DbcatDbms;
  schemas: string[];
  status: DbcatSourceStatus;
  method: 'file';
  ex: DbcatExRules;
  exIsDefault: boolean;
  snapCount: number;
  lastSnap: DbcatSnapRef | null;
  rev: number;
  createdAt: string;
  createdBy: string | null;
  updatedAt: string;
  updatedBy: string | null;
}
export interface DbcatSourceList {
  sys: DbcatSysRef;
  items: DbcatSource[];
  picked: string | null;
  perms: DbcatPerms;
}
export interface DbcatFileMeta {
  name: string;
  size: number;
  sha256: string;
}
export interface DbcatWarn {
  k: string;
  n: number | null;
  sample: string;
}
export interface DbcatCounts {
  t: number;
  c: number;
  k: number;
}
export type DbcatDiffField = '타입' | '길이' | '단위' | '정밀도' | '소수점' | 'NULL';
export interface DbcatDiff {
  tAdd: string[];
  tDel: string[];
  cAdd: string[];
  cDel: string[];
  cChg: { key: string; from: string; to: string; fields: DbcatDiffField[] }[];
  total: number;
}
export interface DbcatPreview {
  id: string;
  sourceId: string;
  status: 'reading' | 'ready' | 'failed';
  fingerprint: string;
  files: DbcatFileMeta[];
  ok: boolean | null;
  blocks: string[];
  warns: DbcatWarn[];
  counts: DbcatCounts | null;
  kinds: { tables?: string; columns?: string; cons?: string };
  prevSnapshotId: string | null;
  diff: DbcatDiff | null;
  createdAt: string;
  createdBy: string;
  expiresAt: string;
}
export type DbcatMethod = 'file' | 'ddl' | 'conn';
export interface DbcatSnapshot {
  id: string;
  sourceId: string;
  seq: number;
  method: DbcatMethod;
  fmt: 'v1';
  files: DbcatFileMeta[];
  counts: DbcatCounts;
  warns: string[];
  collectedAt: string;
  collectedBy: string | null;
  collectedByName: string | null;
}
export interface DbcatSnapshotPage {
  items: DbcatSnapshot[];
  nextCursor: string | null;
}
export interface DbcatSnapshotSaved {
  snapshot: DbcatSnapshot;
  diff: DbcatDiff | null;
}
export type DbcatTableType = 'TABLE' | 'VIEW' | 'MVIEW';
export interface DbcatTable {
  s: string;
  t: string;
  ty: DbcatTableType;
  cm: string;
  rows: number | null;
  an: string;
  pt: 'Y' | 'N';
}
export interface DbcatTableRow extends DbcatTable {
  cols: number;
  pk: boolean;
}
export type DbcatTableFilter = 'all' | 'noPk' | 'noCm' | 'views';
export interface DbcatTablePage {
  items: DbcatTableRow[];
  nextCursor: string | null;
  total: number;
  chips: { all: number; noPk: number; noCm: number; views: number };
}
export interface DbcatColumn {
  s: string;
  t: string;
  i: number | null;
  c: string;
  dt: string;
  len: number | null;
  cu: string;
  p: number | null;
  sc: number | null;
  nl: 'Y' | 'N';
  df: string;
  cm: string;
  typeText: string;
  pk: boolean;
}
export interface DbcatCons {
  s: string;
  t: string;
  k: string;
  ty: 'P' | 'U' | 'R' | 'C';
  c: string;
  pos: number;
  rs: string;
  rt: string;
  rc: string;
  dr: string;
}
export interface DbcatTableDetail {
  snapshotId: string;
  table: DbcatTable;
  columns: DbcatColumn[];
  cons: DbcatCons[];
}

/* ---------- 부르기(operationId 이름 그대로) ---------- */
type R<T> = Promise<ApiResult<T>>;
const sig = (signal?: AbortSignal) => (signal ? { signal } : {});

export const dbcatPort = {
  dbcatListSources: (api: ApiClient, code: string, signal?: AbortSignal): R<DbcatSourceList> =>
    api.request<DbcatSourceList>('GET', '/api/v1/systems/{code}/dbcat/sources', { path: { code }, ...sig(signal) }),
  dbcatCreateSource: (api: ApiClient, code: string, body: { env: DbcatEnv; schemas: string[] }, idempotencyKey: string): R<DbcatSource> =>
    api.request<DbcatSource>('POST', '/api/v1/systems/{code}/dbcat/sources', { path: { code }, body, idempotencyKey }),
  dbcatUpdateSource: (api: ApiClient, sourceId: string, body: { schemas: string[] }, rev: number): R<DbcatSource> =>
    api.request<DbcatSource>('PATCH', '/api/v1/dbcat/sources/{sourceId}', { path: { sourceId }, body, ifMatch: rev }),
  dbcatStopSource: (api: ApiClient, sourceId: string, rev: number): R<DbcatSource> =>
    api.request<DbcatSource>('POST', '/api/v1/dbcat/sources/{sourceId}/stop', { path: { sourceId }, ifMatch: rev }),
  dbcatResumeSource: (api: ApiClient, sourceId: string, rev: number): R<DbcatSource> =>
    api.request<DbcatSource>('POST', '/api/v1/dbcat/sources/{sourceId}/resume', { path: { sourceId }, ifMatch: rev }),
  dbcatGetExtractSql: (api: ApiClient, sourceId: string): R<Blob> =>
    api.request<Blob>('GET', '/api/v1/dbcat/sources/{sourceId}/extract-sql', { path: { sourceId }, responseType: 'blob' }),
  dbcatCreatePreview: (api: ApiClient, sourceId: string, files: readonly File[], idempotencyKey: string): R<DbcatPreview> => {
    const body = new FormData();
    for (const f of files) body.append('files', f, f.name);
    return api.request<DbcatPreview>('POST', '/api/v1/dbcat/sources/{sourceId}/previews', { path: { sourceId }, body, idempotencyKey });
  },
  dbcatGetPreview: (api: ApiClient, previewId: string, signal?: AbortSignal): R<DbcatPreview> =>
    api.request<DbcatPreview>('GET', '/api/v1/dbcat/previews/{previewId}', { path: { previewId }, ...sig(signal) }),
  dbcatDiscardPreview: (api: ApiClient, previewId: string): R<unknown> => api.request('DELETE', '/api/v1/dbcat/previews/{previewId}', { path: { previewId } }),
  dbcatSaveSnapshot: (api: ApiClient, sourceId: string, body: { previewId: string; fingerprint: string }, idempotencyKey: string): R<DbcatSnapshotSaved> =>
    api.request<DbcatSnapshotSaved>('POST', '/api/v1/dbcat/sources/{sourceId}/snapshots', { path: { sourceId }, body, idempotencyKey }),
  dbcatListSnapshots: (api: ApiClient, sourceId: string, signal?: AbortSignal): R<DbcatSnapshotPage> =>
    api.request<DbcatSnapshotPage>('GET', '/api/v1/dbcat/sources/{sourceId}/snapshots', { path: { sourceId }, query: { limit: 200 }, ...sig(signal) }),
  dbcatDiffSnapshots: (api: ApiClient, snapshotId: string, from: string, signal?: AbortSignal): R<DbcatDiff> =>
    api.request<DbcatDiff>('GET', '/api/v1/dbcat/snapshots/{snapshotId}/diff', { path: { snapshotId }, query: { from }, ...sig(signal) }),
  dbcatListTables: (api: ApiClient, snapshotId: string, q: { q: string; f: DbcatTableFilter; cursor: string | null }, signal?: AbortSignal): R<DbcatTablePage> =>
    api.request<DbcatTablePage>('GET', '/api/v1/dbcat/snapshots/{snapshotId}/tables', {
      path: { snapshotId },
      query: { ...(q.q ? { q: q.q } : {}), f: q.f, limit: 200, ...(q.cursor ? { cursor: q.cursor } : {}) },
      ...sig(signal),
    }),
  dbcatGetTable: (api: ApiClient, snapshotId: string, schema: string, name: string, signal?: AbortSignal): R<DbcatTableDetail> =>
    api.request<DbcatTableDetail>('GET', '/api/v1/dbcat/snapshots/{snapshotId}/table', { path: { snapshotId }, query: { schema, name }, ...sig(signal) }),
};
