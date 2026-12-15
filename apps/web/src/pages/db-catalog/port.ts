/**
 * DB 카탈로그(SC-50) 서버 부르기 — 계약 조각 packages/api-client/contract/fragments/dbcat.openapi.json.
 * 타입은 '@neodb/api-client' 생성 타입(types.gen), 부르기는 api.call('<operationId>')(메서드 · 경로는 계약 OPERATIONS).
 * 예외 두 곳: 파일 올리기(multipart — 본문이 FormData)와 추출 SQL 내려받기(blob 응답)는 call이 JSON 본문 · JSON 응답만 다루므로
 * request에 계약의 메서드 · 경로(OPERATIONS)를 그대로 넘긴다.
 */
import {
  OPERATIONS,
  type ApiClient,
  type ApiResult,
  type DbcatDiff,
  type DbcatGate,
  type DbcatPreview,
  type DbcatSnapshot,
  type DbcatSnapshotPage,
  type DbcatSnapshotSaved,
  type DbcatSource,
  type DbcatSourceList,
  type DbcatTable,
  type DbcatTableDetail,
  type DbcatTablePage,
  type DbcatEnv,
  type DbcatConform,
  type DbcatExRulesInput,
  type DbcatMatch,
  type DbcatImportCandidates,
  type DbcatImportPlan,
  type DbcatImportResult,
  type DbcatArchivedSourceList,
} from '@neodb/api-client';

export type {
  DbcatArchivedSource,
  DbcatImportCand,
  DbcatImportCandidates,
  DbcatImportPlan,
  DbcatImportResult,
  DbcatImportGate,
  DbcatColumn,
  DbcatCons,
  DbcatConform,
  DbcatConformRow,
  DbcatCounts,
  DbcatDbms,
  DbcatDiff,
  DbcatEnv,
  DbcatExRules,
  DbcatFileMeta,
  DbcatGate,
  DbcatMatch,
  DbcatMatchArea,
  DbcatMatchRow,
  DbcatPerms,
  DbcatPreview,
  DbcatSnapRef,
  DbcatSnapshot,
  DbcatSnapshotPage,
  DbcatSnapshotSaved,
  DbcatSource,
  DbcatSourceList,
  DbcatSourceStatus,
  DbcatSysRef,
  DbcatTable,
  DbcatTableDetail,
  DbcatTablePage,
  DbcatTableRow,
  DbcatWarn,
} from '@neodb/api-client';

/* ---------- 생성 타입에서 뽑은 이름(계약에 이름 없는 칸 유니언) ---------- */
export type DbcatGateReason = NonNullable<DbcatGate['reason']>;
export type DbcatMethod = DbcatSnapshot['method'];
export type DbcatTableType = DbcatTable['ty'];
export type DbcatTableFilter = 'all' | 'noPk' | 'noCm' | 'views';
export type DbcatDiffField = DbcatDiff['cChg'][number]['fields'][number];

/* ---------- 부르기(operationId 이름 그대로) ---------- */
type R<T> = Promise<ApiResult<T>>;
const sig = (signal?: AbortSignal) => (signal ? { signal } : {});

