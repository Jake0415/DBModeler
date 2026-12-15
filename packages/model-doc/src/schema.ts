// 문서 모양(계약) — 브라우저 · collab · API · worker가 같이 쓴다. Node 전용 모듈 금지, 의존성은 yjs와 @neodb/domain(순수 — T-P3-802 칸 파서)만.
import type { AttrSecurity, EntityLevel, EntityType, SubtypeDef } from '@neodb/domain';
//
// Y.Doc 최상위(모두 Y.Map, 키 = 안정 id):
//   meta       { schemaVer, systemCode, area, ver, pm? }   — 키 이름은 T-P2-401(catalog.systems.code · catalog.areas.id · model.model_versions.ver) · pm 물리 반영 기준(T-P3-012 PhysBasis)
//   entities   id → Y.Map { id, name, phys, desc, ref, imp, del?, seq?, cls?, sig?, lv?, ty?, sub?, lib?, attrs: Y.Map(id → Y.Map 속성) }  — seq 생성 순번(T-P3-012 F-821)
//              lv · ty · sub · lib = W2 칸(T-P5-403 — 값이 있을 때만, SCHEMA_VER 그대로)
//   relations  id → Y.Map { id, from, to, kind, name, card, opt, onDelete, imp, del?, fk: Y.Map(자식 속성 id → 부모 속성 id) }
//   views      id → Y.Map { id, name, imp, del?, ord?, 'hide:<관계 id>'?: true, pos: Y.Map(엔터티 id → { x, y }) }  — ord 보기 순서 · hide: 숨긴 관계선(T-P3-012)
//              (숨김은 관계마다 보기 맵의 키 하나 — 두 사람이 동시에 다른 관계를 숨겨도 하위 맵 통째 덮어쓰기로 잃지 않게)
//   memos      id → Y.Map { id, text, view, x, y, imp, del?, by? }  — by 작성자(T-P3-012 F-467)
// 속성 Y.Map { id, name, phys, type, len, scale, pk, nn, dom, desc, ord, imp, del?, sig?, sec?, codeId? }  — sec { kind, enc, basis, why } · codeId 코드 그룹 id(T-P3-802, 비우면 키를 지운다)
//
// 순서: 속성은 Y.Array가 아니라 Y.Map + 분수 순번 `ord`(동률이면 id) — 옮기기가 지우고 다시 넣기가 아니어서
//       동시 편집 중에도 같은 id · 칸별 편집이 남고, 동시에 끝에 더한 속성도 모든 복제본에서 같은 순서가 된다.
//       (스파이크 T-P1-14는 Y.Array였다 — 옮기기 · 동시 칸 편집 손실 때문에 바꿈)
//       엔터티(seq) · 보기(ord)도 같은 방식(T-P3-012 F-821 · F-694): 칸이 없는 항목이 먼저(id 순), 그다음 칸이 있는 항목(값 · id 순) —
//       칸 없는 옛 문서는 id 순 그대로. 순서 칸은 스냅샷에 나오지 않는다(배열 순서로만) — 옛 문서의 정규화 문자열(해시)이 바뀌지 않게.
// SCHEMA_VER: T-P3-012 칸도 모두 선택 칸이라 올리지 않는다(읽는 쪽은 모르는 칸을 버린다).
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

/** 다른 영역에서 참조한 엔터티(참조 사본)의 원본. ver = 가져온 원본 확정본 판(T-P2-602m · F-498 — 목업 refVer, BH-model-180 · 248 · 249) — 1 이상 정수일 때만 */
export interface EntityRef { area: string; id: string; ver?: number }

/**
 * 표준 상태(T-P2-602m · D-050) — @neodb/domain STD_STATUSES와 같은 값 · 순서(model-doc은 @neodb/*에 의존하지 않으므로 복제 — 시험이 같음을 확인).
 * ok 표준 · ex 예외 · req 용어 신청 · comb 조합 · unreg 미등록 · na 비대상
 */
export const DOC_STD_STATUSES = ['ok', 'ex', 'req', 'comb', 'unreg', 'na'] as const;
export type DocStdStatus = (typeof DOC_STD_STATUSES)[number];
export const isDocStdStatus = (v: unknown): v is DocStdStatus => (DOC_STD_STATUSES as readonly unknown[]).includes(v);

/** 직접 추가한 인덱스(F-498 — 목업 e.ix { n, c }, BH-model-293). n = 인덱스 이름 · c = 열(속성 id 목록 — 목업의 물리명 대신 안정 id) */
export interface IndexSnap { n: string; c: string[] }

/**
 * 연결 당시 참조 서명(MD-50 · T-P3-012 F-696) — 용어 연결 때 기록. term · words · dom · cls · grp = 용어 · 단어 · 도메인 · 분류 · 그룹 id, h = 그 정의들의 버전 해시.
 * 해시는 호출하는 쪽이 termSigText(정규화 문자열)로 만든다(model-doc에 Node 모듈 금지 — canonicalize와 같은 원칙). 비교(worker)는 지금 서명과 id · h가 같은지.
 */
