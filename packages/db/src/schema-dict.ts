import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, index, integer, pgSchema, primaryKey, text, timestamp, uniqueIndex, type AnyPgColumn } from 'drizzle-orm/pg-core';

/**
 * dict 스키마 — 표준 사전(T-P2-101, 설계 §4.2 · 30-metadata-design §2.1). W1 ①에 필요한 표만:
 *   common_editions · domain_groups · domain_classes · words · domains · terms(속성 용어 — 도메인 필수) · entity_terms(엔터티 용어 — 도메인 없음, ST-R06)
 *   · codes · code_values
 * 만들지 않는 것: changes · publications · purge_log · pending_doc(P3). item_reservations는 schema-appr.ts(T-P2-201 — 결재 문서 항목을 가리킨다).
 *
 * 사전은 서버에 하나다(ST-R01) — 사용자 · 프로젝트별 사전을 고르거나 연결하는 칸이 없다. 출처(src)는 공통 · 기관 둘뿐.
 * 항목 공통 칸: src · edition_ver(공통 판) · status(사용 · 폐기) · ver(항목 버전, 신규 승인 = 1 — §13.4 예약이 기대 버전으로 쓴다)
 *   · synonyms(이음동의어) · forbidden(금칙어) · enact_round(제정차수 원문) · chosung(초성 — 앱이 채운다: @neodb/rules chosungOf).
 * 값 목록(DICT_SRC · DICT_STATUS)은 @neodb/domain dict.ts와 같다(worktree 접합 때문에 import 없이 — schema.ts와 같은 처리).
 *
 * 검색 색인(23 §6-1 #1): 검색 대상 표(단어 · 도메인 · 용어 · 엔터티 용어 · 코드)마다 name · abbr · chosung 세 열에 gin_trgm_ops,
 * 2글자 이하 앞부분 일치용으로 같은 세 열에 btree text_pattern_ops. 3자 이상 부분 일치의 영문 · 설명 · 이음동의어 · 금칙어는 생성 열 search_extra 하나에 gin_trgm_ops(D-030).
 *   검색용 표 하나(스파이크 bench.js의 dict_item)가 아니라 표마다 두는 이유: 항목 원본에 바로 색인하면 동기화(트리거 · 이중 쓰기 · 버전 경합)가 없고,
 *   종류 필터는 표 하나만 읽으면 된다. 통합 검색은 표마다 같은 조건 UNION ALL — 표마다 자기 색인을 쓴다(실행 계획은 통합 시험이 확인).
 */
export const dict = pgSchema('dict');

const SRC = ['common', 'org'] as const;
const STATUS = ['active', 'retired'] as const;

export const commonEditions = dict.table(
  'common_editions',
  {
    /** 판 표기 — 예 2025.11 */
    ver: text('ver').primaryKey(),
    /** 제정차수(예 8 = ‘8차(2025.11)’) */
    round: integer('round').notNull(),
    /** 원본 기준일 */
    baseDate: date('base_date').notNull(),
    words: integer('words').notNull(),
    terms: integer('terms').notNull(),
    entityTerms: integer('entity_terms').notNull(),
    domains: integer('domains').notNull(),
    codes: integer('codes').notNull(),
    /** 원본 파일(줄 끝 LF로 맞춤)의 SHA-256 — 같은 판을 다시 적재하면 건너뛰고, 내용이 다르면 멈춘다 */
    sourceHash: text('source_hash').notNull(),
    loadedAt: timestamp('loaded_at', { withTimezone: true }).notNull().defaultNow(),
    /** 이 판을 반영한 결재 문서(T-P3-601 · 0034) — 처음 적재한 판은 null. 지금 판 = round가 가장 큰 것. 외래 키(appr.documents)는 0034 SQL에만 — 순환 import */
    docId: text('doc_id'),
    /** 보관한 항목 수 — 함수 dict.archive_edition만 적는다. null = 아직 보관하지 않음 */
    archivedN: integer('archived_n'),
  },
  (t) => [check('common_editions_counts_ck', sql`${t.words} >= 0 and ${t.terms} >= 0 and ${t.entityTerms} >= 0 and ${t.domains} >= 0 and ${t.codes} >= 0`)],
);

