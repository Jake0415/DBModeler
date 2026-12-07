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

/** 산출물 종류 — 지금은 DDL · 테이블 정의서(xlsx). 나머지 산출물(ERD · 코드 정의서 …)은 P3에서 넓힌다 */
export const EXPORT_KINDS = ['ddl', 'table_def'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** 산출물 만들기 상태(worker 작업) */
export const EXPORT_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type ExportStatus = (typeof EXPORT_STATUSES)[number];

/**
 * DDL 렌더러 판(§13.7) — 같은 확정본 · 같은 타입 규칙 판 · 같은 명명 템플릿 판 · 같은 렌더러 판이면 같은 결과.
 * @neodb/rules ddl()의 출력이 바뀌면(골든 파일 갱신) 올린다.
 */
export const DDL_RENDERER_VER = 1;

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
