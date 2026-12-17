/**
 * T-P5-101 DDL 가져오기 · 엔터티 영역 이동 · 참조 가져오기 계약(목업 import.html · model.html 3427줄 askMove · 3385줄 refFrom · 설계 §5.4).
 * - DDL 파서(@neodb/rules parseDdl)의 결과 모양 · 알림 줄(경고 · 오류) 코드 — 프런트와 서버(102) · C3(208)가 같은 함수를 쓴다.
 * - 리버스 결과 점검(RV-R03) — PK 없음 · 타입 없음 · 타입 매핑 없음 · 표준 미매핑 → 표준 맞추기 연결.
 * - 엔터티 다른 영역으로 옮기기(ERD-06) — 막는 이유 · 오류 코드 · 판정(entityMoveGate).
 * - 참조 가져오기 — 같은 시스템 · 원본 영역 최신 확정본 기준(model-doc EntityRef { area, id, ver }) 판정.
 */
import { DBMS_LIST, type Dbms } from './catalog.js';

/** DDL 방언 = 시스템 DBMS 목록(Oracle · Tibero · PostgreSQL · MySQL). Tibero는 Oracle 호환 문법으로 읽는다 */
export const DDL_DIALECTS = DBMS_LIST;
export type DdlDialect = Dbms;

/**
 * 상한 — maxBytes를 넘는 DDL은 읽지 않는다(서버 413 VALIDATION_FILE_TOO_LARGE, 화면은 같은 값으로 미리 막음).
 * headChars = 알림 줄에 붙이는 문장 앞부분 길이(넘으면 ‘…’).
 */
export const DDL_LIMITS = { maxBytes: 5_242_880, headChars: 60 } as const;

/** 엑셀 정의서 검사(checkModelDef)에 넣을 때의 시트 이름 — 문제 행(row)은 DDL 줄 번호로 바꿔 돌려준다 */
export const DDL_SHEET = 'DDL';

export type DdlNoteLevel = 'warn' | 'err';
export interface DdlNoteDef { lv: DdlNoteLevel; msg: string }

/**
 * 알림 줄 코드. 모르는 문장 · 읽지 않는 구문은 오류가 아닌 경고(건너뜀). 문법 오류는 그 문장(테이블 안이면 그 항목 줄)만 버리고 계속 읽는다 —
 * 목업 parse() · preview(): 테이블 안의 읽지 못한 줄만 버리고 테이블은 유지, 오류가 있어도 읽은 테이블이 있으면 ‘일부 경고’,
 * 테이블이 하나도 없으면 ‘읽기 실패’(DDL_NO_TABLE). 스키마를 적은 대상은 그 스키마로만 찾는다(없으면 DDL_TARGET_MISSING, table = ‘스키마.이름’).
 */
export const DDL_NOTE_CODES = {
  DDL_UNKNOWN_STATEMENT: { lv: 'warn', msg: '읽지 않는 문장이라 건너뜁니다 — {head}' },
  DDL_UNSUPPORTED: { lv: 'warn', msg: '{what}은(는) 읽지 않고 건너뜁니다 — {head}' },
  DDL_TARGET_MISSING: { lv: 'warn', msg: '{what} — 테이블 {table}이(가) 이 DDL에 없어 건너뜁니다' },
  DDL_COLUMN_MISSING: { lv: 'warn', msg: '{what} — 테이블 {table}에 컬럼 {column}이(가) 없어 건너뜁니다' },
  /** 참조 컬럼을 적었는데 개수가 FK 컬럼과 다름 — 부모 PK로 채우지 않는다(목업 import.html 202줄 cand) */
  DDL_FK_COLS_MISMATCH: { lv: 'warn', msg: 'FOREIGN KEY {table}({cols}) → {refTable}({refCols}) — 참조 컬럼 수가 FK 컬럼 수와 달라 관계 없이 컬럼만 가져옵니다' },
  DDL_DUP_TABLE: { lv: 'err', msg: '테이블 {table}은(는) {first}줄에서 이미 만들었습니다 — 이 문장은 건너뜁니다' },
  DDL_SYNTAX: { lv: 'err', msg: '문법 오류 — {expected} 자리에 ‘{got}’이(가) 있습니다' },
  DDL_UNCLOSED: { lv: 'err', msg: '{what}이(가) 닫히지 않은 채 끝났습니다' },
  DDL_NO_TABLE: { lv: 'err', msg: 'CREATE TABLE 문을 찾지 못했습니다' },
} as const satisfies Record<string, DdlNoteDef>;
export type DdlNoteCode = keyof typeof DDL_NOTE_CODES;
export const DDL_NOTE_CODE_LIST = Object.keys(DDL_NOTE_CODES) as DdlNoteCode[];

