// T-P3-041 단위 — 참조 사본을 원본 새 판으로 갱신: 원본을 읽을 때만 고르기 · 서버 근거로 판정 · 원본 조회.
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addEntity, attrsOf, createDoc, docName, entitiesMap, refreshRefCopy, type RefSource } from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { sourceEntity } from '../src/ref-source.js';
import { Store } from '../src/store.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const SRC = '00000000-0000-4000-8000-000000000002';
const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z' });
const src = (ver: number, name = `코드 v${ver}`): RefSource => ({
  area: SRC, id: 'e-src', ver, entity: { name, phys: 'TB_CD', desc: '', attrs: [{ name: '코드', phys: 'CD', type: 'V', len: 10 * ver, scale: null, pk: true, nn: true, dom: null, desc: '' }] },
});
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });

/** 참조 사본 e-ref(원본 v1) + 보통 엔터티 e1이 있는 문서 */
function world(area = SRC) {
  const d = new Document(docName(AREA, 1));
  const seed = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
  addEntity(seed, { id: 'e-ref', name: '코드 v1', phys: 'TB_CD', ref: { area, id: 'e-src', ver: 1 }, attrs: [{ id: 'c1', name: '코드', phys: 'CD', type: 'V', len: 10, pk: true, nn: true }] });
  addEntity(seed, { id: 'e1', name: '하나' });
  Y.applyUpdate(d, Y.encodeStateAsUpdate(seed));
  const ctl = new DocCtl(d.name, d, AREA, 1, 'HR', 'edit', {} as Store, cfg);
  ctl.attach();
  ctls.push(ctl);
  /** 편집자 쪽에서 fn을 한 갱신 */
  const update = (fn: (c: Y.Doc) => void): Uint8Array => {
    const c = new Y.Doc();
    Y.applyUpdate(c, Y.encodeStateAsUpdate(d));
    const sv = Y.encodeStateVector(c);
    fn(c);
    return Y.encodeStateAsUpdate(c, sv);
  };
  return { ctl, update };
}
const refresh = (c: Y.Doc, s: RefSource) => { if (!refreshRefCopy(c, 'e-ref', s, { by: 'mod' }).ok) throw new Error('갱신 실패'); };

describe('참조 사본 갱신 판정(T-P3-041)', () => {
  it('[F-757][BH-model-249] 근거가 없으면 거부 + 읽을 원본을 알려 주고, 서버가 읽은 원본과 같으면 받는다', () => {
    const { ctl, update } = world();
    const u = update((c) => refresh(c, src(2)));
    expect(ctl.trial(u)).toMatchObject({ ok: false, reason: 'ref-modified', wants: [{ area: SRC, id: 'e-src', ver: 2 }] });
    expect(ctl.trial(u, [src(2)])).toMatchObject({ ok: true, changed: true });
  });

  it('[F-757][BH-model-249] 서버가 읽은 원본과 내용 · 판이 다르거나 원본이 없으면 거부', () => {
    const { ctl, update } = world();
    const u = update((c) => refresh(c, src(2)));
    for (const s of [[], [src(2, '다른 이름')], [src(3)]]) expect(ctl.trial(u, s)).toMatchObject({ ok: false, reason: 'ref-modified' });
  });

  it('[F-757] 원본을 읽어도 거부될 고침 · 보통 갱신은 읽을 원본이 없다(조회 없음)', () => {
    const { ctl, update } = world();
    const none = (fn: (c: Y.Doc) => void) => {
      const r = ctl.trial(update(fn));
      expect(r).toMatchObject({ ok: false, reason: 'ref-modified' });
      expect('wants' in r).toBe(false);
    };
    const setRef = (v: unknown) => (c: Y.Doc) => { entitiesMap(c).get('e-ref')!.set('ref', v); };
    none((c) => { attrsOf(c, 'e-ref')!.get('c1')!.set('len', 99); }); // 손편집
    none((c) => { entitiesMap(c).get('e-ref')!.set('name', '손'); });
    none(setRef({ area: AREA, id: 'e-src', ver: 2 })); // 다른 원본 영역
    none(setRef({ area: SRC, id: 'e-other', ver: 2 })); // 다른 원본 엔터티
    none(setRef({ area: SRC, id: 'e-src', ver: 2 ** 40 })); // DB 칸에 담기지 않는 판
    none((c) => { entitiesMap(c).get('e1')!.set('ref', { area: SRC, id: 'e-src', ver: 2 }); }); // 보통 엔터티 → 참조
    none((c) => { refresh(c, src(2)); entitiesMap(c).get('e1')!.set('ref', { area: SRC, id: 'e-src', ver: 2 }); }); // 섞임
    expect(ctl.trial(update((c) => { addEntity(c, { id: 'e9', name: '새' }); }))).toMatchObject({ ok: true, changed: true, fix: [] });
  });

  it('[F-757] 원본 영역이 uuid 모양이 아니면 읽을 원본이 없다', () => {
    const { ctl, update } = world('a-cm');
    const r = ctl.trial(update((c) => refresh(c, { ...src(2), area: 'a-cm' })));
    expect(r).toMatchObject({ ok: false, reason: 'ref-modified' });
    expect('wants' in r).toBe(false);
  });
});

