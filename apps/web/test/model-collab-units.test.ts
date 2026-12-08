// T-P2-406w 단위 시험 — 공동 편집 세션 상태 기계(collab/session.ts) · 쓰기 메시지 판별 · 미저장 떼기 · 타이머 소유(F-468) · 활동 요청(F-393) · 되돌리기 검증(F-474)
// provider 없이 — 가짜 연결(Link)과 가짜 타이머로 상태 기계만 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import { applyFkPlan, createDoc, docName, fromSnapshot, liveItems, validateUpdate, type ServerNotice } from '@neodb/model-doc';
import { canUser } from '@neodb/rules';
import { createSession, writeKind, heldSince, confirmSaveOf, BACKOFF, RO, type Link } from '../src/pages/model/collab/session';
import { createActivity, ACTIVITY_GAP } from '../src/pages/model/collab/activity';
import { LOCAL, REMOTE, memoryPort, sessionName, type SessionEvent } from '../src/pages/model/collabPort';
import { editAccessOf } from '../src/pages/model/modelRules';
import * as ed from '../src/pages/model/edits';
import { meToActor, rulesCtxFor } from '../src/session/access';
import { meOf } from './fixtures';
import { sampleSnapshot } from './modelFixtures';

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

/** 가짜 연결 — 부른 횟수만 센다. provider처럼 원격 갱신은 PROVIDER origin으로 */
const PROVIDER = { provider: true };
function fakeLink() {
  const calls = { connect: 0, disconnect: 0, destroy: 0, local: [] as unknown[] };
  const link: Link = {
    connect: () => void (calls.connect += 1),
    disconnect: () => void (calls.disconnect += 1),
    destroy: () => void (calls.destroy += 1),
    setLocal: (l) => void calls.local.push(l),
  };
  return { link, calls };
}

function setup(o: { openState?: 'edit' | 'review' | 'confirmed'; seed?: boolean; touch?: () => Promise<{ ok: true; status: number } | { ok: false; status: number; error: { code: string } }> } = {}) {
  const doc = o.seed === false ? new Y.Doc() : fromSnapshot(sampleSnapshot({ meta: META }));
  const { link, calls } = fakeLink();
  const { session, feed } = createSession({ doc, name: NAME, link, isRemote: (x) => x === PROVIDER, openState: o.openState ?? 'edit', touch: o.touch });
  const events: SessionEvent[] = [];
  session.onEvent((e) => events.push(e));
  const st = () => session.getState();
  /** 접속 완료(synced + state) */
  const online = (readOnly = false, state: 'edit' | 'review' | 'confirmed' = 'edit') => {
    feed.status('connecting');
    feed.status('connected');
    feed.synced();
    feed.notice({ t: 'state', state, readOnly });
  };
  /** 내 편집 한 건 — 연결돼 있으면 provider처럼 갱신 메시지를 보낸다 */
  const edit = (sendNow = true) => {
    doc.transact(() => doc.getMap('entities').get('e-cust') && (doc.getMap('entities').get('e-cust') as Y.Map<unknown>).set('desc', `d${Math.random()}`), LOCAL);
    if (sendNow) feed.sent(UPDATE());
  };
  const ack = (n: number, seq = 10) => feed.notice({ t: 'ack', seq, n });
  return { doc, link, calls, session, feed, events, st, online, edit, ack };
}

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