export interface TermSig { term: string; words?: string[]; dom?: string; cls?: string; grp?: string; h: string }

/**
 * 물리 반영 기준(T-P3-012 F-454 · F-559) — 문서에 물리 모델 사본을 넣지 않고 [물리에 반영] 시점의 스냅샷을 가리킨다.
 * n 반영 순번(1부터, 반영마다 +1) · hash 그 시점 canonicalize(toSnapshot) 해시(호출자 계산) · at · by 반영 시각 · 사람 ·
 * ckpt 그 스냅샷을 담은 체크포인트 id(서버가 저장 — 013 · 014, 없으면 칸 없음)
 */
export interface PhysBasis { n: number; hash: string; at: string; by: string; ckpt?: string }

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
 * 선택 칸(F-417 — defaultValue · fkCand · xDiff, T-P2-602m — 표준 표시 · ix · uks · xg · noFk · ref.ver)은 값이 있을 때만 스냅샷에 나온다 — 없던 문서 · 확정본의 정규화 문자열(해시)이 바뀌지 않게.
 * 선택 칸 추가라 SCHEMA_VER를 올리지 않는다(읽는 쪽은 모르는 칸을 버린다).
 */
export interface AttrSnap {
  id: string; name: string; phys: string;
  type: string | null; len: number | null; scale: number | null;
  pk: boolean; nn: boolean; dom: string | null; desc: string; imp: string | null;
  defaultValue?: string; fkCand?: FkCand;
  /** T-P2-602m 표준 표시(D-050): s 표준 상태 · reqDoc 연결한 용어 신청 문서 · exReason 표준 예외 사유 · term 표준 용어 id(F-008) */
  s?: DocStdStatus; reqDoc?: string; exReason?: string; term?: string;
  /** T-P2-503c 표준 맞추기 칸(rules DdlExtra.attrs 이름 그대로): cand 후보 연결(목업 model.html 2773줄) · naReason 비대상 사유(2785줄 — s = na일 때) */
  cand?: true; naReason?: string;
  /** T-P3-012 연결 당시 참조 서명(MD-50) */
  sig?: TermSig;
  /** T-P3-802: sec 개인정보 직접 지정(D-111 — 없으면 도메인 상속) · codeId 연결한 코드 그룹 id(MD-32 — 없으면 연결 없음). 값 하나로 통째 바뀐다 */
  sec?: AttrSecurity; codeId?: string;
}
export interface EntitySnap {
  id: string; name: string; phys: string; desc: string; ref: EntityRef | null; imp: string | null; attrs: AttrSnap[]; xDiff?: XDiff;
  /** T-P2-602m: reqDoc 연결한 엔터티 용어 신청 문서 · term 엔터티 용어 id · ix 직접 추가 인덱스(F-498) · uks UK 열 묶음(속성 id 목록마다 UNIQUE 하나 — rules DdlExtra.entities.uks) */
  reqDoc?: string; term?: string; ix?: IndexSnap[]; uks?: string[][];
  /** T-P2-503c(rules DdlExtra.entities 이름 그대로): ex 엔터티 표준 예외(목업 model.html 2767줄 e.ex) · exReason 예외 사유 */
  ex?: true; exReason?: string;
  /** T-P3-012: cls 엔터티 분류(목업 e.c) · sig 엔터티 용어 연결 당시 참조 서명(MD-50) */
  cls?: string; sig?: TermSig;
  /** F-821 생성 순번(그린 순서) — 칸이 있는 엔터티만(TP3012-03 같은 꼴 — 배열이 id 순이어도 왕복에서 지킨다) */
  seq?: number;
  /**
   * T-P5-403 W2 칸(계약 @neodb/domain model-w2 머리 주석 — 모두 값이 있을 때만, 옛 문서는 칸 없음 · 해시 그대로):
   * lv 단계(없으면 분류가 정한 단계 — rules entityLevelOf) · ty 유형(normal은 저장 안 함) · lib 공통 엔터티 라이브러리 등록(true만) ·
   * sub 서브타입 정의(슈퍼타입에만 — 스냅샷은 살아 있는 엔터티의 kids · 살아 있는 속성의 disc만, 문서 칸은 그대로 두어 되살리면 돌아온다)
   */
  lv?: EntityLevel; ty?: Exclude<EntityType, 'normal'>; sub?: SubtypeDef; lib?: true;
}
export interface RelationSnap {
  id: string; from: string; to: string; kind: RelKind; name: string;
  card: string; opt: string; onDelete: string; imp: string | null; fk: FkPair[];
  /** T-P2-602m: xg 배타 묶음 id(같은 값 = 한 묶음 — 목업 r.xg, BH-model-092 · 187 · 208 ~ 210 · 313) · noFk FK 제외 사유(rules DdlExtra.relations.noFk) */
  xg?: string; noFk?: string;
}
/** hide = 이 보기에서 숨긴 관계선(살아 있는 관계 id만 · id 순, T-P3-012 BH-model-408) — 없으면 칸 없음 */
/** ord = 보기 순서 칸(T-P3-012 F-694 · TP3012-03) — 칸이 있는 보기만(옛 보기는 칸 없음 — 해시 호환) */
export interface ViewSnap { id: string; name: string; imp: string | null; pos: ViewPos[]; hide?: string[]; ord?: number }
/** by = 메모 작성자(T-P3-012 F-467 — 목업 m.by) — 없으면 칸 없음 */
export interface MemoSnap { id: string; text: string; view: string | null; x: number; y: number; imp: string | null; by?: string }

