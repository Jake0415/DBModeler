import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { dispatchOutbox, PRODUCTION_OUTBOX_HANDLERS } from '../../../worker/src/jobs/outbox.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P2-203 통합 — 최종 승인 트랜잭션(실제 반영 포트 apply.service)을 실제 DB(Testcontainers · 앱 계정 neodb_app)로.
// 추적: ARCH-13.4(재검사 · 반영 · 변경 내역 · 예약 해제 · 문서 완료 한 트랜잭션) · ARCH-13.5(같은 트랜잭션 감사 · outbox · worker 전달 · 중복 억제) · MD-11(상위 변경 영향)

const D = schema.documents, I = schema.docItems, H = schema.docHistory, R = schema.itemReservations, O = schema.outboxEvents, AE = schema.auditEvents;
type J = Record<string, unknown>;
const ACCOUNTS: Record<string, Role[]> = { tmod: ['modeler'], tda: ['da'], town: ['owner'], tdaown: ['da', 'owner'] };

describe('통합: 최종 승인 반영(T-P2-203)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;

  async function login(id: string, roles: Role[]) {
    await addUser(pg.db, { id, roles });
    await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
    await pg.db.insert(schema.userSystems).values({ userId: id, systemCode: 'ERP' });
    const r = await api.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    ck[id] = r.cookie!;
  }
  async function req(method: 'GET' | 'POST', url: string, o: { who: string; body?: unknown; ifMatch?: number } = { who: 'tmod' }): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && url === '/approvals') headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[o.who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  async function submit(items: unknown[], who = 'tmod') {
    const r = await req('POST', '/approvals', { who, body: { type: 'dict', basket: `b-${++seq}`, title: `반영 신청 ${seq}`, why: '사전 반영 시험', items } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { id: string };
  }
  const act = (who: string, id: string, rev: number, kind = 'approve', body: unknown = {}) => req('POST', `/approvals/${id}/${kind}`, { who, ifMatch: rev, body });
  /** 신청 → DA 승인 → 최종 승인(owner) */
  async function flow(items: unknown[]) {
    const d = await submit(items);
    const a = await act('tda', d.id, 1);
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    const f = await act('town', d.id, 2);
    return { id: d.id, f };
  }
  const docRow = async (id: string) => (await pg.db.select({ step: D.step, rev: D.rev, doneAt: D.doneAt }).from(D).where(eq(D.id, id)))[0]!;
  const resOf = async (id: string) => (await pg.db.select({ key: R.itemKey }).from(R).where(eq(R.docId, id))).map((r) => r.key).sort();
  const itemsOf = async (id: string) => pg.db.select({ key: I.key, status: I.status, itemId: I.itemId, itemVer: I.itemVer, before: I.before, after: I.after }).from(I).where(eq(I.docId, id)).orderBy(I.seq);
  const auditOf = async (id: string) => pg.db.select({ act: AE.act, after: AE.after, actorId: AE.actorId }).from(AE).where(and(eq(AE.act, '사전 반영'), like(AE.target, `%(${id})`)));
  const outboxOf = async (id: string) => pg.db.select({ topic: O.topic, payload: O.payload, deliveredAt: O.deliveredAt }).from(O).where(eq(O.bizKey, `dict.applied:${id}`));
  const word = (name: string, abbr: string, o: J = {}) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr, ...o });
  const owner = (text: string, params: unknown[] = []) => pg.owner.pool.query(text, params);
  async function orgWord(id: string, name: string, ver = 1) {
    await owner(`insert into dict.words (id, src, name, abbr, chosung, ver) values ($1, 'org', $2, $3, '', $4)`, [id, name, id.replace(/-/g, '_'), ver]);
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const s = await api.app.inject({ method: 'POST', url: '/api/v1/systems', headers: { 'idempotency-key': 'sys-erp' }, cookies: { neodb_sid: ck.tadm }, payload: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '1', schema: 'erp' } });
    expect(s.statusCode, s.body).toBe(201);
    for (const [id, roles] of Object.entries(ACCOUNTS)) await login(id, roles);
    // 시험에서 쓰는 사전 행(기관) — 단어 · 도메인 · 용어(그 단어 · 도메인을 씀)
    await orgWord('W-X0001', '고객');
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X001', 'org', '번호V10', '', '', 'VARCHAR'), ('D-X002', 'org', '빈도메인', '', '', 'CHAR')`);
    await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-X00001', 'org', '고객번호', 'CUST_NO', '', 'D-X001', '{W-X0001}')`);
    await owner(`create or replace function appr.t203_fail() returns trigger language plpgsql as $$ begin raise exception 'T-P2-203 실패 주입'; end $$`);
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[ARCH-13.4][ARCH-13.5] 신청 → DA 승인 → 최종 승인: 사전 행(기관 · V1 · 사용 · 초성) · 항목 applied(before/after) · 예약 없음 · 감사 · outbox dict.applied 한 행 · 문서 done', async () => {
    const { id, f } = await flow([
      word('리스크', 'RISK'), word('대응', 'RSPNS'),
      { key: 'd-일자D', kind: 'domain', op: 'add', name: '일자D', abbr: '', after: { dataType: 'DATE', description: '날짜' } },
      { key: 't-리스크대응일자', kind: 'term', op: 'add', name: '리스크대응일자', abbr: 'RISK_RSPNS_DT', dom: '일자D', parts: ['리스크', '대응'] },
      { key: 'e-리스크대응', kind: 'entity-term', op: 'add', name: '리스크대응', abbr: 'RISK_RSPNS', parts: ['리스크', '대응'] },
      { key: 'c-대응상태', kind: 'code', op: 'add', name: '대응상태', abbr: 'RSPNS_STTS', after: { values: [{ value: '01', meaning: '접수' }, { value: '02', meaning: '완료' }] } },
    ]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect(f.body).toMatchObject({ step: 'done', rev: 3 });
    expect((await docRow(id)).doneAt).not.toBeNull();
    const w = (await owner(`select id, src, ver, status, chosung, edition_ver from dict.words where name = '리스크'`)).rows[0];
    expect(w).toMatchObject({ id: 'W-O0001', src: 'org', ver: 1, status: 'active', chosung: 'ㄹㅅㅋ', edition_ver: null });
    const t = (await owner(`select id, domain_id, word_ids from dict.terms where name = '리스크대응일자'`)).rows[0];
    expect(t).toMatchObject({ id: 'T-O00001', domain_id: 'D-O001', word_ids: ['W-O0001', 'W-O0002'] });
    expect((await owner(`select id, word_ids from dict.entity_terms where name = '리스크대응'`)).rows[0]).toMatchObject({ id: 'E-O00001', word_ids: ['W-O0001', 'W-O0002'] });
    expect((await owner(`select value, meaning, status from dict.code_values where code_id = 'C-O001' order by value`)).rows).toEqual([
      { value: '01', meaning: '접수', status: 'active' }, { value: '02', meaning: '완료', status: 'active' }]);
    const items = await itemsOf(id);
    expect(items.every((x) => x.status === 'applied')).toBe(true);
    expect(items[0]).toMatchObject({ itemId: null, itemVer: null, before: null, after: { id: 'W-O0001', ver: 1, name: '리스크', status: 'active' } });
    expect(await resOf(id)).toEqual([]);
    const au = await auditOf(id);
    expect(au).toHaveLength(1);
    expect(au[0]).toMatchObject({ actorId: 'town', after: { applied: 6 } });
    expect(String((au[0]!.after as J).items)).toContain('W-O0001 리스크(단어 추가 V1)');
    const ob = await outboxOf(id);
    expect(ob).toHaveLength(1);
    expect(ob[0]!.payload).toMatchObject({ docId: id, rev: 3, by: 'town', items: expect.arrayContaining([{ key: 'w-리스크', kind: 'word', op: 'add', itemId: 'W-O0001', ver: 1 }]) });
    // 사전 검색에 새 항목
    const s = await req('GET', `/dictionary/search?q=${encodeURIComponent('리스크대응')}`, { who: 'tmod' });
    expect((s.body.items as J[]).map((x) => x.id)).toEqual(expect.arrayContaining(['T-O00001', 'E-O00001']));
    // worker 전달(outbox.dispatch) — 처리기 없는 topic(W1)은 전달 표시만
    await dispatchOutbox(pg.pool, { handlers: PRODUCTION_OUTBOX_HANDLERS });
    expect((await outboxOf(id))[0]!.deliveredAt).not.toBeNull();
  });

  it('[ARCH-13.4] 변경 · 사용 중지 · 삭제: ver + 1 · 항목 before/after · item_ver = 반영 뒤 버전 · 삭제는 물리 삭제 없이 사용 중지', async () => {
    await orgWord('W-X0002', '변경대상');
    await owner(`insert into dict.entity_terms (id, src, name, abbr, chosung) values ('E-X00001', 'org', '삭제대상', 'DEL_T', '')`);
    const { id, f } = await flow([
      { key: 'c', kind: 'word', op: 'change', itemId: 'W-X0002', itemVer: 1, name: '변경대상', abbr: 'W_X0002', after: { eng: 'Changed', description: '새 설명' } },
      { key: 'r', kind: 'domain', op: 'retire', itemId: 'D-X002', itemVer: 1, name: '빈도메인', abbr: '' },
      { key: 'x', kind: 'entity-term', op: 'delete', itemId: 'E-X00001', itemVer: 1, name: '삭제대상', abbr: 'DEL_T' },
    ]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select ver, eng, description, status from dict.words where id = 'W-X0002'`)).rows[0]).toEqual({ ver: 2, eng: 'Changed', description: '새 설명', status: 'active' });
    expect((await owner(`select ver, status from dict.domains where id = 'D-X002'`)).rows[0]).toEqual({ ver: 2, status: 'retired' });
    expect((await owner(`select ver, status from dict.entity_terms where id = 'E-X00001'`)).rows[0]).toEqual({ ver: 2, status: 'retired' });
    const items = await itemsOf(id);
    expect(items.find((x) => x.key === 'c')).toMatchObject({ status: 'applied', itemId: 'W-X0002', itemVer: 2, before: { ver: 1, eng: '' }, after: { ver: 2, eng: 'Changed' } });
    expect(items.find((x) => x.key === 'x')).toMatchObject({ itemVer: 2, before: { status: 'active' }, after: { status: 'retired' } });
    // 상세 history — 반영 내역(최신 먼저 · 문서 · 구분 · 처리자 · 때)
    const det = await req('GET', '/dictionary/word/W-X0002', { who: 'tmod' });
    expect(det.status).toBe(200);
    expect(det.body.history).toEqual([expect.objectContaining({ docId: id, op: 'change', ver: 2, by: 'town', byName: '시험 town', at: expect.any(String), before: expect.objectContaining({ ver: 1 }), after: expect.objectContaining({ ver: 2 }) })]);
    const neu = await req('GET', '/dictionary/word/W-O0001', { who: 'tmod' });
    expect((neu.body.history as J[]).map((h) => h.op)).toEqual(['add']);
  });

  it('[MD-11] 쓰는 용어가 있는 단어의 변경은 반영하고 영향 목록(감사 · outbox)을 남긴다 · 삭제는 재검사에서 막는다', async () => {
    const { id, f } = await flow([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0001', itemVer: 1, name: '고객', abbr: 'W_X0001', after: { eng: 'Customer' } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect(String(((await auditOf(id))[0]!.after as J).impacts)).toBe('W-X0001 고객 → 고객번호');
    expect((await outboxOf(id))[0]!.payload).toMatchObject({ impacts: [{ key: 'c', kind: 'word', itemId: 'W-X0001', dependents: 1, names: ['고객번호'] }] });
    const d = await submit([{ key: 'x', kind: 'word', op: 'delete', itemId: 'W-X0001', itemVer: 2, name: '고객', abbr: 'W_X0001' }]);
    await act('tda', d.id, 1);
    const r = await act('town', d.id, 2);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: 'x', message: '이 단어를 쓰는 항목 1개(고객번호)가 있어 삭제할 수 없음 — 사용 중지를 쓰세요' }] } });
    expect((await owner(`select ver, status from dict.words where id = 'W-X0001'`)).rows[0]).toEqual({ ver: 2, status: 'active' });
  });

  it('[ARCH-13.4] 재검사 실패(다른 경로가 같은 항목을 먼저 반영 · 같은 이름+약어가 먼저 생김) → 반영 없음 · recheck_fail 이력 · 단계 · rev · 예약 그대로', async () => {
    await orgWord('W-X0003', '버전단어');
    const a = await submit([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0003', itemVer: 1, name: '버전단어', abbr: 'W_X0003', after: { eng: 'v' } }]);
    await act('tda', a.id, 1);
    await owner(`update dict.words set ver = 2 where id = 'W-X0003'`);
    const ra = await act('town', a.id, 2);
    expect(ra.status).toBe(409);
    expect(ra.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: 'c', message: '다른 변경이 먼저 반영됨 — 신청 때 V1 · 지금 V2' }] } });
    expect(await docRow(a.id)).toMatchObject({ step: 'final', rev: 2 });
    expect((await owner(`select eng from dict.words where id = 'W-X0003'`)).rows[0]).toEqual({ eng: '' });
    expect(await resOf(a.id)).toEqual(['c']);
    const hist = await pg.db.select({ act: H.act, step: H.step, who: H.who }).from(H).where(eq(H.docId, a.id)).orderBy(H.id);
    expect(hist.at(-1)).toEqual({ act: 'recheck_fail', step: 'final', who: 'town' });
    expect(await auditOf(a.id)).toEqual([]);
    expect(await outboxOf(a.id)).toEqual([]);

    const b = await submit([word('먼저생김', 'FIRST')]);
    await act('tda', b.id, 1);
    await orgWord('W-X0004', '먼저생김');
    await owner(`update dict.words set abbr = 'FIRST' where id = 'W-X0004'`);
    const rb = await act('town', b.id, 2);
    expect(rb.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: 'w-먼저생김', message: '같은 이름 · 약어의 단어가 이미 있음(W-X0004)' }] } });
    expect((await owner(`select count(*)::int as n from dict.words where name = '먼저생김'`)).rows[0]).toEqual({ n: 1 });
  });

  it('[ARCH-13.4] 항목별 반려된 항목은 반영하지 않는다(나머지만 반영)', async () => {
    const d = await submit([word('남는단어', 'KEEP'), word('반려단어', 'DROP')]);
    const rj = await act('tda', d.id, 1, 'reject-items', { step: 'da', why: '이 단어는 빼 주세요', items: ['w-반려단어'] });
    expect(rj.status, JSON.stringify(rj.body)).toBe(200);
    const a = await act('tda', d.id, 2);
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    const f = await act('town', d.id, 3);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select name from dict.words where name in ('남는단어', '반려단어')`)).rows).toEqual([{ name: '남는단어' }]);
    expect((await itemsOf(d.id)).map((x) => [x.key, x.status])).toEqual([['w-남는단어', 'applied'], ['w-반려단어', 'rejected']]);
    expect(((await outboxOf(d.id))[0]!.payload as J).items).toHaveLength(1);
  });

  it('[ARCH-13.5] 실패 주입(항목 반영 표시 · 반영 감사 · outbox) — 어디서 실패해도 문서 단계 · 사전 행 · 예약 · 감사 · outbox · 이력 모두 그대로', async () => {
    const points = [
      { name: '항목 applied', on: 'appr.doc_items', when: `new.status = 'applied'`, ev: 'update' },
      { name: '반영 감사', on: 'audit.events', when: `new.act = '사전 반영'`, ev: 'insert' },
      { name: 'outbox', on: 'outbox.events', when: `new.topic = 'dict.applied'`, ev: 'insert' },
    ];
    for (const p of points) {
      const nm = `주입${p.ev}${seq}`;
      const d = await submit([word(nm, `INJ${seq}`)]);
      await act('tda', d.id, 1);
      await owner(`create trigger t203_inject before ${p.ev} on ${p.on} for each row when (${p.when}) execute function appr.t203_fail()`);
      let r: Reply;
      try {
        r = await act('town', d.id, 2);
      } finally {
        await owner(`drop trigger t203_inject on ${p.on}`);
      }
      expect(r.status, `${p.name}: ${JSON.stringify(r.body)}`).toBe(500);
      expect(await docRow(d.id), p.name).toMatchObject({ step: 'final', rev: 2, doneAt: null });
      expect((await owner(`select count(*)::int as n from dict.words where name = $1`, [nm])).rows[0], p.name).toEqual({ n: 0 });
      expect(await resOf(d.id), p.name).toEqual([`w-${nm}`]);
      expect((await itemsOf(d.id))[0]!.status, p.name).toBe('pending');
      expect(await auditOf(d.id), p.name).toEqual([]);
      expect(await outboxOf(d.id), p.name).toEqual([]);
      expect(await pg.db.select({ k: O.bizKey }).from(O).where(eq(O.bizKey, `appr:${d.id}:3:notify`)), p.name).toEqual([]);
      expect((await pg.db.select({ act: H.act }).from(H).where(eq(H.docId, d.id))).map((h) => h.act), p.name).toEqual(['submit', 'approve']);
      // 주입을 걷으면 같은 문서가 정상 반영된다
      expect((await act('town', d.id, 2)).status, p.name).toBe(200);
    }
  });

  it('[ARCH-13.4] 최종 승인 권한 — owner 200(위 시험) · 1단계 승인자인 owner 403 · 신청자 403 — 반영 없음', async () => {
    const d = await submit([word('권한단어', 'PERM')]);
    expect((await act('tdaown', d.id, 1)).status).toBe(200);
    const self = await act('tdaown', d.id, 2);
    expect(self.status, JSON.stringify(self.body)).toBe(403);
    const req2 = await act('tmod', d.id, 2);
    expect([403, 404]).toContain(req2.status);
    expect(await docRow(d.id)).toMatchObject({ step: 'final', rev: 2 });
    expect((await owner(`select count(*)::int as n from dict.words where name = '권한단어'`)).rows[0]).toEqual({ n: 0 });
    expect(await resOf(d.id)).toEqual(['w-권한단어']);
  });
});
