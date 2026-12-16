/**
 * W2 모델링 완성도 · 비교 · 부록 계약(T-P5-402) — 기준: docs/ux/33-w2-mockup.md §2 · §3 · §3-1 ~ 3-5 · §4, 목업 assets/w2.js(규칙 함수),
 * D-159 ⑧ · ⑩ · ⑪, 20-priority LG-R05 · LG-R08 · LG-R09 · PH-R05 · RP-R03 · OUT-R03 · OUT-R05 · SC-16.
 * 판정(순수 함수)은 @neodb/rules model-w2, 모델 문서 칸 반영은 packages/model-doc(T-P5-403 — 이 파일의 타입 · 파서를 그대로 쓴다),
 * HTTP 계약은 packages/api-client/contract/fragments/model-w2.openapi.json · outputs · dict-changes · notify.
 *
 * ── 모델 문서 칸(403이 schema.ts에 더한다 — 모두 선택 칸, 값이 있을 때만 스냅샷에 나온다 · SCHEMA_VER를 올리지 않는다) ──
 *   엔터티 cls  분류 'K' · 'M' · 'A'(이미 있음 — 그 밖의 옛 값은 그대로 보존, 빈 값이면 칸 없음)
 *   엔터티 lv   단계 'essential' · 'practical' — 없으면 분류가 정한 단계(entityLevelOf). 분류를 바꾸면 그 분류의 단계로 함께 바뀐다
 *   엔터티 ty   유형 'virtual' · 'added' · 'external' · 'retired' — 'normal'(기본)은 저장하지 않는다
 *   엔터티 sub  서브타입 정의 SubtypeDef — 슈퍼타입 엔터티에만. phys(물리 변환)는 'one'(기본)이면 저장하지 않는다
 *   엔터티 lib  공통 엔터티 라이브러리 등록(true만 저장) — 참조 엔터티(ref)에는 둘 수 없다
 *   엔터티 uks  UK 묶음(이미 있음 — 속성 id 목록마다 UNIQUE 하나, 고른 순서)
 *   속성 sec    보안 직접 지정 AttrSecurity(이미 있음 — P3 attrSecurityEdit 판정 그대로, 33 §3-3)
 */
import type { EncryptKind, PrivacyKind } from './privacy.js';

/* ---------- 엔터티 분류 · 단계 · 유형 (LG-R09 — 목업 W2_CLS · W2_LV · W2_TY) ---------- */

export const ENTITY_CLASSES = ['K', 'M', 'A'] as const;
export type EntityClass = (typeof ENTITY_CLASSES)[number];
export const ENTITY_LEVELS = ['essential', 'practical'] as const;
export type EntityLevel = (typeof ENTITY_LEVELS)[number];
export const ENTITY_LEVEL_NAME: Readonly<Record<EntityLevel, string>> = { essential: '본질적', practical: '실용적' };
/** 분류 → [이름, 따라오는 단계] — 키 · 메인은 본질적, 행위는 실용적(목업 W2_CLS) */
export const ENTITY_CLASS_INFO: Readonly<Record<EntityClass, { name: string; level: EntityLevel }>> = {
  K: { name: '키', level: 'essential' },
  M: { name: '메인', level: 'essential' },
  A: { name: '행위', level: 'practical' },
};
export const ENTITY_TYPES = ['normal', 'virtual', 'added', 'external', 'retired'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];
export const ENTITY_TYPE_NAME: Readonly<Record<EntityType, string>> = { normal: '일반', virtual: '가상', added: '추가', external: '외부', retired: '폐기' };
export const isEntityClass = (v: unknown): v is EntityClass => (ENTITY_CLASSES as readonly unknown[]).includes(v);
export const isEntityLevel = (v: unknown): v is EntityLevel => (ENTITY_LEVELS as readonly unknown[]).includes(v);
export const isEntityType = (v: unknown): v is EntityType => (ENTITY_TYPES as readonly unknown[]).includes(v);

/* ---------- 서브타입 (LG-R08 — 목업 e.sub { kind, disc, kids, phys }) ---------- */

