import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { dispatchOutbox, PRODUCTION_OUTBOX_HANDLERS } from '../../../worker/src/jobs/outbox.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';
import { APPLY_LOCK_CLASS, LOCK_BUCKETS } from '../../src/approvals/lock-buckets.js';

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
  /** 신청(202b 신청 검사 통과) 뒤 저장된 항목을 고쳐 반영 재검사만 막는 상황을 만든다 — set = SQL 대입(자리표시 $3부터) */
  const patchItem = (docId: string, key: string, set: string, params: unknown[] = []) => owner(`update appr.doc_items set ${set} where doc_id = $1 and key = $2`, [docId, key, ...params]);
  async function orgWord(id: string, name: string, ver = 1) {
    await owner(`insert into dict.words (id, src, name, abbr, chosung, ver) values ($1, 'org', $2, $3, '', $4)`, [id, name, id.replace(/-/g, ''), ver]);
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
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X001', 'org', '번호V10', '', '', 'VARCHAR'), ('D-X002', 'org', '시험C2', '', '', 'CHAR')`);
    await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-X00001', 'org', '고객번호', 'CUST_NO', '', 'D-X001', '{W-X0001}')`);
    // 신청 검사(T-P2-202b — rules checkItem)가 보는 사전: 도메인 그룹 · 분류(일자 · 시험) · 용어 분해용 단어
    await owner(`insert into dict.domain_groups (id, src, name) values ('G-X1', 'org', '시험그룹')`);
    await owner(`insert into dict.domain_classes (id, src, group_id, name) values ('DC-X1', 'org', 'G-X1', '일자'), ('DC-X2', 'org', 'G-X1', '시험')`);
    await owner(`insert into dict.words (id, src, name, abbr, chosung, is_format, domain_class_id) values ('W-X0900', 'org', '일자', 'DT', '', true, 'DC-X1')`);
    await owner(`insert into dict.words (id, src, name, abbr, chosung) values ('W-X0901', 'org', '참조', 'REF', ''), ('W-X0902', 'org', '용어', 'TERM', ''), ('W-X0903', 'org', '교착', 'DL', ''),
      ('W-X0904', 'org', '첫째', 'FST', ''), ('W-X0905', 'org', '둘째', 'SND', ''), ('W-X0906', 'org', '동명', 'SN', ''), ('W-X0907', 'org', '후보', 'CAND', ''), ('W-X0908', 'org', '삭제', 'DEL', ''), ('W-X0909', 'org', '대상', 'TGT', '')`);
    await owner(`create or replace function appr.t203_fail() returns trigger language plpgsql as $$ begin raise exception 'T-P2-203 실패 주입'; end $$`);
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[ARCH-13.4][ARCH-13.5] 신청 → DA 승인 → 최종 승인: 사전 행(기관 · V1 · 사용 · 초성) · 항목 applied(before/after) · 예약 없음 · 감사 · outbox dict.applied 한 행 · 문서 done', async () => {
    const { id, f } = await flow([
      word('리스크', 'RISK'), word('대응', 'RSPNS'),
      { key: 'd-일자D', kind: 'domain', op: 'add', name: '일자D', abbr: '', after: { dataType: 'DATE', description: '날짜' } },
      { key: 't-리스크대응일자', kind: 'term', op: 'add', name: '리스크대응일자', abbr: 'RISK_RSPNS_DT', dom: '일자D', parts: ['리스크', '대응'] },
      { key: 'e-리스크대응', kind: 'entity-term', op: 'add', name: '리스크대응', abbr: 'RISK_RSPNS', parts: ['리스크', '대응'] },
      { key: 'c-대응상태', kind: 'code', op: 'add', name: '대응상태', abbr: 'RSPNS_STTS', after: { ownType: 'CHAR', ownLength: 2, values: [{ value: '01', meaning: '접수' }, { value: '02', meaning: '완료' }] } },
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
    await owner(`insert into dict.entity_terms (id, src, name, abbr, chosung) values ('E-X00001', 'org', '삭제대상', 'DEL_TGT', '')`);
    const { id, f } = await flow([
      { key: 'c', kind: 'word', op: 'change', itemId: 'W-X0002', itemVer: 1, name: '변경대상', abbr: 'WX0002', after: { eng: 'Changed', description: '새 설명' } },
      { key: 'r', kind: 'domain', op: 'retire', itemId: 'D-X002', itemVer: 1, name: '시험C2', abbr: '' },
      { key: 'x', kind: 'entity-term', op: 'delete', itemId: 'E-X00001', itemVer: 1, name: '삭제대상', abbr: 'DEL_TGT' },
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
    // 처리 사유(D-091 덧붙임 24) — 처리 승인에 사유가 없으면 null
    expect((det.body.history as J[])[0]!.why).toBeNull();
    const neu = await req('GET', '/dictionary/word/W-O0001', { who: 'tmod' });
    expect((neu.body.history as J[]).map((h) => h.op)).toEqual(['add']);
  });

  it('[BH-dictionary-085] 상세 이력 why — 처리자(마지막 승인)의 사유를 싣는다(TPG6F37-03 · D-091 덧붙임 24)', async () => {
    await orgWord('W-X0085', '사유대상');
    const d = await submit([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0085', itemVer: 1, name: '사유대상', abbr: 'WX0085', after: { description: '사유 설명' } }]);
    expect((await act('tda', d.id, 1)).status).toBe(200);
    const f = await act('town', d.id, 2, 'approve', { why: '  표준 문구 맞춤  ' });
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    const det = await req('GET', '/dictionary/word/W-X0085', { who: 'tmod' });
    expect(det.body.history).toEqual([expect.objectContaining({ docId: d.id, by: 'town', why: '표준 문구 맞춤' })]);
  });

  it('[MD-11] 쓰는 용어가 있는 단어의 변경은 반영하고 영향 목록(감사 · outbox)을 남긴다 · 삭제는 재검사에서 막는다', async () => {
    const { id, f } = await flow([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0001', itemVer: 1, name: '고객', abbr: 'WX0001', after: { eng: 'Customer' } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect(String(((await auditOf(id))[0]!.after as J).impacts)).toBe('W-X0001 고객 → 고객번호');
    expect((await outboxOf(id))[0]!.payload).toMatchObject({ impacts: [{ key: 'c', kind: 'word', itemId: 'W-X0001', dependents: 1, names: ['고객번호'] }] });
    const d = await submit([{ key: 'x', kind: 'word', op: 'delete', itemId: 'W-X0001', itemVer: 2, name: '고객', abbr: 'WX0001' }]);
    // DA 승인도 지금 사전 기준으로 재검사한다(T-P2-G6F11 · BH-approvals-115) — 최종까지 가지 않고 DA 단계에서 같은 문구로 막힌다
    const r = await act('tda', d.id, 1);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: 'x', message: '이 단어를 쓰는 항목 1개(고객번호)가 있어 삭제할 수 없음 — 사용 중지를 쓰세요' }] } });
    expect(await docRow(d.id)).toMatchObject({ step: 'da', rev: 1 });
    expect((await owner(`select ver, status from dict.words where id = 'W-X0001'`)).rows[0]).toEqual({ ver: 2, status: 'active' });
  });

  it('[ARCH-13.4] 재검사 실패(다른 경로가 같은 항목을 먼저 반영 · 같은 이름+약어가 먼저 생김) → 반영 없음 · recheck_fail 이력 · 단계 · rev · 예약 그대로', async () => {
    await orgWord('W-X0003', '버전단어');
    const a = await submit([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0003', itemVer: 1, name: '버전단어', abbr: 'WX0003', after: { eng: 'v' } }]);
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
    expect(rb.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: 'w-먼저생김', message: '같은 이름 · 약어의 단어가 이미 있음(W-X0004) · 같은 이름이 사전에 있음(W-X0004) — 변경으로' }] } }); // 뒤 문구 = 신청 검사(F-378, 같은 key는 한 항목)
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

  /** 시험 연결이 권고 잠금 key(채번 = 그 키, 최종 키 = 반영 버킷 — T-P3-112)를 쥔 동안 sends를 보내고, 그 요청 n개가 이 잠금을 기다리는 것을 pg_blocking_pids로 확인한 뒤 풀어 결과를 받는다 */
  async function whileAdvisory(keys: string | string[], sends: Array<() => Promise<Reply>>): Promise<Reply[]> {
    const holder = await pg.pool.connect();
    try {
      await holder.query('begin');
      const pid = (await holder.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
      const list = typeof keys === 'string' ? [keys] : keys;
      const finals = list.filter((k) => k.startsWith('dict.final:'));
      if (finals.length) await holder.query('select pg_advisory_xact_lock($1::int, b) from (select distinct hashtext(t) & $2::int as b from unnest($3::text[]) t order by b) s', [APPLY_LOCK_CLASS, LOCK_BUCKETS - 1, finals]);
      for (const k of list.filter((x) => !x.startsWith('dict.final:'))) await holder.query('select pg_advisory_xact_lock(hashtext($1))', [k]);
      const ps = sends.map((s) => s());
      let n = 0;
      for (let i = 0; i < 200 && n < sends.length; i++) {
        n = (await pg.pool.query<{ n: number }>('select count(*)::int as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [pid])).rows[0]!.n;
        if (n < sends.length) await new Promise((r) => setTimeout(r, 25));
      }
      expect(n, '두 최종 승인이 시험의 권고 잠금을 기다려야 한다').toBe(sends.length);
      await holder.query('commit');
      return await Promise.all(ps);
    } finally {
      await holder.query('rollback').catch(() => undefined);
      holder.release();
    }
  }
  const approved = async (items: unknown[]) => { const d = await submit(items); expect((await act('tda', d.id, 1)).status).toBe(200); return d.id; };

  it('[TP2203-01] 같은 문서 안 두 변경이 반영 뒤 같은 이름 · 약어 → recheck_fail · 반영 없음', async () => {
    await orgWord('W-X0101', '문서안가');
    await orgWord('W-X0102', '문서안나');
    const id = await approved([
      { key: 'a', kind: 'word', op: 'change', itemId: 'W-X0101', itemVer: 1, name: '문서안가', abbr: 'WX0101', after: { name: '문서안같음', abbr: 'SAMEIN' } },
      { key: 'b', kind: 'word', op: 'change', itemId: 'W-X0102', itemVer: 1, name: '문서안나', abbr: 'WX0102', after: { name: '문서안다름', abbr: 'DIFFIN' } },
    ]);
    await patchItem(id, 'b', `after = after || '{"name": "문서안같음", "abbr": "SAMEIN"}'::jsonb`);
    const r = await act('town', id, 2);
    expect(r.status).toBe(409);
    // 재검사 문제 + 신청 검사 막음(F-378 — 같은 key는 한 항목에 이어 붙이고, 신청 검사만 막은 a는 뒤에)
    expect(r.body).toMatchObject({ detail: { recheck: [{ key: 'b', message: '같은 신청의 a와 반영 뒤 이름 · 약어가 같음 · 같이 작성 중인 행과 이름이 겹침' }, { key: 'a', message: '같이 작성 중인 행과 이름이 겹침' }] } });
    expect((await owner(`select count(*)::int as n from dict.words where name = '문서안같음'`)).rows[0]).toEqual({ n: 0 });
  });

  it('[TP2203-01] 두 문서 동시 최종 승인(신규 vs 이름 변경, 같은 최종 키) → 하나만 반영', async () => {
    await orgWord('W-X0103', '바꿀이름');
    const a = await approved([word('동시이름', 'SAMEX')]);
    const b = await approved([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0103', itemVer: 1, name: '바꿀이름', abbr: 'WX0103', after: { name: '임시이름', abbr: 'TMPX' } }]);
    await patchItem(b, 'c', `after = after || '{"name": "동시이름", "abbr": "SAMEX"}'::jsonb`);
    const rs = await whileAdvisory(['dict.final:word:abbr:SAMEX', 'dict.final:word:name:동시이름'], // 두 승인이 함께 잡는 키 모두(이름 · 약어 키 따로 — TP2203b-03. 버킷 번호가 앞선 쪽에서 둘 다 기다린다)
       [() => act('town', a, 2), () => act('town', b, 2)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await owner(`select count(*)::int as n from dict.words where name = '동시이름' and abbr = 'SAMEX' and status = 'active'`)).rows[0]).toEqual({ n: 1 });
  });

  it('[TP2203-02] 같은 문서에서 도메인을 참조하는 용어를 추가하고 그 도메인을 사용 중지 → recheck_fail', async () => {
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X101', 'org', '시험C11', '', '', 'CHAR')`);
    const { id } = await submit([
      { key: 't', kind: 'term', op: 'add', name: '참조용어', abbr: 'REF_TERM', dom: '시험C11' },
      { key: 'd', kind: 'domain', op: 'retire', itemId: 'D-X101', itemVer: 1, name: '시험C11', abbr: '' },
    ]);
    // 재검사는 DA 승인부터(T-P2-G6F11 · BH-approvals-115) — 같은 판정 · 같은 문구로 DA 단계에서 막힌다
    const r = await act('tda', id, 1);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ detail: { recheck: [{ key: 'd', message: '같은 신청의 t가 이 도메인을 참조 — 사용 중지 · 삭제할 수 없음' }] } });
    expect((await owner(`select status from dict.domains where id = 'D-X101'`)).rows[0]).toEqual({ status: 'active' });
  });

  it('[TP2203-03] 두 문서 동시 최종 승인(서로 상대 도메인을 참조하는 용어 추가 + 자기 도메인 사용 중지) — 교착 없이 하나 반영 · 하나 recheck_fail', async () => {
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X201', 'org', '시험C21', '', '', 'CHAR'), ('D-X202', 'org', '시험C22', '', '', 'CHAR')`);
    const a = await approved([
      { key: 't', kind: 'term', op: 'add', name: '교착첫째용어', abbr: 'DL_FST_TERM', dom: '시험C22' },
      { key: 'd', kind: 'domain', op: 'retire', itemId: 'D-X201', itemVer: 1, name: '시험C21', abbr: '' },
    ]);
    const b = await approved([
      { key: 't', kind: 'term', op: 'add', name: '교착둘째용어', abbr: 'DL_SND_TERM', dom: '시험C21' },
      { key: 'd', kind: 'domain', op: 'retire', itemId: 'D-X202', itemVer: 1, name: '시험C22', abbr: '' },
    ]);
    const rs = await whileAdvisory('dict.org_id:term', [() => act('town', a, 2), () => act('town', b, 2)]);
    expect(rs.map((r) => r.status).sort(), JSON.stringify(rs.map((r) => r.body))).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [expect.objectContaining({ key: 't' })] } });
  });

  it('[TP2203-04] 코드 최종 scope · targetSystem이 맞지 않으면 500 대신 recheck_fail + 이력', async () => {
    await owner(`insert into dict.codes (id, src, name, abbr, chosung, scope, target_system) values ('C-X101', 'org', '시스템범위코드', 'SYS_CD', '', 'system', 'ERP')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, status) values ('C-X101', '1', '하나', 1, 'active')`);
    const id = await approved([{ key: 'c', kind: 'code', op: 'change', itemId: 'C-X101', itemVer: 1, name: '시스템범위코드', abbr: 'SYS_CD', after: { orgName: '기관1' } }]);
    // 신청 검사는 최종값(원본 scope system + 바꾼 대상 시스템 없음)을 막는다(TP2203b-02) — 반영 재검사를 보려고 저장 뒤 바꿈
    await patchItem(id, 'c', `after = '{"targetSystem": null}'::jsonb`);
    const r = await act('town', id, 2);
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({ detail: { recheck: [{ key: 'c', message: '시스템 코드인데 대상 시스템이 없음' }] } });
    const h = await pg.db.select({ act: H.act }).from(H).where(eq(H.docId, id)).orderBy(H.id);
    expect(h.at(-1)).toEqual({ act: 'recheck_fail' });
    const id2 = await approved([{ key: 'n', kind: 'code', op: 'add', name: '대상없는코드', abbr: 'NOSYS_CD', after: { ownType: 'CHAR', ownLength: 1, scope: 'system', targetSystem: 'ERP', values: [{ value: '1', meaning: '하나' }] } }]);
    await patchItem(id2, 'n', `after = after - 'targetSystem'`); // 신청 검사는 대상 시스템 없는 시스템 코드를 막는다 — 반영 재검사를 보려고 저장 뒤 지움
    expect((await act('town', id2, 2)).status).toBe(409);
  });

  it('[TP2203-05] 코드값 변경 이력 — before = 반영 직전 코드값 전체(사용 중지 포함), after = 반영 뒤 실제 행', async () => {
    await owner(`insert into dict.codes (id, src, name, abbr, chosung) values ('C-X102', 'org', '값이력코드', 'VAL_CD', '')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, status) values ('C-X102', '01', '접수', 1, 'active'), ('C-X102', '02', '처리', 2, 'active'), ('C-X102', '03', '옛값', 3, 'retired')`);
    const { id, f } = await flow([{ key: 'c', kind: 'code', op: 'change', itemId: 'C-X102', itemVer: 1, name: '값이력코드', abbr: 'VAL_CD', after: { values: [{ value: '01', meaning: '접수됨', sort: 1 }, { value: '04', meaning: '보류', sort: 4 }] } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    const it = (await itemsOf(id))[0]!;
    expect((it.before as J).values).toEqual([
      { codeId: 'C-X102', value: '01', meaning: '접수', parentValue: null, sort: 1, validFrom: null, validTo: null, status: 'active' },
      { codeId: 'C-X102', value: '02', meaning: '처리', parentValue: null, sort: 2, validFrom: null, validTo: null, status: 'active' },
      { codeId: 'C-X102', value: '03', meaning: '옛값', parentValue: null, sort: 3, validFrom: null, validTo: null, status: 'retired' },
    ]);
    expect((it.after as J).values).toEqual([
      { codeId: 'C-X102', value: '01', meaning: '접수됨', parentValue: null, sort: 1, validFrom: null, validTo: null, status: 'active' },
      { codeId: 'C-X102', value: '02', meaning: '처리', parentValue: null, sort: 2, validFrom: null, validTo: null, status: 'retired' },
      { codeId: 'C-X102', value: '03', meaning: '옛값', parentValue: null, sort: 3, validFrom: null, validTo: null, status: 'retired' },
      { codeId: 'C-X102', value: '04', meaning: '보류', parentValue: null, sort: 4, validFrom: null, validTo: null, status: 'active' },
    ]);
  });

  /** 시험 연결이 SQL(행 잠금)을 쥔 채 sends를 보내고, 요청이 그 잠금을 기다리는 것을 확인한 뒤 커밋 */
  async function whileRowLocked(lockSql: string, sends: Array<() => Promise<Reply>>): Promise<Reply[]> {
    const holder = await pg.owner.pool.connect();
    try {
      await holder.query('begin');
      const pid = (await holder.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
      await holder.query(lockSql);
      const ps = sends.map((s) => s());
      let n = 0;
      for (let i = 0; i < 200 && n < sends.length; i++) {
        n = (await pg.pool.query<{ n: number }>('select count(*)::int as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [pid])).rows[0]!.n;
        if (n < sends.length) await new Promise((r) => setTimeout(r, 25));
      }
      expect(n, '최종 승인이 시험의 행 잠금을 기다려야 한다').toBe(sends.length);
      await holder.query('commit');
      return await Promise.all(ps);
    } finally {
      await holder.query('rollback').catch(() => undefined);
      holder.release();
    }
  }

  it('[R1-01] 이름만 바꾸는 변경(요청 약어 ≠ 사전 약어) vs 다른 문서 신규 — 같은 최종 이름 · 약어 → 동시 승인 하나만 반영', async () => {
    await owner(`insert into dict.words (id, src, name, abbr, chosung) values ('W-X0201', 'org', 'R1옛이름', 'R1SAME', '')`);
    const a = await approved([word('R1새이름', 'R1NEW')]);
    await patchItem(a, 'w-R1새이름', `abbr = 'R1SAME'`); // 신청 검사는 사전 단어와 약어 겹침을 막는다 — 반영 재검사를 보려고 저장 뒤 같은 약어로
    const b = await approved([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0201', itemVer: 1, name: 'R1옛이름', abbr: 'R1BAD', after: { name: 'R1임시' } }]);
    await patchItem(b, 'c', `after = after || '{"name": "R1새이름"}'::jsonb`);
    const rs = await whileAdvisory(['dict.final:word:abbr:R1SAME', 'dict.final:word:name:R1새이름'], // 두 승인이 함께 잡는 키 모두
       [() => act('town', a, 2), () => act('town', b, 2)]);
    // F-378(T-P2-203b) 뒤: 반영 재검사도 신청 검사(rules checkItem)를 최종 값으로 돌리므로 이 상황(사전 단어와 약어 겹침 · 결재 중 같은 이름)은 둘 다 막힌다 —
    // ‘하나만 반영’보다 강한 결과(아무것도 반영 안 됨). 최종 키 직렬화 자체는 [TP2203-01] 동시 시험이 본다
    expect(rs.map((r) => r.status).sort()).toEqual([409, 409]);
    expect((await owner(`select count(*)::int as n from dict.words where name = 'R1새이름' and abbr = 'R1SAME' and status = 'active'`)).rows[0]).toEqual({ n: 0 });
  });

  it('[R1-02] 동명 도메인 둘 중 새 용어가 참조하지 않는 쪽의 사용 중지는 통과', async () => {
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X402', 'org', '시험C41', '', '', 'CHAR')`);
    const { id } = await submit([
      { key: 't', kind: 'term', op: 'add', name: '동명참조용어', abbr: 'SN_REF_TERM', dom: '시험C41' },
      { key: 'd', kind: 'domain', op: 'retire', itemId: 'D-X402', itemVer: 1, name: '시험C41', abbr: '' },
    ]);
    // 동명 행은 신청 뒤 생긴 상황으로(반영의 참조 선택을 본다) — DA 승인도 재검사하므로(T-P2-G6F11) DA 승인 전에 넣는다.
    // 사용 중지 · 삭제는 이름 · 약어 중복 규칙을 보지 않는다(TP2203b-01 — 신청 검사 · 반영 재검사 둘 다)
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X401', 'org', '시험C41', '', '', 'CHAR')`);
    expect((await act('tda', id, 1)).status).toBe(200);
    const f = await act('town', id, 2);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select domain_id from dict.terms where name = '동명참조용어'`)).rows[0]).toEqual({ domain_id: 'D-X401' });
    expect((await owner(`select status from dict.domains where id = 'D-X402'`)).rows[0]).toEqual({ status: 'retired' });
    expect(id).toBeTruthy();
  });

  it('[R1-03] 참조 후보가 잠금 대기 중 사용 중지되면(동명 다른 행으로 바뀜) 안 잠근 행으로 반영하지 않고 recheck_fail', async () => {
    await owner(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-X501', 'org', '후보D', '', '', 'CHAR'), ('D-X502', 'org', '후보D', '', '', 'CHAR')`);
    const id = await approved([{ key: 't', kind: 'term', op: 'add', name: '후보참조용어', abbr: 'CAND_REF_TERM', dom: '후보D' }]);
    const [r] = await whileRowLocked(`select 1 from dict.domains where id = 'D-X501' for update; update dict.domains set status = 'retired' where id = 'D-X501'`, [() => act('town', id, 2)]);
    expect(r!.status, JSON.stringify(r!.body)).toBe(409);
    expect(r!.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ message: '반영 직전 다른 변경으로 이름 · 참조 대상이 바뀜 — 다시 승인하세요' }] } });
    expect((await owner(`select count(*)::int as n from dict.terms where name = '후보참조용어'`)).rows[0]).toEqual({ n: 0 });
  });

  it('[R1-04] 공통 코드에 대상 시스템 공백 입력 → 500 없이 반영 · 대상 시스템 null', async () => {
    const { f } = await flow([{ key: 'c', kind: 'code', op: 'add', name: '공백대상코드', abbr: 'BLANK_SYS_CD', after: { ownType: 'CHAR', ownLength: 1, scope: 'common', targetSystem: '   ', values: [{ value: '1', meaning: '하나' }] } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select scope, target_system from dict.codes where name = '공백대상코드'`)).rows[0]).toEqual({ scope: 'common', target_system: null });
  });

  it('[R1-05] 코드값 이력 스냅샷은 행 전체 칸(유효 시작 · 종료일 포함)', async () => {
    await owner(`insert into dict.codes (id, src, name, abbr, chosung) values ('C-X601', 'org', '기간코드', 'PRD_CD', '')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, valid_from, valid_to, status) values ('C-X601', '01', '접수', 1, '2026-01-01', '2026-12-31', 'active')`);
    const { id, f } = await flow([{ key: 'c', kind: 'code', op: 'change', itemId: 'C-X601', itemVer: 1, name: '기간코드', abbr: 'PRD_CD', after: { values: [{ value: '02', meaning: '완료', sort: 2 }] } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    const it = (await itemsOf(id))[0]!;
    expect((it.before as J).values).toEqual([{ codeId: 'C-X601', value: '01', meaning: '접수', parentValue: null, sort: 1, validFrom: '2026-01-01', validTo: '2026-12-31', status: 'active' }]);
    expect((it.after as J).values).toEqual([
      { codeId: 'C-X601', value: '01', meaning: '접수', parentValue: null, sort: 1, validFrom: '2026-01-01', validTo: '2026-12-31', status: 'retired' },
      { codeId: 'C-X601', value: '02', meaning: '완료', parentValue: null, sort: 2, validFrom: null, validTo: null, status: 'active' },
    ]);
  });
  it('[R2-01] 신규 이름 · 약어에 앞뒤 공백(전각 공백) · 전각 글자 — 재검사 판정과 저장 값이 같은 최종 값', async () => {
    await owner(`insert into dict.words (id, src, name, abbr, chosung) values ('W-X0701', 'org', 'R2고객', 'R2_CUST', '')`);
    // 제출 검증이 다듬은 뒤의 저장 행을 직접 고쳐 반영 경로만 본다(앞뒤 공백 · 전각 공백)
    // 신청 검사(202b)는 전각 글자를 막으므로 규칙에 맞는 값으로 신청한 뒤 저장 행을 전각 · 앞뒤 공백 값으로 바꾼다
    const pad = (id: string, name: string, abbr: string) => owner(`update appr.doc_items set name = $2 || $4 || ' ', abbr = ' ' || $5 || $3 where doc_id = $1`, [id, String.fromCharCode(0x3000) + ' ', String.fromCharCode(0x3000), name, abbr]);
    const dup = await approved([word('R2임시고객', 'RTMPA')]);
    await pad(dup, 'Ｒ２고객', 'ｒ２＿ｃｕｓｔ');
    const r = await act('town', dup, 2);
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({ detail: { recheck: [{ message: expect.stringContaining('(W-X0701)') }] } });
    // F-378(T-P2-203b) 뒤: 전각 글자는 반영 재검사의 신청 검사(허용 문자)도 막는다 — 통과하는 쪽은 앞뒤 공백(전각 공백)만 다듬는 값으로 저장 = 최종 값을 본다
    const okId = await approved([word('R2임시새고객', 'RTMPB')]);
    await pad(okId, 'R2새고객', 'R2NEW');
    const ok = await act('town', okId, 2);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const it = (await itemsOf(okId))[0]!;
    expect((await owner(`select name, abbr from dict.words where id = $1`, [(it.after as J).id])).rows[0]).toEqual({ name: 'R2새고객', abbr: 'R2NEW' });
    expect(it.after).toMatchObject({ name: 'R2새고객', abbr: 'R2NEW' });
    const fw = await approved([word('R2임시전각', 'RTMPC')]);
    await pad(fw, 'Ｒ２전각', 'Ｒ２ＦＷ');
    const rf = await act('town', fw, 2);
    expect(rf.status, JSON.stringify(rf.body)).toBe(409);
    expect(rf.body).toMatchObject({ detail: { recheck: [{ message: expect.stringContaining('단어명에 허용되지 않은 문자') }] } });
  });

  it('[R2-01] 코드 scope 공백 · 빈 문자열 → 500 없이 기본값(신규 common · 변경은 사전 값), 앞뒤 공백 scope는 다듬어 저장', async () => {
    const vals = [{ value: '1', meaning: '하나' }];
    const { f } = await flow([
      { key: 'a', kind: 'code', op: 'add', name: 'R2공백범위코드', abbr: 'R2_BS_CD', after: { ownType: 'CHAR', ownLength: 1, scope: '  ', values: vals } },
      { key: 'b', kind: 'code', op: 'add', name: 'R2시스템범위코드', abbr: 'R2_SS_CD', after: { ownType: 'CHAR', ownLength: 1, scope: ' system ', targetSystem: ' ERP ', values: vals } },
    ]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select name, scope, target_system from dict.codes where name like 'R2%범위코드' order by name`)).rows).toEqual([
      { name: 'R2공백범위코드', scope: 'common', target_system: null },
      { name: 'R2시스템범위코드', scope: 'system', target_system: 'ERP' },
    ]);
    await owner(`insert into dict.codes (id, src, name, abbr, chosung, scope, target_system) values ('C-X701', 'org', 'R2기존시스템코드', 'R2_EX_CD', '', 'system', 'ERP')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, status) values ('C-X701', '1', '하나', 1, 'active')`);
    const g = await flow([{ key: 'c', kind: 'code', op: 'change', itemId: 'C-X701', itemVer: 1, name: 'R2기존시스템코드', abbr: 'R2_EX_CD', after: { scope: '', orgName: '기관2' } }]);
    expect(g.f.status, JSON.stringify(g.f.body)).toBe(200);
    expect((await owner(`select scope, target_system, org_name, ver from dict.codes where id = 'C-X701'`)).rows[0]).toEqual({ scope: 'system', target_system: 'ERP', org_name: '기관2', ver: 2 });
  });

  it('[R2-01] 이름만 바꾸는 변경(요청 약어 ≠ 사전 약어) → 저장 약어는 사전 원본 그대로 · 이름은 다듬은 최종 값', async () => {
    await owner(`insert into dict.words (id, src, name, abbr, chosung) values ('W-X0702', 'org', 'R2옛단어', 'R2_REAL', '')`);
    const { id, f } = await flow([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0702', itemVer: 1, name: 'R2옛단어', abbr: 'R2BAD', after: { name: ' R2새단어　' } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select name, abbr, ver from dict.words where id = 'W-X0702'`)).rows[0]).toEqual({ name: 'R2새단어', abbr: 'R2_REAL', ver: 2 }); // 원본이 이미 어긴 약어 규칙은 이 변경 탓이 아니다(TP2203b-02)
    expect((await itemsOf(id))[0]!.after).toMatchObject({ name: 'R2새단어', abbr: 'R2_REAL' });
  });

  /* ---------- T-P2-203b — 반영 직전 재검사에 신청 검사 포트(rules checkItem) 연결(F-378 · D-036) · F-383 · D-039 ---------- */
  const lastHist = async (id: string) => (await pg.db.select({ act: H.act, step: H.step, who: H.who }).from(H).where(eq(H.docId, id)).orderBy(H.id)).at(-1);

  it('[F-378][D-036] 신청 뒤 검수 기준이 바뀌면(금칙어 추가) 최종 승인 반영 재검사에서 막는다 — recheck_fail · 사전 행 그대로 · 문서 이력', async () => {
    const id = await approved([word('금칙후보', 'FBC')]);
    await owner(`update dict.words set forbidden = array_append(forbidden, '금칙후보') where id = 'W-X0001'`);
    try {
      const r = await act('town', id, 2);
      expect(r.status, JSON.stringify(r.body)).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: 'w-금칙후보', message: "금칙어 — '고객'을(를) 쓰세요" }] } });
      expect((await owner(`select count(*)::int as n from dict.words where name = '금칙후보'`)).rows[0]).toEqual({ n: 0 });
      expect(await docRow(id)).toMatchObject({ step: 'final', rev: 2 });
      expect(await resOf(id)).toEqual(['w-금칙후보']);
      expect(await lastHist(id)).toEqual({ act: 'recheck_fail', step: 'final', who: 'town' });
      expect(await auditOf(id)).toEqual([]);
    } finally {
      await owner(`update dict.words set forbidden = array_remove(forbidden, '금칙후보') where id = 'W-X0001'`);
    }
  });

  it('[F-378][D-036] 결재 단계까지 온 공통 표준 항목 변경 → 반영 재검사에서 막는다(F-365 반영 쪽)', async () => {
    await orgWord('W-X0801', '공통될단어');
    const id = await approved([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X0801', itemVer: 1, name: '공통될단어', abbr: 'WX0801', after: { eng: 'Common' } }]);
    await owner(`insert into dict.common_editions (ver, round, base_date, words, terms, entity_terms, domains, codes, source_hash) values ('T203B', 1, '2026-01-01', 1, 0, 0, 0, 0, 'x') on conflict do nothing`);
    await owner(`update dict.words set src = 'common', edition_ver = 'T203B' where id = 'W-X0801'`);
    const r = await act('town', id, 2);
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({ detail: { recheck: [{ key: 'c', message: '공통 표준은 기관에서 바꿀 수 없음(공통표준 새 판은 공통표준 관리에서 신청)' }] } });
    expect((await owner(`select eng, ver from dict.words where id = 'W-X0801'`)).rows[0]).toEqual({ eng: '', ver: 1 });
    expect(await lastHist(id)).toEqual({ act: 'recheck_fail', step: 'final', who: 'town' });
  });

  it('[F-383] 대상 시스템이 빈 문자열인 시스템 코드를 범위만 common으로 → 500 아님 · 반영 · 대상 시스템 null', async () => {
    await owner(`insert into dict.codes (id, src, name, abbr, chosung, scope, target_system) values ('C-X801', 'org', '빈대상코드', 'EMPTY_SYS_CD', '', 'system', '')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, status) values ('C-X801', '1', '하나', 1, 'active')`);
    const { f } = await flow([{ key: 'c', kind: 'code', op: 'change', itemId: 'C-X801', itemVer: 1, name: '빈대상코드', abbr: 'EMPTY_SYS_CD', after: { scope: 'common' } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select scope, target_system, ver from dict.codes where id = 'C-X801'`)).rows[0]).toEqual({ scope: 'common', target_system: null, ver: 2 });
  });

  it('[F-378] 막음 없는 일반 반영(신규 단어 · 이름만 바꾼 변경)은 그대로 반영된다(회귀)', async () => {
    await orgWord('W-X0802', '바뀔단어');
    const { id, f } = await flow([word('일반반영', 'GENAP'), { key: 'c', kind: 'word', op: 'change', itemId: 'W-X0802', itemVer: 1, name: '바뀔단어', abbr: 'REQAB', after: { name: '바뀐단어' } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect(await docRow(id)).toMatchObject({ step: 'done' });
    expect((await owner(`select count(*)::int as n from dict.words where name = '일반반영' and status = 'active'`)).rows[0]).toEqual({ n: 1 });
    expect((await owner(`select name, abbr, ver from dict.words where id = 'W-X0802'`)).rows[0]).toEqual({ name: '바뀐단어', abbr: 'WX0802', ver: 2 });
  });

  it('[D-039] 신청 값 형식이 틀리면(문자열 synonyms) 신청 때 400 — 문서 · 예약이 생기지 않는다', async () => {
    const before = (await owner(`select (select count(*)::int from appr.documents) as d, (select count(*)::int from dict.item_reservations) as r`)).rows[0];
    const r = await req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket: 'b-d039', title: '형식 틀림 신청', why: '시험', items: [word('형식틀림', 'BAD_FMT', { after: { synonyms: '문자열' } })] } });
    expect(r.status, JSON.stringify(r.body)).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items[0].after.synonyms', message: '신청 값 형식이 맞지 않습니다 — synonyms' });
    expect((await owner(`select (select count(*)::int from appr.documents) as d, (select count(*)::int from dict.item_reservations) as r`)).rows[0]).toEqual(before);
  });

  /* ---------- T-P2-203b 수정 1 — 바뀐 칸 기준(TP2203b-02) · 동명 변경 잠금(TP2203b-03) ---------- */

  it('[TP2203b-02] 기준에 안 맞는 기존 약어를 둔 채 설명만 바꾸면 신청 · 반영 모두 통과', async () => {
    await owner(`insert into dict.words (id, src, name, abbr, chosung) values ('W-X1001', 'org', '설명만단어', 'BAD_D1', '')`);
    const { f } = await flow([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X1001', itemVer: 1, name: '설명만단어', abbr: 'BAD_D1', after: { description: '새 설명' } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select abbr, description, ver from dict.words where id = 'W-X1001'`)).rows[0]).toEqual({ abbr: 'BAD_D1', description: '새 설명', ver: 2 });
  });

  it('[TP2203b-02] 이름을 기준 밖(전각)으로 바꾸면 신청 검사가 막는다', async () => {
    await orgWord('W-X1002', '기준밖단어');
    const r = await req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket: 'b-tp2203b-02', title: '기준 밖 이름', why: '시험', items: [{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X1002', itemVer: 1, name: '기준밖단어', abbr: 'WX1002', after: { name: 'Ｒ２밖' } }] } });
    expect(r.status, JSON.stringify(r.body)).toBe(400);
    expect(JSON.stringify(r.body)).toContain('단어명에 허용되지 않은 문자');
  });

  it('[TP2203b-02] 용어 설명만 바꾸면(도메인 그대로) 도메인 누락으로 막지 않고 도메인도 그대로', async () => {
    await owner(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-X01001', 'org', '고객구분', 'CUST_GB', '', 'D-X002', '{W-X0001}')`);
    const { f } = await flow([{ key: 't', kind: 'term', op: 'change', itemId: 'T-X01001', itemVer: 1, name: '고객구분', abbr: 'CUST_GB', after: { description: '고객 구분 값' } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select domain_id, description, ver from dict.terms where id = 'T-X01001'`)).rows[0]).toEqual({ domain_id: 'D-X002', description: '고객 구분 값', ver: 2 });
  });

  it('[TP2203b-03] 서로 다른 약어의 동명 변경 2건 동시 최종 승인 → 같은 이름 키에서 차례로 · 1건만 반영', async () => {
    await orgWord('W-X1003', '동명가');
    await orgWord('W-X1004', '동명나');
    const a = await approved([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X1003', itemVer: 1, name: '동명가', abbr: 'WX1003', after: { name: '동명새' } }]);
    const b = await approved([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X1004', itemVer: 1, name: '동명나', abbr: 'WX1004', after: { name: '동명임시' } }]);
    await patchItem(b, 'c', `after = after || '{"name": "동명새"}'::jsonb`);
    const rs = await whileAdvisory('dict.final:word:name:동명새', [() => act('town', a, 2), () => act('town', b, 2)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await owner(`select count(*)::int as n from dict.words where name = '동명새' and status = 'active'`)).rows[0]).toEqual({ n: 1 });
  });

  /* ---------- T-P2-203b 수정 2 — 재리뷰 1 회귀 ---------- */
  const submitRaw = (basket: string, items: unknown[]) => req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket, title: basket, why: '시험', items } });

  it('[TP2203b-R1-01] 이미 동명이 있는 단어를 또 다른 동명으로 바꾸는 신청 → 400(새 이름 충돌)', async () => {
    await owner(`insert into dict.words (id, src, name, abbr, chosung) values ('W-X1101', 'org', '겹친옛이름', 'DUPA', ''), ('W-X1102', 'org', '겹친옛이름', 'DUPB', ''), ('W-X1103', 'org', '겹친새이름', 'DUPC', '')`);
    const r = await submitRaw('b-r1-01', [{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X1101', itemVer: 1, name: '겹친옛이름', abbr: 'DUPA', after: { name: '겹친새이름' } }]);
    expect(r.status, JSON.stringify(r.body)).toBe(400);
    expect(JSON.stringify(r.body)).toContain('같은 이름이 사전에 있음(W-X1103)');
  });

  it('[TP2203b-R1-02] 활성 코드값이 있는 코드를 빈 코드값 목록으로 바꾸는 신청 → 400 · 코드값 그대로', async () => {
    await owner(`insert into dict.codes (id, src, name, abbr, chosung) values ('C-X1101', 'org', '값있는코드', 'HAS_VAL_CD', '')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, status) values ('C-X1101', '1', '하나', 1, 'active')`);
    const r = await submitRaw('b-r1-02', [{ key: 'c', kind: 'code', op: 'change', itemId: 'C-X1101', itemVer: 1, name: '값있는코드', abbr: 'HAS_VAL_CD', after: { values: [] } }]);
    expect(r.status, JSON.stringify(r.body)).toBe(400);
    expect(JSON.stringify(r.body)).toContain('코드값이 없음');
    expect((await owner(`select count(*)::int as n from dict.code_values where code_id = 'C-X1101' and status = 'active'`)).rows[0]).toEqual({ n: 1 });
  });

  it('[TP2203b-R1-03] 기존 system 코드: 빈 scope + targetSystem null 신청은 400(반영과 같은 판정) · 빈 scope만 바꾸는 신청은 201 → 최종 승인 200', async () => {
    await owner(`insert into dict.codes (id, src, name, abbr, chosung, scope, target_system) values ('C-X1102', 'org', '범위비움코드', 'SCP_EMPTY_CD', '', 'system', 'ERP')`);
    await owner(`insert into dict.code_values (code_id, value, meaning, sort, status) values ('C-X1102', '1', '하나', 1, 'active')`);
    const bad = await submitRaw('b-r1-03', [{ key: 'c', kind: 'code', op: 'change', itemId: 'C-X1102', itemVer: 1, name: '범위비움코드', abbr: 'SCP_EMPTY_CD', after: { scope: '', targetSystem: null } }]);
    expect(bad.status, JSON.stringify(bad.body)).toBe(400);
    expect(JSON.stringify(bad.body)).toContain('시스템 코드인데 대상 시스템이 없음');
    const { f } = await flow([{ key: 'c', kind: 'code', op: 'change', itemId: 'C-X1102', itemVer: 1, name: '범위비움코드', abbr: 'SCP_EMPTY_CD', after: { scope: '', orgName: '기관3' } }]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select scope, target_system, org_name from dict.codes where id = 'C-X1102'`)).rows[0]).toEqual({ scope: 'system', target_system: 'ERP', org_name: '기관3' });
  });

  it('[ST-R10] T-P3-804 — 도메인 보안 값: 새 칸(구분 · 근거)을 옛 칸과 같이 저장 · 구분만 바꾸면 암호화 유지 · 옛 칸만 보내는 옛 화면도 그대로 · 상세 응답', async () => {
    const sec = async (name: string) => (await owner(`select personal, protect_level, encrypted, encrypt_method, privacy_kind, privacy_basis from dict.domains where name = $1`, [name])).rows[0] as J;
    const add = await flow([
      { key: 'n', kind: 'domain', op: 'add', name: '시험C81', abbr: '', after: { dataType: 'CHAR', length: 81, privacyKind: 'unique', encrypted: true, encryptMethod: '양방향(ARIA)', privacyBasis: '개인정보 보호법 제24조' } },
      { key: 'o', kind: 'domain', op: 'add', name: '시험C82', abbr: '', after: { dataType: 'CHAR', length: 82, personal: true, encrypted: true, encryptMethod: '단방향' } },
    ]);
    expect(add.f.status, JSON.stringify(add.f.body)).toBe(200);
    expect(await sec('시험C81')).toEqual({ personal: true, protect_level: null, encrypted: true, encrypt_method: '양방향(ARIA)', privacy_kind: 'unique', privacy_basis: '개인정보 보호법 제24조' });
    expect(await sec('시험C82')).toMatchObject({ personal: true, encrypted: true, encrypt_method: '단방향', privacy_kind: 'general' });
    const id = (await owner(`select id from dict.domains where name = '시험C81'`)).rows[0]!.id as string;
    expect((await req('GET', `/dictionary/domain/${id}`, { who: 'tmod' })).body).toMatchObject({ domain: { security: { personal: true, encrypted: true, privacyKind: 'unique', privacyBasis: '개인정보 보호법 제24조' } } });
    const chg = (ver: number, after: J) => flow([{ key: 'c', kind: 'domain', op: 'change', itemId: id, itemVer: ver, name: '시험C81', abbr: '', after }]);
    expect((await chg(1, { privacyKind: 'sensitive' })).f.status).toBe(200);
    expect(await sec('시험C81')).toMatchObject({ privacy_kind: 'sensitive', encrypted: true, encrypt_method: '양방향(ARIA)' });
    // 옛 화면이 개인정보를 켠 채 다시 저장 — 민감은 남는다
    const old = await chg(2, { personal: true, encrypted: false, encryptMethod: null });
    expect(old.f.status).toBe(200);
    expect(await sec('시험C81')).toMatchObject({ privacy_kind: 'sensitive', encrypted: false, encrypt_method: null });
    expect((await chg(3, { privacyKind: 'none', privacyBasis: '' })).f.status).toBe(200);
    expect(await sec('시험C81')).toMatchObject({ personal: false, privacy_kind: 'none', privacy_basis: null });
    // 변경에서 방법을 생략하면 지금 방법 그대로(기본 방법으로 덮지 않는다)
    const id2 = (await owner(`select id from dict.domains where name = '시험C82'`)).rows[0]!.id as string;
    const keep = await flow([{ key: 'k', kind: 'domain', op: 'change', itemId: id2, itemVer: 1, name: '시험C82', abbr: '', after: { privacyKind: 'unique', encrypted: true } }]);
    expect(keep.f.status, JSON.stringify(keep.f.body)).toBe(200);
    expect(await sec('시험C82')).toMatchObject({ privacy_kind: 'unique', encrypted: true, encrypt_method: '단방향' });
    // 신청 시점 경고 — 고유식별 · 민감인데 암호화 없음(기준 없으면 경고 — 신청은 된다)
    const warned = (await itemsOf(old.id))[0]!.after as J;
    expect(JSON.stringify(warned.warnAtSubmit)).toContain('민감정보인데 암호화가 없음');
    const bad = await submitRaw('b-804', [{ key: 'x', kind: 'domain', op: 'add', name: '시험C83', abbr: '', after: { dataType: 'CHAR', length: 83, privacyKind: 'unique', personal: false } }]);
    expect([bad.status, bad.body.field]).toEqual([400, 'items[0].after.privacyKind']);
  });

  it('[F-693 · F-801 · F-952 · F-398][T-P3-008] 적용 범위(단어 · 도메인) · 도메인 그룹 · 분류 반영 — 신청 검사와 같은 최종값(finalDictScope)으로 쓴다', async () => {
    await orgWord('W-X1201', '범위단어');
    const { f } = await flow([
      { key: 'w', kind: 'word', op: 'add', name: '전용말', abbr: 'SYSWD', after: { scope: 'system', targetSystem: 'ERP' } },
      { key: 'c', kind: 'word', op: 'change', itemId: 'W-X1201', itemVer: 1, name: '범위단어', abbr: 'WX1201', after: { scope: 'system', targetSystem: ' ERP ' } },
      { key: 'd', kind: 'domain', op: 'add', name: '시험C5', abbr: '', after: { dataType: 'CHAR', length: 5, groupId: 'G-X1', classId: 'DC-X2' } },
    ]);
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    expect((await owner(`select scope, target_system from dict.words where name = '전용말'`)).rows[0]).toEqual({ scope: 'system', target_system: 'ERP' });
    expect((await owner(`select scope, target_system from dict.words where id = 'W-X1201'`)).rows[0]).toEqual({ scope: 'system', target_system: 'ERP' });
    expect((await owner(`select group_id, class_id, scope from dict.domains where name = '시험C5'`)).rows[0]).toEqual({ group_id: 'G-X1', class_id: 'DC-X2', scope: 'common' });
    // common으로 바꾸며 대상 생략 → 대상 없음(F-952 — 옛 코드 판정은 원본 대상을 남겼다)
    const g = await flow([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-X1201', itemVer: 2, name: '범위단어', abbr: 'WX1201', after: { scope: 'common' } }]);
    expect(g.f.status, JSON.stringify(g.f.body)).toBe(200);
    expect((await owner(`select scope, target_system from dict.words where id = 'W-X1201'`)).rows[0]).toEqual({ scope: 'common', target_system: null });
    // 상세에도 적용 범위(다섯 종류)
    const det = await req('GET', '/dictionary/word/W-X1201', { who: 'tmod' });
    expect(det.body).toMatchObject({ scope: 'common', targetSystem: null });
  });
});