/** 항목 공통 칸 — 표마다 새 열 객체(drizzle 열은 표 하나에만 붙는다) */
const itemCols = () => ({
  id: text('id').primaryKey(),
  src: text('src', { enum: SRC }).notNull(),
  editionVer: text('edition_ver').references(() => commonEditions.ver),
  status: text('status', { enum: STATUS }).notNull().default('active'),
  ver: integer('ver').notNull().default(1),
  name: text('name').notNull(),
  /** 영문약어(대문자 · 숫자 · _) — 도메인은 빈 문자열 */
  abbr: text('abbr').notNull().default(''),
  chosung: text('chosung').notNull(),
  eng: text('eng').notNull().default(''),
  description: text('description').notNull().default(''),
  synonyms: text('synonyms').array().notNull().default(sql`'{}'::text[]`),
  forbidden: text('forbidden').array().notNull().default(sql`'{}'::text[]`),
  enactRound: text('enact_round').notNull().default(''),
  /**
   * 검색용 생성 열(D-030) — 영문명 · 설명 · 이음동의어 · 금칙어를 공백을 지워 줄바꿈으로 이은 값. DB가 계산한다(불변 함수 dict.search_extra_of — 0003).
   * 3자 이상 부분 일치에서 색인 없는 4열 대신 이 열 하나를 trigram으로 찾는다(@neodb/rules planSearch).
   */
  searchExtra: text('search_extra').generatedAlwaysAs(sql`dict.search_extra_of(eng, description, synonyms, forbidden)`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * 적용 범위 칸(T-P3-007 · D-073 · F-693, 0022) — 단어 · 도메인 · 용어 · 엔터티 용어. 코드(codes)의 scope · target_system과 같은 모양 · 같은 제약.
 * 목업 결정 Q3(기관 사전 하나, 항목마다 ‘기관 공통’ 또는 시스템 전용). 이름 · 약어 유일 판정에는 영향이 없다(표시 · 필터 · 검사 칸).
 * 신청 · 반영 값 규칙은 @neodb/rules finalDictScope · dictScopeProblems 한 곳.
 */
const scopeCols = () => ({
  scope: text('scope', { enum: ['common', 'system'] }).notNull().default('common'),
  targetSystem: text('target_system'),
});
const scopeCheck = (p: string, t: { scope: AnyPgColumn; targetSystem: AnyPgColumn }) =>
  check(`${p}_scope_ck`, sql`${t.scope} in ('common', 'system') and (${t.scope} = 'system') = (${t.targetSystem} is not null)`);

type ItemTable = { id: AnyPgColumn; src: AnyPgColumn; status: AnyPgColumn; editionVer: AnyPgColumn; ver: AnyPgColumn; name: AnyPgColumn; abbr: AnyPgColumn; chosung: AnyPgColumn; searchExtra: AnyPgColumn };

/** 검색 색인 7개(+ search_extra trigram — D-030) + 항목 공통 제약 — 공통 항목은 판이 있고 기관 항목은 판이 없다 · 버전은 1 이상 */
const itemExtras = (p: string, t: ItemTable) => [
  index(`${p}_name_trgm`).using('gin', sql`${t.name} gin_trgm_ops`),
  index(`${p}_abbr_trgm`).using('gin', sql`${t.abbr} gin_trgm_ops`),
  index(`${p}_chosung_trgm`).using('gin', sql`${t.chosung} gin_trgm_ops`),
  index(`${p}_name_prefix`).using('btree', sql`${t.name} text_pattern_ops`),
  index(`${p}_abbr_prefix`).using('btree', sql`${t.abbr} text_pattern_ops`),
  index(`${p}_chosung_prefix`).using('btree', sql`${t.chosung} text_pattern_ops`),
  index(`${p}_extra_trgm`).using('gin', sql`${t.searchExtra} gin_trgm_ops`),
  index(`${p}_sort`).on(t.name, t.id),
  check(`${p}_src_edition_ck`, sql`(${t.src} = 'common') = (${t.editionVer} is not null)`),
  check(`${p}_ver_ck`, sql`${t.ver} >= 1`),
  check(`${p}_src_ck`, sql`${t.src} in ('common', 'org')`),
  check(`${p}_status_ck`, sql`${t.status} in ('active', 'retired')`),
];

/** 도메인 그룹(DA · Admin 직접 관리 — 결재 없음) */
export const domainGroups = dict.table(
  'domain_groups',
  {
    id: text('id').primaryKey(),
    src: text('src', { enum: SRC }).notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    status: text('status', { enum: STATUS }).notNull().default('active'),
    /** 낙관적 잠금(T-P3-301 · 0030) — 고칠 때마다 +1 */
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
  },
  (t) => [uniqueIndex('domain_groups_name_uq').on(t.name), check('domain_groups_rev_ck', sql`${t.rev} >= 1`), check('domain_groups_src_ck', sql`${t.src} in ('common', 'org')`), check('domain_groups_status_ck', sql`${t.status} in ('active', 'retired')`)],
);

/** 도메인 분류 — 그룹 아래 */
export const domainClasses = dict.table(
  'domain_classes',
  {
    id: text('id').primaryKey(),
    src: text('src', { enum: SRC }).notNull(),
    groupId: text('group_id').notNull().references(() => domainGroups.id),
    name: text('name').notNull(),
    status: text('status', { enum: STATUS }).notNull().default('active'),
    /** T-P3-301 · 0030: 설명 · 항목 버전(변경 · 사용 중지 신청의 기대 버전) */
    description: text('description').notNull().default(''),
    ver: integer('ver').notNull().default(1),
    /** 연결 형식단어 이름(0030) — null이면 이 분류를 가리키는 형식단어(words.domain_class_id)에서 찾는다. 공통 형식단어를 기관 분류에 이을 때 공통 단어 행을 바꾸지 않으려고 따로 둔다 */
    formatWord: text('format_word'),
  },
  (t) => [
    check('domain_classes_ver_ck', sql`${t.ver} >= 1`),
    // 쓰는 중인 분류끼리만(T-P3-301 · 0030) — 사용 중지한 이름은 다시 추가할 수 있다(@neodb/rules classProblems)
    uniqueIndex('domain_classes_group_name_uq').on(t.groupId, t.name).where(sql`${t.status} = 'active'`),
    index('domain_classes_name_idx').on(t.name),
    check('domain_classes_src_ck', sql`${t.src} in ('common', 'org')`),
    check('domain_classes_status_ck', sql`${t.status} in ('active', 'retired')`),
  ],
);

export const words = dict.table(
  'words',
  {
    ...itemCols(),
    /** 형식단어 — 도메인 분류를 정하는 단어 */
    ...scopeCols(),
    isFormat: boolean('is_format').notNull().default(false),
    domainClassId: text('domain_class_id').references(() => domainClasses.id),
    /** 엔터티 분류어 · 접미(_M · _D · _R) — 30 §2.1 Q-6 */
    entityWord: boolean('entity_word').notNull().default(false),
    entitySuffix: text('entity_suffix'),
    /** 같은 이름 허용 사유(동음이의어) */
    dupReason: text('dup_reason'),
  },
  (t) => [...itemExtras('words', t), scopeCheck('words', t)],
);

/** 개인정보 구분 — @neodb/domain PRIVACY_KINDS와 같다(시험이 확인) */
export const PRIVACY_KINDS_DB = ['none', 'general', 'unique', 'sensitive'] as const;

export const domains = dict.table(
  'domains',
  {
    ...itemCols(),
    ...scopeCols(),
    groupId: text('group_id').references(() => domainGroups.id),
    classId: text('class_id').references(() => domainClasses.id),
    /** 데이터타입 원문(NUMERIC · CHAR · VARCHAR · DATETIME 등) */
    dataType: text('data_type').notNull(),
    length: integer('length'),
    scale: integer('scale'),
    unit: text('unit').notNull().default(''),
    allowed: text('allowed').notNull().default(''),
    storeFmt: text('store_fmt').notNull().default(''),
    showFmt: text('show_fmt').notNull().default(''),
    /** 보안 속성(ST-R10 · 30 Q-7): 개인정보 여부 · 보호등급 · 암호화 여부 · 암호화 방법 */
    personal: boolean('personal').notNull().default(false),
    protectLevel: text('protect_level'),
    encrypted: boolean('encrypted').notNull().default(false),
    encryptMethod: text('encrypt_method'),
    /** 개인정보 구분(T-P3-801 · 0032) · 법정 근거 — personal은 구분에서 정해진다(트리거 domains_privacy_sync가 맞추고 domains_privacy_ck가 지킨다). 값 = @neodb/domain PRIVACY_KINDS */
    privacyKind: text('privacy_kind', { enum: PRIVACY_KINDS_DB }).notNull().default('none'),
    privacyBasis: text('privacy_basis'),
  },
  (t) => [
    ...itemExtras('domains', t),
    scopeCheck('domains', t),
    check('domains_len_ck', sql`(${t.length} is null or ${t.length} > 0) and (${t.scale} is null or ${t.scale} >= 0)`),
    check('domains_encrypt_ck', sql`${t.encrypted} or ${t.encryptMethod} is null`),
    check('domains_privacy_ck', sql`${t.privacyKind} in ('none', 'general', 'unique', 'sensitive') and ${t.personal} = (${t.privacyKind} <> 'none')`),
    check('domains_privacy_basis_ck', sql`char_length(${t.privacyBasis}) between 1 and 500`),
  ],
);

/** 코드 자체 규격의 타입 — @neodb/domain CODE_OWN_TYPES와 같다(시험이 확인) */
export const CODE_OWN_TYPES_DB = ['CHAR', 'VARCHAR', 'NUMERIC'] as const;

export const codes = dict.table(
  'codes',
  {
    ...itemCols(),
    /** 적용 범위 — 공통 · 시스템 */
    scope: text('scope', { enum: ['common', 'system'] }).notNull().default('common'),
    targetSystem: text('target_system'),
    /** 구조 — 단일 · 계층 */
    structure: text('structure', { enum: ['flat', 'tree'] }).notNull().default('flat'),
    /** 코드 타입 원문(행정표준 · 법정 · 자체 등) */
    codeType: text('code_type').notNull().default(''),
    /** 관리 기관 */
    orgName: text('org_name').notNull().default(''),
    domainId: text('domain_id').references(() => domains.id),
    /** 원본이 코드값 일부만 싣고 있음(…) */
    partial: boolean('partial').notNull().default(false),
    allowedRaw: text('allowed_raw').notNull().default(''),
    /** 자체 규격(T-P3-901 · 0033) — 도메인이 없는 코드만. 타입 · 길이는 함께 있거나 함께 없다 */
    ownType: text('own_type', { enum: CODE_OWN_TYPES_DB }),
    ownLength: integer('own_length'),
  },
  (t) => [
    ...itemExtras('codes', t),
    check('codes_scope_ck', sql`${t.scope} in ('common', 'system') and (${t.scope} = 'system') = (${t.targetSystem} is not null)`),
    check('codes_structure_ck', sql`${t.structure} in ('flat', 'tree')`),
    check(
      'codes_own_ck',
      sql`(${t.ownType} is null) = (${t.ownLength} is null) and (${t.ownType} is null or (${t.ownType} in ('CHAR', 'VARCHAR', 'NUMERIC') and ${t.ownLength} between 1 and 4000 and ${t.domainId} is null))`,
    ),
  ],
);

export const codeValues = dict.table(
  'code_values',
  {
    codeId: text('code_id').notNull().references(() => codes.id, { onDelete: 'cascade' }),
    /** 코드값 — 문자열(앞자리 0 보존) */
    value: text('value').notNull(),
    meaning: text('meaning').notNull(),
    parentValue: text('parent_value'),
    sort: integer('sort').notNull().default(0),
    validFrom: date('valid_from'),
    validTo: date('valid_to'),
    status: text('status', { enum: STATUS }).notNull().default('active'),
  },
  (t) => [primaryKey({ columns: [t.codeId, t.value] }), check('code_values_status_ck', sql`${t.status} in ('active', 'retired')`)],
);

/** 속성 용어 — 도메인 필수(용어 유형 ‘속성’) */
export const terms = dict.table(
  'terms',
  {
    ...itemCols(),
    ...scopeCols(),
    domainId: text('domain_id').notNull().references(() => domains.id),
    /** 구성 단어 id(순서) — 원본에서 풀리지 않으면 빈 배열 */
    wordIds: text('word_ids').array().notNull().default(sql`'{}'::text[]`),
    allowed: text('allowed').notNull().default(''),
    storeFmt: text('store_fmt').notNull().default(''),
    showFmt: text('show_fmt').notNull().default(''),
    /** 행정표준코드 연결 */
    codeId: text('code_id').references(() => codes.id),
  },
  (t) => [...itemExtras('terms', t), scopeCheck('terms', t), index('terms_domain_idx').on(t.domainId), index('terms_code_idx').on(t.codeId), index('terms_word_ids_gin').using('gin', t.wordIds)],
);

/** 엔터티 용어 — 도메인 칸이 없다(ST-R06) */
export const entityTerms = dict.table(
  'entity_terms',
  {
    ...itemCols(),
    ...scopeCols(),
    wordIds: text('word_ids').array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [...itemExtras('entity_terms', t), scopeCheck('entity_terms', t), index('entity_terms_word_ids_gin').using('gin', t.wordIds)],
);
