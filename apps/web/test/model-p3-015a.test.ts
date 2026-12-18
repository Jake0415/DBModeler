// T-P3-015a — 물리에 반영 · 완전히 지우기 · 연결 끊김 · 역할 변경 · 표준 표시 칸 · 같은 속성 id 신선도(순수 함수)
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { createDoc, deleteEntity, entitiesMap, fromSnapshot, liveItems, transactAtomic, type AttrSnap, type EntitySnap, type LiveItems } from '@neodb/model-doc';
import { trashItemKey } from '@neodb/domain';
import type { ApiClient } from '@neodb/api-client';
import { lockToast, runtimeBlock } from '../src/pages/model/modelRules';
import { createDocView } from '../src/pages/model/docView';
import { trackStd } from '../src/pages/model/grid/gridModel';
import { compOf } from '../src/pages/model/CompBar';
import { modelCheck } from '../src/pages/model-confirm/modelCheckPort';
import { buttonView, holdReason } from '../src/pages/model-confirm/confirmRules';
import { saveStateOf } from '../src/pages/model-confirm/host';
import { overlayDoc } from '../src/pages/model-confirm/stdJudgePort';
import { toFlow, type EntityNodeData, type RelEdgeData } from '../src/pages/model/canvas/toFlow';
import { purgeResultOf, purgeTrash, purgeKeys } from '../src/pages/model/trash/purge';
import { delGroups } from '../src/pages/model/trash/groups';
import { adoptSeq, autoTake, canStartBasis, ghostPlace, loadPhysBasis, pendingText, physItems, reflectPhys, syncListOf } from '../src/pages/model/phys/physSync';
import { sampleSnapshot } from './modelFixtures';

const attr = (id: string, name: string, p: Partial<AttrSnap> = {}): AttrSnap => ({ id, name, phys: name.toUpperCase(), type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...p });
const ent = (id: string, name: string, attrs: AttrSnap[], p: Partial<EntitySnap> = {}): EntitySnap => ({ id, name, phys: `T_${id}`, desc: '', ref: null, imp: null, attrs, ...p });
const rel = (id: string, from: string, to: string) => ({ id, from, to, kind: 'nonid' as const, name: '갖다', card: '0n', opt: 'may', onDelete: 'none', imp: null, fk: [] });
const items = (entities: EntitySnap[], relations: LiveItems['relations'] = []): LiveItems => ({ entities, relations, views: [], memos: [] });
const BASE = { entities: [ent('e1', '계약', [attr('a1', 'no', { pk: true }), attr('a2', 'amt', { len: 15 }), attr('a3', 'memo')]), ent('e2', '옛것', [attr('b1', 'x')])], relations: [rel('r1', 'e1', 'e2')] };
/** 논리: a2 길이 바꿈 · a3 지움 · a4 추가 · e2와 관계 지움 · e3 추가 */
const NOW = items([ent('e1', '계약', [attr('a1', 'no', { pk: true, desc: '새 설명' }), attr('a2', 'amt', { len: 20 }), attr('a4', 'day')]), ent('e3', '새것', [attr('c1', 'y')])]);

describe('역할 변경(BH-model-427 · F-804)', () => {
  it('role-changed 잠금 문구 = 목업 app.js 2501(새로고침 요청) · 미저장 편집은 보관 문구', () => {
    expect(runtimeBlock({ state: 'show' } as never, { reason: 'role-changed' as never })).toBe('다른 탭에서 계정 · 역할이 바뀌었습니다 — 새로고침한 뒤 다시 하세요');
    expect(lockToast({ reason: 'role-changed' as never }, 1, true)).toContain('다른 탭에서 계정 · 역할이 바뀌었습니다');
    expect(lockToast({ reason: 'role-changed' as never }, 1, true)).toContain('복구 사본으로 보관했습니다');
  });
});

