/**
 * 가져오기(intake) 계약 — T-P2-301 엑셀 정의서 가져오기(26-erd-excel-import · 목업 import-excel.html · 설계 §5.4 · §13.7 · §13.1).
 * DB 검사 목록(packages/db schema-intake.ts의 *_DB)과 같아야 한다 — packages/db/test/intake.test.ts가 비교한다.
 * 머리글 명세(HeaderSpec)는 공용 헤더 매핑(@neodb/rules mapHeaders)이 읽는다 — 사전 엑셀 일괄(P3 SC-13)도 같은 모양으로 명세를 둔다.
 */
import type { ModelBatchKind } from './model-store.js';

/**
 * 묶음 종류 — 엑셀 정의서(model_def) · DDL(ddl — T-P5-101, W2) · DB 카탈로그(dbcat — T-P5-208 C3-5: 판의 DB에만 있는 테이블을 업무 영역 작업 버전에
 * 추가, 파일 칸 = ‘DB 카탈로그 <판>’ · 입력 근거 = 판 id, 0044). 사전 일괄(P3)은 별도 표
 */
export const INTAKE_BATCH_KINDS = ['model_def', 'ddl', 'dbcat'] as const;
export type IntakeBatchKind = (typeof INTAKE_BATCH_KINDS)[number];

/**
 * 공유 적용(modelImportsCommit)이 남기는 변경 묶음 종류 — 출처별(W-1 · S-20 ‘엑셀과 같은 규칙’, T-P5-101 TP5101-09).
 * 출처와 상관없이 적용 직전 before_import 시점을 남긴다(이름표 = importCheckpointLabel).
 */
export const IMPORT_CHANGE_BATCH_KIND = { model_def: 'import_excel', ddl: 'import_ddl', dbcat: 'import_dbcat' } as const satisfies Record<IntakeBatchKind, ModelBatchKind>;

const IMPORT_SOURCE_LABEL: Readonly<Record<IntakeBatchKind, string>> = { model_def: '엑셀', ddl: 'DDL', dbcat: 'DB 카탈로그' };

/** before_import 시점 이름표 — ‘엑셀 가져오기 전 — 파일’ · ‘DDL 가져오기 전 — 파일’ */
export function importCheckpointLabel(kind: IntakeBatchKind, fileName: string): string {
  return `${IMPORT_SOURCE_LABEL[kind]} 가져오기 전 — ${fileName}`;
}

/**
 * 묶음 상태. reading(읽는 중 — progress) → ready(미리보기 가능) | failed(파일 자체 오류 · 한도 초과 — error_code) →
 * applying(적용 중) → applied(적용됨 — change_batch_id) → undone(가져오기 취소됨). 적용 전 버리기 = discarded.
 * 가져오기 이력(26 §8-1 ‘상태 적용/취소됨’)은 applied · undone 묶음을 보인다(F-026: 파일 오류로 failed가 된 묶음도 이력에 남길지는 302 · 303 화면 판단 — 행은 남는다).
 */
export const INTAKE_STATUSES = ['reading', 'ready', 'failed', 'applying', 'applied', 'discarded', 'undone'] as const;
export type IntakeStatus = (typeof INTAKE_STATUSES)[number];

/** 가져올 위치 — 새 업무 영역(기본, 처음 업로드) · 기존 업무 영역(추가만, M-4) */
export const IMPORT_TARGETS = ['new_area', 'existing_area'] as const;
export type ImportTarget = (typeof IMPORT_TARGETS)[number];

/**
 * 문제 탭 구분(목업 import-excel.html 460줄 LV): err = 오류(막음 — whole이면 파일 전체), excluded = 오류 · 제외(그 테이블만 뺌, 26 §8-3),
 * skip = 이미 있음 · 건너뜀(355줄 — 중립 회색), warn = 경고(가져온 뒤 모델 검증에서 다시 봄).
 */
export const IMPORT_ISSUE_LEVELS = ['err', 'excluded', 'skip', 'warn'] as const;
export type ImportIssueLevel = (typeof IMPORT_ISSUE_LEVELS)[number];

export interface ImportIssueDef {
  /** 기본 단계 — 행 단위 err는 ‘막힌 테이블만 빼고 가져오기’를 고르면 excluded로 저장한다 */
  lv: ImportIssueLevel;
  /** 파일 자체 오류 · 시스템 테이블명 유일 = 전체를 막는다(26 §8-3) */
  whole: boolean;
  /** 화면 문구(목업 그대로) — `{이름}` 자리표시는 batch_issues.params로 채운다 */
  msg: string;
  /** 문구에 없는 params 칸(화면 · 결과 파일이 쓰는 값) */
  extra?: readonly string[];
  /** 근거 — 목업 줄 · 문서 절 */
  basis: string;
}

const MX = 'mockups/import-excel.html';

/** ‘관계 없이 컬럼만’ 꼬리(목업 import-excel.html 279줄 NOREL) — 참조 경고 문구 끝(F-396 · rules NOREL과 같은 글자) */
export const IMPORT_NOREL = '관계 없이 컬럼만 가져옵니다(모델 검증에서 ‘관계 없는 FK 후보’로 다시 봅니다)';
const NOREL = IMPORT_NOREL;