describe('원본 읽기(T-P3-041)', () => {
  it('[F-757] 확정본 본문의 엔터티를 근거 모양으로 — 참조 사본 · 틀린 모양은 null', () => {
    expect(sourceEntity({ id: 'e-src', name: '코드', attrs: [{ id: 'x', name: '가', pk: true, len: 3, defaultValue: 'Y' }] })).toEqual({
      name: '코드', phys: '', desc: '', attrs: [{ name: '가', phys: '', type: null, len: 3, scale: null, pk: true, nn: false, dom: null, desc: '', defaultValue: 'Y' }],
    });
    for (const bad of [null, 'x', { id: 'e', ref: { area: SRC, id: 'z' } }, { id: 'e', name: 1, attrs: [] }, { id: 'e', name: '가' }]) expect(sourceEntity(bad)).toBeNull();
  });

  /** 정해 둔 답을 돌려주는 DB — 보낸 문장을 모은다 */
  function fakeDb(areas: { id: string; system_code: string }[], fail = false) {
    const sent: string[] = [];
    const released: unknown[] = [];
    const user = { id: 'mod', name: '모', sess_rev: 1, status: 'active', kind: 'out', until: null, view_scope: null, pw_temp: false, roles: ['modeler'], systems: ['HR'] };
    const client = {
      query: async (text: string) => {
        sent.push(text.trim().replace(/\s+/g, ' '));
        if (text.includes('from iam.sessions')) return { rows: [{ session_id: 's', user_id: 'mod', rev: 1, pw_change_only: false, last_seen: new Date(), expires_at: new Date(), ...user }] };
        if (text.includes('model.snapshots')) {
          if (fail) throw new Error('DB 오류');
          return { rows: [{ area: SRC, id: 'e-src', ver: 2, e: { id: 'e-src', name: '코드', attrs: [] } }] };
        }
        return { rows: text.includes('catalog.areas') ? areas : [] };
      },
      release: (e?: unknown) => { released.push(e); },
    };
    return { sent, released, store: new Store({} as never, { connect: async () => client } as never) };
  }
  const canSee = (u: { systems: string[] }, sys: string) => u.systems.includes(sys);
  const want = [{ area: SRC, id: 'e-src', ver: 2 }];

  it('[F-757] TP3041-04 열람 범위 밖이면 확정본 본문을 읽지 않고, 없는 영역과 같은 문장만 보낸다', async () => {
    const out = fakeDb([{ id: SRC, system_code: 'FIN' }]);
    const none = fakeDb([]);
    expect((await out.store.refSources(want, 's', canSee)).found).toEqual([]);
    expect((await none.store.refSources(want, 's', canSee)).found).toEqual([]);
    expect(out.sent).toEqual(none.sent);
    expect(out.sent.some((q) => q.includes('model.snapshots'))).toBe(false);
  });

  it('[F-757] TP3041-01 볼 수 있으면 같은 스냅샷(한 트랜잭션)에서 세션 · 영역 · 본문을 읽는다', async () => {
    const db = fakeDb([{ id: SRC, system_code: 'HR' }]);
    const r = await db.store.refSources(want, 's', canSee);
    expect(r.session?.userId).toBe('mod');
    expect(r.found).toEqual([{ systemCode: 'HR', source: { area: SRC, id: 'e-src', ver: 2, entity: { name: '코드', phys: '', desc: '', attrs: [] } } }]);
    expect([db.sent[0], db.sent.at(-1), db.released]).toEqual(['begin isolation level repeatable read read only', 'commit', [undefined]]);
  });

  it('[F-757] 조회가 실패하면 던지고 그 연결을 풀에서 버린다', async () => {
    const db = fakeDb([{ id: SRC, system_code: 'HR' }], true);
    await expect(db.store.refSources(want, 's', canSee)).rejects.toThrow('DB 오류');
    expect(db.released[0]).toBeInstanceOf(Error);
  });
});
