// T-P5-105 — 모델 트리 메뉴: ‘다른 영역으로 옮기기…’ 열림(준비 중 문구 없음) · 다른 영역 엔터티 ‘지금 영역(<영역>)에 참조 추가’(목업 app.js 3356 ~ 3385 · BH-model-415)
import { describe, expect, it } from 'vitest';
import type { EntitySnap } from '@neodb/model-doc';
import { hereWhy, menuOf, treeRows, type HereRef } from '../src/shell/objTreeRows';
import type { TreeData } from '../src/shell/treeCmdBus';

const ent = (id: string, name: string, o: Partial<EntitySnap> = {}): EntitySnap => ({ id, name, phys: name.toUpperCase(), desc: '', ref: null, imp: null, attrs: [], ...o });
const data = (o: Partial<TreeData> = {}): TreeData => ({
  area: 'src', areaName: '영업', entities: [ent('cust', '고객'), ent('r9', '부서', { ref: { area: 'x', id: 'dept', ver: 1 } as never })], rels: [],
  views: [{ id: 'all', name: '전체', count: 2 }], viewId: 'all', inView: new Set(['cust', 'r9']), selected: null, editWhy: null, user: 'u', system: 'ERP', ...o,
});
const HERE: HereRef = { area: 'here', name: '주문', editWhy: null, refs: [] };
const menu = (d: TreeData, key: string, here: HereRef | null = HERE) => menuOf(d, treeRows(d, new Set(), { q: '', flt: { kind: '', st: '' } as never, areaHit: false }).find((r) => r.key === key)!, { onPage: false, here });

describe('트리 메뉴 — 옮기기 · 참조 추가', () => {
  it('[BH-model-419] ‘다른 영역으로 옮기기…’는 편집할 수 있으면 흐리지 않는다 · 편집 역할이 없으면 숨김', () => {
    const d = data();
    const m = menu(d, 'e:cust', null).find((x) => x.id === 'moveto')!;
    expect(m).toMatchObject({ label: '다른 영역으로 옮기기…', why: null });
    expect(menu(data({ editWhy: 'hidden' }), 'e:cust', null).some((x) => x.id === 'moveto')).toBe(false);
    expect(menu(data({ editWhy: '확정본은 조회 전용입니다' }), 'e:cust', null).find((x) => x.id === 'moveto')!.why).toBe('확정본은 조회 전용입니다');
  });
  it('[BH-model-415] 다른 영역 실체 엔터티 = 맨 앞 ‘지금 영역(<영역>)에 참조 추가’ · 참조 사본 · 같은 영역에는 없음', () => {
    const d = data();
    expect(menu(d, 'e:cust')[0]).toMatchObject({ id: 'addref', label: '지금 영역(주문)에 참조 추가', why: null });
    expect(menu(d, 'e:cust', null).some((x) => x.id === 'addref')).toBe(false);
    const refRow = treeRows(d, new Set(), { q: '', flt: { kind: '', st: '' } as never, areaHit: false }).find((r) => r.kind === 'entity' && r.e.id === 'r9');
    if (refRow) expect(menuOf(d, refRow, { here: HERE }).some((x) => x.id === 'addref')).toBe(false);
  });
  it('[BH-model-415] 흐리게 + 이유 — 권한 없음 · 조회 전용 · 이미 참조', () => {
    expect(hereWhy({ ...HERE, editWhy: 'hidden' }, 'src', 'cust')).toBe('지금 영역을 편집할 권한이 없습니다');
    expect(hereWhy({ ...HERE, editWhy: '확정본' }, 'src', 'cust')).toBe('주문이 조회 전용이라 참조를 더할 수 없습니다');
    expect(hereWhy({ ...HERE, refs: [{ area: 'src', id: 'cust' }] }, 'src', 'cust')).toBe('이미 지금 영역에서 참조하고 있습니다');
    expect(hereWhy(HERE, 'src', 'cust')).toBeNull();
    expect(menu(data(), 'e:cust', { ...HERE, refs: [{ area: 'src', id: 'cust' }] })[0]!.why).toBe('이미 지금 영역에서 참조하고 있습니다');
  });
  it('[BH-model-415] TP5105-07 원본에 확정본이 없으면 흐리게 + ‘<원본>에는 아직 확정본이 없어 …’(메뉴를 열 때 원본 확정 여부 반영)', () => {
    const NOBASE = '영업에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다';
    expect(hereWhy(HERE, 'src', 'cust', false, '영업')).toBe(NOBASE);
    expect(hereWhy(HERE, 'src', 'cust', true, '영업')).toBeNull();
    const rows = treeRows(data(), new Set(), { q: '', flt: { kind: '', st: '' } as never, areaHit: false });
    const row = rows.find((r) => r.key === 'e:cust')!;
    expect(menuOf(data(), row, { here: HERE, srcConfirmed: false })[0]).toMatchObject({ id: 'addref', why: NOBASE });
    expect(menuOf(data(), row, { here: HERE, srcConfirmed: true })[0]).toMatchObject({ id: 'addref', why: null });
  });
});