export type DdlNoteParams = Record<string, string | number>;

/** 알림 줄 하나 — line = 1부터(문제가 시작한 줄), head = 그 문장 앞부분(공백 한 칸으로 접음) */
export interface DdlNote {
  line: number;
  code: DdlNoteCode;
  lv: DdlNoteLevel;
  head: string;
  params: DdlNoteParams;
  msg: string;
}

/** 문구 채우기 — 자리표시가 params에 없으면 그대로 둔다 */
export function ddlNoteMsg(code: DdlNoteCode, params: DdlNoteParams): string {
  return DDL_NOTE_CODES[code].msg.replace(/\{(\w+)\}/g, (m, k: string) => (params[k] !== undefined ? String(params[k]) : m));
}

/** 컬럼 — name은 따옴표를 벗긴 그대로(대소문자 보존, 비교는 소문자로). type = 길이 뺀 타입 바탕(대문자 · 낱말 사이 한 칸) */
export interface DdlParsedColumn {
  name: string;
  type: string | null;
  /** 타입 원문(예: `TIMESTAMP(6) WITH TIME ZONE`) */
  typeText: string | null;
  len: string | null;
  scale: string | null;
  notNull: boolean;
  defaultValue: string | null;
  /** COMMENT ON COLUMN 값 · MySQL COMMENT '…' */
  comment: string | null;
  /** 컬럼 줄 뒤 `-- 한글명` 주석(목업: 논리명으로 읽음) */
  note: string | null;
  pk: boolean;
  line: number;
  /** 이름을 따옴표(`"…"` · `` `…` ``)로 적음 — 있을 때만 true(T-P5-208: DB 카탈로그 판은 따옴표 없는 이름을 DBMS가 접는 대로 바꾼다) */
  nameQuoted?: true;
}

export interface DdlParsedKey { name: string | null; cols: string[]; line: number }
export interface DdlParsedCheck { name: string | null; expr: string; line: number }
export interface DdlParsedFk {
  name: string | null;
  cols: string[];
  refSchema: string | null;
  refTable: string;
  /** 참조 컬럼 — 생략하면 null(부모 PK) */
  refCols: string[] | null;
  onDelete: string | null;
  line: number;
}
export interface DdlParsedIndex { name: string | null; schema: string | null; table: string; cols: string[]; unique: boolean; line: number }

export interface DdlParsedTable {
  schema: string | null;
  name: string;
  comment: string | null;
  note: string | null;
  columns: DdlParsedColumn[];
  pk: DdlParsedKey | null;
  uniques: DdlParsedKey[];
  checks: DdlParsedCheck[];
  fks: DdlParsedFk[];
  /**
   * 그 테이블 안에서 읽지 못해 버린 줄 — line = 문법 오류 줄, text = 그 줄 원문(앞뒤 공백 뺌, DDL_LIMITS.headChars에서 자르고 ‘…’).
   * 테이블은 그대로 가져오고 경고만 남긴다(IMPORT_ISSUE_CODES DDL_TABLE_SYNTAX — 목업 import.html parse() ‘읽을 수 없는 줄’).
   */
  dropped: Array<{ line: number; text: string }>;
  line: number;
  /** 테이블 · 스키마 이름을 따옴표로 적음 — 있을 때만 true(T-P5-208 C3 §2-3 이름 규칙) */
  nameQuoted?: true;
  schemaQuoted?: true;
  /** 표 옵션에 PARTITION BY — 있을 때만 true(T-P5-208: 판의 분할 칸 Y) */
  partitioned?: true;
}

export interface DdlParseStats { statements: number; tables: number; columns: number; indexes: number; warnings: number; errors: number }

