import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { readItemDiag, readJudgeGens, schema, writeJudgeRows } from '@neodb/db';
import { DICT_REDIAG_MAX, JUDGE_RULES_VER, judgeIdKey, parseDictRediagPayload, type Role } from '@neodb/domain';
import { addEntity, initDoc, toSnapshot } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { domainIdsByName } from '../../src/std-align/context.js';
import { countRefs, termImpact } from '../../src/dict/dict-refs.sql.js';
import { rediagEvents } from '../../src/approvals/apply.service.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P3-202b 통합 — 공표 차수 · 변경 내역의 차수 칸 · 영구 삭제 · 삭제 보관 신청 막기 · 연관 재진단을 실제 DB(Testcontainers · 앱 계정 neodb_app)로.
type J = Record<string, unknown>;
const ACCOUNTS: Record<string, Role[]> = { tmod: ['modeler'], tda: ['da'], tda2: ['da'], town: ['owner'], taud: ['auditor'] };

describe('통합: 공표 · 영구 삭제 · 재진단(T-P3-202b)', () => {
  let pg: TestPg;
  let api: TestApi;
  let area = '';
  const ck: Record<string, string> = {};
  let seq = 0;

  const owner = (text: string, params: unknown[] = []) => pg.owner.pool.query(text, params);
  const one = async <T = J>(text: string, params: unknown[] = []): Promise<T> => (await owner(text, params)).rows[0] as T;

  async function req(method: 'GET' | 'POST', url: string, who: string, o: { body?: unknown; ifMatch?: number | string; key?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.key !== undefined) headers['idempotency-key'] = o.key;
    else if (method === 'POST' && (url === '/approvals' || url === '/publications')) headers['idempotency-key'] = `k-${randomUUID()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  const get = (url: string, who = 'tmod') => req('GET', url, who);
  const submitRaw = (items: unknown[], who = 'tmod') => req('POST', '/approvals', who, { body: { type: 'dict', basket: `b-${++seq}`, title: `신청 ${seq}`, why: '시험', items } });
  async function submit(items: unknown[]): Promise<string> {
    const r = await submitRaw(items);
    expect(r.status, r.raw).toBe(201);
    return r.body.id as string;
  }
  async function apply(items: unknown[]): Promise<string> {
    const id = await submit(items);
    const a = await req('POST', `/approvals/${id}/approve`, 'tda', { ifMatch: 1, body: {} });
    expect(a.status, a.raw).toBe(200);
    const f = await req('POST', `/approvals/${id}/approve`, 'town', { ifMatch: 2, body: {} });
    expect(f.status, f.raw).toBe(200);
    return id;
  }
  const word = (name: string, abbr: string) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr });
  const del = (kind: string, id: string, name: string, abbr: string, ver = 1, op = 'delete') => ({ key: `x-${id}`, kind, op, itemId: id, itemVer: ver, name, abbr });
  const orgWord = (id: string, name: string, abbr: string) => owner(`insert into dict.words (id, src, name, abbr, chosung) values ($1, 'org', $2, $3, '')`, [id, name, abbr]);
  const state = async (who = 'tda') => (await get('/publication-state', who)).body as { round: number; pending: { targetHash: string; changes: number; items: number; adds: number; chgs: number; rets: number } };
  async function publish(who = 'tda', why = '정기 공표'): Promise<Reply> {
    const s = await state(who);
    return req('POST', '/publications', who, { ifMatch: s.round, body: { why, targetHash: s.pending.targetHash } });
  }
  const purge = (kind: string, id: string, name: string, ver: number, who = 'tda', why = '정리') => req('POST', `/dictionary/${kind}/${id}/purge`, who, { ifMatch: ver, body: { confirmName: name, why } });
  /** 모델 저장(갱신 한 행) — 작업본 속성 이름들 */
  async function saveModel(names: string[]): Promise<Y.Doc> {
    const doc = new Y.Doc();
    initDoc(doc, { systemCode: 'ERP', area, ver: 1 });
    addEntity(doc, { id: 'e1', name: '시험엔터티', phys: 'TB_T', desc: '', attrs: names.map((name, i) => ({ id: `a${i}`, name, phys: `P${i}`, type: 'V', len: 10, pk: false, nn: false, desc: '' })) });
    await owner('delete from model.ydoc_updates where area_id = $1', [area]);
    await owner('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, 1, 1, $2)', [area, Buffer.from(Y.encodeStateAsUpdate(doc))]);
    return doc;
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const s = await req('POST', '/systems', 'tadm', { key: 'sys', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
    expect(s.status, s.raw).toBe(201);
    const a = await req('POST', '/systems/ERP/areas', 'tadm', { key: 'area', body: { name: '시험영역' } });
    expect(a.status, a.raw).toBe(201);
    area = a.body.id as string;
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      await pg.db.insert(schema.userSystems).values({ userId: id, systemCode: 'ERP' });
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X001', 'org', '번호V10', '', '', 'VARCHAR')`);
    await owner(`create or replace function appr.t202_fail() returns trigger language plpgsql as $$ begin raise exception '감사 실패 주입'; end $$`);
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  async function auditBroken<T>(fn: () => Promise<T>): Promise<T> {
    await owner(`create trigger t202_fail before insert on audit.events for each row execute function appr.t202_fail()`);
    try { return await fn(); } finally { await owner('drop trigger t202_fail on audit.events'); }
  }

  describe('공표', () => {
    it('대상이 없으면 round 0 · 빈 요약이고 공표는 409 empty(차수를 만들지 않음)', async () => {
      const r = await get('/publication-state');
      expect(r.status, r.raw).toBe(200);
      expect(r.headers.etag).toBe('0');
      expect(r.body).toMatchObject({ round: 0, at: null, by: null, why: null, pending: { changes: 0, items: 0, adds: 0, chgs: 0, rets: 0 } });
      const p = await publish();
      expect(p.status, p.raw).toBe(409);
      expect(p.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'empty' } });
      expect(p.body.detail).toEqual({ reason: 'empty' });
      expect((await one<{ n: number }>('select count(*)::int as n from dict.publications')).n).toBe(0);
    });

    it('DA만 공표한다 — 모델러 · 최종 승인자 403(차수 없음)', async () => {
      for (const who of ['tmod', 'town']) {
        const r = await publish(who);
        expect([r.status, r.body.code], who).toEqual([403, 'FORBIDDEN']);
      }
    });

    it('[MD-42] 공표하면 차수 + 1 · 기관 항목의 제정차수 · 감사 · 공표한 사람을 뺀 모두에게 알림, 변경은 차수에 고정된다', async () => {
      await apply([word('공표일', 'PUBA'), word('공표이', 'PUBB')]);
      const s = await state();
      expect(s.pending).toMatchObject({ changes: 2, items: 2, adds: 2, chgs: 0, rets: 0 });
      // 확인한 뒤 바뀐 대상 · 다른 차수
      const bad = await req('POST', '/publications', 'tda', { ifMatch: 0, body: { why: 'x', targetHash: 'b'.repeat(64) } });
      expect([bad.status, bad.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
      expect(bad.body.detail).toMatchObject({ reason: 'targets', state: { round: 0, pending: { targetHash: s.pending.targetHash } } });
      const old = await req('POST', '/publications', 'tda', { ifMatch: 3, body: { why: 'x', targetHash: s.pending.targetHash } });
      expect(old.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { reason: 'round', state: { round: 0 } } });

      const key = randomUUID();
      const body = { why: ' 3분기 정기 ', targetHash: s.pending.targetHash };
      const r = await req('POST', '/publications', 'tda', { ifMatch: 0, key, body });
      expect(r.status, r.raw).toBe(201);
      expect(r.body).toMatchObject({ round: 1, by: { id: 'tda', name: '시험 tda' }, why: '3분기 정기', changes: 2, items: 2, adds: 2, chgs: 0, rets: 0 });
      // 같은 키 재전송은 첫 응답(차수가 또 오르지 않음)
      const again = await req('POST', '/publications', 'tda', { ifMatch: 0, key, body });
      expect([again.status, again.body.round]).toEqual([201, 1]);
      expect((await one<{ n: number }>('select count(*)::int as n from dict.publications')).n).toBe(1);

      expect((await owner(`select distinct enact_round from dict.words where name in ('공표일', '공표이')`)).rows).toEqual([{ enact_round: '1' }]);
      expect((await owner(`select actor_id, target, why from audit.events where act = '사전 공표'`)).rows).toEqual([{ actor_id: 'tda', target: '제정 1차 공표', why: '3분기 정기' }]);
      const n = (await owner(`select user_id, title, body, href from notify.notifications where event_key like 'publish:1%' order by user_id`)).rows as J[];
      expect(n.map((x) => x.user_id)).toEqual(['tadm', 'taud', 'tda2', 'tmod', 'town']);
      expect(n[0]).toMatchObject({ title: '기관 사전 제정 1차 공표', body: '3분기 정기', href: '/dict-history?pub=1' });

      expect(await state()).toMatchObject({ round: 1, pending: { changes: 0 } });
      const list = await get('/publications');
      expect((list.body.items as J[]).map((x) => x.round)).toEqual([1]);
      expect(list.body.nextCursor).toBeNull();
      const d = await get('/publications/1?limit=1', 'taud');
      expect(d.status, d.raw).toBe(200);
      const c1 = d.body.changeItems as J[];
      const c2 = (await get(`/publications/1?limit=1&cursor=${d.body.nextCursor as string}`, 'taud')).body;
      expect(c2.nextCursor).toBeNull();
      expect([...c1, ...(c2.changeItems as J[])].map((x) => x.name).sort()).toEqual(['공표이', '공표일']);
      expect(c1[0]).toMatchObject({ kind: 'word', act: 'add', docVisible: expect.any(Boolean) });
      expect((await get('/publications/1', 'tmod')).body.changeItems).toEqual(expect.arrayContaining([expect.objectContaining({ docVisible: true })]));
    });

    it('입력 오류 · 없는 차수', async () => {
      for (const [url, field] of [['/publications?limit=0', 'limit'], ['/publications?cursor=%21', 'cursor'], ['/publications/x', 'round'], ['/publications/1?cursor=zz', 'cursor']] as const) {
        const r = await get(url);
        expect([r.status, r.body.code, r.body.field], url).toEqual([400, 'VALIDATION_FORMAT', field]);
      }
      expect((await get('/publications/99')).status).toBe(404);
      const noMatch = await req('POST', '/publications', 'tda', { body: { why: 'x', targetHash: 'a'.repeat(64) } });
      expect([noMatch.status, noMatch.body.code, noMatch.body.field]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'If-Match']);
      const noWhy = await req('POST', '/publications', 'tda', { ifMatch: 1, body: { why: '  ', targetHash: 'a'.repeat(64) } });
      expect([noWhy.status, noWhy.body.code, noWhy.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'why']);
    });

    it('[MD-42] 동시에 두 DA가 공표하면 하나만 되고, 늦은 쪽은 409 round(빈 차수 없음)', async () => {
      await apply([word('동시공표', 'PUBC')]);
      const s = await state();
      const go = (who: string) => req('POST', '/publications', who, { ifMatch: s.round, body: { why: '동시', targetHash: s.pending.targetHash } });
      const rs = await Promise.all([go('tda'), go('tda2')]);
      expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(rs.find((r) => r.status === 409)!.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { reason: 'round' } });
      expect((await owner('select round from dict.publications order by round')).rows).toEqual([{ round: 1 }, { round: 2 }]);
    });

    it('가드를 지난 뒤 권한을 잃으면 403 FORBIDDEN_STALE_PERMISSION · 감사가 실패하면 500이고 둘 다 차수를 만들지 않는다', async () => {
      await apply([word('권한잃음', 'PUBD')]);
      const s = await state();
      const go = () => req('POST', '/publications', 'tda2', { ifMatch: s.round, body: { why: 'x', targetHash: s.pending.targetHash } });
      const hook = api.interleave('before', /for share/, () => owner(`delete from iam.user_roles where user_id = 'tda2'`));
      const r = await go();
      hook.off();
      expect(hook.fired).toBe(true);
      expect([r.status, r.body.code]).toEqual([403, 'FORBIDDEN_STALE_PERMISSION']);
      await pg.db.insert(schema.userRoles).values({ userId: 'tda2', role: 'da' });
      const a = await auditBroken(go);
      expect([a.status, a.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
      expect(await state()).toMatchObject({ round: 2, pending: { changes: 1 } });
      expect((await owner(`select 1 from notify.notifications where event_key like 'publish:3%'`)).rows).toEqual([]);
    });
  });

  describe('변경 내역', () => {
    it('[MD-42] per=pub는 아직 공표하지 않은 변경만, 공표 행은 publishRows에 · pub=차수는 그 행이 있는 쪽', async () => {
      const un = await get('/dictionary/changes?per=pub');
      expect((un.body.items as J[]).map((x) => [x.item, x.pub])).toEqual([['권한잃음', null]]);
      expect(un.body).toMatchObject({ publishRows: [], page: 1, focus: null, total: 1 });
      const all = await get('/dictionary/changes?per=all');
      expect((all.body.publishRows as J[]).map((x) => [x.round, x.pos])).toEqual([[2, 1], [1, 3]]);
      expect((all.body.publishRows as J[])[1]).toMatchObject({ by: { id: 'tda', name: '시험 tda' }, why: '3분기 정기', changes: 2, items: 2 });
      expect((all.body.items as J[])[0]).toMatchObject({ use: 0 });
      const f = await get('/dictionary/changes?per=all&limit=2&pub=1');
      expect(f.body).toMatchObject({ page: 2, focus: { round: 1, changes: 2, inList: true } });
      expect((f.body.publishRows as J[]).map((x) => x.round)).toEqual([1]);
      expect((await get('/dictionary/changes?act=add&pub=1')).body).toMatchObject({ page: 1, focus: { round: 1, inList: false } });
      expect((await get('/dictionary/changes?pub=77')).body.focus).toBeNull();
      const pubOnly = (await get('/dictionary/changes?act=publish')).body;
      expect([(pubOnly.items as J[]).length, (pubOnly.publishRows as J[]).length]).toEqual([0, 2]);
      for (const v of ['0', 'x', '1.5']) expect((await get(`/dictionary/changes?pub=${v}`)).body, v).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'pub' });
    });

    it('[MD-42] 내려받기 — BOM · 필터 줄 · 공표 칸 · 파일 이름 · 감사, 감사가 실패하면 파일을 주지 않는다', async () => {
      const r = await get('/dictionary/changes/export?per=all');
      expect(r.status, r.raw).toBe(200);
      expect(String(r.headers['content-type'])).toMatch(/^text\/csv/);
      expect(decodeURIComponent(String(r.headers['content-disposition']))).toContain('표준사전_변경내역_전체기간_6건.csv');
      const lines = r.raw.split('\r\n');
      expect(lines[0]).toBe('\ufeff필터: 전체 기간');
      expect(lines[1]).toBe('반영 시각,항목,항목 ID,종류,변경,반영 구분,버전,내용(칸별 전후),신청,처리,공표,모델 사용처 수');
      expect(lines.find((l) => l.includes(',권한잃음,'))).toMatch(/,미공표,0$/);
      expect(lines.find((l) => l.includes(',공표일,'))).toMatch(/,1차,0$/);
      expect(lines.find((l) => l.includes('제정 1차 공표'))).toContain('3분기 정기');
      expect((await owner(`select actor_id, target from audit.events where act = '내려받기 — 사전 변경 내역'`)).rows).toHaveLength(1);
      const bad = await auditBroken(() => get('/dictionary/changes/export?per=all'));
      expect([bad.status, bad.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
      expect(bad.raw).not.toContain('공표일');
      const none = await get(`/dictionary/changes/export?q=${encodeURIComponent('없는말')}`);
      expect([none.status, none.raw.split('\r\n').length]).toEqual([200, 3]);
    });
  });

  describe('삭제 보관 · 영구 삭제', () => {
    it('[MD-24] 삭제 보관은 검색어가 있을 때만 목록에 나오고, 상세는 생애 · 근거 문서를 싣는다', async () => {
      await orgWord('W-X0101', '보관단어', 'ARCH');
      await orgWord('W-X0102', '중지단어', 'RETR');
      const doc = await apply([del('word', 'W-X0101', '보관단어', 'ARCH'), del('word', 'W-X0102', '중지단어', 'RETR', 1, 'retire')]);
      const ids = async (qs: string) => ((await get(`/dictionary/search?${qs}`)).body.items as J[]).map((x) => x.id);
      for (const qs of ['kind=word&limit=200', 'kind=word&st=retired', 'kind=word&sort=recent']) {
        const got = await ids(qs);
        expect(got, qs).not.toContain('W-X0101');
        expect(got, qs).toContain('W-X0102');
      }
      const s = (await get(`/dictionary/search?kind=word&q=${encodeURIComponent('보관단어')}`)).body.items as J[];
      expect(s).toEqual([expect.objectContaining({ id: 'W-X0101', life: 'archived' })]);
      expect((await get(`/dictionary/search?kind=word&q=${encodeURIComponent('중지단어')}`)).body.items).toEqual([expect.objectContaining({ life: 'retired' })]);
      expect((await get('/dictionary/word/W-X0101')).body).toMatchObject({ life: 'archived', relatedTotal: 0, deleteDoc: { id: doc, visible: true } });
      expect((await get('/dictionary/word/W-X0102')).body).toMatchObject({ life: 'retired', deleteDoc: null });
    });

    it('[MD-24] 삭제 보관 항목의 변경 · 사용 중지 · 삭제 신청은 400(항목별 이유) — 문서 · 예약을 만들지 않는다', async () => {
      const before = (await one<{ n: number }>('select count(*)::int as n from appr.documents')).n;
      for (const op of ['change', 'retire', 'delete']) {
        const r = await submitRaw([del('word', 'W-X0101', '보관단어', 'ARCH', 2, op)]);
        expect([r.status, r.body.code, r.body.field], `${op} ${r.raw}`).toEqual([400, 'VALIDATION_FORMAT', 'items']);
        expect(r.raw).toContain('삭제 보관된 항목');
      }
      expect((await one<{ n: number }>('select count(*)::int as n from appr.documents')).n).toBe(before);
      expect((await owner(`select 1 from dict.item_reservations where item_id = 'W-X0101'`)).rows).toEqual([]);
    });

    it('[MD-24] 영구 삭제는 DA만 · 삭제 보관만 · 이름이 글자 그대로 같아야 · 버전이 같아야 한다', async () => {
      expect((await req('GET', '/dictionary/word/W-X0101/purge', 'tmod')).status).toBe(403);
      expect((await purge('word', 'W-X0101', '보관단어', 2, 'tmod')).status).toBe(403);
      const c = await req('GET', '/dictionary/word/W-X0101/purge', 'tda');
      expect(c.status, c.raw).toBe(200);
      expect(c.headers.etag).toBe('2');
      expect(c.body).toMatchObject({ name: '보관단어', ver: 2, block: null, impact: null, doc: { visible: true } });
      expect((await req('GET', '/dictionary/word/W-X0102/purge', 'tda')).body.block).toEqual({ reason: 'not_archived', refs: null, text: '' });
      const live = await purge('word', 'W-X0102', '중지단어', 2);
      expect([live.status, live.body.code, live.body.detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'not_archived', refs: null, text: '' }]);
      const name = await purge('word', 'W-X0101', '보관단어 ', 2);
      expect([name.status, name.body.code, name.body.field]).toEqual([400, 'VALIDATION_FORMAT', 'confirmName']);
      const ver = await purge('word', 'W-X0101', '보관단어', 1);
      expect([ver.status, ver.body.code, ver.body.detail]).toEqual([409, 'CONFLICT_STALE_REVISION', { ver: 2 }]);
      expect((await purge('word', 'W-NONE', 'x', 1)).status).toBe(404);
      expect((await req('GET', '/dictionary/word/W-NONE/purge', 'tda')).status).toBe(404);
      const a = await auditBroken(() => purge('word', 'W-X0101', '보관단어', 2));
      expect([a.status, a.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
      expect((await owner(`select 1 from dict.words where id = 'W-X0101'`)).rows).toHaveLength(1);
      expect((await owner('select 1 from dict.purge_log')).rows).toEqual([]);
    });

    it('[MD-24] 영구 삭제하면 행 · 재진단 결과가 지워지고 로그 · 감사 · outbox가 남는다(결재 기록은 그대로)', async () => {
      await get('/dictionary/word/W-X0101/related');
      expect(await readItemDiag(pg.owner.db, 'word', 'W-X0101')).not.toBeNull();
      const r = await purge('word', 'W-X0101', '보관단어', 2, 'tda', ' 중복 정리 ');
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ kind: 'word', itemId: 'W-X0101', name: '보관단어', who: { id: 'tda', name: '시험 tda' }, why: '중복 정리', doc: { visible: true } });
      expect(r.body.id).toMatch(/^[1-9]\d*$/);
      expect((await get('/dictionary/word/W-X0101')).status).toBe(404);
      expect(await readItemDiag(pg.owner.db, 'word', 'W-X0101')).toBeNull();
      expect((await owner(`select actor_id, target, why from audit.events where act = '영구 삭제'`)).rows).toEqual([{ actor_id: 'tda', target: '보관단어 (W-X0101)', why: '중복 정리' }]);
      const o = await one<{ topic: string; payload: J }>(`select topic, payload from outbox.events where biz_key = 'dict.purged:word:W-X0101'`);
      expect([o.topic, parseDictRediagPayload(o.payload)]).toEqual(['dict.applied', [{ kind: 'word', id: 'W-X0101' }]]);
      expect((await owner(`select 1 from appr.doc_items where item_id = 'W-X0101' and op = 'delete'`)).rows).toHaveLength(1);
      for (const who of ['tda', 'taud', 'tadm', 'town']) {
        const l = await get('/dictionary/purge-log', who);
        expect([l.status, l.body.total], who).toEqual([200, 1]);
        expect(l.body.items).toEqual([expect.objectContaining({ itemId: 'W-X0101' })]);
      }
      expect((await get('/dictionary/purge-log', 'tmod')).status).toBe(403);
      expect((await get('/dictionary/purge-log?cursor=zz', 'tda')).status).toBe(400);
    });

    it('[MD-24] 가장 큰 번호의 항목을 영구 삭제한 뒤에도 신규 승인이 된다 — 지운 번호는 건너뛴다', async () => {
      const doc = await apply([word('번호채번', 'NUMA')]);
      const row = await one<{ id: string }>(`select id from dict.words where name = '번호채번'`);
      const max = await one<{ id: string }>(`select max(id) as id from dict.words where id ~ '^W-O[0-9]+$'`);
      expect(row.id).toBe(max.id);
      expect(doc).toBeTruthy();
      await apply([del('word', row.id, '번호채번', 'NUMA')]);
      expect((await purge('word', row.id, '번호채번', 2)).status).toBe(200);
      await apply([word('번호다음', 'NUMB')]);
      const next = await one<{ id: string }>(`select id from dict.words where name = '번호다음'`);
      expect(Number(next.id.slice(3))).toBe(Number(row.id.slice(3)) + 1);
    });

    it('[MD-24] 참조가 남은 단어 · 도메인 · 코드는 막고(사전 · 최신 모델), 용어는 막지 않는다', async () => {
      await orgWord('W-X0201', '참조단어', 'REFW');
      await orgWord('W-X0202', '모델단어', 'MDLW');
      await owner(`insert into dict.codes (id, src, name, abbr, chosung) values ('C-X201', 'org', '참조코드', 'REFC', '')`);
      await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids, code_id) values ('T-X20001', 'org', '참조용어', 'REFT', '', 'D-X001', '{W-X0201}', 'C-X201')`);
      await saveModel(['모델단어']);
      // 사전 안 참조가 있으면 삭제 신청 자체가 막히므로(재검사) 삭제 보관 상태를 직접 만든다 — 그사이 참조가 생긴 경우
      const doc = await apply([del('word', 'W-X0202', '모델단어', 'MDLW')]);
      for (const [kind, id, table] of [['word', 'W-X0201', 'words'], ['domain', 'D-X001', 'domains'], ['code', 'C-X201', 'codes'], ['term', 'T-X20001', 'terms']] as const) {
        if (kind !== 'term') await owner(`update dict.${table} set status = 'retired' where id = $1`, [id]);
        if (kind !== 'term') await owner(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, status, dep) values ($1, $2, $3, $4, 'delete', $5, 1, 'x', '', 'applied', '{}')`, [doc, `m-${id}`, 50 + id.length + kind.length, kind, id]);
      }
      const refs = async (kind: string, id: string) => (await req('GET', `/dictionary/${kind}/${id}/purge`, 'tda')).body.block as J;
      expect(await refs('word', 'W-X0201')).toEqual({ reason: 'referenced', refs: { models: 0, terms: 1, domains: 0, codes: 0, archived: 0 }, text: '용어 1개' });
      expect(await refs('domain', 'D-X001')).toMatchObject({ reason: 'referenced', text: '용어 1개' });
      expect(await refs('code', 'C-X201')).toMatchObject({ reason: 'referenced', text: '용어 1개' });
      // 투영(judge_refs)은 아직 없다 — 최신 작업 모델 원본에서 센다
      expect((await owner('select 1 from model.judge_refs')).rows).toEqual([]);
      expect(await refs('word', 'W-X0202')).toEqual({ reason: 'referenced', refs: { models: 1, terms: 0, domains: 0, codes: 0, archived: 0 }, text: '모델 1곳' });
      const r = await purge('word', 'W-X0202', '모델단어', 2);
      expect([r.status, r.body.code]).toEqual([409, 'CONFLICT_STATE']);
      expect(r.body.detail).toMatchObject({ reason: 'referenced', text: '모델 1곳' });
      // 다른 시스템의 범위와 상관없이 모델에서 빠지면 지워진다
      await saveModel(['다른이름']);
      expect((await purge('word', 'W-X0202', '모델단어', 2)).status).toBe(200);
      // 용어 — 참조가 남아도 지운다(FB-4): 모델이 쓰는 중이어도
      await saveModel(['참조용어']);
      const td = await apply([del('term', 'T-X20001', '참조용어', 'REFT')]);
      expect(td).toBeTruthy();
      // 삭제 보관 용어가 외래 키로 남은 도메인은 archived로 센다
      expect(await refs('domain', 'D-X001')).toMatchObject({ refs: { terms: 0, archived: 1 }, text: '삭제 보관 항목 1개' });
      const tc = await req('GET', '/dictionary/term/T-X20001/purge', 'tda');
      expect(tc.body).toMatchObject({ block: null, impact: { work: expect.any(Number), review: 0, confirmed: 0 } });
      const tp = await purge('term', 'T-X20001', '참조용어', 2);
      expect(tp.status, tp.raw).toBe(200);
      // 지운 용어에 이어져 있던 단어 · 도메인도 다시 진단한다
      const o = await one<{ payload: J }>(`select payload from outbox.events where biz_key = 'dict.purged:term:T-X20001'`);
      expect(parseDictRediagPayload(o.payload)).toEqual([{ kind: 'term', id: 'T-X20001' }, { kind: 'word', id: 'W-X0201' }, { kind: 'domain', id: 'D-X001' }]);
      // 참조가 사라진 도메인 · 코드 · 단어는 지워진다
      for (const [kind, id, name] of [['domain', 'D-X001', '번호V10'], ['code', 'C-X201', '참조코드'], ['word', 'W-X0201', '참조단어']] as const) {
        const p = await purge(kind, id, name, 1);
        expect(p.status, `${id} ${p.raw}`).toBe(200);
      }
    });

    it('[MD-24] 모델 참조 — 투영이 지금 원본 · 세대로 지어졌으면 투영에서, 낡았으면 원본에서 · 결재 중 · 확정본은 그 사본에서 · 지운 영역은 빼고 센다', async () => {
      await orgWord('W-X0210', '사본단어', 'SNAPW');
      const doc = await saveModel(['사본단어', '사본단어이', '무관']);
      const n = async () => (await countRefs(pg.owner.db, 'word', 'W-X0210', '사본단어')).models;
      expect(await n()).toBe(2);
      const gens = await readJudgeGens(pg.owner.db);
      const ref = { itemId: 'a0', refKind: 'word' as const, refKey: judgeIdKey('W-X0210') };
      const attr = { itemId: 'a0', entId: 'e1', name: '사본단어', phys: 'P0', t: 'V', len: 10, scale: null, domainId: null, termId: null, st: 'comb' as const, code: 'T-COMB', reason: null, cand: null, s: 'comb', gone: false, xt: null };
      await pg.owner.db.transaction((tx) => writeJudgeRows(tx, { areaId: area, ver: 1, srcKind: 'work', srcSeq: 1, snapHash: null, gens, rulesVer: JUDGE_RULES_VER, counts: {} }, { attrs: [attr as never], entities: [] }, [ref], 'full'));
      expect(await n(), '최신 투영').toBe(1);
      expect(await termImpact(pg.owner.db, 'term', 'T-NONE', '없음')).toEqual({ work: 0, review: 0, confirmed: 0 });
      await orgWord('W-X0211', '세대올림', 'GENUP');
      expect(await n(), '사전 세대가 오르면 원본에서').toBe(2);
      const [s] = await pg.owner.db.insert(schema.snapshots).values({ areaId: area, ver: 1, hash: 'c'.repeat(64), body: toSnapshot(doc), seq: 1, by: 'tmod', checkVer: 3 } as never).returning({ id: schema.snapshots.id });
      await owner(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1`, [area, s!.id]);
      await owner('delete from model.ydoc_updates where area_id = $1', [area]);
      expect(await n(), '확정본은 사본에서').toBe(2);
      await owner(`update catalog.areas set deleted_at = now(), deleted_by = 'tadm', purge_at = now() + interval '30 days', off = true, off_at = now(), off_by = 'tadm' where id = $1`, [area]);
      expect(await n(), '지운 영역').toBe(0);
      await owner('update catalog.areas set deleted_at = null, deleted_by = null, purge_at = null, off = false, off_at = null, off_by = null where id = $1', [area]);
      await owner(`update model.model_versions set state = 'edit', snapshot_id = null where area_id = $1`, [area]);
    });

    it('[MD-24] 사전 행을 잠근 뒤 참조를 다시 센다 — 확인한 뒤 · 잠금을 기다리는 동안 생긴 참조가 보이면 지우지 않는다', async () => {
      await orgWord('W-X0303', '틈단어', 'GAPW');
      await apply([del('word', 'W-X0303', '틈단어', 'GAPW')]);
      await saveModel(['상관없음']);
      expect((await req('GET', '/dictionary/word/W-X0303/purge', 'tda')).body.block).toBeNull();
      const c = await pg.owner.pool.connect();
      try {
        await c.query('begin');
        await c.query(`select 1 from dict.words where id = 'W-X0303' for update`);
        const p = purge('word', 'W-X0303', '틈단어', 2);
        for (let i = 0; (await owner(`select 1 from pg_locks where not granted`)).rows.length === 0; i++) {
          if (i > 200) throw new Error('영구 삭제가 사전 행에서 기다리지 않았습니다');
          await new Promise((r) => setTimeout(r, 25));
        }
        await saveModel(['틈단어']);
        await c.query('commit');
        const r = await p;
        expect([r.status, (r.body.detail as J).reason, (r.body.detail as J).text]).toEqual([409, 'referenced', '모델 1곳']);
      } finally {
        await c.query('rollback').catch(() => {});
        c.release();
      }
      expect((await owner(`select 1 from dict.words where id = 'W-X0303'`)).rows).toHaveLength(1);
    });

    it('[MD-24] 자동 연결 후보는 삭제 보관 항목을 빼므로 표준 맞추기의 도메인 추정이 보관 항목을 가리키지 않는다', async () => {
      await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X310', 'org', '보관V10', '', '', 'VARCHAR'), ('D-X311', 'org', '유효V10', '', '', 'VARCHAR')`);
      await apply([del('domain', 'D-X310', '보관V10', '')]);
      expect([...(await domainIdsByName(pg.owner.db, ['보관V10', '유효V10'])).values()]).toEqual(['D-X311']);
    });

    it('[MD-35] 이어진 항목이 500개를 넘어도 모두 다시 진단한다 — 같은 트랜잭션에서 나눠 넣는다', async () => {
      const ids = Array.from({ length: DICT_REDIAG_MAX + 1 }, (_, i) => `W-L${String(i).padStart(4, '0')}`);
      await owner(`insert into dict.entity_terms (id, src, name, abbr, chosung, word_ids) values ('E-X00900', 'org', '긴용어', 'LONGT', '', $1::text[])`, [ids]);
      await apply([del('entity-term', 'E-X00900', '긴용어', 'LONGT')]);
      const p = await purge('entity-term', 'E-X00900', '긴용어', 2);
      expect(p.status, p.raw).toBe(200);
      const { rows } = await owner(`select biz_key, payload from outbox.events where biz_key like 'dict.purged:entity-term:E-X00900%' order by biz_key`);
      expect((rows as J[]).map((r) => [r.biz_key, parseDictRediagPayload(r.payload)!.length])).toEqual([['dict.purged:entity-term:E-X00900', DICT_REDIAG_MAX], ['dict.purged:entity-term:E-X00900:2', 2]]);
      expect(new Set((rows as J[]).flatMap((r) => parseDictRediagPayload(r.payload)!.map((x) => x.id)))).toEqual(new Set(['E-X00900', ...ids]));
    });

    it('[MD-24] 진행 중 신청이 있으면 pending으로 막는다', async () => {
      await orgWord('W-X0301', '대기단어', 'WAIT');
      const doc = await submit([del('word', 'W-X0301', '대기단어', 'WAIT', 1, 'retire')]);
      await owner(`update dict.words set status = 'retired' where id = 'W-X0301'`);
      await owner(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, status, dep) values ($1, 'm', 9, 'word', 'delete', 'W-X0301', 1, 'x', '', 'applied', '{}')`, [doc]);
      const r = await purge('word', 'W-X0301', '대기단어', 1);
      expect([r.status, r.body.detail]).toEqual([409, { reason: 'pending', refs: null, text: '' }]);
    });

    it('[MD-24] 영구 삭제는 결재 반영과 같은 순서로 잠근다 — 채번 권고 잠금을 쥔 쪽을 기다린 뒤 사전 행을 잠근다', async () => {
      await orgWord('W-X0302', '잠금단어', 'LOCKW');
      await apply([del('word', 'W-X0302', '잠금단어', 'LOCKW')]);
      const c = await pg.owner.pool.connect();
      try {
        await c.query('begin');
        await c.query(`select pg_advisory_xact_lock(hashtext('dict.org_id:word'))`);
        const p = purge('word', 'W-X0302', '잠금단어', 2);
        for (let i = 0; ; i++) {
          const w = await owner(`select 1 from pg_locks where locktype = 'advisory' and not granted`);
          if (w.rows.length) break;
          if (i > 200) throw new Error('영구 삭제가 권고 잠금에서 기다리지 않았습니다');
          await new Promise((r) => setTimeout(r, 25));
        }
        // 권고 잠금을 기다리는 동안 사전 행은 아직 잠그지 않았다 — NOWAIT가 바로 된다
        await c.query(`select 1 from dict.words where id = 'W-X0302' for update nowait`);
        await c.query('commit');
        expect((await p).status).toBe(200);
      } finally {
        await c.query('rollback').catch(() => {});
        c.release();
      }
    });
  });

  describe('연관 · 재진단', () => {
    beforeAll(async () => {
      await orgWord('W-X0401', '연관', 'RLTD');
      await orgWord('W-X0402', '항목', 'ITEM');
      await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X401', 'org', '항목V20', '', '', 'VARCHAR')`);
      await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-X40001', 'org', '연관항목', 'RLTD_ITEM', '', 'D-X401', '{W-X0401,W-X0402}'), ('T-X40002', 'org', '연관없는말', 'OTHER', '', 'D-X401', '{W-X0401}')`);
      await owner(`insert into dict.codes (id, src, name, abbr, chosung, domain_id) values ('C-X401', 'org', '항목', 'ITEM_CD', '', 'D-X401')`);
      await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-X40003', 'org', '항목코드', 'ITEM_CD', '', 'D-X401', '{W-X0402}')`);
    });
    const rows = (b: J) => (b.items as J[]).map((x) => [x.relation, x.id, x.why]);

    it('[MD-35] 단어 → 쓰는 용어(약어 어긋남이 먼저) · 용어 → 구성 단어 · 도메인 · 도메인 → 용어 · 코드 → 같은 도메인의 코드 용어', async () => {
      const w = await get('/dictionary/word/W-X0401/related');
      expect(w.status, w.raw).toBe(200);
      expect(rows(w.body)).toEqual([['이 단어를 쓰는 용어', 'T-X40002', '약어 RLTD가 용어 약어에 없음'], ['이 단어를 쓰는 용어', 'T-X40001', null]]);
      expect(w.body).toMatchObject({ total: 2, bad: 1, domainCandidates: [] });
      expect(Object.keys(w.body).sort()).toEqual(['at', 'bad', 'domainCandidates', 'items', 'total']);
      expect(rows((await get('/dictionary/term/T-X40002/related')).body)).toEqual([['구성 단어', null, '사전에 없는 단어'], ['구성 단어', 'W-X0401', null], ['도메인', 'D-X401', null]]);
      expect(rows((await get('/dictionary/domain/D-X401/related')).body).map((x) => x[1])).toEqual(['T-X40002', 'T-X40001', 'T-X40003']);
      expect(rows((await get('/dictionary/code/C-X401/related')).body)).toEqual([['같은 도메인의 코드 용어', 'T-X40003', null]]);
      expect((await get('/dictionary/word/W-X0401')).body.relatedTotal).toBe(2);
      for (const p of ['related', 'rediagnose']) expect((await req(p === 'related' ? 'GET' : 'POST', `/dictionary/word/W-NONE/${p}`, 'tmod')).status, p).toBe(404);
      expect((await get('/dictionary/zzz/W-X0401/related')).status).toBe(400);
    });

    it('[MD-35] 저장된 결과가 지금 세대면 그대로, 사전이 바뀌면 새로 계산한다 · 재진단은 늘 다시 계산해 저장', async () => {
      const first = await get('/dictionary/word/W-X0402/related');
      expect((await get('/dictionary/word/W-X0402/related')).body.at).toBe(first.body.at);
      const r = await req('POST', '/dictionary/word/W-X0402/rediagnose', 'tmod');
      expect(r.status, r.raw).toBe(200);
      expect(r.body.at).not.toBe(first.body.at);
      await owner(`update dict.words set status = 'retired' where id = 'W-X0402'`);
      const now = await get('/dictionary/word/W-X0402/related');
      expect(rows(now.body).map((x) => x[2])).toEqual(['단어가 사용 중지 — 용어 재검토', '단어가 사용 중지 — 용어 재검토']);
      expect((await readItemDiag(pg.owner.db, 'word', 'W-X0402'))).toMatchObject({ bad: 2, dictGen: (await readJudgeGens(pg.owner.db)).dict });
      expect(rows((await get('/dictionary/term/T-X40001/related')).body)[0]).toEqual(['구성 단어', 'W-X0402', '단어가 사용 중지']);
    });

    it('[MD-35] 계산하는 사이 사전이 바뀌면 다시 계산한다 — 옛 세대의 결과를 저장하지 않는다', async () => {
      const hook = api.interleave('before', /for key share/, () => owner(`update dict.words set status = 'active' where id = 'W-X0402'`));
      const r = await req('POST', '/dictionary/word/W-X0402/rediagnose', 'tmod');
      hook.off();
      expect(hook.fired).toBe(true);
      expect(r.body).toMatchObject({ total: 2, bad: 0 });
      expect(await readItemDiag(pg.owner.db, 'word', 'W-X0402')).toMatchObject({ bad: 0, dictGen: (await readJudgeGens(pg.owner.db)).dict });
    });

    it('[MD-35] 결재 반영은 dict.applied 본문에 다시 진단할 항목을 넣는다(500개 넘으면 나눠 쓴다)', async () => {
      const doc = await apply([word('진단단어', 'DIAG'), del('word', 'W-X0401', '연관', 'RLTD', 1, 'retire')]);
      const o = await one<{ payload: J }>('select payload from outbox.events where biz_key = $1', [`dict.applied:${doc}`]);
      const added = await one<{ id: string }>(`select id from dict.words where name = '진단단어'`);
      expect(parseDictRediagPayload(o.payload)).toEqual(expect.arrayContaining([{ kind: 'word', id: added.id }, { kind: 'word', id: 'W-X0401' }]));
      const many = rediagEvents('REQ-1', Array.from({ length: DICT_REDIAG_MAX + 1 }, (_, i) => ({ kind: 'word' as const, id: `W-${i}` })), { docId: 'REQ-1' });
      expect(many.map((e) => [e.bizKey, parseDictRediagPayload(e.payload)!.length])).toEqual([['dict.applied:REQ-1', DICT_REDIAG_MAX], ['dict.applied:REQ-1:2', 1]]);
      expect(many[0]!.payload).toMatchObject({ docId: 'REQ-1' });
      expect(many[1]!.payload).not.toHaveProperty('docId');
    });
  });

  it('임시 비밀번호 계정은 어느 것도 못 쓴다', async () => {
    await addUser(pg.db, { id: 'ttmp', roles: ['da'], temp: true });
    ck.ttmp = (await api.login('ttmp', PW)).cookie!;
    for (const [m, u] of [['POST', '/publications'], ['POST', '/dictionary/word/W-X0402/purge'], ['GET', '/publication-state']] as const) {
      expect((await req(m, u, 'ttmp', { ifMatch: 1, body: m === 'POST' ? {} : undefined })).status, u).toBe(403);
    }
  });
});
