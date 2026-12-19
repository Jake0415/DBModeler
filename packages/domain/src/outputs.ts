/**
 * outputs 계약(T-P2-701) — DDL 변환 · 게이트 B(출력 전 점검) · 준수율 · 내려받기 기록의 상수.
 * 기준: 설계 §5.5(rules.ddl · 점검 차단이면 내려받기 막음 · 공식 DDL = 확정 스냅샷 M-7) · §13.1(지운 항목 제외) · §13.7(산출물 판 기록),
 * 20-priority Q-3(게이트 B = 문법 오류 차단, 표준 위반 · FK 누락은 경고) · OQ-4(4종 DBMS), 목업 ddl.html 202 ~ 310줄 · app.js compOf 1789줄.
 * 순수 함수는 @neodb/rules(ddl · gateB · complianceOf). 이어받는 작업: 702(BE outputs) · 703(FE DDL · 산출물 화면) · 501(판정 투영 — STD_STATUSES를 따른다).
 */

/** DDL 프리셋 — 신규 생성 · 변경분(목업 #preset) */
export const DDL_PRESETS = ['create', 'alter'] as const;
export type DdlPreset = (typeof DDL_PRESETS)[number];

/** DDL 범위 — 업무 영역 전체 · 선택한 테이블 · 시스템 전체(조회용 — 게이트 B 차단, 목업 scope-chips) */
export const DDL_SCOPES = ['area', 'pick', 'sys'] as const;
export type DdlScope = (typeof DDL_SCOPES)[number];

/**
 * DDL 기준 사본 종류(M-7 · BH-ddl-032 ~ 038) — confirmed 확정본(공식, 내려받기 가능) · review 결재 중 제출 사본(검토용, 신청자 · 결재 담당자만) ·
 * work 작업본(미리보기만 — 내려받기 409) · ended 반려 · 회수 제출 사본(미리보기만 — 내려받기 409)
 */
export const DDL_BASIS_KINDS = ['confirmed', 'review', 'work', 'ended'] as const;
export type DdlBasisKind = (typeof DDL_BASIS_KINDS)[number];
/** 내려받기 · 공식 산출물을 만들 수 있는 기준(나머지는 409 CONFLICT_STATE) */
export const DDL_DOWNLOADABLE_BASIS: readonly DdlBasisKind[] = ['confirmed', 'review'];

/** 게이트 B 수준 — 차단(내려받기 · 복사 막음) · 경고(그대로 출력). 용어는 ‘차단 · 경고’로 통일(F-009) */
export const GATE_B_LEVELS = ['block', 'warn'] as const;
export type GateBLevel = (typeof GATE_B_LEVELS)[number];

/** 점검 행의 고칠 곳(BH-ddl-020) — model 모델에서 열기 · std 표준 맞추기 · null 위치 없음(범위 · 임시 이름 등) */
export type GateBFix = 'model' | 'std' | null;

/**
 * 게이트 B 규칙(안정 id) — lvl 'policy'는 검수 기준의 그 규칙 수준(block · warn)을 따른다.
 * msg = 문구 틀(자리표시 {이름}) — 목업 ddl.html draw() 문구 그대로. keys가 둘 이상이면 갈래(예: 테이블 · 컬럼)마다 문구가 다르다.
 */
export interface GateBRule {
  id: string;
  lvl: GateBLevel | 'policy';
  /** 이 규칙 행의 기본 고칠 곳 */
  fix: GateBFix;
  /** GATE_B_MESSAGES 키 */
  keys: readonly string[];
  /** 무엇을 보나(보고 · 화면 도움말용) */
  what: string;
}

