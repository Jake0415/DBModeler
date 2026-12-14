// collab 단위 시험 — 설정 · 쓰기 구간 · 빈도 상한 · 세션 판정 · 접속 판정 표 · Origin · 통째 반영 검사 · 채널 이름.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { Actor, Role } from '@neodb/domain';
import { loadConfig } from '../src/config.js';
import { WriteSection } from '../src/section.js';
import { RateGate } from '../src/rate.js';
import { judgeSession, parseCookie, sha256Hex, userDenyReason, type SessionRow } from '../src/auth/session.js';
import { originAllowed } from '../src/auth/origin.js';
import { SESS_REV_CHANNEL } from '../src/auth/revocation.js';
import { judgeAccess } from '../src/access.js';
import { incomplete } from '../src/complete.js';

describe('설정(환경 변수)', () => {
  it('[RP-R02] 기본값 — 포트 4320 · 갱신 1 MiB · 전송 4배 · 초당 50(버스트 200) · 체크포인트 500건/10분 · 내림 60초 · 저장 실패 30초 · 종료 10초', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://neodb_app:x@h/db' });
    expect(c).toMatchObject({
      port: 4320, maxUpdateBytes: 1 << 20, maxPayload: 4 << 20, ratePerSec: 50, rateBurst: 200, rateStrikes: 3, rateStrikeWindowMs: 10_000,
      checkpointEvery: 500, checkpointIntervalMs: 600_000, unloadIdleMs: 60_000, saveFailMs: 30_000, shutdownMs: 10_000, sessionIdleMin: 30,
      dbStatementTimeoutMs: 15_000, authVerifyTimeoutMs: 10_000,
    });
  });
  it('[RP-R02] 환경 변수로 조정하고, 숫자가 아니거나 0 이하이면 이유를 보이며 멈춘다 · DATABASE_URL 없으면 멈춘다', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://a@b/c', COLLAB_PORT: '0', COLLAB_MAX_UPDATE_BYTES: '1024', COLLAB_CHECKPOINT_EVERY: '7' });
    expect([c.port, c.maxUpdateBytes, c.maxPayload, c.checkpointEvery]).toEqual([0, 1024, 4096, 7]);
    expect(() => loadConfig({ DATABASE_URL: 'x', COLLAB_RATE_PER_SEC: 'abc' })).toThrow(/COLLAB_RATE_PER_SEC/);
    expect(() => loadConfig({ DATABASE_URL: 'x', COLLAB_RATE_BURST: '0' })).toThrow(/COLLAB_RATE_BURST/);
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});

