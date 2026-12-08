// 문서 모양(계약) — 브라우저 · collab · API · worker가 같이 쓴다. Node 전용 모듈 금지, 의존성은 yjs만.
//
// Y.Doc 최상위(모두 Y.Map, 키 = 안정 id):
//   meta       { schemaVer, systemCode, area, ver }        — 키 이름은 T-P2-401(catalog.systems.code · catalog.areas.id · model.model_versions.ver)
//   entities   id → Y.Map { id, name, phys, desc, ref, imp, del?, attrs: Y.Map(id → Y.Map 속성) }
//   relations  id → Y.Map { id, from, to, kind, name, card, opt, onDelete, imp, del?, fk: Y.Map(자식 속성 id → 부모 속성 id) }
//   views      id → Y.Map { id, name, imp, del?, pos: Y.Map(엔터티 id → { x, y }) }
//   memos      id → Y.Map { id, text, view, x, y, imp, del? }
// 속성 Y.Map { id, name, phys, type, len, scale, pk, nn, dom, desc, ord, imp, del? }
//
// 순서: 속성은 Y.Array가 아니라 Y.Map + 분수 순번 `ord`(동률이면 id) — 옮기기가 지우고 다시 넣기가 아니어서
//       동시 편집 중에도 같은 id · 칸별 편집이 남고, 동시에 끝에 더한 속성도 모든 복제본에서 같은 순서가 된다.
//       (스파이크 T-P1-14는 Y.Array였다 — 옮기기 · 동시 칸 편집 손실 때문에 바꿈)
export const SCHEMA_VER = 1;
/** 읽을 수 있는 가장 낮은 문서 스키마 버전 — 체크포인트 · 스냅샷의 schemaVer가 MIN_SCHEMA_VER ~ SCHEMA_VER 정수일 때만 적재한다(F-280) */
export const MIN_SCHEMA_VER = 1;
export function isSupportedSchemaVer(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= MIN_SCHEMA_VER && v <= SCHEMA_VER;
}

export const TOP = ['meta', 'entities', 'relations', 'views', 'memos'] as const;

/** 관계 종류(목업 makeRel의 k): 1:N 비식별 · 1:N 식별 · 1:1 · M:N */
export const REL_KINDS = ['nonid', 'id', 'one', 'mn'] as const;
export type RelKind = (typeof REL_KINDS)[number];

/** 제자리 지움 표시(§13.1). 같은 동작으로 함께 지운 항목은 같은 grp. */
export interface DelMark { at: string; by: string; grp: string }

export interface DocMeta { systemCode: string; area: string; ver: number }

/** 다른 영역에서 참조한 엔터티(참조 사본)의 원본. */
export interface EntityRef { area: string; id: string }

export interface FkPair { child: string; parent: string }
export interface ViewPos { entity: string; x: number; y: number }

/**
 * 속성 타입은 세 칸으로 나눈다(M-8): type = 논리 타입 축약(types.logical_types의 축약, 예: V · N · D),
 * len · scale = 길이 · 소수점(없으면 null). 물리 타입 문자열(VARCHAR2(20) 등)은 저장하지 않는다 —
 * 시스템의 DBMS · 매핑으로 packages/rules의 physType(type, len, scale, dbms, systemMap)이 계산한다(T-P2-401).
 */
/** FK 후보(F-417) — 엑셀 참조 열(관계를 만들지 못했을 때 모델 검증 fkCand가 다시 보인다). column = 참조 컬럼(없으면 null) */
export interface FkCand { table: string; column: string | null }
/** 엑셀 불일치(F-417 · 목업 import-excel 566 · 576줄 xDiff) — 채택하지 않은 다른 행의 논리명(n) · 설명(d) 값 */
export interface XDiff { n: string[]; d: string[] }

/**
 * 선택 칸(F-417 — defaultValue · fkCand · xDiff)은 값이 있을 때만 스냅샷에 나온다 — 없던 문서 · 확정본의 정규화 문자열(해시)이 바뀌지 않게.
 * 선택 칸 추가라 SCHEMA_VER를 올리지 않는다(읽는 쪽은 모르는 칸을 버린다).
 */
export interface AttrSnap {
  id: string; name: string; phys: string;
  type: string | null; len: number | null; scale: number | null;
  pk: boolean; nn: boolean; dom: string | null; desc: string; imp: string | null;
  defaultValue?: string; fkCand?: FkCand;
}
export interface EntitySnap { id: string; name: string; phys: string; desc: string; ref: EntityRef | null; imp: string | null; attrs: AttrSnap[]; xDiff?: XDiff }
export interface RelationSnap {
  id: string; from: string; to: string; kind: RelKind; name: string;
  card: string; opt: string; onDelete: string; imp: string | null; fk: FkPair[];
}
export interface ViewSnap { id: string; name: string; imp: string | null; pos: ViewPos[] }
export interface MemoSnap { id: string; text: string; view: string | null; x: number; y: number; imp: string | null }

/** 살아 있는 항목(지운 항목 제외) — 화면 · modelCheck · 투영 · 표준 판정이 같이 쓴다. */
export interface LiveItems { entities: EntitySnap[]; relations: RelationSnap[]; views: ViewSnap[]; memos: MemoSnap[] }
/** JSON 스냅샷 = 확정본 · 제출본 해시 · DDL의 입력. */
export interface Snapshot extends LiveItems { schemaVer: number; meta: DocMeta }

export interface AttrInput {
  id?: string; name: string; phys?: string;
  type?: string | null; len?: number | null; scale?: number | null;
  pk?: boolean; nn?: boolean; dom?: string | null; desc?: string; imp?: string | null;
  ord?: number; del?: DelMark;
  /** F-417 — 기본값(엑셀 기본값 열) · FK 후보. null · 빈 값이면 칸을 쓰지 않는다 */
  defaultValue?: string | null; fkCand?: FkCand | null;
}
export interface EntityInput {
  id?: string; name: string; phys?: string; desc?: string; ref?: EntityRef | null; imp?: string | null; attrs?: AttrInput[]; del?: DelMark;
  /** F-417 — 엑셀 불일치. 대안이 하나도 없으면 칸을 쓰지 않는다 */
  xDiff?: XDiff | null;
}
export interface RelationInput {
  id?: string; from: string; to: string; kind: RelKind; name?: string;
  card?: string; opt?: string; onDelete?: string; imp?: string | null; fk?: FkPair[]; del?: DelMark;
}
export interface ViewInput { id?: string; name: string; imp?: string | null; pos?: ViewPos[]; del?: DelMark }
export interface MemoInput { id?: string; text: string; view?: string | null; x?: number; y?: number; imp?: string | null; del?: DelMark }

/** 안정 id 발급 — 브라우저 · Node 공통 WebCrypto(globalThis.crypto). */
export function newId(): string {
  // lib에 DOM · Node 타입을 넣지 않으므로 필요한 모양만 적는다(브라우저 · Node 18+ 모두 globalThis.crypto가 있다)
  return (globalThis as unknown as { crypto: { randomUUID(): string } }).crypto.randomUUID();
}