describe('접속 · 저장 ACK(BH-model-029)', () => {
  it('[BH-model-029][ARCH-13.1] synced만 · state만으로는 접속 완료 아님 — 둘 다 와야 online · 그 전 편집 막음', () => {
    const t = setup();
    expect(t.calls.connect).toBe(1);
    expect(t.st().conn).toBe('connecting');
    expect(t.st().readOnly).toBe(RO.connecting);
    t.feed.status('connected');
    t.feed.synced();
    expect(t.st().conn).toBe('connecting');
    expect(t.st().readOnly).toBe(RO.connecting);
    t.feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().conn).toBe('online');
    expect(t.st().readOnly).toBeNull();
    expect(t.st().save.kind).toBe('ok');
    // state 먼저 · synced 나중도 같다
    const u = setup();
    u.feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(u.st().conn).toBe('connecting');
    u.feed.synced();
    expect(u.st().conn).toBe('online');
  });
  it('[BH-model-029] 쓰기 3건 → ack 2 → 저장 중 유지 → ack 1 → 저장됨(서버) · ACK 받은 시각', () => {
    const t = setup();
    t.online();
    t.feed.sent(STEP2());
    t.ack(1, 4); // 접속 동기화 응답
    t.edit();
    t.edit();
    t.edit();
    expect(t.st().save.kind).toBe('run');
    expect(t.st().unsaved).toBe(3);
    expect(t.st().pending).toBe(3);
    vi.setSystemTime(new Date(2026, 11, 8, 9, 7));
    t.ack(2, 6);
    expect(t.st().save.kind).toBe('run');
    expect(t.st().unsaved).toBe(1);
    vi.setSystemTime(new Date(2026, 11, 8, 9, 8));
    t.ack(1, 7);
    expect(t.st().save).toMatchObject({ kind: 'ok', why: null, retry: false });
    expect(t.st().save.at!.getMinutes()).toBe(8);
    expect(t.st().ackSeq).toBe(7);
    expect(t.st().unsaved).toBe(0);
    expect(t.st().pending).toBe(0);
  });
  it('[BH-model-029] 원격 갱신 · 1단계 · 인식 정보는 보낸 수 · 미저장에 세지 않는다', () => {
    const t = setup();
    t.online();
    t.doc.transact(() => t.doc.getMap('entities').delete('nope'), PROVIDER);
    t.feed.sent(STEP1());
    t.feed.sent(raw(1));
    expect(t.st().pending).toBe(0);
    expect(t.st().unsaved).toBe(0);
    expect(t.st().save.kind).toBe('ok');
  });
  it('[BH-model-037][model.edit] 조회 전용 연결 — 내용 없는 접속 동기화 응답은 ACK가 오지 않으므로 기다리지 않는다', () => {
    const t = setup();
    t.feed.synced();
    t.feed.sent(STEP2());
    t.feed.notice({ t: 'state', state: 'edit', readOnly: true });
    expect(t.st().pending).toBe(0);
    expect(t.st().readOnly).toBe(RO.start);
    expect(t.st().save.kind).toBe('ok');
  });
});

describe('끊김 · 재연결(BH-model-129 · 130)', () => {
  it('[BH-model-129][BH-model-130] 끊김 → 편집 2건 → 저장 안 됨 · 연결 끊김 → 1초 뒤 자동 재연결 → ACK 끝 = 재연결 사건(n 2 · ok)', () => {
    const t = setup();
    t.online();
    t.feed.closed('');
    expect(t.st().conn).toBe('offline');
    expect(t.st().others).toEqual([]);
    expect(t.calls.disconnect).toBe(1); // provider 자체 재시도를 멈추고 세션이 재연결 시점을 갖는다
    t.edit(false);
    t.edit(false);
    expect(t.st().save).toMatchObject({ kind: 'err', why: '연결 끊김' });
    expect(t.st().unsaved).toBe(2);
    expect(t.st().readOnly).toBeNull(); // 끊긴 동안 로컬 편집 허용
    vi.advanceTimersByTime(999);
    expect(t.calls.connect).toBe(1);
    vi.advanceTimersByTime(1);
    expect(t.calls.connect).toBe(2);
    t.feed.status('connecting');
    // provider가 쌓아 둔 갱신 2건 + 접속 동기화 응답
    t.feed.sent(UPDATE());
    t.feed.sent(UPDATE());
    t.online();
    t.feed.sent(STEP2());
    expect(t.st().conn).toBe('online');
    expect(t.st().save.kind).toBe('run');
    expect(t.events).toEqual([]);
    t.ack(3);
    expect(t.events).toEqual([{ t: 'reconnected', n: 2, ok: true }]);
    expect(t.st().save.kind).toBe('ok');
  });
  it('[BH-model-130] 끊김 → 편집 0건 → [다시 연결] = 즉시 연결 · 재연결 사건(n 0)', async () => {
    const t = setup();
    t.online();
    t.feed.closed('server-shutdown');
    const p = t.session.reconnect();
    expect(t.calls.connect).toBe(2);
    expect(vi.getTimerCount()).toBe(0); // 즉시 연결이 기다리던 재연결 타이머를 지운다
    t.online();
    await expect(p).resolves.toEqual({ n: 0, ok: true });
    expect(t.events).toEqual([{ t: 'reconnected', n: 0, ok: true }]);
  });
  it('[BH-model-130] 재연결됐지만 ACK 전에 save-failed = 재연결 사건 ok false · 이유', async () => {
    const t = setup();
    t.online();
    t.feed.closed('');
    t.edit(false);
    const p = t.session.reconnect();
    t.online();
    t.feed.sent(UPDATE());
    t.feed.notice({ t: 'save-failed' });
    await expect(p).resolves.toEqual({ n: 1, ok: false, why: '서버 저장 실패' });
  });
  it('[BH-model-130] 재연결 지연 = 1 · 2 · 4 · 8 · 16 · 30 · 30초(최대 30초), 접속하면 처음부터', () => {
    expect(BACKOFF).toEqual([1000, 2000, 4000, 8000, 16000, 30000]);
    const t = setup();
    t.feed.closed('');
    const at: number[] = [];
    for (const ms of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
      const before = t.calls.connect;
      vi.advanceTimersByTime(ms - 1);
      expect(t.calls.connect).toBe(before);
      vi.advanceTimersByTime(1);
      expect(t.calls.connect).toBe(before + 1);
      at.push(ms);
      t.feed.closed(''); // 이번 시도도 실패
    }
    t.online();
    t.feed.closed('');
    vi.advanceTimersByTime(1000);
    expect(at).toHaveLength(7);
    expect(t.calls.connect).toBe(9);
  });
});

