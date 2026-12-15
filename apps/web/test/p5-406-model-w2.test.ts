// T-P5-406 모델 ② W2 판정 · 문구(w2More) — 목업 model.html nodeHTML 624 · 1404 · openUk · openSec · libState · openLib · openSyncPrev, 33-w2-mockup §3-1 · §3-2 · §3-3
import { describe, expect, it } from 'vitest';
import type { LibraryEntry } from '@neodb/domain';
import type { AttrSnap, EntitySnap } from '@neodb/model-doc';
import {
  LIB_NO_BASE,
  LIB_SAME,
  libAction,
  libRowOf,
  libStale,
  libStaleToast,
  libState,
  libUnregBlock,
  opCls,
  secWarn,
  syncGroups,
  syncTitle,
  sysColsView,
  sysSetOf,
  ukCands,
  ukToast,
  ukWhy,
} from '../src/pages/model/panel/w2More';

const at = (id: string, phys: string, o: Partial<AttrSnap> = {}): AttrSnap => ({ id, name: id, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', ...o }) as AttrSnap;
const ent = (o: Partial<EntitySnap> = {}): EntitySnap => ({ id: 'e1', name: '고객', phys: 'CUST_M', desc: '', ref: null, imp: null, attrs: [at('a1', 'CUST_NO', { pk: true }), at('a2', 'CUST_NM'), at('a3', 'REG_DT')], ...o }) as EntitySnap;
const SET = sysSetOf({ cols: [{ termId: 't1', term: '등록일시', name: 'REG_DT', type: 'DATE', req: true }, { termId: null, term: '수정일시', name: 'MDFCN_DT', type: 'DATE', req: false }], excl: ['external'], codeTableRegOnly: true });

describe('[PH-R05][BH-model-561] 시스템 컬럼 표시', () => {
  it('물리 · 통합: 세트에서 엔터티에 같은 물리명이 있는 컬럼은 빼고(엔터티가 이김) 노드 글', () => {
    const v = sysColsView(ent(), SET, 'P')!;
    expect(v.cols.map((c) => c.name)).toEqual(['MDFCN_DT']);
    expect(v.text).toBe('시스템 컬럼 1 · MDFCN_DT');
    expect(sysColsView(ent({ attrs: [] }), SET, 'A')!.text).toBe('시스템 컬럼 2 · REG_DT · MDFCN_DT');
  });
  it('논리 보기 · 참조 엔터티 · 설정을 못 읽음 = 없음', () => {
    expect(sysColsView(ent(), SET, 'L')).toBeNull();
    expect(sysColsView(ent({ ref: { area: 'x', id: 'y', ver: 1 } }), SET, 'P')).toBeNull();
    expect(sysColsView(ent(), null, 'P')).toBeNull();
  });
  it('제외할 테이블 유형에 든 엔터티 = ‘시스템 컬럼 제외 · 유형 <유형>’ + 행 없음', () => {
    expect(sysColsView(ent({ ty: 'external' }), SET, 'P')).toEqual({ cols: [], text: '시스템 컬럼 제외 · 유형 외부' });
    expect(sysColsView(ent({ ty: 'virtual', attrs: [] }), SET, 'P')!.cols).toHaveLength(2);
  });
  it('코드성 테이블(_R)은 등록 컬럼만', () => {
    expect(sysColsView(ent({ phys: 'CODE_R', attrs: [] }), SET, 'P')!.text).toBe('시스템 컬럼 1 · REG_DT');
  });
  it('설정 값 정리 — 모르는 제외 값은 버림', () => {
    expect(sysSetOf({ cols: [], excl: ['virtual', 'bogus'], codeTableRegOnly: false })!.excl).toEqual(['virtual']);
    expect(sysSetOf(undefined)).toBeNull();
  });
});

describe('[LG-R05][BH-model-553][BH-model-554] UK 묶기', () => {
  const e = ent({ uks: [['a2', 'a3']] });
  it('고른 컬럼 없음 · PK와 같음 · 같은 UK(순서 무관) — 목업 문구', () => {
    expect(ukWhy(e, [])).toBe('컬럼을 하나 이상 고르세요');
    expect(ukWhy(e, ['a1'])).toBe('PK와 같은 컬럼 묶음입니다 — UK로 따로 만들 필요가 없습니다');
    expect(ukWhy(e, ['a3', 'a2'])).toBe('이미 같은 UK(CUST_M_UK1)가 있습니다');
    expect(ukWhy(e, ['a2'])).toBeNull();
  });
  it('후보 = 물리명이 있는 속성 · 토스트', () => {
    expect(ukCands(ent({ attrs: [at('a1', 'X'), at('a2', '')] })).map((a) => a.id)).toEqual(['a1']);
    expect(ukToast('CUST_M_UK2', ['CUST_NM', 'REG_DT'])).toBe('UK CUST_M_UK2(CUST_NM, REG_DT)를 만들었습니다 · 이름은 명명 템플릿을 따릅니다');
  });
});

describe('[LG-R10][BH-model-556] 보안 경고 글', () => {
  it('고유식별 · 민감인데 암호화 없음이면 경고(막지 않음), 그 밖은 없음', () => {
    expect(secWarn('sensitive', 'none')).toBe('민감정보인데 암호화가 없음 — 모델 검증에서 경고합니다');
    expect(secWarn('unique', 'none')).toBe('고유식별정보인데 암호화가 없음 — 모델 검증에서 경고합니다');
    expect(secWarn('unique', 'two')).toBe('');
    expect(secWarn('general', 'none')).toBe('');
  });
});

describe('[PH-R02][BH-model-559] 반영 미리보기', () => {
  it('종류별 · 작업 이름 · 제목', () => {
    const g = syncGroups([
      { key: 'A:e1:a1', op: 'add', kind: 'A', e: 'e1', en: '고객', a: '고객명', ai: 'a1', msg: '속성 추가 — 물리에 반영 대기' },
      { key: 'E:e2', op: 'del', kind: 'E', e: 'e2', en: '주문', a: null, ai: null, msg: '엔터티 삭제' },
    ]);
    expect(g.map((x) => x.name)).toEqual(['엔터티(테이블)', '속성(컬럼)']);
    expect(g[1]!.rows[0]).toEqual({ op: '추가', en: '고객', a: '고객명', msg: '속성 추가' });
    expect(g[0]!.rows[0]).toEqual({ op: '삭제', en: '주문', msg: '엔터티 삭제' });
    expect(syncTitle(3)).toBe('물리에 반영 미리보기 — 논리 변경 3건');
    expect([opCls('삭제'), opCls('추가'), opCls('변경')]).toEqual([' b-danger', ' b-success', '']);
  });
});

describe('[RP-R03][BH-model-548] ~ [BH-model-552] 공통 엔터티 라이브러리', () => {
  const row = (o: Partial<LibraryEntry> = {}): LibraryEntry => ({ areaId: 'A', areaName: '원본', entityId: 'e1', name: '고객', phys: 'CUST_M', base: 2, reg: true, uses: [], stale: 0, ...o });
  it('엔터티 탭 상태 — 확정본 등록 · 확정 대기 · 해제 대기 · 안 됨', () => {
    expect(libState({ lib: true }, row())).toEqual({ head: '등록됨', badge: false, rest: ' — 다른 업무 영역이 v2 확정본에서 참조로 가져올 수 있습니다' });
    expect(libState({ lib: true }, undefined)).toEqual({ head: '등록됨', badge: true, rest: ' — 이 영역이 확정되면 다른 업무 영역이 참조로 가져올 수 있습니다' });
    expect(libState({}, row())).toEqual({ head: '등록 해제', badge: true, rest: ' — 이 영역이 확정될 때까지는 v2 확정본의 등록이 유지됩니다' });
    expect(libState({}, row({ reg: false }))).toEqual({ head: '등록 안 됨', badge: false, rest: '' });
    expect(libRowOf([row()], 'A', 'e1')).toBeTruthy();
    expect(libRowOf([row()], 'B', 'e1')).toBeUndefined();
  });
  it('[BH-model-549] 사용처가 있으면 해제 막음 문구', () => {
    expect(libUnregBlock(row({ uses: [{ areaId: 'B', areaName: 'b', ver: 1, stale: true }] }))).toBe('다른 업무 영역 1곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요');
    expect(libUnregBlock(row())).toBeNull();
  });
  it('[BH-model-551] 동작 칸 — 원본 · 참조 중 · 갱신 · 확정 대기 · 등록 해제됨 · 가져오기(흐림 이유)', () => {
    const E = [ent({ id: 'x', phys: 'OTHER' })];
    expect(libAction(row(), 'A', E, null, false)).toEqual({ k: 'own', pending: false });
    expect(libAction(row({ pending: true, reg: false }), 'A', E, null, false)).toEqual({ k: 'own', pending: true });
    const refE = [ent({ id: 'r1', ref: { area: 'A', id: 'e1', ver: 1 } })];
    expect(libAction(row(), 'B', refE, null, false)).toEqual({ k: 'refresh', to: 2, eid: 'r1', why: null });
    expect(libAction(row(), 'B', refE, null, true)).toEqual({ k: 'using' });
    expect(libAction(row({ base: 1 }), 'B', refE, null, false)).toEqual({ k: 'using' });
    expect(libAction(row({ pending: true, reg: false, base: 0 }), 'B', E, null, false)).toEqual({ k: 'pending' });
    expect(libAction(row({ reg: false }), 'B', E, null, false)).toEqual({ k: 'cannot' });
    expect(libAction(row(), 'B', E, null, true)).toEqual({ k: 'none' });
    expect(libAction(row(), 'B', E, null, false)).toEqual({ k: 'import', why: null });
    expect(libAction(row(), 'B', E, '담당 시스템이 아니라 편집할 수 없습니다', false)).toEqual({ k: 'import', why: '담당 시스템이 아니라 편집할 수 없습니다' });
    expect(libAction(row(), 'B', [ent({ id: 'z', phys: 'CUST_M' })], null, false)).toEqual({ k: 'import', why: LIB_SAME });
    expect(libAction(row({ reg: true, base: 0 }), 'B', E, null, false)).toEqual({ k: 'import', why: LIB_NO_BASE });
  });
  it('[BH-model-551] 공통 묶음 행(common · base 0 · reg) — 확정본 없음으로 막지 않고 가져올 수 있다(TP5406-02 화면 몫)', () => {
    const E = [ent({ id: 'x', phys: 'OTHER' })];
    const c = row({ areaId: '_common', areaName: '공통 영역', entityId: 'dept', name: '부서기본', phys: 'DEPT_B', base: 0, reg: true, common: true });
    expect(libAction(c, 'B', E, null, false)).toEqual({ k: 'import', why: null });
    expect(libAction(c, 'B', E, '담당 시스템이 아니라 편집할 수 없습니다', false)).toEqual({ k: 'import', why: '담당 시스템이 아니라 편집할 수 없습니다' });
    expect(libAction(c, 'B', [ent({ id: 'z', phys: 'DEPT_B' })], null, false)).toEqual({ k: 'import', why: LIB_SAME });
    expect(libAction(c, 'B', [ent({ id: 'r', ref: { area: '_common', id: 'dept', ver: 0 } })], null, false)).toEqual({ k: 'using' });
    expect(libStale([c], [ent({ id: 'r', ref: { area: '_common', id: 'dept' } })])).toEqual([]);
  });
  it('[BH-model-552] 원본 새 확정본이 있는 참조 · 토스트', () => {
    const E = [ent({ id: 'r1', name: '고객', ref: { area: 'A', id: 'e1', ver: 1 } }), ent({ id: 'r2', name: '상품', ref: { area: 'A', id: 'e9', ver: 3 } })];
    expect(libStale([row()], E).map((x) => x.id)).toEqual(['r1']);
    expect(libStale(undefined, E)).toEqual([]);
    expect(libStaleToast(['고객'])).toBe('공통 엔터티 1개(고객)의 원본에 새 확정본이 있습니다 — 갱신하면 속성이 새 확정본으로 바뀝니다');
  });
});
