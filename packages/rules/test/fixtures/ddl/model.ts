import { DEFAULT_LOGICAL_TYPES, DEFAULT_NAMING_TEMPLATE, type Dbms } from '@neodb/domain';
import type { StdStatus } from '@neodb/domain';
import type { DdlAttr, DdlEntity, DdlInput, DdlRelation } from '../../../src/ddl.js';

/** 시험에서 고쳐 쓰는 모델(DdlModel에 넣을 수 있는 쓰기 가능한 모양) */
export interface MutModel {
  entities: DdlEntity[];
  relations: DdlRelation[];
  extra?: { attrs?: Record<string, { def?: string; s?: StdStatus; exReason?: string }>; relations?: Record<string, { noFk?: string }>; entities?: Record<string, { uks?: string[][] }> };
}

/**
 * DDL 골든 고정 모델(T-P2-701) — 3테이블 + 참조 사본 1 + 지운 엔터티 · 관계.
 * 복합 PK(ORD_ITEM) · FK cascade(ORD → CUSTOMER) · setnull(ORD_ITEM → CUSTOMER) · 막기(ORD_ITEM → ORD) · FK 제외(PRODUCT 참조 사본) ·
 * 작은따옴표 든 논리명 · N(p,s) · UK · 기본값 · 예외 사유. 엔터티 id 순서(e1 ORD, e2 ORD_ITEM, e3 CUSTOMER)와 물리명 순서가 다르다.
 */
export const A = (id: string, name: string, phys: string, type: string | null, len: number | null, o: Partial<DdlAttr> = {}): DdlAttr => ({
  id, name, phys, type, len, scale: null, pk: false, nn: false, desc: '', ...o,
});
export const E = (id: string, name: string, phys: string, attrs: DdlAttr[], o: Partial<DdlEntity> = {}): DdlEntity => ({ id, name, phys, desc: '', ref: null, attrs, ...o });

export function model(): MutModel {
  return {
    entities: [
      E('e1', '주문', 'ORD', [
        A('a11', '주문번호', 'ORD_NO', 'N', 10, { pk: true }),
        A('a12', '고객ID', 'CUST_ID', 'V', 10, { nn: true }),
        A('a13', '주문금액', 'ORD_AMT', 'N', 15, { scale: 2, desc: '부가세 포함' }),
        A('a14', '주문일시', 'ORD_DT', 'D', null, { nn: true }),
      ], { desc: '주문 헤더' }),
      E('e2', '주문항목', 'ORD_ITEM', [
        A('a21', '주문번호', 'ORD_NO', 'N', 10, { pk: true }),
        A('a22', '항목순번', 'ITEM_SEQ', 'N', 5, { pk: true }),
        A('a23', '상품명', 'PROD_NM', 'V', 200, { nn: true }),
        A('a24', '고객ID', 'CUST_ID', 'V', 10),
        A('a25', '상품코드', 'PROD_CD', 'C', 8),
      ]),
      E('e3', '고객', 'CUSTOMER', [
        A('a31', '고객ID', 'CUST_ID', 'V', 10, { pk: true, desc: '고객 식별자' }),
        A('a32', "고객's 이름", 'CUST_NM', 'V', 100, { nn: true, desc: "실명 '그대로'" }),
        A('a33', '등급코드', 'GRADE_CD', 'C', 2),
        A('a34', '이메일', 'EMAIL', 'V', 200),
      ], { desc: '고객 기본 정보' }),
      E('e4', '상품', 'PRODUCT', [A('a41', '상품코드', 'PROD_CD', 'C', 8, { pk: true })], { ref: { area: 'area-prd', id: 'p1' } }),
      E('e5', '지운표', 'GONE_T', [A('a51', '아이디', 'ID', 'V', 10, { pk: true })], { del: { at: '2026-12-01', by: 'u1', grp: 'g1' } }),
    ],
    relations: [
      { id: 'r1', from: 'e3', to: 'e1', kind: 'nonid', onDelete: 'cascade', fk: [{ child: 'a12', parent: 'a31' }] },
      { id: 'r2', from: 'e1', to: 'e2', kind: 'id', onDelete: 'restrict', fk: [{ child: 'a21', parent: 'a11' }] },
      { id: 'r3', from: 'e3', to: 'e2', kind: 'nonid', onDelete: 'setnull', fk: [{ child: 'a24', parent: 'a31' }] },
      { id: 'r4', from: 'e4', to: 'e2', kind: 'nonid', onDelete: 'restrict', fk: [{ child: 'a25', parent: 'a41' }] },
      { id: 'r5', from: 'e5', to: 'e1', kind: 'nonid', onDelete: 'cascade', fk: [], del: { at: '2026-12-01', by: 'u1', grp: 'g1' } },
    ],
    extra: {
      attrs: {
        a13: { def: '0' },
        a33: { def: "'01'", s: 'ex', exReason: '레거시 등급 코드' },
        a23: { s: 'comb' },
      },
      relations: { r4: { noFk: '다른 영역 마스터 — 연계로 관리' } },
      entities: { e3: { uks: [['a34']] } },
    },
  };
}

/** ALTER 비교 확정본(v2) — CUSTOMER는 CUST_M에서 이름 변경 · 컬럼 CUST_NAME → CUST_NM · GRADE_CD C(1) 기본값 '1' · EMAIL 없음,
 *  ORD는 그대로(변경 없음), ORD_ITEM은 같은 물리명 · 다른 id(재추가) + 컬럼 CUST_ID도 다른 id(재추가) */
export function base(): MutModel {
  const m = model();
  const [e1, e2, e3] = m.entities;
  return {
    entities: [
      e1!,
      { ...e2!, id: 'e2old', attrs: e2!.attrs.map((a) => (a.id === 'a24' ? { ...a, id: 'a24old' } : a)) },
      {
        ...e3!, phys: 'CUST_M',
        attrs: e3!.attrs.filter((a) => a.id !== 'a34').map((a) => (a.id === 'a32' ? { ...a, phys: 'CUST_NAME' } : a.id === 'a33' ? { ...a, len: 1 } : a)),
      },
      m.entities[3]!,
    ],
    relations: m.relations.slice(0, 4),
    extra: { attrs: { a13: { def: '0' }, a33: { def: "'1'" } } },
  };
}

export const HEADER = {
  system: 'ERP 시스템', area: '주문관리', badge: 'v3 확정본',
  provenance: { kind: 'confirmed' as const, ver: 3, docId: 'AP-2026-0012', snapshotHash: 'sha256:9f2c41d0' },
  baseVer: 2,
};

export function input(dbms: Dbms, o: Partial<DdlInput> = {}): DdlInput {
  return {
    model: model(), dbms, schema: 'ERP', types: DEFAULT_LOGICAL_TYPES, naming: DEFAULT_NAMING_TEMPLATE,
    opts: { preset: 'create', comments: true, fk: true, scope: 'area' }, header: HEADER, ...o,
  };
}
