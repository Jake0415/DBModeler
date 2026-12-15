// T-P5-403 수정 1 — 리뷰 1 막는 실패(model-doc 몫):
// TP5403-01 일반 편집의 lib 변경 거부(lib-modified) · TP5403-03 참조 사본 칸 = 확정본 엔터티 전체(한 목록으로 읽기 · 복사 · 대조) ·
// TP5403-04 참조 갱신 실행 취소(옛 판)를 쓰기 검증이 받음 · TP5403-07 영역 이동 뒤 sub.kids · disc를 대상 id로.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { AttrSecurity } from '@neodb/domain';
import {
  REF_COPY_ATTR_KEYS, REF_COPY_ENTITY_KEYS, addEntity, attrsOf, createDoc, deleteEntity, entitiesMap, importRefCopies, liveItems, moveInEntity, moveOutEntity,
  newIssuesSince, refContentPrint, refCopyContent, refSourceFromSnapshot, refreshRefCopies, refreshRefCopy, relationsMap, setEntityLib, setEntitySubtype,
  structureBaseline, toSnapshot, validateUpdate,
  type RefSource, type RefSourceEntity,
} from '../src/index.js';

const AREA = 'area-1', SRC = 'area-src';
const SEC: AttrSecurity = { kind: 'unique', enc: 'two', basis: '개인정보 보호법 24조', why: '주민번호를 담음' };

/** peer에서 fn 한 갱신 → doc 기준 쓰기 검증 */
function judge(doc: Y.Doc, fn: (peer: Y.Doc) => void, opts?: Parameters<typeof validateUpdate>[2]) {
  const peer = new Y.Doc();
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
  const sv = Y.encodeStateVector(peer);
  fn(peer);
  return validateUpdate(doc, Y.encodeStateAsUpdate(peer, sv), opts);
}

describe('TP5403-01 일반 편집은 공통 엔터티 라이브러리 등록(lib)을 바꿀 수 없다', () => {
  const world = () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d, { id: 'e1', name: '고객', phys: 'TB_CUST' });
    addEntity(d, { id: 'e2', name: '주문', phys: 'TB_ORD', lib: true });
    return d;
  };
  it('[BH-model-549] 등록 · 해제 · 값 바꿈 · lib 실은 새 엔터티는 lib-modified, 문서 그대로', () => {
    const d = world();
    const before = toSnapshot(d);
    const bad = (fn: (p: Y.Doc) => void, id: string) => {
      const r = judge(d, fn);
      expect(r.ok).toBe(false);
      expect(r.issues.map((i) => [i.code, i.path])).toEqual([['lib-modified', `entities.${id}.lib`]]);
    };
    bad((p) => setEntityLib(p, 'e1', true), 'e1');
    bad((p) => setEntityLib(p, 'e2', false), 'e2');
    bad((p) => addEntity(p, { id: 'e3', name: '새것', lib: true }), 'e3');
    expect(toSnapshot(d)).toEqual(before);
  });
  it('lib 밖 칸 편집 · lib 있는 엔터티 지우기는 그대로 받는다', () => {
    const d = world();
    expect(judge(d, (p) => entitiesMap(p).get('e2')!.set('name', '주문2')).ok).toBe(true);
    expect(judge(d, (p) => deleteEntity(p, 'e2', { by: 'u1' })).ok).toBe(true);
    expect(judge(d, (p) => entitiesMap(p).get('e2')!.set('lib', true)).ok).toBe(true); // 같은 값을 다시 써도 값은 그대로
  });
  it('lib_flag 묶음(libChange = [그 엔터티])과 승인된 되돌리기(libChange = true)만 허용', () => {
    const d = world();
    expect(judge(d, (p) => setEntityLib(p, 'e1', true), { libChange: ['e1'] }).ok).toBe(true);
    expect(judge(d, (p) => { setEntityLib(p, 'e1', true); setEntityLib(p, 'e2', false); }, { libChange: ['e1'] }).issues.map((i) => i.path)).toEqual(['entities.e2.lib']);
    expect(judge(d, (p) => { setEntityLib(p, 'e1', true); setEntityLib(p, 'e2', false); }, { libChange: true }).ok).toBe(true);
    // 기준선 · 비교 함수 직접(collab 묶음 경로)
    const base = structureBaseline(d);
    const after = new Y.Doc();
    Y.applyUpdate(after, Y.encodeStateAsUpdate(d));
    entitiesMap(after).delete('e2'); // 엔터티째 없어짐(lib 있던 것)
    expect(newIssuesSince(base, after).filter((i) => i.code === 'lib-modified').map((i) => i.path)).toEqual(['entities.e2.lib']);
  });
});

