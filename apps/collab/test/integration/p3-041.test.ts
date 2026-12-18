// T-P3-041 통합 — 참조 사본을 원본의 새 확정본으로 갱신(F-757 · BH-model-249): 허용 · 거절 · 차례 · 조회 없음.
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { COLLAB_RPC_PREFIX, defaultCheckPolicy } from '@neodb/domain';
import { checkpointRestoreRequestKey } from '@neodb/rules';
import * as Y from 'yjs';
import {
  SCHEMA_VER, addEntity, attrsOf, batchPath, docName, entitiesMap, refSourceFromSnapshot, refreshRefCopies, refreshRefCopy, relationsMap, type RefSource,
} from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'p3-041-secret';
const attr = (len: number) => ({ id: 'sa', name: '코드', phys: 'CD', type: 'V', len, scale: null, pk: true, nn: true, dom: null, desc: '' });
const sourceOf = (area: string, ver: number, len = ver * 10): RefSource => ({ area, id: 'e-src', ver, entity: { name: `코드 v${ver}`, phys: 'TB_CD', desc: '', attrs: [attr(len)] } });

describe('통합: 참조 사본을 원본 새 판으로 갱신(T-P3-041)', () => {
  let w: World;
  let srv: CollabServer;
  let n = 0;
  const clients: TestClient[] = [];
  const open = async (areaId: string, who = 'mod', tok = w.tok[who]!) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: tok }); clients.push(c); return c; };
  const saved = async (areaId: string) => (await w.sql('select 1 from model.ydoc_updates where area_id = $1', [areaId])).length;
  const lastSeq = async (areaId: string) => Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1 and ver = 1`, [areaId]))[0]!.s ?? 0);
  const sessRev = async (who: string) => Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = $1`, [who]))[0]!.sess_rev);
  /** 내부 RPC 묶음(수정 2 D-170 — 체크포인트 되돌리기) */
  async function post(areaId: string, body: unknown) {
    const res = await fetch(`${srv.rpcUrl}${batchPath(COLLAB_RPC_PREFIX, areaId, 1)}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET, 'x-request-id': 'rid-p3041' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
  }
  /** 확정본 v1 … v<vers>가 있는 원본 영역(last = 마지막 판의 상태) */
  async function source(system: string, vers: number, last: 'review' | 'confirmed' = 'confirmed'): Promise<string> {
    const area = await w.newArea(system, `원본${++n}`);
    for (let v = 1; v <= vers; v++) {
      if (v > 1) await w.sql(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, $2, 'edit', $3)`, [area, v, v - 1]);
      const body = JSON.stringify({ entities: [{ id: 'other', name: '딴것', attrs: [] }, { id: 'e-src', ...sourceOf(area, v).entity }], relations: [], views: [], memos: [] });
      const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, $2, $3, $4, 1, 'mod', $5) returning id`,
        [area, v, createHash('sha256').update(`${area}${v}`).digest('hex'), body, defaultCheckPolicy().ver]);
      await w.sql(`update model.model_versions set state = 'review', snapshot_id = $3 where area_id = $1 and ver = $2`, [area, v, s!.id]);
      if (v < vers || last === 'confirmed') await w.sql(`update model.model_versions set state = 'confirmed' where area_id = $1 and ver = $2`, [area, v]);
    }
    return area;
  }
  /** 원본 v1을 가져온 참조 사본이 있는 영역 + 연 편집자 */
  async function withRef(srcArea: string, who = 'mod', tok?: string) {
    const area = await w.newArea('HR', `사본${++n}`);
    const c = await open(area, who, tok);
    const s = sourceOf(srcArea, 1);
    // D-175: 새 참조 사본은 같은 시스템 원본만 받는다 — 다른 시스템(FIN) 원본의 사본은 D-175 전 옛 자료로 만든다(원본 영역을 잠시 HR로 두고 넣은 뒤 되돌림).
    // 원본 새 판 갱신의 열람 판정(canView)은 그 옛 사본에 그대로 걸린다
    const sys = (await w.sql<{ system_code: string }>(`select system_code from catalog.areas where id = $1`, [srcArea]))[0]!.system_code;
    if (sys !== 'HR') await w.sql(`update catalog.areas set system_code = 'HR' where id = $1`, [srcArea]);
    addEntity(c.doc, { id: 'e-ref', name: s.entity.name, phys: 'TB_CD', ref: { area: srcArea, id: 'e-src', ver: 1 }, attrs: [{ ...attr(10), id: 'c1' }] });
    await waitFor(() => c.lastAckSeq >= 1, 10_000, '첫 저장');
    if (sys !== 'HR') await w.sql(`update catalog.areas set system_code = $2 where id = $1`, [srcArea, sys]);
    return { area, c, ctl: srv.ctls.get(docName(area, 1))! };
  }
  const refresh = (c: TestClient, s: RefSource) => { expect(refreshRefCopy(c.doc, 'e-ref', s, { by: 'mod' }).ok).toBe(true); };
  async function rejected(c: TestClient, area: string, before: number) {
    await waitFor(() => c.of('reject').length > 0, 10_000, '거절');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.e-ref' }] });
    const ctl = srv.ctls.get(docName(area, 1))!;
    await ctl.flush();
    expect(entitiesMap(ctl.document).get('e-ref')!.get('ref')).toMatchObject({ ver: 1 });
    expect(await saved(area)).toBe(before);
  }

  beforeAll(async () => {
    w = await startWorld();
    const secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-p3041-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '5000' }), () => undefined);
  }, 300_000);
  afterEach(() => { vi.restoreAllMocks(); });
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[F-757][BH-model-249] 원본 새 확정본과 같은 갱신은 받아 저장하고 다른 편집자에게 보인다 · 이어서 다음 판으로도', async () => {
    const s = await source('HR', 3);
    const { area, c } = await withRef(s);
    const peer = await open(area, 'mod2');
    refresh(c, sourceOf(s, 2));
    await waitFor(() => c.lastAckSeq >= 2 || c.of('reject').length > 0, 10_000, '저장');
    expect(c.of('reject')).toEqual([]);
    await waitFor(() => (entitiesMap(peer.doc).get('e-ref')?.get('ref') as { ver?: number } | undefined)?.ver === 2, 10_000, '다른 편집자');
    expect(entitiesMap(peer.doc).get('e-ref')!.get('name')).toBe('코드 v2');
    expect(c.readOnly).toBe(false);
    refresh(c, sourceOf(s, 3));
    await waitFor(() => c.lastAckSeq >= 3, 10_000, '저장');
    expect(await saved(area)).toBe(3);
  });

  it('[F-757][BH-model-249] 내용이 다르면 거절', async () => {
    const s = await source('HR', 2);
    const { area, c } = await withRef(s);
    refresh(c, sourceOf(s, 2, 999));
    await rejected(c, area, 1);
  });

  // 원래 단언 복원(T-P5-403 수정 2 · D-170): 갱신 뒤 옛 판 확정본과 내용까지 똑같이 맞춰 판을 내려도(수동 하향) 일반 공동 편집이면 거절
  it('[F-757][BH-model-249] 옛 판으로 되돌리면 거절', async () => {
    const s = await source('HR', 2);
    const { c, ctl } = await withRef(s);
    refresh(c, sourceOf(s, 2));
    await waitFor(() => c.lastAckSeq >= 2, 10_000, '저장');
    const e = entitiesMap(c.doc).get('e-ref')!;
    c.doc.transact(() => { e.set('name', '코드 v1'); e.set('ref', { area: s, id: 'e-src', ver: 1 }); attrsOf(c.doc, 'e-ref')!.get('c1')!.set('len', 10); });
    await waitFor(() => c.of('reject').length > 0, 10_000, '거절');
    expect(c.of('reject')[0]!.reason).toBe('ref-modified');
    expect(entitiesMap(ctl.document).get('e-ref')!.get('ref')).toMatchObject({ ver: 2 });
  });

  it('[F-757][BH-model-249] 수정 2 D-170 — 한 번도 참조하지 않은 옛 판으로 바꾸면(옛 판 확정본과 내용이 같아도) 거절', async () => {
    const s = await source('HR', 2);
    const area = await w.newArea('HR', `사본${++n}`);
    const c = await open(area);
    // v2로 처음 가져온 사본(v1을 거친 적 없음)
    addEntity(c.doc, { id: 'e-ref', name: '코드 v2', phys: 'TB_CD', ref: { area: s, id: 'e-src', ver: 2 }, attrs: [{ ...attr(20), id: 'c1' }] });
    await waitFor(() => c.lastAckSeq >= 1, 10_000, '첫 저장');
    const ctl = srv.ctls.get(docName(area, 1))!;
    const e = entitiesMap(c.doc).get('e-ref')!;
    c.doc.transact(() => { e.set('name', '코드 v1'); e.set('ref', { area: s, id: 'e-src', ver: 1 }); attrsOf(c.doc, 'e-ref')!.get('c1')!.set('len', 10); });
    await waitFor(() => c.of('reject').length > 0, 10_000, '거절');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.e-ref' }] });
    await ctl.flush();
    expect(entitiesMap(ctl.document).get('e-ref')!.get('ref')).toMatchObject({ ver: 2 });
    expect(await saved(area)).toBe(1);
  });

  // 수정 2 D-170(조정자 결정): 서버는 내용만 보므로 클라이언트 실행 취소와 같은 내용의 수동 하향을 구별할 수 없다 — 일반 공동 편집의 판 내리기는 모두 거절하고,
  // 복원은 실제 이전 상태(체크포인트)를 근거로 넘기는 checkpoint_restore 묶음만 받는다. 수정 1의 ‘클라이언트 실행 취소 저장’ 단언을 이렇게 바꿨다.
  it('[BH-model-559] TP5403-04 D-170 — 사본 둘의 갱신은 한 번에 저장, 클라이언트 실행 취소는 ref-modified 거절, 체크포인트 되돌리기 한 묶음으로 두 사본 복원 저장', async () => {
    const s = await source('HR', 2);
    const { area, c, ctl } = await withRef(s);
    // 둘째 사본 = 원본 'other'(속성 없음 — 확정본 v1 · v2 모두 이름 ‘딴것’)의 v1
    addEntity(c.doc, { id: 'e-ref2', name: '딴것', ref: { area: s, id: 'other', ver: 1 }, attrs: [] });
    await waitFor(() => c.lastAckSeq >= 2 || c.of('reject').length > 0, 10_000, '둘째 사본');
    expect(c.of('reject')).toEqual([]);
    await ctl.flush();
    // 갱신 직전 상태 = 체크포인트
    const cpSeq = await lastSeq(area);
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, $2, 'manual', $3, $4)`, [area, cpSeq, Buffer.from(Y.encodeStateAsUpdate(ctl.document)), SCHEMA_VER]);
    const peer = await open(area, 'mod2');
    const other = (v: number): RefSource => ({ area: s, id: 'other', ver: v, entity: { name: '딴것', phys: '', desc: '', attrs: [] } });
    const um = new Y.UndoManager([entitiesMap(c.doc), relationsMap(c.doc)], { trackedOrigins: new Set(['ref-refresh']) });
    const before = await saved(area);
    expect(refreshRefCopies(c.doc, [{ entityId: 'e-ref', src: sourceOf(s, 2) }, { entityId: 'e-ref2', src: other(2) }], { by: 'mod' }, 'ref-refresh').every((x) => x.ok)).toBe(true);
    await waitFor(() => c.lastAckSeq > 2 || c.of('reject').length > 0, 10_000, '갱신 저장');
    expect(c.of('reject')).toEqual([]);
    expect(await saved(area)).toBe(before + 1);
    await waitFor(() => (entitiesMap(peer.doc).get('e-ref2')?.get('ref') as { ver?: number } | undefined)?.ver === 2, 10_000, '다른 편집자 — 갱신');
    // 클라이언트 실행 취소 = 일반 편집의 판 내리기 → 거절(저장 안 됨)
    um.undo();
    await waitFor(() => c.of('reject').length > 0, 10_000, '실행 취소 거절');
    expect(c.of('reject')[0]!.reason).toBe('ref-modified');
    await ctl.flush();
    expect(await saved(area)).toBe(before + 1);
    for (const id of ['e-ref', 'e-ref2']) expect(entitiesMap(ctl.document).get(id)!.get('ref')).toMatchObject({ ver: 2 });
    // 체크포인트 되돌리기(checkpoint_restore) 한 묶음 — 근거 = 그 시점 상태의 사본 ref · 내용
    const r = await post(area, {
      kind: 'checkpoint_restore', requestKey: checkpointRestoreRequestKey(area, 1, 'mod', randomUUID()), baseSeq: await lastSeq(area),
      expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') },
      origin: { ip: '127.0.0.1', ua: null, requestId: null },
      audit: { act: '작업본 전체 되돌리기', kind: 'work', target: `${area}:1`, why: '시점', sysCode: 'HR' },
      payload: { source: { kind: 'checkpoint', seq: cpSeq, cpKind: 'manual' }, mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await saved(area)).toBe(before + 2);
    for (const id of ['e-ref', 'e-ref2']) expect(entitiesMap(ctl.document).get(id)!.get('ref')).toMatchObject({ ver: 1 });
    expect(entitiesMap(ctl.document).get('e-ref')!.get('name')).toBe('코드 v1');
    await waitFor(() => (entitiesMap(peer.doc).get('e-ref')?.get('ref') as { ver?: number } | undefined)?.ver === 1, 10_000, '다른 편집자 — 복원');
    await waitFor(() => (entitiesMap(peer.doc).get('e-ref2')?.get('ref') as { ver?: number } | undefined)?.ver === 1, 10_000, '다른 편집자 — 복원 둘째');
    expect(attrsOf(peer.doc, 'e-ref')!.get('c1')!.get('len')).toBe(10);
  });

  it('[BH-model-249] 수정 2 TP5403-03 — 확정본의 W2 칸(cls · lv · ty · uks · ix · sec · codeId)이 있는 원본도 서버와 같은 변환(refSourceFromSnapshot)으로 갱신하면 받는다', async () => {
    const SEC = { kind: 'unique', enc: null, basis: null, why: '주민번호' };
    const area0 = await w.newArea('HR', `원본${++n}`);
    const ent = (v: number) => ({ id: 'e-src', name: `코드 v${v}`, phys: 'TB_CD', desc: '', ...(v > 1 ? { cls: 'K', lv: 'essential', ty: 'added', uks: [['sa']], ix: [{ n: 'IX_CD', c: ['sa'] }] } : {}),
      attrs: [{ ...attr(v * 10), ...(v > 1 ? { sec: SEC, codeId: 'CD01' } : {}) }] });
    for (let v = 1; v <= 2; v++) {
      if (v > 1) await w.sql(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, $2, 'edit', $3)`, [area0, v, v - 1]);
      const body = JSON.stringify({ entities: [ent(v)], relations: [], views: [], memos: [] });
      const [sn] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, $2, $3, $4, 1, 'mod', $5) returning id`,
        [area0, v, createHash('sha256').update(`${area0}w2${v}`).digest('hex'), body, defaultCheckPolicy().ver]);
      await w.sql(`update model.model_versions set state = 'confirmed', snapshot_id = $3 where area_id = $1 and ver = $2`, [area0, v, sn!.id]);
    }
    const { c, ctl } = await withRef(area0);
    // 웹 갱신 · 가져오기가 쓰는 변환(서버 sourceEntity와 같은 함수)
    refresh(c, { area: area0, id: 'e-src', ver: 2, entity: refSourceFromSnapshot(ent(2))! });
    await waitFor(() => c.lastAckSeq >= 2 || c.of('reject').length > 0, 10_000, '저장');
    expect(c.of('reject')).toEqual([]);
    await ctl.flush();
    const e = entitiesMap(ctl.document).get('e-ref')!;
    expect(e.get('ref')).toMatchObject({ ver: 2 });
    expect([e.get('cls'), e.get('lv'), e.get('ty'), e.get('uks'), e.get('ix')]).toEqual(['K', 'essential', 'added', [['c1']], [{ n: 'IX_CD', c: ['c1'] }]]);
    expect([attrsOf(ctl.document, 'e-ref')!.get('c1')!.get('sec'), attrsOf(ctl.document, 'e-ref')!.get('c1')!.get('codeId')]).toEqual([SEC, 'CD01']);
  });

  it('[F-757][BH-model-249] 원본 영역을 볼 수 없는 사람의 갱신은 거절 — 볼 수 있는 사람은 같은 갱신이 된다', async () => {
    const s = await source('FIN', 2);
    await w.sql(`update iam.users set kind = 'out', until = '2099-12-31' where id = 'mod3'`); // 외주 — 담당 시스템(HR)만 본다
    const out = await withRef(s, 'mod3', await w.newSession('mod3'));
    refresh(out.c, sourceOf(s, 2));
    await rejected(out.c, out.area, 1);
    const inn = await withRef(s);
    refresh(inn.c, sourceOf(s, 2));
    await waitFor(() => inn.c.lastAckSeq >= 2, 10_000, '저장');
  });

  /** 외주 mod3 — 담당 HR · FIN으로 접속해 FIN 원본의 참조 사본을 만든다 */
  async function outsider() {
    const s = await source('FIN', 2);
    await w.sql(`update iam.users set kind = 'out', until = '2099-12-31' where id = 'mod3'`);
    await w.sql(`insert into iam.user_systems (user_id, system_code) values ('mod3', 'FIN') on conflict do nothing`);
    return { s, ...(await withRef(s, 'mod3', await w.newSession('mod3'))) };
  }
  const dropFin = () => w.sql(`delete from iam.user_systems where user_id = 'mod3' and system_code = 'FIN'`);

  it('[F-757][BH-model-249] TP3041-01 세션은 살아 있는데 담당 시스템만 줄었으면(알림 · rev 바뀜 없음) — 원본을 볼 수 없으니 거절', async () => {
    const { s, c, area } = await outsider();
    await dropFin();
    refresh(c, sourceOf(s, 2));
    await rejected(c, area, 1);
    expect(c.closeReasons.filter((r) => r !== '')).toEqual([]);
  });

  it('[F-757][BH-model-249] TP3041-01 원본을 읽은 뒤 서버 묶음을 기다렸으면 권한을 다시 읽는다', async () => {
    const { s, c, area, ctl } = await outsider();
    const real = srv.store.refSources.bind(srv.store);
    const ends: (() => void)[] = [];
    const spy = vi.spyOn(srv.store, 'refSources').mockImplementation(async (...q) => {
      const r = await real(...q);
      if (ends.length === 0) ends.push(await ctl.batchBegin(Date.now() + 30_000)); // 첫 조회가 끝나자마자 묶음이 쓰기 문을 닫는다
      return r;
    });
    refresh(c, sourceOf(s, 2));
    await waitFor(() => ends.length > 0, 10_000, '묶음 시작');
    await dropFin();
    ends[0]!();
    await rejected(c, area, 1);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('[F-757][BH-model-249] 원본 영역이 지워졌거나 그 판이 없거나 확정본이 아니면 거절', async () => {
    const gone = await source('HR', 2);
    const a = await withRef(gone);
    await w.sql(`update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days' where id = $1`, [gone]);
    refresh(a.c, sourceOf(gone, 2));
    await rejected(a.c, a.area, 1);
    const one = await source('HR', 1);
    const b = await withRef(one);
    refresh(b.c, sourceOf(one, 2));
    await rejected(b.c, b.area, 1);
    const rev = await source('HR', 2, 'review');
    const d = await withRef(rev);
    refresh(d.c, sourceOf(rev, 2));
    await rejected(d.c, d.area, 1);
  });

  /** 원본 조회를 free를 부를 때까지 붙든다 */
  function holdLookup() {
    const real = srv.store.refSources.bind(srv.store);
    let free!: () => void;
    const gate = new Promise<void>((r) => { free = r; });
    const spy = vi.spyOn(srv.store, 'refSources').mockImplementation(async (...q) => { await gate; return real(...q); });
    return { spy, free };
  }

  it('[F-757][BH-model-249] 원본을 읽는 동안 — 같은 사람의 뒤 편집은 갱신 뒤에, 다른 사람의 편집은 기다리지 않고 반영', async () => {
    const s = await source('HR', 2);
    const { area, c, ctl } = await withRef(s);
    const peer = await open(area, 'mod2');
    const { spy, free } = holdLookup();
    refresh(c, sourceOf(s, 2));
    addEntity(c.doc, { id: 'after', name: '갱신 뒤' });
    await waitFor(() => spy.mock.calls.length === 1, 10_000, '조회 시작');
    addEntity(peer.doc, { id: 'peer', name: '다른 사람' });
    await waitFor(() => peer.lastAckSeq >= 2, 5_000, '다른 사람 저장');
    expect([entitiesMap(ctl.document).has('peer'), entitiesMap(ctl.document).has('after')]).toEqual([true, false]);
    free();
    await waitFor(() => c.lastAckSeq >= 4, 10_000, '저장');
    const seqOf = async (re: string) => Number((await w.sql<{ seq: string }>(`select max(seq) as seq from model.item_changes where area_id = $1 and item_key ~ $2`, [area, re]))[0]!.seq);
    const [p, r, a] = [await seqOf('peer'), await seqOf('e-ref'), await seqOf('after')];
    expect([p, r, a]).toEqual([2, 3, 4]);
    expect(c.of('reject')).toEqual([]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect([ctl.stats.unjudged, ctl.stats.drift]).toEqual([0, 0]);
  });

  it('[F-1142][F-1173] 두 편집자가 같은 참조 사본을 동시에 같은 새 판으로 갱신 — 원본을 읽는 틈에 겹쳐도 둘 다 거절 · 읽기 전용 없이 새 판 하나로', async () => {
    const s = await source('HR', 2);
    const { area, c, ctl } = await withRef(s);
    const peer = await open(area, 'mod2');
    await waitFor(() => entitiesMap(peer.doc).has('e-ref'), 10_000, '다른 편집자 동기화');
    const { spy, free } = holdLookup();
    refresh(c, sourceOf(s, 2));
    await waitFor(() => spy.mock.calls.length === 1, 10_000, '첫 조회 시작');
    refresh(peer, sourceOf(s, 2));
    await waitFor(() => spy.mock.calls.length === 2, 10_000, '둘째 조회 시작');
    free();
    await waitFor(() => (c.lastAckSeq >= 2 && peer.lastAckSeq >= 2) || c.of('reject').length + peer.of('reject').length > 0, 10_000, '둘 다 저장');
    expect([c.of('reject'), peer.of('reject')]).toEqual([[], []]);
    expect([c.readOnly, peer.readOnly]).toEqual([false, false]);
    await ctl.flush();
    for (const d of [ctl.document, c.doc, peer.doc]) {
      const e = entitiesMap(d).get('e-ref')!;
      expect(e.get('ref')).toMatchObject({ ver: 2 });
      expect(e.get('name')).toBe('코드 v2');
      expect(attrsOf(d, 'e-ref')!.size).toBe(1);
    }
    expect([ctl.stats.unjudged, ctl.stats.drift]).toEqual([0, 0]);
  });

  it('[F-757] 원본을 읽는 동안 세션이 끝나면 갱신을 버린다', async () => {
    const s = await source('HR', 2);
    const tok = await w.newSession('mod2');
    const { area, c, ctl } = await withRef(s, 'mod2', tok);
    const { spy, free } = holdLookup();
    refresh(c, sourceOf(s, 2));
    await waitFor(() => spy.mock.calls.length === 1, 10_000, '조회 시작');
    await w.sql(`delete from iam.sessions where id = $1`, [createHash('sha256').update(tok).digest('hex')]);
    free();
    await waitFor(() => c.closeReasons.some((r) => r !== ''), 10_000, '닫힘');
    expect(c.closeReasons.find((r) => r !== '')).toBe('session-revoked');
    await ctl.flush();
    expect(await saved(area)).toBe(1);
  });

  it('[F-1148][F-757] 원본 조회가 세션을 읽은 뒤 로그아웃이 커밋되고 회수 알림이 적용보다 늦어도 — 갱신을 버리고 닫는다(TP6G6B3-02)', async () => {
    const s = await source('HR', 2);
    const tok = await w.newSession('mod2');
    const { area, c, ctl } = await withRef(s, 'mod2', tok);
    const real = srv.store.refSources.bind(srv.store);
    // 조회(REPEATABLE READ 스냅샷)는 살아 있는 세션을 읽고 끝난다 → 결과를 돌려주기 전에 로그아웃 커밋(알림은 아직 오지 않음)
    const spy = vi.spyOn(srv.store, 'refSources').mockImplementation(async (...q) => {
      const r = await real(...q);
      expect(r.session).not.toBeNull();
      await w.sql(`delete from iam.sessions where id = $1`, [createHash('sha256').update(tok).digest('hex')]);
      return r;
    });
    refresh(c, sourceOf(s, 2));
    await waitFor(() => c.closeReasons.some((r) => r !== '') || c.lastAckSeq >= 2, 10_000, '닫힘 또는 저장');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(c.closeReasons.find((r) => r !== '')).toBe('session-revoked');
    await ctl.flush();
    expect(await saved(area)).toBe(1);
    expect(entitiesMap(ctl.document).get('e-ref')!.get('ref')).toMatchObject({ ver: 1 });
  });

  it('[F-757] 원본을 읽는 동안 마지막 편집자가 나가도 갱신은 저장되고 문서는 내려간다', async () => {
    const s = await source('HR', 2);
    const { area, c } = await withRef(s);
    const { spy, free } = holdLookup();
    refresh(c, sourceOf(s, 2));
    await waitFor(() => spy.mock.calls.length === 1, 10_000, '조회 시작');
    c.destroy();
    await new Promise((r) => setTimeout(r, 800));
    expect(srv.ctls.has(docName(area, 1))).toBe(true);
    free();
    await waitFor(() => !srv.ctls.has(docName(area, 1)), 10_000, '내림');
    expect(await saved(area)).toBe(2);
  });

  it('[F-757] 원본을 읽지 못하면(DB 오류) 저장하지 않고 연결을 닫는다', async () => {
    const s = await source('HR', 2);
    const { area, c } = await withRef(s);
    const spy = vi.spyOn(srv.store, 'refSources').mockRejectedValue(new Error('DB 오류'));
    refresh(c, sourceOf(s, 2));
    await waitFor(() => c.closeReasons.some((r) => r !== ''), 10_000, '닫힘');
    expect(c.closeReasons.find((r) => r !== '')).toBe('load-failed');
    expect(spy).toHaveBeenCalled();
    c.destroy();
    expect(await saved(area)).toBe(1);
  });

  it('[F-757] 참조 사본을 건드리지 않는 갱신 · 손편집은 원본을 조회하지 않는다', async () => {
    const s = await source('HR', 2);
    const { c } = await withRef(s);
    const spy = vi.spyOn(srv.store, 'refSources');
    addEntity(c.doc, { id: 'plain', name: '보통' });
    await waitFor(() => c.lastAckSeq >= 2, 10_000, '저장');
    entitiesMap(c.doc).get('e-ref')!.set('name', '손편집');
    await waitFor(() => c.of('reject').length > 0, 10_000, '거절');
    expect(spy).not.toHaveBeenCalled();
  });
});
