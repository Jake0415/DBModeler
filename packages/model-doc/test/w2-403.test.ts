// T-P5-403 W2 모델 문서 칸 — 엔터티 cls · lv · ty · sub · lib(계약 = @neodb/domain model-w2 머리 주석) · 옛 문서 호환 · 형식 검증 ·
// 서브타입 하위 목록 정리 · 시점 비교 · 라이브러리 참조 갱신 필요 판정 · 묶음 갱신.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addEntity, attrsOf, canonicalize, checkStructure, checkpointApply, checkpointDiff, createDoc, deleteAttr, deleteEntity, entitiesMap,
  fromSnapshot, liveItems, readEntityById, refRefreshNeeds, refreshRefCopies, relationsMap, renameEntity, restoreGroup, setEntityClassLevel, setEntityLevel, setEntityLib,
  setEntitySubtype, setEntityType, structureBaseline, subtypeChangedIds, subtypeGroups, toSnapshot, validateUpdate,
  type RefSource, type Snapshot,
} from '../src/index.js';

const AREA = 'area-1', SRC = 'area-src';
const W2_KEYS = ['lv', 'ty', 'sub', 'lib'] as const;

/** 슈퍼타입 e-sup(구분 속성 a-disc · PK a-pk) + 서브타입 후보 e-k1 · e-k2 + 참조 사본 e-ref */
function world(): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
  addEntity(d, { id: 'e-sup', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a-pk', name: '고객번호', phys: 'CUST_NO', pk: true }, { id: 'a-disc', name: '고객구분', phys: 'CUST_GB' }] });
  addEntity(d, { id: 'e-k1', name: '개인고객', phys: 'TB_PCUST' });
  addEntity(d, { id: 'e-k2', name: '법인고객', phys: 'TB_CCUST' });
  addEntity(d, { id: 'e-ref', name: '코드', phys: 'TB_CD', ref: { area: SRC, id: 'e-src', ver: 1 }, attrs: [{ id: 'c1', name: '코드', phys: 'CD', type: 'V', len: 10, pk: true, nn: true }] });
  return d;
}
const ent = (d: Y.Doc, id: string) => entitiesMap(d).get(id)!;
const snapEnt = (d: Y.Doc, id: string) => toSnapshot(d).entities.find((e) => e.id === id)!;

describe('옛 문서 호환(칸 없는 문서)', () => {
  it('[BH-model-540] 칸이 없는 옛 스냅샷은 그대로 읽히고, 읽기 → 쓰기 왕복에서 기본값을 쓰지 않는다(정규화 문자열 그대로)', () => {
    const old = world();
    const before: Snapshot = toSnapshot(old);
    const text = canonicalize(before);
    for (const k of W2_KEYS) expect(text).not.toContain(`"${k}"`);
    const back = fromSnapshot(JSON.parse(text) as Snapshot);
    expect(canonicalize(toSnapshot(back))).toBe(text);
    // 다른 칸을 고쳐도(쓰기) 새 칸은 생기지 않는다
    renameEntity(back, 'e-sup', '고객2');
    for (const id of ['e-sup', 'e-k1', 'e-ref']) for (const k of W2_KEYS) expect(ent(back, id).has(k)).toBe(false);
    expect(checkStructure(back)).toEqual([]);
  });
  it('옛 문서의 모르는 분류 값(cls)은 그대로 보존된다', () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d, { id: 'e1', name: '옛', cls: '코드성' });
    expect(snapEnt(d, 'e1').cls).toBe('코드성');
    expect(canonicalize(toSnapshot(fromSnapshot(toSnapshot(d))))).toBe(canonicalize(toSnapshot(d)));
  });
});

