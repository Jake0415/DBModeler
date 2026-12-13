import 'reflect-metadata';
import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';
import { DictService } from '../../src/dict/dict.service.js';

/*
 * T-P3-056 통합 — 사전 항목 한 버전 엑셀(GET /dictionary/{kind}/{id}/versions/{ver}/xlsx, BH-dictionary-086 · F-1235):
 * 그 버전의 반영 값 · 파일 이름 ‘{이름}_V{버전}.xlsx’ · 권한(상세와 같은 404 — 없는 항목 · 남의 시스템 전용 코드 · 기록 없는 버전) · 내려받기 감사.
 */
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  vda: { roles: ['da'], systems: ['ERP'] },
  vown: { roles: ['owner'], systems: ['ERP'] }, // 정책 느슨해짐 확인(T-P4-102 — 사전 최종 승인 끄기는 기관 담당자 확인 뒤 적용)
  vmod: { roles: ['modeler'], systems: ['ERP'] },
  vout: { roles: ['modeler'], systems: [] }, // 외주(담당 시스템만 본다) · 담당 없음 — ERP 전용 코드를 못 본다
};
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** xlsx(zip) 안 파일 하나를 글자로 — 쓰는 쪽(xlsx-write)은 deflate 또는 저장만 쓴다 */
function zipText(buf: Buffer, name: string): string {
  for (let o = 0; o + 30 <= buf.length && buf.readUInt32LE(o) === 0x04034b50;) {
    const method = buf.readUInt16LE(o + 8), size = buf.readUInt32LE(o + 18), nl = buf.readUInt16LE(o + 26), xl = buf.readUInt16LE(o + 28);
    const n = buf.subarray(o + 30, o + 30 + nl).toString('utf8'), at = o + 30 + nl + xl, data = buf.subarray(at, at + size);
    if (n === name) return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    o = at + size;
  }
  throw new Error(`zip에 ${name}이 없다`);
}
/** 시트의 글자 셀을 줄마다 */
const sheetRows = (xml: string): string[][] =>
  [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/g)].map((r) => [...r[1]!.matchAll(/<t[^>]*>(.*?)<\/t>|<v>(.*?)<\/v>/g)].map((c) => c[1] ?? c[2]!));