describe('물리 기준(BH-model-500 · 501 · 508)', () => {
  it('논리 변경 대기 목록 · 띠 글 — 기준이 없으면 0건', () => {
    expect(syncListOf(NOW, null)).toEqual([]);
    const l = syncListOf(NOW, BASE);
    expect(l.map((d) => `${d.op} ${d.kind}:${d.e}:${d.ai ?? ''}`).sort()).toEqual(expect.arrayContaining(['chg A:e1:a2', 'del E:e2:', 'add E:e3:']));
    const n = (k: string) => l.filter((d) => d.kind === k).length;
    expect(pendingText(l)).toEqual([`논리 변경 ${l.length}건 대기`, ` — 물리에 자동 반영하지 않습니다(엔터티 ${n('E')} · 속성 ${n('A')} · 관계 ${n('R')}). 반영 전에는 확정 신청이 막힙니다.`]);
    expect(pendingText(l.filter((d) => d.kind === 'E'))[1]).toContain('(엔터티 2)');
  });
  it('물리 보기 = 반영 전 값(바뀐 컬럼) · 지운 컬럼은 남김(ghost) · 추가한 컬럼 · 엔터티는 없음 · 설명은 지금 값', () => {
    const p = physItems(NOW, BASE);
    expect(p.items.entities.map((e) => e.id)).toEqual(['e1']);
    const e = p.items.entities[0]!;
    expect(e.attrs.map((a) => [a.id, a.len])).toEqual([['a1', 10], ['a2', 15], ['a3', 10]]);
    expect(e.attrs[0]!.desc).toBe('새 설명');
    expect([...p.ghostAttrs.get('e1')!]).toEqual(['a3']);
    expect([...p.pendAttrs.get('e1')!]).toEqual(['a2']);
    expect(p.ghostEnts.map((x) => x.id)).toEqual(['e2']);
    expect(p.ghostRels.map((x) => x.id)).toEqual(['r1']);
  });
  it('참조 엔터티는 지금 그대로 · 바뀐 것이 없으면 같은 엔터티 객체(다시 그리지 않음)', () => {
    const now = items([ent('e1', '계약', BASE.entities[0]!.attrs), ent('rf', '참조', [attr('z', 'z')], { ref: { area: 'x', id: 'y' } }), ent('e2', '옛것', BASE.entities[1]!.attrs)], BASE.relations);
    const p = physItems(now, BASE);
    expect(p.items.entities.map((e) => e.id)).toEqual(['e1', 'rf', 'e2']);
    expect(p.items.entities[0]).toBe(now.entities[0]);
    expect(p.ghostEnts).toEqual([]);
  });
  it('같은 속성 id를 쓰는 두 엔터티 — 바뀐 쪽만 대기', () => {
    const b = { entities: [ent('p', 'P', [attr('s', 'q')]), ent('q', 'Q', [attr('s', 'q')])], relations: [] };
    const p = physItems(items([ent('p', 'P', [attr('s', 'q')]), ent('q', 'Q', [attr('s', 'q', { len: 99 })])]), b);
    expect(p.pendAttrs.get('p')).toBeUndefined();
    expect([...p.pendAttrs.get('q')!]).toEqual(['s']);
  });
  it('지운 엔터티의 자리 — 물리 · 전체 보기는 늘(없으면 60,60), 사용자 보기는 놓여 있던 것만', () => {
    const d = createDoc({ systemCode: 'S', area: 'a', ver: 1 });
    const put = (v: string, id: string, x: number) => d.transact(() => {
      const vs = d.getMap('views') as Y.Map<Y.Map<unknown>>;
      let m = vs.get(v);
      if (!m) vs.set(v, (m = new Y.Map()));
      const pos = (m.get('pos') as Y.Map<unknown> | undefined) ?? new Y.Map<unknown>();
      if (!m.get('pos')) m.set('pos', pos);
      pos.set(id, { x, y: 5 });
    });
    put('all', 'e2', 70);
    put('v1', 'e9', 1);
    expect(ghostPlace(d, 'phys', 'e2')).toEqual({ x: 70, y: 5 });
    expect(ghostPlace(d, 'all', 'nope')).toEqual({ x: 60, y: 60 });
    expect(ghostPlace(d, 'v1', 'e2')).toBeNull();
    expect(ghostPlace(d, 'v1', 'e9')).toEqual({ x: 1, y: 5 });
  });
  it('캔버스 — 바뀐 컬럼 pend · 지운 컬럼 ghost · 삭제 대기 상자와 관계선', () => {
    const p = physItems(NOW, BASE);
    const f = toFlow(p.items, { viewId: 'phys', layout: 'P', selected: null, editing: new Map(), phys: { ...p, place: () => ({ x: 8, y: 16 }) } });
    const d = f.nodes.find((n) => n.id === 'e1')!.data as EntityNodeData;
    expect(d.pend).toBe('a2');
    expect(d.ghost).toBe('a3');
    const g = f.nodes.find((n) => n.id === 'ghost:e2')!;
    expect(g.type).toBe('ghost');
    expect(g.position).toEqual({ x: 8, y: 16 });
    const e = f.edges.find((x) => x.id === 'ghost:r1')!;
    expect([e.source, e.target, (e.data as RelEdgeData).ghost]).toEqual(['e1', 'ghost:e2', true]);
  });
  it('모델 검증 sync 묶음 = 편집 중 경고 · 확정 신청 보류 이유(525 · 501)', () => {
    const list = modelCheck({ areaId: 'a', ver: 1, items: NOW, phys: BASE })!.filter((x) => x.grp === 'sync');
    expect(list.length).toBe(syncListOf(NOW, BASE).length);
    expect(list.every((x) => x.lvl === 'warn' && x.msg.endsWith('물리에 반영 대기'))).toBe(true);
    const st = { unsaved: 0, pending: 0, save: { kind: 'ok' }, conn: 'online', ackSeq: 3, kept: false } as never;
    expect(holdReason(saveStateOf(st, 2))).toBe('물리에 반영하지 않은 논리 변경 2건이 있습니다 — [물리에 반영] 뒤 신청하세요(신청 때 막음)');
    expect(holdReason(saveStateOf(st))).toBeNull();
  });

  const api = (fn: (id: string, o: unknown) => unknown) => ({ call: vi.fn(async (id: string, o: unknown) => fn(id, o)) }) as unknown as ApiClient & { call: ReturnType<typeof vi.fn> };
  it('[물리에 반영] 호출 — expectHash · undoTo는 실행 취소 때만(null 포함)', async () => {
    const a = api(() => ({ ok: true, status: 200, data: { seq: 4, basis: { n: 1, hash: 'h1', at: '', by: 'u' }, same: false } }));
    expect(await reflectPhys(a, 'a1', 2, null)).toEqual({ ok: true, hash: 'h1', seq: 4, same: false });
    expect(a.call).toHaveBeenLastCalledWith('modelVersionsReflectPhys', { path: { areaId: 'a1', ver: 2 }, body: { expectHash: null } });
    await reflectPhys(a, 'a1', 2, 'h1', null);
    expect(a.call).toHaveBeenLastCalledWith('modelVersionsReflectPhys', { path: { areaId: 'a1', ver: 2 }, body: { expectHash: 'h1', undoTo: null } });
  });
  it('[TP315A-02] 반영 순번 채택 — 내가 쓴 바로 다음 순번만. 쓰기가 없던 응답(same)의 순번은 남의 저장이므로 쓰지 않는다', () => {
    const ok = (seq: number, same: boolean) => ({ ok: true as const, hash: 'h', seq, same });
    expect(adoptSeq(ok(4, false), 3)).toBe(4);
    expect(adoptSeq(ok(4, true), 3)).toBeNull();
    expect(adoptSeq(ok(5, false), 3)).toBeNull();
    expect(adoptSeq({ ok: false, text: null }, 3)).toBeNull();
  });
  it('[물리에 반영] 실패 — 기준이 바뀜 · 그 밖 · 행위자 거절(조용히)', async () => {
    const fail = (status: number, code: string, detail?: unknown, message = '하지 않았습니다. 결재 중입니다. 회수한 뒤 다시 하세요') => api(() => ({ ok: false, status, error: { code, message, detail } }));
    expect(await reflectPhys(fail(409, 'CONFLICT_STALE_REVISION', { reason: 'basis_changed' }), 'a1', 2, null)).toMatchObject({ ok: false, text: expect.stringContaining('그사이') });
    expect(await reflectPhys(fail(409, 'LOCK_HELD'), 'a1', 2, null)).toMatchObject({ ok: false, text: expect.stringContaining('결재 중입니다') });
    expect(await reflectPhys(fail(409, 'SESSION_ACTOR_MISMATCH', { reason: 'mismatch' }), 'a1', 2, null)).toEqual({ ok: false, text: null });
  });
  it('기준 읽기 — 문서의 해시와 같은 본문만 쓴다', async () => {
    const a = api(() => ({ ok: true, status: 200, data: { basis: { n: 1, hash: 'h1', at: '', by: 'u' }, model: BASE } }));
    expect(await loadPhysBasis(a, 'a1', 1, 'h1')).toMatchObject({ entities: [{ id: 'e1' }, { id: 'e2' }] });
    await expect(loadPhysBasis(a, 'a1', 1, 'h2')).rejects.toThrow();
  });
  it('처음 기준(목업 2764) — 편집할 수 있는 작업 중 버전 · 저장 끝남 · 내용 있음 · 기준 없음일 때만', () => {
    const ok = { editable: true, work: 'doing' as string | null, hash: null as string | null, ents: 2, online: true, waiting: false };
    expect(canStartBasis(ok)).toBe(true);
    // 가져온 직후(작성 기록 없음 — 첫 저장 전)도 기준을 잡는다(목업 2924 ‘물리 모델 없이 연 사본은 동기화된 상태로 시작’ · TP6R03-01)
    expect(canStartBasis({ ...ok, work: null })).toBe(true);
    for (const x of [{ editable: false }, { work: 'done' }, { hash: 'h' }, { ents: 0 }, { online: false }, { waiting: true }]) expect(canStartBasis({ ...ok, ...x })).toBe(false);
  });
  it('물리 · 통합에서 한 내 편집은 기준도 함께 옮긴다(목업 686) — 이미 대기가 있었거나 남의 편집이 섞이면 아님', () => {
    let t = autoTake.start();
    t = autoTake.edit(t, { local: true, layout: 'P', pending: 0 });
    expect(t.take).toBe(true);
    expect(autoTake.edit(t, { local: true, layout: 'P', pending: 1 }).take).toBe(true);
    expect(autoTake.edit(t, { local: false, layout: 'P', pending: 1 }).take).toBe(false);
    expect(autoTake.edit(t, { local: true, layout: 'L', pending: 1 }).take).toBe(false);
    expect(autoTake.edit(autoTake.start(), { local: true, layout: 'L', pending: 0 }).take).toBe(false);
    expect(autoTake.edit(autoTake.start(), { local: true, layout: 'A', pending: 2 }).take).toBe(false);
  });
});