/** excl 배타(X — 한 인스턴스는 서브타입 하나) · incl 포함(O — 여럿 가능) */
export const SUBTYPE_KINDS = ['excl', 'incl'] as const;
export type SubtypeKind = (typeof SUBTYPE_KINDS)[number];
export const SUBTYPE_KIND_NAME: Readonly<Record<SubtypeKind, string>> = { excl: '배타', incl: '포함' };
/** 물리 변환 전략 — one 한 테이블로 합침(기본) · split 서브타입별 테이블로 분할 · each 슈퍼 · 서브 각각 테이블(목업 W2_SUB) */
export const SUBTYPE_STRATEGIES = ['one', 'split', 'each'] as const;
export type SubtypeStrategy = (typeof SUBTYPE_STRATEGIES)[number];
export const SUBTYPE_STRATEGY_INFO: Readonly<Record<SubtypeStrategy, { name: string; desc: string }>> = {
  one: { name: '한 테이블로 합침', desc: '슈퍼타입 테이블 하나에 서브타입 속성을 모두 넣고 구분 컬럼으로 나눕니다(기본)' },
  split: { name: '서브타입별 테이블로 분할', desc: '서브타입마다 테이블을 만들고 슈퍼타입 속성을 각 테이블에 복사합니다 — 슈퍼타입 테이블은 없습니다' },
  each: { name: '슈퍼 · 서브 각각 테이블', desc: '슈퍼타입 테이블은 그대로 두고, 서브타입 테이블은 슈퍼타입 PK를 PK이자 FK로 가집니다' },
};
/** 한 슈퍼타입의 서브타입 묶음 최대 수 — 화면 · 판정이 읽기 쉬운 범위(목업 예시 2 ~ 4) */
export const SUBTYPE_MAX_KIDS = 20;
/**
 * 전략별 전제(33 §4 · TP5402-03) — split = 서브타입 1개 이상(noKids) · one = 구분 속성(noDisc — 슈퍼타입에 없으면 기존 'disc') · each = 슈퍼 PK(noPk).
 * 어기면 저장 거부(422 MODEL_SUBTYPE_INVALID — detail { entityId, reason }) · 물리 보기 · DDL은 그 슈퍼타입의 계획을 내지 않는다(@neodb/rules subtypePremise · subtypePlan ok=false).
 */
export const SUBTYPE_PREMISE_CODES = ['noKids', 'noDisc', 'noPk'] as const;
export type SubtypePremiseCode = (typeof SUBTYPE_PREMISE_CODES)[number];
export const SUBTYPE_PREMISE_TEXT: Readonly<Record<SubtypePremiseCode, string>> = {
  noKids: '서브타입별 테이블로 분할하려면 서브타입이 하나 이상 필요합니다 — 서브타입을 고르거나 다른 전략을 고르세요',
  noDisc: '한 테이블로 합치려면 구분 속성이 필요합니다 — 슈퍼타입의 구분 속성을 고르세요',
  noPk: '슈퍼 · 서브 각각 테이블로 나누려면 슈퍼타입 PK가 필요합니다 — 슈퍼타입 PK를 정하거나 다른 전략을 고르세요',
};
/**
 * 서브타입 정의(엔터티 sub 칸) — disc 구분 속성(슈퍼타입의 **속성 id**, 목업은 이름) · kids 서브타입 엔터티 id(고른 순서, 같은 영역의 참조 아닌 엔터티 — 목업은 이름) ·
 * phys 물리 변환 전략(one이면 칸 없음). 칸 하나로 통째 바뀐다(sec와 같은 꼴 — 동시 편집에서 반쪽 정의가 남지 않게).
 */