/**
 * 문제 코드 — 문구는 목업 그대로(26 §3-1 · 목업 236 ~ 360줄). 행 · 열 · 시트는 batch_issues 칸에, 값은 params에.
 * 302가 읽기 · 검증을 만들며 코드가 더 필요하면 계약 담당에게 요청한다(추측으로 늘리지 않음).
 */
export const IMPORT_ISSUE_CODES = {
  // 파일 자체 — 전체를 막는다
  FILE_UNREADABLE: { lv: 'err', whole: true, msg: '파일을 읽을 수 없습니다 — .xlsx로 저장해 다시 올리세요', basis: '26 §3-1 첫 행' },
  FILE_UNZIP_TOO_LARGE: { lv: 'err', whole: true, msg: '파일을 읽을 수 없습니다 — .xlsx로 저장해 다시 올리세요', basis: '26 §2 ③(압축 해제 크기 SWS 100MiB) · 설계 §13.7' },
  FILE_TOO_MANY_CELLS: { lv: 'err', whole: true, msg: '파일을 읽을 수 없습니다 — .xlsx로 저장해 다시 올리세요', basis: '설계 §13.7(셀 수 · 행 수 상한 — MODEL_DEF_LIMITS)' },
  FILE_READ_TIMEOUT: { lv: 'err', whole: true, msg: '파일을 읽을 수 없습니다 — .xlsx로 저장해 다시 올리세요', basis: '설계 §13.7(처리 시간 상한)' },
  HEADER_MISSING: { lv: 'err', whole: true, msg: '필수 열 ‘{label}’이 없습니다 — 1행 머리글을 양식대로 두세요', basis: `${MX} 240줄` },
  NO_DATA: { lv: 'err', whole: true, msg: '테이블 데이터가 없습니다 — ‘테이블 설계’ 시트에 한 행 이상 쓰세요', basis: `${MX} 248줄` },
  SYSTEM_TABLE_TAKEN: { lv: 'err', whole: true, msg: '‘{table}’은 같은 시스템 다른 업무 영역({where})에 있습니다. 물리명은 시스템 안에서 유일해야 합니다', basis: '26 §3-1(Q-F4 · F-013 · F-08) · §8-3' },
  // 행 단위 오류 — 그 테이블을 막는다(빼고 가져오기 가능)
  TABLE_NAME_NOT_REPEATED: { lv: 'err', whole: false, msg: '테이블 물리명은 모든 행에 반복해서 씁니다', basis: `${MX} 311줄 이후 check()` },
  FIRST_TABLE_NAME_EMPTY: { lv: 'err', whole: false, msg: '이 시트 첫 테이블의 물리명이 비어 있습니다', basis: `${MX} check() — 예전 양식` },
  REQUIRED_CELL_EMPTY: { lv: 'err', whole: false, msg: '{label}이 비어 있습니다', basis: `${MX} check() · 26 §3-1(필수 칸 빈 행)` },
  DUP_ENTITY_NAME: { lv: 'err', whole: false, msg: '엔터티명 {name} — {rows} 중복({why})', basis: '26 §3-1 엔터티 중복' },
  DUP_TABLE_NAME: { lv: 'err', whole: false, msg: '테이블명 {name} — {rows} 중복({why})', basis: '26 §3-1 테이블 물리명 중복' },
  DUP_ATTR_NAME: { lv: 'err', whole: false, msg: '속성명 {name} — {rows} 중복({why})', basis: '26 §3-1 속성 중복' },
  DUP_COLUMN_NAME: { lv: 'err', whole: false, msg: '컬럼명 {name} — {rows} 중복({why})', basis: '26 §3-1 컬럼 물리명 중복' },
  CASE_ONLY_DIFF: { lv: 'err', whole: false, msg: '{a} {b} 대소문자만 다릅니다', basis: `${MX} check() · 26 §3-1 대소문자만 다른 테이블명` },
  // 건너뜀
  EXISTING_SKIPPED: { lv: 'skip', whole: false, msg: '{table}({name}) — 이미 있음 · 건너뜀: {where}', basis: `${MX} 355줄 · 26 §8-2` },
  // 경고 — 가져온 뒤 모델 검증에서 다시 본다
  SHEET_INDEX_SKIPPED: { lv: 'warn', whole: false, msg: '인덱스 시트는 가져오지 않습니다 — 모델 화면에서 편집하세요', basis: `${MX} 238줄` },
  LEGACY_TEMPLATE: { lv: 'warn', whole: false, msg: '예전 양식으로 읽었습니다 — 테이블 물리명이 빈 행은 바로 위 테이블에 붙습니다. 표준용어 · 원천 열은 가져오지 않습니다', basis: `${MX} 243줄` },
  TABLE_LOGICAL_DIFFERS: { lv: 'warn', whole: false, msg: '‘{table}’의 논리명이 {firstRow}행(‘{first}’)과 다릅니다 — {firstRow}행 값으로 가져옵니다', extra: ['value'], basis: `${MX} 316줄 — firstRow = 채택한 첫 행, 비교 행은 batch_issues.row, value = 그 행의 값(빈칸이면 first도 ‘빈칸’)` },
  TABLE_DESC_DIFFERS: { lv: 'warn', whole: false, msg: '‘{table}’의 설명이 {firstRow}행과 다릅니다 — {firstRow}행 값으로 가져옵니다', extra: ['value'], basis: `${MX} 317줄 — firstRow = 채택한 첫 행, 비교 행은 batch_issues.row, value = 그 행의 값` },
  LENGTH_NOT_NUMBER: { lv: 'warn', whole: false, msg: '길이 · 소수점 자리수가 숫자가 아닙니다 — 원본 그대로 가져옵니다', basis: `${MX} check()` },
  LENGTH_MISSING: { lv: 'warn', whole: false, msg: '{type}에 길이가 없습니다', basis: `${MX} check()` },
  TYPE_NOT_MAPPED: { lv: 'warn', whole: false, msg: '{type} 이 시스템({dbms})의 데이터타입 매핑에 없는 타입입니다 — 그대로 가져옵니다', basis: `${MX} check()` },
  NAME_TOO_LONG: { lv: 'warn', whole: false, msg: '{max}자를 넘습니다({dbms} 이름 길이)', basis: `${MX} check()` },
  RESERVED_WORD: { lv: 'warn', whole: false, msg: '{name} 예약어입니다', basis: `${MX} check()` },
  FLAG_NOT_YN: { lv: 'warn', whole: false, msg: '‘{value}’ — {label}는 Y 또는 빈칸으로 쓰세요(아님으로 읽었습니다)', basis: `${MX} check() — PK · 필수` },
  ENTITY_NAME_OTHER_AREA: { lv: 'warn', whole: false, msg: '엔터티명 {name}이 같은 시스템 다른 업무 영역({where})에 있습니다 — 가져온 뒤 이름을 구분하세요', basis: '26 §3-1 표 아래 문단(처음 업로드 논리명은 경고)' },
  // F-396 — rules MODEL_DEF_EXTRA_ISSUES에서 옮김(문구 · 코드 그대로). 참조 문제는 관계 없이 컬럼만 가져오고 fkCand를 남긴다(목업 374 ~ 397줄)
  NO_PK_TABLE: { lv: 'warn', whole: false, msg: '{table}에 PK가 없습니다', basis: `${MX} 333줄` },
  REF_PAIR_INCOMPLETE: { lv: 'warn', whole: false, msg: `참조 테이블과 참조 컬럼을 함께 입력하세요 — ${NOREL}`, basis: `${MX} 374줄` },
  REF_TABLE_NOT_FOUND: { lv: 'warn', whole: false, msg: `참조 테이블 {table} 이 파일에도{inTarget} 같은 시스템의 다른 영역에도 없습니다 — ${NOREL}`, basis: `${MX} 376줄 — table = ‘이름’ + 조사, inTarget = ‘ 대상 영역에도’ 또는 빈칸` },
  REF_COLUMN_NOT_FOUND: { lv: 'warn', whole: false, msg: `참조 컬럼 {column} ‘{parent}’에 없습니다 — ${NOREL}`, basis: `${MX} 377줄 — column = ‘이름’ + 조사` },
  REF_NOT_PK: { lv: 'warn', whole: false, msg: `참조 대상 {ref} PK가 아닙니다 — ${NOREL}`, basis: `${MX} 378줄 — ref = ‘표.컬럼’ + 조사` },
  REF_TYPE_MISMATCH: { lv: 'warn', whole: false, msg: `참조 컬럼과 타입이 맞지 않습니다({type} / {parentType}) — ${NOREL}`, basis: `${MX} 379줄` },
  REF_TYPE_UNKNOWN: { lv: 'warn', whole: false, msg: `참조 컬럼과 타입 계열을 판정할 수 없습니다({type} / {parentType}) — ${NOREL}`, basis: `${MX} 380줄(R2-16)` },
  REF_PARTIAL_PK: { lv: 'warn', whole: false, msg: `‘{parent}’의 PK {count}개 중 일부만 참조합니다(빠진 키: {missing}) — ${NOREL}`, basis: `${MX} 384줄(Z-07)` },
  REF_OTHER_UNAVAILABLE: { lv: 'warn', whole: false, msg: `{why} — ${NOREL}`, basis: `${MX} 368 · 390줄 — 다른 영역 확정본 없음` },
  REF_OTHER_NOT_TAKEN: { lv: 'warn', whole: false, msg: `{area} › {parent}을(를) 참조로 가져오지 않습니다 — ${NOREL}`, basis: `${MX} 391줄` },
  // 사전 엑셀 일괄(T-P3-101 · SC-13) — 파일 자체 오류(전체 막음). 행 단위 문제는 규칙 ID(DICT_BATCH_RULES)로 dict_batch_rows에
  FILE_TOO_MANY_ROWS: { lv: 'err', whole: true, msg: '올릴 수 없습니다 — {rows}행 · 상한 10만 행을 넘었습니다(파일 {size}). 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.', basis: 'mockups/excel-import.html 576줄 · F-418(데이터 행 — 머리글 제외)' },
  // DDL 가져오기(T-P5-101) — 파서 결과를 엑셀과 같은 검사(@neodb/rules checkDdl)에 넣을 때. row = DDL 줄 번호
  DDL_NO_TABLE: { lv: 'err', whole: true, msg: 'CREATE TABLE 문을 찾지 못했습니다', basis: '목업 import.html parse() — 테이블이 없으면 ‘읽기 실패’' },
  DDL_TABLE_SYNTAX: { lv: 'warn', whole: false, msg: '테이블 {table}에서 읽을 수 없는 줄을 버리고 나머지를 가져옵니다 — {lines}', basis: '목업 import.html parse() 131 ~ 137줄 ‘읽을 수 없는 줄’ — 그 줄만 버리고 테이블은 유지, preview() 210 ~ 226줄 ‘일부 경고’(T-P5-101 TP5101-01). lines = ‘n줄 ‘원문 앞부분’’ · 로 이음' },
  CSV_ENCODING_BROKEN: { lv: 'err', whole: true, msg: '글자가 깨졌습니다 — CSV를 UTF-8로 저장해 다시 올리세요', basis: 'ux/07 E2 왕복 계약(인코딩 — UTF-8 · CP949 자동 판별, 깨진 글자 감지 시 차단)' },
} as const satisfies Record<string, ImportIssueDef>;
export type ImportIssueCode = keyof typeof IMPORT_ISSUE_CODES;

