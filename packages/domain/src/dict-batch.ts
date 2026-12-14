/**
 * 사전 엑셀 일괄(왕복) 계약 — T-P3-101. 목업 excel-import.html(SC-13 — ST 263줄 · RULES 288줄 · GUIDE 293줄 · KC 432줄 · plan 944줄) ·
 * uploads.html(SC-15) · assets/app.js(업로드 묶음 1008 ~ 1016 · batchState 1434 ~ 1445) · ux/07-dict-excel-roundtrip(E1 ~ E4 · §4) · 설계 §5.4 · §13.4 · §13.7.
 * 추적: ST-R04(일괄등록) · MD-08(엑셀 일괄 신청) · MD-09(분해 후보 선택) · MD-38(단어 · 도메인 · 코드값 · 오류 가이드).
 *
 * 저장(packages/db schema-intake.ts dict_*): 묶음 한 행(진행률 · 집계 · 입력 지문) · 행(COPY 가능한 평평한 칸) · 보류 · 기준본(편집용 내려받기 기록).
 * 판정(packages/rules dict-batch.ts classifyDictRow)은 결재 재검사와 같은 checkItem을 쓴다 — 화면 · worker · api가 같은 함수.
 * DB 검사 목록(*_DB)과 같아야 한다 — packages/db/test/dict-batch-schema.test.ts가 비교한다.
 */
import type { HeaderSpec } from './intake.js';

/* ---------- 종류 · 방식 · 상태 ---------- */

/** 엑셀 종류 — 목업 KC(용어 · 단어 · 도메인 · 코드). 엔터티 용어는 엑셀 일괄 대상이 아니다 */
export const DICT_BATCH_KINDS = ['word', 'domain', 'term', 'code'] as const;
export type DictBatchKind = (typeof DICT_BATCH_KINDS)[number];
export const DICT_BATCH_KIND_NAME: Readonly<Record<DictBatchKind, string>> = { word: '단어', domain: '도메인', term: '용어', code: '코드값' };

/** 방식 — 왕복(편집용 파일 → 차이 비교) · 초기 적재(기관 사전이 빈 상태 첫 업로드 — 비교 대상 없이 신규만, 07 E2) */
export const DICT_BATCH_MODES = ['roundtrip', 'init'] as const;
export type DictBatchMode = (typeof DICT_BATCH_MODES)[number];

/**
 * 저장 상태 — reading(검증 중 — rows_done / rows_total) → ready(임시 저장 — 5단계 자동 저장, 30일) → submitted(신청함 — 결재 문서 연결).
 * failed = 파일 자체 오류 · 상한(error_code), discarded = 사용자가 취소. 화면 상태(신청됨 · 반영됨 · 보완)는 연결 문서에서 계산(dictBatchState).
 */
export const DICT_BATCH_STATUSES = ['reading', 'ready', 'failed', 'submitted', 'discarded'] as const;
export type DictBatchStatus = (typeof DICT_BATCH_STATUSES)[number];

/** 화면 상태(업로드 이력 · 1단계 — 목업 batchState 한 함수) */
export type DictBatchStateLabel = '검증 중' | '임시 저장' | '취소' | '신청됨' | '반영됨' | '보완';

const STATUS_LABEL: Readonly<Record<DictBatchStatus, DictBatchStateLabel>> = { reading: '검증 중', ready: '임시 저장', failed: '취소', submitted: '신청됨', discarded: '취소' };
const LIVE_STEPS: readonly string[] = ['da', 'biz', 'final'];

/** 묶음 상태 — 마지막 연결 문서가 반려 · 회수면 보완, 완료면 반영됨, 진행 중이면 신청됨, 문서가 없으면 저장 상태(목업 batchState 1435줄) */
export function dictBatchState(b: { status: DictBatchStatus; docs: ReadonlyArray<{ step: string }> }): DictBatchStateLabel {
  const d = b.docs[b.docs.length - 1];
  if (d && (d.step === 'rejected' || d.step === 'withdrawn')) return '보완';
  if (d && d.step === 'done') return '반영됨';
  if (d && LIVE_STEPS.includes(d.step)) return '신청됨';
  return STATUS_LABEL[b.status];
}
export const dictBatchStateLabel = (s: DictBatchStateLabel): string => (s === '보완' ? '반려·회수 — 보완 필요' : s);

/* ---------- 행 분류(MD-08 5색 · 07 E2 결과 분류) ---------- */

/** 행 분류 — 목업 ST 키 그대로. 상태(무슨 일인지)와 조치 색(tone)을 나눈다 */
export const DICT_ROW_STATES = ['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing'] as const;
export type DictRowState = (typeof DICT_ROW_STATES)[number];
export type DictRowTone = 'success' | 'mute' | 'info' | 'warning' | 'danger';
export interface DictRowStateMeta {
  label: string;
  tone: DictRowTone;
  /** 처리 열 문구 */
  action: string;
}
export const DICT_ROW_STATE_META: Readonly<Record<DictRowState, DictRowStateMeta>> = {
  new: { label: '신규', tone: 'success', action: '등록 신청' },
  chg: { label: '변경', tone: 'success', action: '변경 신청' },
  same: { label: '동일', tone: 'mute', action: '제외' },
  waitSame: { label: '같은 내용 결재 중', tone: 'info', action: '제외' },
  waitDiff: { label: '다른 내용 결재 중', tone: 'warning', action: '보류' },
  conflict: { label: '버전 충돌', tone: 'warning', action: '선택' },
  pick: { label: '후보 선택', tone: 'warning', action: '선택' },
  pre: { label: '선행 승인 필요', tone: 'warning', action: '보류' },
  err: { label: '오류', tone: 'danger', action: '보정' },
  missing: { label: '파일에서 빠짐', tone: 'mute', action: '무시' },
};
/** 보류 행 — 앞선 신청이 끝나면 [보류 행 다시 검증](07 E2 · 목업 plan hold) */
export const DICT_BATCH_HELD_STATES = ['waitDiff', 'pre'] as const satisfies readonly DictRowState[];