export interface SubtypeDef { kind: SubtypeKind; disc: string | null; kids: string[]; phys?: Exclude<SubtypeStrategy, 'one'> }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** 문서 · 요청 값 → SubtypeDef(모양이 틀리면 null — 읽는 쪽은 서브타입 없음으로 다룬다). 같은 id가 두 번이면 첫 번째만 */
export function subtypeDefFrom(v: unknown): SubtypeDef | null {
  if (!isObj(v) || !(SUBTYPE_KINDS as readonly unknown[]).includes(v.kind) || !Array.isArray(v.kids)) return null;
  if (v.disc !== null && v.disc !== undefined && !nonEmpty(v.disc)) return null;
  if (!v.kids.every(nonEmpty)) return null;
  const kids = [...new Set(v.kids as string[])];
  if (kids.length > SUBTYPE_MAX_KIDS) return null;
  if (v.phys !== undefined && v.phys !== 'one' && v.phys !== 'split' && v.phys !== 'each') return null;
  const out: SubtypeDef = { kind: v.kind as SubtypeKind, disc: (v.disc as string | null | undefined) ?? null, kids };
  if (v.phys === 'split' || v.phys === 'each') out.phys = v.phys;
  return out;
}
export const subtypeStrategyOf = (d: SubtypeDef | null | undefined): SubtypeStrategy => d?.phys ?? 'one';

/* ---------- UK 묶기 (LG-R05 키 몫 — 목업 w2UkCheck) ---------- */

export const UK_PROBLEM_TEXT = {
  empty: '컬럼을 하나 이상 고르세요',
  samePk: 'PK와 같은 컬럼 묶음입니다 — UK로 따로 만들 필요가 없습니다',
  /** {name} = 같은 UK의 이름(rules ukName) */
  dup: '이미 같은 UK({name})가 있습니다',
} as const;
export type UkProblem = keyof typeof UK_PROBLEM_TEXT;

/* ---------- 보안 직접 지정 (LG-R10 예외 지정 — P3 그대로, 33 §3-3) ---------- */

/** 감사 행위 이름(목업 토스트 · 감사 로그) — 판정 · 문구는 @neodb/rules attrSecurityEdit · finalSecurity(T-P3-803 · D-111), 새 규칙 없음 */
export const ATTR_SECURITY_AUDIT = { set: '보안 속성 직접 지정', reset: '보안 속성 도메인으로 되돌림' } as const;
export const attrSecuritySavedText = (attrName: string): string => `‘${attrName}’ 보안 속성을 직접 지정했습니다 — 확정 결재에서 DA가 확인합니다`;
/** 보안 창 입력 네 칸(제품 AttrSecForm과 같은 칸) */
export interface AttrSecurityForm { kind: PrivacyKind; enc: EncryptKind; basis: string; why: string }

/* ---------- 시스템 컬럼 세트 (PH-R05 · D-159 ⑧ · 33 §3-1) ---------- */

/**
 * 기관 공통 세트 하나(catalog.system_columns 한 행) — 행 = 표준 용어 하나. termId 사전 용어 id(T-P5-402부터 — 옛 기본 네 줄은 null,
 * 다음 저장 때 같은 이름의 사용 중 용어로 서버가 채운다) · term 용어 이름 · name 컬럼명(용어 영문 약어) · type 물리 타입(추가할 때 용어 도메인의 물리 타입) · req 필수.
 */
export interface SystemColumnDef { termId: string | null; term: string; name: string; type: string; req: boolean }
/** ‘제외할 테이블 유형’에 고를 수 있는 엔터티 유형(목업 W2_EXCL의 낱말) — 저장은 이 순서로 정렬, 빈 목록 = 제외 없음 */
export const SYSCOL_EXCLUDABLE = ['external', 'virtual', 'retired'] as const satisfies readonly EntityType[];
export type SyscolExcludable = (typeof SYSCOL_EXCLUDABLE)[number];
/** 화면 고르기 칸의 선택지(목업 settings.html ‘제외할 테이블 유형’ — 없음 · 외부 · 외부 · 가상 · 외부 · 가상 · 폐기). 서버는 SYSCOL_EXCLUDABLE의 어떤 부분집합이든 받는다 */
export const SYSCOL_EXCL_PRESETS: ReadonlyArray<readonly SyscolExcludable[]> = [[], ['external'], ['external', 'virtual'], ['external', 'virtual', 'retired']];
export const SYSCOL_LIMIT = Object.freeze({ cols: 30, name: 30, type: 60, term: 100 });
/** 컬럼명 — 영문 대문자로 시작, 대문자 · 숫자 · 밑줄(DDL 식별자, 따옴표 없이) */
export const SYSCOL_NAME_RE = /^[A-Z][A-Z0-9_]*$/;
/** 코드성 테이블(_R)에 남기는 등록 컬럼 — 컬럼명이 이 머리로 시작(목업 settings.html ‘코드성 테이블(_R)은 등록 컬럼만’) */
export const SYSCOL_REG_PREFIX = 'REG';
export const SYSCOL_CODE_TABLE_SUFFIX = '_R';
/** 추가 · 빼기 토스트(BH-settings-160 · 161 — 33 §3-1 적용 시점을 그대로 말한다) */
export const syscolSavedText = (op: 'add' | 'remove', term: string, colName: string): string =>
  op === 'add'
    ? `시스템 컬럼 ‘${term}’(${colName})을(를) 추가했습니다 — 모든 시스템의 물리 보기에 바로 붙고, 다음 DDL 만들기부터 DDL에도 붙습니다 · 감사 로그에 기록`
    : `시스템 컬럼 ‘${term}’(${colName})을(를) 뺐습니다 — 모든 시스템의 물리 보기에서 바로 빠지고, 다음 DDL 만들기부터 DDL에서도 빠집니다 · 감사 로그에 기록`;