export const GATE_B_MESSAGES = {
  'GB-SCOPE-SYS': '시스템 전체는 조회용입니다 — 업무 영역별로 출력하세요',
  'GB-EMPTY': '출력할 테이블이 없습니다 — 범위를 고르세요',
  'GB-TBL-PHYS': '{entity}: 테이블 물리명 {state}',
  'GB-COL-PHYS': '{entity}.{attr}: 물리명 {state}',
  'GB-COL-TYPE': '{entity}.{attr}: 타입 없음{detail}',
  'GB-INVARIANT': '{subject}: {message}',
  'GB-NAME-LEN': '{subject}: 이름 {name} {len}자 — {dbms} 상한 {max}자를 넘습니다',
  'GB-NAME-LEN.byte': '{subject}: 이름 {name} {len}바이트 — {dbms} 상한 {max}바이트를 넘습니다',
  'GB-RESERVED': "{subject}: 물리명 '{name}'은(는) {dbms} 예약어",
  'GB-RENAME-ORDER': '{entity}: {from} 이름 변경이 먼저 필요합니다 — 범위에 포함하세요({from} → {to})',
  'GB-RENAME-ORDER.col': '{entity}: 컬럼 {to}을(를) 쓰는 기존 컬럼의 이름 변경({from} → {next})이 이번 출력에 없습니다 — 그 컬럼 이름을 먼저 정리하세요',
  'GB-RENAME-TMP': '테이블 {name}: 맞바꾸기에 쓸 임시 이름을 고를 수 없습니다({prefix}_TMP$1~99가 모두 쓰임) — 이름을 정리한 뒤 다시 만드세요',
  'GB-RENAME-TMP.col': '{entity}: 컬럼 {name} 맞바꾸기에 쓸 임시 이름을 고를 수 없습니다 — 이름을 정리한 뒤 다시 만드세요',
  'GB-RENAME-DROPPED': '{entity}: {to}은(는) 지운 테이블의 이름이라 운영 DB에 남아 있습니다 — 그 테이블을 먼저 정리(DROP)하거나 다른 이름을 쓰세요',
  'GB-RENAME-DROPPED.col': '{entity}: 컬럼 {to}은(는) 지운 컬럼의 이름이라 운영 DB에 남아 있습니다 — 그 컬럼을 먼저 정리(DROP)하거나 다른 이름을 쓰세요',
  'GB-IDENT': '{subject}: 식별자 {name}을(를) {dbms}에서 따옴표 없이 쓸 수 없습니다',
  'GB-FK-SETNULL': '{child} → {parent}: 삭제 규칙이 ‘NULL로’인데 FK 컬럼 {cols}이(가) NOT NULL · PK입니다 — 삭제 규칙이나 컬럼 필수 여부를 고치세요',
  'GB-POLICY': '{subject}: {message}',
  'GB-STD-EXC': '{entity}.{attr}: 비표준 · 예외 사유 있음',
  'GB-STD-NONCOMP': '{entity}.{attr}: 미준수',
  'GB-FK-MISSING': '{child} → {parent}: FK 누락 · {why}',
  'GB-READD': '{entity}: 같은 테이블명으로 다시 추가됨 — 운영 데이터 확인 필요',
  'GB-READD.col': '{entity}.{attr}: 같은 컬럼명으로 다시 추가됨 — 운영 데이터 확인 필요',
} as const;
export type GateBMessageKey = keyof typeof GATE_B_MESSAGES;

export const GATE_B_RULES = [
  { id: 'GB-SCOPE-SYS', lvl: 'block', fix: null, keys: ['GB-SCOPE-SYS'], what: '시스템 전체 범위(조회용)' },
  { id: 'GB-EMPTY', lvl: 'block', fix: null, keys: ['GB-EMPTY'], what: '출력할 테이블 없음' },
  { id: 'GB-TBL-PHYS', lvl: 'block', fix: 'std', keys: ['GB-TBL-PHYS'], what: '테이블 물리명 없음 · 무효(^[A-Z][A-Z0-9_]*$ 아님 — 따옴표가 필요한 이름)' },
  { id: 'GB-COL-PHYS', lvl: 'block', fix: 'std', keys: ['GB-COL-PHYS'], what: '컬럼 물리명 없음 · 무효' },
  { id: 'GB-COL-TYPE', lvl: 'block', fix: 'model', keys: ['GB-COL-TYPE'], what: '타입 없음 · 매핑 없음(NO_MAP) · 길이 없음(NO_LENGTH)' },
  { id: 'GB-INVARIANT', lvl: 'block', fix: 'model', keys: ['GB-INVARIANT'], what: '모델 불변식(modelInvariants — 물리명 · 이름 중복, 대소문자 무시 · 미완성 FK)' },
  { id: 'GB-NAME-LEN', lvl: 'block', fix: 'std', keys: ['GB-NAME-LEN', 'GB-NAME-LEN.byte'], what: '테이블 · 컬럼 · 생성한 제약 이름이 DBMS 이름 길이 상한(DBMS_NAME_MAX) 초과 — 검수 기준 수준과 무관' },
  { id: 'GB-RESERVED', lvl: 'block', fix: 'std', keys: ['GB-RESERVED'], what: 'DBMS 예약어(Tibero = Oracle 표) — 검수 기준 수준과 무관' },
  { id: 'GB-RENAME-ORDER', lvl: 'block', fix: 'model', keys: ['GB-RENAME-ORDER', 'GB-RENAME-ORDER.col'], what: '선택한 테이블 + ALTER — 범위 밖 테이블 이름 변경이 먼저 필요(BH-ddl-040)' },
  { id: 'GB-RENAME-TMP', lvl: 'block', fix: null, keys: ['GB-RENAME-TMP', 'GB-RENAME-TMP.col'], what: '맞바꾸기 임시 이름 <이름>_TMP$1~99가 모두 쓰임(BH-ddl-041)' },
  { id: 'GB-RENAME-DROPPED', lvl: 'block', fix: 'model', keys: ['GB-RENAME-DROPPED', 'GB-RENAME-DROPPED.col'], what: 'ALTER — 직전 확정본에서 지운 테이블 · 컬럼의 이름으로 바꿈(DROP을 내지 않아 운영 DB에 그 이름이 남아 있음, TP2701-03)' },
  { id: 'GB-IDENT', lvl: 'block', fix: 'model', keys: ['GB-IDENT'], what: '스키마 · 명명 템플릿으로 만든 제약 이름이 DBMS의 따옴표 없는 식별자 규칙에 맞지 않음(TP2701-01)' },
  { id: 'GB-FK-SETNULL', lvl: 'block', fix: 'model', keys: ['GB-FK-SETNULL'], what: '삭제 규칙 ‘NULL로’인데 자식 FK 컬럼이 NOT NULL · PK(제약 추가 실패 — TP2701-04)' },
  { id: 'GB-POLICY', lvl: 'policy', fix: 'std', keys: ['GB-POLICY'], what: '검수 기준의 물리명 규칙(테이블명 · 컬럼명(물리)) — 그 규칙의 수준대로' },
  { id: 'GB-STD-EXC', lvl: 'warn', fix: 'model', keys: ['GB-STD-EXC'], what: '비표준 · 예외 사유 있음(표준 상태 ex)' },
  { id: 'GB-STD-NONCOMP', lvl: 'warn', fix: 'std', keys: ['GB-STD-NONCOMP'], what: '미준수(표준 상태 comb · unreg)' },
  { id: 'GB-FK-MISSING', lvl: 'warn', fix: 'model', keys: ['GB-FK-MISSING'], what: 'FK 누락(FK 포함일 때만, CREATE)' },
  { id: 'GB-READD', lvl: 'warn', fix: 'model', keys: ['GB-READD', 'GB-READD.col'], what: '같은 물리명 · 다른 id — 지우고 다시 추가(BH-ddl-037)' },
] as const satisfies readonly GateBRule[];
export type GateBRuleId = (typeof GATE_B_RULES)[number]['id'];