/** 원본 확정본 엔터티(스냅샷 꼴) — 사본 칸 전부가 차 있음 */
const srcSnap = (ver: number, over: Record<string, unknown> = {}, attrOver: Record<string, unknown> = {}) => ({
  id: 'e-src', name: `코드 v${ver}`, phys: 'TB_CD', desc: '공통 코드', ref: null, imp: null, cls: 'master', lv: 'practical', ty: 'external',
  uks: [['s2']], ix: [{ n: 'IX_CD_NM', c: ['s2'] }],
  // 사본에 옮기지 않는 칸(원본 영역에 매인 칸)
  lib: true, term: 't-1', sub: { kind: 'excl', disc: null, kids: ['x'] },
  attrs: [
    { id: 's1', name: '코드', phys: 'CD', type: 'V', len: 10 * ver, scale: null, pk: true, nn: true, dom: 'd-cd', desc: '', imp: null, defaultValue: 'A', codeId: 'c-sex', term: 't-x' },
    { id: 's2', name: '코드명', phys: 'CD_NM', type: 'V', len: 100, scale: null, pk: false, nn: false, dom: null, desc: '이름', imp: null, sec: SEC, ...attrOver },
  ],
  ...over,
});
const source = (ver: number, over?: Record<string, unknown>, attrOver?: Record<string, unknown>): RefSource =>
  ({ area: SRC, id: 'e-src', ver, entity: refSourceFromSnapshot(srcSnap(ver, over, attrOver))! });