/** 문제 코드의 params 칸 = 문구 자리표시 + extra(302가 채워 batch_issues.params에) */
export function importIssueParams(code: ImportIssueCode): string[] {
  const d: ImportIssueDef = IMPORT_ISSUE_CODES[code];
  return [...new Set([...[...d.msg.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!), ...(d.extra ?? [])])];
}

export function importIssueLevelOf(code: ImportIssueCode): ImportIssueLevel {
  return IMPORT_ISSUE_CODES[code].lv;
}

/** 머리글 명세 — 공용 헤더 매핑(@neodb/rules mapHeaders)의 입력. 비교는 앞뒤 공백 제거 · NFC · 라틴 대소문자 무시 */
export interface HeaderSpec<K extends string = string> {
  /** 가져오는 키(양식 열 순서) */
  keys: readonly K[];
  /** 키 → 화면 라벨(양식 머리글) */
  labels: Readonly<Record<K, string>>;
  /** 없으면 파일 오류(HEADER_MISSING) — 화면 ‘필수 항목 n/m 연결’ */
  required: readonly K[];
  /** 머리글 → 키(라벨 · 키 자신 · 별칭). 값은 keys 또는 legacyKeys · inverted의 키 */
  aliases: Readonly<Record<string, string>>;
  /** 이 키가 하나라도 있으면 예전 양식(가져오지 않는 열) */
  legacyKeys: readonly string[];
  /** 뜻이 반대인 Y/N 열 → 대상 키(대상 열이 없을 때만 N → Y, 그 밖 → 빈 값) */
  inverted: Readonly<Record<string, string>>;
}