export interface DdlParseResult {
  dialect: DdlDialect;
  tables: DdlParsedTable[];
  indexes: DdlParsedIndex[];
  /** 줄 번호 순 */
  notes: DdlNote[];
  stats: DdlParseStats;
}

/** 논리명 — COMMENT 값 > 줄 뒤 주석 > 물리명(목업 parse: 주석이 없으면 물리명 그대로) */
export const ddlLogical = (x: { name: string; comment: string | null; note: string | null }): string => (x.comment?.trim() || x.note?.trim() || x.name);

// ---- RV-R03 리버스 결과 점검

export const DDL_REVERSE_KINDS = ['no_pk', 'no_type', 'type_unmapped', 'std_unmapped'] as const;
export type DdlReverseKind = (typeof DDL_REVERSE_KINDS)[number];
/** 표준 판정 표시(목업 stdOf): ok = 표준용어 · comb = 표준 단어 조합 가능(미등록) · unreg = 미등록 */
export type StdMark = 'ok' | 'comb' | 'unreg';

export const DDL_REVERSE_MSG: Readonly<Record<DdlReverseKind, string>> = {
  no_pk: 'PK 없음',
  no_type: '타입 없음',
  type_unmapped: '이 시스템 데이터타입 매핑에 없는 타입',
  std_unmapped: '표준용어 미매핑',
};

export interface DdlReverseItem {
  kind: DdlReverseKind;
  table: string;
  column: string | null;
  logical: string;
  type: string | null;
  /** std_unmapped만 — comb · unreg */
  std: Exclude<StdMark, 'ok'> | null;
  line: number;
}

export interface DdlReverseCheck {
  items: DdlReverseItem[];
  counts: Record<DdlReverseKind, number>;
  /** 표준 맞추기로 넘길 것 — 표준 미매핑 컬럼 수와 그 테이블(가져온 뒤 stdAlignHref(영역)로 연다) */
  stdAlign: { columns: number; tables: string[] };
}

export interface DdlReverseContext {
  /** 시스템 타입 매핑의 물리 타입 바탕 이름(@neodb/rules systemTypeNames) — 대문자 */
  typeNames: readonly string[];
  /** 논리명 · 컬럼 물리명 → 표준 판정(서버 = 사전 판정, 화면 = 같은 사전 판정). 물리명도 본다 — 이름만 같고 물리명이 다르면 comb(D-182 · 목업 import.html 145줄 stdOf(n, p)) */
  std: (logical: string, phys: string) => StdMark;
}

/** RV-R03 — 파서 결과에서 PK 없음 · 타입 없음 · 매핑 없는 타입 · 표준 미매핑을 목록으로(테이블 순 · 컬럼 순) */
export function ddlReverseCheck(tables: readonly DdlParsedTable[], ctx: DdlReverseContext): DdlReverseCheck {
  const types = new Set(ctx.typeNames.map((t) => t.toUpperCase()));
  const items: DdlReverseItem[] = [];
  const stdTables: string[] = [];
  let stdCols = 0;
  for (const t of tables) {
    if (!t.pk && !t.columns.some((c) => c.pk)) items.push({ kind: 'no_pk', table: t.name, column: null, logical: ddlLogical(t), type: null, std: null, line: t.line });
    for (const c of t.columns) {
      const logical = ddlLogical(c);
      if (!c.type) items.push({ kind: 'no_type', table: t.name, column: c.name, logical, type: null, std: null, line: c.line });
      else if (!types.has(c.type.toUpperCase())) items.push({ kind: 'type_unmapped', table: t.name, column: c.name, logical, type: c.type, std: null, line: c.line });
      const st = ctx.std(logical, c.name);
      if (st !== 'ok') {
        items.push({ kind: 'std_unmapped', table: t.name, column: c.name, logical, type: c.type, std: st, line: c.line });
        stdCols += 1;
        if (!stdTables.includes(t.name)) stdTables.push(t.name);
      }
    }
  }
  const counts = Object.fromEntries(DDL_REVERSE_KINDS.map((k) => [k, items.filter((x) => x.kind === k).length])) as Record<DdlReverseKind, number>;
  return { items, counts, stdAlign: { columns: stdCols, tables: stdTables } };
}