describe('TP5403-03 참조 사본 칸 = 확정본 엔터티 전체(D-169 §3) — 한 목록으로 읽기 · 복사 · 대조', () => {
  it('칸 목록 한 곳 — 원본 읽기가 목록의 칸만 싣고 uks · ix는 속성 순번으로', () => {
    expect([...REF_COPY_ENTITY_KEYS]).toEqual(['name', 'phys', 'desc', 'cls', 'lv', 'ty', 'uks', 'ix']);
    expect([...REF_COPY_ATTR_KEYS]).toEqual(['name', 'phys', 'type', 'len', 'scale', 'pk', 'nn', 'dom', 'desc', 'defaultValue', 'sec', 'codeId']);
    const e = refSourceFromSnapshot(srcSnap(1))!;
    expect(e).toEqual({
      name: '코드 v1', phys: 'TB_CD', desc: '공통 코드', cls: 'master', lv: 'practical', ty: 'external', uks: [[1]], ix: [{ n: 'IX_CD_NM', c: [1] }],
      attrs: [
        { name: '코드', phys: 'CD', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: 'd-cd', desc: '', defaultValue: 'A', codeId: 'c-sex' },
        { name: '코드명', phys: 'CD_NM', type: 'V', len: 100, scale: null, pk: false, nn: false, dom: null, desc: '이름', sec: SEC },
      ],
    } satisfies RefSourceEntity);
    expect(refSourceFromSnapshot({ ...srcSnap(1), ref: { area: 'z', id: 'q' } })).toBeNull(); // 원본도 참조 사본
    expect(refSourceFromSnapshot({ ...srcSnap(1), lv: 'x', ty: 'normal', uks: 'bad', ix: [{ n: '' }] })).not.toHaveProperty('lv'); // 틀린 칸은 없는 것으로
  });

  it('가져오기 · 갱신이 모든 칸을 사본에 쓰고, 칸마다 원본이 달라지면 내용이 달라졌다가 갱신 뒤 같아진다 — 쓰기 검증도 같은 목록으로 대조', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    expect(importRefCopies(d, [{ source: source(1), localId: 'e-ref', x: 0, y: 0 }]).ok).toBe(true);
    const copy = () => entitiesMap(d).get('e-ref')!;
    expect(refContentPrint(refCopyContent(copy()))).toBe(refContentPrint(source(1).entity));
    const snap = toSnapshot(d).entities.find((e) => e.id === 'e-ref')!;
    expect(snap).toMatchObject({ cls: 'master', lv: 'practical', ty: 'external' });
    expect(snap).not.toHaveProperty('lib');
    expect(snap).not.toHaveProperty('sub');
    expect(snap).not.toHaveProperty('term');
    const [a1, a2] = snap.attrs;
    expect(snap.uks).toEqual([[a2!.id]]);
    expect(snap.ix).toEqual([{ n: 'IX_CD_NM', c: [a2!.id] }]);
    expect(a1).toMatchObject({ defaultValue: 'A', codeId: 'c-sex' });
    expect(a1).not.toHaveProperty('term');
    expect(a2).toMatchObject({ sec: SEC });
    // 칸 하나씩 원본이 바뀐 새 판 — 갱신 전 내용이 다르고, 갱신 뒤 같고, 서버 대조(validateUpdate refSources)를 통과
    const variants: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
      ['lv', { lv: 'essential' }, {}], ['ty', { ty: 'virtual' }, {}], ['ty 없음', { ty: undefined }, {}], ['cls', { cls: 'tx' }, {}],
      ['uks', { uks: [['s1', 's2']] }, {}], ['uks 없음', { uks: undefined }, {}], ['ix', { ix: [{ n: 'IX2', c: ['s1'] }] }, {}],
      ['sec', {}, { sec: { ...SEC, why: '바뀐 사유' } }], ['sec 없음', {}, { sec: undefined }], ['codeId', {}, { codeId: 'c-2' }],
    ];
    let ver = 1;
    for (const [what, over, attrOver] of variants) {
      ver += 1;
      const s = source(ver, over, attrOver);
      expect(refContentPrint(refCopyContent(copy())), `${what} — 갱신 전`).not.toBe(refContentPrint(s.entity));
      const peer = new Y.Doc();
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(d));
      const sv = Y.encodeStateVector(peer);
      expect(refreshRefCopy(peer, 'e-ref', s, { by: 'u1' }).ok, what).toBe(true);
      const u = Y.encodeStateAsUpdate(peer, sv);
      expect(validateUpdate(d, u, { refSources: [s] }).ok, `${what} — 대조 통과`).toBe(true);
      // 근거의 그 칸이 사본과 다르면(서버가 읽은 원본과 다른 내용) 거부
      const lie: RefSource = { ...s, entity: { ...s.entity, ...(what.startsWith('sec') || what === 'codeId' ? { attrs: s.entity.attrs.map((a, i) => (i === 1 ? { ...a, desc: '딴것' } : a)) } : { lv: s.entity.lv === 'essential' ? 'practical' : 'essential' }) } };
      expect(validateUpdate(d, u, { refSources: [lie] }).ok, `${what} — 다른 근거 거부`).toBe(false);
      Y.applyUpdate(d, u);
      expect(refContentPrint(refCopyContent(copy())), `${what} — 갱신 뒤`).toBe(refContentPrint(s.entity));
    }
  });

  it('갱신에 사본 칸 밖 손편집(lv를 원본과 다르게)이 섞이면 거부', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    importRefCopies(d, [{ source: source(1), localId: 'e-ref', x: 0, y: 0 }]);
    const r = judge(d, (p) => { refreshRefCopy(p, 'e-ref', source(2), { by: 'u1' }); entitiesMap(p).get('e-ref')!.set('lv', 'essential'); }, { refSources: [source(2)] });
    expect(r.issues.map((i) => i.code)).toEqual(['ref-modified']);
  });
});

