/**
 * 엔터티 분류 · 단계 · 유형(LG-R09) · 서브타입 표시 · 물리 변환 미리보기(LG-R08) — 화면 글자 · 변환(순수 함수, T-P5-405).
 * 기준: 목업 model.html entClsRows · w2Wire · openSubPrev(1226 ~ 1286) · nodeHTML subL · subP(620 ~ 622), assets/w2.js W2_CLS · w2ClsName · w2Level · w2SubSplit,
 *       docs/ux/33-w2-mockup.md §1 #1 · #2 · §3. 판정(단계 연동 · 유형 · 계획)은 @neodb/rules model-w2(T-P5-402 계약)를 그대로 쓴다 — 여기서 계산식을 다시 만들지 않는다.
 */
import {
  ENTITY_CLASS_INFO,
  ENTITY_LEVEL_NAME,
  ENTITY_TYPE_NAME,
  SUBTYPE_KIND_NAME,
  SUBTYPE_STRATEGY_INFO,
  isEntityClass,
  subtypeDefFrom,
  subtypeStrategyOf,
  type EntityClass,
  type EntityLevel,
  type EntityType,
  type SubtypeDef,
  type SubtypeStrategy,
} from '@neodb/domain';
import { entityLevelOf, entityTypeOf, subtypePlan, subtypeSaveBlock, type W2Entity, type W2Relation } from '@neodb/rules';
import type { AttrSnap, EntitySnap, RelationSnap } from '@neodb/model-doc';

/* ---------- 분류 · 단계 · 유형 ---------- */

/** 분류 이름(목업 w2ClsName) — K · M · A = ‘키(K)’ 등, 그 밖의 옛 값 = ‘<값>(기존 값)’, 없음 = ‘없음’ */
export function clsName(c: string | null | undefined): string {
  if (isEntityClass(c)) return `${ENTITY_CLASS_INFO[c].name}(${c})`;
  return c ? `${c}(기존 값)` : '없음';
}
/** 분류 고르기 칸의 값 — 없음 · K · M · A, 옛 값이 있으면 그 값도 남긴다(BH-model-539) */
export function clsOptions(cur: string | null | undefined): string[] {
  const base = ['', 'K', 'M', 'A'];
  return cur && !isEntityClass(cur) ? [...base, cur] : base;
}
export const CLS_HELP = '분류를 바꾸면 단계가 따라 바뀝니다 — 키 · 메인 → 본질적, 행위 → 실용적. 단계는 따로 고칠 수 있습니다';
export const TYPE_EXCL_BADGE_TITLE = '설정 › 시스템 컬럼 › 제외할 테이블 유형';

type ClsLv = Pick<EntitySnap, 'cls' | 'lv'>;
/** 보이는 단계 이름 — 정한 값, 없으면 분류가 정한 단계, 둘 다 없으면 ''(목업 w2Level) */
export function levelName(e: ClsLv): string {
  const lv = entityLevelOf(e);
  return lv ? ENTITY_LEVEL_NAME[lv] : '';
}
export const typeName = (e: Pick<EntitySnap, 'ty'>): string => ENTITY_TYPE_NAME[entityTypeOf(e)];

/** 분류 토스트(BH-model-540) — 단계가 따라 바뀌었으면 연동 규칙 문구를 붙인다 */
export function classToast(cls: EntityClass | '', levelChanged: EntityLevel | null): string {
  const head = `분류를 ‘${clsName(cls)}’(으)로 바꿨습니다`;
  return levelChanged ? `${head} — 단계를 ‘${ENTITY_LEVEL_NAME[levelChanged]}’(으)로 맞췄습니다(연동 규칙)` : head;
}
/** 단계 토스트(BH-model-541) — 바꾼 뒤 엔터티 값으로. 정한 단계가 분류의 기본 단계와 다르면 덧붙인다 */
export function levelToast(after: ClsLv): string {
  const lv = after.lv ?? null;
  const head = `단계를 ‘${lv ? ENTITY_LEVEL_NAME[lv] : '정하지 않음'}’(으)로 바꿨습니다`;
  if (!lv || !isEntityClass(after.cls)) return head;
  const d = ENTITY_CLASS_INFO[after.cls].level;
  return d !== lv ? `${head} — 분류 ‘${clsName(after.cls)}’의 기본 단계(${ENTITY_LEVEL_NAME[d]})와 다릅니다` : head;
}
/** 이 유형이 설정의 ‘제외할 테이블 유형’에 드나(목업 w2SysExcluded) */
export const sysExcluded = (e: Pick<EntitySnap, 'ty'>, excl: readonly string[] | null | undefined): boolean => !!excl && excl.includes(entityTypeOf(e));
/** 유형 토스트(BH-model-542) */
export function typeToast(ty: EntityType, excluded: boolean): string {
  return `유형을 ‘${ENTITY_TYPE_NAME[ty]}’(으)로 바꿨습니다${excluded ? ' — 이 유형은 시스템 컬럼을 붙이지 않습니다(설정 › 시스템 컬럼 › 제외할 테이블 유형)' : ''}`;
}