/**
 * F-411 계약 자리 — 타입 길이 줄임 점검(@neodb/rules physType reason CLAMPED · OUT_OF_RANGE). 목업 ddl.html 게이트 B에 없어 내지 않는다:
 * GATE_B_RULES · 응답 enum(GateBFinding.id) 밖이고 문구 키도 없다. 목업에 생기면 이 행을 GATE_B_RULES로 옮기고 문구를 더한 뒤 ddl.ts typeOf가 진단으로 낸다.
 * 그때까지 DDL은 줄인 길이(DBMS 상한) · 첫 규칙 타입 그대로 나간다(물리 타입 미리보기와 같다).
 */
export const GATE_B_RESERVED_RULES = [
  { id: 'GB-TYPE-CLAMPED', lvl: 'warn', fix: 'model', keys: [], what: '길이가 DBMS 상한을 넘어 상한으로 줄임(CLAMPED)' },
  { id: 'GB-TYPE-RANGE', lvl: 'warn', fix: 'model', keys: [], what: '길이가 매핑 규칙 범위 밖 — 첫 규칙 타입으로 냄(OUT_OF_RANGE)' },
] as const satisfies readonly GateBRule[];

/** 문구 틀 채우기 — 값이 없는 자리표시는 빈 문자열 */
export function gateBMessage(key: GateBMessageKey, params: Readonly<Record<string, string | number>> = {}): string {
  return GATE_B_MESSAGES[key].replace(/\{([a-z]+)\}/g, (_, k: string) => String(params[k] ?? ''));
}

/**
 * 표준 상태(속성 판정) — ok 표준 · ex 예외(사유 있음) · req 신청 중 · comb 조합 가능(미준수) · unreg 미등록(미준수) · na 판정 대상 아님.
 * 701이 먼저 두고 501(판정 투영)이 따른다(조정자 판단). 준수율 분모에서 na는 빠진다.
 */
export const STD_STATUSES = ['ok', 'ex', 'req', 'comb', 'unreg', 'na'] as const;
export type StdStatus = (typeof STD_STATUSES)[number];
/** 준수로 세는 상태(compOf — ok · ex · req) */
export const STD_COMPLIANT: readonly StdStatus[] = ['ok', 'ex', 'req'];

/**
 * 산출물 종류(T-P3-501) — DDL + 목업 outputs.html 카드 순서(40 ~ 46줄): 테이블 정의서 · 표준 준수검사 결과 · 용어 사용 현황 · 개인정보 컬럼 목록 ·
 * ERD(공식 — 서버 렌더) · 모델 검토 결과 · 변경 이력. DB 카탈로그 카드(catm · catc)는 시스템 범위 산출물이라 이 목록 밖(dbcat 계약).
 */