/** 행 선택 — conflict: keep(현재 값 유지, 기본) · file(파일 값으로 변경 신청) / missing: unuse(미사용 신청 — 사유 필요) / pick은 후보 번호(dict_batch_rows.pick) */
export const DICT_ROW_CHOICES = ['keep', 'file', 'unuse'] as const;
export type DictRowChoice = (typeof DICT_ROW_CHOICES)[number];

export type DictBatchCounts = Record<DictRowState, number>;
export const emptyDictBatchCounts = (): DictBatchCounts => Object.fromEntries(DICT_ROW_STATES.map((s) => [s, 0])) as DictBatchCounts;

/** 보류 남은 행 — 이어서 묶음(holdNext)을 만들었거나 임시 저장 · 취소면 0(목업 batchHoldLeft 1444줄) */
export function dictBatchHoldLeft(b: { counts: Partial<DictBatchCounts> | null; holdNext: string | null; state: DictBatchStateLabel }): number {
  const c = b.counts ?? {};
  const n = (c.waitDiff ?? 0) + (c.pre ?? 0);
  return n && !b.holdNext && b.state !== '임시 저장' && b.state !== '취소' ? n : 0;
}

/* ---------- 행 칸(평평한 열 — COPY) ---------- */

/** 행 값 칸 — 종류마다 쓰는 칸만 채운다(단어: name · abbr · eng · desc / 도메인: name · abbr · dg · type · len · scale · desc / 용어: name · abbr · dom · desc / 코드값: grp · v · nm · ord) */
export const DICT_ROW_FIELDS = ['name', 'abbr', 'eng', 'dom', 'dg', 'type', 'len', 'scale', 'desc', 'grp', 'v', 'nm', 'ord'] as const;
export type DictRowField = (typeof DICT_ROW_FIELDS)[number];
export type DictRowValues = Partial<Record<DictRowField, string>>;

/** 종류별 비교 칸(목업 KC.cmp — 이 칸이 다르면 변경) · 계산 칸(편집 불가 — 용어 약어 · 도메인명) */
export const DICT_BATCH_CMP: Readonly<Record<DictBatchKind, readonly DictRowField[]>> = {
  term: ['name', 'dom', 'desc'],
  word: ['name', 'abbr', 'eng', 'desc'],
  domain: ['name', 'dg', 'type', 'len', 'scale', 'desc'],
  code: ['grp', 'v', 'nm', 'ord'],
};
export const DICT_BATCH_CALC: Readonly<Record<DictBatchKind, readonly DictRowField[]>> = { term: ['abbr'], word: [], domain: ['name'], code: [] };

/** 칸 라벨(목업 KC.lbl) — 오류 가이드 · 비교 · 머리글 메모 */
export const DICT_ROW_LABELS: Readonly<Record<DictBatchKind, Readonly<Partial<Record<DictRowField | 'id', string>>>>> = {
  term: { name: '용어명', abbr: '영문약어명', dom: '도메인명', desc: '설명', id: '항목 ID(숨김 열)' },
  word: { name: '단어명', abbr: '영문약어명', eng: '영문명', desc: '설명', id: '항목 ID(숨김 열)' },
  domain: { name: '도메인명', abbr: '영문약어명', dg: '도메인그룹', type: '데이터 타입', len: '길이', scale: '소수점 길이', desc: '설명', id: '항목 ID(숨김 열)' },
  code: { grp: '코드', v: '코드값', nm: '코드값명', ord: '순서', id: '항목 ID(숨김 열)' },
};

/** 행 한 줄(API · 화면) — dict_batch_rows와 같은 칸 */
export interface DictBatchRow extends DictRowValues {
  /** 묶음 안 순번(1부터) — 쪽 커서 키 */
  n: number;
  /** 파일 행 번호(머리글 다음 = 2). 파일에서 빠진 행은 null */
  r: number | null;
  /** 숨김 열 — 항목 ID · 버전 · 기준본(파일 값) */
  itemId: string | null;
  itemVer: number | null;
  st: DictRowState;
  /** 대표 규칙 ID(DICT_BATCH_RULES) · 막는 칸 */
  rule: string | null;
  bad: string | null;
  why: string;
  /** 문제 전부(대표 포함) — 2건 이상일 때 */
  probs: string[] | null;
  /** 결재 대기 · 선행 승인의 신청번호 */
  doc: string | null;
  /** 경고 문구(신청 시 확인) · 경고 칸 */
  warn: string | null;
  /** 변경: 바뀐 칸의 현재 사전 값 */
  old: DictRowValues | null;
  /** 버전 충돌: 칸 단위 3방향 비교 */
  three: Array<{ field: DictRowField; base: string; cur: string; file: string }> | null;
  /** MD-09 분해 후보(‘단어+단어 · 약어’) · 고른 번호 */
  cands: string[] | null;
  pick: number | null;
  choice: DictRowChoice | null;
  /** 미사용 신청 사유 */
  unuseWhy: string | null;
  /** 화면에서 보정한 칸의 파일 값(‘파일 값 → 보정 값’ — 보정본 · 감사) */
  fixed: DictRowValues | null;
}

/* ---------- 규칙 ID · 오류 가이드(MD-38 · 07 E3) ---------- */