const MODEL_DEF_KEYS = [
  'table_name', 'table_logical_name', 'table_description', 'column_name', 'column_logical_name', 'data_type', 'length', 'scale',
  'pk_yn', 'required', 'default_value', 'description', 'fk_ref_table', 'fk_ref_column',
] as const;
export type ModelDefKey = (typeof MODEL_DEF_KEYS)[number];

const MODEL_DEF_LABELS: Record<ModelDefKey, string> = {
  table_name: '테이블 물리명', table_logical_name: '테이블 논리명', table_description: '테이블 설명', column_name: '컬럼 물리명',
  column_logical_name: '컬럼 논리명', data_type: '컬럼 타입', length: '길이', scale: '소수점 자리수', pk_yn: 'PK', required: '필수',
  default_value: '기본값', description: '컬럼 설명', fk_ref_table: '참조 테이블', fk_ref_column: '참조 컬럼',
};

/**
 * 엑셀 정의서 머리글 명세 — 목업 import-excel.html 156 ~ 159줄(KEYS · LABEL · REQ · ALIAS) 그대로.
 * 라벨 · 키 자신은 별칭. NOT NULL 계열 → 필수(26 §1). 예전 18열 양식: NULL 허용 여부(뜻 반대 — N = 필수) · 표준용어 · 원천 열(가져오지 않음, 243줄).
 * 목업 별칭의 ‘NOT NULL’ · ‘Not NULL’ · ‘not null’은 대소문자 무시 비교 하나로 합친다(조정자 판단).
 */
export const MODEL_DEF_HEADER_SPEC: HeaderSpec<ModelDefKey> = {
  keys: MODEL_DEF_KEYS,
  labels: MODEL_DEF_LABELS,
  required: ['table_name', 'column_name', 'column_logical_name', 'data_type'],
  aliases: {
    ...Object.fromEntries(MODEL_DEF_KEYS.flatMap((k) => [[MODEL_DEF_LABELS[k], k], [k, k]])),
    'NOT NULL': 'required', not_null: 'required',
    'NULL 허용 여부': 'nullable', nullable: 'nullable',
    표준용어명: 'std_term', '표준용어 영문약어명': 'std_abbr', '원천 테이블': 'src_table', '원천 컬럼': 'src_col',
  },
  legacyKeys: ['std_term', 'std_abbr', 'src_table', 'src_col'],
  inverted: { nullable: 'required' },
};

