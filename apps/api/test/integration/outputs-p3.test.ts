import { createHash, createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { AddressInfo } from 'node:net';
import ExcelJS from 'exceljs';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import { defaultCheckPolicy, erdRenderSigningInput, formatErdRenderToken, type Role } from '@neodb/domain';
import { SCHEMA_VER } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { loadDomainSecurity } from '../../src/dict/domain-security.js';
import { runTableDefQueue } from '../../../worker/src/outputs/table-def.js';
import { erdPrintUrl } from '../../../worker/src/outputs/erd-render.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P3-502 통합 — 산출물 종류별 만들기(API) → worker 생성 → 파일 받기, 선택한 테이블 거르기 · 역할 제한 · 사유 감사(F-1015) · ?snap= 값 비교(F-790) ·
// 렌더 입력 API(일회 토큰) · 공식 ERD 렌더(헤드리스 Chromium — 인쇄 화면은 503 몫이라 같은 약속을 지키는 시험용 페이지를 이 시험이 띄운다).

const CHECK_VER = defaultCheckPolicy().ver;
const X = schema.outputExports, AE = schema.auditEvents, US = schema.userSystems, MV = schema.modelVersions, SNAP = schema.snapshots, D = schema.documents;
const SECRET = 'erd-render-secret-for-integration-0123456789';

const ACCOUNTS: Record<string, { roles: Role[]; systems: string[] }> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  tview: { roles: [], systems: [] },
};
const attr = (id: string, phys: string, o: Partial<{ type: string; pk: boolean; dom: string | null }> = {}) =>
  ({ id, name: phys.replace(/_/g, ''), phys, type: o.type ?? 'V', len: 10, scale: null, pk: !!o.pk, nn: !!o.pk, dom: o.dom ?? null, desc: '', imp: null });
const ent = (id: string, phys: string, attrs: unknown[]) => ({ id, name: `${phys}표`, phys, desc: '', ref: null, imp: null, attrs });
const body = (entities: unknown[], extra?: unknown) => ({ schemaVer: SCHEMA_VER, meta: {}, entities, relations: [], views: [{ id: 'v1', name: '전체', imp: null, pos: [] }], memos: [], ...(extra ? { extra } : {}) });
const M_V1 = body([ent('e1', 'EMP', [attr('a1', 'EMP_NO', { type: 'N', pk: true }), attr('a2', 'EMP_NM')]), ent('e2', 'DEPT', [attr('b1', 'DEPT_NO', { type: 'N', pk: true })])], { attrs: { a1: { s: 'ok', term: 't1' }, a2: { s: 'unreg' } } });
const M_V2 = body([ent('e1', 'EMP', [attr('a1', 'EMP_NO', { type: 'N', pk: true }), attr('a3', 'EMP_TEL')])], { attrs: { a1: { s: 'ok', term: 't1' }, a3: { s: 'ok', term: 't3' } } });
/** TP3502-03 — 선택한 ORD는 범위 밖 ORD_ITEM과 관계가 있다(‘관계 없음’이 아니어야), LONE은 관계 없음 */
const M_REL = { ...body([ent('q1', 'ORD', [attr('x1', 'ORD_NO', { type: 'N', pk: true })]), ent('q2', 'ORD_ITEM', [attr('x2', 'ITEM_NO', { type: 'N', pk: true })]), ent('q3', 'LONE', [attr('x3', 'LONE_NO', { type: 'N', pk: true })])]),
  relations: [{ id: 'rq', from: 'q1', to: 'q2', kind: 'id', name: '', card: '', opt: '', onDelete: '', imp: null, fk: [] }] };
const M_PII = body([ent('p1', 'CUST', [attr('c1', 'CUST_NO', { type: 'N', pk: true }), attr('c2', 'RRN', { dom: 'DOM_PII' }), { ...attr('c3', 'REQ_NM'), sec: '개인정보', secReason: '대외 연계' }]), ent('p2', 'ADDR', [attr('d1', 'ADDR_NO', { type: 'N', pk: true })])]);

/** 시험용 인쇄 화면 — 503 화면과 같은 약속: rt로 render-input을 부르고(두 번째 부름은 409 consumed여야 한다) svg[data-erd-root]를 그린 뒤 window.__erdReady */
const PRINT = `<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body><script>
(async () => {
  try {
    const id = location.pathname.split('/').pop(), rt = new URLSearchParams(location.hash.slice(1)).get('rt');
    const u = '/api/v1/exports/' + id + '/render-input', h = { headers: { 'X-NeoDB-Render-Token': rt || '' } };
    const r = await fetch(u, h); const inp = await r.json(); if (!r.ok) throw { status: r.status, reason: inp.detail && inp.detail.reason || inp.code };
    const again = await fetch(u, h); window.__again = again.status + ' ' + (await again.json()).detail.reason;
    const ents = inp.model.entities.filter((e) => !inp.entityIds || inp.entityIds.includes(e.id));
    const t = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    document.body.innerHTML = '<svg data-erd-root xmlns="http://www.w3.org/2000/svg" width="640" height="320"><text x="10" y="24">' + t(inp.titleBlock[0][1]) + '</text>'
      + ents.map((e, i) => '<text x="10" y="' + (50 + i * 20) + '">' + t(e.name) + ' ' + t(e.phys) + '</text>').join('') + '</svg>';
    window.__erdReady = { pages: 1, paper: inp.options.paper, orient: inp.options.orient, widthMm: 0, heightMm: 0, widthPx: null, heightPx: null, rendererVer: 1 };
  } catch (e) { window.__erdError = { status: e && e.status || 0, reason: String(e && e.reason || 'render') }; }
})();
</script></body></html>`;