export const EXPORT_KINDS = ['ddl', 'table_def', 'compliance', 'term_usage', 'pii_cols', 'erd', 'model_review', 'change_log'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** 산출물 파일 형식 — 확장자와 같다 */
export const EXPORT_FORMATS = ['sql', 'xlsx', 'pdf', 'png', 'svg', 'html'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/**
 * 산출물이 읽는 입력 — model 업무 영역 모델(확정본 ?ver= 또는 결재 중 제출 사본 ?snap=, DDL_DOWNLOADABLE_BASIS) · snap 사본 고르기 ·
 * dbms 타입 문자열(물리 타입이 들어가는 산출물) · policy 검수 기준(준수 판정) · dict 표준 사전(용어 · 도메인) · prevVer 비교 기준(직전 확정본, 변경 이력).
 * 시스템은 영역에서 정해진다(따로 받지 않음 — 시스템 범위 산출물은 DB 카탈로그 계약).
 */
export const EXPORT_INPUTS = ['model', 'snap', 'dbms', 'policy', 'dict', 'prevVer'] as const;
export type ExportInput = (typeof EXPORT_INPUTS)[number];

// 개인정보 컬럼 목록의 역할 제한(PII_EXPORT_ROLES · canExportKind)은 권한 한 곳인 @neodb/rules perms.ts로 옮겼다(F-1013 · T-P6-102)

export interface ExportKindSpec {
  kind: ExportKind;
  /** 목업 카드 data-k */
  card: string;
  /** 산출물 이름(목업 카드 제목 · 감사 act · 파일 이름) */
  title: string;
  /** 만들 수 있는 형식 — 첫 값이 기본(목업 FMT) */
  formats: readonly ExportFormat[];
  inputs: readonly ExportInput[];
  /** direct = 요청에 바로 파일(DDL), worker = outputs.exports 작업(202) */
  via: 'direct' | 'worker';
  /** 범위 ‘선택한 테이블’(entityIds)을 받는가(F-808) */
  pick: boolean;
  /** 사유(R-14) — always 늘 필수 · pii 개인정보 열이 들어가면 필수 · never 개인정보 열이 들어가지 않음 */
  reason: 'always' | 'pii' | 'never';
}

export const EXPORT_KIND_SPECS = [
  { kind: 'ddl', card: 'ddl', title: 'DDL', formats: ['sql'], inputs: ['model', 'snap', 'dbms'], via: 'direct', pick: false, reason: 'pii' },
  { kind: 'table_def', card: 'tbl', title: '테이블 정의서', formats: ['xlsx', 'pdf'], inputs: ['model', 'snap', 'dbms'], via: 'worker', pick: true, reason: 'pii' },
  { kind: 'compliance', card: 'cmp', title: '표준 준수검사 결과', formats: ['xlsx'], inputs: ['model', 'snap', 'policy'], via: 'worker', pick: true, reason: 'never' },
  { kind: 'term_usage', card: 'term', title: '용어 사용 현황', formats: ['xlsx'], inputs: ['model', 'snap', 'dict'], via: 'worker', pick: true, reason: 'never' },
  { kind: 'pii_cols', card: 'sec', title: '개인정보 컬럼 목록', formats: ['xlsx', 'pdf'], inputs: ['model', 'snap', 'dict'], via: 'worker', pick: true, reason: 'always' },
  { kind: 'erd', card: 'erd', title: 'ERD', formats: ['pdf', 'png', 'svg'], inputs: ['model', 'snap', 'dbms'], via: 'worker', pick: true, reason: 'pii' },
  { kind: 'model_review', card: 'rev', title: '모델 검토 결과', formats: ['xlsx'], inputs: ['model', 'snap', 'dbms'], via: 'worker', pick: true, reason: 'never' },
  { kind: 'change_log', card: 'chg', title: '변경 이력', formats: ['xlsx', 'html'], inputs: ['model', 'snap', 'prevVer'], via: 'worker', pick: true, reason: 'never' },
] as const satisfies readonly ExportKindSpec[];

export function exportKindSpec(kind: ExportKind): ExportKindSpec {
  return EXPORT_KIND_SPECS.find((s) => s.kind === kind)!;
}

/** 종류 · 형식 짝(DB exports_format_ck와 같다) */
export const EXPORT_KIND_FORMATS: readonly (readonly [ExportKind, ExportFormat])[] = EXPORT_KIND_SPECS.flatMap((s) => s.formats.map((f) => [s.kind, f] as const));

/** 범위 ‘선택한 테이블’ 상한(F-808 — 시스템 하나의 큰 영역도 넉넉히, 요청 본문 · options 크기를 묶는다) */
export const EXPORT_PICK_MAX = 2000;
/** 내려받기 사유 상한(기존 ExportCreate · DdlDownloadRequest reason maxLength) */
export const EXPORT_REASON_MAX = 500;

/**
 * 산출물 양식(목업 outputs.html 72줄 o-tpl · BH-outputs-019 · F-1266) — org = 기관 양식(설정의 기관 산출물 양식, 기본) · basic = 기본 양식.
 * 표지(73줄 o-cover — 버전 · 확정일 · 승인자) 기본 켬. 만든 값은 outputs.exports.options { template, cover }에 남는다(T-P4-001)
 */
export const EXPORT_TEMPLATES = ['org', 'basic'] as const;
export type ExportTemplate = (typeof EXPORT_TEMPLATES)[number];
export const EXPORT_TEMPLATE_DEFAULT: ExportTemplate = 'org';
export const EXPORT_TEMPLATE_NAME: Readonly<Record<ExportTemplate, string>> = { org: '기관 양식', basic: '기본 양식' };
export const EXPORT_COVER_DEFAULT = true;

/** 범위 — area 업무 영역 전체(entityIds 보내지 않음) · pick 선택한 테이블(entityIds 1 ~ EXPORT_PICK_MAX) */
export const EXPORT_SCOPES = ['area', 'pick'] as const;
export type ExportScope = (typeof EXPORT_SCOPES)[number];

/** ERD 용지 · 방향 · 표기(논리 · 물리) — 목업 erd 미리보기 ‘논리 ERD · A3 가로 1쪽’ */
export const ERD_PAPERS = ['A4', 'A3', 'A2', 'A1'] as const;
export type ErdPaper = (typeof ERD_PAPERS)[number];
export const ERD_ORIENTS = ['landscape', 'portrait'] as const;
export type ErdOrient = (typeof ERD_ORIENTS)[number];
export const ERD_NOTATIONS = ['logical', 'physical'] as const;
export type ErdNotation = (typeof ERD_NOTATIONS)[number];
/** 용지 짧은 변 · 긴 변(mm, ISO 216) */
export const ERD_PAPER_MM: Readonly<Record<ErdPaper, readonly [number, number]>> = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841] };
export interface ErdRenderOptions { paper: ErdPaper; orient: ErdOrient; notation: ErdNotation }
export const ERD_RENDER_DEFAULTS: ErdRenderOptions = { paper: 'A3', orient: 'landscape', notation: 'logical' };

