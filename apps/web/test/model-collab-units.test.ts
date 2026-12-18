// T-P2-406w 단위 시험 — 공동 편집 세션 상태 기계(collab/session.ts) · 쓰기 메시지 판별 · 미저장 떼기 · 송신 차단 · 타이머 소유(F-468) · 활동 요청(F-393) · 되돌리기 검증(F-474)
// 수정 1: 세션은 가짜 서버(collabFake.ts — apps/collab 계약대로 ACK를 보내거나 안 보냄)와만 대화한다. ACK를 시험이 직접 넣지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import { applyFkPlan, createDoc, docName, entitiesMap, fromSnapshot, liveItems, validateUpdate } from '@neodb/model-doc';
import { canUser } from '@neodb/rules';
import { createSession, writeKind, heldSince, confirmSaveOf, BACKOFF, RO } from '../src/pages/model/collab/session';
import { createActivity, ACTIVITY_GAP } from '../src/pages/model/collab/activity';
import { LOCAL, REMOTE, memoryPort, sessionName, type SessionEvent, type TouchResult } from '../src/pages/model/collabPort';
import { editAccessOf } from '../src/pages/model/modelRules';
import * as ed from '../src/pages/model/edits';
import { meToActor, rulesCtxFor } from '../src/session/access';
import { meOf } from './fixtures';
import { sampleSnapshot } from './modelFixtures';
import { FakeServer } from './collabFake';

const AREA = '0b6f3c1e-2d4a-4b8e-9c1f-3a5d7e9f1b2c';
const NAME = docName(AREA, 3);
const META = { systemCode: 'ERP', area: AREA, ver: 3 };

/** 클라이언트가 보내는 원시 메시지 — [문서 이름][종류]([동기화 하위형]) */
function raw(type: number, sub?: number, name = NAME): Uint8Array {
  const e = encoding.createEncoder();
  encoding.writeVarString(e, name);
  encoding.writeVarUint(e, type);
  if (sub !== undefined) encoding.writeVarUint(e, sub);
  encoding.writeVarUint8Array(e, new Uint8Array([0, 0]));
  return encoding.toUint8Array(e);
}
const UPDATE = () => raw(0, 2);
const STEP2 = () => raw(4, 1);
const STEP1 = () => raw(0, 0);
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

function setup(o: { openState?: 'edit' | 'review' | 'confirmed'; ro?: boolean; touch?: () => Promise<TouchResult> } = {}) {
  const srv = new FakeServer(NAME, (d) => Y.applyUpdate(d, Y.encodeStateAsUpdate(fromSnapshot(sampleSnapshot({ meta: META })))));
  srv.roUser = !!o.ro;
  const ui = new Y.Doc();
  const { session } = createSession({ doc: ui, name: NAME, makeLink: srv.makeLink, openState: o.openState ?? 'edit', ...(o.touch ? { touch: o.touch } : {}) });
  const events: SessionEvent[] = [];
  session.onEvent((e) => events.push(e));
  const st = () => session.getState();
  let n = 0;
  /** 내 편집 한 건(고객 설명) */
  const edit = (desc = `d${(n += 1)}`) => ui.transact(() => (entitiesMap(ui).get('e-cust') as Y.Map<unknown>).set('desc', desc), LOCAL);
  const conn = () => srv.last;
  /** 서버 문서의 고객 설명 */
  const srvDesc = () => (entitiesMap(srv.doc).get('e-cust') as Y.Map<unknown>).get('desc');
  return { srv, ui, session, events, st, edit, conn, srvDesc };
}
/** 송신 바이트에 이 클라이언트의 [from, to) 항목이 들어 있나 */
const carries = (payload: Uint8Array, client: number, clock: number) => {
  const { from, to } = Y.parseUpdateMeta(payload);
  return (from.get(client) ?? Infinity) <= clock && clock < (to.get(client) ?? -1);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 8, 9, 5));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('쓰기 메시지 판별 · 문서 이름', () => {
  it('[ARCH-13.1] 동기화 2단계 · 갱신(Sync · SyncReply)만 쓰기 — 1단계 · 인식 정보 · 다른 문서는 아님', () => {
    expect(writeKind(UPDATE(), NAME)).toBe('update');
    expect(writeKind(raw(0, 1), NAME)).toBe('step2');
    expect(writeKind(STEP2(), NAME)).toBe('step2');
    expect(writeKind(raw(4, 2), NAME)).toBe('update');
    expect(writeKind(STEP1(), NAME)).toBeNull();
    expect(writeKind(raw(1), NAME)).toBeNull();
    expect(writeKind(raw(5), NAME)).toBeNull();
    expect(writeKind(raw(0, 2, docName(AREA, 4)), NAME)).toBeNull();
    expect(writeKind(new Uint8Array([9]), NAME)).toBeNull();
    expect(writeKind(new Uint8Array([200]), NAME)).toBeNull();
  });
  it('[ARCH-13.1] 화면의 문서 이름 = model-doc 정규형 · 형식 밖 id는 그대로(포트가 not-found로)', () => {
    expect(sessionName(AREA.toUpperCase(), 3)).toBe(`model:${AREA}:3`);
    expect(sessionName('a1', 3)).toBe('model:a1:3');
  });
});