describe('완전히 지우기(BH-model-516)', () => {
  const doc = () => {
    const d = fromSnapshot(sampleSnapshot());
    transactAtomic(d, () => deleteEntity(d, 'e-prod', { by: 'tmod', grp: 'gx' }));
    return d;
  };
  it('항목 키 = domain trashItemKey 전부', () => {
    const g = delGroups(doc(), { me: 'tmod' })[0]!;
    expect(purgeKeys(g)).toEqual(g.items.map((i) => trashItemKey(i)));
    expect(purgeKeys(g)).toContain('E:e-prod');
  });
  it('결과 갈래 — 지움 · 바뀜 · 없어짐 · 잠김 · 결과 모름 · 행위자 거절', async () => {
    const r = (status: number, code: string, detail?: unknown) => purgeResultOf({ ok: false, status, error: { code, message: '물리에 반영하지 않았습니다. 결재 중입니다. 회수한 뒤 다시 하세요', detail } } as never);
    expect(purgeResultOf({ ok: true, status: 200, data: {} } as never)).toEqual({ kind: 'done' });
    expect(r(409, 'CONFLICT_STALE_REVISION', { reason: 'changed', group: { grp: 'g' } })).toEqual({ kind: 'changed', group: { grp: 'g' } });
    expect(r(409, 'CONFLICT_STALE_REVISION', { reason: 'gone', group: null })).toEqual({ kind: 'gone' });
    // [F-1160] 서버가 판정한 저장 순번(detail.seq)을 넘긴다 — 정수가 아니면 없는 것으로
    expect(r(409, 'CONFLICT_STALE_REVISION', { reason: 'changed', group: { grp: 'g' }, seq: 7 })).toEqual({ kind: 'changed', group: { grp: 'g' }, seq: 7 });
    expect(r(409, 'CONFLICT_STALE_REVISION', { reason: 'changed', group: { grp: 'g' }, seq: '7' })).toEqual({ kind: 'changed', group: { grp: 'g' } });
    expect(r(409, 'LOCK_HELD')).toMatchObject({ kind: 'fail', text: expect.stringContaining('결재 중입니다') });
    expect(r(503, 'SERVER_UNAVAILABLE')).toMatchObject({ kind: 'fail' });
    expect(r(409, 'SESSION_ACTOR_MISMATCH', { reason: 'missing' })).toEqual({ kind: 'actor' });
    const call = vi.fn(async () => ({ ok: true, status: 200, data: {} }));
    await purgeTrash({ call } as unknown as ApiClient, { areaId: 'a1', ver: 2, grp: 'gx', itemKeys: ['E:e'], key: 'k1' });
    expect(call).toHaveBeenCalledWith('modelVersionsPurgeTrash', { path: { areaId: 'a1', ver: 2 }, body: { grp: 'gx', itemKeys: ['E:e'] }, headers: { 'Idempotency-Key': 'k1' } });
  });
});