/** 감사 행위(BH-settings-160 · 161 · 162) — 추가 · 빼기는 바로 저장(저장 바 아님), 제외 유형 · 두 체크는 저장 바(기존 PUT) */
export const SYSCOL_AUDIT = { add: '설정 변경 — 시스템 컬럼 추가', remove: '설정 변경 — 시스템 컬럼 빼기', restore: '설정 변경 — 시스템 컬럼 빼기 되돌림', update: '설정 변경 — 시스템 컬럼' } as const;
/** 후보(사용 중인 표준 용어) 최대 수 · 화면 문구(BH-settings-051 · 159) */
export const SYSCOL_CAND_LIMIT = 30;
export const SYSCOL_TEXT = {
  noCand: '찾는 표준 용어가 없습니다 — 새 용어는 표준 사전에서 신청합니다',
  pick: '추가할 용어를 고르세요',
  dup: '이미 있음',
  empty: '시스템 컬럼이 없습니다 — [용어로 추가]로 사전 표준 용어를 더하세요',
} as const;
export const SYSCOL_NOT_NULL_LATER_WARN = '값을 채운 뒤 NOT NULL로 바꾸세요';
export const SYSCOL_DROP_WARN = '이 컬럼의 데이터가 지워집니다';

/* ---------- 공통 엔터티 라이브러리 (RP-R03 · 33 §3-2) ---------- */

/**
 * ‘공통 엔터티’ 판별 기준(계약 — T-P5-402, 105의 임시 판정 ‘이름에 공통이 든 같은 시스템 업무 영역의 최신 확정본’을 대신한다):
 *   원본 업무 영역의 **최신 확정본**(model_versions 확정 · 가장 큰 ver) 스냅샷에서 lib = true이고 참조(ref)가 아니며 지워지지 않은 엔터티.
 *   영역 이름 · 엔터티 이름의 ‘공통’ 글자는 보지 않는다. 범위는 같은 시스템의 업무 영역(조회 범위 안). 별도 공통 묶음 원천은 없다(D-173 · T-P5-407):
 *   서버는 COMMON_GROUP_AREA 행을 싣지 않고, 여러 영역이 함께 쓰는 엔터티는 그 업무 영역(예: ‘공통’ 영역)에서 등록 · 확정한다(COMMON_GROUP_AREA · common 칸은 호환용).
 * 작업본에서만 등록한 엔터티는 pending(‘확정 대기’ — 가져오기 없음), 확정본에 등록됐는데 작업본에서 해제한 것은 unreg(‘해제 대기’ — 확정 전까지 가져올 수 있음).
 */
