import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DICT_COMPARE_AUDIT, DICT_COMPARE_CSV_HEADERS, DICT_COMPARE_TEXT, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-301 통합 — 사전 시점 비교(SC-16 W2): 반영 순번(applied_seq)으로 같은 시각 순서 · 결과 분류 · 기본 시점 · 400 · a ≥ b 200 why ·
// 내려받기 CSV · 감사(내려받을 때마다) · 409 order · empty · 500 감사 실패 · 변경 내역 목록의 seq. 실제 DB(앱 계정 neodb_app).
type J = Record<string, unknown>;
const ACCOUNTS: Record<string, Role[]> = { tmod: ['modeler'], tda: ['da'], town: ['owner'], tview: [] };

describe('통합: 사전 시점 비교(T-P5-301)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;

  const owner = (text: string, params: unknown[] = []) => pg.owner.pool.query(text, params);

  async function req(method: 'GET' | 'POST', url: string, who: string, o: { body?: unknown; ifMatch?: number | string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && (url === '/approvals' || url === '/publications')) headers['idempotency-key'] = `k-${randomUUID()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  const get = (url: string, who = 'tmod') => req('GET', url, who);
  const download = (body: unknown, who = 'tview') => req('POST', '/dictionary/changes/compare/download', who, { body });
  async function apply(items: unknown[]): Promise<string> {
    const s = await req('POST', '/approvals', 'tmod', { body: { type: 'dict', basket: `b-${++seq}`, title: `신청 ${seq}`, why: '시험', items } });
    expect(s.status, s.raw).toBe(201);
    const id = s.body.id as string;
    expect((await req('POST', `/approvals/${id}/approve`, 'tda', { ifMatch: 1, body: {} })).status).toBe(200);
    const f = await req('POST', `/approvals/${id}/approve`, 'town', { ifMatch: 2, body: {} });
    expect(f.status, f.raw).toBe(200);
    return id;
  }
  const word = (name: string, abbr: string) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr });
  const retire = (id: string, name: string, abbr: string, ver = 1) => ({ key: `r-${id}`, kind: 'word', op: 'retire', itemId: id, itemVer: ver, name, abbr });
  const wordId = async (name: string) => (await owner('select id from dict.words where name = $1', [name])).rows[0]!.id as string;
  async function publish(): Promise<void> {
    const s = (await get('/publication-state', 'tda')).body as { round: number; pending: { targetHash: string } };
    const p = await req('POST', '/publications', 'tda', { ifMatch: s.round, body: { why: '정기 공표', targetHash: s.pending.targetHash } });
    expect(p.status, p.raw).toBe(201);
  }
  async function auditBroken<T>(fn: () => Promise<T>): Promise<T> {
    await owner(`create trigger t301_fail before insert on audit.events for each row execute function appr.t301_fail()`);
    try { return await fn(); } finally { await owner('drop trigger t301_fail on audit.events'); }
  }
  const auditCount = async () => Number((await owner(`select count(*)::int as n from audit.events where act = $1`, [DICT_COMPARE_AUDIT])).rows[0]!.n);

  let docA = '', docB = '', docC = '';
  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    await owner(`insert into dict.words (id, src, name, abbr, chosung) values ('W-C0101', 'org', '중지비교', 'STPC', '')`);
    await owner(`create or replace function appr.t301_fail() returns trigger language plpgsql as $$ begin raise exception '감사 실패 주입'; end $$`);
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[SC-16] 반영이 없으면 기본 시점 start → now · 빈 결과, 내려받기는 409 CONFLICT_STATE empty', async () => {
    const r = await get('/dictionary/changes/compare');
    expect(r.status, r.raw).toBe(200);
    expect(r.body).toMatchObject({ a: { v: 'start' }, b: { v: 'now', label: '지금' }, why: '', rows: [], total: 0, truncated: false });
    expect(r.body.summary).toBe('0개 항목 · 추가 0 · 추가 후 사용 중지 0 · 변경 0 · 사용 중지 0 · 삭제 보관 0');
    expect((r.body.points as J[]).map((p) => p.v)).toEqual(['start', 'd30', 'd7', 'now']);
    const d = await download({ a: 'start', b: 'now' });
    expect([d.status, d.body.code, d.body.message, d.body.detail]).toEqual([409, 'CONFLICT_STATE', DICT_COMPARE_TEXT.noDownload, { reason: 'empty' }]);
  });

  it('[SC-16] 같은 반영(같은 시각)의 두 항목은 반영 순번(seq) 순 · 추가 후 사용 중지 · 사용 중지 · 기본 A = 현재 제정 차수 공표', async () => {
    docA = await apply([word('비교가', 'CMPA'), retire('W-C0101', '중지비교', 'STPC')]);
    await publish();
    const idA = await wordId('비교가');
    docB = await apply([word('비교나', 'CMPB')]);
    docC = await apply([retire(idA, '비교가', 'CMPA')]);

    // 변경 내역 목록 — seq(반영 순번)가 실린다(model-w2 DictChangeSeqFields)
    const list = (await get('/dictionary/changes?per=all')).body.items as J[];
    const seqOf = (doc: string, item: string) => list.find((x) => x.docId === doc && x.item === item)!.seq as number;
    expect(seqOf(docA, '비교가')).toBeLessThan(seqOf(docA, '중지비교'));
    expect(seqOf(docA, '중지비교')).toBeLessThan(seqOf(docB, '비교나'));
    expect(seqOf(docB, '비교나')).toBeLessThan(seqOf(docC, '비교가'));

    const all = await get('/dictionary/changes/compare?a=start&b=now');
    expect(all.status, all.raw).toBe(200);
    expect((all.body.rows as J[]).map((x) => [x.item, x.res, x.n, x.docs])).toEqual([
      ['비교가', 'added_retired', 2, [docA, docC]],
      ['중지비교', 'retired', 1, [docA]],
      ['비교나', 'added', 1, [docB]],
    ]);
    expect(all.body.sum).toEqual({ added: 1, added_retired: 1, changed: 0, retired: 1, archived: 0 });
    expect(all.body.total).toBe(3);

    // 기본 A = pub1(공표 뒤 반영만)
    const def = await get('/dictionary/changes/compare', 'tview');
    expect(def.status, def.raw).toBe(200);
    expect(def.body.a).toMatchObject({ v: 'pub1', label: '제정 1차 공표' });
    expect((def.body.rows as J[]).map((x) => [x.item, x.res])).toEqual([['비교나', 'added'], ['비교가', 'retired']]);
  });

  it('[SC-16] a ≥ b는 400이 아니라 200 + why(빈 결과) · 틀린 시점 값 · 없는 차수 · 여러 번 온 값은 400 VALIDATION_FORMAT(field)', async () => {
    const o = await get('/dictionary/changes/compare?a=now&b=start');
    expect([o.status, o.body.why, o.body.rows]).toEqual([200, DICT_COMPARE_TEXT.order, []]);
    for (const [qs, field] of [['a=pub9', 'a'], ['b=yesterday', 'b'], ['a=start&a=now', 'a'], ['b=2026-02-30T00:00Z', 'b'], ['a=', 'a'], ['b=', 'b'], ['a=&b=now', 'a']] as const) {
      const r = await get(`/dictionary/changes/compare?${qs}`);
      expect([r.status, r.body.code, r.body.field], qs).toEqual([400, 'VALIDATION_FORMAT', field]);
      expect(r.body.message).toBe('비교하지 않았습니다. 시점 값이 올바르지 않습니다 — 목록에서 고르세요');
    }
  });

  it('[SC-16] 내려받기 — BOM · 첫 줄 시점 · 머리 · 결과 이름 · 파일 이름, 내려받을 때마다 감사 한 줄(두 시점 · 건수)', async () => {
    const before = await auditCount();
    const r = await download({ a: 'start', b: 'now' });
    expect(r.status, r.raw).toBe(200);
    expect(String(r.headers['content-type'])).toMatch(/^text\/csv/);
    expect(decodeURIComponent(String(r.headers['content-disposition']))).toContain('표준사전_시점비교_3건.csv');
    const lines = r.raw.split('\r\n');
    expect(lines[0]).toBe('﻿시점 비교: 처음(기록 시작) → 지금');
    expect(lines[1]).toBe(DICT_COMPARE_CSV_HEADERS.join(','));
    expect(lines[2]).toMatch(/^비교가,[^,]+,단어,추가 후 사용 중지,/);
    expect(lines[2]).toContain(`${docA} · ${docC}`);
    expect(lines).toHaveLength(6);
    await download({ a: 'start', b: 'now' });
    expect(await auditCount()).toBe(before + 2);
    const [ev] = (await owner(`select actor_id, target, after from audit.events where act = $1 order by at desc limit 1`, [DICT_COMPARE_AUDIT])).rows;
    expect(ev).toMatchObject({ actor_id: 'tview', target: '표준사전 시점 비교 3건', after: { a: 'start', b: 'now', rows: 3 } });
  });

  it('[SC-16] 내려받기 거절 — a ≥ b 409 order · 0건 409 empty · 시점 없음 400 VALIDATION_REQUIRED_INPUT · 모르는 칸 400 MALFORMED · 감사 실패 500(파일 없음)', async () => {
    const o = await download({ a: 'now', b: 'pub1' });
    expect([o.status, o.body.code, o.body.message, o.body.detail]).toEqual([409, 'CONFLICT_STATE', DICT_COMPARE_TEXT.order, { reason: 'order' }]);
    const e = await download({ a: 'start', b: '1971-01-01T00:00Z' });
    expect([e.status, e.body.detail]).toEqual([409, { reason: 'empty' }]);
    const m = await download({ a: 'start' });
    expect([m.status, m.body.code, m.body.field, m.body.message]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'b', '내려받지 않았습니다. 비교할 두 시점을 고르세요']);
    const f = await download({ a: 'start', b: 'pub7' });
    expect([f.status, f.body.code, f.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'b']);
    expect((await download({ a: 'start', b: 'now', c: 1 })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'c' });
    const before = await auditCount();
    const bad = await auditBroken(() => download({ a: 'start', b: 'now' }));
    expect([bad.status, bad.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
    expect(bad.raw).not.toContain('비교가');
    expect(await auditCount()).toBe(before);
  });

  it('[SC-16] 시점은 마이크로초까지 — 마이크로초만 다른 두 시점 사이 반영이 잡히고(why 없음) · a ≥ b도 마이크로초로 · 같은 밀리초 안의 순서는 반영 시각 순', async () => {
    // 두 반영(추가 → 사용 중지, 반영 순번은 추가가 먼저)을 같은 밀리초 안의 다른 마이크로초로 옮긴다 — 사용 중지가 먼저(.000300) · 추가가 나중(.000700)
    const pAdd = await apply([word('미세가', 'MCRA')]);
    const idM = await wordId('미세가');
    const pRet = await apply([retire(idM, '미세가', 'MCRA')]);
    await owner(`update appr.documents set done_at = '2026-06-01T00:00:00.000700Z' where id = $1`, [pAdd]);
    await owner(`update appr.documents set done_at = '2026-06-01T00:00:00.000300Z' where id = $1`, [pRet]);
    const q = (a: string, b: string) => get(`/dictionary/changes/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`);

    const both = await q('2026-06-01T00:00:00.000100Z', '2026-06-01T00:00:00.000900Z');
    expect(both.status, both.raw).toBe(200);
    expect(both.body.why).toBe('');
    expect(both.body.a).toMatchObject({ at: '2026-06-01T00:00:00.000100Z' });
    // 반영 시각 순(사용 중지 .000300 → 추가 .000700) — 마지막이 추가라 ‘추가’, 마지막 반영 = .000700
    expect((both.body.rows as J[]).map((x) => [x.item, x.res, x.n, x.docs, x.last])).toEqual([['미세가', 'added', 2, [pRet, pAdd], '2026-06-01T00:00:00.000700Z']]);

    // (A, B] — A와 같은 시각은 빠지고 B와 같은 시각은 든다
    const half = await q('2026-06-01T00:00:00.000300Z', '2026-06-01T00:00:00.000700Z');
    expect((half.body.rows as J[]).map((x) => [x.item, x.res, x.docs])).toEqual([['미세가', 'added', [pAdd]]]);
    const first = await q('2026-06-01T00:00:00.000100Z', '2026-06-01T00:00:00.000300Z');
    expect((first.body.rows as J[]).map((x) => [x.item, x.res, x.docs])).toEqual([['미세가', 'retired', [pRet]]]);

    // a ≥ b — 마이크로초로 판정(같은 밀리초)
    const rev = await q('2026-06-01T00:00:00.000900Z', '2026-06-01T00:00:00.000100Z');
    expect([rev.status, rev.body.why, rev.body.rows]).toEqual([200, DICT_COMPARE_TEXT.order, []]);
    const same = await q('2026-06-01T00:00:00.000500Z', '2026-06-01T00:00:00.000500Z');
    expect(same.body.why).toBe(DICT_COMPARE_TEXT.order);
    const dl = await download({ a: '2026-06-01T00:00:00.000900Z', b: '2026-06-01T00:00:00.000100Z' });
    expect([dl.status, dl.body.detail]).toEqual([409, { reason: 'order' }]);
  });

  it('[SC-16] 1970 이전 두 시점(마이크로초 포함)의 비교도 200 — 시각은 받은 그대로 · ‘지금’은 응답 값과 판정이 같은 마이크로초(TP5301-05)', async () => {
    const a = '1969-12-31T23:59:59.000100Z', b = '1969-12-31T23:59:59.000900Z';
    const r = await get(`/dictionary/changes/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`);
    expect([r.status, r.body.why, r.body.rows], r.raw).toEqual([200, '', []]);
    expect([r.body.a.at, r.body.b.at]).toEqual([a, b]);
    const rev = await get(`/dictionary/changes/compare?a=${encodeURIComponent(b)}&b=${encodeURIComponent(a)}`);
    expect([rev.status, rev.body.why]).toEqual([200, DICT_COMPARE_TEXT.order]);
    const n = await get('/dictionary/changes/compare?a=now&b=now');
    expect([n.status, n.body.why]).toEqual([200, DICT_COMPARE_TEXT.order]);
    expect(n.body.a.at).toBe(n.body.b.at);
    expect((n.body.points as J[]).find((p) => p.v === 'now')!.at).toBe(n.body.b.at);
  });
});