export interface DictBatchRule {
  label: string;
  /** 고치는 법 — 화면 툴팁 · 오류 가이드 시트 · 서버 문구가 같은 문장(07 E3) */
  guide: string;
  /** 대표 칸(목업 RULE_FIELD) */
  field?: DictRowField | 'id';
}
/** 규칙 ID 체계 — W(단어) · D(도메인) · T(용어) · CV(코드값) · X(파일 · 형식) · P(검수 기준) */
export const DICT_BATCH_RULE_RE = /^(W|D|T|CV|X|P)-[A-Z]+$/;

/** 규칙 — 목업 RULES(288줄) · GUIDE(293줄) · RULE_FIELD(312줄) 문구 그대로 */
export const DICT_BATCH_RULES = {
  'D-NOTFOUND': { label: '도메인 없음', guide: '사전에 있는 도메인명으로 바꾸세요(예: 연월일C8). 새 도메인이면 도메인 양식으로 먼저 신청합니다', field: 'dom' },
  'T-SPACE': { label: '이름 공백', guide: '용어명의 공백을 지우세요(예: 산출물 검수 일자 → 산출물검수일자)', field: 'name' },
  'X-ZERO': { label: '엑셀이 앞자리 0 제거', guide: '셀 서식을 텍스트로 바꾸고 앞자리 0을 살려 다시 입력하세요' },
  'X-DUPID': { label: '항목 ID 중복', guide: '한 항목 ID가 여러 행에 있습니다 — 복사한 행이면 숨김 열의 항목 ID를 지우세요', field: 'id' },
  'X-NAMEDUP': { label: '이름 중복', guide: '같은 이름이 이미 사전에 있습니다 — 그 항목의 행(항목 ID 포함)에서 고치거나 이 행을 지우세요', field: 'name' },
  'W-DUPABBR': { label: '영문약어명 중복', guide: '다른 단어가 이미 쓰는 영문약어명입니다 — 겹치지 않는 약어로 바꾸세요', field: 'abbr' },
  'W-SIMABBR': { label: '비슷한 약어(경고)', guide: '경고(신청 가능) — 같은 뜻이면 기존 단어를 쓰고, 다른 뜻이면 신청 사유에 근거를 적으세요' },
  'W-ABBRLEN': { label: '약어 길이 초과', guide: '단어 영문약어명을 검수 기준 글자 수 이내로 줄이세요', field: 'abbr' },
  'D-BADTYPE': { label: '데이터 타입 오류', guide: '데이터 타입은 N(숫자)·C(고정 문자)·V(가변 문자)·D(날짜)·T(일시) 중 하나로 쓰세요' },
  'D-NAMERULE': { label: '도메인명 규칙', guide: '도메인명은 분류+타입+길이로 만듭니다(예: 금액N15) — 도메인명 칸을 고치거나 비워 두면 계산합니다', field: 'name' },
  'CV-DUP': { label: '코드값 중복', guide: '한 코드 안에서 코드값은 한 번만 — 다른 값으로 바꾸세요' },
  'CV-LEN': { label: '코드값 길이', guide: '코드값 길이를 코드 도메인 길이에 맞추세요(코드C1 → 1자리)' },
  'T-UNKWORD': { label: '미등록 단어', guide: '사전에 없는 단어가 들어 있습니다 — 표준단어 양식으로 단어부터 신청하거나 있는 단어로 이름을 고치세요', field: 'name' },
  'T-ABBR': { label: '약어 ≠ 단어 조합', guide: '용어 영문약어명은 구성 단어 약어를 이어 계산합니다 — 용어명을 고치면 다시 계산합니다', field: 'name' },
  'T-ABBRLEN': { label: '약어 30자 초과', guide: '용어 영문약어명이 30자를 넘습니다 — 더 짧은 단어로 이름을 구성하세요', field: 'name' },
  'W-ABBRFMT': { label: '영문약어명 형식', guide: '영문약어명은 대문자·숫자만, 숫자로 시작할 수 없습니다', field: 'abbr' },
  'X-EMPTY': { label: '빈 이름', guide: '이름 칸을 채우세요', field: 'name' },
  'X-COMMON': { label: '공통 표준 변경 불가', guide: '공통 표준 항목은 기관에서 바꿀 수 없습니다 — 공통표준 관리의 새 판 신청으로 요청하세요' },
  'X-FORBID': { label: '금칙어', guide: '금칙어 대신 안내된 표준 단어를 쓰세요', field: 'name' },
  'X-OPEN': { label: '다른 신청과 겹침', guide: '같은 항목을 다른 신청이 처리 중입니다 — 그 신청이 끝난 뒤 다시 검증하세요' },
  'X-CHECK': { label: '결재 재검사', guide: '결재 재검사 문구를 확인하고 해당 칸을 고치세요' },
  'P-CHARS': { label: '허용 문자(검수 기준)', guide: '검수 기준이 허용하지 않는 문자가 있습니다 — 안내된 허용 문자로 고치세요. 기준은 표준 사전 › 검수 기준에서 확인합니다' },
  'P-FORM': { label: '이름 형식(검수 기준)', guide: '검수 기준의 이름 형식(숫자 시작 · 특수문자 연속 · 예약어)에 맞지 않습니다 — 이름을 고치세요' },
} as const satisfies Record<string, DictBatchRule>;
export type DictBatchRuleId = keyof typeof DICT_BATCH_RULES;
export const isDictBatchRule = (s: string): s is DictBatchRuleId => DICT_BATCH_RULE_RE.test(s) && Object.hasOwn(DICT_BATCH_RULES, s);