/* ---------- 서브타입 표시 ---------- */

export interface SubtypeView {
  /** 배타 X · 포함 O(목업 subL) */
  mark: 'X' | 'O';
  kind: string;
  /** 구분 속성 이름 · 물리명(없으면 '') */
  disc: string;
  discPhys: string;
  /** 서브타입 엔터티 이름(고른 순서 — 스냅샷은 살아 있는 것만) */
  kids: string[];
  strat: SubtypeStrategy;
  stratName: string;
}
/** 서브타입 정의를 화면 글자로(BH-model-179 · 297) — 정의가 없으면 null */
export function subtypeView(e: Pick<EntitySnap, 'sub' | 'attrs'>, entities: ReadonlyArray<Pick<EntitySnap, 'id' | 'name'>>): SubtypeView | null {
  const d = e.sub;
  if (!d) return null;
  const a = d.disc ? e.attrs.find((x) => x.id === d.disc) : undefined;
  const strat = subtypeStrategyOf(d);
  return {
    mark: d.kind === 'excl' ? 'X' : 'O',
    kind: SUBTYPE_KIND_NAME[d.kind],
    disc: a?.name ?? '',
    discPhys: a?.phys ?? '',
    kids: d.kids.map((k) => entities.find((x) => x.id === k)?.name ?? k),
    strat,
    stratName: SUBTYPE_STRATEGY_INFO[strat].name,
  };
}
/** 엔터티 탭 ‘물리 변환: <전략>’(합침이면 ‘(기본)’ — BH-model-297 · 546) */
export const stratLine = (s: SubtypeStrategy): string => `물리 변환: ${SUBTYPE_STRATEGY_INFO[s].name}${s === 'one' ? '(기본)' : ''}`;
/** 캔버스 물리 줄(목업 subP — 물리 보기 ‘서브타입 → ’, 통합 보기 ‘물리: ’). 합침이면 구분 컬럼을 붙인다 */
export function subtypePhysCap(v: SubtypeView, layout: 'P' | 'A'): string {
  return `${layout === 'A' ? '물리: ' : '서브타입 → '}${v.stratName}`;
}
/** 노드 데이터에 싣는 원시값(memo 비교용) — 하위 이름 · 구분 속성이 바뀌면 달라진다 */
export const subtypeKey = (v: SubtypeView | null): string => (v ? JSON.stringify(v) : '');
export const subtypeOfKey = (k: string | undefined): SubtypeView | null => (k ? (JSON.parse(k) as SubtypeView) : null);

/* ---------- 물리 변환 미리보기 ---------- */

/** 속성 타입 글자(트리 · 표 보기와 같은 꼴 — V(10) · N(10,2)) */
export const attrTypeText = (a: Pick<AttrSnap, 'type' | 'len' | 'scale'>): string => (a.type ? `${a.type}${a.len != null ? `(${a.len}${a.scale ? `,${a.scale}` : ''})` : ''}` : '');
/** 모델 문서 스냅샷 → 규칙 입력(@neodb/rules W2Entity) */
export function toW2(e: EntitySnap): W2Entity {
  return {
    id: e.id,
    name: e.name,
    phys: e.phys,
    attrs: e.attrs.map((a) => ({ id: a.id, name: a.name, phys: a.phys, type: attrTypeText(a), pk: a.pk, nn: a.nn })),
    ref: e.ref ? { area: e.ref.area, id: e.ref.id, ...(e.ref.ver !== undefined ? { ver: e.ref.ver } : {}) } : null,
    cls: e.cls ?? null,
    lv: e.lv ?? null,
    ty: e.ty ?? null,
    sub: e.sub ?? null,
    // T-P5-406: UK 묶음(ukCheck — 같은 UK) · 라이브러리 등록(문서 값)
    lib: e.lib ?? null,
    uks: e.uks ?? null,
  };
}
export const toW2Rel = (r: Pick<RelationSnap, 'id' | 'from' | 'to'>): W2Relation => ({ id: r.id, from: r.from, to: r.to });

export interface PreviewCol { phys: string; name: string; type: string; key: string; from: string }
export interface PreviewTable { phys: string; name: string; cols: PreviewCol[] }
export interface SubtypePreview { tables: PreviewTable[]; cols: number; warn: string; sum: string }
/**
 * 고른 전략의 미리보기(BH-model-298 · 544 · 545) — rules subtypePlan 결과를 화면 칸으로. 출처 = 슈퍼 · 서브 엔터티 이름(합침의 서브 고유 칸은 ‘ · 널 허용’).
 * 전제를 어기면(ok=false) 테이블 없이 경고만 — 막지는 않는다(목업 warn 띠).
 */