describe('통합: 사전 항목 한 버전 엑셀(T-P3-056)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, o: { who?: string; body?: unknown; ifMatch?: number } = {}) {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && (url === '/approvals' || url.startsWith('/systems'))) headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = {}; }
    return { status: res.statusCode, body, headers: res.headers as Record<string, string>, raw: res.body, buf: res.rawPayload };
  }
  async function approved(items: unknown[]): Promise<string> {
    const r = await req('POST', '/approvals', { who: 'vmod', body: { type: 'dict', basket: `p3056-${++seq}`, title: `신청 ${seq}`, why: '버전 엑셀 시험', items } });
    expect(r.status, r.raw).toBe(201);
    const id = String(r.body.id);
    const d = await req('GET', `/approvals/${id}`, { who: 'vda' });
    const a = await req('POST', `/approvals/${id}/approve`, { who: 'vda', ifMatch: Number(d.body.rev), body: {} });
    expect([a.status, a.body.step], a.raw).toEqual([200, 'done']);
    return id;
  }
  const xlsx = (who: string, kind: string, id: string, ver: number | string) => req('GET', `/dictionary/${kind}/${encodeURIComponent(id)}/versions/${ver}/xlsx`, { who });

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'vadm', roles: ['admin'] });
    ck.vadm = (await api.login('vadm', PW)).cookie!;
    const s = await req('POST', '/systems', { who: 'vadm', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(s.status, s.raw).toBe(201);
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
      if (id === 'vout') await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, id));
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    // 사전 결재는 DA 한 번에 끝나게(최종 결재 없음)
    const p = (await req('GET', '/approval-policy', { who: 'vadm' })).body as { ver: number; finalDict: boolean; selfAppr: boolean };
    if (p.finalDict) {
      const r = await req('PUT', '/approval-policy', { who: 'vadm', ifMatch: p.ver, body: { finalDict: false, selfAppr: p.selfAppr, why: '시험 정책' } });
      expect(r.status, r.raw).toBe(200);
      const c = await req('POST', `/admin-requests/${(r.body.adminRequest as { id: string }).id}/confirm`, { who: 'vown', ifMatch: 1 });
      expect(c.status, c.raw).toBe(200);
      expect(((await req('GET', '/approval-policy', { who: 'vadm' })).body as { finalDict: boolean }).finalDict).toBe(false);
    }
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  it('[BH-dictionary-086] 버전마다 그 버전의 값 — 파일 이름 {이름}_V{버전}.xlsx · 머리 · 칸 · 값, 내려받기 감사', async () => {
    const doc1 = await approved([{ key: 'w', kind: 'word', op: 'add', name: '버전엑셀', abbr: 'VXL', after: { eng: 'Version Excel', description: '처음 설명' } }]);
    const hist = async () => {
      const r = await req('GET', '/dictionary/changes?per=all&limit=200', { who: 'vmod' });
      return (r.body.items as Array<{ docId: string; itemId: string }>).find((x) => x.docId === doc1)!;
    };
    const id = (await hist()).itemId;
    await approved([{ key: 'c', kind: 'word', op: 'change', itemId: id, itemVer: 1, name: '버전엑셀', abbr: 'VXL', after: { description: '바뀐 설명' } }]);
    const detail = await req('GET', `/dictionary/word/${id}`, { who: 'vmod' });
    expect((detail.body.history as Array<{ ver: number }>).map((h) => h.ver)).toEqual([2, 1]);

    const v1 = await xlsx('vmod', 'word', id, 1);
    expect(v1.status, v1.raw).toBe(200);
    expect(v1.headers['content-type']).toContain(XLSX);
    expect(v1.headers['content-disposition']).toContain(`filename*=UTF-8''${encodeURIComponent('버전엑셀_V1.xlsx')}`);
    expect(v1.headers['cache-control']).toBe('no-store');
    const rows1 = sheetRows(zipText(v1.buf, 'xl/worksheets/sheet1.xml'));
    expect(rows1[0]).toEqual(['항목 ID', id]);
    expect(rows1).toContainEqual(['버전', 'V1']);
    expect(rows1).toContainEqual(['결재 문서', doc1]);
    expect(rows1).toContainEqual(['칸', '값']);
    expect(rows1).toContainEqual(['이름', '버전엑셀']);
    expect(rows1).toContainEqual(['설명', '처음 설명']);
    expect(rows1).toContainEqual(['영문명', 'Version Excel']);
    const rows2 = sheetRows(zipText((await xlsx('vmod', 'word', id, 2)).buf, 'xl/worksheets/sheet1.xml'));
    expect(rows2).toContainEqual(['버전', 'V2']);
    expect(rows2).toContainEqual(['설명', '바뀐 설명']);
    expect(rows2).not.toContainEqual(['설명', '처음 설명']);

    const audits = await pg.owner.pool.query<{ act: string; target: string; actor_id: string }>("select act, target, actor_id from audit.events where act = '내려받기 — 사전 항목 버전' order by id");
    expect(audits.rows.map((a) => [a.target, a.actor_id])).toEqual([[`버전엑셀(${id}) V1`, 'vmod'], [`버전엑셀(${id}) V2`, 'vmod']]);
  });

  it('[BH-dictionary-086] 상세와 같은 404 — 없는 항목 · 기록 없는 버전 · 남의 시스템 전용 코드, 형식 오류는 400', async () => {
    expect((await xlsx('vmod', 'word', 'W-NONE', 1)).status).toBe(404);
    const doc = await approved([{ key: 'w', kind: 'word', op: 'add', name: '버전없음', abbr: 'VNO', after: { eng: 'No', description: '설명' } }]);
    const r = await req('GET', '/dictionary/changes?per=all&limit=200', { who: 'vmod' });
    const id = (r.body.items as Array<{ docId: string; itemId: string }>).find((x) => x.docId === doc)!.itemId;
    expect((await xlsx('vmod', 'word', id, 1)).status).toBe(200);
    expect((await xlsx('vmod', 'word', id, 9)).body).toMatchObject({ code: 'NOT_FOUND' });
    expect(await xlsx('vmod', 'term', id, 1)).toMatchObject({ status: 404 });
    expect((await xlsx('vmod', 'nope', id, 1)).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'kind' });
    expect((await xlsx('vmod', 'word', id, 0)).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'ver' });
    expect((await xlsx('vmod', 'word', id, 'x')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'ver' });
    expect((await req('GET', `/dictionary/word/${id}/versions/1/xlsx`)).status).toBe(401);

    // ERP 전용 코드 — ERP를 보는 계정은 받고, 범위 밖 계정은 상세처럼 404
    const cdoc = await approved([{ key: 'c', kind: 'code', op: 'add', name: '버전전용코드', abbr: 'VSYS_CD', after: { ownType: 'CHAR', ownLength: 1, scope: 'system', targetSystem: 'ERP', values: [{ value: 'A', meaning: '가', sort: 1 }] } }]);
    const cr = await req('GET', '/dictionary/changes?per=all&limit=200', { who: 'vmod' });
    const cid = (cr.body.items as Array<{ docId: string; itemId: string }>).find((x) => x.docId === cdoc)!.itemId;
    expect((await req('GET', `/dictionary/code/${cid}`, { who: 'vout' })).status).toBe(404);
    expect((await xlsx('vout', 'code', cid, 1)).status).toBe(404);
    const ok = await xlsx('vmod', 'code', cid, 1);
    expect(ok.status, ok.raw).toBe(200);
    const okRows = sheetRows(zipText(ok.buf, 'xl/worksheets/sheet1.xml'));
    expect(okRows).toContainEqual(['코드값', '코드값명', '상위 코드값', '순서', '유효 시작일', '유효 종료일', '상태']);
    expect(okRows).toContainEqual(['A', '가', '1', '사용']);
  });

  it('[BH-dictionary-086] 코드값 바꿈 → 설명만 바꿈 → 사용 중지 — 버전마다 그 시점 코드값 · 유효기간 전체(TP3056-01)', async () => {
    const VH = ['코드값', '코드값명', '상위 코드값', '순서', '유효 시작일', '유효 종료일', '상태'];
    const cdoc = await approved([{ key: 'c', kind: 'code', op: 'add', name: '버전코드값', abbr: 'VVAL_CD', after: { ownType: 'CHAR', ownLength: 2, description: '처음', values: [{ value: '01', meaning: '접수', sort: 1, validFrom: '2026-01-01', validTo: '2026-06-30' }, { value: '02', meaning: '처리', sort: 2 }] } }]);
    const cr = await req('GET', '/dictionary/changes?per=all&limit=200', { who: 'vmod' });
    const cid = (cr.body.items as Array<{ docId: string; itemId: string }>).find((x) => x.docId === cdoc)!.itemId;
    await approved([{ key: 'c', kind: 'code', op: 'change', itemId: cid, itemVer: 1, name: '버전코드값', abbr: 'VVAL_CD', after: { values: [{ value: '01', meaning: '접수됨', sort: 1, validFrom: '2026-02-01', validTo: '2026-12-31' }, { value: '03', meaning: '완료', sort: 3 }] } }]);
    await approved([{ key: 'c', kind: 'code', op: 'change', itemId: cid, itemVer: 2, name: '버전코드값', abbr: 'VVAL_CD', after: { description: '설명만 바꿈' } }]);
    await approved([{ key: 'c', kind: 'code', op: 'retire', itemId: cid, itemVer: 3, name: '버전코드값', abbr: 'VVAL_CD' }]);
    const sheet = async (ver: number) => {
      const r = await xlsx('vmod', 'code', cid, ver);
      expect(r.status, r.raw).toBe(200);
      const rows = sheetRows(zipText(r.buf, 'xl/worksheets/sheet1.xml'));
      return rows.slice(rows.findIndex((x) => x.join() === VH.join()));
    };
    const v1 = [VH, ['01', '접수', '1', '2026-01-01', '2026-06-30', '사용'], ['02', '처리', '2', '사용']];
    const v2 = [VH, ['01', '접수됨', '1', '2026-02-01', '2026-12-31', '사용'], ['02', '처리', '2', '미사용'], ['03', '완료', '3', '사용']];
    expect(await sheet(1)).toEqual(v1);
    expect(await sheet(2)).toEqual(v2);
    expect(await sheet(3), '설명만 바꾼 버전도 그 시점 코드값 전체').toEqual(v2);
    expect(await sheet(4), '사용 중지 버전도 그 시점 코드값 전체').toEqual(v2);
  });

  it('[BH-dictionary-086] 반영 이력을 읽은 뒤 · 지금 코드값을 읽기 전에 코드값 변경 승인이 끼어도 옛 버전 엑셀은 그 시점 값 — 한 스냅샷에서 읽는다(TP3056-01)', async () => {
    const VH = ['코드값', '코드값명', '상위 코드값', '순서', '유효 시작일', '유효 종료일', '상태'];
    const cdoc = await approved([{ key: 'c', kind: 'code', op: 'add', name: '경합코드', abbr: 'VRACE_CD', after: { ownType: 'CHAR', ownLength: 2, values: [{ value: '01', meaning: '처음', sort: 1 }] } }]);
    const cr = await req('GET', '/dictionary/changes?per=all&limit=200', { who: 'vmod' });
    const cid = (cr.body.items as Array<{ docId: string; itemId: string }>).find((x) => x.docId === cdoc)!.itemId;
    // 버전 엑셀이 반영 이력을 읽은 뒤 · 지금 코드값을 읽기 직전에 V2(코드값 변경) 승인이 커밋된다 — 지연 주입.
    // 이력에 코드값이 없는 버전(예: 코드값 없이 반영된 옛 기록)은 ‘지금 코드값’이 그 버전 값이 되므로, 그 읽기는 이력과 같은 스냅샷이어야 한다.
    const svc = api.app.get(DictService) as unknown as { codeValuesNow: (...a: unknown[]) => Promise<Array<Record<string, unknown>>> };
    const orig = svc.codeValuesNow.bind(svc);
    let injected = 0;
    let seen: Array<Record<string, unknown>> = [];
    svc.codeValuesNow = async (...a: unknown[]) => {
      if (!injected++) await approved([{ key: 'c', kind: 'code', op: 'change', itemId: cid, itemVer: 1, name: '경합코드', abbr: 'VRACE_CD', after: { values: [{ value: '01', meaning: '바뀜', sort: 1 }, { value: '09', meaning: '새값', sort: 9 }] } }]);
      seen = await orig(...a);
      return seen;
    };
    try {
      const r = await xlsx('vmod', 'code', cid, 1);
      expect(r.status, r.raw).toBe(200);
      expect(injected, '지연 주입이 실제로 두 읽기 사이에 끼었다').toBe(1);
      expect(seen.map((v) => [v.value, v.meaning]), '지금 코드값 읽기가 이력과 같은 스냅샷 — 끼어든 V2 값이 보이지 않는다').toEqual([['01', '처음']]);
      const rows = sheetRows(zipText(r.buf, 'xl/worksheets/sheet1.xml'));
      expect(rows.slice(rows.findIndex((x) => x.join() === VH.join())), 'V1 엑셀에 V2 코드값이 섞이지 않는다').toEqual([VH, ['01', '처음', '1', '사용']]);
    } finally {
      svc.codeValuesNow = orig;
    }
    // 승인은 정말 반영됐다 — V2 엑셀은 새 값
    const v2 = sheetRows(zipText((await xlsx('vmod', 'code', cid, 2)).buf, 'xl/worksheets/sheet1.xml'));
    expect(v2).toContainEqual(['09', '새값', '9', '사용']);
  });

  it('[BH-dictionary-086] 반영 기록이 50건을 넘어도 앞 버전을 내려받는다 — 화면용 최근 50건에서 찾지 않는다(TP3056-05)', async () => {
    const doc = await approved([{ key: 'w', kind: 'word', op: 'add', name: '긴이력', abbr: 'VLONG', after: { eng: 'Long', description: '설명 1' } }]);
    const r = await req('GET', '/dictionary/changes?per=all&limit=200', { who: 'vmod' });
    const id = (r.body.items as Array<{ docId: string; itemId: string }>).find((x) => x.docId === doc)!.itemId;
    for (let v = 1; v <= 51; v++) await approved([{ key: 'c', kind: 'word', op: 'change', itemId: id, itemVer: v, name: '긴이력', abbr: 'VLONG', after: { description: `설명 ${v + 1}` } }]);
    const v1 = await xlsx('vmod', 'word', id, 1);
    expect(v1.status, v1.raw).toBe(200);
    expect(sheetRows(zipText(v1.buf, 'xl/worksheets/sheet1.xml'))).toContainEqual(['설명', '설명 1']);
    expect(sheetRows(zipText((await xlsx('vmod', 'word', id, 52)).buf, 'xl/worksheets/sheet1.xml'))).toContainEqual(['설명', '설명 52']);
  }, 180_000);
});