/** 파일만 보고 정하는 규칙(공용 검사가 모르는 것) — 자기 칸을 고칠 때까지 남는다(목업 FILE_RULES) */
export const DICT_BATCH_FILE_RULES = ['X-ZERO', 'X-DUPID'] as const satisfies readonly DictBatchRuleId[];

/** 오류 · 수정 가이드 시트 한 줄(MD-38 · 07 §4 오류 보고서) */
export interface DictBatchGuideRow {
  row: number | null;
  col: string;
  rule: string;
  label: string;
  why: string;
  guide: string;
}
/** 오류 행 → 가이드 줄(원본 행 번호 순). 모르는 규칙은 X-CHECK 문구로 */
export function dictBatchGuideRows(kind: DictBatchKind, rows: ReadonlyArray<Pick<DictBatchRow, 'r' | 'st' | 'rule' | 'bad' | 'why'>>): DictBatchGuideRow[] {
  const lbl = DICT_ROW_LABELS[kind] as Readonly<Record<string, string>>;
  return rows
    .filter((x) => x.st === 'err')
    .slice()
    .sort((a, b) => (a.r ?? Number.MAX_SAFE_INTEGER) - (b.r ?? Number.MAX_SAFE_INTEGER))
    .map((x) => {
      const id = x.rule && isDictBatchRule(x.rule) ? x.rule : 'X-CHECK';
      const def: DictBatchRule = DICT_BATCH_RULES[id];
      return { row: x.r, col: (x.bad && lbl[x.bad]) || x.bad || '', rule: x.rule ?? id, label: def.label, why: x.why, guide: def.guide };
    });
}

/* ---------- 머리글 명세(공용 헤더 매핑 @neodb/rules mapHeaders의 입력 — T-P2-301 재사용) ---------- */

/** 숨김 왕복 열 — 편집용 내려받기가 쓰고 업로드가 짝짓기에 쓴다(07 E1). 지워도 이름+약어로 다시 짝짓는다 */
export const DICT_BATCH_HIDDEN_KEYS = ['_id', '_ver', '_bl', '_sig'] as const;
const HIDDEN_LABELS = { _id: '항목 ID', _ver: '버전', _bl: '기준본', _sig: '행 서명' } as const;
const HIDDEN_ALIASES: Record<string, string> = { 항목ID: '_id', 'item id': '_id', item_id: '_id', 항목버전: '_ver', 기준본ID: '_bl', 행서명: '_sig' };

function spec<K extends string>(labels: Record<K, string>, required: readonly K[], aliases: Record<string, string>): HeaderSpec<K | (typeof DICT_BATCH_HIDDEN_KEYS)[number]> {
  const all = { ...labels, ...HIDDEN_LABELS } as Record<K | (typeof DICT_BATCH_HIDDEN_KEYS)[number], string>;
  const keys = Object.keys(all) as Array<K | (typeof DICT_BATCH_HIDDEN_KEYS)[number]>;
  return {
    keys,
    labels: all,
    required,
    aliases: { ...Object.fromEntries(keys.flatMap((k) => [[all[k], k], [k, k]])), ...HIDDEN_ALIASES, ...aliases },
    legacyKeys: [],
    inverted: {},
  };
}

/**
 * 종류별 머리글 명세 — 목업 KC.map(구 양식 별칭 · 필수 n/m). 계산 칸(용어 영문약어명 · 도메인명)은 읽되 참고만(규칙 대조).
 * 도메인 길이 · 소수점 두 열은 rules domainLen이 ‘18,2’로 합친다.
 */
/**
 * 열 매핑 예약 값 ‘설명에 덧붙이기’(BH-excel-import-033 · F-1315 — 목업 ‘확인 필요’ 열의 선택 ‘(가져오지 않음)’ · ‘설명에 덧붙이기’).
 * DictBatchMapping.overrides의 열 번호 → 이 값이면 그 열 값을 설명 끝에 ‘머리글: 값’ 한 줄로 열 순서대로 덧붙인다(빈 칸은 건너뜀).
 * 설명 칸이 없는 코드값 양식에는 쓸 수 없다(400 VALIDATION_FORMAT field overrides). 판정 · 계산은 @neodb/rules mapHeaders · pickRow(DESC_APPEND_KEY).
 */
export const DICT_BATCH_DESC_APPEND = '@desc+';

export const DICT_BATCH_HEADER_SPECS = {
  term: spec({ name: '용어명', dom: '도메인명', desc: '설명', abbr: '용어 영문약어명' }, ['name', 'dom'], { 표준도메인: 'dom', 도메인: 'dom', 용어설명: 'desc', 영문약어: 'abbr', 영문약어명: 'abbr' }),
  word: spec({ name: '단어명', abbr: '영문약어명', eng: '영문명', desc: '설명' }, ['name', 'abbr', 'eng'], { 영문약어: 'abbr', 단어설명: 'desc', 영문: 'eng' }),
  domain: spec({ dg: '도메인 그룹', type: '데이터 타입', len: '길이', scale: '소수점 길이', desc: '설명', name: '도메인명' }, ['dg', 'type', 'len'], {
    도메인분류명: 'dg', 도메인그룹: 'dg', 분류: 'dg', 데이터타입: 'type', 데이터길이: 'len', 소수점길이: 'scale', 도메인설명: 'desc',
  }),
  code: spec({ grp: '코드', v: '코드값', nm: '코드값명', ord: '순서' }, ['grp', 'v', 'nm'], { 코드ID: 'grp', 코드명: 'grp', 정렬순서: 'ord' }),
} as const satisfies Record<DictBatchKind, HeaderSpec>;

/* ---------- 상한 · 업로드 ---------- */