describe('연결 끊김(BH-model-536 · 537 · F-809)', () => {
  const it1 = items([ent('e1', '계약', [attr('a1', '지운용어', { s: 'ok', term: 't1', phys: 'DEL_NM' }), attr('a2', '산용어', { s: 'ok', term: 't2', phys: 'LIV_NM' }), attr('a3', '지운용어', { s: 'ex', exReason: '이유' })])]);
  it('작업 버전은 삭제된 용어를 미준수로 센다 · 안 주면 그대로', () => {
    expect(compOf(it1, 'Oracle', undefined, new Set(['지운용어'])).bad).toBe(compOf(it1, 'Oracle').bad + 1);
  });
  it('노드 — 표준(ok)이면서 삭제된 용어인 속성만 · 확정 · 제출 사본은 locked', () => {
    const of = (locked: boolean) => toFlow(it1, { viewId: 'all', layout: 'L', selected: null, editing: new Map(), gone: { terms: new Set(['지운용어']), locked } }).nodes[0]!.data as EntityNodeData;
    expect(of(false)).toMatchObject({ gone: 'a1', goneLocked: false });
    expect(of(true)).toMatchObject({ gone: 'a1', goneLocked: true });
  });
});

describe('F-703 · F-778', () => {
  it('[F-703] 화면 값 = model-doc 읽기(생성 순번 · 분류 · 서명까지)', () => {
    const d = fromSnapshot(sampleSnapshot());
    d.transact(() => (entitiesMap(d).get('e-prod') as Y.Map<unknown>).set('seq', 7));
    const v = createDocView(d);
    const by = (l: readonly EntitySnap[]) => l.find((e) => e.id === 'e-prod');
    expect(by(v.get().entities)).toEqual(by(liveItems(d).entities));
    expect((by(v.get().entities) as { seq?: number }).seq).toBe(7);
    v.destroy();
  });
  it('[F-778] 두 엔터티가 같은 속성 id — 둘째 행만 고치면 첫 행의 서버 판정을 기다리지 않는다', () => {
    const two = (s1: string, s2: string) => items([ent('p', 'P', [attr('s', 'q', { s: s1 as never })]), ent('q', 'Q', [attr('s', 'q', { s: s2 as never })])]);
    const jd = { byId: new Map([['s', 'ok']]), src: 1, no: 1 };
    const inp = (localNo: number) => ({ save: { seq: 1, waiting: true }, jd, fetchNo: 1, localNo });
    const m0 = trackStd(null, two('ok', 'ok'), inp(0));
    expect(trackStd(m0, two('ok', 'comb'), inp(1)).marks.size).toBe(0);
    expect(trackStd(m0, two('comb', 'ok'), inp(1)).marks.size).toBe(1);
  });
});