describe('접속 · 저장 ACK(BH-model-029 · TP2406w-01)', () => {
  it('[BH-model-029][ARCH-13.1] synced만 · state만으로는 접속 완료 아님 — 둘 다 와야 online · 그 전 편집 막음', () => {
    const t = setup();
    expect(t.conn().connects).toBe(1);
    expect(t.st().conn).toBe('connecting');
    expect(t.st().readOnly).toBe(RO.connecting);
    t.conn().open = true;
    t.conn().feed.synced();
    expect(t.st().conn).toBe('connecting');
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().conn).toBe('online');
    expect(t.st().readOnly).toBeNull();
    const u = setup();
    u.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(u.st().conn).toBe('connecting');
  });
  it('[BH-model-029][TP2406w-01] 첫 접속 — 서버가 2단계 응답을 ACK하기 전에는 저장 중 · ACK 뒤 저장됨(서버)', () => {
    const t = setup();
    t.srv.deferAcks = true;
    t.srv.accept();
    expect(t.st().conn).toBe('online');
    expect(t.conn().delivered.map((a) => a.kind)).toEqual(['step2']);
    expect(t.st().pending).toBe(1);
    expect(t.st().save.kind).toBe('run');
    t.srv.flush();
    expect(t.st().save.kind).toBe('ok');
    expect(t.st().pending).toBe(0);
    expect(liveItems(t.ui).entities.map((e) => e.id)).toContain('e-cust');
  });
  it('[BH-model-029] 편집 3건 — 서버 ACK가 다 올 때까지 저장 중 · 다 오면 저장됨(서버) · ACK 시각 · 서버 문서에 반영', () => {
    const t = setup();
    t.srv.accept();
    expect(t.st().save.kind).toBe('ok');
    t.srv.deferAcks = true;
    t.edit('a');
    t.edit('b');
    t.edit('c');
    expect(t.st().save.kind).toBe('run');
    expect(t.st().unsaved).toBe(3);
    expect(t.st().pending).toBe(3);
    vi.setSystemTime(new Date(2026, 11, 8, 9, 7));
    // 배치 경계는 서버가 정한다(F-569) — 첫 편집이 저장 중인 동안 온 b · c는 다음 배치 하나(n=2 ACK 한 번)
    t.srv.flush(1);
    expect(t.st().save.kind).toBe('run');
    expect(t.st().unsaved).toBe(2);
    vi.setSystemTime(new Date(2026, 11, 8, 9, 8));
    t.srv.flush();
    expect(t.st().save).toMatchObject({ kind: 'ok', why: null, retry: false });
    expect(t.st().save.at!.getMinutes()).toBe(8);
    expect(t.st().ackSeq).toBe(t.srv.seq);
    expect(t.srvDesc()).toBe('c');
  });
  it('[F-1770][BH-model-036] 저장 미룸(deferSave) — 미루는 동안 편집은 문서에 반영되지만 서버로 보내지 않음(저장 중) · 풀면 쌓인 편집을 한 번에 보내 저장됨(서버)', () => {
    const t = setup();
    t.srv.accept();
    expect(t.st().save.kind).toBe('ok');
    t.session.deferSave!(true);
    t.edit('a');
    t.edit('b');
    expect(t.ui.getMap('entities').get('e-cust')).toBeTruthy();
    expect((entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('b');
    expect(t.srvDesc()).not.toBe('b');
    expect(t.st().unsaved).toBe(2);
    expect(t.st().save.kind).toBe('run');
    t.session.deferSave!(false);
    expect(t.srvDesc()).toBe('b');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  /** 고객 엔터티의 다른 칸에 쓰기(덮어쓰기 GC로 크기가 줄지 않게 칸마다 따로) */
  const setCust = (t: ReturnType<typeof setup>, key: string, v: string) => t.ui.transact(() => (entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).set(key, v), LOCAL);
  const srvCust = (t: ReturnType<typeof setup>, key: string) => (entitiesMap(t.srv.doc).get('e-cust') as Y.Map<unknown>).get(key);
  it('[TP6404-01][F-1770][BH-model-036][BH-model-030] 창을 열기 전 편집이 rate-limited — 창이 열린 채로 새 연결에서 떼어 둔 갱신이 적용 · 편집 가능 · 창 연 뒤 새 편집만 보류', () => {
    const t = setup();
    t.srv.accept();
    t.srv.rateLimitNext = true;
    t.edit('늦춰진 편집');
    expect(t.st().readOnly).toBe(RO.rateWait);
    t.session.deferSave!(true); // 해소 창 열림
    vi.advanceTimersByTime(BACKOFF[1]!);
    t.srv.accept();
    // 미룸과 무관하게 재시도 갱신이 적용 · 저장되고 조회 전용이 풀린다
    expect(t.conn().delivered.map((a) => a.kind)).toEqual(['step2', 'update']);
    expect(t.srvDesc()).toBe('늦춰진 편집');
    expect(t.st().readOnly).toBeNull();
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
    // 창 연 뒤 새 편집 — 보류(서버로 가지 않음 · 미저장 1)
    const sent = t.conn().delivered.length;
    t.edit('창 연 뒤');
    expect(t.conn().delivered).toHaveLength(sent);
    expect(t.srvDesc()).toBe('늦춰진 편집');
    expect(t.st()).toMatchObject({ unsaved: 1, save: { kind: 'run' } });
    t.session.deferSave!(false);
    expect(t.srvDesc()).toBe('창 연 뒤');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' }, readOnly: null });
    expect(t.srv.rejects).toEqual(['rate-limited']);
  });
  it('[TP6404-01][F-1770][BH-model-036][BH-model-130] 끊긴 동안 쌓인 편집은 창이 열린 채로 재접속하면 보냄 · 창 연 뒤 편집은 섞지 않고 보류', () => {
    const t = setup();
    t.srv.accept();
    t.srv.close(t.conn(), '');
    setCust(t, 'desc', '끊긴 동안');
    t.session.deferSave!(true);
    setCust(t, 'note', '창 연 뒤');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(srvCust(t, 'desc')).toBe('끊긴 동안');
    expect(srvCust(t, 'note')).toBeUndefined();
    expect(t.st()).toMatchObject({ unsaved: 1, save: { kind: 'run' } });
    t.session.deferSave!(false);
    expect(srvCust(t, 'note')).toBe('창 연 뒤');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  it('[TP6404-02][F-1770][BH-model-036] 창을 닫으면 보류 편집을 합치지 않고 하나씩 순서대로 보냄 — 각각 상한 이하 · 합치면 초과여도 모두 저장 · 세션 유지', () => {
    const t = setup();
    t.srv.accept();
    t.srv.maxUpdateBytes = 4000;
    t.session.deferSave!(true);
    const clocks: number[] = [];
    for (const [k, ch] of [['a', 'ㄱ'], ['b', 'ㄴ'], ['c', 'ㄷ']] as const) {
      clocks.push(Y.getState(t.ui.store, t.ui.clientID));
      setCust(t, k, ch.repeat(800));
    }
    // 합치면 상한(4000바이트)을 넘는다
    expect(Y.encodeStateAsUpdate(t.ui, Y.encodeStateVector(t.srv.doc)).byteLength).toBeGreaterThan(4000);
    expect(t.st().unsaved).toBe(3);
    const before = t.conn().delivered.length;
    t.session.deferSave!(false);
    const sent = t.conn().delivered.slice(before);    expect(sent.map((a) => a.kind)).toEqual(['update', 'update', 'update']);
    expect(sent.every((a) => a.payload.byteLength <= 4000)).toBe(true);
    // 원래 갱신 단위 · 순서 그대로(a → b → c)
    expect(sent.map((a, i) => carries(a.payload, t.ui.clientID, clocks[i]!))).toEqual([true, true, true]);
    expect(carries(sent[0]!.payload, t.ui.clientID, clocks[1]!)).toBe(false);
    expect(t.srv.rejects).toEqual([]);
    expect([srvCust(t, 'a'), srvCust(t, 'b'), srvCust(t, 'c')].map((v) => (v as string).length)).toEqual([800, 800, 800]);
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' }, readOnly: null, lock: null });
    expect(t.events).toEqual([]);
  });
  it('[TP6404-02][F-1770] 창을 닫는 사이 끊겨 있으면 보류 편집은 끊김 길로 — 재접속 뒤 보냄', () => {
    const t = setup();
    t.srv.accept();
    t.session.deferSave!(true);
    setCust(t, 'a', '창 안 편집');
    t.srv.close(t.conn(), '');
    t.session.deferSave!(false);
    expect(srvCust(t, 'a')).toBeUndefined();
    expect(t.st()).toMatchObject({ unsaved: 1, save: { kind: 'err', why: '연결 끊김' } });
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(srvCust(t, 'a')).toBe('창 안 편집');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  it('[F-1770][BH-model-036][T-P2-406r] 창이 열린 동안의 보류 편집도 복구 사본(keepSource)에 담긴다', () => {
    const t = setup();
    t.srv.accept();
    t.session.deferSave!(true);
    const clock = Y.getState(t.ui.store, t.ui.clientID);
    setCust(t, 'a', '보류 편집');
    const k = t.session.keepSource!()!;
    expect(k).not.toBeNull();
    expect(carries(k.update, t.ui.clientID, clock)).toBe(true);
    // 서버본에 복구 사본을 얹으면 보류 편집이 돌아온다
    const d = new Y.Doc();
    Y.applyUpdate(d, Y.encodeStateAsUpdate(t.srv.doc));
    Y.applyUpdate(d, k.update);
    expect((entitiesMap(d).get('e-cust') as Y.Map<unknown>).get('a')).toBe('보류 편집');
  });
  it('[TP6404-03][F-1770] 메모리 포트 — 창을 열기 전 편집의 ACK 타이머는 창 연 뒤 편집을 저장 처리하지 않음', () => {
    const port = memoryPort({ ackDelay: 50, seed: sampleSnapshot() });
    const s = port.open('model:a1:3', META, null);
    const c0 = Y.getState(s.doc.store, s.doc.clientID);
    s.doc.transact(() => s.doc.getMap('entities').set('x', 1), LOCAL);
    s.deferSave!(true);
    s.doc.transact(() => s.doc.getMap('entities').set('y', 1), LOCAL);
    vi.advanceTimersByTime(50);
    expect(s.getState()).toMatchObject({ unsaved: 1, save: { kind: 'run' } });
    // 확인되지 않은 것 = 창 연 뒤 편집(y)뿐 — 창 열기 전 편집(x)은 그 타이머로 저장됨
    const k = s.keepSource!()!;
    expect(carries(k.update, s.doc.clientID, c0)).toBe(false);
    expect(carries(k.update, s.doc.clientID, c0 + 1)).toBe(true);
    s.deferSave!(false);
    vi.advanceTimersByTime(50);
    expect(s.getState()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
    s.close();
  });
  it('[TP6404-RR1-01][F-1770][BH-model-036] 재접속 뒤 끊긴 동안 편집 · 보류 편집 프레임마다 제 몫만 — 마지막 보류 프레임 ACK를 잃으면 미저장 1 · 복구 사본에 남음(끊겨도)', () => {
    const t = setup();
    t.srv.accept();
    t.srv.close(t.conn(), '');
    setCust(t, 'o1', '끊긴 동안 1');
    setCust(t, 'o2', '끊긴 동안 2');
    t.session.deferSave!(true);
    setCust(t, 'w1', '창 안 1');
    const c2 = Y.getState(t.ui.store, t.ui.clientID);
    setCust(t, 'w2', '창 안 2');
    expect(t.st().unsaved).toBe(4);
    t.session.deferSave!(false);
    t.srv.deferAcks = true;
    const before = t.conn().delivered.length;
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(t.conn().delivered.slice(before).map((a) => a.kind)).toEqual(['step2', 'update', 'update', 'update']);
    t.srv.pending.pop(); // 마지막 보류 프레임(w2)의 ACK 자리를 잃음
    t.srv.flush();
    expect(t.st().unsaved).toBe(1);
    const k = t.session.keepSource!();
    expect(k).not.toBeNull();
    expect(carries(k!.update, t.ui.clientID, c2)).toBe(true);
    t.srv.close(t.conn(), '');
    const k2 = t.session.keepSource!();
    expect(k2).not.toBeNull();
    expect(carries(k2!.update, t.ui.clientID, c2)).toBe(true);
    expect(t.st().unsaved).toBe(1);
  });
  it('[TP6404-RR1-02][F-1770][BH-model-036][BH-model-030] 창 연 뒤 rate-limited — 재시도 전 복구 사본 · held에 창 전 편집과 보류 편집 둘 다 · 재시도는 창 전 편집만, 보류 편집은 창을 닫은 뒤', () => {
    const t = setup();
    t.srv.accept();
    const id = t.ui.clientID;
    t.srv.loseNext = true;
    const cp = Y.getState(t.ui.store, id);
    setCust(t, 'p', '창 전 편집');
    t.session.deferSave!(true);
    const cd = Y.getState(t.ui.store, id);
    setCust(t, 'd', '보류 편집');
    t.conn().notice({ t: 'reject', reason: 'rate-limited', seq: t.srv.seq, sv: b64(Y.encodeStateVector(t.srv.doc)) });
    expect(t.st().readOnly).toBe(RO.rateWait);
    const k = t.session.keepSource!()!;
    expect([carries(k.update, id, cp), carries(k.update, id, cd)]).toEqual([true, true]);
    expect([carries(t.st().held!, id, cp), carries(t.st().held!, id, cd)]).toEqual([true, true]);
    vi.advanceTimersByTime(BACKOFF[1]!);
    t.srv.accept();
    expect(srvCust(t, 'p')).toBe('창 전 편집');
    expect(srvCust(t, 'd')).toBeUndefined();
    expect(t.st()).toMatchObject({ unsaved: 1, readOnly: null });
    t.session.deferSave!(false);
    expect(srvCust(t, 'd')).toBe('보류 편집');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  it('[TP6404-RR1-03][F-1770][BH-model-036] 보류 프레임 ACK 전에 끊김 — 새 연결의 2단계에 합쳐 싣지 않고 하나씩 다시 보냄(상한 초과 거부 없음)', () => {
    const t = setup();
    t.srv.accept();
    t.srv.maxUpdateBytes = 4000;
    t.session.deferSave!(true);
    setCust(t, 'a', 'ㄱ'.repeat(800));
    setCust(t, 'b', 'ㄴ'.repeat(800));
    const spy = vi.spyOn(t.srv, 'receive').mockImplementation(() => {});
    t.session.deferSave!(false);
    spy.mockRestore();
    expect(t.st().unsaved).toBe(2);
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(t.srv.rejects).toEqual([]);
    expect(t.conn().delivered.every((a) => a.payload.byteLength <= 4000)).toBe(true);
    expect(t.conn().delivered.map((a) => a.kind)).toEqual(['step2', 'update', 'update']);
    expect([srvCust(t, 'a'), srvCust(t, 'b')].map((v) => (v as string | undefined)?.length)).toEqual([800, 800]);
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  it('[TP6404-RR1-04][F-1770][BH-model-036] 끊긴 동안 편집이 이미 서버에 있음(같은 삭제) — 그 몫을 정리하고 보류 편집을 이어서 보냄 · 저장 표시 정상', () => {
    const t = setup();
    t.srv.accept();
    t.srv.close(t.conn(), '');
    const cust = () => entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>;
    const key = [...cust().keys()][0]!;
    t.ui.transact(() => cust().delete(key), LOCAL);
    t.srv.remote((d) => (entitiesMap(d).get('e-cust') as Y.Map<unknown>).delete(key));
    t.session.deferSave!(true);
    setCust(t, 'w', '창 안 편집');
    t.session.deferSave!(false);
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(srvCust(t, 'w')).toBe('창 안 편집');
    expect(srvCust(t, key)).toBeUndefined();
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  it('[TP6404-RR2-01][BH-model-036] 서버 재시작으로 잃은 다른 사람의 선행 변경을 먼저 보내고 내 보류 편집은 그 프레임 ACK로만 확인', () => {
    const t = setup();
    const a = t.conn();
    t.srv.accept(a);
    const b = createSession({ doc: new Y.Doc(), name: NAME, makeLink: t.srv.makeLink }).session;
    t.srv.accept();
    t.srv.deferAcks = true;
    t.srv.maxUpdateBytes = 4000;
    const cust = (doc: Y.Doc) => entitiesMap(doc).get('e-cust') as Y.Map<unknown>;
    const other = '나'.repeat(600);
    cust(b.doc).set('note', '가'.repeat(600));
    cust(b.doc).set('desc', other);
    expect(cust(t.ui).get('desc')).toBe(other);
    t.session.deferSave!(true);
    const clock = Y.getState(t.ui.store, t.ui.clientID);
    t.edit('내 설명');
    expect(t.srvDesc()).toBe(other);
    t.session.deferSave!(false);
    expect(t.srvDesc()).toBe('내 설명');
    expect(t.st().unsaved).toBe(1);
    b.close();
    t.srv.restart();
    t.srv.close(a, '');
    t.session.deferSave!(true); // 재전송도 창을 다시 닫을 때까지 대기
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(t.srvDesc()).not.toBe('내 설명');
    t.srv.deferAcks = true;
    t.session.deferSave!(false);
    expect.soft(t.srvDesc()).toBe('내 설명');
    expect.soft(t.st()).toMatchObject({ unsaved: 1, save: { kind: 'run' } });
    const copy = t.session.keepSource!();
    expect(copy).not.toBeNull();
    expect(carries(copy!.update, t.ui.clientID, clock)).toBe(true);
    expect(carries(t.st().held!, t.ui.clientID, clock)).toBe(true);
    const frames = t.conn().delivered;
    expect(t.srv.rejects).toEqual([]);
    expect(frames.every((f) => f.payload.byteLength <= 4000)).toBe(true);
    expect(frames.map((f) => carries(f.payload, t.ui.clientID, clock))).toEqual([false, false, true]);
    expect([0, 1].map((c) => carries(frames[1]!.payload, b.doc.clientID, c))).toEqual([true, true]);
    expect(carries(frames.at(-1)!.payload, b.doc.clientID, 1)).toBe(false);
    t.srv.flush(1);
    expect(t.st().unsaved).toBe(1);
    expect(carries(t.session.keepSource!()!.update, t.ui.clientID, clock)).toBe(true);
    t.srv.flush();
    expect(cust(t.srv.persisted).get('desc')).toBe('내 설명');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' }, held: null });
    expect(t.session.keepSource!()).toBeNull();
  });
  it('[TP6404-RR2-01][BH-model-036] 첫 동기화에 합쳐진 선행 변경이 상한을 넘으면 분할 없이 두 값과 보류 삭제를 보관한다', () => {
    const t = setup();
    const cust = (doc: Y.Doc) => entitiesMap(doc).get('e-cust') as Y.Map<unknown>;
    const value = '가'.repeat(180_000);
    t.srv.maxUpdateBytes = 1 << 20;
    // 첫 동기화 전에 서버 메모리에만 있는 두 변경(합치면 1 MiB 초과)
    cust(t.srv.doc).set('note', value);
    const desc = '나'.repeat(180_000);
    cust(t.srv.doc).set('desc', desc);
    t.srv.accept();
    t.srv.deferAcks = true;
    t.session.deferSave!(true);
    cust(t.ui).delete('desc');
    t.session.deferSave!(false);
    t.srv.restart();
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.deferAcks = true;
    t.srv.accept();
    t.srv.flush();
    expect(t.conn().delivered.map((f) => f.kind)).toEqual(['step2']);
    expect(t.srv.rejects).toEqual([]);
    expect(t.st()).toMatchObject({ unsaved: 1, save: { kind: 'err', why: '서버 저장 실패', retry: true } });
    for (const copy of [t.st().held!, t.session.keepSource!()!.update]) {
      const values = Y.decodeUpdate(copy).structs.flatMap((s) => s instanceof Y.Item ? s.content.getContent() : []);
      expect(values.includes(value)).toBe(true);
      expect(values.includes(desc)).toBe(true);
      const restored = new Y.Doc();
      Y.applyUpdate(restored, Y.encodeStateAsUpdate(t.srv.persisted));
      Y.applyUpdate(restored, copy);
      expect(cust(restored).get('note') === value).toBe(true);
      expect(cust(restored).has('desc')).toBe(false);
    }
  });
  it('[TP6404-RR2-01][BH-model-036] 따로 받은 선행 변경 두 개를 한 번에 복원한 뒤 삭제만 담긴 보류 편집을 보낸다', () => {
    const t = setup();
    const cust = (doc: Y.Doc) => entitiesMap(doc).get('e-cust') as Y.Map<unknown>;
    const value = '가'.repeat(170_000);
    t.srv.maxUpdateBytes = 1 << 20;
    const a = t.conn();
    t.srv.accept(a);
    const b = createSession({ doc: new Y.Doc(), name: NAME, makeLink: t.srv.makeLink }).session;
    t.srv.accept();
    t.srv.deferAcks = true;
    cust(b.doc).set('note', value);
    cust(b.doc).set('desc', value);
    t.session.deferSave!(true);
    cust(t.ui).delete('desc');
    t.session.deferSave!(false);
    b.close();
    t.srv.restart();
    t.srv.close(a, '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.deferAcks = true;
    t.srv.accept();
    expect(t.conn().delivered.map((f) => f.kind)).toEqual(['step2', 'update', 'update']);
    expect(Y.decodeUpdate(t.conn().delivered[2]!.payload).structs).toHaveLength(0);
    expect(t.st().unsaved).toBe(1);
    expect(t.session.keepSource!()).not.toBeNull();
    expect(t.conn().delivered.every((f) => f.payload.byteLength <= t.srv.maxUpdateBytes)).toBe(true);
    expect(t.srv.rejects).toEqual([]);
    t.srv.flush();
    expect(cust(t.srv.persisted).has('desc')).toBe(false);
    expect(cust(t.srv.persisted).get('note') === value).toBe(true);
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  it('[TP6404-RR2-01][BH-model-036] 선행 값 하나가 상한보다 커서 재전송할 수 없으면 실패 안내와 복구 사본을 유지한다', () => {
    const t = setup();
    t.srv.maxUpdateBytes = 1 << 20;
    (entitiesMap(t.srv.doc).get('e-cust') as Y.Map<unknown>).set('desc', '가'.repeat(350_000));
    t.srv.accept();
    t.srv.deferAcks = true;
    t.session.deferSave!(true);
    const clock = Y.getState(t.ui.store, t.ui.clientID);
    t.edit('보관할 설명');
    t.session.deferSave!(false);
    t.srv.restart();
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(t.srv.rejects).toEqual([]);
    expect(t.conn().delivered.map((f) => f.kind)).toEqual(['step2']);
    expect(t.st()).toMatchObject({ unsaved: 1, save: { kind: 'err', why: '서버 저장 실패', retry: true } });
    expect(carries(t.st().held!, t.ui.clientID, clock)).toBe(true);
    expect(carries(t.session.keepSource!()!.update, t.ui.clientID, clock)).toBe(true);
  });
  function validatedPair() {
    const t = setup();
    const a = t.conn();
    const b = createSession({ doc: new Y.Doc(), name: NAME, makeLink: t.srv.makeLink }).session;
    t.srv.maxUpdateBytes = 1 << 20;
    const receive = t.srv.receive.bind(t.srv);
    vi.spyOn(t.srv, 'receive').mockImplementation((conn, kind, payload) => {
      const result = validateUpdate(t.srv.doc, payload);
      if (!result.ok) t.srv.rejectNext = result.issues[0]!.code;
      receive(conn, kind, payload);
    });
    t.srv.accept();
    t.srv.deferAcks = true;
    const restart = () => {
      expect(t.srv.rejects).toEqual([]);
      expect(t.st().unsaved).toBe(1);
      b.close();
      t.srv.restart();
      t.srv.close(a, '');
      vi.advanceTimersByTime(BACKOFF[0]!);
      t.srv.accept();
      expect(t.srv.rejects).toEqual([]);
    };
    return { t, a, b, restart };
  }
  it('[TP6404-RR4-01][BH-model-036] 첫 동기화와 개별 갱신으로 받은 선행 설명을 함께 복원한 뒤 내 설명을 저장한다', () => {
    const { t, a, b, restart } = validatedPair();
    const cust = entitiesMap(b.doc).get('e-cust') as Y.Map<unknown>;
    cust.set('desc', '첫 설명');
    t.srv.accept(a);
    expect(srvCust(t, 'desc')).toBe('첫 설명');
    cust.set('desc', '두 번째 설명');
    expect((entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('두 번째 설명');
    t.session.deferSave!(true);
    t.edit('내 설명');
    t.session.deferSave!(false);
    restart();
    expect.soft((entitiesMap(t.srv.persisted).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('내 설명');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
    expect(t.conn().delivered.map((f) => f.kind)).toEqual(['step2', 'update', 'update']);
  });
  it('[TP6404-RR4-02][BH-model-036] 내 보류 편집을 덮어쓴 후속 원격 변경은 선행 복원에 포함하지 않는다', () => {
    const { t, a, b, restart } = validatedPair();
    t.srv.accept(a);
    const cust = entitiesMap(b.doc).get('e-cust') as Y.Map<unknown>;
    cust.set('desc', '첫 설명');
    t.session.deferSave!(true);
    t.edit('내 설명');
    t.session.deferSave!(false);
    expect(cust.get('desc')).toBe('내 설명');
    cust.set('desc', '후속 설명');
    expect((entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('후속 설명');
    restart();
    expect.soft((entitiesMap(t.srv.persisted).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('내 설명');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
    expect(t.conn().delivered.some((f) => carries(f.payload, b.doc.clientID, 1))).toBe(false);
  });
  it('[TP6404-RR4-03][BH-model-036] 창을 연 채 재접속하고 다른 편집을 저장한 뒤에도 원격 엔터티의 설명을 편집할 수 있다', () => {
    const { t, a, b, restart } = validatedPair();
    t.srv.accept(a);
    const id = ed.createEntity(b.doc, { name: '배송', x: 10, y: 20 });
    t.session.deferSave!(true);
    t.edit('창 안 고객 설명');
    restart();
    t.session.deferSave!(false);
    expect(t.srvDesc()).toBe('창 안 고객 설명');
    expect(t.st().unsaved).toBe(0);
    (entitiesMap(t.ui).get(id) as Y.Map<unknown>).set('desc', '창 밖 배송 설명');
    expect(t.srv.rejects).toEqual([]);
    expect.soft(liveItems(t.srv.persisted).entities.find((e) => e.id === id)).toMatchObject({ name: '배송', desc: '창 밖 배송 설명' });
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  function expectWindowRestore(received: '두 창 사이' | '창 열기 전' | '창 열린 동안', large = false) {
    const { t, a, b } = validatedPair();
    t.srv.accept(a);
    const secondWindow = received === '두 창 사이';
    let conn = a;
    if (secondWindow) {
      t.session.deferSave!(true);
      t.srv.close(a, '');
      vi.advanceTimersByTime(BACKOFF[0]!);
      conn = t.srv.last;
      expect(conn).not.toBe(a);
      t.srv.accept(conn);
      expect(t.st().unsaved).toBe(0);
      t.session.deferSave!(false);
    }
    if (received === '창 열린 동안') t.session.deferSave!(true);
    const id = ed.createEntity(b.doc, { name: '배송', x: 10, y: 20 });
    // 약 540 KB씩인 두 설명은 합치면 1 MiB를 넘으므로 서로 다른 엔터티에 둔다.
    if (large) (entitiesMap(b.doc).get(id) as Y.Map<unknown>).set('desc', '가'.repeat(180_000));
    expect(liveItems(t.ui).entities.some((e) => e.id === id)).toBe(true);
    if (received !== '창 열린 동안') t.session.deferSave!(true);
    const desc = large ? '나'.repeat(180_000) : secondWindow ? '내 설명' : '창 밖 배송 설명';
    const edit = () => (entitiesMap(t.ui).get(large ? 'e-cust' : id) as Y.Map<unknown>).set('desc', desc);
    if (secondWindow) {
      edit();
      t.session.deferSave!(false);
      expect(t.st().unsaved).toBe(1);
    }
    // B의 생성 ACK 전 재시작 → A 재접속
    expect(t.srv.rejects).toEqual([]);
    b.close();
    t.srv.restart();
    const persistedBefore = Y.encodeStateAsUpdate(t.srv.persisted);
    t.srv.close(conn, '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    expect(t.srv.last).not.toBe(conn);
    t.srv.deferAcks = secondWindow;
    t.srv.accept();
    expect(t.srv.rejects).toEqual([]);
    if (secondWindow) {
      expect(t.st().unsaved).toBe(1);
    } else {
      expect(liveItems(t.srv.doc).entities.some((e) => e.id === id)).toBe(false);
      expect(t.st().unsaved).toBe(0);
      t.session.deferSave!(false);
      edit();
    }
    const expectSaved = (doc: Y.Doc) => {
      expect(doc.store.pendingStructs).toBeNull();
      const items = liveItems(doc).entities;
      expect(items.find((e) => e.id === id)).toMatchObject({ name: '배송', desc: large ? '가'.repeat(180_000) : desc });
      if (large) expect(items.find((e) => e.id === 'e-cust')).toMatchObject({ desc });
    };
    // ACK 전 또는 저장 실패 시 복구 사본에도 엔터티 생성과 설명이 모두 있어야 한다.
    if (secondWindow || t.srv.rejects.length || t.st().save.kind === 'err') {
      const restored = new Y.Doc();
      Y.applyUpdate(restored, persistedBefore);
      Y.applyUpdate(restored, t.session.keepSource!()!.update);
      expectSaved(restored);
    }
    expect(t.srv.rejects).toEqual([]);
    const frames = t.conn().delivered.filter((f) => f.kind === 'update');
    expect(frames).toHaveLength(2);
    expect(frames.every((f) => f.payload.byteLength <= (1 << 20))).toBe(true);
    const first = new Y.Doc();
    Y.applyUpdate(first, persistedBefore);
    Y.applyUpdate(first, frames[0]!.payload);
    expect(liveItems(first).entities.find((e) => e.id === id)).toMatchObject({ name: '배송' });
    expect(carries(frames[0]!.payload, t.ui.clientID, 0)).toBe(false);
    expect(carries(frames[1]!.payload, t.ui.clientID, 0)).toBe(true);
    expectSaved(t.srv.doc);
    t.srv.flush();
    expect(t.srv.rejects).toEqual([]);
    expectSaved(t.srv.persisted);
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  }
  it('[TP6404-RR5-01][BH-model-036] 첫 창을 편집 없이 재접속 뒤 닫으면 두 번째 창은 그때 문서를 기준으로 — 두 창 사이 원격 엔터티도 복원된다', () => {
    expectWindowRestore('두 창 사이');
  });
  it('[TP6406-01][BH-model-036] 서버가 선행 변경을 잃은 채 빈 창을 닫아도 창 밖 편집 전에 선행 변경을 복원한다', () => {
    expectWindowRestore('창 열기 전');
  });
  it('[TP6406-RR1-01][BH-model-036] 빈 창을 닫은 뒤 첫 일반 편집은 선행 복원과 별도 프레임 — 각각 상한 이하면 둘 다 저장된다', () => {
    expectWindowRestore('창 열기 전', true);
  });
  it('[TP6406-RR2-01][BH-model-036] 빈 창이 열린 동안 받은 원격 엔터티도 창 밖 설명 편집 전에 복원한다', () => {
    expectWindowRestore('창 열린 동안');
  });
  it('[TP6404-RR3-01][BH-model-036] 서버 재시작 뒤 새 엔터티 생성 전체가 한 번에 검증되고 보류한 설명까지 저장된다', () => {
    const { t, a, b, restart } = validatedPair();
    t.srv.accept(a);
    const id = ed.createEntity(b.doc, { name: '배송', x: 10, y: 20 });
    const original = t.conn().delivered.at(-1)!.payload;
    t.session.deferSave!(true);
    (entitiesMap(t.ui).get(id) as Y.Map<unknown>).set('desc', '내 설명');
    t.session.deferSave!(false);
    restart();
    expect(t.conn().delivered.map((f) => f.kind)).toEqual(['step2', 'update', 'update']);
    expect(t.conn().delivered[1]!.payload).toEqual(original);
    expect(liveItems(t.srv.persisted).entities.find((e) => e.id === id)).toMatchObject({ name: '배송', desc: '내 설명' });
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' } });
  });
  function expectParkedPair(t: ReturnType<typeof setup>, unsaved: number, desc: string) {
    expect(t.conn().delivered.map((f) => f.kind)).toEqual(['step2']);
    expect(t.conn().delivered.every((f) => f.payload.byteLength <= (1 << 20))).toBe(true);
    expect(t.srv.rejects).toEqual([]);
    expect(t.st()).toMatchObject({ unsaved, save: { kind: 'err', why: '서버 저장 실패', retry: true } });
    expect(t.session.keepSource!()).not.toBeNull();
    for (const copy of [t.st().held!, t.session.keepSource!()!.update]) {
      const values = Y.decodeUpdate(copy).structs.flatMap((s) => s instanceof Y.Item ? s.content.getContent() : []);
      expect(values.includes('a'.repeat(540_000))).toBe(true);
      expect(values.includes('b'.repeat(540_000))).toBe(true);
      const restored = new Y.Doc();
      Y.applyUpdate(restored, Y.encodeStateAsUpdate(t.srv.persisted));
      Y.applyUpdate(restored, copy);
      const cust = entitiesMap(restored).get('e-cust') as Y.Map<unknown>;
      expect(cust.get('note') === 'a'.repeat(540_000)).toBe(true);
      expect(cust.get('desc')).toBe(desc);
    }
  }
  it.each([540_000, 510_000])('[TP6404-RR3-02][BH-model-036] 선행 값 두 개(각 %i바이트) — 합쳐 상한 초과면 보관, 이하면 rate-limited 뒤 한 프레임으로 재시도한다', (size) => {
    const t = setup();
    const a = t.conn();
    t.srv.accept(a);
    const b = createSession({ doc: new Y.Doc(), name: NAME, makeLink: t.srv.makeLink }).session;
    t.srv.accept();
    t.srv.maxUpdateBytes = 1 << 20;
    t.srv.deferAcks = true;
    const cust = (doc: Y.Doc) => entitiesMap(doc).get('e-cust') as Y.Map<unknown>;
    cust(b.doc).set('note', 'a'.repeat(size));
    cust(b.doc).set('desc', 'b'.repeat(size));
    const originals = t.conn().delivered.slice(1);
    expect(originals).toHaveLength(2);
    t.session.deferSave!(true);
    t.edit('재시도 뒤 설명');
    t.session.deferSave!(false);
    b.close();
    t.srv.restart();
    t.srv.close(a, '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.rateLimitNext = true;
    const first = t.conn();
    t.srv.accept();
    if (size === 540_000) {
      expectParkedPair(t, 1, '재시도 뒤 설명');
      return;
    }
    expect(first.delivered.map((f) => f.kind)).toEqual(['step2', 'update']);
    expect(first.delivered[1]!.payload.byteLength).toBeLessThanOrEqual(1 << 20);
    expect(t.srv.rejects).toEqual(['rate-limited']);
    expect(t.st()).toMatchObject({ unsaved: 1, readOnly: RO.rateWait });
    vi.advanceTimersByTime(BACKOFF[1]!);
    t.srv.accept();
    const frames = t.conn().delivered;
    expect(Math.max(...frames.map((f) => f.payload.byteLength))).toBeLessThanOrEqual(1 << 20);
    expect(frames.map((f) => f.kind)).toEqual(['step2', 'update', 'update']);
    expect(Buffer.from(frames[1]!.payload).equals(first.delivered[1]!.payload)).toBe(true);
    expect([0, 1].map((c) => carries(frames[1]!.payload, b.doc.clientID, c))).toEqual([true, true]);
    expect(t.srv.rejects).toEqual(['rate-limited']);
    expect(cust(t.srv.persisted).get('note') === 'a'.repeat(size)).toBe(true);
    expect(cust(t.srv.persisted).get('desc')).toBe('재시도 뒤 설명');
    expect(t.st()).toMatchObject({ unsaved: 0, save: { kind: 'ok' }, held: null });
  });
  it('[TP6404-RR3-02][BH-model-036] 한 선행 트랜잭션이 상한을 넘으면 쪼개 보내지 않고 보류 편집과 저장 실패 안내를 유지한다', () => {
    const t = setup();
    t.srv.accept();
    const a = t.conn();
    const b = createSession({ doc: new Y.Doc(), name: NAME, makeLink: t.srv.makeLink }).session;
    t.srv.accept();
    t.srv.deferAcks = true;
    const cust = entitiesMap(b.doc).get('e-cust') as Y.Map<unknown>;
    b.doc.transact(() => {
      cust.set('note', 'a'.repeat(540_000));
      cust.set('desc', 'b'.repeat(540_000));
    });
    t.session.deferSave!(true);
    const clock = Y.getState(t.ui.store, t.ui.clientID);
    t.edit('보관할 설명');
    t.session.deferSave!(false);
    b.close();
    t.srv.restart();
    t.srv.maxUpdateBytes = 1 << 20;
    t.srv.close(a, '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(t.conn().delivered.map((f) => f.kind)).toEqual(['step2']);
    expect(t.srv.rejects).toEqual([]);
    expect(t.st()).toMatchObject({ unsaved: 1, save: { kind: 'err', why: '서버 저장 실패', retry: true } });
    expect(carries(t.st().held!, t.ui.clientID, clock)).toBe(true);
    expect(carries(t.session.keepSource!()!.update, t.ui.clientID, clock)).toBe(true);
  });
  it.each([540_000, 510_000])('[TP6404-RR3-02][BH-model-036] 창 전 내 송신 두 개(각 %i바이트)도 재접속 시 상한을 지키고 보류 편집과 따로 확인한다', (size) => {
    const t = setup();
    t.srv.accept();
    t.srv.maxUpdateBytes = 1 << 20;
    t.srv.deferAcks = true;
    setCust(t, 'note', 'a'.repeat(size));
    setCust(t, 'desc', 'b'.repeat(size));
    t.session.deferSave!(true);
    t.edit('마지막 설명');
    t.session.deferSave!(false);
    t.srv.restart();
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.deferAcks = true;
    t.srv.accept();
    expect(t.srv.rejects).toEqual([]);
    if (size === 540_000) {
      t.srv.flush();
      expectParkedPair(t, 3, '마지막 설명');
      return;
    }
    expect(t.conn().delivered.map((f) => f.kind)).toEqual(['step2', 'update', 'update']);
    expect(t.st().unsaved).toBe(3);
    t.srv.pending.pop();
    t.srv.flush();
    expect(t.st().unsaved).toBe(1);
    expect(t.session.keepSource!()).not.toBeNull();
    expect(t.srvDesc()).toBe('마지막 설명');
  });
  it('[TP6404-RR3-02][BH-model-036] 끊긴 동안 쌓여 원래 송신 경계가 없는 초과 변경은 전송하지 않고 보관한다', () => {
    const t = setup();
    t.srv.accept();
    t.srv.maxUpdateBytes = 1 << 20;
    t.srv.close(t.conn(), '');
    const before = t.conn().delivered.length;
    setCust(t, 'note', 'a'.repeat(540_000));
    setCust(t, 'desc', 'b'.repeat(540_000));
    t.session.deferSave!(true);
    t.edit('보관할 설명');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept();
    expect(t.conn().delivered.slice(before).map((f) => f.kind)).toEqual(['step2']);
    expect(t.srv.rejects).toEqual([]);
    expect(t.st()).toMatchObject({ unsaved: 3, save: { kind: 'err', why: '서버 저장 실패', retry: true } });
    expect(t.session.keepSource!()).not.toBeNull();
  });
  it('[TP6404-RR3-02][BH-model-036] 창이 열린 채 서버가 재시작해도 선행 변경을 동기화 응답에 합치지 않는다', () => {
    const t = setup();
    const a = t.conn();
    t.srv.accept(a);
    const b = createSession({ doc: new Y.Doc(), name: NAME, makeLink: t.srv.makeLink }).session;
    t.srv.accept();
    t.srv.maxUpdateBytes = 1 << 20;
    t.srv.deferAcks = true;
    const cust = entitiesMap(b.doc).get('e-cust') as Y.Map<unknown>;
    cust.set('note', 'a'.repeat(540_000));
    cust.set('desc', 'b'.repeat(540_000));
    t.session.deferSave!(true);
    t.edit('창 안 설명');
    b.close();
    t.srv.restart();
    t.srv.close(a, '');
    vi.advanceTimersByTime(BACKOFF[0]!);
    t.srv.accept(a.destroyed ? t.conn() : a);
    expect(t.srv.rejects).toEqual([]);
    expect(t.st().unsaved).toBe(1);
    t.session.deferSave!(false);
    expect((a.destroyed ? t.conn() : a).delivered.every((f) => f.payload.byteLength <= (1 << 20))).toBe(true);
    expectParkedPair(t, 1, '창 안 설명');
  });
  it('[BH-model-029] 다른 사람 편집은 미저장 · 보낸 수에 세지 않고 화면에 반영', () => {
    const t = setup();
    t.srv.accept();
    t.srv.remote((d) => (entitiesMap(d).get('e-cust') as Y.Map<unknown>).set('desc', '남이 고침'));
    expect((entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('남이 고침');
    expect(t.st().unsaved).toBe(0);
    expect(t.st().pending).toBe(0);
    expect(t.st().save.kind).toBe('ok');
  });
  it('[BH-model-037][model.edit][TP2406w-01] 조회 전용 연결 — 2단계 응답을 보내지 않음(서버가 ACK하지 않음) · 저장 중에 머물지 않음', () => {
    const t = setup({ ro: true });
    t.srv.accept();
    expect(t.conn().attempts.map((a) => [a.kind, a.dropped])).toEqual([['step2', true]]);
    expect(t.st().pending).toBe(0);
    expect(t.st().readOnly).toBe(RO.start);
    expect(t.st().save.kind).toBe('ok');
  });
});

describe('브라우저 보관 실패 표지(TP2706f-01)', () => {
  it('[BH-model-129][TP2706f-01] keepFailed = 실패로 확인(markKept(false, true))일 때만 · 낡음(markKept(false))은 표지 유지 · 성공이나 서버 확인이면 풀림', () => {
    const t = setup();
    t.srv.accept();
    t.srv.close(t.conn(), '');
    expect(t.st().keepFailed).toBe(false);
    t.edit('하나');
    // 보관 진행 중 — 아직 실패가 아니다
    expect(t.st().keepFailed).toBe(false);
    t.session.markKept!(false);
    expect(t.st().keepFailed).toBe(false);
    t.session.markKept!(false, true);
    expect(t.st().keepFailed).toBe(true);
    t.session.markKept!(false);
    expect(t.st().keepFailed).toBe(true);
    t.session.markKept!(true);
    expect(t.st()).toMatchObject({ kept: true, keepFailed: false });
    t.session.markKept!(false, true);
    expect(t.st().keepFailed).toBe(true);
    // 다시 연결 → 서버가 확인하면(미확인 0) 풀린다
    vi.advanceTimersByTime(1000);
    t.srv.accept();
    vi.advanceTimersByTime(5000);
    expect(t.st().unsaved).toBe(0);
    expect(t.st().keepFailed).toBe(false);
  });
});

describe('끊김 · 재연결(BH-model-129 · 130 · TP2406w-02)', () => {
  it('[BH-model-129][BH-model-130][TP2406w-02] 네트워크에서 잃은 송신 + 끊긴 동안 그 엔터티를 고침 → 재연결 = 2단계 응답(잃은 것) 다음 갱신 하나(끊긴 동안 것) · incomplete 없음 · 재연결 사건 n 2', () => {
    const t = setup();
    t.srv.accept();
    t.srv.loseNext = true;
    const sv0 = Y.encodeStateVector(t.ui);
    const id = ed.createEntity(t.ui, { name: '상품', x: 0, y: 0 });
    const [lostClient, lostClock] = [...Y.parseUpdateMeta(Y.encodeStateAsUpdate(t.ui, sv0)).from][0]!;
    t.srv.close(t.conn(), '');
    expect(t.st().conn).toBe('offline');
    expect(t.st().others).toEqual([]);
    ed.renameEntity(t.ui, id, '상품정보');
    expect(t.st().save).toMatchObject({ kind: 'err', why: '연결 끊김' });
    expect(t.st().unsaved).toBe(2);
    expect(t.st().readOnly).toBeNull();
    expect(t.conn().queued).toEqual([]); // 끊긴 동안 provider에 쌓이지 않는다
    const before = t.conn().delivered.length;
    vi.advanceTimersByTime(999);
    expect(t.conn().connects).toBe(1);
    vi.advanceTimersByTime(1);
    expect(t.conn().connects).toBe(2);
    t.srv.accept();
    const again = t.conn().delivered.slice(before);
    expect(again.map((a) => a.kind)).toEqual(['step2', 'update']);
    expect(carries(again[0]!.payload, lostClient, lostClock)).toBe(true);
    expect(t.srv.rejects).toEqual([]);
    expect(liveItems(t.srv.doc).entities.find((e) => e.id === id)?.name).toBe('상품정보');
    expect(t.events).toEqual([{ t: 'reconnected', n: 2, ok: true }]);
    expect(t.st().save.kind).toBe('ok');
  });
  it('[BH-model-130] 끊김 → 편집 0건 → [다시 연결] = 즉시 연결 · 재연결 사건(n 0)', async () => {
    const t = setup();
    t.srv.accept();
    t.srv.close(t.conn(), 'server-shutdown');
    const p = t.session.reconnect();
    expect(t.conn().connects).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
    t.srv.accept();
    await expect(p).resolves.toEqual({ n: 0, ok: true });
    expect(t.events).toEqual([{ t: 'reconnected', n: 0, ok: true }]);
  });
  it('[BH-model-130] 재연결됐지만 ACK 전에 저장 실패 = 재연결 사건 ok false · 이유', async () => {
    const t = setup();
    t.srv.accept();
    t.srv.close(t.conn(), '');
    t.edit();
    const p = t.session.reconnect();
    t.srv.failing = true;
    t.srv.accept();
    t.srv.fail();
    await expect(p).resolves.toEqual({ n: 1, ok: false, why: '서버 저장 실패' });
  });
  it('[BH-model-130] 재연결 지연 = 1 · 2 · 4 · 8 · 16 · 30 · 30초(최대 30초), 접속하면 처음부터', () => {
    expect(BACKOFF).toEqual([1000, 2000, 4000, 8000, 16000, 30000]);
    const t = setup();
    t.conn().feed.closed('');
    for (const ms of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
      const before = t.conn().connects;
      vi.advanceTimersByTime(ms - 1);
      expect(t.conn().connects).toBe(before);
      vi.advanceTimersByTime(1);
      expect(t.conn().connects).toBe(before + 1);
      t.conn().feed.closed('');
    }
    t.srv.accept();
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(1000);
    expect(t.conn().connects).toBe(9);
  });
});

describe('쓰기 거부 · 저장 실패(BH-model-030 · 031 · ARCH-13.1 · TP2406w-03 ~ 06)', () => {
  for (const reason of ['read-only', 'invalid', 'dangling-relation', 'update-too-large'] as const) {
    it(`[BH-model-030][ARCH-13.1][F-105] reject ${reason} — 서버에 없는 편집을 떼어 둠(바이트 대조) · 연결 끊음 · 다시 보내지 않음 · 편집 막음`, () => {
      const t = setup();
      t.srv.accept();
      if (reason === 'read-only') t.srv.roUser = true;
      else t.srv.rejectNext = reason;
      const sv = Y.encodeStateVector(t.srv.doc);
      t.edit('거부될 편집');
      const expected = Y.encodeStateAsUpdate(t.ui, sv);
      expect([...t.st().held!]).toEqual([...expected]);
      expect([...heldSince(t.ui, b64(sv))]).toEqual([...expected]);
      expect(t.conn().disconnects).toBe(1);
      expect(t.st().readOnly).toBe(RO.rejected);
      const why = reason === 'read-only' ? '권한 변경' : '저장 실패';
      expect(t.st().save).toMatchObject({ kind: 'err', why, retry: false });
      expect(t.events).toEqual([{ t: 'rejected', reason, why }]);
      // 재전송 0 — 편집 · 닫기 · 타이머 · [다시 시도] · [다시 연결] 모두 보내지 않는다
      const sent = t.conn().delivered.length;
      t.edit('막힌 뒤 편집');
      t.conn().feed.closed('');
      vi.advanceTimersByTime(120_000);
      expect(t.session.retry()).toBe(false);
      void t.session.reconnect();
      expect(t.conn().connects).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
      expect(t.conn().delivered.length).toBe(sent);
      expect(t.srvDesc()).not.toBe('거부될 편집');
    });
  }
  it('[BH-model-030][F-105] reject read-only가 버전 상태 바뀜 뒤면 이유 = 버전 잠김', () => {
    const t = setup();
    t.srv.accept();
    t.edit();
    t.srv.setState('review');
    t.conn().feed.notice({ t: 'reject', reason: 'read-only', seq: 3, sv: b64(Y.encodeStateVector(t.srv.doc)) });
    expect(t.st().save.why).toBe('버전 잠김');
  });
  it('[BH-model-030][TP2406w-05] reject rate-limited — 새 wire로 서버본을 받고 떼어 둔 갱신만 한 번 적용 · 대기 중 편집 막음 · 섞이지 않음', () => {
    const t = setup();
    t.srv.accept();
    t.srv.rateLimitNext = true;
    const first = t.conn();
    t.edit('늦춰진 편집');
    const held = t.st().held!;
    expect(first.destroyed).toBe(true);
    expect(t.events).toEqual([]);
    expect(t.st().readOnly).toBe(RO.rateWait); // 대기 중 편집 막음(화면)
    expect(t.st().save.kind).toBe('run');
    t.edit('대기 중 편집'); // 막혔는데도 생긴 편집 — 재시도 갱신에 섞이지 않아야
    vi.advanceTimersByTime(BACKOFF[1]!);
    expect(t.srv.conns).toHaveLength(2);
    expect(t.conn().connects).toBe(1);
    t.srv.accept();
    const d = t.conn().delivered;
    // R1-03: 재시도 = 거부 때 떼어 둔 갱신 한 번뿐 — 대기 중 편집은 보내지 않고 보관
    expect(d.map((a) => a.kind)).toEqual(['step2', 'update']);
    const firstClock = Y.parseUpdateMeta(held).from.get(t.ui.clientID)!;
    expect(carries(d[1]!.payload, t.ui.clientID, firstClock)).toBe(true);
    expect(Y.parseUpdateMeta(d[1]!.payload).to.get(t.ui.clientID)).toBe(Y.parseUpdateMeta(held).to.get(t.ui.clientID));
    expect(t.srvDesc()).toBe('늦춰진 편집');
    const waitClock = Y.parseUpdateMeta(held).to.get(t.ui.clientID)!;
    expect(carries(t.st().held!, t.ui.clientID, waitClock)).toBe(true); // 대기 중 편집 = 보관
    expect(carries(t.st().held!, t.ui.clientID, firstClock)).toBe(false); // 재시도로 저장된 것은 빠짐
    expect(t.st().readOnly).toBe(RO.rejected);
    vi.advanceTimersByTime(60_000);
    expect(t.conn().delivered).toHaveLength(2);
  });
  it('[F-624] 반영 순번(appliedSeq) — 첫 알림 전 null · 연결의 알림 순번 · 새 provider(rate-limited 재시도)는 null부터 · 버린 연결의 늦은 알림은 버림', () => {
    const t = setup();
    expect(t.st().appliedSeq).toBeNull();
    t.srv.accept();
    expect(t.st().appliedSeq).toBeNull(); // 접속 완료만으로는 모른다(seq 알림 전)
    const first = t.conn();
    first.feed.applied(7);
    expect(t.st().appliedSeq).toBe(7);
    first.feed.applied(9);
    expect(t.st().appliedSeq).toBe(9);
    t.srv.rateLimitNext = true;
    t.edit('늦춰진 편집');
    expect(first.destroyed).toBe(true);
    expect(t.st().appliedSeq).toBeNull(); // 새 wire(새 Y.Doc) — 다시 알림을 받을 때까지 모른다
    first.feed.applied(12); // 버린 연결
    expect(t.st().appliedSeq).toBeNull();
    vi.advanceTimersByTime(BACKOFF[1]!);
    t.srv.accept();
    t.conn().feed.applied(11);
    expect(t.st().appliedSeq).toBe(11);
  });
  it('[BH-model-030][TP2406w-05] 재시도 갱신도 rate-limited면 일반 거부', () => {
    const t = setup();
    t.srv.accept();
    t.srv.rateLimitNext = true;
    t.edit();
    vi.advanceTimersByTime(BACKOFF[1]!);
    t.srv.rateLimitNext = true;
    t.srv.accept();
    expect(t.events).toEqual([{ t: 'rejected', reason: 'rate-limited', why: '저장 실패' }]);
    expect(t.st().readOnly).toBe(RO.rejected);
  });
  it('[BH-model-030][BH-model-031] save-failed(같은 연결) → 저장 안 됨 · 서버 저장 실패 + [다시 시도] → 서버 복구(쌓인 ACK + 조회 전용 해제) = 저장했습니다', () => {
    const t = setup();
    t.srv.accept();
    t.srv.failing = true;
    t.edit('실패 중 편집');
    t.srv.fail();
    expect(t.st().save).toMatchObject({ kind: 'err', why: '서버 저장 실패', retry: true });
    expect(t.st().readOnly).toBe(RO.saveFailed);
    t.srv.recover();
    expect(t.st().readOnly).toBeNull();
    expect(t.st().save).toMatchObject({ kind: 'ok', retry: false });
    expect(t.st().held).toBeNull();
    expect(t.events).toEqual([{ t: 'saved' }]);
  });
  it('[BH-model-031][TP2406w-06] save-failed → [다시 시도] 새 연결(서버는 아직 실패 — 빈 응답 ACK 없음, 쌓인 ACK는 옛 연결 몫이라 안 옴) → 복구 알림 + 서버 상태 벡터에 내 편집 = 저장했습니다', () => {
    const t = setup();
    t.srv.accept();
    t.srv.failing = true;
    t.edit('실패 중 편집');
    t.srv.fail();
    const sent = t.conn().delivered.length;
    expect(t.session.retry()).toBe(false);
    expect(t.conn().connects).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
    t.srv.accept();
    expect(t.conn().delivered.length).toBe(sent); // 막힌 동안 2단계 응답도 내보내지 않음(03)
    expect(t.st().save.kind).toBe('err');
    t.srv.recover(); // 쌓인 ACK는 옛 연결이라 버려지고, 새 연결에는 조회 전용 해제만
    expect(t.events).toEqual([{ t: 'saved' }]);
    expect(t.st().save.kind).toBe('ok');
    expect(t.st().unsaved).toBe(0);
  });
  it('[BH-model-031][TP2406w-06] save-failed → 서버가 이미 복구된 뒤 [다시 시도] = 첫 state가 쓰기 가능 + 서버 상태 벡터에 내 편집 = 저장했습니다', () => {
    const t = setup();
    t.srv.accept();
    t.srv.failing = true;
    t.edit();
    t.srv.fail();
    t.srv.conns[0]!.open = false; // 옛 연결은 이미 끊김 — 복구 ACK가 닿지 않는다
    t.srv.recover();
    t.session.retry();
    t.srv.accept();
    expect(t.events).toEqual([{ t: 'saved' }]);
    expect(t.st().save.kind).toBe('ok');
  });
  it('[BH-model-031][TP2406w-06][TP2406w-03] save-failed 뒤 서버가 재시작해 편집을 잃음 → 자동 재연결은 보내지 않고 보관 · [다시 시도](사용자 요청)에서만 2단계로 다시 보내 그 ACK로 저장', () => {
    const t = setup();
    t.srv.accept();
    t.srv.failing = true;
    t.edit('잃을 편집');
    const mine = Y.decodeStateVector(Y.encodeStateVector(t.ui)).get(t.ui.clientID)! - 1;
    t.srv.fail();
    t.srv.restart();
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(1000);
    const before = t.conn().delivered.length;
    t.srv.accept();
    expect(t.conn().delivered.slice(before).some((a) => carries(a.payload, t.ui.clientID, mine))).toBe(false);
    expect(t.st().readOnly).toBe(RO.saveFailed);
    expect(carries(t.st().held!, t.ui.clientID, mine)).toBe(true);
    expect(t.srvDesc()).not.toBe('잃을 편집');
    expect(t.events).toEqual([{ t: 'reconnected', n: 1, ok: false, why: '서버 저장 실패' }]);
    t.session.retry();
    t.srv.accept();
    expect(t.conn().delivered.at(-1)!.kind).toBe('step2');
    expect(carries(t.conn().delivered.at(-1)!.payload, t.ui.clientID, mine)).toBe(true);
    expect(t.srvDesc()).toBe('잃을 편집');
    expect(t.events.at(-1)).toEqual({ t: 'saved' });
  });
  it('[TP2406w-03] 잠금(review) 뒤 끊겨 다시 붙어도 — 잠금 알림이 2단계보다 먼저 오면 2단계를 보내지 않음 · 잠긴 편집이 송신 바이트에 없음', () => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    t.edit('잠길 편집');
    const mine = Y.decodeStateVector(Y.encodeStateVector(t.ui)).get(t.ui.clientID)! - 1;
    t.srv.setState('review');
    t.srv.pending = []; // 커밋 전에 잠김 — ACK 없음
    expect(t.st().lock).toEqual({ reason: 'review' });
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(1000);
    const before = t.conn().attempts.length;
    t.srv.accept();
    const again = t.conn().attempts.slice(before);
    expect(again.map((a) => [a.kind, a.dropped])).toEqual([['step2', true]]);
    expect(t.conn().delivered.slice(-1)[0]!.kind).toBe('update'); // 마지막 실제 송신은 잠기기 전 편집
    expect(again.some((a) => !a.dropped && carries(a.payload, t.ui.clientID, mine))).toBe(false);
  });
  it('[TP2406w-03] 저장 실패 뒤 끊겨 자동 재연결 — 2단계 응답을 보내지 않음', () => {
    const t = setup();
    t.srv.accept();
    t.srv.failing = true;
    t.edit();
    t.srv.fail();
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(1000);
    const before = t.conn().attempts.length;
    t.srv.accept();
    expect(t.conn().attempts.slice(before).map((a) => [a.kind, a.dropped])).toEqual([['step2', true]]);
  });
  for (const how of ['lock', 'save-failed'] as const) {
    it(`[TP2406w-04] 부분 ACK · 원격 갱신 뒤 ${how} — held에는 미확인 로컬 편집만(저장된 첫 편집 · 원격 변경 제외)`, () => {
      const t = setup();
      t.srv.accept();
      t.srv.deferAcks = true;
      t.edit('첫 편집');
      const c1 = Y.decodeStateVector(Y.encodeStateVector(t.ui)).get(t.ui.clientID)! - 1;
      t.edit('둘째 편집');
      const c2 = c1 + 1;
      t.srv.flush(1); // 첫 편집만 저장 ACK
      t.srv.remote((d) => (entitiesMap(d).get('e-ord') as Y.Map<unknown>).set('desc', '원격'));
      if (how === 'lock') t.srv.setState('confirmed');
      else t.srv.fail();
      const held = t.st().held!;
      expect(carries(held, t.ui.clientID, c1)).toBe(false);
      expect(carries(held, t.ui.clientID, c2)).toBe(true);
      const meta = Y.parseUpdateMeta(held);
      expect([...meta.to.keys()]).toEqual([t.ui.clientID]); // 원격(서버 쪽 클라이언트) 항목 없음
      // 서버본 + held = 화면
      const copy = new Y.Doc();
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(t.srv.doc));
      Y.applyUpdate(copy, held);
      expect((entitiesMap(copy).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('둘째 편집');
    });
  }
});

describe('수정 2 — 영구 저장을 증명할 수 없는 편집은 보관(TP2406w-R1-01 ~ 05)', () => {
  /** ds에 이 (client, clock)이 지워진 것으로 들어 있나 */
  const dsHas = (u: Uint8Array, client: number, clock: number) => (Y.decodeUpdate(u).ds.clients.get(client) ?? []).some((r) => r.clock <= clock && clock < r.clock + r.len);
  const itemOf = (d: Y.Doc, ent: string, key: string) => {
    const m = entitiesMap(d).get(ent) as Y.Map<unknown>;
    const it = (m as unknown as { _map: Map<string, { id: { client: number; clock: number } }> })._map.get(key)!;
    return it.id;
  };
  for (const ro of [true, false]) {
    it(`[TP2406w-R1-01] state가 동기화 뒤에 오는 순서(${ro ? '조회 전용' : '쓰기 가능'}) — state 전에는 2단계 포함 쓰기를 내보내지 않음${ro ? ' · 끝까지 송신 0' : ' · state 뒤 2단계 한 번'}`, () => {
      const t = setup({ ro });
      t.srv.accept(t.conn(), { stateLate: true });
      const writes = t.conn().attempts;
      expect(writes[0]).toMatchObject({ kind: 'step2', dropped: true });
      if (ro) {
        expect(t.conn().delivered).toEqual([]);
        expect(t.st().pending).toBe(0);
        expect(t.st().save.kind).toBe('ok');
      } else {
        expect(t.conn().delivered.map((a) => a.kind)).toEqual(['step2']);
        expect(t.st().save.kind).toBe('ok');
        t.edit('뒤 편집');
        expect(t.srvDesc()).toBe('뒤 편집');
      }
    });
  }
  it('[TP2406w-R1-02] held의 삭제 집합 — 부분 ACK로 확인된 삭제 · 원격 삭제는 빼고 미확인 편집만', () => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    const myDel = itemOf(t.ui, 'e-cust', 'desc');
    t.ui.transact(() => (entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).delete('desc'), LOCAL); // 첫 편집 = 삭제
    t.ui.transact(() => (entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).set('note', '둘째'), LOCAL); // 둘째 = 새 키(삭제 없음)
    t.srv.flush(1); // 첫 편집(삭제)만 ACK
    const remoteDel = itemOf(t.srv.doc, 'e-ord', 'desc');
    t.srv.remote((d) => (entitiesMap(d).get('e-ord') as Y.Map<unknown>).delete('desc')); // 원격 삭제
    t.srv.setState('review');
    const held = t.st().held!;
    expect(dsHas(Y.encodeStateAsUpdate(t.ui, Y.encodeStateVector(t.srv.doc)), myDel.client, myDel.clock)).toBe(true); // 그냥 인코딩하면 들어 있다
    expect(dsHas(held, myDel.client, myDel.clock)).toBe(false);
    expect(dsHas(held, remoteDel.client, remoteDel.clock)).toBe(false);
    expect(Y.decodeUpdate(held).ds.clients.size).toBe(0);
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(t.srv.doc));
    Y.applyUpdate(copy, held);
    expect((entitiesMap(copy).get('e-cust') as Y.Map<unknown>).get('note')).toBe('둘째');
  });
  it('[TP2406w-R1-02] held의 삭제 집합 — 미확인 삭제는 들어 있다', () => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    const myDel = itemOf(t.ui, 'e-cust', 'desc');
    t.ui.transact(() => (entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).delete('desc'), LOCAL);
    t.srv.setState('review');
    expect(dsHas(t.st().held!, myDel.client, myDel.clock)).toBe(true);
  });
  it('[TP2406w-R1-04] 삭제만 담긴 미확인 갱신 + 서버 재시작(잃음) → 재연결: 상태 벡터로 저장됨 처리하지 않고, 삭제를 실은 2단계의 ACK로만 — 다시 열어도 되살아나지 않음', () => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    const myDel = itemOf(t.ui, 'e-cust', 'desc');
    t.ui.transact(() => (entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).delete('desc'), LOCAL);
    t.srv.restart(); // 커밋 전 재시작 — 삭제를 잃음
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(1000);
    t.srv.deferAcks = true;
    t.srv.accept();
    expect(t.st().save.kind).toBe('run'); // 상태 벡터만으로 저장됨 아님
    const step2 = t.conn().delivered.at(-1)!;
    expect(step2.kind).toBe('step2');
    expect(dsHas(step2.payload, myDel.client, myDel.clock)).toBe(true);
    t.srv.flush();
    expect(t.st().save.kind).toBe('ok');
    // 다시 열기 = 영구 저장본에서 — 삭제가 남아 있다
    const reopened = new Y.Doc();
    Y.applyUpdate(reopened, Y.encodeStateAsUpdate(t.srv.persisted));
    expect((entitiesMap(reopened).get('e-cust') as Y.Map<unknown>).has('desc')).toBe(false);
  });
  it('[TP2406w-R1-04] 저장 실패 뒤 재시작으로 잃은 삭제 — 자동 재연결은 보내지 않고 보관(held에 삭제) · 저장 실패 안내 유지 · [다시 시도]로만 다시 보냄', () => {
    const t = setup();
    t.srv.accept();
    t.srv.failing = true;
    const myDel = itemOf(t.ui, 'e-cust', 'desc');
    t.ui.transact(() => (entitiesMap(t.ui).get('e-cust') as Y.Map<unknown>).delete('desc'), LOCAL);
    t.srv.fail();
    t.srv.restart();
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(1000);
    const before = t.conn().delivered.length;
    t.srv.accept();
    expect(t.conn().delivered.length).toBe(before);
    expect(dsHas(t.st().held!, myDel.client, myDel.clock)).toBe(true);
    expect(t.st().save).toMatchObject({ kind: 'err', why: '서버 저장 실패', retry: true });
    expect(t.events).toEqual([{ t: 'reconnected', n: 1, ok: false, why: '서버 저장 실패' }]);
    t.session.retry();
    t.srv.accept();
    expect(t.events.at(-1)).toEqual({ t: 'saved' });
    const reopened = new Y.Doc();
    Y.applyUpdate(reopened, Y.encodeStateAsUpdate(t.srv.persisted));
    expect((entitiesMap(reopened).get('e-cust') as Y.Map<unknown>).has('desc')).toBe(false);
  });
  it('[TP2406w-R1-05][TP2406w-R2-01] 저장 실패 → [다시 시도] 새 연결 → 첫 배치만 커밋(조회 전용 해제가 ACK보다 먼저) → 나머지 배치 커밋 전 재시작 — 저장됨 아님 · 나머지 보관 · 다음 자동 연결은 쓰기 0건 · [다시 시도] 뒤에만 송신 · 그 ACK로 저장됨', () => {
    const t = setup();
    t.srv.accept();
    t.srv.failing = true;
    t.edit('배치1');
    const c1 = Y.decodeStateVector(Y.encodeStateVector(t.ui)).get(t.ui.clientID)! - 1;
    t.edit('배치2');
    const c2 = c1 + 1;
    t.srv.fail();
    t.session.retry();
    t.srv.accept();
    t.srv.deferAcks = true; // 실패한 첫 배치(배치1)만 커밋 — 경계는 서버(첫 시도)가 정함(F-569). 조회 전용 해제가 먼저 오고, 옛 연결의 ACK는 버려짐
    t.srv.recover();
    expect(t.events).toEqual([]);
    expect(t.st().save.kind).not.toBe('ok');
    t.srv.restart(); // 둘째 배치 커밋 전
    t.srv.close(t.conn(), '');
    expect(carries(t.st().held!, t.ui.clientID, c2)).toBe(true);
    expect(t.st().save.kind).not.toBe('ok');
    // 다음 자동 연결 — 복구 알림(readOnly:false)이 있었어도 실패 당시 미확인 편집은 [다시 시도] 없이 보내지 않는다(R2-01)
    vi.advanceTimersByTime(1000);
    const before = t.conn().delivered.length;
    t.srv.accept();
    expect(t.st().conn).toBe('online');
    expect(t.conn().delivered.length).toBe(before); // SyncStep2 포함 쓰기 프레임 0건
    expect(t.srvDesc()).not.toBe('배치2');
    expect(carries(t.st().held!, t.ui.clientID, c2)).toBe(true);
    expect(t.st().save).toMatchObject({ kind: 'err', why: '서버 저장 실패', retry: true });
    expect(t.events).toEqual([{ t: 'reconnected', n: 2, ok: false, why: '서버 저장 실패' }]);
    // [다시 시도] 뒤에만 송신 — 그 2단계가 실패 당시 편집을 싣고, 그 프레임의 ACK로 저장됨
    t.session.retry();
    t.srv.accept();
    expect(t.conn().delivered.length).toBe(before + 1);
    const step2 = t.conn().delivered.at(-1)!;
    expect(step2.kind).toBe('step2');
    expect(carries(step2.payload, t.ui.clientID, c2)).toBe(true);
    expect(t.st().save.kind).toBe('ok');
    expect(t.st().held).toBeNull();
    expect(t.events.at(-1)).toEqual({ t: 'saved' });
    const reopened = new Y.Doc();
    Y.applyUpdate(reopened, Y.encodeStateAsUpdate(t.srv.persisted));
    expect((entitiesMap(reopened).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('배치2');
  });
  for (const state of ['review', 'confirmed'] as const) {
    it(`[TP2406w-R3-01][BH-model-033][BH-model-431] 저장 실패 → 복구 알림 → 미확인 남은 채 끊김 → ${state}로 재연결 — 잠금이 우선: 버전 잠김 사유 · [다시 시도] 없음 · 쓰기 0건 · held 유지`, () => {
      const t = setup();
      t.srv.accept();
      t.srv.failing = true;
      t.edit('배치1');
      const c2 = Y.decodeStateVector(Y.encodeStateVector(t.ui)).get(t.ui.clientID)!;
      t.edit('배치2');
      t.srv.fail();
      t.session.retry();
      t.srv.accept();
      t.srv.deferAcks = true; // 실패한 첫 배치만(F-569)
      t.srv.recover();
      t.srv.restart(); // 둘째 배치 커밋 전
      t.srv.close(t.conn(), '');
      t.srv.state = state;
      vi.advanceTimersByTime(1000);
      const before = t.conn().delivered.length;
      t.srv.accept();
      expect(t.st().lock).toEqual({ reason: state });
      expect(t.st().save).toMatchObject({ kind: 'err', why: '버전 잠김', retry: false });
      expect(t.st().readOnly).toBeNull();
      expect(t.conn().delivered.length).toBe(before); // 쓰기 0건
      expect(carries(t.st().held!, t.ui.clientID, c2)).toBe(true);
      expect(t.events.at(-1)).toEqual({ t: 'reconnected', n: 2, ok: false, why: '버전 잠김' });
    });
  }
  it('[TP2406w-R1-05] 저장 실패 → [다시 시도] → 서버가 모든 배치 커밋 = 새 연결의 2단계 ACK(대기열 뒤)로 저장됨', () => {
    const t = setup();
    t.srv.accept();
    t.srv.failing = true;
    t.edit('배치1');
    t.edit('배치2');
    t.srv.fail();
    t.session.retry();
    t.srv.accept();
    t.srv.deferAcks = true; // 실패한 첫 배치만(F-569)
    t.srv.recover();
    expect(t.events).toEqual([]);
    t.srv.flush();
    expect(t.events).toEqual([{ t: 'saved' }]);
    expect(t.st().save.kind).toBe('ok');
    const reopened = new Y.Doc();
    Y.applyUpdate(reopened, Y.encodeStateAsUpdate(t.srv.persisted));
    expect((entitiesMap(reopened).get('e-cust') as Y.Map<unknown>).get('desc')).toBe('배치2');
  });
});

describe('state 알림 · 닫기 사유(BH-model-028 · 033 · 034 · 035 · 037 · 431)', () => {
  for (const state of ['review', 'confirmed'] as const) {
    it(`[BH-model-033][BH-model-028][BH-model-431] 열 때 edit → state ${state} = 잠금 · 미저장 편집 떼어 둠 · 저장 안 됨 · 버전 잠김`, () => {
      const t = setup();
      t.srv.accept();
      t.srv.deferAcks = true;
      t.edit();
      t.srv.setState(state);
      expect(t.st().lock).toEqual({ reason: state });
      expect(t.st().held!.byteLength).toBeGreaterThan(2);
      expect(t.st().save).toMatchObject({ kind: 'err', why: '버전 잠김' });
      expect(t.st().readOnly).toBeNull();
    });
  }
  it('[BH-model-037] 처음부터 review(열 때도 review) = 잠금 아님(화면 판정이 조회 전용)', () => {
    const t = setup({ openState: 'review' });
    t.srv.state = 'review';
    t.srv.accept();
    expect(t.st().lock).toBeNull();
    expect(t.st().conn).toBe('online');
  });
  it('[BH-model-033] 미저장 없이 잠기면 저장 표시는 그대로', () => {
    const t = setup();
    t.srv.accept();
    t.srv.setState('confirmed');
    expect(t.st().lock).toEqual({ reason: 'confirmed' });
    expect(t.st().save.kind).toBe('ok');
  });
  it('[BH-model-035][F-1837] 열린 뒤 state areaClosed(off · deleted) = 영역 정리됨 잠김(미저장 편집은 보관 대상) · 처음 열 때 정리된 영역은 잠김 아님(조회 전용으로 연다)', () => {
    const t = setup();
    t.srv.accept();
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true, areaClosed: 'off' });
    expect(t.st().lock).toEqual({ reason: 'area-gone' });
    const d = setup();
    d.srv.accept();
    d.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true, areaClosed: 'deleted' });
    expect(d.st().lock).toEqual({ reason: 'area-gone' });
    // 처음 접속부터 정리된 영역(BH-model-527 · D-194) — 잠김이 아니라 조회 전용
    const f = setup();
    f.conn().open = true;
    f.conn().feed.synced();
    f.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true, areaClosed: 'off' });
    expect(f.st().conn).toBe('online');
    expect(f.st().lock).toBeNull();
    expect(f.st().readOnly).not.toBeNull();
  });
  it('[TP6G7B-04][D-194] 정리 → 되살리기 · 다시 사용(areaClosed 없이 readOnly false) = 같은 탭 area-gone 잠금 풀림 · 편집 송신 재개', () => {
    const t = setup();
    t.srv.accept();
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true, areaClosed: 'off' });
    expect(t.st().lock).toEqual({ reason: 'area-gone' });
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().lock).toBeNull();
    expect(t.st().readOnly).toBeNull();
    const sent = t.conn().delivered.length;
    t.edit('되살린 뒤');
    expect(t.conn().delivered.length).toBeGreaterThan(sent);
    expect(t.st().save.kind).toBe('ok');
  });
  it('[TP6G7B-04] 정리 때 미확인 편집이 있던 탭 — 되살아나면 잠금은 풀되 보관본(held) 유지 · 정리 전 편집은 자동 재전송 않고 저장 실패([다시 시도])로', () => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    t.edit('정리 전');
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true, areaClosed: 'deleted' });
    expect(t.st().lock).toEqual({ reason: 'area-gone' });
    expect(t.st().held).not.toBeNull();
    const sent = t.conn().delivered.length;
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().lock).toBeNull();
    expect(t.st().held).not.toBeNull();
    expect(t.st().save).toMatchObject({ kind: 'err', why: '서버 저장 실패' });
    expect(t.conn().delivered.length, '정리 전 편집 자동 재전송 없음').toBe(sent);
  });
  it.each([1, 2])('[TP6G7B-RR2-01] 지연 ACK로 미확인 편집이 모두 저장되면 영역 복구 %i회 뒤에도 새 편집 송신 · 저장', (count) => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    t.edit('정리 전 1');
    t.edit('정리 전 2');
    const restore = () => {
      t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true, areaClosed: 'deleted' });
      expect(t.st().lock).toEqual({ reason: 'area-gone' });
      t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
      expect(t.st().lock).toBeNull();
    };
    restore();
    t.srv.flush(1);
    expect(t.st()).toMatchObject({ unsaved: 1, save: { kind: 'err', retry: true } });
    t.srv.flush();
    expect(t.st().unsaved).toBe(0);
    if (count === 2) restore();
    expect(t.st()).toMatchObject({ held: null, save: { kind: 'ok', retry: false } });

    const sent = t.conn().delivered.length;
    t.edit('복구 후 새 편집');
    expect(t.conn().delivered).toHaveLength(sent + 1);
    t.srv.flush();
    expect(t.srvDesc()).toBe('복구 후 새 편집');
    expect(t.st()).toMatchObject({ unsaved: 0, pending: 0, save: { kind: 'ok' } });
  });
  it('[TP6G7B-RR1-03] 되살린 뒤 쓰기 허용 알림이 거듭 와도 보류 프레임 자동 전송 없음 — [다시 시도] 뒤에만 다시 보낸다', () => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    t.edit('정리 전 1');
    t.edit('정리 전 2');
    const mine = Y.decodeStateVector(Y.encodeStateVector(t.ui)).get(t.ui.clientID)! - 1;
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true, areaClosed: 'deleted' });
    const sent = t.conn().delivered.length;
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().lock).toBeNull();
    const first = { save: t.st().save, readOnly: t.st().readOnly };
    // collab이 버전 상태를 다시 알림(두 번 이상) — 사용자의 [다시 시도] 없이는 보내지 않는다
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.conn().delivered.length, '보류 프레임 자동 전송 없음').toBe(sent);
    expect(t.st().save).toMatchObject({ kind: 'err', why: '서버 저장 실패', retry: true });
    expect({ save: t.st().save, readOnly: t.st().readOnly }, '첫 되살림 알림 뒤와 같은 화면(저장 실패 · [다시 시도])').toEqual(first);
    // 그 사이 새 편집도 자동으로 보내지 않는다
    t.edit('되살린 뒤 새 편집');
    expect(t.conn().delivered.length, '새 편집도 [다시 시도] 전에는 보내지 않음').toBe(sent);
    expect(carries(t.st().held!, t.ui.clientID, mine)).toBe(true);
    // 서버가 재시작해 확인 안 된 편집을 잃고 연결이 다시 붙어도 자동으로 보내지 않는다
    t.srv.restart();
    t.srv.close(t.conn(), '');
    vi.advanceTimersByTime(1000);
    const before = t.conn().delivered.length;
    t.srv.accept();
    expect(t.conn().delivered.slice(before).some((a) => carries(a.payload, t.ui.clientID, mine)), '재연결 자동 전송 없음').toBe(false);
    // [다시 시도] = 사용자 요청 → 다시 보냄
    t.session.retry();
    t.srv.accept();
    expect(t.conn().delivered.slice(before).some((a) => carries(a.payload, t.ui.clientID, mine)), '[다시 시도] 뒤 전송').toBe(true);
    expect(t.srvDesc()).toBe('되살린 뒤 새 편집');
  });
  it('[TP6G7B-05] 모르는 areaClosed 값 · readOnly false와 함께 온 areaClosed = 영역 정리로 잠그지 않음(기존 readOnly 처리)', () => {
    const t = setup();
    t.srv.accept();
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true, areaClosed: 'later' as never });
    expect(t.st().lock).toBeNull();
    expect(t.st().readOnly).toBe(RO.changed);
    const u = setup();
    u.srv.accept();
    u.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false, areaClosed: 'off' });
    expect(u.st().lock).toBeNull();
  });
  it('[BH-model-037] edit 중 readOnly로 바뀜(저장 실패 아님) = 포트 조회 전용 이유 · 다시 풀리면 해제', () => {
    const t = setup();
    t.srv.accept();
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: true });
    expect(t.st().readOnly).toBe(RO.changed);
    t.conn().feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().readOnly).toBeNull();
  });
  it('[BH-model-034][BH-model-035] 닫기 사유 9종 — 로그인 · 권한 회수 · 영역 정리 · 처음 열 때 not-found · 자동 재연결', () => {
    const go = (reason: string, first = false) => {
      const t = setup();
      if (!first) {
        t.srv.accept();
        t.srv.deferAcks = true;
        t.edit();
      }
      t.srv.close(t.conn(), reason);
      return t;
    };
    expect(go('session-invalid').events).toEqual([{ t: 'login', code: 'AUTH_REQUIRED' }]);
    expect(go('session-expired').events).toEqual([{ t: 'login', code: 'SESSION_EXPIRED' }]);
    const rv = go('session-revoked');
    expect(rv.st().lock).toEqual({ reason: 'revoked' });
    expect(rv.st().save).toMatchObject({ kind: 'err', why: '권한 변경' });
    // F-804 · BH-model-427: 역할이 바뀌었지만 편집 역할은 남음 — 로그인으로 가지 않고 멈춘다
    const rc = go('role-changed');
    expect(rc.st().lock).toEqual({ reason: 'role-changed' });
    expect(rc.st().save).toMatchObject({ kind: 'err', why: '권한 변경' });
    expect(rc.events).toEqual([]);
    const gone = go('not-found');
    expect(gone.st().lock).toEqual({ reason: 'area-gone' });
    expect(gone.st().save.why).toBe('영역 정리됨');
    expect(go('not-found', true).events).toEqual([{ t: 'gone' }]);
    for (const r of ['session-invalid', 'session-expired', 'session-revoked', 'role-changed', 'not-found']) {
      const t = go(r);
      vi.advanceTimersByTime(60_000);
      expect(t.conn().connects).toBe(1);
    }
    for (const r of ['owner-conflict', 'server-shutdown', 'rate-limited', 'load-failed']) {
      const t = go(r);
      expect(t.st().conn).toBe('offline');
      expect(t.st().save.why).toBe('연결 끊김');
      vi.advanceTimersByTime(1000);
      expect(t.conn().connects).toBe(2);
    }
    const u = go('unsupported-sync-type');
    expect(u.st().save).toMatchObject({ kind: 'err', why: '서버 동기화 오류' });
    vi.advanceTimersByTime(1000);
    expect(u.conn().connects).toBe(2);
  });
  it('[BH-model-008][T-P2-604f] review-hidden(결재 중 열람 범위 밖) — 다시 붙지 않고 결재 중 잠금(화면이 마지막 확정본으로 바꾸는 신호)', () => {
    const t = setup();
    t.srv.accept();
    t.srv.close(t.conn(), 'review-hidden');
    expect(t.st().lock).toEqual({ reason: 'review' });
    vi.advanceTimersByTime(60_000);
    expect(t.conn().connects).toBe(1);
  });
  it('[F-1239][T-P4-305] account-expired(사용 기한 지남) = 회수와 같이 편집 잠금 · 다시 붙지 않음 · 사용 기한 문구', () => {
    const t = setup();
    t.srv.accept();
    t.srv.deferAcks = true;
    t.edit();
    t.srv.close(t.conn(), 'account-expired');
    expect(t.st().lock).toEqual({ reason: 'expired' });
    expect(t.st().save).toMatchObject({ kind: 'err', why: '사용 기한 지남' });
    expect(t.st().conn).not.toBe('offline');
    expect(t.events).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(t.conn().connects).toBe(1);
  });
  it('[BH-model-034] 인증 거부 뒤 따라오는 빈 닫기는 무시(사건 한 번)', () => {
    const t = setup();
    t.conn().feed.closed('session-expired');
    t.conn().feed.closed('');
    expect(t.events).toEqual([{ t: 'login', code: 'SESSION_EXPIRED' }]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('[ARCH-13.1] fixed · batch = 사건으로만(토스트 없음) · hello는 무시 · 구독 전 사건은 첫 구독 때 · 옛 연결의 늦은 사건은 버림', () => {
    const srv = new FakeServer(NAME);
    const { session } = createSession({ doc: new Y.Doc(), name: NAME, makeLink: srv.makeLink });
    const f = srv.last.feed;
    f.notice({ t: 'hello', conn: 'c1' });
    f.notice({ t: 'fixed', ids: ['r1'], grp: 'g1' });
    f.notice({ t: 'batch', kind: 'restore', changeBatchId: 'b1', seqTo: 5 });
    const got: SessionEvent[] = [];
    session.onEvent((e) => got.push(e));
    expect(got).toEqual([
      { t: 'fixed', ids: ['r1'], grp: 'g1' },
      { t: 'batch', kind: 'restore', changeBatchId: 'b1', seqTo: 5 },
    ]);
    session.close();
    f.notice({ t: 'fixed', ids: ['r2'], grp: 'g2' });
    expect(got).toHaveLength(2);
  });
  it('[ARCH-13.1] 묶음 종류 checkpoint_restore(406kc 작업본 되돌리기)도 batch 사건으로 그대로 전한다', () => {
    const srv = new FakeServer(NAME);
    const { session } = createSession({ doc: new Y.Doc(), name: NAME, makeLink: srv.makeLink });
    const got: SessionEvent[] = [];
    session.onEvent((e) => got.push(e));
    srv.last.feed.notice({ t: 'batch', kind: 'checkpoint_restore', changeBatchId: 'b2', seqTo: 9 });
    const want: SessionEvent = { t: 'batch', kind: 'checkpoint_restore', changeBatchId: 'b2', seqTo: 9 };
    expect(got).toEqual([want]);
    session.close();
  });
  it('[BH-model-129] 접속자 — online일 때만 보이고 끊기면 비움 · 내 선택은 인식 정보로', () => {
    const t = setup();
    const p = [{ id: 'u2', name: '홍설계', mode: 'edit' as const, editing: null, color: 'var(--p-1)' }];
    t.conn().feed.others(p);
    expect(t.st().others).toEqual([]);
    t.srv.accept();
    expect(t.st().others).toEqual(p);
    t.session.setLocal({ selected: 'e-cust', editing: null });
    t.srv.close(t.conn(), '');
    expect(t.st().others).toEqual([]);
  });
});

describe('타이머 소유(F-468)', () => {
  it('[F-468] 닫은 세션 — 남은 타이머 0 · 이전 콜백 · 늦은 알림은 아무것도 하지 않음', () => {
    const t = setup();
    t.srv.accept();
    const c = t.conn();
    t.srv.close(c, '');
    expect(vi.getTimerCount()).toBe(1);
    let calls = 0;
    t.session.subscribe(() => (calls += 1));
    t.session.close();
    expect(vi.getTimerCount()).toBe(0);
    expect(c.destroyed).toBe(true);
    vi.advanceTimersByTime(60_000);
    c.feed.synced();
    c.feed.notice({ t: 'state', state: 'review', readOnly: true });
    c.feed.closed('session-expired');
    expect(c.feed.sent(UPDATE())).toBe(false);
    t.session.onActivity();
    expect(calls).toBe(0);
    expect(c.connects).toBe(1);
    t.session.close();
  });
  it('[F-468] 재연결 · 다시 시도를 거듭해도 타이머는 하나 이하', () => {
    const t = setup();
    t.srv.accept();
    t.srv.close(t.conn(), '');
    t.conn().feed.closed('');
    expect(vi.getTimerCount()).toBe(1);
    void t.session.reconnect();
    expect(vi.getTimerCount()).toBe(0);
    t.conn().feed.closed('');
    t.session.retry();
    t.conn().feed.closed('');
    expect(vi.getTimerCount()).toBe(1);
  });
  it('[F-468] 메모리 포트도 닫은 뒤 재연결 · 다시 시도가 타이머를 만들지 않음', async () => {
    const port = memoryPort({ ackDelay: 50 });
    const s = port.open('model:a1:3', META, null);
    port.control.setConn('offline');
    s.doc.transact(() => s.doc.getMap('entities').set('x', 1), LOCAL);
    s.close();
    expect(await s.reconnect()).toEqual({ n: 0, ok: false, why: '닫힌 화면' });
    expect(s.retry()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    s.close();
  });
  it('[F-468] 메모리 포트 — 저장을 거듭해도 ACK 타이머는 하나', () => {
    const port = memoryPort({ ackDelay: 50, seed: sampleSnapshot() });
    const s = port.open('model:a1:3', META, null);
    s.doc.transact(() => s.doc.getMap('entities').set('x', 1), LOCAL);
    s.doc.transact(() => s.doc.getMap('entities').set('y', 1), LOCAL);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(50);
    expect(s.getState().save.kind).toBe('ok');
    port.control.remote((d) => d.getMap('entities').set('z', 1));
    expect(s.getState().unsaved).toBe(0);
    s.close();
  });
});

describe('활동 요청(F-393)', () => {
  it('[F-393] 활동이 있으면 5분에 한 번만 authGetMe · 없으면 부르지 않음', async () => {
    const touch = vi.fn(async (): Promise<TouchResult> => ({ ok: true as const, status: 200 }));
    const t = setup({ touch });
    t.srv.accept();
    expect(ACTIVITY_GAP).toBe(5 * 60_000);
    t.session.onActivity();
    expect(touch).toHaveBeenCalledTimes(0); // 열 때 막 요청했다 — 5분 지나야
    vi.advanceTimersByTime(10 * 60_000); // 활동 없음 — 부르지 않는다(유휴 만료는 그대로)
    expect(touch).toHaveBeenCalledTimes(0);
    t.session.onActivity();
    t.session.onActivity();
    t.edit(); // 편집도 활동
    expect(touch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(4 * 60_000);
    t.session.onActivity();
    expect(touch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    t.session.onActivity();
    expect(touch).toHaveBeenCalledTimes(2);
  });
  it('[F-393] 응답 401 = 로그인 사건(SESSION_EXPIRED · SESSION_REVOKED) · 그 밖 실패는 조용히', async () => {
    for (const [code, want] of [['SESSION_EXPIRED', 'SESSION_EXPIRED'], ['SESSION_REVOKED', 'SESSION_REVOKED'], ['AUTH_REQUIRED', 'AUTH_REQUIRED']] as const) {
      const t = setup({ touch: async () => ({ ok: false, status: 401, error: { code } }) });
      vi.advanceTimersByTime(ACTIVITY_GAP);
      t.session.onActivity();
      await Promise.resolve();
      await Promise.resolve();
      expect(t.events).toEqual([{ t: 'login', code: want }]);
    }
    const quiet = setup({ touch: async () => ({ ok: false, status: 500, error: { code: 'SERVER_INTERNAL' } }) });
    vi.advanceTimersByTime(ACTIVITY_GAP);
    quiet.session.onActivity();
    await Promise.resolve();
    await Promise.resolve();
    expect(quiet.events).toEqual([]);
    const thrown = setup({ touch: async () => Promise.reject(new Error('net')) });
    vi.advanceTimersByTime(ACTIVITY_GAP);
    thrown.session.onActivity();
    await Promise.resolve();
    await Promise.resolve();
    expect(thrown.events).toEqual([]);
  });
  it('[F-393] 활동 객체 — 멈춘 뒤에는 부르지 않음 · 늦게 온 401도 무시', async () => {
    let now = 0;
    let resolve!: (v: TouchResult) => void;
    const touch = vi.fn(() => new Promise<TouchResult>((r) => (resolve = r)));
    const denied = vi.fn();
    const a = createActivity({ touch, now: () => now, onDenied: denied });
    now = ACTIVITY_GAP;
    a.poke();
    a.stop();
    resolve({ ok: false, status: 401, error: { code: 'SESSION_EXPIRED' } });
    await Promise.resolve();
    await Promise.resolve();
    expect(denied).not.toHaveBeenCalled();
    now = 3 * ACTIVITY_GAP;
    a.poke();
    expect(touch).toHaveBeenCalledTimes(1);
  });
});

describe('603 꽂는 자리 — 저장 상태 값(ACK 기준)', () => {
  it('[ARCH-13.1] confirmSaveOf — 서버 순번 = 마지막 ACK · 미저장 이유 · 연결 끊김', () => {
    const t = setup();
    t.srv.accept();
    expect(confirmSaveOf(t.st())).toEqual({ serverSeq: t.srv.seq, unsaved: null, localCopies: 0, syncPending: null, offline: false });
    t.srv.deferAcks = true;
    t.edit();
    expect(confirmSaveOf(t.st())).toMatchObject({ unsaved: '저장 중', offline: false });
    t.srv.close(t.conn(), '');
    expect(confirmSaveOf(t.st())).toMatchObject({ unsaved: '연결 끊김', offline: true });
    expect(confirmSaveOf({ ...t.st(), unsaved: 0, pending: 0, ackSeq: undefined, kept: true })).toMatchObject({ serverSeq: 0, unsaved: null, localCopies: 1 });
  });
});

describe('9계정 — 서버 readOnly ↔ 화면 판정(BH-model-037 · model.edit)', () => {
  const today = '2026-12-08';
  const system = { code: 'ERP', name: '통합ERP' } as never;
  const area = { id: AREA, name: '인사관리', systemCode: 'ERP', off: false, version: { ver: 3, state: 'edit', baseVer: 2, rev: 1 } } as never;
  for (const who of ['tmod', 'tmodin', 'tmulti', 'tbiz', 'tda', 'town', 'taud', 'tview', 'tadm'] as const) {
    it(`[BH-model-037][model.edit] ${who} — 서버 readOnly(= model.edit 없음)와 화면 판정이 같다`, () => {
      const me = meOf(who);
      const actor = meToActor(me);
      const serverRO = !canUser(rulesCtxFor(actor, today), actor, 'model.edit', { system: 'ERP' });
      const acc = editAccessOf({ me, today, system, area, readOnly: serverRO ? RO.start : null, lock: null });
      if (who === 'tmod' || who === 'tmodin' || who === 'tmulti' || who === 'tbiz') {
        expect(serverRO).toBe(false);
        expect(acc.state).toBe('show');
      } else {
        expect(serverRO).toBe(true);
        expect(acc.state).toBe('hidden');
        expect(acc.state === 'hidden' && acc.head).toBe('조회 전용');
      }
    });
  }
  it('[BH-model-037][model.edit] 화면은 편집 가능인데 서버가 readOnly = 흐리게 + 이유(cause port)', () => {
    const acc = editAccessOf({ me: meOf('tmod'), today, system, area, readOnly: RO.start, lock: null });
    expect(acc).toMatchObject({ state: 'dim', cause: 'port', reason: RO.start });
  });
});


describe('되돌리기 ↔ 서버 쓰기 검증(F-474)', () => {
  /** 되돌리기 한 번이 만든 갱신을, 그 직전 문서(=서버본)에 validateUpdate로 */
  function undoValid(doc: Y.Doc, um: Y.UndoManager) {
    const before = new Y.Doc();
    Y.applyUpdate(before, Y.encodeStateAsUpdate(doc));
    const sv = Y.encodeStateVector(doc);
    um.undo();
    const r = validateUpdate(before, Y.encodeStateAsUpdate(doc, sv));
    before.destroy();
    return r;
  }
  function pkEntity(doc: Y.Doc, name: string, x: number) {
    const id = ed.createEntity(doc, { name, x, y: 0 });
    ed.addAttribute(doc, id, { name: `${name}번호`, phys: `${name}_NO`, type: 'V', len: 10, pk: true, nn: true } as never);
    return id;
  }
  it('[F-474] 만들기 → 관계 → 되돌리기(관계 · 자식 · 부모 순) — 서버 검증 통과(맵 직접 지움도 손상 없음)', () => {
    const doc = createDoc(META);
    const um = ed.createUndo(doc);
    const a = pkEntity(doc, '고객', 0);
    const b = pkEntity(doc, '주문', 300);
    const r = applyFkPlan(doc, { relations: [{ id: 'r-new', from: a, to: b, kind: 'nonid' }], rows: [] }, LOCAL);
    expect(r.ok).toBe(true);
    expect(liveItems(doc).relations.map((x) => x.id)).toContain('r-new');
    for (let i = 0; i < 5; i++) expect(undoValid(doc, um)).toEqual({ ok: true, issues: [] });
    expect(liveItems(doc).entities).toEqual([]);
  });
  it('[F-474] 지우기(del 표시) → 되돌리기 = 다시 살림 · 서버 검증 통과', () => {
    const doc = fromSnapshot(sampleSnapshot({ meta: META }));
    const um = ed.createUndo(doc);
    const rels = liveItems(doc).relations.length;
    ed.removeEntity(doc, 'e-cust', 'u1', 'keep');
    expect(liveItems(doc).relations.length).toBeLessThan(rels);
    expect(undoValid(doc, um)).toEqual({ ok: true, issues: [] });
    expect(liveItems(doc).relations.length).toBe(rels);
  });
  it('[F-474] 다른 사람이 내 새 엔터티에 관계를 걸면 되돌리기는 막힘(remoteGuard) — 막지 않으면 서버가 dangling-relation으로 거부', () => {
    const doc = createDoc(META);
    const um = ed.createUndo(doc);
    const rg = ed.remoteGuard(doc, um);
    const a = pkEntity(doc, '고객', 0);
    const b = ed.createEntity(doc, { name: '주문', x: 300, y: 0 });
    um.stopCapturing();
    applyFkPlan(doc, { relations: [{ id: 'r-remote', from: a, to: b, kind: 'nonid' }], rows: [] }, REMOTE);
    expect(rg.check('undo')).toBe('remote');
    const r = undoValid(doc, um);
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.code)).toContain('dangling-relation');
    rg.destroy();
    expect(liveItems(doc).entities.length).toBe(1); // 막지 않고 되돌리면 관계만 남는다
  });
});


describe('provider 연결부(providerLink) — 실제 @hocuspocus/provider + 가짜 WebSocket', () => {
  class FakeWS {
    static last: FakeWS | null = null;
    readyState = 0;
    binaryType = '';
    sent: Uint8Array[] = [];
    private ls = new Map<string, Set<(e: unknown) => void>>();
    constructor(public url: string) {
      FakeWS.last = this;
    }
    addEventListener(n: string, f: (e: unknown) => void) {
      if (!this.ls.has(n)) this.ls.set(n, new Set());
      this.ls.get(n)!.add(f);
    }
    removeEventListener(n: string, f: (e: unknown) => void) {
      this.ls.get(n)?.delete(f);
    }
    private fire(n: string, e: unknown) {
      [...(this.ls.get(n) ?? [])].forEach((f) => f(e));
    }
    send(d: Uint8Array) {
      this.sent.push(d);
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.fire('close', { code: 1000, reason: '' });
    }
    open() {
      this.readyState = 1;
      this.fire('open', {});
    }
    recv(u: Uint8Array) {
      this.fire('message', { data: u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) });
    }
    serverClose(reason: string) {
      this.readyState = 3;
      this.fire('close', { code: 4401, reason });
    }
  }
  const frame = (name: string, type: number, body: (e: encoding.Encoder) => void) => {
    const e = encoding.createEncoder();
    encoding.writeVarString(e, name);
    encoding.writeVarUint(e, type);
    body(e);
    return encoding.toUint8Array(e);
  };
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const writes = (ws: FakeWS) => ws.sent.filter((m) => writeKind(m, NAME)).length;

  it('[ARCH-13.1][BH-model-029] 인증 · 서버 1 · 2단계 · state = 접속 완료 · 접속 동기화 응답 · 내 갱신이 소켓으로 나간 쓰기로 세어지고 ACK로 저장됨', async () => {
    vi.useRealTimers();
    const { hocusPort } = await import('../src/pages/model/collab/hocusPort');
    const sync = await import('y-protocols/sync');
    const { Awareness, encodeAwarenessUpdate } = await import('y-protocols/awareness');
    const s = hocusPort({ WebSocket: FakeWS as unknown as typeof WebSocket, url: () => 'ws://x/collab' }).open(NAME, META, { id: 'tmod', name: '시험 모델러' });
    const events: SessionEvent[] = [];
    s.onEvent((e) => events.push(e));
    await tick();
    const ws = FakeWS.last!;
    expect(ws.url).toBe('ws://x/collab');
    ws.open();
    await tick();
    expect(ws.sent.length).toBeGreaterThan(0); // 인증 자리값 · 1단계
    expect(writes(ws)).toBe(0);
    const server = fromSnapshot(sampleSnapshot({ meta: META }));
    ws.recv(frame(NAME, 2, (e) => (encoding.writeVarUint(e, 2), encoding.writeVarString(e, 'read-write'))));
    ws.recv(frame(NAME, 0, (e) => sync.writeSyncStep2(e, server)));
    ws.recv(frame(NAME, 0, (e) => sync.writeSyncStep1(e, server))); // 서버 1단계 → provider 2단계 응답은 state 전이라 막힘(R1-01)
    expect(writes(ws)).toBe(0);
    expect(s.getState().conn).toBe('connecting');
    ws.recv(frame(NAME, 5, (e) => encoding.writeVarString(e, JSON.stringify({ t: 'state', state: 'edit', readOnly: false }))));
    expect(writes(ws)).toBe(1); // state(쓰기 허용) 뒤 세션이 2단계를 직접 보냄
    expect(s.getState().conn).toBe('online');
    expect(liveItems(s.doc).entities.map((x) => x.id)).toContain('e-cust');
    ws.recv(frame(NAME, 5, (e) => encoding.writeVarString(e, JSON.stringify({ t: 'ack', seq: 2, n: 1 }))));
    expect(s.getState().pending).toBe(0);
    s.doc.transact(() => (s.doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', '바뀜'), LOCAL);
    expect(writes(ws)).toBe(2);
    expect(s.getState().save.kind).toBe('run');
    ws.recv(frame(NAME, 5, (e) => encoding.writeVarString(e, JSON.stringify({ t: 'ack', seq: 3, n: 1 }))));
    expect(s.getState().save.kind).toBe('ok');
    ws.recv(frame(NAME, 5, (e) => encoding.writeVarString(e, 'not json')));
    // 다른 접속자(인식 정보) · 내 선택
    const other = new Awareness(new Y.Doc());
    other.setLocalState({ user: { id: 'u2', name: '홍설계' }, mode: 'edit', editing: 'e-ord' });
    ws.recv(frame(NAME, 1, (e) => encoding.writeVarUint8Array(e, encodeAwarenessUpdate(other, [other.clientID]))));
    expect(s.getState().others).toEqual([{ id: 'u2', name: '홍설계', mode: 'edit', editing: 'e-ord', color: expect.stringMatching(/^var\(--p-\d\)$/) }]);
    const before = ws.sent.length;
    s.setLocal({ selected: 'e-cust', editing: null });
    expect(ws.sent.length).toBeGreaterThan(before);
    // 서버가 세션 만료로 닫음 → 로그인 사건 · 다시 붙지 않음
    ws.serverClose('session-expired');
    expect(events).toEqual([{ t: 'login', code: 'SESSION_EXPIRED' }]);
    s.close();
  });
  it('[F-624] provider stateless seq 알림 → 세션 appliedSeq(trackAppliedSeq) · ack 순번은 반영 순번이 아님 · 닫으면 구독 해제', async () => {
    vi.useRealTimers();
    const { hocusPort } = await import('../src/pages/model/collab/hocusPort');
    const sync = await import('y-protocols/sync');
    const s = hocusPort({ WebSocket: FakeWS as unknown as typeof WebSocket, url: () => 'ws://x/collab' }).open(NAME, META, { id: 'tmod', name: '시험 모델러' });
    await tick();
    const ws = FakeWS.last!;
    ws.open();
    await tick();
    const server = fromSnapshot(sampleSnapshot({ meta: META }));
    const notice = (n: object) => ws.recv(frame(NAME, 5, (e) => encoding.writeVarString(e, JSON.stringify(n))));
    ws.recv(frame(NAME, 2, (e) => (encoding.writeVarUint(e, 2), encoding.writeVarString(e, 'read-write'))));
    ws.recv(frame(NAME, 0, (e) => sync.writeSyncStep2(e, server)));
    notice({ t: 'state', state: 'edit', readOnly: false });
    expect(s.getState().conn).toBe('online');
    expect(s.getState().appliedSeq).toBeNull();
    notice({ t: 'ack', seq: 5, n: 0 });
    expect(s.getState().appliedSeq).toBeNull();
    notice({ t: 'seq', seq: 8 });
    expect(s.getState().appliedSeq).toBe(8);
    notice({ t: 'seq', seq: 6 }); // 작은 값은 무시(Y 내용은 사라지지 않는다)
    expect(s.getState().appliedSeq).toBe(8);
    s.close();
  });
  it('[BH-model-035][BH-model-034] 인증 거부(not-found) = 처음 열 때 gone · 네트워크 끊김 = 끊김 + 재연결 대기', async () => {
    vi.useRealTimers();
    const { hocusPort } = await import('../src/pages/model/collab/hocusPort');
    const port = hocusPort({ WebSocket: FakeWS as unknown as typeof WebSocket, url: () => 'ws://x/collab' });
    const s = port.open(NAME, META, null);
    const events: SessionEvent[] = [];
    s.onEvent((e) => events.push(e));
    await tick();
    FakeWS.last!.open();
    await tick();
    FakeWS.last!.recv(frame(NAME, 2, (e) => (encoding.writeVarUint(e, 1), encoding.writeVarString(e, 'not-found'))));
    expect(events).toEqual([{ t: 'gone' }]);
    s.close();
    const t = port.open(NAME, META, { id: 'tmod', name: 'x' });
    await tick();
    FakeWS.last!.close();
    await tick();
    expect(t.getState().conn).toBe('offline');
    t.close();
  });
});