/**
 * 상한 — 20MB 그리고 10만 행 중 먼저 걸리는 쪽(07 §4 · 23 §6-4 · 설계 §5.4). rows = **데이터 행**(머리글 제외 — F-418).
 * 압축 해제 · 셀 · 처리 시간은 정의서와 같은 근거(§13.7 — 102가 측정한 뒤 조정).
 */
export const DICT_BATCH_LIMITS = {
  fileBytes: 20 * 1024 * 1024,
  rows: 100_000,
  unzippedBytes: 100 * 1024 * 1024,
  cells: 2_000_000,
  readMs: 300_000,
} as const;
/** XLSX · XLS · CSV(UTF-8 / CP949 자동 판별) — 목업 151줄 */
export const DICT_BATCH_FILE_EXTS = ['.xlsx', '.xls', '.csv'] as const;

/** 행 상한 판정(F-418) — 읽은 줄 수에서 머리글 줄을 빼고 비교한다. 정의서(MODEL_DEF_LIMITS)와 사전 일괄이 같이 쓴다 */
export function isOverRowLimit(read: { readRows: number; headerRows: number }, limit: number): boolean {
  return read.readRows - read.headerRows > limit;
}

const MB = 1024 * 1024;
const fmtMB = (bytes: number) => `${(bytes / MB).toFixed(1)}MB`;
const UPLOAD_TAIL = ' 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.';
/** 상한 초과 안내(목업 576 · 585줄) — 넘지 않으면 null. 행이 먼저(파일 크기를 괄호로) */
export function dictUploadLimitMessage(f: { bytes: number; rows?: number }): string | null {
  if (f.rows !== undefined && f.rows > DICT_BATCH_LIMITS.rows) return `올릴 수 없습니다 — ${f.rows.toLocaleString('en-US')}행 · 상한 10만 행을 넘었습니다(파일 ${fmtMB(f.bytes)}).${UPLOAD_TAIL}`;
  if (f.bytes > DICT_BATCH_LIMITS.fileBytes) return `올릴 수 없습니다 — ${fmtMB(f.bytes)} · 상한 20MB를 넘었습니다.${UPLOAD_TAIL}`;
  return null;
}

/** 업로드 멱등 지문 본문(0006) — multipart라 req.body가 아니라 서버가 계산한 해시 + 정규화한 칸(modelImportFingerprintBody와 같은 방식) */
export function dictBatchUploadFingerprintBody(i: { fileSha256: string; kind: DictBatchKind; mode?: DictBatchMode | null; baselineId?: string | null }): {
  fileSha256: string;
  kind: DictBatchKind;
  mode: DictBatchMode;
  baselineId: string | null;
} {
  const bl = i.baselineId?.trim();
  return { fileSha256: i.fileSha256.toLowerCase(), kind: i.kind, mode: i.mode ?? 'roundtrip', baselineId: bl ? bl : null };
}

/** 업로드 번호(화면 · 결재 문서 · 알림이 같은 값) — UP-연도-4자리 이상 */
export const dictBatchNo = (year: number, seq: number): string => `UP-${year}-${String(seq).padStart(4, '0')}`;
export const DICT_BATCH_NO_RE = /^UP-\d{4}-\d{4,}$/;

/** 기준본 ID — 내려받은 시각(KST)의 BL-yyyymmdd-hhmm, 같은 분에 둘 이상이면 꼬리 */
export function baselineId(at: Date, tail?: string): string {
  const k = new Date(at.getTime() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  const s = `BL-${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}-${p(k.getUTCHours())}${p(k.getUTCMinutes())}`;
  return tail ? `${s}-${tail}` : s;
}
export const BASELINE_ID_RE = /^BL-\d{8}-\d{4}(-[0-9a-z]{1,8})?$/;

/* ---------- 입력 지문(검증 토큰) · 낡은 제출 · 행 서명 ---------- */

/** 검증 토큰 입력 — 파일 + 기준본 + 사전 세대 + 검수 기준 판 + 보정 판(07 §4 검증 토큰 · 설계 §13.7) */
export interface DictBatchTokenInput {
  fileSha256: string;
  kind: DictBatchKind;
  mode: DictBatchMode;
  baselineId: string | null;
  checkVer: number;
  dictRev: number;
  /** 보정 저장마다 +1(dict_batches.fix_rev) */
  fixRev: number;
}
/** 토큰 본문 — 키 순서 고정 JSON. 서버가 sha256 → dict_batches.token. 신청 때 다시 계산해 다르면 409 DICT_BATCH_CHANGED */
export function dictBatchTokenBody(t: DictBatchTokenInput): string {
  const o: Record<string, unknown> = { baselineId: t.baselineId, checkVer: t.checkVer, dictRev: t.dictRev, fileSha256: t.fileSha256.toLowerCase(), fixRev: t.fixRev, kind: t.kind, mode: t.mode };
  return JSON.stringify(o, Object.keys(o).sort());
}

/** 검증한 뒤 기준이 바뀌었나 — 검수 기준이 먼저(목업 1012줄 문구). 같으면 null */
export function dictBatchStale(at: { checkVer: number; dictRev: number }, now: { checkVer: number; dictRev: number }): { what: 'policy' | 'dict'; msg: string } | null {
  const tail = ' 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요';
  if (at.checkVer !== now.checkVer) return { what: 'policy', msg: `검증한 뒤 검수 기준이 v${at.checkVer} → v${now.checkVer}로${tail}` };
  if (at.dictRev !== now.dictRev) return { what: 'dict', msg: `검증한 뒤 사전이${tail}` };
  return null;
}

/** 행 서명 본문 — 서버가 비밀 키로 HMAC해 숨김 열 _sig에 넣는다. 서명이 맞지 않는 숨김 값은 믿지 않고 이름+약어로 짝짓는다(07 E1) */
export const dictRowSigBody = (r: { baselineId: string; itemId: string; ver: number }): string => `${r.baselineId}|${r.itemId}|${r.ver}`;

/* ---------- 진행률 · 쪽 · 보관 ---------- */

/** 진행률(%) — 묶음 한 행의 rows_done / rows_total만 갱신(폴링, SSE는 T-P3-701 뒤) */
export function dictBatchProgress(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.floor((done / total) * 100));
}
export const DICT_BATCH_POLL_MS = 1000;
/** 임시 저장 보관 — 30일, 만료 전 알림(07 §4) */
export const DICT_BATCH_DRAFT_DAYS = 30;
/** 행 쪽 크기 — 가상화 표가 그리는 행은 약 40, 한 번에 받는 쪽은 200(최대 1000) */
export const DICT_BATCH_ROWS_LIMIT = { default: 200, max: 1000 } as const;
/** 행 쪽 커서 — 마지막 순번(n) 키셋 */
export const encodeRowsCursor = (n: number): string => String(n);
export function decodeRowsCursor(s: string): number | null {
  if (!/^\d{1,9}$/.test(s)) return null;
  return Number(s);
}

