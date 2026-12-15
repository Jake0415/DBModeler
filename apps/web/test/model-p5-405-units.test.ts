// T-P5-405 — 엔터티 분류 · 단계 · 유형(LG-R09) · 서브타입 표시 · 물리 변환 미리보기(LG-R08) · 모델 트리 서브타입 묶음(BH-_shell-089) 순수 함수.
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html entClsRows · w2Wire · openSubPrev(1226 ~ 1286) · nodeHTML subL/subP(620 ~ 622) ·
// assets/w2.js(W2_CLS · w2ClsName · w2SubSplit) · assets/app.js drawTree 3124 ~ 3125(‘서브타입’ 묶음), 동작 목록 BH-model-179 · 297 · 298 · 539 ~ 547 · BH-_shell-089.
import { describe, expect, it } from 'vitest';
import type { AttrSnap, EntitySnap, RelationSnap } from '@neodb/model-doc';
import {
  attrTypeText,
  classToast,
  clsName,
  clsOptions,
  levelName,
  levelToast,
  stratGoWhy,
  stratLine,
  stratToast,
  subtypeKey,
  subtypeOfKey,
  subtypePhysCap,
  subtypePreview,
  subtypeView,
  sysExcluded,
  typeName,
  typeToast,
} from '../src/pages/model/panel/entityW2';
import { ariaOf, treeRows } from '../src/shell/objTreeRows';
import type { TreeData } from '../src/shell/treeCmdBus';

const at = (id: string, name: string, phys: string, o: Partial<AttrSnap> = {}): AttrSnap =>
  ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', ...o }) as AttrSnap;
const ent = (id: string, name: string, phys: string, attrs: AttrSnap[] = [], o: Partial<EntitySnap> = {}): EntitySnap => ({ id, name, phys, desc: '', ref: null, imp: null, attrs, ...o });

// 산출물(슈퍼) — 구분 속성 산출물유형코드, 서브 = 문서 산출물 · 코드 산출물
const SUP = ent('s', '산출물기본', 'DLVRBL_M', [at('s1', '산출물번호', 'DLVRBL_NO', { pk: true, nn: true }), at('s2', '산출물유형코드', 'DLVRBL_TYPE_CD'), at('s3', '산출물명', 'DLVRBL_NM')], {
  sub: { kind: 'excl', disc: 's2', kids: ['d', 'c'] },
});
const DOC = ent('d', '문서산출물', 'DOC_DLVRBL_M', [at('d1', '산출물번호', 'DLVRBL_NO', { pk: true }), at('d2', '쪽수', 'PAGE_CNT', { type: 'N', len: 5 })]);
const COD = ent('c', '코드산출물', '', [at('c1', '산출물번호', 'DLVRBL_NO', { pk: true }), at('c2', '저장소주소', 'REPO_URL', { len: 200 })]);
const PRJ = ent('p', '프로젝트', 'PRJ_M', [at('p1', '프로젝트번호', 'PRJ_NO', { pk: true })]);
const ENTS = [SUP, DOC, COD, PRJ];
const REL: RelationSnap[] = [{ id: 'r1', from: 's', to: 'p', kind: 'nonid', fk: [] } as unknown as RelationSnap];