export const dbcatPort = {
  dbcatListSources: (api: ApiClient, code: string, signal?: AbortSignal): R<DbcatSourceList> =>
    api.call('dbcatListSources', { path: { code }, ...sig(signal) }),
  dbcatCreateSource: (api: ApiClient, code: string, body: { env: DbcatEnv; schemas: string[] }, idempotencyKey: string): R<DbcatSource> =>
    api.call('dbcatCreateSource', { path: { code }, body, headers: { 'Idempotency-Key': idempotencyKey } }),
  dbcatUpdateSource: (api: ApiClient, sourceId: string, body: { schemas: string[] }, rev: number): R<DbcatSource> =>
    api.call('dbcatUpdateSource', { path: { sourceId }, body, headers: { 'If-Match': String(rev) } }),
  dbcatStopSource: (api: ApiClient, sourceId: string, rev: number): R<DbcatSource> =>
    api.call('dbcatStopSource', { path: { sourceId }, headers: { 'If-Match': String(rev) } }),
  dbcatResumeSource: (api: ApiClient, sourceId: string, rev: number): R<DbcatSource> =>
    api.call('dbcatResumeSource', { path: { sourceId }, headers: { 'If-Match': String(rev) } }),
  dbcatGetExtractSql: (api: ApiClient, sourceId: string): R<Blob> => {
    const op = OPERATIONS.dbcatGetExtractSql;
    return api.request<Blob>(op.method, op.url, { path: { sourceId }, responseType: 'blob' });
  },
  dbcatCreatePreview: (api: ApiClient, sourceId: string, files: readonly File[], idempotencyKey: string): R<DbcatPreview> => {
    const op = OPERATIONS.dbcatCreatePreview;
    const body = new FormData();
    for (const f of files) body.append('files', f, f.name);
    return api.request<DbcatPreview>(op.method, op.url, { path: { sourceId }, body, idempotencyKey });
  },
  dbcatGetPreview: (api: ApiClient, previewId: string, signal?: AbortSignal): R<DbcatPreview> =>
    api.call('dbcatGetPreview', { path: { previewId }, ...sig(signal) }),
  dbcatDiscardPreview: (api: ApiClient, previewId: string): R<unknown> => api.call('dbcatDiscardPreview', { path: { previewId } }),
  dbcatSaveSnapshot: (api: ApiClient, sourceId: string, body: { previewId: string; fingerprint: string }, idempotencyKey: string): R<DbcatSnapshotSaved> =>
    api.call('dbcatSaveSnapshot', { path: { sourceId }, body, headers: { 'Idempotency-Key': idempotencyKey } }),
  dbcatListSnapshots: (api: ApiClient, sourceId: string, signal?: AbortSignal): R<DbcatSnapshotPage> =>
    api.call('dbcatListSnapshots', { path: { sourceId }, query: { limit: 200 }, ...sig(signal) }),
  dbcatDiffSnapshots: (api: ApiClient, snapshotId: string, from: string, signal?: AbortSignal): R<DbcatDiff> =>
    api.call('dbcatDiffSnapshots', { path: { snapshotId }, query: { from }, ...sig(signal) }),
  dbcatListTables: (api: ApiClient, snapshotId: string, q: { q: string; f: DbcatTableFilter; cursor: string | null }, signal?: AbortSignal): R<DbcatTablePage> =>
    api.call('dbcatListTables', {
      path: { snapshotId },
      query: { ...(q.q ? { q: q.q } : {}), f: q.f, limit: 200, ...(q.cursor ? { cursor: q.cursor } : {}) },
      ...sig(signal),
    }),
  dbcatGetTable: (api: ApiClient, snapshotId: string, schema: string, name: string, signal?: AbortSignal): R<DbcatTableDetail> =>
    api.call('dbcatGetTable', { path: { snapshotId }, query: { schema, name }, ...sig(signal) }),
  /** C3 §3-1 — DB에만 있는 테이블 후보(서버가 같은 시스템 모든 영역 기준으로 정함 · 영역 이름 없음, F-1665) */
  dbcatListImportCandidates: (api: ApiClient, snapshotId: string, signal?: AbortSignal): R<DbcatImportCandidates> =>
    api.call('dbcatListImportCandidates', { path: { snapshotId }, ...sig(signal) }),
  /* C2 — 모델 비교 · ALTER 초안 · 표준 준수 · 제외 규칙(CSV · SQL 내려받기는 blob 응답이라 request로) */
  dbcatGetMatch: (api: ApiClient, snapshotId: string, basis: 'conf' | 'work', signal?: AbortSignal): R<DbcatMatch> =>
    api.call('dbcatGetMatch', { path: { snapshotId }, query: { basis }, ...sig(signal) }),
  dbcatExportMatch: (api: ApiClient, snapshotId: string, basis: 'conf' | 'work'): R<Blob> => {
    const op = OPERATIONS.dbcatExportMatch;
    return api.request<Blob>(op.method, op.url, { path: { snapshotId }, query: { basis }, responseType: 'blob' });
  },
  dbcatExportAlter: (api: ApiClient, snapshotId: string, basis: 'conf' | 'work'): R<Blob> => {
    const op = OPERATIONS.dbcatExportAlter;
    return api.request<Blob>(op.method, op.url, { path: { snapshotId }, query: { basis }, responseType: 'blob' });
  },
  dbcatGetConform: (api: ApiClient, snapshotId: string, signal?: AbortSignal): R<DbcatConform> => api.call('dbcatGetConform', { path: { snapshotId }, ...sig(signal) }),
  dbcatExportConform: (api: ApiClient, snapshotId: string): R<Blob> => {
    const op = OPERATIONS.dbcatExportConform;
    return api.request<Blob>(op.method, op.url, { path: { snapshotId }, responseType: 'blob' });
  },
  dbcatSaveExclusions: (api: ApiClient, sourceId: string, body: DbcatExRulesInput, rev: number): R<DbcatSource> =>
    api.call('dbcatSaveExclusions', { path: { sourceId }, body, headers: { 'If-Match': String(rev) } }),
  /* C3 — DB에만 있는 테이블 → 업무 영역(미리보기 · 실행), 삭제한 시스템 보관(읽기 전용) */
  dbcatImportPreview: (api: ApiClient, snapshotId: string, body: { areaId: string; tables: string[] }, signal?: AbortSignal): R<DbcatImportPlan> =>
    api.call('dbcatImportPreview', { path: { snapshotId }, body, ...sig(signal) }),
  dbcatImportSnapshot: (api: ApiClient, snapshotId: string, body: { areaId: string; tables: string[]; sig: string; rev: number }, idempotencyKey: string): R<DbcatImportResult> =>
    api.call('dbcatImportSnapshot', { path: { snapshotId }, body, headers: { 'Idempotency-Key': idempotencyKey } }),
  dbcatListArchivedSources: (api: ApiClient, signal?: AbortSignal): R<DbcatArchivedSourceList> => api.call('dbcatListArchivedSources', { ...sig(signal) }),
  dbcatListArchivedSnapshots: (api: ApiClient, sourceId: string, signal?: AbortSignal): R<DbcatSnapshotPage> =>
    api.call('dbcatListArchivedSnapshots', { path: { sourceId }, query: { limit: 200 }, ...sig(signal) }),
  dbcatDiffArchivedSnapshots: (api: ApiClient, snapshotId: string, from: string, signal?: AbortSignal): R<DbcatDiff> =>
    api.call('dbcatDiffArchivedSnapshots', { path: { snapshotId }, query: { from }, ...sig(signal) }),
  dbcatListArchivedTables: (api: ApiClient, snapshotId: string, q: { q: string; f: DbcatTableFilter; cursor: string | null }, signal?: AbortSignal): R<DbcatTablePage> =>
    api.call('dbcatListArchivedTables', {
      path: { snapshotId },
      query: { ...(q.q ? { q: q.q } : {}), f: q.f, limit: 200, ...(q.cursor ? { cursor: q.cursor } : {}) },
      ...sig(signal),
    }),
  dbcatGetArchivedTable: (api: ApiClient, snapshotId: string, schema: string, name: string, signal?: AbortSignal): R<DbcatTableDetail> =>
    api.call('dbcatGetArchivedTable', { path: { snapshotId }, query: { schema, name }, ...sig(signal) }),
};