describe('TP5403-04 참조 갱신 실행 취소 — 옛 판으로 돌아온 사본을 쓰기 검증이 받는다', () => {
  /** 사본 둘(e-r1 · e-r2) — 원본 v1. 원본 v2는 속성 하나를 지우고(CD_NM) 하나를 더하고(CD_X) 이름을 바꾼다 */
  const v1 = (id: string): RefSource => ({ ...source(1), id });
  const v2 = (id: string): RefSource => ({
    ...source(2), id,
    entity: { ...source(2).entity, uks: undefined, ix: undefined, attrs: [source(2).entity.attrs[0]!, { name: '새칸', phys: 'CD_X', type: 'N', len: 3, scale: null, pk: false, nn: false, dom: null, desc: '' }] },
  });
  const world = () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    importRefCopies(d, [{ source: v1('e-s1'), localId: 'e-r1', x: 0, y: 0 }, { source: v1('e-s2'), localId: 'e-r2', x: 0, y: 0 }]);
    return { d };
  };

  it('[BH-model-559] 사본 여러 개의 갱신 · 실행 취소가 각각 한 갱신으로 서버 검증(근거 = 그 판 확정본)을 통과하고 원래 내용 · 속성 id로 돌아온다', () => {
    const { d } = world();
    const before = toSnapshot(d);
    const peer = new Y.Doc();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(d));
    const um = new Y.UndoManager([entitiesMap(peer), relationsMap(peer)], { trackedOrigins: new Set(['me']) });
    let updates: Uint8Array[] = [];
    peer.on('update', (u: Uint8Array) => { updates.push(u); });
    const out = refreshRefCopies(peer, [{ entityId: 'e-r1', src: v2('e-s1') }, { entityId: 'e-r2', src: v2('e-s2') }], { by: 'u1' }, 'me');
    expect(out.every((x) => x.ok)).toBe(true);
    expect(updates).toHaveLength(1);
    // 서버: 새 판 근거로 갱신을 받는다
    expect(validateUpdate(d, updates[0]!, { refSources: [v2('e-s1'), v2('e-s2')] }).ok).toBe(true);
    Y.applyUpdate(d, updates[0]!);
    updates = [];
    um.undo();
    expect(updates).toHaveLength(1);
    // 근거 없이는 거부(옛 판 내용을 서버가 확인해야 함) · 옛 판 근거 하나만 있어도 거부(사본 둘 다 근거 필요)
    expect(validateUpdate(d, updates[0]!).issues.map((i) => i.code)).toEqual(['ref-modified', 'ref-modified']);
    expect(validateUpdate(d, updates[0]!, { refSources: [v1('e-s1')] }).issues.map((i) => i.path)).toEqual(['entities.e-r2']);
    expect(validateUpdate(d, updates[0]!, { refSources: [v1('e-s1'), v1('e-s2')] })).toEqual({ ok: true, issues: [] });
    Y.applyUpdate(d, updates[0]!);
    expect(toSnapshot(d)).toEqual(before);
    // 다시 실행(redo)도 새 판 갱신으로 받는다
    updates = [];
    um.redo();
    expect(validateUpdate(d, updates[0]!, { refSources: [v2('e-s1'), v2('e-s2')] }).ok).toBe(true);
  });

  it('옛 판 근거와 내용이 다르거나 · 속성 id를 바꿔치거나 · 새 속성을 섞은 되돌림은 거부', () => {
    const { d } = world();
    expect(refreshRefCopy(d, 'e-r1', v2('e-s1'), { by: 'u1' }).ok).toBe(true);
    const ver1 = (p: Y.Doc) => {
      const e = entitiesMap(p).get('e-r1')!;
      e.set('ref', { area: SRC, id: 'e-s1', ver: 1 });
    };
    const opts = { refSources: [v1('e-s1')] };
    // 판만 내리고 내용은 v2 그대로
    expect(judge(d, ver1, opts).ok).toBe(false);
    // 내용을 손으로 v1처럼 맞추되 새 속성(id 새로)을 만들어 넣음 — 실행 취소는 새 id를 만들지 않는다
    expect(judge(d, (p) => {
      ver1(p);
      const e = entitiesMap(p).get('e-r1')!;
      e.set('name', '코드 v1');
      const attrs = attrsOf(p, 'e-r1')!;
      for (const a of attrs.values()) a.set('del', { at: 'x', by: 'u1', grp: 'g' });
      const fresh = new Y.Map<unknown>();
      fresh.set('id', 'zz');
      attrs.set('zz', fresh);
    }, opts).ok).toBe(false);
  });
});