export function erdPageMm(paper: ErdPaper, orient: ErdOrient): { widthMm: number; heightMm: number } {
  const [s, l] = ERD_PAPER_MM[paper];
  return orient === 'landscape' ? { widthMm: l, heightMm: s } : { widthMm: s, heightMm: l };
}

/** ExportCreate 본문(계약 조각 ExportCreate와 같은 칸) */
export interface ExportCreateInput {
  kind: ExportKind;
  format?: ExportFormat;
  basis?: DdlBasisKind;
  ver?: number;
  snap?: string;
  scope?: ExportScope;
  entityIds?: readonly string[];
  reason?: string;
  /** 변경 이력 비교 기준 버전(없으면 직전 확정본) */
  fromVer?: number;
  erd?: Partial<ErdRenderOptions>;
}

export interface ExportCreateProblem {
  code: 'VALIDATION_FORMAT' | 'VALIDATION_REQUIRED_SELECT' | 'VALIDATION_REQUIRED_INPUT';
  detail: { field: string; reason?: string; max?: number; allowed?: readonly string[] };
}

/**
 * ExportCreate 본문 업무 검사(스키마 검사 뒤, DB를 읽기 전) — 첫 문제 하나, 없으면 null. 502가 400 응답으로 바꾼다.
 * 모델에 없는 entityIds(400 VALIDATION_FORMAT detail { field: 'entityIds', reason: 'unknownEntities', ids })와
 * 개인정보 열이 들어간 산출물의 사유(exportNeedsReason)는 사본을 읽은 뒤 502가 본다.
 */
export function checkExportCreate(x: ExportCreateInput): ExportCreateProblem | null {
  const fmt = (field: string, reason: string, extra: Partial<ExportCreateProblem['detail']> = {}): ExportCreateProblem => ({ code: 'VALIDATION_FORMAT', detail: { field, reason, ...extra } });
  const s = exportKindSpec(x.kind);
  if (s.via === 'direct') return fmt('kind', 'ddlDownload');
  if (x.format !== undefined && !s.formats.includes(x.format)) return fmt('format', 'format', { allowed: s.formats });
  const scope = x.scope ?? 'area';
  if (scope === 'area' && x.entityIds !== undefined) return fmt('entityIds', 'scopeArea');
  if (scope === 'pick') {
    const ids = x.entityIds ?? [];
    if (!ids.length) return { code: 'VALIDATION_REQUIRED_SELECT', detail: { field: 'entityIds' } };
    if (ids.length > EXPORT_PICK_MAX) return fmt('entityIds', 'tooMany', { max: EXPORT_PICK_MAX });
    // id 모양 · 길이는 model-doc과 같게 묶지 않는다(TP3501-04 — addEntity는 받은 id를 그대로, validate는 키 = id만 본다). 빈 문자열만 거절, 나머지는 502가 사본에 있는지 본다
    if (ids.some((id) => id.length === 0)) return fmt('entityIds', 'blank');
    if (new Set(ids).size !== ids.length) return fmt('entityIds', 'duplicate');
  }
  if (x.fromVer !== undefined && !s.inputs.includes('prevVer')) return fmt('fromVer', 'kind');
  if (x.erd !== undefined && x.kind !== 'erd') return fmt('erd', 'kind');
  if (x.reason !== undefined && x.reason.length > EXPORT_REASON_MAX) return fmt('reason', 'tooLong', { max: EXPORT_REASON_MAX });
  if (s.reason === 'always' && !x.reason?.trim()) return { code: 'VALIDATION_REQUIRED_INPUT', detail: { field: 'reason' } };
  return null;
}

/**
 * 사유가 필요한가(R-14) — piiCols = 이 산출물에 들어가는 개인정보 컬럼 수(범위 · 사본 기준).
 * ERD는 물리 ERD(notation physical — 물리명 · 타입 열 표시, 28-erd-integrated-view 11줄)만 열을 싣는다: 논리 ERD는 사유 없음(TP3501-02).
 * 502는 논리 ERD 행의 pii_cols를 비워 둔다(DB exports_pii_reason_ck — 개인정보 열이 기록되면 사유 필수).
 */