describe('통합: 산출물 나머지 · 렌더 입력 · 공식 ERD(T-P3-502)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  let srv: http.Server;
  let srvUrl = '';
  /** 시험 인쇄 화면이 부른 렌더 입력 응답(상태 · detail.reason · 200이면 Cache-Control) */
  const calls: string[] = [];
  /** 시험 인쇄 서버가 받은 요청 줄 · Referer */
  const lines: string[] = [];
  /** 렌더 입력 — 토큰은 헤더(X-NeoDB-Render-Token), query는 옛 쿼리 rt 실험용 */
  const renderInput = (id: string, o: { tok?: string; query?: string; enc?: string } = {}) => api.app.inject({
    method: 'GET', url: `/api/v1/exports/${id}/render-input${o.query !== undefined ? `?rt=${encodeURIComponent(o.query)}` : ''}`,
    headers: { ...(o.tok !== undefined ? { 'x-neodb-render-token': o.tok } : {}), ...(o.enc !== undefined ? { 'accept-encoding': o.enc } : {}) },
  });
  const ck: Record<string, string> = {};
  const A: Record<string, string> = {};

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown; idem?: string } = {}) {
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers: o.idem ? { 'idempotency-key': o.idem } : {}, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let b: Record<string, unknown> = {};
    try { b = res.json(); } catch { b = {}; }
    return { status: res.statusCode, body: b, headers: res.headers as Record<string, string>, raw: res.rawPayload };
  }
  const create = (who: string, areaId: string, b: Record<string, unknown>) => req('POST', `/areas/${areaId}/exports`, { who, body: b, idem: `p3-${randomUUID()}` });
  const run = () => runTableDefQueue({ db: pg.db, filesDir: files, env: process.env, erdUrl: (id, rt) => `${srvUrl}/print/erd/${id}#rt=${encodeURIComponent(rt)}` });
  async function made(who: string, areaId: string, b: Record<string, unknown>) {
    const c = await create(who, areaId, b);
    expect(c.status, JSON.stringify(c.body)).toBe(202);
    expect((await run()).done).toBeGreaterThanOrEqual(1);
    const g = await req('GET', `/exports/${c.body.id as string}`, { who });
    expect(g.body.status, JSON.stringify(g.body)).toBe('done');
    const f = await req('GET', `/exports/${c.body.id as string}/file`, { who });
    expect(f.status, JSON.stringify(f.body)).toBe(200);
    return { id: c.body.id as string, dto: g.body, file: f };
  }
  /** ERP 영역 + 확정본 v1 */
  async function confirmedArea(name: string, b: unknown): Promise<string> {
    const id = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name }, idem: `a-${randomUUID()}` })).body.id as string;
    const hash = createHash('sha256').update(randomUUID()).digest('hex');
    const [x] = await pg.owner.db.insert(SNAP).values({ areaId: id, ver: 1, hash, body: b as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod', baseVer: null, baseHash: null }).returning();
    await pg.owner.db.insert(MV).values({ areaId: id, ver: 1, state: 'edit' }).onConflictDoNothing();
    await pg.owner.db.update(MV).set({ state: 'confirmed', snapshotId: x!.id }).where(and(eq(MV.areaId, id), eq(MV.ver, 1)));
    return id;
  }
  const sheets = async (raw: Buffer) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(raw); return wb; };
  const rowsOf = (wb: ExcelJS.Workbook, name: string) => {
    const out: string[][] = [];
    wb.getWorksheet(name)!.eachRow((r, i) => { if (i > 2) out.push((r.values as unknown[]).slice(1).map((v) => String(v ?? ''))); });
    return out;
  };
  const auditRows = (target: string) => pg.db.select({ act: AE.act, why: AE.why, actor: AE.actorId, result: AE.result, after: AE.after }).from(AE).where(eq(AE.target, target));

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-out3-'));
    process.env.FILES_DIR = files;
    process.env.ERD_RENDER_SECRET = SECRET;
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const s of o.systems) await pg.db.insert(US).values({ userId: id, systemCode: s });
    }
    for (const id of Object.keys(ACCOUNTS)) { const r = await api.login(id, PW); expect(r.status).toBe(200); ck[id] = r.cookie!; }
    const s = await req('POST', '/systems', { who: 'tadm', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' }, idem: 's-ERP' });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
    await pg.owner.db.insert(schema.domains).values({ id: 'DOM_PII', src: 'org', name: '주민등록번호', chosung: 'ㅈㅁㄷㄹㅂㅎ', dataType: 'VARCHAR', length: 13, personal: true, encrypted: true, encryptMethod: '양방향(ARIA)' });
    const area = async (name: string) => {
      const r = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name }, idem: `a-${randomUUID()}` });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.id as string;
    };
    const snap = async (areaId: string, ver: number, b: unknown) => {
      const hash = createHash('sha256').update(JSON.stringify(b) + randomUUID()).digest('hex');
      const [x] = await pg.owner.db.insert(SNAP).values({ areaId, ver, hash, body: b as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod', baseVer: null, baseHash: null }).returning();
      return x!;
    };
    const version = async (areaId: string, ver: number, state: 'review' | 'confirmed', b: unknown) => {
      await pg.owner.db.insert(MV).values({ areaId, ver, state: 'edit' }).onConflictDoNothing();
      const x = await snap(areaId, ver, b);
      await pg.owner.db.update(MV).set({ state, snapshotId: x.id }).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
      return x;
    };
    const doc = async (id: string, areaId: string, ver: number, x: { id: string; hash: string }, step: 'da' | 'done') => pg.owner.db.insert(D).values({
      id, type: 'model', step, line: ['da'], systemCode: 'ERP', req: 'tmod', key: `model:${areaId}:${id}`, area: areaId, modelVer: ver, why: '확정 신청',
      doneAt: step === 'da' ? null : new Date(), snapshotId: x.id, snapshotHash: x.hash,
    });
    A.a = await area('주문관리');
    await doc('AP-A1', A.a, 1, await version(A.a, 1, 'confirmed', M_V1), 'done');
    await doc('RQ-A2', A.a, 2, await version(A.a, 2, 'review', M_V2), 'da');
    A.p = await area('고객');
    await version(A.p, 1, 'confirmed', M_PII);
    A.r = await area('주문');
    await version(A.r, 1, 'confirmed', M_REL);
    // 대형 모델(F-1747) — 엔터티 600 · 속성 20: 직렬화 64KiB를 넘는 렌더 입력
    A.big = await area('대형');
    await version(A.big, 1, 'confirmed', body(Array.from({ length: 600 }, (_, e) => ent(`g${e}`, `TB_BIG_${e}`, Array.from({ length: 20 }, (_, a) => attr(`g${e}a${a}`, `COL_${a}`, a === 0 ? { pk: true } : {}))))));
    // 시험용 인쇄 화면 + 같은 출처의 /api → 앱(inject). 세션 쿠키 없이 부른다
    srv = http.createServer((rq, rs) => {
      void (async () => {
        const u = new URL(rq.url ?? '/', 'http://x');
        // 서버가 받은 요청 줄 · Referer(접근 로그에 남는 것 — F-1054: 토큰이 없어야 한다)
        lines.push(`${rq.url ?? ''} ${rq.headers.referer ?? ''}`);
        if (u.pathname.startsWith('/print/erd/')) { rs.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); rs.end(PRINT); return; }
        if (u.pathname.startsWith('/api/')) {
          const tok = rq.headers['x-neodb-render-token'];
          const r = await api.app.inject({ method: 'GET', url: `${u.pathname}${u.search}`, headers: typeof tok === 'string' ? { 'x-neodb-render-token': tok } : {} });
          let reason = '';
          try { reason = (r.json() as { detail?: { reason?: string } }).detail?.reason ?? ''; } catch { /* 본문 없음 */ }
          calls.push(`${r.statusCode}${reason ? ` ${reason}` : ''}${r.statusCode === 200 ? ` ${r.headers['cache-control'] ?? ''}` : ''}`);
          rs.writeHead(r.statusCode, { 'content-type': 'application/json' });
          rs.end(r.body);
          return;
        }
        rs.writeHead(404); rs.end();
      })();
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
    srvUrl = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  }, 300_000);
  afterAll(async () => {
    await new Promise((r) => srv?.close(r));
    await api?.close(); await pg?.stop();
    fs.rmSync(files, { recursive: true, force: true });
    delete process.env.FILES_DIR; delete process.env.ERD_RENDER_SECRET;
  });

  it('[OUT-R04] F-473 — 권한 가드가 본문 검사보다 먼저: 조회 전용 계정의 잘못된 본문은 403, 권한 있는 계정은 400', async () => {
    expect((await create('tview', A.a, { nope: 1 })).status).toBe(403);
    expect((await create('tmod', A.a, { nope: 1 })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'nope' });
    expect((await create('tmod', A.a, { kind: 'compliance', format: 'pdf' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'format', detail: { allowed: ['xlsx'] } });
    expect((await create('tmod', A.a, { kind: 'compliance', scope: 'pick' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'entityIds' });
  });

  it('[OUT-R04] 선택한 테이블 — 사본에 없는 id는 400 unknownEntities(ids), 테이블 정의서 시트가 고른 테이블만', async () => {
    const bad = await create('tmod', A.a, { kind: 'table_def', scope: 'pick', entityIds: ['e2', 'zz'] });
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'entityIds', detail: { reason: 'unknownEntities', ids: ['zz'] } });
    const m = await made('tmod', A.a, { kind: 'table_def', scope: 'pick', entityIds: ['e2'] });
    expect(m.dto).toMatchObject({ format: 'xlsx', entityIds: ['e2'], renderMeta: null, options: { scope: 'pick' } });
    expect((await sheets(m.file.raw)).worksheets.map((w) => w.name)).toEqual(['목록', 'DEPT DEPT표']);
    // 감사(F-1015) — after에는 범위 · 개수만(id 목록 · 사유 없음)
    const [a] = await auditRows(m.dto.fileName as string);
    expect(a).toMatchObject({ act: '산출물 만들기 — 테이블 정의서', result: 'ok', after: { scope: 'pick', entityCount: 1, kind: 'table_def', format: 'xlsx' } });
    expect(Object.keys(a!.after as object)).not.toContain('entityIds');
    expect(Object.keys(a!.after as object)).not.toContain('reason');
  });

  it('[OUT-R05][OUT-R03] T-P5-301 부록 — 테이블 정의서에 준수율 요약 · 미매핑 목록 시트(미매핑 수 = 미준수 수), 준수검사 결과는 같은 결과라 빼고 이유, 권한 · 모양은 기존 규칙', async () => {
    expect((await create('tview', A.a, { kind: 'table_def', appendix: { rate: true } })).status).toBe(403);
    expect((await create('tmod', A.a, { kind: 'table_def', appendix: { rate: 'y' } })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'appendix' });
    const t = await made('tmod', A.a, { kind: 'table_def', appendix: { rate: true, unmap: true } });
    expect(t.dto.appendix).toEqual({ rate: true, unmap: true, dropped: {} });
    expect(t.dto.options).toMatchObject({ appendix: { rate: true, unmap: true, dropped: {} } });
    const wb = await sheets(t.file.raw);
    expect(wb.worksheets.map((w) => w.name).slice(-2)).toEqual(['부록 A · 표준 준수율 요약', '부록 B · 미매핑 목록']);
    const rate = String(wb.getWorksheet('부록 A · 표준 준수율 요약')!.getRow(3).getCell(1).value);
    const bad = Number(/미준수 (\d+),/.exec(rate)![1]);
    expect(rowsOf(wb, '부록 B · 미매핑 목록')).toHaveLength(bad);
    const c = await made('tmod', A.a, { kind: 'compliance', appendix: { rate: true, unmap: true } });
    expect(c.dto.appendix).toEqual({ rate: false, unmap: false, dropped: { rate: 'dupRate', unmap: 'dupUnmap' } });
    expect((await sheets(c.file.raw)).worksheets.map((w) => w.name)).toEqual(['요약', '엔터티별', '속성별', '예외 사유']);
    // 본문 요약과 부록 A가 같은 계산(BH-outputs-013)
    expect(String((await sheets(c.file.raw)).getWorksheet('요약')!.getRow(3).getCell(1).value)).toBe(rate);
    const plain = await made('tmod', A.a, { kind: 'term_usage' });
    expect(plain.dto).not.toHaveProperty('appendix');
  });

  it('[OUT-R04][F-790] ?snap= 사본 기준 — 산출물 값이 그 제출 사본(v2)과 같고 확정본(v1)과 다르다 · 준수 결과 = 준수율 API(?snap=) 값', async () => {
    const v1 = await made('tmod', A.a, { kind: 'table_def' });
    const v2 = await made('tmod', A.a, { kind: 'table_def', snap: 'RQ-A2' });
    expect(v2.dto).toMatchObject({ basisKind: 'review', docId: 'RQ-A2', ver: 2 });
    const col = async (raw: Buffer) => rowsOf(await sheets(raw), 'EMP EMP표').map((r) => r[0]);
    expect(await col(v1.file.raw)).toEqual(['EMP_NO', 'EMP_NM']);
    expect(await col(v2.file.raw)).toEqual(['EMP_NO', 'EMP_TEL']);
    expect(String((await sheets(v2.file.raw)).getWorksheet('EMP EMP표')!.getRow(1).getCell(1).value)).toContain('검토용 — 승인 전');
    const c = await made('tmod', A.a, { kind: 'compliance', snap: 'RQ-A2' });
    const wb = await sheets(c.file.raw);
    const api2 = (await req('GET', `/areas/${A.a}/compliance?snap=RQ-A2`, { who: 'tmod' })).body as { rate: number; tot: number; bad: number; entities: { name: string; tot: number; bad: number }[] };
    // 엑셀 ‘엔터티별’은 엔터티 자신도 센다(목업 compOf({ E: [e] }) — 열의 합 = 요약). API entities는 속성만(F-439 · ST-R08)이라 값은 요약 · 이름으로 비교한다
    const per = rowsOf(wb, '엔터티별').map((r) => [r[0], Number(r[1]), Number(r[2])] as [string, number, number]);
    expect(per).toEqual([['EMP표', 3, 1]]);
    expect(per.map((r) => r[0])).toEqual(api2.entities.map((e) => e.name));
    expect([per.reduce((s, r) => s + r[1], 0), per.reduce((s, r) => s + r[2], 0)]).toEqual([api2.tot, api2.bad]);
    expect(api2.entities.map((e) => [e.name, e.tot, e.bad])).toEqual([['EMP표', 2, 0]]);
    expect(String(wb.getWorksheet('요약')!.getRow(3).getCell(1).value)).toContain(`준수율 ${api2.rate}%`);
  });

  it('[OUT-R04] 용어 사용 현황 · 모델 검토 결과 · 변경 이력(xlsx · html — 직전 확정본 대비)', async () => {
    const t = await made('tmod', A.a, { kind: 'term_usage' });
    expect(rowsOf(await sheets(t.file.raw), '용어 사용 현황')).toEqual([['EMPNO', 'EMP_NO', '—', '1']]);
    const r = await made('tmod', A.a, { kind: 'model_review' });
    expect(rowsOf(await sheets(r.file.raw), '모델 검토 결과').every((x) => x.length === 3)).toBe(true);
    // TP3502-03 — 선택(ORD · LONE) 검토는 전체 사본으로 돌린 뒤 행을 거른다: ORD는 범위 밖 ORD_ITEM과 관계가 있으므로 ‘관계 없음’이 아니다
    const rp = await made('tmod', A.r, { kind: 'model_review', scope: 'pick', entityIds: ['q1', 'q3'] });
    const rr = rowsOf(await sheets(rp.file.raw), '모델 검토 결과');
    expect(rr.filter((x) => x[0] === '관계' && String(x[2]).includes('관계 없음')).map((x) => x[1])).toEqual(['LONE표']);
    expect(rr.some((x) => String(x[1]).startsWith('ORD_ITEM표'))).toBe(false);
    expect(rr.some((x) => String(x[1]).startsWith('ORD표'))).toBe(true);
    const ch = await made('tmod', A.a, { kind: 'change_log', snap: 'RQ-A2' });
    expect(ch.dto.options).toMatchObject({ fromVer: 1 });
    const rows = rowsOf(await sheets(ch.file.raw), '변경 이력');
    expect(rows).toEqual(expect.arrayContaining([['삭제', 'DEPT표', '엔터티 삭제'], ['추가', 'EMP표.EMPTEL', '속성 추가'], ['삭제', 'EMP표.EMPNM', '속성 삭제']]));
    const h = await made('tmod', A.a, { kind: 'change_log', snap: 'RQ-A2', format: 'html' });
    expect(h.file.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(h.file.raw.toString('utf8')).toContain('엔터티 삭제');
    expect((await create('tmod', A.a, { kind: 'change_log', snap: 'RQ-A2', fromVer: 2 })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'fromVer' });
  });

  it('[R-14] 개인정보 컬럼 목록 — 모델러 403 piiRole(감사 denied) · DA 사유 없음 400(감사 denied) · 사유 있으면 xlsx · pdf, 받을 때도 역할 제한', async () => {
    const no = await create('tmod', A.p, { kind: 'pii_cols', reason: '감리 제출' });
    expect([no.status, no.body.code, (no.body.detail as { reason: string }).reason]).toEqual([403, 'FORBIDDEN', 'piiRole']);
    const nr = await create('tda', A.p, { kind: 'pii_cols' });
    expect(nr.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' });
    const denied = await auditRows('고객_개인정보 컬럼 목록_v1.xlsx');
    expect(denied.map((d) => [d.act, d.actor, d.result])).toEqual(expect.arrayContaining([
      ['산출물 만들기 — 개인정보 컬럼 목록', 'tmod', 'denied'], ['산출물 만들기 — 개인정보 컬럼 목록', 'tda', 'denied'],
    ]));
    expect(denied.every((d) => /거절: (역할 제한|사유 없음)/.test(d.why))).toBe(true);
    const ok = await made('tda', A.p, { kind: 'pii_cols', reason: '감리 제출' });
    expect(ok.dto).toMatchObject({ piiCols: 2, reason: '감리 제출' });
    expect(rowsOf(await sheets(ok.file.raw), '개인정보 컬럼')).toEqual([['CUST.RRN', '일반 개인정보', '양방향(ARIA)', '도메인 상속(주민등록번호)'], ['CUST.REQ_NM', '일반 개인정보', '없음', '직접 지정 · 사유 있음']]);
    const okAudit = (await auditRows(ok.dto.fileName as string)).filter((x) => x.result === 'ok' && x.act.startsWith('산출물 만들기'));
    expect(okAudit).toHaveLength(1);
    expect(okAudit[0]!.why.split('감리 제출').length - 1).toBe(1); // 사유는 why에 한 번
    expect(JSON.stringify(okAudit[0]!.after)).not.toContain('감리 제출');
    const dl = await req('GET', `/exports/${ok.id}/file`, { who: 'tmod' });
    expect([dl.status, (dl.body.detail as { reason: string }).reason]).toEqual([403, 'piiRole']);
    expect((await auditRows(ok.dto.fileName as string)).some((x) => x.act === '내려받기 — 개인정보 컬럼 목록' && x.result === 'denied' && x.actor === 'tmod')).toBe(true);
    const pdf = await made('tda', A.p, { kind: 'pii_cols', reason: '감리 제출', format: 'pdf' });
    expect([pdf.file.headers['content-type'], pdf.file.raw.subarray(0, 5).toString()]).toEqual(['application/pdf', '%PDF-']);
    // 테이블 정의서 pdf · 개인정보 열이 든 범위면 사유 필요, 고른 테이블에 개인정보가 없으면 사유 없이
    expect((await create('tmod', A.p, { kind: 'table_def', format: 'pdf' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' });
    const tp = await made('tmod', A.p, { kind: 'table_def', format: 'pdf', scope: 'pick', entityIds: ['p2'] });
    expect([tp.dto.piiCols, tp.file.raw.subarray(0, 5).toString()]).toEqual([0, '%PDF-']);
  }, 120_000);

  it('[R-14][R-28] T-P3-804 — 남의 시스템 전용 도메인의 보안 값은 새지 않는다 · 이 시스템 전용 · 공통만 (DDL 미리보기 · pii_cols · 정의서 열)', async () => {
    const dom = (id: string, name: string, o: object) => pg.owner.db.insert(schema.domains).values({ id, src: 'org', name, chosung: '', dataType: 'VARCHAR', length: 13, ...o } as never);
    await dom('D-804A', '타시스템비밀', { scope: 'system', targetSystem: 'HRX', privacyKind: 'unique' });
    await dom('D-804B', '우리전용', { scope: 'system', targetSystem: 'ERP', privacyKind: 'sensitive', encrypted: true, encryptMethod: '단방향' });
    const a = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '개인정보804' }, idem: 'a-804' })).body.id as string;
    const b = body([ent('z1', 'T804', [attr('z0', 'T_NO', { type: 'N', pk: true }), attr('z1', 'BY_ID', { dom: 'D-804A' }), attr('z2', 'BY_NAME', { dom: '타시스템비밀' }), attr('z3', 'OURS', { dom: 'D-804B' })])]);
    const hash = createHash('sha256').update(randomUUID()).digest('hex');
    const [x] = await pg.owner.db.insert(SNAP).values({ areaId: a, ver: 1, hash, body: b as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod', baseVer: null, baseHash: null }).returning();
    await pg.owner.db.insert(MV).values({ areaId: a, ver: 1, state: 'edit' }).onConflictDoNothing();
    await pg.owner.db.update(MV).set({ state: 'confirmed', snapshotId: x!.id }).where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
    const ddl = await req('GET', `/areas/${a}/ddl`, { who: 'tda' });
    expect([ddl.status, ddl.body.piiCount], JSON.stringify(ddl.body).slice(0, 300)).toEqual([200, 1]);
    const pii = await made('tda', a, { kind: 'pii_cols', reason: '감리 제출' });
    expect(pii.dto.piiCols).toBe(1);
    expect(rowsOf(await sheets(pii.file.raw), '개인정보 컬럼')).toEqual([['T804.OURS', '민감정보', '단방향', '도메인 상속(우리전용)']]);
    const def = await made('tda', a, { kind: 'table_def', reason: '감리 제출' });
    const t = rowsOf(await sheets(def.file.raw), 'T804 T804표');
    expect(t.map((r) => [r[0], ...r.slice(8)])).toEqual([
      ['T_NO', '없음', '없음', '—'], ['BY_ID', '없음', '없음', '—'], ['BY_NAME', '없음', '없음', '—'], ['OURS', '민감정보', '단방향', '도메인 상속(우리전용)'],
    ]);
  }, 120_000);

  it('[R-14] T-P3-804 — 접수 뒤 도메인이 개인정보로 바뀌면 사유 없는 산출물(정의서 · 물리 ERD)은 파일을 내지 않고 실패 + 안내, 사유를 적으면 만든다', async () => {
    const dom = { id: 'D-804R', src: 'org' as const, name: '나중개인', chosung: '', dataType: 'VARCHAR' };
    await pg.owner.db.insert(schema.domains).values(dom as never);
    const a = await confirmedArea('나중개인정보', body([ent('y1', 'T804R', [attr('y0', 'T_NO', { type: 'N', pk: true }), attr('y2', 'LATE', { dom: 'D-804R' })])]));
    const ids: string[] = [];
    for (const b of [{ kind: 'table_def' }, { kind: 'erd', format: 'svg', erd: { notation: 'physical' } }]) {
      const c = await create('tmod', a, b);
      expect([c.status, c.body.piiCols], JSON.stringify(c.body)).toEqual([202, 0]);
      ids.push(c.body.id as string);
    }
    await pg.owner.db.update(schema.domains).set({ privacyKind: 'unique' }).where(eq(schema.domains.id, 'D-804R'));
    expect(await run()).toMatchObject({ done: 0, failed: 2 });
    for (const id of ids) {
      expect((await req('GET', `/exports/${id}`, { who: 'tmod' })).body.status).toBe('failed');
      expect(fs.readdirSync(path.join(files, 'exports')).some((f) => f.startsWith(id))).toBe(false);
      const notes = (await pg.owner.db.select().from(schema.outboxEvents)).filter((x) => (x.payload as { id?: string }).id === id);
      expect(notes.map((x) => (x.payload as { error?: string }).error).join()).toContain('사유를 적어');
    }
    const ok = await made('tmod', a, { kind: 'table_def', reason: '감리 제출' });
    expect(rowsOf(await sheets(ok.file.raw), 'T804R T804R표').map((r) => r[8])).toEqual(['없음', '고유식별정보']);
  }, 120_000);

  it('[R-14] T-P3-804 — 같은 이름 · 같은 순위 도메인이 여럿이면 API와 worker가 같은 것(id 순 앞)을 고른다', async () => {
    const dom = (id: string, m: string) => pg.owner.db.insert(schema.domains).values({ id, src: 'org', name: '동률도메인', chosung: '', dataType: 'VARCHAR', privacyKind: 'unique', encrypted: true, encryptMethod: m } as never);
    await dom('D-804Z', '단방향');
    await dom('D-804a', '양방향(소문자)');
    await dom('D-804A1', '양방향(앞)');
    const a = await confirmedArea('동률', body([ent('w1', 'T804T', [attr('w0', 'T_NO', { type: 'N', pk: true }), attr('w2', 'TIE', { dom: '동률도메인' })])]));
    expect((await loadDomainSecurity(pg.db as never, a))('동률도메인')?.id).toBe('D-804A1');
    const ok = await made('tda', a, { kind: 'pii_cols', reason: '감리 제출' });
    expect(rowsOf(await sheets(ok.file.raw), '개인정보 컬럼').map((r) => r[2])).toEqual(['양방향(앞)']);
  }, 120_000);

  it('[R-14] 렌더 입력 API — 토큰 없음 · 위조(행 조회 전) · 경로 id 다름 401, 없는 산출물 404', async () => {
    const id = randomUUID();
    const nonce = 'AAAAAAAAAAAAAAAAAAAAAA';
    const sign = (c: { exportId: string; nonce: string; exp: number }, k = SECRET) => formatErdRenderToken(c, createHmac('sha256', k).update(erdRenderSigningInput(c)).digest('base64url'));
    const exp = Math.floor(Date.now() / 1000) + 60;
    const get = async (pid: string, rt?: string) => {
      const r = await renderInput(pid, rt !== undefined ? { tok: rt } : {});
      return { status: r.statusCode, body: r.json() as Record<string, unknown> };
    };
    const r0 = await get(id);
    expect([r0.status, r0.body.code, (r0.body.detail as { reason: string }).reason]).toEqual([401, 'AUTH_REQUIRED', 'missing']);
    expect((await get(id, sign({ exportId: id, nonce, exp }, 'x'.repeat(40)))).body.detail).toEqual({ reason: 'signature' });
    expect((await get(randomUUID(), sign({ exportId: id, nonce, exp }))).body.detail).toEqual({ reason: 'mismatch' });
    const nf = await get(id, sign({ exportId: id, nonce, exp }));
    expect([nf.status, (nf.body.detail as { reason: string }).reason]).toEqual([404, 'notFound']);
    const mal = await get(id, 'a.b');
    expect([mal.status, (mal.body.detail as { reason: string }).reason]).toEqual([401, 'malformed']);
    const expired = await get(id, sign({ exportId: id, nonce, exp: Math.floor(Date.now() / 1000) - 5 }));
    expect([expired.status, (expired.body.detail as { reason: string }).reason]).toEqual([401, 'expired']);
  });

  it('[F-1054][R-14] 렌더 입력 토큰은 헤더로만 — 쿼리 rt는 400 tokenInQuery(헤더가 함께 있어도 · 토큰을 소비하지 않음), 헤더 토큰은 200', async () => {
    const c = await create('tmod', A.p, { kind: 'erd', format: 'svg' });
    expect(c.status, JSON.stringify(c.body)).toBe(202);
    const id = c.body.id as string;
    const nonce = randomUUID().replace(/-/g, '').slice(0, 22);
    await pg.owner.pool.query("update outputs.exports set status = 'running', render_nonce = $2 where id = $1", [id, nonce]);
    const cl = { exportId: id, nonce, exp: Math.floor(Date.now() / 1000) + 60 };
    const rt = formatErdRenderToken(cl, createHmac('sha256', SECRET).update(erdRenderSigningInput(cl)).digest('base64url'));
    try {
      const q = await renderInput(id, { query: rt });
      expect([q.statusCode, q.json().code, q.json().detail]).toEqual([400, 'VALIDATION_MALFORMED', { reason: 'tokenInQuery' }]);
      const both = await renderInput(id, { query: rt, tok: rt });
      expect([both.statusCode, both.json().detail]).toEqual([400, { reason: 'tokenInQuery' }]);
      const [row] = await pg.db.select({ nonce: X.renderNonce }).from(X).where(eq(X.id, id));
      expect(row!.nonce).toBe(nonce);
      const ok = await renderInput(id, { tok: rt });
      expect([ok.statusCode, ok.headers['cache-control']]).toEqual([200, 'no-store']);
      expect((ok.json() as { exportId: string }).exportId).toBe(id);
    } finally {
      await pg.owner.pool.query("update outputs.exports set status = 'failed', render_nonce = null where id = $1", [id]);
    }
  });

  it('[OUT-R04][R-14] 공식 ERD — 만들기 202 → worker가 일회 토큰으로 인쇄 화면을 열어 렌더 입력(모델 본문 포함)을 받고 PDF · PNG · SVG + render_meta → done', async () => {
    // 논리 ERD는 개인정보 열을 싣지 않아 사유 없이, 물리 ERD는 사유 필요
    expect((await create('tmod', A.p, { kind: 'erd', erd: { notation: 'physical' } })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' });
    const pdf = await made('tmod', A.p, { kind: 'erd' });
    expect(pdf.dto).toMatchObject({ format: 'pdf', piiCols: 0, options: { erd: { paper: 'A3', orient: 'landscape', notation: 'logical' } } });
    expect(pdf.dto.renderMeta).toMatchObject({ pages: 1, paper: 'A3', orient: 'landscape', widthMm: 420, heightMm: 297, widthPx: null, rendererVer: 1 });
    expect(pdf.file.raw.subarray(0, 5).toString()).toBe('%PDF-');
    expect(JSON.stringify(pdf.dto)).not.toMatch(/renderNonce|render_nonce/);
    const svg = await made('tmod', A.p, { kind: 'erd', format: 'svg', scope: 'pick', entityIds: ['p2'], erd: { paper: 'A4', orient: 'portrait', notation: 'physical' }, reason: '물리 ERD 검토' });
    const text = svg.file.raw.toString('utf8');
    expect(svg.file.headers['content-type']).toBe('image/svg+xml');
    expect(text).toContain('ADDR표 ADDR');
    expect(text).not.toContain('CUST표');
    expect(text).toContain('ERP 시스템 › 고객');
    expect(svg.dto.renderMeta).toMatchObject({ widthPx: 640, heightPx: 320, paper: 'A4', orient: 'portrait' });
    const png = await made('tmod', A.p, { kind: 'erd', format: 'png' });
    expect(png.file.raw.subarray(1, 4).toString()).toBe('PNG');
    // 행에는 nonce가 남지 않는다(첫 사용에 소비 · done에서 비움)
    const [row] = await pg.db.select({ nonce: X.renderNonce, status: X.status }).from(X).where(eq(X.id, png.id));
    expect(row).toEqual({ nonce: null, status: 'done' });
  }, 180_000);

  it('[R-14][F-1054] 렌더 입력 일회성 — 인쇄 화면이 같은 토큰을 두 번째 쓰면 409 consumed, 끝난 행의 토큰은 409 notRunning, 200 응답은 no-store · 서버가 받은 요청 줄 · Referer에 토큰 없음', async () => {
    let seen = '';
    const c = await create('tmod', A.p, { kind: 'erd', format: 'svg' });
    expect(c.status).toBe(202);
    calls.length = 0;
    lines.length = 0;
    const r = await runTableDefQueue({
      db: pg.db, filesDir: files, env: process.env,
      // worker의 실제 인쇄 주소(#rt= fragment)
      erdUrl: (id, rt) => { seen = rt; return erdPrintUrl({ ERD_PRINT_ORIGIN: srvUrl }, id, rt); },
    });
    expect(r.done).toBe(1);
    expect(calls).toEqual(['200 no-store', '409 consumed']);
    expect(seen.length).toBeGreaterThan(20);
    expect(lines.some((l) => l.startsWith(`/print/erd/${c.body.id as string}`))).toBe(true);
    expect(lines.filter((l) => l.includes(seen) || l.includes(encodeURIComponent(seen)) || /[?&#]rt=/.test(l))).toEqual([]);
    const fin = await renderInput(c.body.id as string, { tok: seen });
    expect([fin.statusCode, fin.json().code, fin.json().detail.reason]).toEqual([409, 'CONFLICT_STATE', 'notRunning']);
    // 렌더 입력에는 모델 본문(D-096)이 실렸다 — 인쇄 화면이 그린 svg에 엔터티가 있다
    const f = await req('GET', `/exports/${c.body.id as string}/file`, { who: 'tmod' });
    expect(f.raw.toString('utf8')).toContain('CUST표 CUST');
  }, 120_000);

  it('[R-14][F-1746][F-1747] 대형 모델 렌더 입력 — gzip을 받으면 압축(풀면 같은 모델) · gzip;q=0, *은 압축 안 함 · 같은 토큰 재시도 409 consumed', async () => {
    const c = await create('tmod', A.big!, { kind: 'erd', format: 'svg' });
    expect(c.status, JSON.stringify(c.body)).toBe(202);
    const id = c.body.id as string;
    const sign = (cl: { exportId: string; nonce: string; exp: number }) => formatErdRenderToken(cl, createHmac('sha256', SECRET).update(erdRenderSigningInput(cl)).digest('base64url'));
    const get = (rt: string, enc: string) => renderInput(id, { tok: rt, enc });
    const arm = async () => {
      const nonce = randomUUID().replace(/-/g, '').slice(0, 22);
      await pg.owner.pool.query("update outputs.exports set status = 'running', render_nonce = $2 where id = $1", [id, nonce]);
      return sign({ exportId: id, nonce, exp: Math.floor(Date.now() / 1000) + 60 });
    };
    try {
      const rt = await arm();
      const r = await get(rt, 'gzip, deflate');
      expect(r.statusCode).toBe(200);
      expect(r.headers['content-encoding']).toBe('gzip');
      const json = JSON.parse(gunzipSync(r.rawPayload).toString('utf8')) as { model: { entities: unknown[] } };
      expect(json.model.entities).toHaveLength(600);
      expect(r.rawPayload.length).toBeLessThan(JSON.stringify(json).length / 5);
      // 같은 토큰 재시도 — 이미 소비(409 consumed)
      const again = await get(rt, 'gzip');
      expect([again.statusCode, again.json().code, again.json().detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'consumed' }]);
      // gzip;q=0이 *보다 우선 — 압축하지 않은 같은 JSON
      const plain = await get(await arm(), 'gzip;q=0, *;q=1');
      expect(plain.statusCode).toBe(200);
      expect(plain.headers['content-encoding']).toBeUndefined();
      expect((plain.json() as { model: { entities: unknown[] } }).model.entities).toHaveLength(600);
    } finally {
      await pg.owner.pool.query("update outputs.exports set status = 'failed', render_nonce = null where id = $1", [id]);
    }
  });

  it('[OUT-R04] ERD 인쇄 화면 오류(렌더 입력 거절 등)면 failed · 파일 없음 · nonce 비움', async () => {
    const c = await create('tmod', A.p, { kind: 'erd' });
    // 인쇄 화면이 다른 export id 경로로 열리면 토큰 경로 id가 달라 401 → __erdError
    const r = await runTableDefQueue({ db: pg.db, filesDir: files, env: process.env, erdUrl: (_id, rt) => `${srvUrl}/print/erd/${randomUUID()}#rt=${encodeURIComponent(rt)}` });
    expect(r).toMatchObject({ done: 0, failed: 1 });
    const g = await req('GET', `/exports/${c.body.id as string}`, { who: 'tmod' });
    expect(g.body).toMatchObject({ status: 'failed', fileSha256: null, renderMeta: null });
    const [row] = await pg.db.select({ nonce: X.renderNonce }).from(X).where(eq(X.id, c.body.id as string));
    expect(row!.nonce).toBeNull();
  }, 120_000);

  /** 결재 중 제출 사본(v1 review + 문서 step) 하나를 가진 새 영역 */
  async function reviewArea(name: string, docId: string, step: 'da' | 'done' | 'withdrawn'): Promise<string> {
    const id = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name }, idem: `a-${randomUUID()}` })).body.id as string;
    const hash = createHash('sha256').update(randomUUID()).digest('hex');
    const [x] = await pg.owner.db.insert(SNAP).values({ areaId: id, ver: 1, hash, body: M_V2 as unknown as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod', baseVer: null, baseHash: null }).returning();
    await pg.owner.db.insert(MV).values({ areaId: id, ver: 1, state: 'edit' }).onConflictDoNothing();
    await pg.owner.db.update(MV).set({ state: step === 'done' ? 'confirmed' : 'review', snapshotId: x!.id }).where(and(eq(MV.areaId, id), eq(MV.ver, 1)));
    await pg.owner.db.insert(D).values({
      id: docId, type: 'model', step, line: ['da'], systemCode: 'ERP', req: 'tmod', key: `model:${id}:${docId}`, area: id, modelVer: 1, why: '확정 신청',
      doneAt: step === 'da' ? null : new Date(), snapshotId: x!.id, snapshotHash: x!.hash,
    });
    return id;
  }

  it('[BH-outputs-031][F-1269] 제출 사본을 연 뒤 승인이 완료 · 회수되면 같은 사본을 확정본 · 끝난 사본으로 만들지 않는다 — 409 CONFLICT_STATE detail.step, 행 · 감사 없음', async () => {
    const done = await reviewArea('승인됨', 'RQ-F1', 'done');
    const r = await create('tmod', done, { kind: 'table_def', basis: 'review', snap: 'RQ-F1' });
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { basis: 'review', reason: 'state_changed', step: 'done' } });
    const wd = await reviewArea('회수됨', 'RQ-F2', 'withdrawn');
    const w = await create('tmod', wd, { kind: 'table_def', basis: 'review', snap: 'RQ-F2' });
    expect(w.status).toBe(409);
    expect(w.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { basis: 'review', reason: 'state_changed', step: 'withdrawn' } });
    const rows = await pg.db.select({ id: X.id }).from(X).where(eq(X.areaId, done));
    expect(rows).toEqual([]);
    // 결재 중 그대로면 만든다(검토용) · 기준을 적지 않고 완료 문서를 고르면 지금처럼 확정본
    const live = await reviewArea('결재중', 'RQ-F3', 'da');
    const ok = await create('tmod', live, { kind: 'table_def', basis: 'review', snap: 'RQ-F3' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(202);
    expect(ok.body).toMatchObject({ basisKind: 'review', docId: 'RQ-F3' });
    const plain = await create('tmod', done, { kind: 'table_def', snap: 'RQ-F1' });
    expect(plain.status, JSON.stringify(plain.body)).toBe(202);
    expect(plain.body).toMatchObject({ basisKind: 'confirmed' });
  });

  it('[BH-outputs-019] 양식 · 표지 — 만든 행 options에 template · cover(없으면 org · true), 모르는 값은 400', async () => {
    const def = await create('tmod', A.a, { kind: 'table_def' });
    expect(def.status, JSON.stringify(def.body)).toBe(202);
    expect((def.body.options as Record<string, unknown>)).toMatchObject({ template: 'org', cover: true });
    const basic = await create('tmod', A.a, { kind: 'table_def', template: 'basic', cover: false });
    expect(basic.status).toBe(202);
    expect((basic.body.options as Record<string, unknown>)).toMatchObject({ template: 'basic', cover: false });
    const [row] = await pg.db.select({ options: X.options }).from(X).where(eq(X.id, basic.body.id as string));
    expect(row!.options).toMatchObject({ template: 'basic', cover: false });
    const bad = await create('tmod', A.a, { kind: 'table_def', template: 'fancy' });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'template' });
    const badCover = await create('tmod', A.a, { kind: 'table_def', cover: 'yes' });
    expect(badCover.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cover' });
  });
});