describe('분류 · 단계 · 유형(LG-R09)', () => {
  it('[BH-model-539][BH-model-543] 분류 이름 · 고르기 값 — 키(K) · 메인(M) · 행위(A), 옛 값은 ‘<값>(기존 값)’으로 남고 없으면 ‘없음’', () => {
    expect(clsName('K')).toBe('키(K)');
    expect(clsName('M')).toBe('메인(M)');
    expect(clsName('A')).toBe('행위(A)');
    expect(clsName('H')).toBe('H(기존 값)');
    expect(clsName('')).toBe('없음');
    expect(clsName(undefined)).toBe('없음');
    expect(clsOptions('M')).toEqual(['', 'K', 'M', 'A']);
    expect(clsOptions('H')).toEqual(['', 'K', 'M', 'A', 'H']);
  });
  it('[BH-model-539][BH-model-543] 단계 — 정하지 않았으면 분류가 정한 단계(키 · 메인 본질적, 행위 실용적), 둘 다 없으면 빈 값 · 유형 기본 ‘일반’', () => {
    expect(levelName({ cls: 'K' })).toBe('본질적');
    expect(levelName({ cls: 'A' })).toBe('실용적');
    expect(levelName({ cls: 'A', lv: 'essential' })).toBe('본질적');
    expect(levelName({})).toBe('');
    expect(typeName({})).toBe('일반');
    expect(typeName({ ty: 'external' })).toBe('외부');
  });
  it('[BH-model-540] 분류 토스트 — 단계가 따라 바뀌면 연동 규칙 문구, 그대로면 앞부분만', () => {
    expect(classToast('A', 'practical')).toBe('분류를 ‘행위(A)’(으)로 바꿨습니다 — 단계를 ‘실용적’(으)로 맞췄습니다(연동 규칙)');
    expect(classToast('M', null)).toBe('분류를 ‘메인(M)’(으)로 바꿨습니다');
    expect(classToast('', null)).toBe('분류를 ‘없음’(으)로 바꿨습니다');
  });
  it('[BH-model-541] 단계 토스트 — 분류의 기본 단계와 다르면 덧붙임', () => {
    expect(levelToast({ cls: 'A', lv: 'essential' })).toBe('단계를 ‘본질적’(으)로 바꿨습니다 — 분류 ‘행위(A)’의 기본 단계(실용적)와 다릅니다');
    expect(levelToast({ cls: 'A', lv: 'practical' })).toBe('단계를 ‘실용적’(으)로 바꿨습니다');
    expect(levelToast({ cls: 'K' })).toBe('단계를 ‘정하지 않음’(으)로 바꿨습니다');
    expect(levelToast({ lv: 'practical' })).toBe('단계를 ‘실용적’(으)로 바꿨습니다');
  });
  it('[BH-model-542] 유형 토스트 · 시스템 컬럼 제외 — 설정의 제외할 테이블 유형에 들면 덧붙임', () => {
    expect(sysExcluded({ ty: 'external' }, ['external', 'virtual'])).toBe(true);
    expect(sysExcluded({}, ['external'])).toBe(false);
    expect(sysExcluded({ ty: 'external' }, undefined)).toBe(false);
    expect(typeToast('external', true)).toBe('유형을 ‘외부’(으)로 바꿨습니다 — 이 유형은 시스템 컬럼을 붙이지 않습니다(설정 › 시스템 컬럼 › 제외할 테이블 유형)');
    expect(typeToast('virtual', false)).toBe('유형을 ‘가상’(으)로 바꿨습니다');
  });
});

describe('서브타입 표시(LG-R08)', () => {
  it('[BH-model-179][BH-model-297] 종류 · 구분 · 하위 목록 · 물리 변환 — 배타 X, 포함 O, 전략 없으면 합침(기본)', () => {
    const v = subtypeView(SUP, ENTS)!;
    expect(v).toMatchObject({ mark: 'X', kind: '배타', disc: '산출물유형코드', discPhys: 'DLVRBL_TYPE_CD', kids: ['문서산출물', '코드산출물'], strat: 'one', stratName: '한 테이블로 합침' });
    expect(subtypeView({ ...SUP, sub: { kind: 'incl', disc: null, kids: [], phys: 'each' } }, ENTS)).toMatchObject({ mark: 'O', kind: '포함', disc: '', strat: 'each' });
    expect(subtypeView(DOC, ENTS)).toBeNull();
    expect(stratLine('one')).toBe('물리 변환: 한 테이블로 합침(기본)');
    expect(stratLine('split')).toBe('물리 변환: 서브타입별 테이블로 분할');
    expect(subtypePhysCap(v, 'P')).toBe('서브타입 → 한 테이블로 합침');
    expect(subtypePhysCap(v, 'A')).toBe('물리: 한 테이블로 합침');
    expect(subtypeOfKey(subtypeKey(v))).toEqual(v);
    expect(subtypeOfKey('')).toBeNull();
    expect(attrTypeText({ type: 'N', len: 10, scale: 2 })).toBe('N(10,2)');
    expect(attrTypeText({ type: null, len: null, scale: null })).toBe('');
  });
  it('[BH-model-298][BH-model-544] 미리보기 — 합침: 슈퍼 테이블 하나(서브 고유 칸 출처 · 널 허용)', () => {
    const p = subtypePreview(SUP, ENTS, REL, 'one');
    expect(p.tables.map((t) => t.phys)).toEqual(['DLVRBL_M']);
    expect(p.tables[0]!.cols.map((c) => [c.phys, c.key, c.from])).toEqual([
      ['DLVRBL_NO', 'PK', ''],
      ['DLVRBL_TYPE_CD', '', ''],
      ['DLVRBL_NM', '', ''],
      ['PAGE_CNT', '', '문서산출물 · 널 허용'],
      ['REPO_URL', '', '코드산출물 · 널 허용'],
    ]);
    expect(p.tables[0]!.cols[3]!.type).toBe('N(5)');
    expect(p.sum).toBe('테이블 1개 · 컬럼 5개 (시스템 컬럼 제외)');
    expect(p.warn).toBe('');
  });
  it('[BH-model-544][BH-model-545] 분할: 서브마다 테이블(슈퍼 칸 복사, 물리명 없으면 <기본명>_S<n><접미>) + 슈퍼가 부모인 관계 경고', () => {
    const p = subtypePreview(SUP, ENTS, REL, 'split');
    expect(p.tables.map((t) => t.phys)).toEqual(['DOC_DLVRBL_M', 'DLVRBL_S2_M']);
    expect(p.tables[0]!.cols.map((c) => c.from)).toEqual(['산출물기본', '산출물기본', '산출물기본', '문서산출물']);
    expect(p.warn).toBe('슈퍼타입이 부모인 관계 1개는 분할하면 FK를 둘 테이블이 하나로 정해지지 않습니다 — ‘슈퍼 · 서브 각각 테이블’을 검토하세요');
    expect(p.sum).toBe('테이블 2개 · 컬럼 8개 (시스템 컬럼 제외)');
  });
  it('[BH-model-544] 각각: 슈퍼 테이블 + 서브 테이블(슈퍼 PK를 PK · FK로)', () => {
    const p = subtypePreview(SUP, ENTS, REL, 'each');
    expect(p.tables.map((t) => t.phys)).toEqual(['DLVRBL_M', 'DOC_DLVRBL_M', 'DLVRBL_S2_M']);
    expect(p.tables[1]!.cols.map((c) => [c.phys, c.key, c.from])).toEqual([
      ['DLVRBL_NO', 'PK FK', '산출물기본'],
      ['PAGE_CNT', '', '문서산출물'],
    ]);
  });
  it('[BH-model-545] 합침인데 구분 속성이 없으면 경고만(테이블 없음 — 막지 않음)', () => {
    const p = subtypePreview({ ...SUP, sub: { kind: 'excl', disc: null, kids: ['d'] } }, ENTS, REL, 'one');
    expect(p.tables).toEqual([]);
    expect(p.warn).toBe('한 테이블로 합치려면 구분 속성이 필요합니다 — 슈퍼타입의 구분 속성을 고르세요');
    expect(subtypePreview(DOC, ENTS, REL, 'one')).toEqual({ tables: [], cols: 0, warn: '', sum: '' });
  });
  it('[BH-model-546][BH-model-547] 정하기 흐림 이유 · 토스트 — 막힌 이유가 먼저, 지금 전략이면 ‘지금 전략과 같습니다’', () => {
    expect(stratGoWhy(null, 'one', 'one')).toBe('지금 전략과 같습니다');
    expect(stratGoWhy(null, 'one', 'each')).toBeNull();
    expect(stratGoWhy('확정본은 고칠 수 없습니다', 'one', 'each')).toBe('확정본은 고칠 수 없습니다');
    expect(stratToast('산출물기본', 'each')).toBe('‘산출물기본’ 서브타입 물리 변환을 ‘슈퍼 · 서브 각각 테이블’(으)로 정했습니다 — 물리 보기 · DDL은 [물리에 반영] 때 이 전략으로 만듭니다');
  });
});