export function exportNeedsReason(kind: ExportKind, piiCols: number, erd?: Partial<ErdRenderOptions>): boolean {
  const r = exportKindSpec(kind).reason;
  if (kind === 'erd' && (erd?.notation ?? ERD_RENDER_DEFAULTS.notation) !== 'physical') return false;
  return r === 'always' || (r === 'pii' && piiCols > 0);
}

/**
 * 감사 operation(R-14 · 설계 §5.5 ‘모든 내려받기는 outputs.exports + 감사’) — act = ‘<operation> — <산출물>( (검토용))’.
 * create = 작업을 만든 요청(POST …/exports, 사유를 받은 때) · download = 파일을 받은 때(GET /exports/{id}/file · DDL 내려받기 — 받을 때마다).
 * 역할 제한(403 piiRole) · 사유 없음(400)으로 거절한 시도는 result 'denied'로 같은 act에 남긴다(AUDIT_TX_RULE — 자기 트랜잭션).
 */
export const EXPORT_AUDIT_OPS = { create: '산출물 만들기', download: '내려받기' } as const;
export type ExportAuditOp = keyof typeof EXPORT_AUDIT_OPS;

export function exportAuditAct(op: ExportAuditOp, kind: ExportKind, basis: 'confirmed' | 'review'): string {
  return `${EXPORT_AUDIT_OPS[op]} — ${exportKindSpec(kind).title}${basis === 'review' ? ' (검토용)' : ''}`;
}

/** 감사 after 칸(사유 · 종류 · 범위) — why 칸에는 사유(있으면)를 앞에 둔 기존 exportWhy 문장을 그대로 쓴다 */
export interface ExportAuditFields {
  kind: ExportKind; format: ExportFormat; entityIds: readonly string[] | null; piiCols: number; reason: string | null;
  basis: 'confirmed' | 'review'; ver: number; docId: string | null; snapshotHash: string;
}

export function exportAuditAfter(f: ExportAuditFields): Record<string, string | number | null | string[]> {
  const pick = !!f.entityIds && f.entityIds.length > 0;
  return {
    kind: f.kind, format: f.format, scope: pick ? 'pick' : 'area', entityCount: pick ? f.entityIds!.length : null,
    ...(pick ? { entityIds: [...f.entityIds!] } : {}),
    piiCols: f.piiCols, reason: f.reason?.trim() || null, basis: f.basis, ver: f.ver, docId: f.docId, snapshotHash: f.snapshotHash,
  };
}

/** 파일 이름 — <모델>_<산출물>_v<버전>(_검토용).<형식>(목업 outputs.html [만들기] fname). 경로 문자(/ \)는 _ */
export function exportFileName(o: { model: string; kind: ExportKind; ver: number; basis: 'confirmed' | 'review'; format: ExportFormat }): string {
  const safe = (v: string) => v.replace(/[\\/]/g, '_');
  return `${safe(o.model)}_${exportKindSpec(o.kind).title}_v${o.ver}${o.basis === 'review' ? '_검토용' : ''}.${o.format}`;
}

/**
 * 공식 ERD 렌더(T-P3-502 worker · 503 web) — worker가 헤드리스 Chromium(playwright-core)으로 web 인쇄 전용 경로를 열어 PDF · PNG · SVG를 만든다.
 * 경로 = ERD_PRINT_PATH(exportId 자리) + #rt=<일회 토큰>(fragment — F-1054 · D-098: 서버 · 접근 로그 · Referer로 가지 않는다). 인쇄 화면은 세션 없이 토큰으로 렌더 입력(ErdRenderInput)을 받아 그린 뒤
 * window.__erdReady = ErdRenderMeta(쪽 수 등)를 세운다 — worker는 그것을 기다려 page.pdf · screenshot · SVG 직렬화.
 * 토큰(D-095 ③ · TP3501-01): HMAC-SHA256(서버 비밀)으로 서명한 { exportId, nonce, exp } — 일회 = 첫 사용 때 DB에서 원자적으로 소비.
 *  1. 발급(worker, queued → running으로 바꾸는 같은 UPDATE): 무작위 nonce(ERD_RENDER_NONCE_BYTES 바이트, base64url)를 outputs.exports.render_nonce에 넣고,
 *     formatErdRenderToken({ exportId, nonce, exp = 지금 + ERD_RENDER_TOKEN_TTL_SEC }, 서명(erdRenderSigningInput))을 인쇄 경로 #rt=에 붙인다.
 *  2. 사용(GET /api/v1/exports/{id}/render-input — 세션 없음 · 토큰은 요청 헤더 ERD_RENDER_TOKEN_HEADER, 쿼리 rt는 400 tokenInQuery): parseErdRenderToken → 서명 검사(시간 일정 비교) → checkErdRenderClaims(경로 id · 만료)
 *     → @neodb/db consumeErdRenderNonce(id, nonce)가 1행일 때만 렌더 입력을 돌려준다(그 UPDATE 한 줄이 render_nonce를 비운다 — 같은 토큰 두 번째는 0행 = 409).
 *  거절 응답은 ERD_RENDER_TOKEN_REJECTS.
 */