/** 데이터가 아닌 시트 — 첫 행에 테이블 물리명 머리글이 없으면 건너뛴다(목업 160 · 236줄). ‘인덱스’ 시트는 경고 뒤 뺀다(SHEET_INDEX_SKIPPED) */
export const MODEL_DEF_SKIP_SHEETS = ['ERD', '작성가이드', '검사 요약'] as const;
export const MODEL_DEF_INDEX_SHEET = '인덱스';

/**
 * 한도 — fileBytes 10MiB(목업 777줄) · unzippedBytes 100MiB(26 §2 ③ SWS).
 * rows · cells · readMs는 조정자 판단(§13.7이 상한을 요구하나 숫자 근거 없음 — 302가 측정한 뒤 조정).
 * 설계 §5.4 ‘20MB · 10만 행’은 사전 엑셀 일괄 기준이라 여기 쓰지 않는다(§13 우선 — DICT_BATCH_LIMITS).
 * rows = **데이터 행**(머리글 제외 — F-418): 읽은 줄 수는 isOverRowLimit({ readRows, headerRows }, rows)로 비교한다.
 */
export const MODEL_DEF_LIMITS = {
  fileBytes: 10 * 1024 * 1024,
  unzippedBytes: 100 * 1024 * 1024,
  rows: 100_000,
  cells: 2_000_000,
  readMs: 120_000,
} as const;

/** 업로드 파일 이름 확장자 — .xlsx만(목업 776줄) */
export const MODEL_DEF_FILE_EXT = '.xlsx';

export const FILE_SHA256_RE = /^[0-9a-f]{64}$/;
export function isFileSha256(s: string): boolean {
  return FILE_SHA256_RE.test(s);
}

/** 불변 저장 키 — 인프라 03 §6.2 `uploads/<yyyy>/<mm>/<sha256>.xlsx`(UTC 연월). 같은 파일은 같은 키(내용 주소) */
export function uploadFileKey(sha256: string, at: Date): string {
  if (!isFileSha256(sha256)) throw new Error('파일 해시는 소문자 16진수 64자입니다');
  const mm = String(at.getUTCMonth() + 1).padStart(2, '0');
  return `uploads/${at.getUTCFullYear()}/${mm}/${sha256}${MODEL_DEF_FILE_EXT}`;
}

/**
 * 판정 근거(§13.7 ‘입력 근거 고정’) — 묶음에 함께 남겨 적용 직전 다시 판정할 때 무엇이 바뀌었는지 가린다(basisChanges).
 * namingTemplateId · namingTemplateVer = 시스템이 쓰는 명명 템플릿(catalog.systems naming_template_id · naming_template_ver → naming_templates (id, ver)).
 * typeMapRev = 시스템 타입 매핑 rev(types.type_maps.rev — 행이 없으면 기본 매핑이라 null).
 * editionVer · rulesVer · dictRev는 P3 사전 세대 전까지 null(자리만).
 */
export interface ImportBasis {
  namingTemplateId: string | null;
  namingTemplateVer: number | null;
  typeMapRev: number | null;
  editionVer: number | null;
  rulesVer: string | null;
  dictRev: number | null;
}

export const IMPORT_BASIS_KEYS = ['namingTemplateId', 'namingTemplateVer', 'typeMapRev', 'editionVer', 'rulesVer', 'dictRev'] as const satisfies readonly (keyof ImportBasis)[];

/** 두 근거에서 다른 칸(IMPORT_BASIS_KEYS 순서). 하나라도 있으면 다시 판정한 계획을 비교하고, 계획이 다르면 IMPORT_PLAN_CHANGED detail.basis에 이 목록 */
export function basisChanges(before: ImportBasis, now: ImportBasis): (keyof ImportBasis)[] {
  return IMPORT_BASIS_KEYS.filter((k) => (before[k] ?? null) !== (now[k] ?? null));
}

/** 사용자 선택(26 §8-2 · §8-3) — PUT choices로 바꾸면 다시 계획한다 */
export interface ImportChoices {
  /** 막힌 테이블만 빼고 가져오기 — **새 영역만** 고른다(26 §8-3 W-8). 기존 영역은 막힌 테이블을 자동으로 뺀다(R2-06) — 값은 무시 */
  skipBlocked: boolean;
  /** 참조로 가져오기(다른 영역 엔터티를 참조 엔터티로) — 표 물리명 목록 */
  asReference: string[];
  /** 되살리기 대상 표 물리명 → revive(원래 엔터티로 되살리기, 기본) | new(새로 추가) */
  revive: Record<string, 'revive' | 'new'>;
}

export const DEFAULT_IMPORT_CHOICES: ImportChoices = { skipBlocked: false, asReference: [], revive: {} };

/** 초안 모양 버전 — 모양을 바꾸면 올리고, 옛 초안은 다시 읽는다 */
export const MODEL_DEF_DRAFT_VER = 1;

/** 파일 위치(시트 · 1부터 행) */
export interface SourceAt {
  sheet: string;
  row: number;
}