describe('쓰기 거부 · 저장 실패(BH-model-030 · 031 · ARCH-13.1)', () => {
  for (const reason of ['read-only', 'invalid', 'dangling-relation', 'update-too-large'] as const) {
    it(`[BH-model-030][ARCH-13.1][F-105] reject ${reason} — 서버에 없는 편집을 떼어 둠(바이트 대조) · 연결 끊음 · 다시 보내지 않음 · 편집 막음`, () => {
      const t = setup();
      t.online();
      const server = new Y.Doc();
      Y.applyUpdate(server, Y.encodeStateAsUpdate(t.doc));
      const sv = Y.encodeStateVector(server);
      t.edit();
      const expected = Y.encodeStateAsUpdate(t.doc, sv);
      const n: ServerNotice = reason === 'dangling-relation' ? { t: 'reject', reason, seq: 9, sv: b64(sv), issues: [{ code: reason, path: 'relations.r1' }] } : { t: 'reject', reason, seq: 9, sv: b64(sv) };
      t.feed.notice(n);
      expect([...t.st().held!]).toEqual([...expected]);
      expect([...heldSince(t.doc, b64(sv))]).toEqual([...expected]);
      expect(t.calls.disconnect).toBe(1);
      expect(t.st().readOnly).toBe(RO.rejected);
      expect(t.st().save).toMatchObject({ kind: 'err', why: reason === 'read-only' ? '권한 변경' : '저장 실패', retry: false });
      expect(t.events).toEqual([{ t: 'rejected', reason, why: reason === 'read-only' ? '권한 변경' : '저장 실패' }]);
      // 재전송 0 — 닫기 · 타이머 · [다시 시도] · [다시 연결] 모두 다시 붙지 않는다
      t.feed.closed('');
      vi.advanceTimersByTime(120_000);
      expect(t.session.retry()).toBe(false);
      void t.session.reconnect();
      expect(t.calls.connect).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
    });
  }
  it('[BH-model-030][F-105] reject read-only가 버전 상태 바뀜 뒤면 이유 = 버전 잠김', () => {
    const t = setup();
    t.online();
    t.edit();
    t.feed.notice({ t: 'state', state: 'review', readOnly: true });
    t.feed.notice({ t: 'reject', reason: 'read-only', seq: 3, sv: b64(Y.encodeStateVector(new Y.Doc())) });
    expect(t.st().save.why).toBe('버전 잠김');
  });
  it('[BH-model-030] reject rate-limited — 한 번만 자동으로 다시 붙어 서버본에 다시 합침(확인 필요 2) · 두 번째는 일반 거부', () => {
    const t = setup();
    t.online();
    t.edit();
    const sv = b64(Y.encodeStateVector(new Y.Doc()));
    t.feed.notice({ t: 'reject', reason: 'rate-limited', seq: 1, sv });
    expect(t.calls.disconnect).toBe(1);
    expect(t.events).toEqual([]);
    expect(t.st().save.kind).toBe('run');
    vi.advanceTimersByTime(BACKOFF[1]!);
    expect(t.calls.connect).toBe(2);
    t.online();
    t.feed.sent(STEP2());
    t.feed.notice({ t: 'reject', reason: 'rate-limited', seq: 1, sv });
    expect(t.events).toEqual([{ t: 'rejected', reason: 'rate-limited', why: '저장 실패' }]);
    expect(t.st().readOnly).toBe(RO.rejected);
  });
  it('[BH-model-030] reject rate-limited 뒤 다시 붙어 저장되면 다음 rate-limited도 한 번 더 자동', () => {
    const t = setup();
    t.online();
    t.edit();
    const sv = b64(Y.encodeStateVector(new Y.Doc()));
    t.feed.notice({ t: 'reject', reason: 'rate-limited', seq: 1, sv });
    vi.advanceTimersByTime(BACKOFF[1]!);
    t.online();
    t.feed.sent(STEP2());
    t.ack(1);
    expect(t.st().save.kind).toBe('ok');
    t.edit();
    t.feed.notice({ t: 'reject', reason: 'rate-limited', seq: 1, sv });
    expect(t.events).toEqual([]);
  });
  it('[BH-model-030][BH-model-031] save-failed → 저장 안 됨 · 서버 저장 실패 + [다시 시도] → state readOnly → 복구(readOnly false + ACK) = 저장했습니다', () => {
    const t = setup();
    t.online();
    t.edit();
    t.feed.notice({ t: 'save-failed' });
    expect(t.st().save).toMatchObject({ kind: 'err', why: '서버 저장 실패', retry: true });
    expect(t.st().held).toBeInstanceOf(Uint8Array);
    t.feed.notice({ t: 'state', state: 'edit', readOnly: true });
    expect(t.st().readOnly).toBe(RO.saveFailed);
    t.feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().readOnly).toBeNull();
    expect(t.st().save.kind).toBe('err');
    t.ack(1);
    expect(t.st().save).toMatchObject({ kind: 'ok', retry: false });
    expect(t.st().held).toBeNull();
    expect(t.events).toEqual([{ t: 'saved' }]);
  });
  it('[BH-model-031][F-468] [다시 시도] = 즉시 다시 연결 · 재동기화(기다리던 재연결 타이머를 지움)', () => {
    const t = setup();
    t.online();
    t.edit();
    t.feed.notice({ t: 'save-failed' });
    expect(t.session.retry()).toBe(false);
    expect(t.calls.disconnect).toBe(1);
    expect(t.calls.connect).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
    t.online();
    t.feed.sent(STEP2());
    t.ack(1);
    expect(t.events).toEqual([{ t: 'saved' }]);
  });
  it('[BH-model-030] save-failed 뒤 ACK 없이 readOnly가 풀려도 보낸 것이 없으면 저장됨', () => {
    const t = setup();
    t.online();
    t.feed.notice({ t: 'save-failed' });
    t.feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().save.kind).toBe('ok');
    expect(t.events).toEqual([{ t: 'saved' }]);
  });
});