describe('TP5403-07 영역 이동 뒤 서브타입 칸(sub.kids · disc)을 대상 id로', () => {
  const SRCA = 'a-src', TGTA = 'a-tgt';
  /** 원본: 슈퍼 e-sup(PK a-pk · 구분 a-disc) · 하위 e-k1 · e-k2. 대상: 원본 하위와 id가 겹치는 다른 엔터티 e-k2(이름 다름) */
  const docs = () => {
    const s = createDoc({ systemCode: 'HR', area: SRCA, ver: 1 });
    addEntity(s, { id: 'e-sup', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a-pk', name: '고객번호', phys: 'CUST_NO', pk: true }, { id: 'a-disc', name: '구분', phys: 'CUST_GB' }] });
    addEntity(s, { id: 'e-k1', name: '개인고객', phys: 'TB_PCUST' });
    addEntity(s, { id: 'e-k2', name: '법인고객', phys: 'TB_CCUST' });
    setEntitySubtype(s, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2'] });
    const t = createDoc({ systemCode: 'HR', area: TGTA, ver: 1 });
    addEntity(t, { id: 'e-k2', name: '딴것', phys: 'TB_OTHER' });
    return { s, t };
  };
  const move = (s: Y.Doc, t: Y.Doc, id: string, grp: string) => {
    expect(moveOutEntity(s, id, { by: 'u1', grp }).ok).toBe(true);
    const r = moveInEntity(t, s, id, { grp, srcArea: SRCA, by: 'u1' });
    expect(r.ok).toBe(true);
    return (r as { id: string }).id;
  };
  const subOf = (d: Y.Doc, id: string) => entitiesMap(d).get(id)!.get('sub') as { kids: string[]; disc: string | null };
  const liveIds = (d: Y.Doc) => new Set(liveItems(d).entities.map((e) => e.id));

  it('상위 · 하위 함께 이동(하위 먼저 · 상위 나중) — 대상 슈퍼타입 kids = 대상의 하위 id(겹친 id는 바뀐 id), 원본에 남은 하위는 빠진다', () => {
    const { s, t } = docs();
    const k2 = move(s, t, 'e-k2', 'g1');
    expect(k2).toBe(`${SRCA}_e-k2`);
    const sup = move(s, t, 'e-sup', 'g2');
    expect(subOf(t, sup)).toEqual({ kind: 'excl', disc: 'a-disc', kids: [k2] }); // e-k1은 원본에 남음 → 뺌
    // 남은 하위도 나중에 옮겨 오면 대상 슈퍼타입 kids 끝에 이어진다
    const k1 = move(s, t, 'e-k1', 'g3');
    expect(subOf(t, sup).kids).toEqual([k2, k1]);
    for (const k of subOf(t, sup).kids) expect(liveIds(t).has(k)).toBe(true);
    expect(toSnapshot(t).entities.find((e) => e.id === sup)!.sub).toEqual({ kind: 'excl', disc: 'a-disc', kids: [k2, k1] });
  });

  it('상위 먼저 · 하위 나중 — 하위가 들어올 때 대상 슈퍼타입 kids에 이어지고, 옛 원본 id는 남지 않는다', () => {
    const { s, t } = docs();
    const sup = move(s, t, 'e-sup', 'g1');
    expect(subOf(t, sup).kids).toEqual([]); // 원본에 남은 하위 id(e-k1 · e-k2)를 들고 오지 않는다 — 대상의 딴것 e-k2를 하위로 잘못 잇지 않게
    const k2 = move(s, t, 'e-k2', 'g2');
    expect(subOf(t, sup).kids).toEqual([k2]);
    expect(subOf(t, sup).kids).not.toContain('e-k2');
  });

  it('하위만 이동 — 대상에는 서브타입 찌꺼기가 없고, 원본 슈퍼타입 스냅샷 kids에서 빠진다(문서 칸은 되돌리기 대비 그대로)', () => {
    const { s, t } = docs();
    const k1 = move(s, t, 'e-k1', 'g1');
    expect(entitiesMap(t).get(k1)!.has('sub')).toBe(false);
    expect(toSnapshot(s).entities.find((e) => e.id === 'e-sup')!.sub!.kids).toEqual(['e-k2']);
    // 구분 속성이 없는 슈퍼타입(disc가 옮긴 속성에 없음)은 disc = null
    const { s: s2, t: t2 } = docs();
    entitiesMap(s2).get('e-sup')!.set('sub', { kind: 'excl', disc: 'gone', kids: [] });
    const sup = move(s2, t2, 'e-sup', 'g9');
    expect(subOf(t2, sup).disc).toBeNull();
  });
});