/** 살아 있는 항목(지운 항목 제외) — 화면 · modelCheck · 투영 · 표준 판정이 같이 쓴다. */
export interface LiveItems { entities: EntitySnap[]; relations: RelationSnap[]; views: ViewSnap[]; memos: MemoSnap[] }
/** JSON 스냅샷 = 확정본 · 제출본 해시 · DDL의 입력. */
export interface Snapshot extends LiveItems {
  schemaVer: number; meta: DocMeta;
  /** 물리 반영 기준(T-P3-012) — 반영한 적이 없으면 칸 없음 */
  pm?: PhysBasis;
}

export interface AttrInput {
  id?: string; name: string; phys?: string;
  type?: string | null; len?: number | null; scale?: number | null;
  pk?: boolean; nn?: boolean; dom?: string | null; desc?: string; imp?: string | null;
  ord?: number; del?: DelMark;
  /** F-417 — 기본값(엑셀 기본값 열) · FK 후보. null · 빈 값이면 칸을 쓰지 않는다 */
  defaultValue?: string | null; fkCand?: FkCand | null;
  /** T-P2-602m 표준 표시 — null · 빈 문자열이면 칸을 쓰지 않는다 */
  s?: DocStdStatus | null; reqDoc?: string | null; exReason?: string | null; term?: string | null;
  /** T-P2-503c — false · null · 빈 문자열이면 칸을 쓰지 않는다 */
  cand?: boolean | null; naReason?: string | null;
  /** T-P3-012 — null이면 칸을 쓰지 않는다 */
  sig?: TermSig | null;
  /** T-P3-802 — null · 빈 값이면 칸을 쓰지 않는다 */
  sec?: AttrSecurity | null; codeId?: string | null;
}
export interface EntityInput {
  id?: string; name: string; phys?: string; desc?: string; ref?: EntityRef | null; imp?: string | null; attrs?: AttrInput[]; del?: DelMark;
  /** F-417 — 엑셀 불일치. 대안이 하나도 없으면 칸을 쓰지 않는다 */
  xDiff?: XDiff | null;
  /** T-P2-602m — null · 빈 문자열 · 빈 목록이면 칸을 쓰지 않는다 */
  reqDoc?: string | null; term?: string | null; ix?: readonly IndexSnap[] | null; uks?: ReadonlyArray<readonly string[]> | null;
  /** T-P2-503c — false · null · 빈 문자열이면 칸을 쓰지 않는다 */
  ex?: boolean | null; exReason?: string | null;
  /** T-P3-012 — seq 생성 순번(createEntity가 끝 번호를 준다) · cls 분류 · sig 서명. null · 빈 값이면 칸을 쓰지 않는다 */
  seq?: number | null; cls?: string | null; sig?: TermSig | null;
  /** T-P5-403 — null · normal(ty) · false(lib)이면 칸을 쓰지 않는다. 모르는 값은 던진다 */
  lv?: EntityLevel | null; ty?: EntityType | null; sub?: SubtypeDef | null; lib?: boolean | null;
}
export interface RelationInput {
  id?: string; from: string; to: string; kind: RelKind; name?: string;
  card?: string; opt?: string; onDelete?: string; imp?: string | null; fk?: FkPair[]; del?: DelMark;
  /** T-P2-602m — null · 빈 문자열이면 칸을 쓰지 않는다 */
  xg?: string | null; noFk?: string | null;
}
/** T-P3-012 — ord 보기 순서 · hide 숨긴 관계 id(null · 빈 목록이면 칸 없음) */
export interface ViewInput { id?: string; name: string; imp?: string | null; pos?: ViewPos[]; del?: DelMark; ord?: number | null; hide?: readonly string[] | null }
/** T-P3-012 — by 메모 작성자(null · 빈 값이면 칸 없음) */
export interface MemoInput { id?: string; text: string; view?: string | null; x?: number; y?: number; imp?: string | null; del?: DelMark; by?: string | null }

/** 안정 id 발급 — 브라우저 · Node 공통 WebCrypto(globalThis.crypto). */
export function newId(): string {
  // lib에 DOM · Node 타입을 넣지 않으므로 필요한 모양만 적는다(브라우저 · Node 18+ 모두 globalThis.crypto가 있다)
  return (globalThis as unknown as { crypto: { randomUUID(): string } }).crypto.randomUUID();
}