describe('확정 신청 — 물리 반영 순번 · 물리 대기 · 삭제된 용어', () => {
  const st = { unsaved: 0, pending: 0, save: { kind: 'ok' }, conn: 'online', ackSeq: 3, kept: false } as never;
  it('내가 부른 물리 반영의 순번을 확인된 순번으로(expectedSeq) — 작으면 ACK 그대로', () => {
    expect(saveStateOf(st, 0, 4).serverSeq).toBe(4);
    expect(saveStateOf(st, 0, 2).serverSeq).toBe(3);
  });
  it('[BH-model-525] 물리 반영 대기는 버튼을 흐리게 하지 않고 ‘신청 전 풀 것’에 더한다', () => {
    const v = buttonView({ access: { state: 'show' }, demo: false, entityCount: 2, save: saveStateOf(st, 1), flowbandPrimary: false, cur: { ver: 1, state: 'edit' } as never, view: { kind: 'work' }, reviewMine: null, block: 1 });
    expect(v).toMatchObject({ dim: null, action: 'check', ariaLabel: '확정 신청 — 신청 전 풀 것 2건(물리 반영 대기 1건 포함), 모델 검증 열기' });
  });
  it('[BH-model-536] 검증 판정 — 표준 속성의 용어가 삭제됐으면 투영과 상관없이 연결 끊김(예외는 예외 그대로)', () => {
    const m = items([ent('e1', '계약', [attr('a1', '지운용어', { s: 'ok' }), attr('a2', '지운용어', { s: 'ex', exReason: '이유' }), attr('a3', '산용어', { s: 'ok' })])]);
    const j = overlayDoc({ attrs: { a1: { s: 'ok' }, a3: { s: 'ok' } }, entities: {} }, m, new Set(['지운용어'])).byEnt!.e1!;
    expect(j).toMatchObject({ a1: { s: 'ok', gone: true }, a2: { s: 'ex' }, a3: { s: 'ok' } });
    expect(j.a3!.gone).toBeUndefined();
  });
});
