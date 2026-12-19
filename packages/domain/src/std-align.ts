/**
 * T-P2-501 판정 투영(설계 §13.3) · 표준 맞추기 미리보기 · 적용(§13.1 316줄 동료 편집 보호) 계약 — 상수 · 형 · 작은 순수 함수.
 * 투영 표(model.judge_* · attr_idx · entity_idx)의 검사 목록이 이 값과 같다(packages/db schema-judge *_DB — 시험이 비교).
 * 이어받는 작업: 502(투영 worker — 세대 비교 · 영향 범위 재판정) · 503(미리보기 · 적용 서비스 → collab bulk 묶음) · 504(SC-34 · PN-33 화면).
 * 판정 함수는 @neodb/rules stdJudge(602a), 처리 방법 → 필드 계산은 @neodb/rules alignChanges · alignStale.
 */
import type { StdJudgeCode, StdJudgeState } from './std-judge.js';

/* ---------- 세대 · 투영 머리 ---------- */

/** 세대 종류 — 사전 · 타입(매핑 · 논리 타입) · 정책. 바뀌면 DB 트리거가 트랜잭션당 한 번 올린다(model.judge_gens) */
export const JUDGE_GEN_KINDS = ['dict', 'type', 'policy'] as const;
export type JudgeGenKind = (typeof JUDGE_GEN_KINDS)[number];
export type JudgeGens = Readonly<Record<JudgeGenKind, number>>;

/** 투영 머리 상태 — building 처음 만드는 중 · fresh 최신 · stale 세대가 올라 다시 판정 대기 · failed 계산 실패(error_code) */
export const JUDGE_HEAD_STATES = ['building', 'fresh', 'stale', 'failed'] as const;
export type JudgeHeadState = (typeof JUDGE_HEAD_STATES)[number];

/** 투영 원본 — work 작업본(원본 seq) · snap 확정본/제출본(스냅샷 해시 — 601) */
export const JUDGE_SRC_KINDS = ['work', 'snap'] as const;
export type JudgeSrcKind = (typeof JUDGE_SRC_KINDS)[number];

/**
 * 바뀐 참조 종류(model.judge_dirty.ref_kind). word · term · domain · entity_term · code = 사전 항목(키 id:<id> · name:<이름 키>),
 * type_map = 시스템 타입 매핑(키 sys:<시스템 코드>, 논리 타입 표가 바뀌면 *) · policy = 정책(키 * — 전체 재판정).
 */
export const JUDGE_REF_KINDS = ['word', 'term', 'domain', 'entity_term', 'code', 'type_map', 'policy'] as const;
export type JudgeRefKind = (typeof JUDGE_REF_KINDS)[number];
/** 역참조 색인(model.judge_refs)에 넣는 종류 — 항목 단위로 영향 범위를 찾는 사전 항목만 */
export const JUDGE_ITEM_REF_KINDS = ['word', 'term', 'domain', 'entity_term', 'code'] as const;
export type JudgeItemRefKind = (typeof JUDGE_ITEM_REF_KINDS)[number];

/** 판정 규칙 판 — stdJudge · judgeRefs 결과가 달라지게 바꾸면 올린다(투영 머리 rules_ver보다 크면 전체 재구축 신호) */
// 2 = 문서 표시(ok · ex · req) 확인 · 엔터티 간 같은 속성 id 표시 제외(T-P2-602s 수정 1 · D-057)
// 3 = W-UNREG 행에도 cand(미등록 단어)를 채움(F-636 · T-P2-CB1) — 투영 attr_idx.cand가 달라지므로 기존 머리(rules_ver 2)는 전체 재구축
// 4 = 테이블명 있는 엔터티의 역참조(judgeRefs) · 엔터티 사유 건수(MD-54) — 기존 머리(rules_ver 3)는 전체 재구축(T-P2-G6F11 수정 2 · TPG6F11-R1-03)
// 5 = 투영 행 판정 입력 지문 sig(T-P2-G6F26 · D-086 — attr_idx · entity_idx.sig, rules judgeInputSigs) — 기존 머리(rules_ver 4)는 sig가 비어 있으므로 전체 재구축
// 6 = 삭제된 용어 T-GONE(사전 삭제 항목 읽기) · 테이블명 있는 엔터티 행을 stdJudge가 냄(예외 X-EX 포함)(T-P3-014b · F-809 · F-711) — 기존 머리(rules_ver 5)는 전체 재구축
// 7 = 테이블명 있는 엔터티 행 — 미지정 · 물리명 ≠ 테이블명이면 사전 같은 이름 용어(T-HAVE) → 열린 엔터티 용어 신청(T-WAIT, 다른 시스템 전용 제외) 순서(T-P3-G6F4 · 수정 1) — 기존 머리(rules_ver 6)는 전체 재구축
export const JUDGE_RULES_VER = 7;

