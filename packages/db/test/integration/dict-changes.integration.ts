import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { listDictChanges, DICT_DIRECT_KEY_PREFIX_DB } from '../../src/dict-changes.js';
import { docHistory, docItems, documents, users } from '../../src/schema.js';
import type { Pool } from 'pg';
import { parseDictChangeQuery } from '@neodb/rules';
import { ensureArea, insertSnapshot } from './snapshot-fixture.js';

// T-P2-201b 사전 변경 내역(SC-16) 조회 도우미 — 원천 appr.doc_items(applied) + appr.documents(done) 실제 DB 시험(앱 계정으로 읽기).
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

const T = (s: string) => new Date(s);
describe('listDictChanges — 변경 내역 목록(0000 ~ 현재 마이그레이션, 새 표 없음)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    ro = createDb(pg.uri('neodb_ro'), 1);
    const db = app.db;
    await db.insert(users).values([
      { id: 'tmod', name: '김모델', mail: 'tmod@example.test' },
      { id: 'tda', name: '이데이터', mail: 'tda@example.test' },
      { id: 'town', name: '박책임', mail: 'town@example.test' },
    ]);
    const snap = await insertSnapshot(app.pool, { areaId: await ensureArea(app.pool) }); // 0009: 모델 문서는 제출 사본 필수
    // 1) 결재를 거친 신청 — 단어 추가 · 단어 미사용(DA 승인 → 최종 승인), 반려된 항목 하나
    await db.insert(documents).values([
      { id: 'REQ-1', type: 'dict', line: ['da', 'final'], req: 'tmod', key: 'dict:b1', why: '신규 단어', step: 'done', doneAt: T('2026-12-05T02:00:00Z') },
      { id: 'REQ-2', type: 'dict', line: ['da', 'final'], req: 'tmod', key: 'dict:b2', why: '통합', step: 'done', doneAt: T('2026-10-02T05:20:00Z') },
      { id: 'REQ-3', type: 'dict', line: ['da', 'final'], req: 'tmod', key: 'dict:b3', why: '진행 중', step: 'final' },
      { id: 'REQ-4', type: 'dict', line: ['da', 'final'], req: 'tmod', key: 'dict:b4', why: '반려됨', step: 'rejected', doneAt: T('2026-12-06T00:00:00Z') },
      { id: 'DIR-1', type: 'dict', line: ['da'], req: 'tda', key: `${DICT_DIRECT_KEY_PREFIX_DB}r1`, why: '오타 보완', step: 'done', doneAt: T('2026-12-06T01:00:00Z') },
      { id: 'M-1', type: 'model', line: ['da'], req: 'tmod', key: 'model:A', why: '모델', step: 'done', systemCode: 'S1', area: 'A', doneAt: T('2026-12-06T02:00:00Z'), snapshotId: snap.id, snapshotHash: snap.hash },
    ]);
    await db.insert(docItems).values([
      { docId: 'REQ-1', key: 'i1', seq: 1, kind: 'word', op: 'add', name: '산출물', abbr: 'OTPT', status: 'applied', after: { id: 'W-100', ver: 1, name: '산출물', abbr: 'OTPT' } },
      { docId: 'REQ-1', key: 'i2', seq: 2, kind: 'term', op: 'add', name: '산출물번호', abbr: 'OTPT_NO', status: 'rejected', rejectWhy: '도메인 확인' },
      { docId: 'REQ-1', key: 'i3', seq: 3, kind: 'word', op: 'add', name: '예치', abbr: 'DPS', status: 'applied', after: { id: 'W-101', ver: 1, name: '예치', abbr: 'DPS' } },
      {
        docId: 'REQ-2', key: 'i1', seq: 1, kind: 'word', op: 'retire', itemId: 'W-7', itemVer: 1, name: '산출서', abbr: 'CALC', status: 'applied',
        before: { id: 'W-7', ver: 1, name: '산출서', status: 'active' }, after: { id: 'W-7', ver: 2, name: '산출서', status: 'retired' },
      },
      { docId: 'REQ-3', key: 'i1', seq: 1, kind: 'word', op: 'add', name: '진행어', abbr: 'PRG', status: 'pending' },
      { docId: 'REQ-4', key: 'i1', seq: 1, kind: 'word', op: 'add', name: '반려어', abbr: 'RJT', status: 'pending' },
      {
        docId: 'DIR-1', key: 'i1', seq: 1, kind: 'word', op: 'change', itemId: 'W-1', itemVer: 3, name: '고객', abbr: 'CUST', status: 'applied',
        before: { id: 'W-1', ver: 3, eng: 'custmer' }, after: { id: 'W-1', ver: 4, eng: 'customer' },
      },
    ]);
    await db.insert(docHistory).values([
      { docId: 'REQ-1', step: 'da', act: 'submit', who: 'tmod', at: T('2026-12-04T00:00:00Z') },
      { docId: 'REQ-1', step: 'da', act: 'approve', who: 'tda', at: T('2026-12-04T01:00:00Z') },
      { docId: 'REQ-1', step: 'final', act: 'approve', who: 'town', at: T('2026-12-05T02:00:00Z') },
      { docId: 'REQ-2', step: 'da', act: 'approve', who: 'tda', at: T('2026-10-02T05:20:00Z') },
      { docId: 'DIR-1', step: 'da', act: 'submit', who: 'tda', at: T('2026-12-06T01:00:00Z') },
      { docId: 'DIR-1', step: 'da', act: 'approve', who: 'tda', self: true, why: '오타 보완', at: T('2026-12-06T01:00:00Z') },
    ]);
  });
  afterAll(async () => {
    for (const c of [owner, app, ro]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('반영된 사전 항목만(끝난 사전 문서 · applied) — 최근 순 · 같은 문서는 반영 순서 거꾸로', async () => {
    const r = await listDictChanges(app.db, { words: [], act: 'all', since: null, offset: 0, limit: 50 });
    expect(r.items.map((x) => `${x.docId}/${x.item}`)).toEqual(['DIR-1/고객', 'REQ-1/예치', 'REQ-1/산출물', 'REQ-2/산출서']);
    expect(r.total).toBe(4);
    expect(r.base).toBe(4);
  });

  it('행 모양 — 항목 ID(추가는 after.id) · 버전 · 반영 구분 · 전후 값(칸별 전후는 API가 @neodb/rules dictChangeFields로) · 신청자 · 처리자(마지막 승인) 이름', async () => {
    const r = await listDictChanges(app.db, { words: [], act: 'all', since: null, offset: 0, limit: 50 });
    const by = Object.fromEntries(r.items.map((x) => [`${x.docId}/${x.item}`, x]));
    expect(by['REQ-1/산출물']).toMatchObject({ itemId: 'W-100', kind: 'word', act: 'add', ver: 1, origin: 'approved', before: null, req: 'tmod', reqName: '김모델', by: 'town', byName: '박책임', pub: null });
    expect(by['REQ-1/산출물']!.at).toBe('2026-12-05T02:00:00.000Z');
    expect(by['REQ-2/산출서']).toMatchObject({ itemId: 'W-7', act: 'retire', ver: 2, by: 'tda', byName: '이데이터', before: { id: 'W-7', ver: 1, name: '산출서', status: 'active' }, after: { id: 'W-7', ver: 2, name: '산출서', status: 'retired' } });
    expect(by['DIR-1/고객']).toMatchObject({ itemId: 'W-1', act: 'change', ver: 4, origin: 'direct', by: 'tda', before: { id: 'W-1', ver: 3, eng: 'custmer' }, after: { id: 'W-1', ver: 4, eng: 'customer' } });
  });

  it('기간(since) — total은 필터 뒤, base는 기간만 적용한 건수', async () => {
    const r = await listDictChanges(app.db, { words: [], act: 'add', since: T('2026-11-07T15:00:00Z'), offset: 0, limit: 50 });
    expect(r.items.map((x) => x.item)).toEqual(['예치', '산출물']);
    expect(r.total).toBe(2);
    expect(r.base).toBe(3);
  });

  it('종류 필터 — retire · change · publish(공표 기록 P3 전까지 빈 목록)', async () => {
    const q = (act: 'retire' | 'change' | 'publish') => listDictChanges(app.db, { words: [], act, since: null, offset: 0, limit: 50 });
    expect((await q('retire')).items.map((x) => x.item)).toEqual(['산출서']);
    expect((await q('change')).items.map((x) => x.item)).toEqual(['고객']);
    const p = await q('publish');
    expect(p.items).toEqual([]);
    expect(p.total).toBe(0);
    expect(p.base).toBe(4);
  });

  it('검색 — 항목 이름 · 항목 ID · 신청번호 · 처리자 ID · 처리자 이름(부분 일치 · 대소문자 무시 · LIKE 기호는 글자로)', async () => {
    const q = async (s: string) => (await listDictChanges(app.db, { words: s.toLowerCase().split(' ').filter(Boolean), act: 'all', since: null, offset: 0, limit: 50 })).items.map((x) => x.item);
    expect(await q('산출')).toEqual(['산출물', '산출서']);
    expect(await q('w-10')).toEqual(['예치', '산출물']);
    expect(await q('req-2')).toEqual(['산출서']);
    expect(await q('TOWN')).toEqual(['예치', '산출물']);
    expect(await q('이데이터')).toEqual(['고객', '산출서']);
    expect(await q('%')).toEqual([]);
    expect(await q('_')).toEqual([]);
  });

  it('[TP2201b-03] 낱말별 AND — 두 낱말이 서로 다른 칸(이름 · 처리자 이름)에 있으면 일치, 한 낱말이 어디에도 없으면 빠짐', async () => {
    const q = async (...w: string[]) => (await listDictChanges(app.db, { words: w, act: 'all', since: null, offset: 0, limit: 50 })).items.map((x) => x.item);
    expect(await q('산출', '박책임')).toEqual(['산출물']);
    expect(await q('산출', '이데이터')).toEqual(['산출서']);
    expect(await q('산출', '없는낱말')).toEqual([]);
    expect(await q('otpt', 'req-1')).toEqual(['산출물']); // 영문약어 · 신청번호, 대소문자 무시
  });

  it('[TP2201b-R1-01] 비교 칸도 검색어와 같은 정규화 — 전각으로 저장된 처리자 이름 · 표시 이름을 전각 입력 · 반각 입력 둘 다로 찾는다', async () => {
    const db = app.db;
    const FW = (s: string) => [...s].map((c) => (c === ' ' ? String.fromCharCode(0x3000) : String.fromCharCode(c.charCodeAt(0) + 0xfee0))).join('');
    await db.insert(users).values({ id: 'tfw', name: FW('ABC Kim'), mail: 'tfw@example.test' });
    await db.insert(documents).values({ id: 'REQ-6', type: 'dict', line: ['da'], req: 'tmod', key: 'dict:b6', why: '전각', step: 'done', doneAt: T('2025-02-01T00:00:00Z') });
    await db.insert(docItems).values({ docId: 'REQ-6', key: 'i1', seq: 1, kind: 'word', op: 'add', name: FW('XYZ'), abbr: 'XYZ', status: 'applied', after: { id: 'W-60', ver: 1, name: `${FW('Data')}단어` } });
    await db.insert(docHistory).values({ docId: 'REQ-6', step: 'da', act: 'approve', who: 'tfw', at: T('2025-02-01T00:00:00Z') });
    const q = async (raw: string) => {
      const p = parseDictChangeQuery({ q: raw, per: 'all' });
      if (!p.ok) throw new Error(p.reason);
      return (await listDictChanges(db, { words: p.words, act: 'all', since: null, offset: 0, limit: 50 })).items.map((x) => x.docId);
    };
    try {
      expect(await q(FW('ABC'))).toEqual(['REQ-6']); // 전각 입력
      expect(await q('abc')).toEqual(['REQ-6']); // 반각 입력 · 대소문자
      expect(await q('abckim')).toEqual(['REQ-6']); // 전각 공백도 정규화한 뒤 공백 지운 값
      expect(await q('data단어')).toEqual(['REQ-6']); // 전각으로 저장된 표시 이름(반영 뒤)
      expect(await q(FW('xyz'))).toEqual(['REQ-6']); // 신청 때 이름
    } finally {
      await db.delete(docHistory).where(eq(docHistory.docId, 'REQ-6'));
      await db.delete(docItems).where(eq(docItems.docId, 'REQ-6'));
      await db.delete(documents).where(eq(documents.id, 'REQ-6'));
    }
  });

  it('[TP2201b-03] 이름이 바뀐 행은 새 이름(반영 뒤 표시 이름)으로도 찾는다 · 옛 이름 · 붙여 쓴 낱말도', async () => {
    const db = app.db;
    await db.insert(documents).values({ id: 'REQ-5', type: 'dict', line: ['da'], req: 'tmod', key: 'dict:b5', why: '이름 정정', step: 'done', doneAt: T('2025-01-01T00:00:00Z') });
    await db.insert(docItems).values({
      docId: 'REQ-5', key: 'i1', seq: 1, kind: 'term', op: 'change', itemId: 'T-9', itemVer: 1, name: '고객 주소', abbr: 'CUST_ADDR', status: 'applied',
      before: { id: 'T-9', ver: 1, name: '고객 주소' }, after: { id: 'T-9', ver: 2, name: '고객거주지주소', abbr: 'CUST_RSDNC_ADDR' },
    });
    const q = async (...w: string[]) => (await listDictChanges(db, { words: w, act: 'all', since: null, offset: 0, limit: 50 })).items.map((x) => x.item);
    expect(await q('거주지')).toEqual(['고객거주지주소']);
    expect(await q('rsdnc')).toEqual(['고객거주지주소']);
    expect(await q('고객주소')).toEqual(['고객거주지주소']); // 옛 이름 '고객 주소'의 공백을 지운 값
    expect(await q('거주', '지주소')).toEqual(['고객거주지주소']); // 붙여 쓴 '거주지주소'
    await db.delete(docItems).where(eq(docItems.docId, 'REQ-5'));
    await db.delete(documents).where(eq(documents.id, 'REQ-5'));
  });

  it('[F-371] 붙여 찾기의 공백은 목업(JS \\s)과 같은 글자 — NBSP(U+00A0) · BOM이 든 이름도 공백을 지운 값으로 찾는다', async () => {
    const db = app.db;
    await db.insert(documents).values({ id: 'REQ-7', type: 'dict', line: ['da'], req: 'tmod', key: 'dict:b7', why: 'NBSP', step: 'done', doneAt: T('2025-03-01T00:00:00Z') });
    await db.insert(docItems).values({ docId: 'REQ-7', key: 'i1', seq: 1, kind: 'word', op: 'add', name: `가나\u00a0다라\ufeff마바`, abbr: 'GNDR', status: 'applied', after: { id: 'W-70', ver: 1 } });
    try {
      const q = async (...w: string[]) => (await listDictChanges(db, { words: w, act: 'all', since: null, offset: 0, limit: 50 })).items.map((x) => x.docId);
      expect(await q('가나다라마바')).toEqual(['REQ-7']);
      expect(await q('나다')).toEqual(['REQ-7']);
    } finally {
      await db.delete(docItems).where(eq(docItems.docId, 'REQ-7'));
      await db.delete(documents).where(eq(documents.id, 'REQ-7'));
    }
  });

  it('쪽 — offset · limit, total은 전체', async () => {
    const r = await listDictChanges(app.db, { words: [], act: 'all', since: null, offset: 1, limit: 2 });
    expect(r.items.map((x) => x.item)).toEqual(['예치', '산출물']);
    expect(r.total).toBe(4);
  });

  it('읽기 전용 계정(neodb_ro)도 읽을 수 있다(조회만 — 새 권한 없음)', async () => {
    const r = await listDictChanges(ro.db, { words: [], act: 'all', since: null, offset: 0, limit: 1 });
    expect(r.total).toBe(4);
  });
});