export const ERD_PRINT_PATH = '/print/erd/:exportId';
/** 인쇄 주소 fragment(#rt=)의 토큰 키 — 렌더 입력 API는 이 이름의 쿼리를 받지 않는다(400 tokenInQuery, F-1054) */
export const ERD_RENDER_TOKEN_PARAM = 'rt';
/** 렌더 입력 API가 토큰을 받는 요청 헤더(F-1054 · D-098 — 요청 줄 · 접근 로그 · Referer에 남지 않게). 이름 규칙은 X-NeoDB-Actor와 같다 */
export const ERD_RENDER_TOKEN_HEADER = 'X-NeoDB-Render-Token';
export const ERD_RENDER_TOKEN_TTL_SEC = 120;
/** 렌더 입력 API 경로(계약 operation exportsRenderInput) */
export const ERD_RENDER_INPUT_PATH = '/api/v1/exports/{id}/render-input';
/** nonce 바이트 수(128비트) — base64url 22자. DB exports_render_nonce_ck · 계약과 같은 모양 */
export const ERD_RENDER_NONCE_BYTES = 16;
export const ERD_RENDER_NONCE_RE = /^[A-Za-z0-9_-]{22,64}$/;
/** 서명 판 — 서명 문자열 머리(형식을 바꾸면 올린다) */
export const ERD_RENDER_SIGN_PREFIX = 'neodb-erd-render.v1';
/** 시계 차이 허용(초) — exp가 지금 + 수명 + 이것보다 멀면 거절 */
export const ERD_RENDER_CLOCK_SKEW_SEC = 60;

export interface ErdRenderTokenClaims {
  exportId: string;
  nonce: string;
  /** 만료 시각(유닉스 초) */
  exp: number;
}

/** HMAC-SHA256으로 서명할 문자열 — 판 · exportId · nonce · exp를 모두 담는다 */
export function erdRenderSigningInput(c: ErdRenderTokenClaims): string {
  return `${ERD_RENDER_SIGN_PREFIX}|${c.exportId}|${c.nonce}|${c.exp}`;
}

/** 토큰 = <exportId>.<nonce>.<exp>.<서명 base64url> */
export function formatErdRenderToken(c: ErdRenderTokenClaims, sig: string): string {
  return `${c.exportId}.${c.nonce}.${c.exp}.${sig}`;
}

const TOKEN_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_SIG_RE = /^[A-Za-z0-9_-]{43}$/;

/** 토큰 읽기 — 모양이 틀리면 null(401 malformed). 서명은 읽은 claims로 502가 다시 계산해 비교한다 */
export function parseErdRenderToken(rt: string | null | undefined): { claims: ErdRenderTokenClaims; sig: string } | null {
  if (!rt) return null;
  const p = rt.split('.');
  if (p.length !== 4) return null;
  const [exportId, nonce, exp, sig] = p as [string, string, string, string];
  if (!TOKEN_ID_RE.test(exportId) || !ERD_RENDER_NONCE_RE.test(nonce) || !/^[1-9][0-9]{0,11}$/.test(exp) || !TOKEN_SIG_RE.test(sig)) return null;
  return { claims: { exportId, nonce, exp: Number(exp) }, sig };
}

/** 서명이 맞은 뒤의 검사 — 경로 export id와 다르면 mismatch, 지났거나 수명보다 멀면 expired, 통과면 null */
export function checkErdRenderClaims(c: ErdRenderTokenClaims, pathExportId: string, nowSec: number): 'mismatch' | 'expired' | null {
  if (c.exportId.toLowerCase() !== pathExportId.toLowerCase()) return 'mismatch';
  if (c.exp <= nowSec || c.exp > nowSec + ERD_RENDER_TOKEN_TTL_SEC + ERD_RENDER_CLOCK_SKEW_SEC) return 'expired';
  return null;
}

/**
 * 렌더 입력 API 거절 → 응답(detail.reason = 키). 토큰 문제는 모두 401(어느 단계에서 틀렸는지 응답 코드로 가르지 않는다).
 * tokenInQuery = 쿼리에 rt가 실려 옴(옛 인쇄 화면 · 잘못 만든 요청 — 토큰이 요청 줄에 드러났으므로 쓰지 않고 소비하지도 않는다, F-1054). 400
 */
export const ERD_RENDER_TOKEN_REJECTS = {
  tokenInQuery: { status: 400, code: 'VALIDATION_MALFORMED' },
  missing: { status: 401, code: 'AUTH_REQUIRED' },
  malformed: { status: 401, code: 'AUTH_REQUIRED' },
  signature: { status: 401, code: 'AUTH_REQUIRED' },
  mismatch: { status: 401, code: 'AUTH_REQUIRED' },
  expired: { status: 401, code: 'AUTH_REQUIRED' },
  notFound: { status: 404, code: 'NOT_FOUND' },
  notRunning: { status: 409, code: 'CONFLICT_STATE' },
  consumed: { status: 409, code: 'CONFLICT_STATE' },
} as const;
export type ErdRenderTokenReject = keyof typeof ERD_RENDER_TOKEN_REJECTS;
/** ERD 렌더러 판(§13.7 — 같은 사본 · 같은 옵션 · 같은 판이면 같은 그림) */
export const ERD_RENDERER_VER = 1;