/** PN-33 입력 즉시 판정(stdAlignJudgeNames) 한 번에 받는 이름 수 */
export const JUDGE_NAMES_MAX = 50;

/** 참조 키 — 사전 항목 id */
export const judgeIdKey = (id: string): string => `id:${id}`;

/**
 * 참조 키 — 이름(NFC · 앞뒤 공백 · 탭 · 줄바꿈 제거 · 라틴 대문자만 소문자). 미등록 단어는 id가 없어 이름으로만 걸린다.
 * DB 함수 model.judge_name_key(0013)와 같은 결과(btrim 문자 목록 · translate A-Z) — 통합 시험이 맞춰 본다.
 */
export const judgeNameKey = (name: string): string =>
  `name:${name.normalize('NFC').replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, '').replace(/[A-Z]/g, (c) => c.toLowerCase())}`;

/** 판정 기준 — 미리보기 응답 · 적용 요청 · 투영 머리가 같은 모양. srcSeq = 작업본 순번(확정본이면 null) */
export interface JudgeBasis {
  srcSeq: number | null;
  dictGen: number;
  typeGen: number;
  policyGen: number;
  rulesVer: number;
}

/**
 * ‘오래된 결과는 새 결과를 덮지 못함’(§13.3) — next의 원본 seq · 세 세대 · 규칙 판이 각각 cur 이상이고 하나라도 클 때만 참.
 * 원본 seq는 둘 다 있을 때만 비교한다(확정본끼리 · 원본이 바뀐 경우는 세대 · 규칙 판만). 같은 값이면 거짓(다시 쓰지 않음).
 */
export function judgeBasisNewer(next: JudgeBasis, cur: JudgeBasis): boolean {
  const pairs: Array<[number, number]> = [[next.dictGen, cur.dictGen], [next.typeGen, cur.typeGen], [next.policyGen, cur.policyGen], [next.rulesVer, cur.rulesVer]];
  if (next.srcSeq !== null && cur.srcSeq !== null) pairs.push([next.srcSeq, cur.srcSeq]);
  return pairs.every(([a, b]) => a >= b) && pairs.some(([a, b]) => a > b);
}

/** 미리보기 뒤 적용 사이에 바뀐 기준 부분(ALIGN_BASIS_CHANGED detail.changed) */
export const ALIGN_BASIS_PARTS = ['dict', 'type', 'policy', 'rules'] as const;
export type AlignBasisPart = (typeof ALIGN_BASIS_PARTS)[number];

/** 미리보기 기준(was)과 지금 기준(now)이 다른 부분 — 원본 seq는 보지 않는다(항목마다 alignStale로 재검토) */
export function alignBasisChanged(was: JudgeBasis, now: JudgeBasis): AlignBasisPart[] {
  const out: AlignBasisPart[] = [];
  if (was.dictGen !== now.dictGen) out.push('dict');
  if (was.typeGen !== now.typeGen) out.push('type');
  if (was.policyGen !== now.policyGen) out.push('policy');
  if (was.rulesVer !== now.rulesVer) out.push('rules');
  return out;
}

/** 409 ALIGN_BASIS_CHANGED detail — 다시 미리보기 */
export interface AlignBasisChangedDetail { changed: AlignBasisPart[]; basis: JudgeBasis }

