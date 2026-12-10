/**
 * 사전 엑셀 일괄 응답 모양 — 계약 조각 packages/api-client/contract/fragments/dict-batch.openapi.json(T-P3-101) 그대로.
 * 이 조각은 서버 문서(T-P3-103) 병합 뒤 api:generate로 생성 타입이 된다 — 그때 이 파일을 생성 타입(@neodb/api-client)으로 바꾼다.
 */
import type { DictBatchCounts, DictBatchKind, DictBatchMode, DictBatchStateLabel, DictBatchStatus, DictRowState, DictRowValues } from '@neodb/domain';

export interface DictBatchDoc {
  id: string;
  step: 'da' | 'biz' | 'final' | 'done' | 'rejected' | 'withdrawn';
  title: string;
  part: number;
  n: number;
  sub: Record<string, number>;
}

export interface DictBatch {
  id: string;
  no: string;
  kind: DictBatchKind;
  mode: DictBatchMode;
  status: DictBatchStatus;
  state: DictBatchStateLabel;
  by: string;
  byName: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  submittedAt: string | null;
  rowsTotal: number;
  rowsDone: number;
  progress: number;
  counts: DictBatchCounts | null;
  holdLeft: number;
  errorCode: string | null;
  errorMsg: string | null;
  rev: number;
  fixRev: number;
  lastStep: number;
  fileName: string;
  fileSha256: string;
  fileBytes: number;
  fileType: 'xlsx' | 'xls' | 'csv';
  encoding: 'utf8' | 'utf8bom' | 'cp949' | null;
  baselineId: string | null;
  checkVer: number;
  dictRev: number;
  parentId: string | null;
  holdNext: string | null;
  basketN: number | null;
  roundTripAt: string | null;
  docs: DictBatchDoc[];
}

export interface HeaderColumn {
  index: number;
  header: string;
  key: string | null;
  status: 'auto' | 'override' | 'ignored' | 'duplicate';
}

export interface HeaderMapLite {
  columns: HeaderColumn[];
  missing: string[];
  req: string;
  legacy: boolean;
}

export interface DictBatchDetail {
  batch: DictBatch;
  headerMap: HeaderMapLite | null;
  stale: { what: 'policy' | 'dict'; msg: string } | null;
}

export interface DictBatchPage {
  items: DictBatch[];
  nextCursor: string | null;
}

export interface DictBatchRow {
  n: number;
  r: number | null;
  itemId: string | null;
  itemVer: number | null;
  values: DictRowValues;
  st: DictRowState;
  rule: string | null;
  bad: string | null;
  why: string;
  doc: string | null;
  warn: string | null;
}

export interface DictBatchRowPage {
  items: DictBatchRow[];
  nextCursor: string | null;
  total: number;
}