/** 인쇄 화면이 받는 렌더 입력 */
export interface ErdRenderInput {
  exportId: string;
  areaId: string;
  ver: number;
  basis: 'confirmed' | 'review';
  /** 결재 문서 id(제출 사본 · 확정본 결재 문서) — 없으면 null */
  docId: string | null;
  snapshotHash: string;
  /** 선택한 테이블(null = 영역 전체) */
  entityIds: readonly string[] | null;
  format: 'pdf' | 'png' | 'svg';
  options: ErdRenderOptions;
  /** 표제란(목업 erdTitle — 시스템 › 영역 · 버전 · 승인) */
  titleBlock: readonly (readonly [string, string])[];
  /** 그릴 모델(D-096) — 그 사본 본문의 엔터티 · 관계 · 보기 배치 · extra. 선택 범위로 거르지 않은 원본(화면이 entityIds로 거른다) */
  model: ErdRenderModel;
}

/** 렌더 입력의 모델 본문(D-096 — 인쇄 화면은 세션이 없어 사본 API를 부를 수 없다). 칸 모양은 @neodb/model-doc 스냅샷 그대로 */
export interface ErdRenderModel {
  entities: readonly Record<string, unknown>[];
  relations: readonly Record<string, unknown>[];
  /** 보기(배치 — 위치 · 크기) */
  views: readonly Record<string, unknown>[];
  /** 표준 표시 등 extra — 없으면 null */
  extra: Record<string, unknown> | null;
}

/** 렌더 결과 메타(outputs.exports.render_meta) — PDF는 쪽 수 · 용지, PNG · SVG는 픽셀 크기도 */
export interface ErdRenderMeta {
  pages: number;
  paper: ErdPaper;
  orient: ErdOrient;
  widthMm: number;
  heightMm: number;
  widthPx: number | null;
  heightPx: number | null;
  rendererVer: number;
}
/**
 * ErdRenderMeta 필수 칸(F-1014 · T-P3-004) — DB exports_erd_meta_ck(0025)가 완료 ERD 행에 모두 있는지 본다.
 * 렌더 메타는 완료(done)로 바꾸는 같은 UPDATE에서만 채운다 — 진행 중 · 실패 행 · ERD가 아닌 종류에는 둘 수 없다.
 */
export const ERD_RENDER_META_KEYS = ['pages', 'paper', 'orient', 'widthMm', 'heightMm', 'widthPx', 'heightPx', 'rendererVer'] as const satisfies readonly (keyof ErdRenderMeta)[];

/** 산출물 만들기 상태(worker 작업) */
export const EXPORT_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type ExportStatus = (typeof EXPORT_STATUSES)[number];

/**
 * DDL 렌더러 판(§13.7) — 같은 확정본 · 같은 타입 규칙 판 · 같은 명명 템플릿 판 · 같은 렌더러 판이면 같은 결과.
 * @neodb/rules ddl()의 출력이 바뀌면(골든 파일 갱신) 올린다.
 */
export const DDL_RENDERER_VER = 2;

/** 반려 · 회수 사본의 단계 이름(머리 주석 ‘<단계> 제출 사본’ — 목업 STEP_NAME) */
export const DDL_ENDED_STEP_NAME = { rejected: '반려됨', withdrawn: '회수됨' } as const;
export type DdlEndedStep = keyof typeof DDL_ENDED_STEP_NAME;
/** 반려 · 회수 단계 값 목록 — 계약 DdlBasis.step · 403/409 detail.step(F-439) */
export const DDL_ENDED_STEPS = ['rejected', 'withdrawn'] as const satisfies readonly DdlEndedStep[];

/**
 * 테이블 정의서 작업 깨우기 pg NOTIFY 채널(T-P2-702 조정자 결정 ②) — 작업 줄 = outputs.exports 행(queued → running → done|failed).
 * API는 queued 행을 넣은 트랜잭션 안에서 pg_notify(채널, export id)를 부른다 — 알림은 커밋될 때 전달되고, 롤백되면 알림도 없다. 알림은 신호일 뿐 — worker는 받으면(또는 1분 안전망) queued 행을 다시 읽어 집는다.
 */
export const EXPORT_QUEUE_CHANNEL = 'outputs_export_queued';

/** 내려받기 파일 이름 — <스키마>_<영역>_v<버전>(_REVIEW)(_ALTER).sql (BH-ddl-023) */
export function ddlFileName(o: { schema: string; area: string; ver: number; basis: DdlBasisKind; preset: DdlPreset }): string {
  return `${o.schema}_${o.area}_v${o.ver}${o.basis === 'review' ? '_REVIEW' : ''}${o.preset === 'alter' ? '_ALTER' : ''}.sql`;
}
