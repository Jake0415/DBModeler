// T-P5-412 단위 — D-175(951 P5A-2): 새 참조 사본의 원본 시스템 = 문서 시스템 판정은 설정(COLLAB_CHECK_NEW_REFS)과 상관없이 늘 한다.
// 원본 확정본 내용 대조 등 나머지 새 참조 검증은 지금처럼 설정을 따른다. 판정 근거 = 원본 영역의 시스템(catalog.areas 한 번 조회 — areaSystems).
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addEntity, createDoc, docName, entitiesMap, importRefCopies, setAttr, structureBaseline, type RefSource } from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { newRefAreas } from '../src/ref-source.js';
import type { Store } from '../src/store.js';

const SRC = '00000000-0000-4000-8000-0000000000b1'; // 같은 시스템(HR) 원본 영역
const RQ = '00000000-0000-4000-8000-0000000000b9'; // 다른 시스템(RQMS) 원본 영역
const TGT = '00000000-0000-4000-8000-0000000000b2';
const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z' });
const cfgNewRefs = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_CHECK_NEW_REFS: '1' });
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });

const source = (area: string): RefSource => ({ area, id: 'e-cust', ver: 2, entity: { name: '고객', phys: 'TB_CUST', desc: '', attrs: [{ name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '' }] } });
const SYS = new Map([[SRC, 'HR'], [RQ, 'RQMS']]);

function tgtDoc(ref = false): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: TGT, ver: 1 });
  addEntity(d, { id: 'e-pay', name: '결제', attrs: [{ id: 'p1', name: '금액' }] });
  if (ref) addEntity(d, { id: 'e-old', name: '고객', phys: 'TB_CUST', ref: { area: RQ, id: 'e-cust', ver: 1 } }); // 옛 자료(기준선에 있던 사본)
  return d;
}
function ctlOf(seed: Y.Doc, c = cfg) {
  const d = new Document(docName(TGT, 1));
  Y.applyUpdate(d, Y.encodeStateAsUpdate(seed));
  const ctl = new DocCtl(d.name, d, TGT, 1, 'HR', 'edit', {} as Store, c);
  ctl.attach();
  ctls.push(ctl);
  const update = (fn: (c: Y.Doc) => void): Uint8Array => {
    const x = new Y.Doc();
    Y.applyUpdate(x, Y.encodeStateAsUpdate(d));
    const sv = Y.encodeStateVector(x);
    fn(x);
    return Y.encodeStateAsUpdate(x, sv);
  };
  return { ctl, update };
}
const imp = (area: string) => (c: Y.Doc) => { expect(importRefCopies(c, [{ source: source(area), x: 1, y: 2 }]).ok).toBe(true); };
const copyId = (u: Uint8Array): string => {
  const x = tgtDoc();
  Y.applyUpdate(x, u);
  return [...entitiesMap(x).keys()].find((k) => k !== 'e-pay')!;
};

describe('[D-175] newRefAreas — 기준선에 없던 살아 있는 참조 사본의 원본 영역', () => {
  it('[D-175] 새 사본만 고른다(기준선의 사본 · 지운 사본 · 보통 엔터티 제외) — 형식이 틀린 영역은 bad로', () => {
    const before = tgtDoc(true);
    const base = structureBaseline(before);
    const after = tgtDoc(true);
    addEntity(after, { id: 'n1', name: '고객', ref: { area: SRC, id: 'e-cust', ver: 2 } });
    addEntity(after, { id: 'n2', name: '고객2', ref: { area: RQ.toUpperCase(), id: 'e-x', ver: 1 } });
    addEntity(after, { id: 'n3', name: '고객3', ref: { area: 'not-uuid', id: 'e-x', ver: 1 } });
    addEntity(after, { id: 'n4', name: '고객4', ref: { area: SRC, id: 'e-y', ver: 1 } });
    entitiesMap(after).get('n4')!.set('del', { at: '2026-12-16T00:00:00.000Z', by: 'u', grp: 'g' });
    addEntity(after, { id: 'n5', name: '보통' });
    expect(newRefAreas(base, after)).toEqual([
      { id: 'n1', area: SRC }, { id: 'n2', area: RQ.toUpperCase() }, { id: 'n3', area: null },
    ]);
  });
});