describe('모델 트리 서브타입 묶음(BH-_shell-089)', () => {
  const data = (o: Partial<TreeData> = {}): TreeData => ({
    area: 'a', areaName: '산출물', entities: ENTS, rels: [], views: [{ id: 'all', name: '전체', count: 4 }], viewId: 'all', inView: new Set(['s', 'd', 'c', 'p']),
    selected: null, editWhy: null, user: 'u', system: 'ERP', mode: 'L', ...o,
  }) as TreeData;
  const rowsOf = (d: TreeData, q = '') => treeRows(d, new Set(), { q, areaHit: false });
  it('[BH-_shell-089] 논리 · 통합 — 관계 다음 ‘서브타입 <n>’ 묶음, 행 = 슈퍼타입 이름 + ‘<종류> · <하위 수>’, 하위 이름은 툴팁', () => {
    const rs = rowsOf(data());
    const at = rs.findIndex((r) => r.key === 'bgrp');
    expect(rs[at]).toMatchObject({ kind: 'folder', label: '서브타입', count: '1', lv: 1 });
    expect(rs[at - 1]?.kind === 'rel' || rs[at - 1]?.key === 'rgrp').toBe(true);
    const row = rs[at + 1]!;
    expect(row).toMatchObject({ key: 's:s', kind: 'entity', lv: 2, open: false, sub: { kind: '배타', n: 2, kids: '문서산출물, 코드산출물' } });
    expect(ariaOf(row)).toBe('산출물기본 서브타입 배타');
    expect(rowsOf(data({ mode: 'A' } as Partial<TreeData>)).some((r) => r.key === 'bgrp')).toBe(true);
  });
  it('[BH-_shell-089] 물리 모드 · 서브타입이 없으면 묶음 없음 · 찾는 말에 맞는 슈퍼타입만', () => {
    expect(rowsOf(data({ mode: 'P' } as Partial<TreeData>)).some((r) => r.key === 'bgrp')).toBe(false);
    expect(rowsOf(data({ entities: [DOC, PRJ] })).some((r) => r.key === 'bgrp')).toBe(false);
    expect(rowsOf(data(), '산출물기본').some((r) => r.key === 's:s')).toBe(true);
    expect(rowsOf(data(), '프로젝트').some((r) => r.key === 'bgrp')).toBe(false);
  });
});