/** 상태별 수(투영 머리 counts · 목업 flowCounts) — left = unreg + comb + rule(신청 중 제외), todo = okapply + comb + unreg + rule(SC-34 ‘할 일’), done = T-DONE 행 */
export type StdJudgeCounts = Readonly<Record<StdJudgeState, number>> & { readonly total: number; readonly done: number; readonly todo: number; readonly left: number };

/* ---------- 판정 사유(MD-53 · MD-54 — 투영 보조 칸 reason) ---------- */

/**
 * 판정 사유 — MD-53 컬럼 12개(SWS 사유 그대로) + MD-54 엔터티 3개. 화면 상태 · 숫자는 목업 st · code(판정은 하나 — 02-flows 327줄)이고,
 * 이 사유는 투영 보조 칸(attr_idx · entity_idx.reason)이다. 판정 코드와 대응이 없는 사유(연결 기준 변경 · 도메인 정의 변경 · DB 타입≠도메인 ·
 * 코드 그룹 불일치 · 분류어 접미 등)는 502가 입력(용어 연결 · 도메인 비교)이 생길 때 채우고, 그 전엔 null.
 */
export const STD_REASONS = [
  'name_missing', 'term_unset', 'term_missing', 'term_link_error', 'link_basis_changed', 'term_abbr_mismatch', 'term_unapproved', 'col_name_ne_term',
  'domain_missing', 'domain_changed', 'db_type_ne_domain', 'code_group_mismatch', 'entity_term_unset', 'table_ne_entity_term', 'class_suffix_mismatch',
] as const;
export type StdReason = (typeof STD_REASONS)[number];

export const STD_REASON_LABEL: Readonly<Record<StdReason, string>> = {
  name_missing: '이름 누락',
  term_unset: '용어 미지정',
  term_missing: '용어 없음',
  term_link_error: '용어 연결 오류',
  link_basis_changed: '연결 기준 변경',
  term_abbr_mismatch: '용어명·약어 불일치',
  term_unapproved: '미승인·미사용',
  col_name_ne_term: '컬럼명≠용어',
  domain_missing: '도메인 없음',
  domain_changed: '도메인 정의 변경',
  db_type_ne_domain: 'DB 타입≠도메인',
  code_group_mismatch: '코드 그룹 불일치',
  entity_term_unset: '엔터티 용어 미지정',
  table_ne_entity_term: '테이블명≠엔터티 용어 물리명',
  class_suffix_mismatch: '분류어 접미 불일치',
};

/** 속성 행 코드 → 사유(대응이 있는 것만) */
const ATTR_REASON: Partial<Record<StdJudgeCode, StdReason>> = {
  'T-HAVE': 'term_unset',
  'T-WAIT': 'term_unapproved',
  'T-ENDED': 'term_unapproved',
  'T-GONE': 'term_link_error',
  'T-COMB': 'term_missing',
  'T-SUS': 'term_missing',
  'W-PEND': 'term_missing',
  'W-CAND': 'term_missing',
  'W-UNREG': 'term_missing',
};
/** 엔터티 행(테이블명) 코드 → 사유 */
const ENTITY_REASON: Partial<Record<StdJudgeCode, StdReason>> = {
  'E-NAME': 'entity_term_unset',
  'T-HAVE': 'entity_term_unset',
  'T-WAIT': 'entity_term_unset',
  'T-ENDED': 'entity_term_unset',
};

/** 판정 코드 → 보조 사유(없으면 null) — entRow = 엔터티(테이블명) 행 */
export function stdReasonOf(code: StdJudgeCode, entRow: boolean): StdReason | null {
  return (entRow ? ENTITY_REASON : ATTR_REASON)[code] ?? null;
}

/* ---------- 처리 방법 · 필드(목업 standardize.html procOpts 253줄 · 일괄 줄 56 ~ 65줄 · wcF 218줄 · model.html dbm-apply 2770 ~ 2785줄) ---------- */