/* ---------- 엑셀 일괄 결재 문서 ---------- */

/** 사전 문서의 출처 — 바구니(직접 등록) · 엑셀 일괄(appr.documents.batch_id가 있음) · 공통표준 새 판(common_batch_id가 있음 — T-P3-601) */
export const APPR_DICT_SOURCES = ['basket', 'excel', 'common'] as const;
export type ApprDictSource = (typeof APPR_DICT_SOURCES)[number];

/** 엑셀 일괄 문서의 행 숫자 — 결과 화면 · 결재 문서 · 알림이 같은 묶음 데이터를 읽는다(07 E4 · 목업 REQ-2026-0016 sub) */
export interface DictBatchDocSub {
  new: number;
  chg: number;
  pick: number;
  conflict: number;
  unuse: number;
  hold: number;
  ex: number;
}

/**
 * 문서 제목 — ‘엑셀 일괄 — 용어 120건 (UP-2026-0012)’. n = 신청 행 수, items = 결재 항목 수(rules dictBatchItems — 코드값은 한 문서 안에서 코드 그룹 하나 = 항목 하나).
 * 둘이 다르면 ‘코드값 5건(항목 2)’(목업 excel-import 1026 · 957 — 문서는 묶음마다 하나, 코드 그룹마다 나누지 않는다).
 * 괄호 안은 파일 이름이 아니라 묶음 번호(dictBatchNo — T-P4-010 목업 정정 · F-1294): 결재자는 원본 파일을 볼 권한이 없을 수 있고
 * 파일 이름에 개인정보가 들 수 있다. 부르는 쪽(apps/api dict-batch.service 신청)은 묶음의 no를 넘긴다(BE 몫 — T-P4-002).
 */
export const dictBatchDocTitle = (kind: DictBatchKind, n: number, batchNo: string, items: number = n): string =>
  `엑셀 일괄 — ${DICT_BATCH_KIND_NAME[kind]} ${n}건${items !== n ? `(항목 ${items})` : ''} (${batchNo})`;

/* ---------- 왕복 확인(T-P3-117 · 07 E4 · 목업 5단계 ?verify) ---------- */

/** 응답에 싣는 다른 행의 상한 — 수(diff)는 전부 센다 */
export const DICT_BATCH_VERIFY_ROWS_MAX = 200;
export interface DictBatchVerifyField { field: DictRowField; label: string; /** 반영본(올린 값) */ file: string; /** 지금 사전 값 */ cur: string }
export interface DictBatchVerifyDiff { n: number; r: number | null; itemId: string | null; name: string; fields: DictBatchVerifyField[]; /** 화면 문구 ‘반영본과 다름 — …’ */ why: string }
/** total = 반영된 행 수 · diff = 지금 사전과 다른 행 수(0이면 왕복 완료) · rows = 다른 행 */
export interface DictBatchVerify { total: number; diff: number; rows: DictBatchVerifyDiff[] }

/* ---------- 기준본(편집용 내려받기 기록) 조회 · 범위(T-P4-001 · F-1271 · F-1272, BH-excel-import-003 · 052) ---------- */

/**
 * 기준본 기록의 범위(intake.dict_baselines.scope — 내려받기 요청 DictExportRequest의 scope · q · filters + applied).
 * applied(TP4001-03) = 그 다운로드가 **실제로 적용한** 조건 — q = 적용한 검색어(없으면 null) · ids = 항목 ID로 거른 건수(반영본, 안 걸렀으면 null).
 * 새 기록은 dictBaselineScopeRecord로 만든다. applied가 없는 예전 기록은 당시 다운로드 동작으로 해석한다(dictBaselineApplied)
 */
export interface DictBaselineScopeRaw { scope?: unknown; q?: unknown; filters?: unknown; applied?: unknown }
/** 다운로드에 실제 적용된 조건(DictBaselineScopeRaw.applied) */
export interface DictBaselineApplied { q: string | null; ids: number | null }