export const LIBRARY_RULE = 'source-latest-confirmed-lib-flag' as const;
/** 시스템 ERD ‘공통’ 묶음(목업 __importRef) 행의 area 값 — 판 번호 · 갱신 필요가 없다 */
export const COMMON_GROUP_AREA = '_common';
/**
 * 참조 사본 속성 범위(계약): **원본 최신 확정본 엔터티 전체**(모든 속성 · 순서 · 키 표시). 목업 ‘PK · 명 6개’는 사용처 창의 요약 표시일 뿐이다.
 * 이유: ① collab 새 참조 검증(COLLAB_CHECK_NEW_REFS — validate newRefs)은 사본이 서버가 읽은 원본 확정본과 **같을 때만** 받는다 — 일부만 실은 사본은 거절된다.
 * ② 참조 엔터티로 FK를 만들 때(fk-make) 원본 PK · 속성 전체가 필요하다. ③ 갱신 필요(refVer < base) 판정이 사본 전체 = 확정본이라는 전제 위에 있다.
 */
export const LIBRARY_REF_COPY = 'full' as const;
export interface LibraryUse { areaId: string; areaName: string; /** 참조한 원본 판(공통 묶음은 0) */ ver: number; /** 원본 최신 확정본보다 옛 판 — 변경 알림 대상 */ stale: boolean; common?: true }
export interface LibraryEntry {
  /** 원본 영역 id(공통 묶음이면 COMMON_GROUP_AREA) */
  areaId: string;
  areaName: string;
  entityId: string;
  name: string;
  phys: string;
  /** 원본 최신 확정본 ver(없거나 공통 묶음이면 0) */
  base: number;
  /** 원본 최신 확정본에 지금 등록돼 있음 — 새로 가져올 수 있는 조건 */
  reg: boolean;
  /** 원본 작업본에서만 등록(확정 대기) */
  pending?: true;
  /** 원본 작업본에서 해제(해제 대기 — 확정까지는 reg 유지) */
  unreg?: true;
  common?: true;
  uses: LibraryUse[];
  /** uses 가운데 stale 수 — ‘알림 <n>곳’ */
  stale: number;
}
/** 라이브러리 행의 화면 상태(목업 배지 · 동작 칸) */
export const LIBRARY_STATE_TEXT = {
  pending: '확정 대기',
  unreg: '해제 대기',
  deregistered: '등록 해제됨',
  cannotImport: '새로 가져올 수 없음',
  ownPending: '이 영역의 원본 · 확정 대기',
  stale: '갱신 필요',
} as const;
export const libraryInUseText = (n: number): string => `다른 업무 영역 ${n}곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요`;
/** 등록 · 해제 감사 행위 */
export const LIBRARY_AUDIT = { register: '공통 엔터티 등록', unregister: '공통 엔터티 등록 해제' } as const;

/* ---------- 산출물 부록 · 같은 결과 옵션 중복 제거 (OUT-R05 · OUT-R03) ---------- */

/** rate 표준 준수율 요약 · unmap 미매핑 목록 */
export const EXPORT_APPENDIX_KINDS = ['rate', 'unmap'] as const;
export type ExportAppendixKind = (typeof EXPORT_APPENDIX_KINDS)[number];
export const EXPORT_APPENDIX_NAME: Readonly<Record<ExportAppendixKind, string>> = { rate: '표준 준수율 요약', unmap: '미매핑 목록' };
export interface ExportAppendix { rate?: boolean; unmap?: boolean }
/** 부록을 넣지 않는 이유(목업 w2ApxWhy) — image 이미지 형식 · dupRate · dupUnmap 본문과 같은 결과(중복 제거) */
export const EXPORT_APPENDIX_WHY = {
  image: '이미지 형식에는 부록을 붙일 수 없습니다 — PDF를 고르세요',
  dupRate: '표준 준수검사 결과 본문과 같은 내용이라 넣지 않습니다(같은 결과 옵션 중복 제거)',
  dupUnmap: '표준 준수검사 결과 본문에 속성별 상태가 이미 있어 넣지 않습니다(같은 결과 옵션 중복 제거)',
} as const;
export type ExportAppendixWhy = keyof typeof EXPORT_APPENDIX_WHY;
/** 미매핑 사유(목업 w2Unmapped — 준수검사 compOf와 같은 판정) */
export const UNMAPPED_REASONS = ['unreg', 'bad', 'rule', 'gone'] as const;
export type UnmappedReason = (typeof UNMAPPED_REASONS)[number];
export const UNMAPPED_REASON_NAME: Readonly<Record<UnmappedReason, string>> = { unreg: '미등록', bad: '미준수', rule: '규칙 위반', gone: '삭제된 용어' };
/** 미매핑 한 줄 — attrId가 null이면 엔터티(엔터티 용어 · 테이블명) 행. 엑셀 · PDF 열: 대상 · 물리명 · 사유 · 비고(후보 있음) */
export interface UnmappedRow { entityId: string; attrId: string | null; label: string; phys: string; reason: UnmappedReason; cand: boolean }
export const UNMAPPED_HEADERS = ['대상', '물리명', '사유', '비고'] as const;