/**
 * 처리 방법 — 값 ↔ 목업 문구(STD_ALIGN_ACTION_LABEL). 일괄 줄 [예외로 표시] = keep_ex, 더 보기 [비대상으로 지정] = mark_na.
 * 모델을 바꾸는 것(STD_ALIGN_MODEL_ACTIONS)만 적용 operation이 모델에 쓴다. 용어 신청 묶음 · 분해 확인 후 용어 신청은 504가 approvalsCreate(dict.request)로
 * 먼저 신청하고 받은 문서 id로 wait_term(신청 중 용어로 맞춤)을 고른다. 후보 등록 · 선행 승인 대기는 모델을 바꾸지 않는다(후보 큐 API = P3).
 */
export const STD_ALIGN_ACTIONS = [
  'apply_term', 'wait_term', 'relink', 'keep_ex', 'mark_na', 'request_term', 'decompose_request', 'cand_register', 'wait_prior',
] as const;
export type StdAlignAction = (typeof STD_ALIGN_ACTIONS)[number];

export const STD_ALIGN_ACTION_LABEL: Readonly<Record<StdAlignAction, string>> = {
  apply_term: '용어 적용',
  wait_term: '신청 중 용어로 맞춤',
  relink: '다른 용어로 연결',
  keep_ex: '예외로 유지',
  mark_na: '비대상 지정',
  request_term: '용어 신청 묶음',
  decompose_request: '분해 확인 후 용어 신청',
  cand_register: '후보 등록',
  wait_prior: '선행 승인 대기',
};

/**
 * 용어 자동분석 ⑤(요청 source wizard)에서만 더 고를 수 있는 처리(T-P3-601) — name_only ‘이름만 맞춤’: 아직 표준이 아닌 항목의 이름 · 물리명 · 타입만 제안값으로.
 * 표준 맞추기 화면의 목록(STD_ALIGN_ACTIONS)에는 넣지 않는다.
 */
export type StdAlignWizardAction = StdAlignAction | 'name_only';

export const STD_ALIGN_MODEL_ACTIONS =['apply_term', 'wait_term', 'relink', 'keep_ex', 'mark_na'] as const satisfies readonly StdAlignAction[];

/**
 * 표준 맞추기가 읽고 쓰는 항목 필드 — name 이름 · phys 물리명 · t 논리 타입 · len · scale · domain 도메인 id · term 연결 용어 id(엔터티 = 엔터티 용어) ·
 * s 표준 상태(StdStatus — 엔터티는 ex 또는 null) · doc 연결 신청 문서 · cand 후보 연결 · why 예외/비대상 사유.
 * model-doc 칸(term · s · doc · cand · why — 지금은 model.extra)은 503(공동 편집)이 정한다 — 이 계약은 이름만.
 */
export const STD_ALIGN_FIELDS = ['name', 'phys', 't', 'len', 'scale', 'domain', 'term', 's', 'doc', 'cand', 'why'] as const;
export type StdAlignField = (typeof STD_ALIGN_FIELDS)[number];
export type StdAlignValue = string | number | boolean | null;
export type StdAlignValues = Partial<Record<StdAlignField, StdAlignValue>>;
export type StdAlignItemKind = 'entity' | 'attr';

/** 처리 방법이 쓰는 필드(목업 model.html dbm-apply — 그 처리가 실제로 바꾸는 칸). 순서는 STD_ALIGN_FIELDS 순서 */
const WRITES: Readonly<Record<StdAlignItemKind, Partial<Record<StdAlignWizardAction, readonly StdAlignField[]>>>> = {
  attr: {
    apply_term: ['name', 'phys', 't', 'len', 'scale', 'domain', 'term', 's', 'doc', 'cand'],
    wait_term: ['name', 'phys', 't', 'len', 'scale', 'domain', 's', 'doc', 'cand'],
    relink: ['name', 'phys', 't', 'len', 'scale', 'domain', 'term'],
    keep_ex: ['s', 'cand', 'why'],
    mark_na: ['s', 'why'],
    name_only: ['name', 'phys', 't', 'len', 'scale'],
  },
  entity: {
    name_only: ['phys'],
    apply_term: ['phys', 'term', 'doc'], // 승인 완료(T-DONE) 행 반영은 신청 연결도 지운다(목업 model.html 2750 delete e.reqDoc · TPG6F19-04 · D-082 덧붙임 2)
    wait_term: ['phys', 'doc'],
    keep_ex: ['s', 'why'],
  },
};