/** 표준 맞추기 화면 주소(목업 standardize.html?area=…&f=todo — 할 일 칩) */
export function stdAlignHref(areaId: string): string {
  return `/standardize?area=${encodeURIComponent(areaId)}&f=todo`;
}

// ---- ERD-06 엔터티 다른 영역으로 옮기기

/** 막는 이유 — side = 그 이유가 원본(source) · 대상(target) 영역 중 어디 것인지 */
export const ENTITY_MOVE_DENY_REASONS = ['not_found', 'ref_entity', 'same_area', 'other_system', 'no_edit', 'archived', 'review', 'confirmed', 'work_done', 'source_unsaved'] as const;
export type EntityMoveDenyReason = (typeof ENTITY_MOVE_DENY_REASONS)[number];
export type MoveSide = 'source' | 'target';

/** 이유 → 오류 코드(ERROR_CODES) · 문구(목업 askMove why() · em-go 그대로, {area} = 영역 이름) */
export const ENTITY_MOVE_DENY: Readonly<Record<EntityMoveDenyReason, { code: string; source: string; target: string }>> = {
  not_found: { code: 'NOT_FOUND', source: '옮길 엔터티가 없습니다 — 그사이 지워졌습니다', target: '대상 업무 영역이 없습니다' },
  ref_entity: { code: 'CONFLICT_STATE', source: '참조 엔터티는 옮길 수 없습니다 — 원본 영역에서 옮깁니다', target: '참조 엔터티는 옮길 수 없습니다 — 원본 영역에서 옮깁니다' },
  same_area: { code: 'VALIDATION_FORMAT', source: '같은 업무 영역으로는 옮길 수 없습니다', target: '같은 업무 영역으로는 옮길 수 없습니다' },
  other_system: { code: 'VALIDATION_FORMAT', source: '같은 시스템의 업무 영역으로만 옮길 수 있습니다', target: '같은 시스템의 업무 영역으로만 옮길 수 있습니다' },
  no_edit: { code: 'FORBIDDEN', source: '이 영역을 편집할 권한이 없습니다', target: '편집 권한이 없습니다' },
  archived: { code: 'CONFLICT_STATE', source: '사용 중지된 업무 영역입니다', target: '사용 중지된 업무 영역입니다' },
  review: { code: 'LOCK_HELD', source: '이 영역을 지금 편집할 수 없습니다 — 결재가 진행 중입니다', target: '결재가 진행 중입니다 — 회수한 뒤 옮깁니다' },
  confirmed: { code: 'CONFLICT_STATE', source: '이 영역을 지금 편집할 수 없습니다 — 확정본입니다', target: '확정본입니다 — 그 영역에서 새 작업 버전을 먼저 시작합니다' },
  work_done: {
    code: 'CONFLICT_STATE',
    source: '이 영역이 작업 완료로 표시돼 있습니다 — [작업 완료 풀기] 뒤 다시 옮기세요',
    target: '대상 영역 ‘{area}’이(가) 작업 완료로 표시돼 있습니다 — 그 영역에서 작업 완료를 푼 뒤 다시 옮기세요',
  },
  source_unsaved: {
    code: 'CONFLICT_STALE_REVISION',
    source: '연결이 끊겼거나 서버에 저장되지 않은 편집이 있어 지금은 옮길 수 없습니다 — 서버 저장이 확인된 뒤 옮기세요',
    target: '연결이 끊겼거나 서버에 저장되지 않은 편집이 있어 지금은 옮길 수 없습니다 — 서버 저장이 확인된 뒤 옮기세요',
  },
};

/** 판정에 쓰는 영역 상태 — lock = 지금 버전 잠금(edit · review · confirmed), workDone = 작성 상태 ‘작업 완료’(FB-3) */
export interface MoveAreaState {
  areaId: string;
  name: string;
  systemCode: string;
  canEdit: boolean;
  archived: boolean;
  lock: 'edit' | 'review' | 'confirmed';
  workDone: boolean;
}