/* ---------- 사전 시점 비교 (SC-16 W2 · 33 §3-4 · D-159 ⑪) ---------- */

/** 결과 분류(위에서 먼저 맞는 것) — archived 삭제 보관 · added_retired 추가 후 사용 중지 · added 추가 · retired 사용 중지 · changed 변경 */
export const DICT_COMPARE_RESULTS = ['added', 'added_retired', 'changed', 'retired', 'archived'] as const;
export type DictCompareResult = (typeof DICT_COMPARE_RESULTS)[number];
export const DICT_COMPARE_RESULT_NAME: Readonly<Record<DictCompareResult, string>> = {
  added: '추가', added_retired: '추가 후 사용 중지', changed: '변경', retired: '사용 중지', archived: '삭제 보관',
};
/** 시점 값 — start 처음(기록 시작) · now 지금 · pub<n> 제정 n차 공표 시각 · d<n> n일 전 0시(한국 날짜, 7 · 30) · ISO 날짜-시각 */
export const DICT_COMPARE_POINT_RE = /^(start|now|pub[1-9][0-9]{0,5}|d(7|30)|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2}))$/;
export interface DictComparePoint { v: string; at: string; label: string }
/** 비교에 쓰는 반영 한 줄 — seq = 반영 순번(appr.doc_items.applied_seq, 같은 시각이면 작은 것이 먼저) */
export interface DictCompareChange {
  at: string; seq: number; itemId: string | null; item: string; kind: string;
  act: 'add' | 'change' | 'retire' | 'delete';
  /** [필드, 이전, 새 값] */
  fields: ReadonlyArray<readonly [string, string, string]>;
  docId: string | null;
}
export interface DictCompareRow { item: string; itemId: string | null; kind: string; res: DictCompareResult; n: number; det: string; last: string; docs: string[] }
export const DICT_COMPARE_LIMIT = Object.freeze({ rows: 5000 });
export const DICT_COMPARE_TEXT = {
  order: '앞 시점(A)이 뒤 시점(B)보다 늦거나 같습니다 — 시점을 바꾸세요',
  empty: '두 시점 사이에 반영된 변경이 없습니다',
  noDownload: '내려받을 변경이 없습니다',
} as const;
/** 요약 줄(목업 — ‘<n>개 항목 · 추가 <a> · 추가 후 사용 중지 <b> · 변경 <c> · 사용 중지 <d> · 삭제 보관 <e>’) */
export const dictCompareSummary = (sum: Readonly<Record<DictCompareResult, number>>, total: number): string =>
  [`${total}개 항목`, ...DICT_COMPARE_RESULTS.map((k) => `${DICT_COMPARE_RESULT_NAME[k]} ${sum[k]}`)].join(' · ');
/** CSV(BH-dict-history-027) — 첫 줄 ‘시점 비교: <A> → <B>’, 그다음 머리 · 행. 결과가 없으면 내려받지 않는다(DICT_COMPARE_TEXT.noDownload) */
export const DICT_COMPARE_CSV_HEADERS = ['항목', '항목 ID', '종류', '결과', 'A → B', '변경 수', '마지막 반영', '신청'] as const;
export const dictCompareCsvTitle = (a: string, b: string): string => `시점 비교: ${a} → ${b}`;
export const dictCompareFileName = (n: number): string => `표준사전_시점비교_${n}건.csv`;
export const DICT_COMPARE_AUDIT = '내려받기 — 사전 시점 비교' as const;