/** 그 항목 종류 · 처리 방법이 쓰는 필드(모델을 안 바꾸는 처리 · 엔터티에 없는 처리는 []) */
export function alignWrites(kind: StdAlignItemKind, action: StdAlignWizardAction): StdAlignField[] {
  return [...(WRITES[kind][action] ?? [])];
}

/**
 * 동료 편집 보호 비교 필드(목업 wcF) = 쓰는 필드 + 판정 근거 이름(속성은 + 표준 상태, name_only는 + 타입을 정할 때 본 도메인 연결). 이 필드만 미리보기 당시 값과 지금 값을 견준다 —
 * 다른 필드 · 다른 항목의 저장은 재검토로 보내지 않는다(WR-16). 순서는 STD_ALIGN_FIELDS 순서.
 */
export function alignWatch(kind: StdAlignItemKind, action: StdAlignWizardAction): StdAlignField[] {
  const f = new Set<StdAlignField>([...alignWrites(kind, action), 'name', ...(kind === 'attr' ? (['s'] as const) : []), ...(kind === 'attr' && action === 'name_only' ? (['domain'] as const) : [])]);
  return STD_ALIGN_FIELDS.filter((x) => f.has(x));
}

/**
 * 적용 요청 pick.was에서 빠진 비교 필드(TP2501-07) — alignWatch(kind, action) 중 was에 키가 없는 것(값 null은 있는 것). 하나라도 있으면
 * 적용 요청은 400 VALIDATION_REQUIRED_INPUT(field picks[i].was) — 빠진 필드는 동료 편집을 견줄 수 없다. 조각 StdAlignApplyPick 스키마도 같은 키를 요구한다.
 */
export function alignWasMissing(pick: { kind: StdAlignItemKind; action: StdAlignWizardAction; was?: StdAlignValues }): StdAlignField[] {
  return alignWatch(pick.kind, pick.action).filter((k) => !pick.was || !Object.hasOwn(pick.was, k));
}

/** 적용 요청 고른 행 — was 필수(alignWasMissing이 빈 배열이어야 한다) */
export type StdAlignApplyPick = StdAlignPick & { was: StdAlignValues };

/** 바꿀 필드 하나의 전후 */
export interface StdAlignFieldChange { before: StdAlignValue; after: StdAlignValue }

/**
 * 미리보기 계산 결과 한 항목(@neodb/rules alignChanges). fields = 실제로 바뀌는 필드만(전후가 같으면 뺀다 — 빈 객체면 모델 변경 없음),
 * was = 비교 필드(alignWatch)의 지금(미리보기 당시) 값 — 적용 요청 pick.was로 그대로 돌려보낸다. skip = 계산하지 못한 까닭(적용하지 않는다).
 */
export interface StdAlignChange {
  itemId: string;
  kind: StdAlignItemKind;
  /** 엔터티 id(속성이면 소속 엔터티, 엔터티면 자기 id) */
  entityId: string;
  action: StdAlignAction;
  fields: Partial<Record<StdAlignField, StdAlignFieldChange>>;
  was: StdAlignValues;
  skip?: StdAlignSkip;
}

/** 계산하지 못한 까닭 — gone 항목 없음 · not_allowed 그 행에 고를 수 없는 처리 · no_term 연결할 용어 없음 · no_doc 신청 문서 없음 · no_why 사유 없음 */
export const STD_ALIGN_SKIPS = ['gone', 'not_allowed', 'no_term', 'no_doc', 'no_why'] as const;
export type StdAlignSkip = (typeof STD_ALIGN_SKIPS)[number];