/** 올리기 전 · 묶음 화면의 기준본 한 건(조각 DictBaseline — GET /api/v1/dict-baselines/latest) */
export interface DictBaseline {
  id: string;
  kind: DictBatchKind;
  /** 내려받은 시각(ISO) */
  at: string;
  by: string;
  byName: string;
  /** 내려받은 항목 수(‘n건’) */
  itemsN: number;
  /** 범위 이름(dictBaselineScopeLabel — ‘용어 · 검색 결과(요구사항)’) */
  scopeLabel: string;
  /** 다운로드에 실제 적용된 검색어 · 항목 ID 거르기로 좁혀 내려받음 — true면 범위 밖 행을 비교 · 신청에서 뺀다(dictBaselineNarrowed · TP4001-03) */
  narrowed: boolean;
}

const qOf = (q: unknown): string => (typeof q === 'string' ? q.trim() : '');
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * 기준본 기록 만들기(TP4001-03 — BE 편집용 내려받기 · 반영본이 intake.dict_baselines.scope에 넣는 값). appliedIds = 항목 ID로 실제 거른 목록(반영본) —
 * 일반 편집용 내려받기는 넘기지 않는다(filters를 적용하지 않으므로). 검색어는 scope(org · filter)와 상관없이 적용된다. 빈 양식(blank)은 아무것도 적용하지 않는다
 */
export function dictBaselineScopeRecord(
  input: { scope: 'filter' | 'org' | 'blank'; q: string | null; filters: Record<string, unknown> | null },
  appliedIds?: readonly string[] | null,
): { scope: 'filter' | 'org' | 'blank'; q: string | null; filters: Record<string, unknown> | null; applied: DictBaselineApplied } {
  const blank = input.scope === 'blank';
  const q = blank ? '' : qOf(input.q);
  return { scope: input.scope, q: input.q, filters: input.filters, applied: { q: q || null, ids: !blank && appliedIds ? appliedIds.length : null } };
}

/** 기준본 행의 기록 밖 정보(intake.dict_baselines) — 예전 기록이 반영본인지 확인할 때 쓴다(TP4001-R1) */
export interface DictBaselineMeta { fileName?: string | null }
/** 반영본 내려받기의 파일 이름 꼬리(dict-batch-files 반영본 — title ‘{묶음 파일}_반영본’). 일반 편집용 내려받기는 ‘…_기준.xlsx’ */
export const DICT_BASELINE_REFLECTED_SUFFIX = '_반영본.xlsx';
/** 예전 기록(applied 없음)이 반영본으로 확인되는가 — 반영본 꼴(scope filter) + 파일 이름 꼬리. 확인할 수 없으면 false(TP4001-R1) */
const isReflectedLegacy = (s: DictBaselineScopeRaw, meta?: DictBaselineMeta | null): boolean =>
  s.scope === 'filter' && typeof meta?.fileName === 'string' && meta.fileName.endsWith(DICT_BASELINE_REFLECTED_SUFFIX);

/**
 * 기준본이 실제로 적용한 조건. applied가 있으면 그 값, 없으면(예전 기록) 당시 다운로드 동작 — 검색어는 scope와 상관없이 적용(dict-batch-files loadOrgItems),
 * filters.ids는 **반영본으로 확인될 때만**(meta.fileName — TP4001-R1) 적용 조건이다. 일반 편집용 내려받기는 요청의 filters(ids 포함)를 기록만 하고 적용하지 않았다.
 * 빈 양식 · 기록 없음 = 아무것도 적용하지 않음
 */
export function dictBaselineApplied(s: DictBaselineScopeRaw | null | undefined, meta?: DictBaselineMeta | null): DictBaselineApplied {
  if (!s || s.scope === 'blank') return { q: null, ids: null };
  if (isObj(s.applied)) {
    const a = s.applied;
    return { q: qOf(a.q) || null, ids: typeof a.ids === 'number' && Number.isInteger(a.ids) && a.ids >= 0 ? a.ids : null };
  }
  const ids = isReflectedLegacy(s, meta) && isObj(s.filters) && Array.isArray(s.filters.ids) ? s.filters.ids.length : null;
  return { q: qOf(s.q) || null, ids };
}

/** 실제로 좁혀 내려받은 기준본인가(TP4001-03) — 적용된 검색어나 항목 ID 거르기가 있을 때만. 적용하지 않은 filters 키 · 기관 사전 전체 · 빈 양식은 좁히지 않음 */
export function dictBaselineNarrowed(s: DictBaselineScopeRaw | null | undefined, meta?: DictBaselineMeta | null): boolean {
  const a = dictBaselineApplied(s, meta);
  return a.q !== null || a.ids !== null;
}

/** 범위 이름 — 적용된 조건으로 ‘{종류} · 검색 결과({q})’ · ‘{종류} · 반영 항목(n건)’ · 둘 다면 이어서, 좁히지 않았으면 ‘{종류} · 기관 사전 전체’ */
export function dictBaselineScopeLabel(kind: DictBatchKind, s: DictBaselineScopeRaw | null | undefined, meta?: DictBaselineMeta | null): string {
  const k = DICT_BATCH_KIND_NAME[kind];
  const a = dictBaselineApplied(s, meta);
  if (a.q === null && a.ids === null) return `${k} · 기관 사전 전체`;
  return [k, a.q !== null ? `검색 결과(${a.q})` : '', a.ids !== null ? `반영 항목(${a.ids}건)` : ''].filter(Boolean).join(' · ');
}

/**
 * 범위 밖 행(BH-excel-import-052 · 목업 excel-import applyScope) — 좁힌 기준본에서 파일 행의 항목 ID가 기준본 항목(dict_baseline_items)에 없으면 범위 밖.
 * 범위 밖 행은 비교 · 신청에서 빼고(행 목록 · 집계 · 신청에 없음) 보정본 파일에만 ‘기준본 범위 밖 — 비교·신청 안 함’으로 남는다. 항목 ID 없는 행(새 항목)은 늘 범위 안.
 */