/**
 * 읽기 경로 고르기 — 보관 화면(?archive=1)은 같은 모양의 보관 조회(dbcat.archive)로, 그 밖에는 원래 조회(dbcat.view)로.
 * 수집 이력 · 테이블 탭이 그대로 쓴다(C3 §4 — 판 비교 · 테이블 상세 그대로).
 */
export interface DbcatReader {
  arch: boolean;
  listSnapshots: (api: ApiClient, sourceId: string, signal?: AbortSignal) => R<DbcatSnapshotPage>;
  diff: (api: ApiClient, snapshotId: string, from: string, signal?: AbortSignal) => R<DbcatDiff>;
  listTables: (api: ApiClient, snapshotId: string, q: { q: string; f: DbcatTableFilter; cursor: string | null }, signal?: AbortSignal) => R<DbcatTablePage>;
  getTable: (api: ApiClient, snapshotId: string, schema: string, name: string, signal?: AbortSignal) => R<DbcatTableDetail>;
}
export const liveReader: DbcatReader = {
  arch: false,
  listSnapshots: dbcatPort.dbcatListSnapshots,
  diff: dbcatPort.dbcatDiffSnapshots,
  listTables: dbcatPort.dbcatListTables,
  getTable: dbcatPort.dbcatGetTable,
};
export const archReader: DbcatReader = {
  arch: true,
  listSnapshots: dbcatPort.dbcatListArchivedSnapshots,
  diff: dbcatPort.dbcatDiffArchivedSnapshots,
  listTables: dbcatPort.dbcatListArchivedTables,
  getTable: dbcatPort.dbcatGetArchivedTable,
};