/**
 * 고른 행 하나(미리보기 · 적용 요청 본문). 대상은 안정 id(itemId)로만 찾는다 — 이름으로 찾지 않는다(§13.1 316줄).
 * termId = 용어 적용 · 다른 용어로 연결에서 고른 용어(없으면 제안 용어), docId = 신청 중 용어로 맞춤의 신청 문서(approvalsCreate 결과 · 진행 중 문서),
 * proposal = 신청할 · 신청 중인 용어 이름 · 물리명 · 도메인(제안값), why = 예외 · 비대상 사유,
 * was = 미리보기 응답 change.was 그대로(적용 요청에서 필수 — 그사이 바뀐 대상을 가린다, 미리보기 요청에서는 생략).
 * entityId(F-1212) = 대상의 엔터티(속성이면 소속 엔터티, 엔터티면 자기 id) — 속성 id는 엔터티 안에서만 고유하므로 (entityId, itemId) 쌍으로 찾는다.
 *   web은 늘 보낸다. 없으면(옛 web) 속성 id가 문서에 하나일 때만 그 엔터티로 처리하고, 둘 이상이면 409 CONFLICT_STATE detail.reason STD_ALIGN_AMBIGUOUS.
 */
export interface StdAlignPick {
  itemId: string;
  entityId?: string;
  kind: StdAlignItemKind;
  action: StdAlignAction;
  termId?: string;
  docId?: string;
  proposal?: { name: string; phys?: string; domainId?: string };
  why?: string;
  was?: StdAlignValues;
}

/** 용어 자동분석 ⑤의 고름 · 계산 결과(T-P3-601) — 모양은 표준 맞추기와 같고 처리에 name_only가 더 있다 */
export type StdAlignWizardPick = Omit<StdAlignPick, 'action'> & { action: StdAlignWizardAction };
export type StdAlignWizardChange = Omit<StdAlignChange, 'action'> & { action: StdAlignWizardAction };

/** entityId 없는 고름의 속성 id가 문서에서 둘 이상의 엔터티에 있을 때(F-1212) — 409 CONFLICT_STATE detail.reason. 조용히 첫 번째를 고르지 않는다 */
export const STD_ALIGN_AMBIGUOUS = 'ambiguousItem';

/** 재검토로 남긴 대상 — changed 그사이 비교 필드가 바뀜 · gone 지워짐(403b BatchReviewItem why 중 같은 두 값) */
export const STD_ALIGN_REVIEW_WHY = ['changed', 'gone'] as const;
export type StdAlignReviewWhy = (typeof STD_ALIGN_REVIEW_WHY)[number];
export interface StdAlignReviewItem {
  itemId: string;
  /** 대상의 엔터티(F-1212 — 늘 채움). 엔터티 id를 모르는 옛 요청(entityId 없음)에서 사라진 속성이면 '' */
  entityId: string;
  kind: StdAlignItemKind;
  why: StdAlignReviewWhy;
  /** changed일 때 바뀐 필드와 미리보기 → 지금 값(목업 drawRev ‘그사이 바뀐 값’) */
  fields?: Partial<Record<StdAlignField, StdAlignFieldChange>>;
}

/** 미리보기 요약(목업 352줄 미리보기 줄 · 417 ~ 431줄 적용 요약) */
export interface StdAlignSummary {
  /** 모델 변경 항목 수(예외 · 비대상 기록 포함) */
  modelChanges: number;
  /** 결재 신청할 용어 수(용어 신청 묶음 · 분해 확인 후 — 같은 용어 이름 + 물리명은 한 번) */
  dictRequests: number;
  /** 후보 등록 수 */
  candidates: number;
  /** 적용 뒤 남는 미준수(judgeCounts.left) */
  left: number;
  /** 물리명이 바뀌는 항목 수(운영 DB 영향 경고 — 목업 84줄) */
  physChanges: number;
}

/** 적용 결과(stdAlignApply 200) — changeBatchId · seq · checkpointId는 적용 0건이면 null */
export interface StdAlignResult {
  changeBatchId: string | null;
  seqFrom: number | null;
  seqTo: number | null;
  /**
   * 묶음 적용 직전 시점 id(`<seq>-before_bulk` — checkpointIdOf, 시점 목록 · 되돌리기 API의 id) — collab bulk가 묶음 직전 순번(seqFrom - 1)에 남긴 시점.
   * 화면 [실행 취소]가 이 시점으로 되돌린다(F-608). 적용 0건 · 시점 행을 찾지 못하면 null
   */
  checkpointId: string | null;
  applied: number;
  review: StdAlignReviewItem[];
  counts: StdJudgeCounts;
}