/** 쓰지 않은 값 하나와 그 출처 행(26 §3-1 · A-5 — 첫 행 값을 채택하고 나머지는 모델 검증에서 행마다 고른다) */
export interface DraftAlt {
  value: string;
  at: SourceAt;
}

/** 초안 컬럼 — 타입 · 길이 · 소수점은 따로(26 §1 저장 — `NUMBER(5,2)`는 나눠 넣음) */
export interface ModelDefDraftColumn {
  phys: string;
  logical: string;
  /** 타입명(길이 뺀 것) */
  t: string;
  len: string | null;
  scale: string | null;
  pk: boolean;
  required: boolean;
  defaultValue: string | null;
  desc: string | null;
  /** 참조 열(관계 후보 — 관계를 못 만들면 모델 검증에서 다시 보인다) */
  fkCand: { table: string; column: string | null } | null;
  at: SourceAt;
}

/**
 * 초안 테이블. logical · desc = 채택한 첫 행 값(at). 다른 행의 다른 값은 버리지 않고 대안 목록으로 둔다 —
 * 목업 566 · 576줄 xDiff { n: 논리명 대안, d: 설명 대안 }(같은 값은 한 번). 적용 때 엔터티 xDiff로 옮긴다.
 */
export interface ModelDefDraftTable {
  phys: string;
  logical: string;
  desc: string | null;
  logicalAlts: DraftAlt[];
  descAlts: DraftAlt[];
  columns: ModelDefDraftColumn[];
  at: SourceAt;
}

/**
 * 모델 초안 — 파일 중립 모양(model-doc 모양이 아님, 조정자 판단). 안정 id는 적용 때 newId로 발급하고 되살리기는 원래 id(§5.4).
 * 변환(행 → 초안) 시험은 302 몫.
 */
export interface ModelDefDraft {
  ver: typeof MODEL_DEF_DRAFT_VER;
  tables: ModelDefDraftTable[];
}

export type ModelDefPlanAction = 'add' | 'skip' | 'revive' | 'exclude';

/**
 * 일치 대상 — 작업본(working) 또는 유효 확정본(confirmed)의 엔터티. ver = 확정본이면 그 버전.
 * samePhys = 물리명이 같음(아니면 논리명 일치). fileDiff = 이 대상과 파일의 다른 점(26 §8-2 — 컬럼 추가 · 빠짐 · 타입 · 길이 · 필수 · PK · 논리명 · 설명),
 * 엔터티 내용을 읽을 수 없으면(확정본 사본 없음 등) null. 저장 계획은 대상마다 차이를 두고, 응답은 볼 수 있는 대상 하나의 차이만 고른다(viewPlan).
 */
export interface PlanMatch {
  areaId: string;
  entityId: string;
  source: 'working' | 'confirmed';
  ver: number | null;
  samePhys: boolean;
  fileDiff: string[] | null;
}

/** 되살리기 후보 — 지운 항목(deleted, 작업본) · 기준 확정본에만 있음(confirmed) */
export interface PlanRevive {
  source: 'deleted' | 'confirmed';
  entityId: string;
  ver: number | null;
}

/**
 * 저장 계획의 테이블(서버 비교용 — 열람 범위로 거르지 않은 전체). 목업 planSig()(434 · 435줄)와 같은 비교 범위.
 * revive = 되살리기 후보(없으면 null), reviveChoice = 후보가 있을 때 사용자 선택(revive = 원래 엔터티로 · new = 새로 추가, 후보 없으면 null).
 * action: revive 선택이면 'revive', new 선택이면 'add'.
 */
export interface ModelDefPlanTable {
  phys: string;
  action: ModelDefPlanAction;
  /** 건너뜀 · 일치 판정 대상 전체(같은 시스템 모든 영역 — 범위 밖 포함) */
  matches: PlanMatch[];
  revive: PlanRevive | null;
  reviveChoice: 'revive' | 'new' | null;
  /** 제외 · 건너뜀 이유 문제 번호(batch_issues.n) */
  issues: number[];
}

/**
 * 파일 참조 열로 만들 관계(목업 rels — 385 ~ 397줄). parentKind: file = 같은 파일의 테이블 · target = 대상 영역의 기존 엔터티(기존 부모 연결) ·
 * other = 같은 시스템 다른 영역 엔터티(참조로 가져오기). columns = 연결 컬럼(자식 컬럼 → 부모 컬럼, 파일 순서).
 * status new = 만든다 · skip = 자식 테이블이 빠져 만들지 않음. take = 사용자가 고름(other만 끌 수 있다 — 나머지는 항상 true).
 */
export interface PlanRelation {
  child: string;
  parentKind: 'file' | 'target' | 'other';
  parentPhys: string;
  /** target · other의 영역 id(file은 null) */
  parentAreaId: string | null;
  /** 부모 엔터티 id(file은 적용 때 발급이라 null) */
  parentEntityId: string | null;
  columns: Array<{ col: string; parentCol: string }>;
  status: 'new' | 'skip';
  take: boolean;
}

/** 관계 키 — 목업 `${t.p}|${par.area || par.kind}|${par.p}|${cols}`(연결 컬럼 포함) */
export function planRelationKey(r: PlanRelation): string {
  return `${r.child}|${r.parentAreaId ?? r.parentKind}|${r.parentPhys}|${r.columns.map((c) => c.col).join(',')}`;
}