export function subtypePreview(sup: EntitySnap, entities: readonly EntitySnap[], relations: readonly RelationSnap[], strat: SubtypeStrategy): SubtypePreview {
  const def = sup.sub;
  if (!def) return { tables: [], cols: 0, warn: '', sum: '' };
  const plan = subtypePlan(toW2(sup), def, entities.map(toW2), relations.map(toW2Rel), strat);
  const nameOf = (id: string) => entities.find((x) => x.id === id)?.name ?? id;
  const tables: PreviewTable[] = plan.ok
    ? plan.tables.map((t) => ({
        phys: t.phys,
        name: t.name,
        cols: t.cols.map((c) => ({
          phys: c.phys,
          name: c.name,
          type: c.type,
          key: [c.pk && 'PK', c.fk && 'FK'].filter(Boolean).join(' '),
          // 목업 w2SubSplit: 슈퍼타입 테이블의 슈퍼타입 칸만 출처 없음, 그 밖은 출처 엔터티 이름(합침의 서브 고유 칸은 ‘ · 널 허용’)
          from: t.entityId === sup.id && c.from === sup.id ? '' : `${nameOf(c.from)}${c.nullable ? ' · 널 허용' : ''}`,
        })),
      }))
    : [];
  const cols = tables.reduce((n, t) => n + t.cols.length, 0);
  return { tables, cols, warn: plan.warn, sum:`테이블 ${tables.length}개 · 컬럼 ${cols}개 (시스템 컬럼 제외)` };
}
/**
 * [이 전략으로 정하기] 흐림 이유(BH-model-546 · 547) — 막힌 이유가 먼저, 지금 전략이면 ‘지금 전략과 같습니다’,
 * 그다음 공용 저장 검증(rules subtypeSaveBlock — collab이 같은 검증으로 거부한다, TP5405-02)의 이유
 */
export const stratGoWhy = (blocked: string | null, cur: SubtypeStrategy, pick: SubtypeStrategy, invalid: string | null = null): string | null =>
  blocked || (pick === cur ? '지금 전략과 같습니다' : invalid);
/**
 * 고른 전략으로 저장하면 서버가 거부할 이유(TP5405-02) — 화면 정의(지운 하위는 빠진 것 — collab supersOf와 같은 입력)에 전략만 바꿔
 * rules subtypeSaveBlock을 그대로 부른다(검증식을 화면에 따로 두지 않는다). 문제 없으면 null
 */
export function stratSaveWhy(sup: EntitySnap, entities: readonly EntitySnap[], pick: SubtypeStrategy, kids?: readonly string[]): string | null {
  if (!sup.sub) return null;
  // kids: collab supersOf와 같은 하위 목록(문서에 없는 id는 남기고 지운 하위만 뺀 것 — F-1679). 없으면 화면 정의 그대로
  const { phys: _was, ...rest } = kids ? { ...sup.sub, kids: [...kids] } : sup.sub;
  const def = pick === 'one' ? rest : { ...rest, phys: pick };
  return subtypeSaveBlock(toW2(sup), def, entities.map(toW2))?.msg ?? null;
}
/**
 * 저장할 정의(TP5405-01) — 문서에 저장된 정의(지운 하위도 그대로)에서 전략(phys)만 바꾼다. 화면 정의(살아 있는 하위만)로 덮어쓰면
 * 지운 하위를 되살려도 서브타입 연결이 돌아오지 않는다. 저장된 정의가 없거나 형식이 틀리면 null
 */
export function stratNextDef(stored: unknown, pick: SubtypeStrategy): SubtypeDef | null {
  const d = subtypeDefFrom(stored);
  if (!d) return null;
  const { phys: _was, ...rest } = d;
  return pick === 'one' ? rest : { ...rest, phys: pick };
}
/**
 * 저장 검증에 넣을 하위 목록(F-1679 · TP5405-06) — collab supersOf와 같이 문서에 저장된 하위 중 ‘있는데 지운’ 것만 뺀다.
 * 문서에 없는 id는 남겨 서버처럼 missing으로 잡히게 한다. 저장된 정의가 없거나 형식이 틀리면 undefined(화면 정의 사용)
 */
export function stratSaveKids(stored: unknown, exists: (id: string) => boolean, live: (id: string) => boolean): string[] | undefined {
  const d = subtypeDefFrom(stored);
  return d ? d.kids.filter((k) => !exists(k) || live(k)) : undefined;
}
/** 정하기 토스트(BH-model-546) */
export const stratToast = (name: string, s: SubtypeStrategy): string =>
  `‘${name}’ 서브타입 물리 변환을 ‘${SUBTYPE_STRATEGY_INFO[s].name}’(으)로 정했습니다 — 물리 보기 · DDL은 [물리에 반영] 때 이 전략으로 만듭니다`;