describe('[D-175] DocCtl.trial — 같은 시스템 판정은 설정과 상관없이(기본 설정 꺼짐)', () => {
  it('[D-175] 근거(areaSystems) 없으면 읽을 영역(areas)을 알려 주고, 사본은 그대로', () => {
    expect(cfg.checkNewRefs).toBe(false);
    const { ctl, update } = ctlOf(tgtDoc());
    expect(ctl.trial(update(imp(RQ)))).toEqual({ ok: false, reason: 'ref-modified', areas: [RQ] });
    // 사본을 다시 만들었다 — 다음 판정이 기준선부터
    expect(ctl.trial(update((c) => setAttr(c, 'e-pay', 'p1', { name: '결제금액' })))).toMatchObject({ ok: true, changed: true });
  });

  it('[D-175][P5A-2] 다른 시스템 원본 → ref-modified 거부(설정 켬 거부와 같은 응답 · issues 경로), 같은 시스템 → 받음', () => {
    const { ctl, update } = ctlOf(tgtDoc());
    const bad = update(imp(RQ));
    expect(ctl.trial(bad, undefined, SYS)).toEqual({ ok: false, reason: 'ref-modified', issues: [expect.objectContaining({ code: 'ref-modified', path: `entities.${copyId(bad)}` })] });
    expect(ctl.trial(update(imp(SRC)), undefined, SYS)).toMatchObject({ ok: true, changed: true });
  });

  it('[D-175] 원본 영역을 모르면(없는 · 지운 영역 — 조회에 없음) · 영역 형식이 틀리면 거부 — 형식이 틀린 것은 조회하지 않는다', () => {
    const { ctl, update } = ctlOf(tgtDoc());
    const u = update(imp(SRC));
    expect(ctl.trial(u, undefined, new Map())).toMatchObject({ ok: false, reason: 'ref-modified', issues: [{ code: 'ref-modified' }] });
    const odd = update((c) => addEntity(c, { id: 'n-odd', name: '고객', ref: { area: 'a-x', id: 'e-x' } }));
    expect(ctl.trial(odd)).toMatchObject({ ok: false, reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.n-odd' }] });
    expect(ctl.trial(odd)).not.toHaveProperty('areas');
  });

  it('[D-175] 대문자 영역 id도 같은 영역으로 본다(DB uuid는 소문자로 돌아온다)', () => {
    const { ctl, update } = ctlOf(tgtDoc());
    const u = update((c) => addEntity(c, { id: 'n-up', name: '고객', ref: { area: SRC.toUpperCase(), id: 'e-cust', ver: 2 } }));
    expect(ctl.trial(u)).toEqual({ ok: false, reason: 'ref-modified', areas: [SRC.toUpperCase()] });
    expect(ctl.trial(u, undefined, SYS)).toMatchObject({ ok: true });
  });

  it('[D-175] 새 사본이 없는 갱신은 조회하지 않는다 — 기준선에 이미 있던 다른 시스템 사본(옛 자료)이 있어도 다른 편집은 받는다', () => {
    const { ctl, update } = ctlOf(tgtDoc(true));
    expect(ctl.trial(update((c) => setAttr(c, 'e-pay', 'p1', { name: '결제금액' })))).toMatchObject({ ok: true, changed: true });
  });
});

describe('[D-175] DocCtl.trial — 설정 켬: 같은 시스템 판정 뒤 원본 확정본 대조(나머지 검증은 설정대로)', () => {
  it('[D-175] 다른 시스템 원본은 원본 근거가 같아도 거부 · 읽을 원본(wants)을 요구하지 않는다', () => {
    const { ctl, update } = ctlOf(tgtDoc(), cfgNewRefs);
    const u = update(imp(RQ));
    expect(ctl.trial(u)).toEqual({ ok: false, reason: 'ref-modified', areas: [RQ] });
    const r = ctl.trial(u, undefined, SYS);
    expect(r).toMatchObject({ ok: false, reason: 'ref-modified' });
    expect(r).not.toHaveProperty('wants');
    expect(ctl.trial(u, [source(RQ)], SYS)).toMatchObject({ ok: false, reason: 'ref-modified' });
  });

  it('[D-175] 같은 시스템 원본은 지금처럼 — 근거 없으면 wants, 같은 원본이면 받음', () => {
    const { ctl, update } = ctlOf(tgtDoc(), cfgNewRefs);
    const u = update(imp(SRC));
    expect(ctl.trial(u, undefined, SYS)).toMatchObject({ ok: false, reason: 'ref-modified', wants: [{ area: SRC, id: 'e-cust', ver: 2 }] });
    expect(ctl.trial(u, [source(SRC)], SYS)).toMatchObject({ ok: true, changed: true });
  });
});