export interface ModelDefPlanSummary {
  ok: number;
  excluded: number;
  dup: number;
  skipped: number;
  revived: number;
  columns: number;
  relations: number;
  /** 전체를 막는 오류 수(whole) */
  blocking: number;
  /** 테이블만 막는 오류 수 */
  errors: number;
  warns: number;
  /** 사전 기준 표준 예상(T-P2-G6F18 · BH-import-excel-090) — 선택 칸: 옛 계획 · 아직 계산 안 함은 칸 없음 */
  stdEst?: ImportStdEst;
}

/** 미등록 단어 미리 보기 개수 — 목업 import-excel.html 493줄 [...unk].slice(0, 5)(넘으면 화면이 ‘ …’) */
export const IMPORT_STD_EST_WORDS_MAX = 5;
/** 예상 표준률 경고 기준(%) — 목업 import-excel.html 485줄 LOW_STD, 미만이면 경고 띠 + [사전 엑셀 일괄] */
export const IMPORT_STD_EST_LOW = 50;

/**
 * 사전 기준 표준 예상(목업 import-excel.html 486 ~ 493줄 drawStd — 띠 ‘사전 기준 표준 예상 n%(가져올 컬럼 N개 중 m개가 사전 용어) · 사전에 없는 용어(단어는 있음) n개 ·
 * 미등록 단어 n개(앞 5개 …)’). 대상 = 반영 가능한 테이블(오류 · 중복 · 이미 있음 제외 — t.ok)의 컬럼. 표준률 = round(term × 100 / cols) — 화면이 계산한다.
 * cols 0이면 띠를 숨김. 파일 전체가 막히면(summary.blocking > 0) 화면은 이 값 대신 ‘막힘(가져올 컬럼 0개)’ 문구.
 */
export interface ImportStdEst {
  /** 가져올 컬럼 수(N) */
  cols: number;
  /** 컬럼 이름이 사전의 ‘사용’ 상태 용어와 같은 수(m — F-11) */
  term: number;
  /** 용어는 없지만 단어로 모두 나뉘는 수(사전에 없는 용어 — 단어는 있음, decompose ok) */
  comb: number;
  /** 미등록 단어 수(서로 다른 단어 — 중복 없이) */
  unreg: number;
  /** 미등록 단어 앞 IMPORT_STD_EST_WORDS_MAX개(처음 나온 순) */
  unregWords: string[];
  /**
   * 호출자가 볼 수 있는 결재 중인 단어 · 용어 추가 신청 문서 수(U-23 — 0이면 문구 없음).
   * 설계 §13.2 — 집계에도 문서 열람 필터: 결재 열람 판정(rules canUserSeeDoc · docMatchesVisibility)과
   * 같은 규칙으로 거른 뒤 센다. 볼 수 없는 신청은 수에 들지 않는다.
   */
  pend: number;
}

/** 저장 계획(intake.model_drafts.plan — 응답에 그대로 내보내지 않는다. 응답은 viewPlan으로 거른 ModelDefPlanView) */
export interface ModelDefPlan {
  target: ImportTarget;
  /** 대상 영역(기존 영역 — 새 영역은 null). 차이 비교 대상 고르기(같은 영역 우선)에 쓴다 */
  areaId: string | null;
  tables: ModelDefPlanTable[];
  relations: PlanRelation[];
  summary: ModelDefPlanSummary;
}

/**
 * 적용 판정(26 §8-3 · R2-06 · 목업 432줄 need · 360줄):
 * blocked = 전체 막음 남음 · empty = 가져올 테이블 없음 → 둘 다 IMPORT_BLOCKED.
 * needChoice = **새 영역**에 막힌 테이블이 있는데 [막힌 테이블만 빼고 가져오기]를 고르지 않음 → IMPORT_BLOCKED.
 * 기존 영역은 막힌 테이블을 자동으로 빼고 정상 테이블을 적용한다(ok).
 */
export type ImportCommitGate = 'ok' | 'blocked' | 'empty' | 'needChoice';

export function importCommitGate(target: ImportTarget, s: Pick<ModelDefPlanSummary, 'ok' | 'excluded' | 'blocking' | 'errors'>, choices: Pick<ImportChoices, 'skipBlocked'>): ImportCommitGate {
  if (s.blocking > 0) return 'blocked';
  if (target === 'new_area' && (s.excluded > 0 || s.errors > 0) && !choices.skipBlocked) return 'needChoice';
  if (s.ok <= 0) return 'empty';
  return 'ok';
}

const sorted = (xs: string[]) => [...xs].sort();
const applied = (t: ModelDefPlanTable) => t.action === 'add' || t.action === 'revive';

/**
 * 계획 서명 — 적용 직전 다시 계산한 계획과 같은지(목업 planSig 434 · 435줄과 같은 범위):
 * add = 적용할 테이블 · out = 빼는 테이블 + 일치 대상 전체(area/id) 또는 ‘bad’ ·
 * link = 만들고(status new) 고른(take) 관계 전부 — 관계 키(연결 컬럼 포함) + 부모 엔터티 id ·
 * rev = 되살리기 후보가 있는 적용 테이블마다 출처/id 또는 ‘new’. seq · 순서 · 문제 번호 · 요약 · 차이 목록은 넣지 않는다.
 */