describe('칸 쓰기', () => {
  it('[BH-model-544] 분류를 바꾸면 단계가 그 분류의 단계로 함께 바뀐다 — 빈 값이면 분류만 지우고 단계는 그대로', () => {
    const d = world();
    expect(setEntityClassLevel(d, 'e-sup', 'A')).toEqual({ changed: true, levelChanged: 'practical' });
    expect(snapEnt(d, 'e-sup')).toMatchObject({ cls: 'A', lv: 'practical' });
    expect(setEntityClassLevel(d, 'e-sup', 'M')).toEqual({ changed: true, levelChanged: 'essential' });
    expect(setEntityClassLevel(d, 'e-sup', 'K')).toEqual({ changed: true, levelChanged: null });
    expect(setEntityClassLevel(d, 'e-sup', 'K')).toEqual({ changed: false, levelChanged: null });
    expect(setEntityClassLevel(d, 'e-sup', '')).toEqual({ changed: true, levelChanged: null });
    const s = snapEnt(d, 'e-sup');
    expect(s.cls).toBeUndefined();
    expect(s.lv).toBe('essential');
    expect(() => setEntityClassLevel(d, 'e-sup', 'Z' as never)).toThrow();
  });
  it('[BH-model-545] 단계 · 유형 — normal · null은 칸을 지우고(저장 안 함), 모르는 값은 던진다(문서 그대로)', () => {
    const d = world();
    expect(setEntityLevel(d, 'e-k1', 'practical')).toBe(true);
    expect(setEntityLevel(d, 'e-k1', 'practical')).toBe(false);
    expect(setEntityType(d, 'e-k1', 'virtual')).toBe(true);
    expect(snapEnt(d, 'e-k1')).toMatchObject({ lv: 'practical', ty: 'virtual' });
    expect(setEntityType(d, 'e-k1', 'normal')).toBe(true);
    expect(ent(d, 'e-k1').has('ty')).toBe(false);
    expect(setEntityType(d, 'e-k1', null)).toBe(false);
    expect(setEntityLevel(d, 'e-k1', null)).toBe(true);
    expect(ent(d, 'e-k1').has('lv')).toBe(false);
    const sv = Y.encodeStateVector(d);
    expect(() => setEntityType(d, 'e-k1', 'weird' as never)).toThrow();
    expect(() => setEntityLevel(d, 'e-k1', 'x' as never)).toThrow();
    expect(Y.encodeStateVector(d)).toEqual(sv);
  });
  it('[BH-model-548] 서브타입 정의 — 칸 하나로 통째, phys one은 저장하지 않고 같은 id는 한 번, null이면 칸을 지운다', () => {
    const d = world();
    expect(setEntitySubtype(d, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2', 'e-k1'], phys: 'one' })).toBe(true);
    expect(ent(d, 'e-sup').get('sub')).toEqual({ kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2'] });
    expect(setEntitySubtype(d, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2'] })).toBe(false);
    expect(setEntitySubtype(d, 'e-sup', { kind: 'incl', disc: null, kids: ['e-k2'], phys: 'split' })).toBe(true);
    expect(snapEnt(d, 'e-sup').sub).toEqual({ kind: 'incl', disc: null, kids: ['e-k2'], phys: 'split' });
    expect(() => setEntitySubtype(d, 'e-sup', { kind: 'bad', kids: [] } as never)).toThrow();
    expect(() => setEntitySubtype(d, 'e-ref', { kind: 'excl', disc: null, kids: ['e-k1'] })).toThrow(/참조/);
    expect(setEntitySubtype(d, 'e-sup', null)).toBe(true);
    expect(ent(d, 'e-sup').has('sub')).toBe(false);
  });
  it('[BH-model-549] 라이브러리 등록 — true만 저장, 해제는 칸을 지우고, 참조 엔터티에는 둘 수 없다', () => {
    const d = world();
    expect(setEntityLib(d, 'e-k1', true)).toBe(true);
    expect(snapEnt(d, 'e-k1').lib).toBe(true);
    expect(setEntityLib(d, 'e-k1', true)).toBe(false);
    expect(setEntityLib(d, 'e-k1', false)).toBe(true);
    expect(ent(d, 'e-k1').has('lib')).toBe(false);
    expect(() => setEntityLib(d, 'e-ref', true)).toThrow(/참조/);
  });
});

describe('스냅샷 · 형식 검증', () => {
  it('[BH-model-550] 새 칸은 스냅샷 · 왕복에 그대로 — 하위 목록의 엔터티가 지워지면 sub에서 빠지고 되살리면 돌아온다 · 구분 속성이 지워지면 disc = null', () => {
    const d = world();
    setEntityClassLevel(d, 'e-sup', 'M');
    setEntityType(d, 'e-sup', 'added');
    setEntityLib(d, 'e-sup', true);
    setEntitySubtype(d, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2'], phys: 'each' });
    const s = toSnapshot(d);
    expect(canonicalize(toSnapshot(fromSnapshot(s)))).toBe(canonicalize(s));
    expect(snapEnt(fromSnapshot(s), 'e-sup')).toMatchObject({ cls: 'M', lv: 'essential', ty: 'added', lib: true, sub: { kind: 'excl', disc: 'a-disc', kids: ['e-k1', 'e-k2'], phys: 'each' } });
    const r = deleteEntity(d, 'e-k1', { by: 'u1' });
    expect(snapEnt(d, 'e-sup').sub!.kids).toEqual(['e-k2']);
    expect(ent(d, 'e-sup').get('sub')).toMatchObject({ kids: ['e-k1', 'e-k2'] }); // 문서 칸은 그대로(되살리기 대비)
    expect(r.ok).toBe(true);
    if (r.ok) restoreGroup(d, r.grp);
    expect(snapEnt(d, 'e-sup').sub!.kids).toEqual(['e-k1', 'e-k2']);
    deleteAttr(d, 'e-sup', 'a-disc', 'u1');
    expect(snapEnt(d, 'e-sup').sub!.disc).toBeNull();
    expect(readEntityById(d, 'e-sup')!.sub!.kids).toEqual(['e-k1', 'e-k2']); // 엔터티 하나 읽기는 문맥 없이 칸 그대로
  });
  it('[BH-model-551] 형식이 틀린 칸은 쓰기 검증이 거부한다(format) — 맞는 값은 통과', () => {
    const d = world();
    const bad: Array<[string, unknown]> = [['lv', 'x'], ['ty', 'normal'], ['ty', 'weird'], ['sub', { kind: 'excl', kids: 'e-k1' }], ['sub', { kind: 'excl', disc: null, kids: [], phys: 'one' }], ['lib', false], ['lib', 'y']];
    for (const [k, v] of bad) {
      const peer = new Y.Doc();
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(d));
      const sv = Y.encodeStateVector(peer);
      ent(peer, 'e-k1').set(k, v);
      const res = validateUpdate(d, Y.encodeStateAsUpdate(peer, sv));
      expect(res.ok, `${k}=${JSON.stringify(v)}`).toBe(false);
      expect(res.issues[0]).toMatchObject({ code: 'format', path: `entities.e-k1.${k}` });
    }
    const peer = new Y.Doc();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(d));
    const sv = Y.encodeStateVector(peer);
    setEntityType(peer, 'e-k1', 'external');
    setEntityLevel(peer, 'e-k1', 'essential');
    setEntityLib(peer, 'e-k1', true);
    setEntitySubtype(peer, 'e-sup', { kind: 'incl', disc: 'a-disc', kids: ['e-k1'] });
    // 수정 1 TP5403-01: lib는 lib_flag 묶음(libChange)만 바꾼다 — 형식은 맞아도 일반 편집이면 lib-modified
    expect(validateUpdate(d, Y.encodeStateAsUpdate(peer, sv), { libChange: ['e-k1'] })).toEqual({ ok: true, issues: [] });
    expect(validateUpdate(d, Y.encodeStateAsUpdate(peer, sv)).issues.map((i) => i.code)).toEqual(['lib-modified']);
  });
  it('subtypeChangedIds — 기준선 뒤 sub 칸이 바뀐 엔터티 id만(collab 서브타입 검증 대상)', () => {
    const d = world();
    setEntitySubtype(d, 'e-k2', { kind: 'excl', disc: null, kids: ['e-k1'], phys: 'split' });
    const base = structureBaseline(d);
    const after = new Y.Doc();
    Y.applyUpdate(after, Y.encodeStateAsUpdate(d));
    setEntitySubtype(after, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1'] });
    setEntityType(after, 'e-k2', 'virtual');
    expect(subtypeChangedIds(base, after)).toEqual(['e-sup']);
    setEntitySubtype(after, 'e-k2', null);
    expect(subtypeChangedIds(base, after)).toEqual(['e-k2', 'e-sup']);
  });
  it('[F-1232][F-1245] subtypeGroups — 모델 트리 서브타입 묶음(슈퍼 → 살아 있는 서브타입, 고른 순서)', () => {
    const d = world();
    setEntitySubtype(d, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k2', 'e-k1'] });
    expect(subtypeGroups(liveItems(d))).toEqual([{ sup: 'e-sup', kind: 'excl', kids: ['e-k2', 'e-k1'] }]);
    deleteEntity(d, 'e-k2', { by: 'u1' });
    expect(subtypeGroups(liveItems(d))).toEqual([{ sup: 'e-sup', kind: 'excl', kids: ['e-k1'] }]);
  });
});

describe('시점 비교(확정본 · 체크포인트)', () => {
  it('[BH-model-552] 새 칸 변경이 비교 행(E:)으로 보이고, 적용하면 그 시점 값으로(없던 칸은 뗀다)', () => {
    const d = world();
    const cp = toSnapshot(d);
    setEntityType(d, 'e-k1', 'retired');
    setEntitySubtype(d, 'e-sup', { kind: 'excl', disc: 'a-disc', kids: ['e-k1'] });
    const rows = checkpointDiff(cp, d);
    expect(rows.filter((r) => r.kind === 'entity' && r.op === 'set').map((r) => r.key).sort()).toEqual(['E:e-k1', 'E:e-sup']);
    checkpointApply(d, cp, ['E:e-k1', 'E:e-sup'], { grp: 'g', by: 'u1', at: '2026-12-15T00:00:00Z' });
    expect(ent(d, 'e-k1').has('ty')).toBe(false);
    expect(ent(d, 'e-sup').has('sub')).toBe(false);
    expect(canonicalize(toSnapshot(d))).toBe(canonicalize(cp));
    // 거꾸로 — 그 시점에 있던 칸을 되살림
    const d2 = world();
    setEntityLib(d2, 'e-k2', true);
    const cp2 = toSnapshot(d2);
    setEntityLib(d2, 'e-k2', false);
    checkpointApply(d2, cp2, ['E:e-k2'], { grp: 'g', by: 'u1', at: '2026-12-15T00:00:00Z' });
    expect(snapEnt(d2, 'e-k2').lib).toBe(true);
  });
});

describe('라이브러리 참조 갱신(LIBRARY_REF_COPY full)', () => {
  const src = (ver: number): RefSource => ({
    area: SRC, id: 'e-src', ver,
    entity: { name: `코드 v${ver}`, phys: 'TB_CD', desc: '', attrs: [{ name: '코드', phys: 'CD', type: 'V', len: 10 * ver, scale: null, pk: true, nn: true, dom: null, desc: '' }, { name: '코드명', phys: 'CD_NM', type: 'V', len: 100, scale: null, pk: false, nn: false, dom: null, desc: '' }] },
  });
  it('[BH-model-553] 갱신 필요 판정 — 원본 최신 확정본 판 > 사본 판(판 없는 사본은 0)', () => {
    const d = world();
    addEntity(d, { id: 'e-ref2', name: '옛 사본', ref: { area: SRC, id: 'e-src2' } });
    const latest = new Map([[`${SRC}:e-src`, 3], [`${SRC}:e-src2`, 1]]);
    const need = refRefreshNeeds(liveItems(d), (area, id) => latest.get(`${area}:${id}`));
    expect(need).toEqual([{ entityId: 'e-ref', area: SRC, id: 'e-src', ver: 1, base: 3 }, { entityId: 'e-ref2', area: SRC, id: 'e-src2', ver: 0, base: 1 }]);
    expect(refRefreshNeeds(liveItems(d), () => 1)).toEqual([{ entityId: 'e-ref2', area: SRC, id: 'e-src2', ver: 0, base: 1 }]);
    expect(refRefreshNeeds(liveItems(d), () => undefined)).toEqual([]);
  });
  it('[BH-model-559] 묶음 갱신 — 여러 사본을 갱신 하나(실행 취소 한 번)로, 원본 전체(모든 속성)를 싣고 쓰기 검증이 근거로 받는다', () => {
    const d = world();
    const peer = new Y.Doc();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(d));
    const um = new Y.UndoManager([entitiesMap(peer), relationsMap(peer)], { trackedOrigins: new Set(['me']) });
    let updates = 0;
    peer.on('update', () => { updates++; });
    const sv = Y.encodeStateVector(peer);
    const out = refreshRefCopies(peer, [{ entityId: 'e-ref', src: src(2) }, { entityId: 'e-k1', src: src(2) }], { by: 'u1' }, 'me');
    expect(out).toMatchObject([{ entityId: 'e-ref', ok: true }, { entityId: 'e-k1', ok: false, reason: 'not-ref' }]);
    expect(updates).toBe(1);
    expect(snapEnt(peer, 'e-ref').attrs.map((a) => a.phys)).toEqual(['CD', 'CD_NM']);
    const u = Y.encodeStateAsUpdate(peer, sv);
    expect(validateUpdate(d, u).ok).toBe(false);
    expect(validateUpdate(d, u, { refSources: [src(2)] }).ok).toBe(true);
    um.undo();
    expect(snapEnt(peer, 'e-ref').attrs.map((a) => a.phys)).toEqual(['CD']);
    expect(attrsOf(peer, 'e-ref')!.size).toBe(1);
  });
});