describe('문서별 쓰기 구간(스파이크 section.ts 이식)', () => {
  const stats = () => ({ entered: 0, waited: 0, maxWaiting: 0, waitMs: 0, waitMaxMs: 0, heldMs: 0, heldMaxMs: 0 });
  it('[RP-R02][ARCH-13.1] 비어 있으면 그 자리에서, 쥔 것이 있으면 온 순서대로 넘겨받는다 · 쥐지 않은 것이 놓으면 아무 일 없음', async () => {
    const s = new WriteSection<{ n: number }>(stats());
    const a = { n: 1 }, b = { n: 2 }, c = { n: 3 };
    expect(s.enter(a)).toBe(a);
    const pb = s.enter(b), pc = s.enter(c);
    expect(pb).toBeInstanceOf(Promise);
    expect(s.waiting).toBe(2);
    expect(s.leave(b)).toBe(false);
    expect(s.leave(a)).toBe(true);
    expect(s.holder).toBe(b);
    await expect(pb).resolves.toBe(b);
    s.leave(b);
    await expect(pc).resolves.toBe(c);
    s.leave(c);
    expect(s.holder).toBeNull();
  });
  it('[RP-R02] run은 fn이 던져도 놓는다', async () => {
    const s = new WriteSection<object>(stats());
    await expect(s.run({}, () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(s.holder).toBeNull();
    expect(await s.run({}, () => 7)).toBe(7);
  });
});

describe('빈도 상한(연결당 쓰기 메시지)', () => {
  it('[RP-R02] 버스트 200까지 받고, 그 뒤는 초당 50건씩 채워진다 · 10초 안 3번 넘으면 닫기', () => {
    let t = 0;
    const g = new RateGate({ perSec: 50, burst: 200, strikes: 3, strikeWindowMs: 10_000 }, () => t);
    let ok = 0;
    for (let i = 0; i < 250; i++) if (g.take() === 'ok') ok++;
    expect(ok).toBe(200);
    // 넘은 50번은 '넘음' 한 번으로 센다(연속으로 넘는 동안은 한 번) — 아직 닫지 않는다
    expect(g.strikeCount).toBe(1);
    t = 1000; // 1초 → 50건 채움
    let more = 0;
    for (let i = 0; i < 60; i++) { const r = g.take(); if (r === 'ok') more++; }
    expect(more).toBe(50);
    expect(g.strikeCount).toBe(2);
    t = 2000;
    for (let i = 0; i < 50; i++) g.take();
    expect(g.take()).toBe('close'); // 세 번째 넘음(10초 안)
  });
  it('[RP-R02] 넘음이 10초 밖으로 밀려나면 다시 센다', () => {
    let t = 0;
    const g = new RateGate({ perSec: 1, burst: 1, strikes: 3, strikeWindowMs: 10_000 }, () => t);
    expect(g.take()).toBe('ok');
    expect(g.take()).toBe('limited');
    t = 11_000; expect(g.take()).toBe('ok'); expect(g.take()).toBe('limited');
    t = 22_000; expect(g.take()).toBe('ok'); expect(g.take()).toBe('limited');
    expect(g.strikeCount).toBe(1);
  });
});

describe('세션 판정(api session.service.ts resolve와 같은 답 — 읽기만)', () => {
  const now = Date.parse('2026-12-08T10:00:00Z');
  const base: SessionRow = {
    sessionId: 's', userId: 'u1', rev: 3, pwChangeOnly: false,
    lastSeen: new Date(now - 60_000), expiresAt: new Date(now + 3_600_000),
    user: { id: 'u1', name: '모델러', sessRev: 3, status: 'active', kind: 'in', until: null, viewScope: null, pwTemp: false, roles: ['modeler'], systems: ['HR'] },
  };
  const j = (r: SessionRow | null, token: string | undefined = 't') => judgeSession(token, r, now, '2026-12-08', 30);
  it('[RP-R02][ARCH-13.1] 쿠키 없음 = session-invalid · 행 없음 = session-expired · 회수 rev = session-revoked · 변경 전용 = session-invalid', () => {
    expect(judgeSession(undefined, base, now, '2026-12-08', 30)).toEqual({ reason: 'session-invalid' });
    expect(judgeSession('', base, now, '2026-12-08', 30)).toEqual({ reason: 'session-invalid' });
    expect(j(null)).toEqual({ reason: 'session-expired' });
    expect(j({ ...base, user: { ...base.user, sessRev: 4 } })).toEqual({ reason: 'session-revoked' });
    expect(j({ ...base, pwChangeOnly: true })).toEqual({ reason: 'session-invalid' });
  });
  it('[RP-R02][F-1239] 중지 = session-revoked · 사용 기한 지남 = account-expired · 절대 만료 · 유휴 30분 = session-expired · 정상 = Actor', () => {
    expect(j({ ...base, user: { ...base.user, status: 'stopped' } })).toEqual({ reason: 'session-revoked' });
    expect(j({ ...base, user: { ...base.user, until: '2026-12-07' } })).toEqual({ reason: 'account-expired' });
    // worker 만료 처리(D-148)는 rev도 올린다 — 기한 지남이 회수보다 먼저 · 중지와 겹치면 중지(관리자 조치)가 먼저
    expect(j({ ...base, user: { ...base.user, until: '2026-12-07', sessRev: 4 } })).toEqual({ reason: 'account-expired' });
    expect(j({ ...base, user: { ...base.user, until: '2026-12-07', status: 'stopped' } })).toEqual({ reason: 'session-revoked' });
    expect(j({ ...base, user: { ...base.user, until: '2026-12-08' } })).toMatchObject({ rev: 3 }); // 기한 당일은 아직 쓸 수 있다
    expect(userDenyReason({ status: 'active', until: null }, '2026-12-08')).toBeNull();
    expect(userDenyReason({ status: 'active', until: '2026-12-07' }, '2026-12-08')).toBe('account-expired');
    expect(userDenyReason({ status: 'stopped', until: null }, '2026-12-08')).toBe('session-revoked');
    expect(j({ ...base, expiresAt: new Date(now - 1) })).toEqual({ reason: 'session-expired' });
    expect(j({ ...base, lastSeen: new Date(now - 31 * 60_000) })).toEqual({ reason: 'session-expired' });
    const ok = j(base);
    expect(ok).toMatchObject({ actor: { id: 'u1', roles: ['modeler'], systems: ['HR'], status: 'active' }, rev: 3 });
  });
  it('[RP-R02] 쿠키 읽기 · sha256(api와 같은 해시)', () => {
    expect(parseCookie('a=1; neodb_sid=abc%20d; b=2', 'neodb_sid')).toBe('abc d');
    expect(parseCookie(null, 'neodb_sid')).toBeUndefined();
    expect(parseCookie('neodb_sid=', 'neodb_sid')).toBeUndefined();
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('[RP-R02] 회수 채널 이름은 api(sess-rev.listener.ts)와 같은 iam_sess_rev', () => {
    expect(SESS_REV_CHANNEL).toBe('iam_sess_rev');
  });
});

describe('WS Origin(api guards.ts 17줄과 같은 규칙)', () => {
  it('[RP-R02][ARCH-13.1] Origin이 없으면 통과, 있으면 host가 같아야 — 해석할 수 없으면 다른 출처', () => {
    expect(originAllowed(undefined, 'neo.local')).toBe(true);
    expect(originAllowed('https://neo.local', 'neo.local')).toBe(true);
    expect(originAllowed('https://evil.example', 'neo.local')).toBe(false);
    expect(originAllowed('null', 'neo.local')).toBe(false);
    expect(originAllowed('https://neo.local:8443', 'neo.local')).toBe(false);
  });
});

describe('접속 판정 표(권한 영향 ② ③ — 세션이 유효한 뒤)', () => {
  const actor = (roles: Role[], systems: string[], kind: Actor['kind'] = 'in'): Actor => ({ id: 'x', name: 'x', roles, systems, status: 'active', kind });
  const who: Record<string, Actor> = {
    modeler: actor(['modeler'], ['HR']),
    bizIn: actor(['biz'], ['HR']),
    bizOut: actor(['biz'], ['FIN']),
    viewer: actor(['da'], []), // 내부 기관 — 조회 범위 org
    extViewer: actor(['auditor'], ['FIN'], 'aud'), // 감리 — 담당 시스템만
  };
  const rows: [string, 'HR' | null, 'edit' | 'review' | 'confirmed', string][] = [];
  for (const state of ['edit', 'review', 'confirmed'] as const) {
    rows.push(['modeler', 'HR', state, state === 'edit' ? 'rw' : 'ro']);
    rows.push(['bizIn', 'HR', state, state === 'edit' ? 'rw' : 'ro']);
    rows.push(['bizOut', 'HR', state, 'ro']); // 내부 기관이라 볼 수는 있다(조회 범위 org) · 담당 밖이라 편집 못 함
    rows.push(['viewer', 'HR', state, 'ro']);
    rows.push(['extViewer', 'HR', state, 'not-found']); // 범위 밖
    rows.push(['modeler', null, state, 'not-found']); // 없는 영역 · 지운 영역 · 없는 버전
  }
  it.each(rows)('[RP-R02][ARCH-13.2] %s · 시스템 %s · %s → %s', (w, sys, state, want) => {
    const r = judgeAccess(who[w]!, sys === null ? null : { systemCode: sys, state }, '2026-12-08');
    expect('deny' in r ? r.deny : r.readOnly ? 'ro' : 'rw').toBe(want);
  });
  it('[RP-R02][ARCH-13.2] 범위 밖과 없는 영역은 같은 답(not-found) — 존재를 알리지 않는다', () => {
    expect(judgeAccess(who.extViewer!, { systemCode: 'HR', state: 'edit' }, '2026-12-08')).toEqual(judgeAccess(who.extViewer!, null, '2026-12-08'));
  });
});

describe('통째 반영 검사(incomplete — 스파이크 collab.ts 95줄)', () => {
  it('[RP-R02][ARCH-13.1] 앞선 편집이 빠진 갱신 · 없는 대상을 지우는 갱신은 이유를 돌려주고, 이어지는 갱신은 null', () => {
    const server = new Y.Doc();
    const client = new Y.Doc();
    const ups: Uint8Array[] = [];
    client.on('update', (u: Uint8Array) => ups.push(u));
    client.getMap('m').set('a', 1);
    client.getMap('m').set('b', 2);
    expect(incomplete(server, ups[1]!)).toMatch(/없다/);
    expect(incomplete(server, ups[0]!)).toBeNull();
    Y.applyUpdate(server, ups[0]!);
    expect(incomplete(server, ups[1]!)).toBeNull();
    // 서버가 모르는 항목을 지우는 갱신
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(client));
    const del: Uint8Array[] = [];
    other.on('update', (u: Uint8Array) => del.push(u));
    other.getMap('m').delete('b');
    const fresh = new Y.Doc();
    expect(incomplete(fresh, del[0]!)).toMatch(/삭제 대상/);
  });
});

describe('쓰기 메시지 판별(수정 2 TP2403-R1-01)', () => {
  const frame = (type: number, sub: number) => new Uint8Array([3, 0x61, 0x62, 0x63, type, sub, 0]);
  it('[RP-R02][ARCH-13.1] Sync · SyncReply의 SyncStep2 · Update만 쓰기 — SyncStep1 · 인식 정보 · 잘린 메시지는 아님', async () => {
    const { isWriteMessage } = await import('../src/messages.js');
    expect([frame(0, 1), frame(0, 2), frame(4, 1), frame(4, 2)].map(isWriteMessage)).toEqual([true, true, true, true]);
    expect([frame(0, 0), frame(4, 0), frame(1, 2), frame(5, 1), new Uint8Array([9, 1]), new Uint8Array([])].map(isWriteMessage)).toEqual([false, false, false, false, false, false]);
  });
});
