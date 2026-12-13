/**
 * 사전 엑셀 일괄 응답 모양 — 계약 조각 packages/api-client/contract/fragments/dict-batch.openapi.json(T-P3-101) 그대로.
 * 이 조각은 서버 문서(T-P3-103) 병합 뒤 api:generate로 생성 타입이 된다 — 그때 이 파일을 생성 타입(@neodb/api-client)으로 바꾼다.
 */
import type { DictBaseline, DictBatchCounts, DictBatchKind, DictBatchMode, DictBatchStateLabel, DictBatchStatus, DictRowChoice, DictRowField, DictRowState, DictRowValues } from '@neodb/domain';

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
  /** 이 묶음이 고정한 기준본(T-P4-001 계약 — 초기 적재 · 기준본 없음은 null, 서버가 아직 싣지 않으면 없음) */
  baseline?: DictBaseline | null;
  /** 기준본 범위 밖 행 수(BH-excel-import-052 — 좁힌 기준본에서 비교·신청에서 뺀 행, 0이면 안내 없음) */
  outOfScope?: number;
}

export interface HeaderColumn {
  index: number;
  header: string;
  key: string | null;
  /** append = 설명에 덧붙이기(overrides 값 @desc+ — F-1315 · BH-excel-import-033) */
  status: 'auto' | 'override' | 'ignored' | 'duplicate' | 'append';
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
  /** 아래는 계약 DictBatchRow의 나머지 칸(5단계 결과 검토) — 시험 가짜 응답이 빼면 null로 본다 */
  probs?: string[] | null;
  /** 선행 승인 필요(pre)의 승인 전 단어 */
  word?: string | null;
  /** 현재 사전 값(변경 · 동일 — 바뀐 칸 표시) */
  old?: DictRowValues | null;
  /** 칸 단위 3방향 비교(버전 충돌) */
  three?: DictBatchThree[] | null;
  /** 분해 후보(후보 선택) */
  cands?: string[] | null;
  pick?: number | null;
  choice?: DictRowChoice | null;
  unuseWhy?: string | null;
  /** 고치기 전 파일 값(고친 칸만) */
  fixed?: DictRowValues | null;
  /** X-NAMEDUP이 사전의 같은 이름 항목 때문이면 그 항목 ID(BH-excel-import-088 · F-1324) */
  dupOf?: string | null;
}

export interface DictBatchThree {
  field: DictRowField;
  base: string;
  cur: string;
  file: string;
}

/** POST /dict-batches/{id}/fixes 본문 — 칸 입력 · 수정 제안 · 자동 수정 · 찾아 바꾸기 · 후보 선택 · 충돌/빠짐 선택 · 되돌리기 */
export type DictBatchFixSource = 'cell' | 'suggest' | 'auto' | 'replace' | 'pick' | 'choice' | 'undo';
export interface DictBatchEdit {
  n: number;
  values?: DictRowValues;
  pick?: number | null;
  choice?: DictRowChoice | null;
  unuseWhy?: string;
  /** null = 항목 ID를 지우고 새 항목으로(BH-excel-import-087), 문자열 = 사전의 같은 이름 항목(dupOf) 변경으로(088) */
  itemId?: string | null;
}
export interface DictBatchFixes {
  source: DictBatchFixSource;
  preview?: boolean;
  edits: DictBatchEdit[];
}
export interface DictBatchFixResult {
  rev: number;
  fixRev: number;
  counts: DictBatchCounts;
  rows: DictBatchRow[];
  skipped: Array<{ n: number; why: string }>;
}

export interface DictBatchRowPage {
  items: DictBatchRow[];
  nextCursor: string | null;
  total: number;
}

/** 6단계 — 결재 항목(rules dictBatchItems · 계약 DictBatchItem). 단어 · 도메인 · 용어는 행 하나 = 항목 하나, 코드값은 코드 그룹 하나 = 항목 하나 */
export interface DictBatchItem {
  key: string;
  kind: DictBatchKind;
  op: 'add' | 'change' | 'retire';
  id?: string;
  ver?: number;
  name: string;
  abbr?: string;
  eng?: string;
  dom?: string;
  desc?: string;
  why?: string;
  parts?: string[];
  vals?: Array<{ v: string; nm: string; ord: number }>;
  rows: number[];
}
/** 결재 문서 행 숫자(domain DictBatchDocSub) */
export interface DictBatchDocSub {
  new: number;
  chg: number;
  pick: number;
  conflict: number;
  unuse: number;
  hold: number;
  ex: number;
}
/** GET /dict-batches/{id}/plan — 신청 계획(목업 plan) · 바구니로 보내기 항목 · 막는 이유 · 입력 지문 */
export interface DictBatchPlan {
  sub: DictBatchDocSub;
  items: DictBatchItem[];
  blocks: string[];
  token: string;
}
/** POST /dict-batches/{id}/submit 본문 */
export interface DictBatchSubmit {
  token: string;
  why: string;
  ackWarn: boolean;
  cc?: string[];
}
export interface DictBatchSubmitResult {
  batch: DictBatch;
  docs: DictBatchDoc[];
}
/** POST /dict-batches/{id}/verify — 반영된 행을 지금 사전과 견준 결과. 다른 행은 200건까지, 수는 diff가 전부 센다 */
export type { DictBatchVerifyResult } from '@neodb/api-client';