export function planSignature(p: ModelDefPlan): string {
  const add = sorted(p.tables.filter(applied).map((t) => t.phys));
  const out = sorted(p.tables.filter((t) => !applied(t))
    .map((t) => `${t.phys}:${t.matches.length ? sorted(t.matches.map((m) => `${m.areaId}/${m.entityId}`)).join(',') : 'bad'}`));
  const link = sorted(p.relations.filter((r) => r.status === 'new' && r.take).map((r) => `${planRelationKey(r)}>${r.parentEntityId ?? ''}`));
  const rev = sorted(p.tables.filter((t) => applied(t) && t.revive)
    .map((t) => `${t.phys}:${t.reviveChoice === 'new' ? 'new' : `${t.revive!.source}/${t.revive!.entityId}`}`));
  return JSON.stringify({ add, out, link, rev });
}

/** 응답용 일치 대상 — 차이 목록은 빼고(fileDiff는 테이블에 하나만) */
export type PlanMatchView = Omit<PlanMatch, 'fileDiff'>;

export interface ModelDefPlanTableView extends Omit<ModelDefPlanTable, 'matches'> {
  /** 열람 범위 안 일치 대상만 */
  matches: PlanMatchView[];
  /** 열람 범위 밖 일치 대상 수(‘열람 권한 밖의 업무 영역에 있습니다’) */
  hiddenMatches: number;
  /** 볼 수 있는 일치 대상 하나와 파일의 차이(목업 357줄 — 같은 영역 · 같은 물리명 우선, 아니면 볼 수 있고 내용을 읽은 첫 대상). 없으면 null */
  fileDiff: { areaId: string; entityId: string; items: string[] } | null;
}

export interface ModelDefPlanView extends Omit<ModelDefPlan, 'tables' | 'relations'> {
  tables: ModelDefPlanTableView[];
  /** 부모가 열람 범위 안인 관계만(file 부모는 항상) */
  relations: PlanRelation[];
  /** 열람 범위 밖 부모 관계 수 */
  hiddenRelations: number;
}

/**
 * 저장 계획 → 응답 모양(§13.2 · 26 §2 R2-01). visible = 보는 사람이 열람할 수 있는 영역 id.
 * 범위 밖 일치 · 관계는 빼고 개수만, 차이(fileDiff)는 **볼 수 있는 대상의 것만** — 범위 밖 엔터티의 이름 · 컬럼이 응답에 남지 않는다.
 */
export function viewPlan(p: ModelDefPlan, visible: ReadonlySet<string>): ModelDefPlanView {
  const relVisible = (r: PlanRelation) => r.parentAreaId === null || visible.has(r.parentAreaId);
  return {
    ...p,
    tables: p.tables.map((t) => {
      const shown = t.matches.filter((m) => visible.has(m.areaId));
      const pick = shown.find((m) => m.fileDiff && m.areaId === p.areaId && m.samePhys) ?? shown.find((m) => m.fileDiff);
      return {
        ...t,
        matches: shown.map(({ fileDiff: _d, ...m }) => m),
        hiddenMatches: t.matches.length - shown.length,
        fileDiff: pick ? { areaId: pick.areaId, entityId: pick.entityId, items: pick.fileDiff! } : null,
      };
    }),
    relations: p.relations.filter(relVisible),
    hiddenRelations: p.relations.filter((r) => !relVisible(r)).length,
  };
}

/**
 * 올리기 멱등 지문 본문(multipart) — 요청 지문 = 서버가 계산한 파일 SHA-256 + 정규화한 target · areaId · areaName.
 * 302는 이 결과를 db requestFingerprint의 body로 넘긴다(인터셉터의 req.body는 multipart에서 파일을 담지 못한다).
 * 같은 키 + 다른 파일(또는 다른 대상) → 409 CONFLICT_DUPLICATE(detail.reason idempotency_key_reused — 0006 규칙).
 * 정규화: target 기본 new_area · new_area면 areaId null + areaName NFC · 앞뒤 공백 제거 · existing_area면 areaName null + areaId 소문자.
 */
export function modelImportFingerprintBody(i: { fileSha256: string; target?: string | null; areaId?: string | null; areaName?: string | null }): {
  fileSha256: string; target: ImportTarget; areaId: string | null; areaName: string | null;
} {
  if (!isFileSha256(i.fileSha256)) throw new Error('파일 해시는 소문자 16진수 64자입니다');
  const target: ImportTarget = i.target == null || i.target === '' ? 'new_area' : (IMPORT_TARGETS as readonly string[]).includes(i.target) ? (i.target as ImportTarget) : (() => { throw new Error(`대상 값이 틀렸습니다: ${i.target}`); })();
  if (target === 'new_area') return { fileSha256: i.fileSha256, target, areaId: null, areaName: i.areaName == null ? null : i.areaName.normalize('NFC').trim() };
  return { fileSha256: i.fileSha256, target, areaId: i.areaId == null ? null : i.areaId.trim().toLowerCase(), areaName: null };
}