export interface EntityMoveGateInput {
  from: MoveAreaState;
  to: MoveAreaState | null;
  /** 원본 작업본의 그 엔터티(지워졌거나 없으면 null) */
  entity: { id: string; ref: boolean } | null;
  /** 원본 저장 확인 — 요청의 baseSeq가 서버 원본 seq와 같음(화면은 저장 대기 · 연결 끊김이 없음) */
  sourceSaved: boolean;
}

export type EntityMoveGate = { ok: true } | { ok: false; reason: EntityMoveDenyReason; side: MoveSide; code: string; msg: string };

/**
 * 옮기기 판정 — 목업 순서: 엔터티 · 같은 영역 · 같은 시스템 → 권한(원본 → 대상) → 원본 상태 → 대상 상태 → 작업 완료 → 원본 저장 확인.
 * 서버(102)는 실행 직전 다시 부르고, 화면(105)은 대상 목록의 ‘(불가)’ · 이유 문구에 같은 함수를 쓴다. 권한(model.edit 두 영역)은 서버가 가드로도 본다.
 */
export function entityMoveGate(i: EntityMoveGateInput): EntityMoveGate {
  const deny = (reason: EntityMoveDenyReason, side: MoveSide, area?: MoveAreaState): EntityMoveGate => {
    const d = ENTITY_MOVE_DENY[reason];
    return { ok: false, reason, side, code: d.code, msg: d[side].replace('{area}', area?.name ?? '') };
  };
  if (!i.entity) return deny('not_found', 'source');
  if (!i.to) return deny('not_found', 'target');
  if (i.entity.ref) return deny('ref_entity', 'source');
  if (i.to.areaId === i.from.areaId) return deny('same_area', 'target');
  if (i.to.systemCode !== i.from.systemCode) return deny('other_system', 'target');
  if (!i.from.canEdit) return deny('no_edit', 'source');
  if (!i.to.canEdit) return deny('no_edit', 'target');
  for (const [side, a] of [['source', i.from], ['target', i.to]] as const) {
    if (a.archived) return deny('archived', side, a);
    if (a.lock === 'review') return deny('review', side, a);
    if (a.lock === 'confirmed') return deny('confirmed', side, a);
  }
  if (i.from.workDone) return deny('work_done', 'source', i.from);
  if (i.to.workDone) return deny('work_done', 'target', i.to);
  if (!i.sourceSaved) return deny('source_unsaved', 'source');
  return { ok: true };
}

// ---- 참조 가져오기(같은 시스템 · 원본 최신 확정본 기준)

/**
 * 막는 이유. 중복 = ‘원본 영역 + 원본 ID’가 같은 참조가 이미 있음(already_ref). 로컬 엔터티 · 다른 참조 사본과 ID만 겹치면 막지 않고
 * 참조 사본에 별도 ID(localId = 원본영역_원본ID, 그것도 겹치면 _2 …)를 준다(목업 model.html 3392 ~ 3395 addRef — TP5101-10).
 */
export const REF_IMPORT_DENY_REASONS = ['same_area', 'other_system', 'no_confirmed', 'not_in_confirmed', 'already_ref'] as const;
export type RefImportDenyReason = (typeof REF_IMPORT_DENY_REASONS)[number];

/** 문구(목업 refFrom · addRef · openLib 그대로). {area} = 원본 영역 이름, {ver} = 원본 확정본 판, {name} = 엔터티 이름 */
export const REF_IMPORT_MSG: Readonly<Record<RefImportDenyReason, string>> = {
  same_area: '이 영역의 원본입니다 — 참조가 아니라 이 영역에 배치합니다',
  other_system: '다른 시스템의 엔터티는 참조할 수 없습니다 — 같은 시스템 안에서만 참조합니다',
  no_confirmed: '{area}에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다',
  not_in_confirmed: '{area} v{ver} 확정본에 이 엔터티가 없습니다 — 작업 중에 새로 만든 엔터티는 확정된 뒤 참조할 수 있습니다',
  already_ref: '이미 참조하고 있습니다 — ‘{name}’',
};

/** 원본 영역 — baseVer = 최신 확정본 판(없으면 null), entities = 그 확정본의 엔터티(참조 사본 제외는 판정이 한다) */
export interface RefSourceArea {
  areaId: string;
  name: string;
  systemCode: string;
  baseVer: number | null;
  entities: ReadonlyArray<{ id: string; name: string; phys: string; ref: boolean }>;
}