describe('state 알림 · 닫기 사유(BH-model-028 · 033 · 034 · 035 · 037 · 431)', () => {
  for (const state of ['review', 'confirmed'] as const) {
    it(`[BH-model-033][BH-model-028][BH-model-431] 열 때 edit → state ${state} = 잠금 · 미저장 편집 떼어 둠 · 저장 안 됨 · 버전 잠김`, () => {
      const t = setup();
      t.online();
      t.edit();
      t.feed.notice({ t: 'state', state, readOnly: true });
      expect(t.st().lock).toEqual({ reason: state });
      expect(t.st().held!.byteLength).toBeGreaterThan(2);
      expect(t.st().save).toMatchObject({ kind: 'err', why: '버전 잠김' });
      expect(t.st().readOnly).toBeNull();
    });
  }
  it('[BH-model-037] 처음부터 review(열 때도 review) = 잠금 아님(화면 판정이 조회 전용)', () => {
    const t = setup({ openState: 'review' });
    t.online(true, 'review');
    expect(t.st().lock).toBeNull();
    expect(t.st().conn).toBe('online');
  });
  it('[BH-model-033] 미저장 없이 잠기면 저장 표시는 그대로', () => {
    const t = setup();
    t.online();
    t.feed.notice({ t: 'state', state: 'confirmed', readOnly: true });
    expect(t.st().lock).toEqual({ reason: 'confirmed' });
    expect(t.st().save.kind).toBe('ok');
  });
  it('[BH-model-037] edit 중 readOnly로 바뀜(저장 실패 아님) = 포트 조회 전용 이유 · 다시 풀리면 해제', () => {
    const t = setup();
    t.online();
    t.feed.notice({ t: 'state', state: 'edit', readOnly: true });
    expect(t.st().readOnly).toBe(RO.changed);
    t.feed.notice({ t: 'state', state: 'edit', readOnly: false });
    expect(t.st().readOnly).toBeNull();
  });
  it('[BH-model-034][BH-model-035] 닫기 사유 9종 — 로그인 · 권한 회수 · 영역 정리 · 처음 열 때 not-found · 자동 재연결', () => {
    const go = (reason: string, first = false) => {
      const t = setup();
      if (!first) t.online();
      if (!first) t.edit();
      t.feed.closed(reason);
      return t;
    };
    expect(go('session-invalid').events).toEqual([{ t: 'login', code: 'AUTH_REQUIRED' }]);
    expect(go('session-expired').events).toEqual([{ t: 'login', code: 'SESSION_EXPIRED' }]);
    const rv = go('session-revoked');
    expect(rv.st().lock).toEqual({ reason: 'revoked' });
    expect(rv.st().save).toMatchObject({ kind: 'err', why: '권한 변경' });
    const gone = go('not-found');
    expect(gone.st().lock).toEqual({ reason: 'area-gone' });
    expect(gone.st().save.why).toBe('영역 정리됨');
    expect(go('not-found', true).events).toEqual([{ t: 'gone' }]);
    for (const r of ['session-invalid', 'session-expired', 'session-revoked', 'not-found']) {
      const t = go(r);
      vi.advanceTimersByTime(60_000);
      expect(t.calls.connect).toBe(1); // 다시 붙지 않는다
    }
    for (const r of ['owner-conflict', 'server-shutdown', 'rate-limited', 'load-failed']) {
      const t = go(r);
      expect(t.st().conn).toBe('offline');
      expect(t.st().save.why).toBe('연결 끊김');
      vi.advanceTimersByTime(1000);
      expect(t.calls.connect).toBe(2);
    }
    const u = go('unsupported-sync-type');
    expect(u.st().save).toMatchObject({ kind: 'err', why: '서버 동기화 오류' });
    vi.advanceTimersByTime(1000);
    expect(u.calls.connect).toBe(2);
  });
  it('[BH-model-034] 인증 거부 뒤 따라오는 빈 닫기는 무시(사건 한 번)', () => {
    const t = setup();
    t.feed.closed('session-expired');
    t.feed.closed('');
    expect(t.events).toEqual([{ t: 'login', code: 'SESSION_EXPIRED' }]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('[ARCH-13.1] fixed · batch = 사건으로만(토스트 없음) · hello는 무시 · 구독 전 사건은 첫 구독 때', () => {
    const doc = new Y.Doc();
    const { link } = fakeLink();
    const { session, feed } = createSession({ doc, name: NAME, link, isRemote: () => false });
    feed.notice({ t: 'hello', conn: 'c1' });
    feed.notice({ t: 'fixed', ids: ['r1'], grp: 'g1' });
    feed.notice({ t: 'batch', kind: 'restore', changeBatchId: 'b1', seqTo: 5 });
    const got: SessionEvent[] = [];
    session.onEvent((e) => got.push(e));
    expect(got).toEqual([
      { t: 'fixed', ids: ['r1'], grp: 'g1' },
      { t: 'batch', kind: 'restore', changeBatchId: 'b1', seqTo: 5 },
    ]);
  });
  it('[BH-model-129] 접속자 — online일 때만 보이고 끊기면 비움 · 내 선택은 인식 정보로', () => {
    const t = setup();
    const p = [{ id: 'u2', name: '홍설계', mode: 'edit' as const, editing: null, color: 'var(--p-1)' }];
    t.feed.others(p);
    expect(t.st().others).toEqual([]);
    t.online();
    t.feed.others(p);
    expect(t.st().others).toEqual(p);
    t.session.setLocal({ selected: 'e-cust', editing: null });
    expect(t.calls.local).toEqual([{ selected: 'e-cust', editing: null }]);
    t.feed.closed('');
    expect(t.st().others).toEqual([]);
  });
});

describe('타이머 소유(F-468)', () => {
  it('[F-468] 닫은 세션 — 남은 타이머 0 · 이전 콜백 · 늦은 알림은 아무것도 하지 않음', () => {
    const t = setup();
    t.online();
    t.feed.closed('');
    expect(vi.getTimerCount()).toBe(1);
    let calls = 0;
    t.session.subscribe(() => (calls += 1));
    t.session.close();
    expect(vi.getTimerCount()).toBe(0);
    expect(t.calls.destroy).toBe(1);
    vi.advanceTimersByTime(60_000);
    t.feed.synced();
    t.feed.notice({ t: 'state', state: 'review', readOnly: true });
    t.feed.closed('session-expired');
    t.session.onActivity();
    expect(calls).toBe(0);
    expect(t.calls.connect).toBe(1);
    t.session.close();
    expect(t.calls.destroy).toBe(1);
  });
  it('[F-468] 재연결 · 다시 시도를 거듭해도 타이머는 하나 이하', () => {
    const t = setup();
    t.online();
    t.feed.closed('');
    t.feed.closed('');
    expect(vi.getTimerCount()).toBe(1);
    void t.session.reconnect();
    expect(vi.getTimerCount()).toBe(0);
    t.feed.closed('');
    t.session.retry();
    t.feed.closed('');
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
    const touch = vi.fn(async () => ({ ok: true as const, status: 200 }));
    const t = setup({ touch });
    expect(ACTIVITY_GAP).toBe(5 * 60_000);
    t.session.onActivity();
    expect(touch).toHaveBeenCalledTimes(0); // 열 때 막 요청했다 — 5분 지나야
    vi.advanceTimersByTime(10 * 60_000); // 활동 없음 — 부르지 않는다(유휴 만료는 그대로)
    expect(touch).toHaveBeenCalledTimes(0);
    t.session.onActivity();
    t.session.onActivity();
    t.edit(false); // 편집도 활동
    expect(touch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(4 * 60_000);
    t.session.onActivity();
    expect(touch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    t.session.onActivity();
    expect(touch).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0); // 시각 비교만 — 타이머 없음
  });
  it('[F-393] 응답 401 = 로그인 사건(SESSION_EXPIRED · SESSION_REVOKED) · 그 밖 실패는 조용히', async () => {
    for (const [code, want] of [['SESSION_EXPIRED', 'SESSION_EXPIRED'], ['SESSION_REVOKED', 'SESSION_REVOKED'], ['AUTH_REQUIRED', 'AUTH_REQUIRED']] as const) {
      const t = setup({ touch: async () => ({ ok: false, status: 401, error: { code } }) });
      vi.advanceTimersByTime(ACTIVITY_GAP);
      t.session.onActivity();
      await vi.runAllTicks();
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
    let resolve!: (v: { ok: false; status: number; error: { code: string } }) => void;
    const touch = vi.fn(() => new Promise<{ ok: false; status: number; error: { code: string } }>((r) => (resolve = r)));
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

describe('603 꽂는 자리 — 저장 상태 값(ACK 기준)', () => {
  it('[ARCH-13.1] confirmSaveOf — 서버 순번 = 마지막 ACK · 미저장 이유 · 연결 끊김', () => {
    const t = setup();
    t.online();
    t.ack(0, 12);
    expect(confirmSaveOf(t.st())).toEqual({ serverSeq: 12, unsaved: null, localCopies: 0, syncPending: null, offline: false });
    t.edit();
    expect(confirmSaveOf(t.st())).toMatchObject({ unsaved: '저장 중', offline: false });
    t.feed.closed('');
    expect(confirmSaveOf(t.st())).toMatchObject({ unsaved: '연결 끊김', offline: true });
    expect(confirmSaveOf({ ...t.st(), unsaved: 0, pending: 0, ackSeq: undefined, kept: true })).toMatchObject({ serverSeq: 0, unsaved: null, localCopies: 1 });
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
    ws.recv(frame(NAME, 0, (e) => sync.writeSyncStep1(e, server))); // 서버 1단계 → 클라이언트 2단계 응답(쓰기)
    expect(writes(ws)).toBe(1);
    expect(s.getState().conn).toBe('connecting');
    ws.recv(frame(NAME, 5, (e) => encoding.writeVarString(e, JSON.stringify({ t: 'state', state: 'edit', readOnly: false }))));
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