export function isOutsideBaseline(bl: { narrowed: boolean; itemIds: ReadonlySet<string> }, itemId: string | null | undefined): boolean {
  return bl.narrowed && !!itemId && !bl.itemIds.has(itemId);
}
/** 보정본 파일의 범위 밖 행 상태 글 · 안내 문구(‘기준본 {ID} 범위({범위}) 밖 n행은 비교·신청에서 뺐습니다’) */
export const DICT_BASELINE_OUT_STATUS = '기준본 범위 밖 — 비교·신청 안 함';
/**
 * 진행 중인 다른 신청과 겹침(BH-excel-import-124 · F-1273 · D-159 ⑮) — 제품에서 생긴다: 검증(계획 토큰)과 [신청] 사이에 다른 사람의 신청이 같은 항목을 예약하면
 * 신청 트랜잭션의 재판정(rules classifyDictRow)이 그 행을 결재 대기(waitSame · waitDiff)로 바꾸고 서버는 409 DICT_BATCH_CHANGED(detail.what dict · rows)로 막는다.
 * 겹친 행 = 재판정 전 신청 대상(결재 대기 아님)이었는데 재판정 뒤 결재 대기가 된 행. 서버는 detail.overlap에 그 행(n · 이름, 앞 DICT_BATCH_OVERLAP_MAX건)을 싣고,
 * 화면은 overlap이 있으면 dictBatchOverlapToast(목업 excel-import.html 1027줄), 없으면 기존 DICT_BATCH_CHANGED 문구를 띄운다.
 */
export const DICT_BATCH_OVERLAP_MAX = 20;
const WAIT_ST: readonly string[] = ['waitSame', 'waitDiff'];
export function dictBatchOverlapRows(rows: ReadonlyArray<{ n: number; name: string; before: string; after: string }>): Array<{ n: number; name: string }> {
  return rows.filter((r) => !WAIT_ST.includes(r.before) && WAIT_ST.includes(r.after)).slice(0, DICT_BATCH_OVERLAP_MAX).map((r) => ({ n: r.n, name: r.name }));
}
/** 토스트 — 이름 앞 5개 + 외 n건 */
export const dictBatchOverlapToast = (names: readonly string[]): string =>
  `진행 중인 다른 신청과 겹치는 행이 있습니다 — ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` 외 ${names.length - 5}건` : ''}. 결과 검토에서 그 행을 다시 확인하세요`;
export const dictBaselineOutNote = (id: string, scopeLabel: string, n: number): string => `기준본 ${id} 범위(${scopeLabel}) 밖 ${n}행은 비교·신청에서 뺐습니다`;

/**
 * 결재 재검사에서 막힐 항목(BH-excel-import-123 · T-P4-101) — dictBatchesSubmit이 결재 재검사(신청 검사와 같은 checkItem)로 막히는 항목을 찾으면
 * 신청하지 않고 그 행을 오류(rule · bad · why · probs)로 돌려 저장한 뒤 409 CONFLICT_STATE(detail DictBatchRecheckBlocked — reason recheck_blocked)를 준다.
 * 화면은 5단계 오류 필터로 열고 이 토스트를 띄운다(목업 excel-import.html 1025줄). items · rows는 최대 DICT_BATCH_RECHECK_MAX건 — 전체 수는 count(항목) · rowCount(행)(TP4101-07).
 */
export const DICT_BATCH_RECHECK_MAX = 200;
export interface DictBatchRecheckBlocked {
  reason: 'recheck_blocked';
  /** 막힐 결재 항목 수(전체) */
  count: number;
  /** 막힐 항목 — 이름 · 문제(첫 문제가 대표, 앞 DICT_BATCH_RECHECK_MAX건) */
  items: Array<{ name: string; problems: string[] }>;
  /** 오류로 돌린 행 번호(n — 묶음 안 순번, 앞 DICT_BATCH_RECHECK_MAX건) */
  rows: number[];
  /** 오류로 돌린 행 수(전체) */
  rowCount: number;
}
/** 토스트 — 앞 세 항목 ‘이름: 첫 문제’, 건수 = count(전체 항목), 행 수 = rowCount(전체 — 0이면 그 문장 없음). 잘린 items · rows 길이로 세지 않는다(TP4101-07) */
export function dictBatchRecheckToast(d: Pick<DictBatchRecheckBlocked, 'count' | 'items' | 'rowCount'>): string {
  const head = d.items.slice(0, 3).map((x) => `${x.name}: ${x.problems[0] ?? ''}`).join(' · ');
  return `결재 재검사에서 막힐 항목이 ${d.count}건 있습니다 — ${head}.${d.rowCount ? ` 그 ${d.rowCount}행을 오류로 돌려 결과 검토를 열었습니다.` : ''} 고친 뒤 신청하세요`;
}

/**
 * 사전 준비도(BH-import-excel-089 · F-1324) — 엑셀 정의서 가져오기 ① 띠 ‘사전(공통표준 + 기관): 단어 n(기관 n) · 용어 n(기관 n) · 결재 중인 단어 · 용어 추가 n’.
 * words · terms = 사용 중(공통 + 기관), *Org = 그중 기관. pendAdds = 결재 진행 중(DA · 업무 검토 · 최종 승인) 사전 문서 중 단어 · 용어 추가 항목이 있는 문서 수 —
 * **부른 사람이 볼 수 있는 문서만**(rules canUserSeeDoc — 열람 범위). 수치만, 경고 · 권유 없음.
 */
export interface DictReadiness { words: number; wordsOrg: number; terms: number; termsOrg: number; pendAdds: number }