/**
 * 가져올 영역(작업본) — refs = 이미 있는 참조 사본(area · id = 원본 EntityRef, localId = 이 문서 안 엔터티 id — 생략하면 원본 id),
 * own = 이 영역 실체 엔터티(id · 물리명)
 */
export interface RefHereArea {
  areaId: string;
  systemCode: string;
  refs: ReadonlyArray<{ area: string; id: string; localId?: string }>;
  own: ReadonlyArray<{ id: string; phys: string; name: string }>;
}

/** 되면 ref = EntityRef, localId = 이 문서에 넣을 참조 사본의 엔터티 id(겹치지 않으면 원본 id 그대로) */
export type RefImportJudge =
  | { ok: true; ref: { area: string; id: string; ver: number }; localId: string }
  | { ok: false; reason: RefImportDenyReason; msg: string };

/** 참조 사본의 로컬 id — 목업 addRef: ent(id) ? srcArea + '_' + id : id, 그것도 겹치면 _2 · _3 … */
function refLocalId(here: RefHereArea, srcArea: string, entityId: string): string {
  const used = new Set<string>([...here.own.map((e) => e.id), ...here.refs.map((r) => r.localId ?? r.id)]);
  if (!used.has(entityId)) return entityId;
  const base = `${srcArea}_${entityId}`;
  let id = base;
  for (let k = 2; used.has(id); k += 1) id = `${base}_${k}`;
  return id;
}

/** 엔터티 하나를 참조로 가져올 수 있는지 — 되면 model-doc EntityRef { area, id, ver = 원본 최신 확정본 판 } + 로컬 id */
export function refImportJudge(here: RefHereArea, src: RefSourceArea, entityId: string): RefImportJudge {
  const no = (reason: RefImportDenyReason, p: { name?: string } = {}): RefImportJudge => ({
    ok: false,
    reason,
    msg: REF_IMPORT_MSG[reason].replace('{area}', src.name).replace('{ver}', String(src.baseVer ?? '')).replace('{name}', p.name ?? ''),
  });
  if (src.areaId === here.areaId) return no('same_area');
  if (src.systemCode !== here.systemCode) return no('other_system');
  if (src.baseVer == null) return no('no_confirmed');
  const o = src.entities.find((e) => e.id === entityId && !e.ref);
  if (!o) return no('not_in_confirmed');
  if (here.refs.some((r) => r.area === src.areaId && r.id === entityId)) return no('already_ref', { name: o.name });
  return { ok: true, ref: { area: src.areaId, id: entityId, ver: src.baseVer }, localId: refLocalId(here, src.areaId, entityId) };
}

/** localId = 가져오면 쓸 참조 사본 id(막히면 null) */
export interface RefCandidateRow { id: string; name: string; phys: string; ok: boolean; reason: RefImportDenyReason | null; msg: string | null; localId: string | null }
export interface RefCandidateArea { areaId: string; name: string; baseVer: number | null; reason: RefImportDenyReason | null; msg: string | null; entities: RefCandidateRow[] }

/** 같은 시스템 다른 영역들의 참조 후보 — 확정본이 없는 영역은 이유만(entities 빈 목록), 참조 사본은 후보에서 뺀다 */
export function refImportCandidates(here: RefHereArea, sources: readonly RefSourceArea[]): RefCandidateArea[] {
  return sources
    .filter((s) => s.areaId !== here.areaId && s.systemCode === here.systemCode)
    .map((s) => {
      if (s.baseVer == null) {
        const j = refImportJudge(here, s, '');
        return { areaId: s.areaId, name: s.name, baseVer: null, reason: j.ok ? null : j.reason, msg: j.ok ? null : j.msg, entities: [] };
      }
      const entities = s.entities.filter((e) => !e.ref).map((e) => {
        const j = refImportJudge(here, s, e.id);
        return { id: e.id, name: e.name, phys: e.phys, ok: j.ok, reason: j.ok ? null : j.reason, msg: j.ok ? null : j.msg, localId: j.ok ? j.localId : null };
      });
      return { areaId: s.areaId, name: s.name, baseVer: s.baseVer, reason: null, msg: null, entities };
    });
}
