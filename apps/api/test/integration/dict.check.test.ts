import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { defaultCheckPolicy, type Actor, type CheckDictEntry, type CheckItem, type CheckType, type Role } from '@neodb/domain';
import { checkItems, decompSummary } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { COMMON_LOCKED_MSG } from '../../src/dict/dict-check.ctx.js';
import { DictCheckService } from '../../src/dict/dict-check.service.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P2-202b 통합 — 사전 신청 미리 검사(POST /dictionary/check) · 변경 내역(GET /dictionary/changes) · 신청 재검사(approvalsCreate)를 실제 DB로.
// 추적: D-036 · TP2201b-01(결재 중 문서 열람) · F-362(종류 기준) · F-365(공통 표준 막음)

type J = Record<string, unknown>;
interface MkUser { roles?: Role[]; systems?: string[]; kind?: 'in' | 'out' | 'aud' }
const ACCOUNTS: Record<string, MkUser> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  tda2: { roles: ['da'], systems: ['RQMS'] },
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tmodin: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
  tview: { roles: [], systems: [] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  texp: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tstop: { roles: ['modeler'], systems: ['ERP'] },
  tstale: { roles: ['modeler'], systems: ['ERP'] },
};
const NINE = ['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'taud', 'tview', 'tbiz'];

describe('통합: 사전 미리 검사 · 변경 내역(T-P2-202b)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (method === 'POST' && (url === '/approvals' || url === '/systems')) headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({
      method, url: `/api/v1${url}`, headers,
      ...(o.body !== undefined ? { payload: o.body as object } : {}),
      ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}),
    });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  const check = (who: string, items: unknown[], docId?: string) => req('POST', '/dictionary/check', { who, body: { items, ...(docId ? { docId } : {}) } });
  const newBody = (items: unknown[]) => ({ type: 'dict', basket: `b-${++seq}`, title: `신청 ${seq}`, why: '업무 용어 추가', items });
  async function submit(who: string, items: unknown[]) {
    const r = await req('POST', '/approvals', { who, body: newBody(items) });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { id: string };
  }
  const W = (id: string, name: string, abbr: string, o: J = {}) => pg.owner.db.insert(schema.words).values({ id, src: 'org', name, abbr, chosung: '', ...o } as never);

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles ?? [] });
      await pg.db.update(schema.users).set({ kind: o.kind ?? 'in', name: `시험 ${id}` }).where(eq(schema.users.id, id));
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) for (const systemCode of o.systems ?? []) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode }).catch(() => undefined);
    // 로그인한 뒤 기한 만료 · 사용 중지로 — 세션 단계(auth)가 쓸 수 없는 계정의 세션을 끊는다(401). 권한 판정(usable → 403)은 단위 시험(dict-check.test.ts)
    await pg.owner.pool.query(`update iam.users set until = current_date - 1 where id = 'texp'`);
    await pg.owner.pool.query(`update iam.users set status = 'stopped' where id = 'tstop'`);
    // 사전: 단어 고객 · 번호(형식단어, 금칙어 넘버) · 도메인 번호V20 · 공통 판 + 공통 단어
    await W('W-1', '고객', 'CUST');
    await W('W-2', '번호', 'NO', { isFormat: true, forbidden: ['넘버'] });
    await pg.owner.db.insert(schema.domains).values({ id: 'D-1', src: 'org', name: '번호V20', chosung: '', dataType: 'V' } as never);
    await pg.owner.db.insert(schema.commonEditions).values({ ver: '2025.11', round: 8, baseDate: '2025-11-01', words: 1, terms: 0, entityTerms: 0, domains: 0, codes: 0, sourceHash: 'x' } as never);
    await W('W-C0001', '공통단어', 'CMNW', { src: 'common', editionVer: '2025.11' });
  }, 240_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('미리 검사(dictionaryCheckItems)', () => {
    it('[T-P2-202b][D-036] 9계정 — dict.request(da · modeler · biz) 200, admin · owner · auditor · 조회만 403 · 기한 만료 · 사용 중지는 세션이 끊겨 401(서비스 재검사 403은 단위 시험)', async () => {
      const got: Record<string, number> = {};
      for (const who of [...NINE, 'texp', 'tstop']) got[who] = (await check(who, [{ key: 'r', kind: 'word', name: '역할단어', abbr: 'ROLEW' }])).status;
      expect(got).toEqual({ tadm: 403, tda: 200, tda2: 200, tmod: 200, tmodin: 200, town: 403, taud: 403, tview: 403, tbiz: 200, texp: 401, tstop: 401 });
      expect((await check('tview', [{ key: 'r', kind: 'word', name: '역할단어' }])).body).toMatchObject({ code: 'FORBIDDEN' });
    });

    it('[D-036] 막음 · 경고 판정이 @neodb/rules checkItems와 같다(같은 사전 ctx) — 순서 · key 그대로 · policyVer · blocking', async () => {
      const items: CheckItem[] = [
        { key: 'a', kind: 'word', name: '고객', abbr: 'CUST' },
        { key: 'b', kind: 'word', name: '신규', abbr: 'CUSTX' },
        { key: 'c', kind: 'term', name: '고객주소', abbr: 'CUST_ADDR', dom: '번호V20' },
        { key: 'd', kind: 'term', name: '고객번호', abbr: 'CUST_NUM', dom: '번호V20' },
        { key: 'e', kind: 'word', name: '넘버', abbr: 'NUMB' },
        { key: 'f', kind: 'code', name: '성별코드', abbr: '', ownType: 'CHAR', ownLength: 1 }, // 규격 없는 신규 코드 막음은 서버 검사만의 규칙(T-P3-902, codes.test)
        { key: 'g', kind: 'term', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' },
      ];
      const r = await check('tmod', items);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const types = (await pg.db.select().from(schema.logicalTypes)).map((t): CheckType => ({ ab: t.ab, n: t.name, arg: t.arg as CheckType['arg'], active: t.status === '사용', scope: t.scope }));
      const dict: CheckDictEntry[] = [
        { id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 1, status: 'active', syn: [], forbid: [], isFormat: false },
        { id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1, status: 'active', syn: [], forbid: ['넘버'], isFormat: true },
        { id: 'W-C0001', kind: 'word', name: '공통단어', abbr: 'CMNW', ver: 1, status: 'active', syn: [], forbid: [], isFormat: false },
        { id: 'D-1', kind: 'domain', name: '번호V20', abbr: '', ver: 1, status: 'active' },
      ];
      const ctx = { dict, open: [], policy: defaultCheckPolicy(), classes: [], groups: [], types };
      // [F-373][T-P3-008] 결과마다 분해 결과(decomp) — 용어 · 엔터티 용어만(같이 검사하는 행 포함 — @neodb/rules decompSummary), 그 밖은 null
      const want = checkItems(items, ctx).map((w, i) => ({ ...w, decomp: decompSummary(items[i]!, { ...ctx, batch: items }) }));
      expect(r.body).toEqual({ policyVer: 3, blocking: true, results: want });
      expect((r.body.results as Array<{ decomp: unknown }>)[3]!.decomp).toEqual({ parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '번호', abbr: 'NO', ok: true }], abbr: 'CUST_NO', unknown: [], sus: false });
      expect((r.body.results as Array<{ decomp: unknown }>)[0]!.decomp).toBeNull();
      const res = r.body.results as Array<{ key: string; problems: Array<{ msg: string; lvl: string }> }>;
      expect(res.map((x) => x.key)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
      expect(res[0]!.problems).toContainEqual({ f: 'name', msg: '같은 이름이 사전에 있음(W-1) — 변경으로', lvl: 'block' });
      expect(res[2]!.problems.some((p) => p.msg.startsWith('미등록 단어: 주소'))).toBe(true);
      expect(res[4]!.problems).toContainEqual({ f: 'name', msg: "금칙어 — '번호'을(를) 쓰세요", lvl: 'block' });
      expect(res[6]!.problems.filter((p) => p.lvl === 'block').map((p) => p.msg)).toEqual(['같이 작성 중인 행과 이름이 겹침']);
    });

    it('[TP2201b-01][D-036] 결재 중 신규와 겹침 — 볼 수 있으면 번호, 못 보면 번호 없이(막음은 같음) · docId 문서는 볼 수 있을 때만 뺀다', async () => {
      const d = await submit('tmod', [{ key: 'x', kind: 'word', op: 'add', name: '겹침단어', abbr: 'OVLP' }]);
      const item = [{ key: 'k', kind: 'word', name: '겹침단어', abbr: 'OVLP2' }];
      const msgs = async (who: string, docId?: string) => ((await check(who, item, docId)).body.results as Array<{ problems: Array<{ msg: string; lvl: string }> }>)[0]!.problems.filter((p) => p.lvl === 'block').map((p) => p.msg);
      expect(await msgs('tda')).toEqual([`${d.id}에서 같은 이름을 신청 중`]); // 결재선
      expect(await msgs('tmod')).toEqual([`${d.id}에서 같은 이름을 신청 중`]); // 신청자
      expect(await msgs('tmodin')).toEqual(['같은 이름으로 다른 신청이 진행 중입니다']); // 볼 수 없음 — 번호 · 신청자 없음
      expect(JSON.stringify((await check('tmodin', item)).body)).not.toContain(d.id);
      expect(await msgs('tmod', d.id)).toEqual([]); // 내 신청을 고쳐 다시 검사
      expect(await msgs('tmodin', d.id)).toEqual(['같은 이름으로 다른 신청이 진행 중입니다']); // 볼 수 없는 문서의 docId는 무시
    });

    it('[F-362] 결재 중 항목은 검사 항목과 같은 종류만 — 다른 종류(못 보는 문서)의 번호 대신 같은 종류 문서 번호', async () => {
      // tmod는 못 보는 다른 종류(코드) 같은 이름 — 단어였다면 분해(TP2202b-01)에도 쓰여 약어 조합이 바뀌므로 코드로. 단어 섞임 순서는 단위 시험(openFor)
      const a = await submit('tbiz', [{ key: 'c', kind: 'code', op: 'add', name: '고객번호', abbr: 'CUST_NO_CD', after: { ownType: 'CHAR', ownLength: 1, values: [{ value: '1', meaning: '일' }] } }]);
      const b = await submit('tmod', [{ key: 't', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' }]);
      const r = await check('tmod', [{ key: 't', kind: 'term', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' }]);
      const ps = (r.body.results as Array<{ problems: Array<{ msg: string; lvl: string }> }>)[0]!.problems.filter((p) => p.lvl === 'block').map((p) => p.msg);
      expect(ps).toEqual([`${b.id}에서 같은 이름을 신청 중`]);
      expect(JSON.stringify(r.body)).not.toContain(a.id);
    });

    it('[TP2202b-01] 결재 중 신규 단어를 분해에 쓴다 — 그 단어를 포함한 용어는 미등록이 아니라 승인 전 경고(막음 아님) · 같은 용어 신청 201', async () => {
      await submit('tmod', [{ key: 'w', kind: 'word', op: 'add', name: '대기구성', abbr: 'PENDW' }]);
      const term = { key: 't', kind: 'term', name: '대기구성번호', abbr: 'PENDW_NO', dom: '번호V20' };
      for (const who of ['tmod', 'tmodin']) { // 문서를 못 보는 사람(tmodin)도 분해는 같다 — 번호는 문구에 없다
        const r = await check(who, [term]);
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        expect(r.body, who).toMatchObject({ blocking: false, results: [{ key: 't', problems: [{ f: 'name', msg: '승인 전 단어: 대기구성', lvl: 'warn' }] }] });
      }
      const s = await req('POST', '/approvals', { who: 'tmodin', body: newBody([{ ...term, op: 'add' }]) });
      expect(s.status, JSON.stringify(s.body)).toBe(201);
    });

    it('[TP2202b-02] 가드 뒤 DB에서 신청 권한이 회수되면 서비스 재검사가 403 FORBIDDEN_STALE_PERMISSION — 판정 없이 멈춘다', async () => {
      const body = { items: [{ key: 'r', kind: 'word', name: '회수단어', abbr: 'REVW' }] };
      expect((await check('tstale', body.items)).status).toBe(200); // 회수 전 — 허용
      await pg.owner.pool.query(`delete from iam.user_roles where user_id = 'tstale'`);
      // HTTP: 가드가 지금 역할을 보므로 가드에서 403 FORBIDDEN
      expect((await check('tstale', body.items)).body).toMatchObject({ code: 'FORBIDDEN' });
      // 가드를 지난 뒤(가드가 본 실행자 = 회수 전 값) — 서비스가 지금 DB로 다시 보고 403 FORBIDDEN_STALE_PERMISSION(approvals F-351 시험과 같은 방식)
      const svc = api.app.get(DictCheckService, { strict: false });
      const staleActor = { id: 'tstale', name: '시험 tstale', roles: ['modeler'], systems: ['ERP'], status: 'active', kind: 'in', pwTemp: false } as unknown as Actor;
      const out = await svc.check(staleActor, body).then((v) => ({ ok: v }), (e: { getStatus(): number; getResponse(): J }) => ({ status: e.getStatus(), body: e.getResponse() }));
      expect(out).toMatchObject({ status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION', detail: { perm: 'dict.request' } } });
      expect('ok' in out).toBe(false); // 판정 결과(results · blocking) 없음
      // 권한이 있는 실행자는 같은 경로로 판정을 받는다
      await expect(svc.check({ ...(staleActor as object), id: 'tmod' } as Actor, body)).resolves.toMatchObject({ policyVer: 3, results: [{ key: 'r' }] });
    });

    it('[F-365] 공통 표준 항목을 바꾸는 신청은 막음 — 미리 검사 · 신청 재검사 둘 다(목업 문구)', async () => {
      const item = { key: 'c', kind: 'word', op: 'change', id: 'W-C0001', name: '공통단어', abbr: 'CMNW' };
      const r = await check('tmod', [item]);
      expect(r.body).toMatchObject({ blocking: true, results: [{ key: 'c', problems: [{ f: 'name', msg: COMMON_LOCKED_MSG, lvl: 'block' }] }] });
      const org = await check('tmod', [{ key: 'o', kind: 'word', op: 'change', id: 'W-1', name: '고객', abbr: 'CUST' }]);
      expect(org.body).toMatchObject({ blocking: false });
      const s = await req('POST', '/approvals', { who: 'tmod', body: newBody([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-C0001', itemVer: 1, name: '공통단어', abbr: 'CMNW' }]) });
      expect(s.status).toBe(400);
      expect(s.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items', detail: { items: [{ key: 'c', problems: [{ msg: COMMON_LOCKED_MSG, lvl: 'block' }] }] } });
    });

    it('[D-036] 신청 재검사 — 막음이 있으면 400(detail.items) · 문서 없음, 경고만이면 201', async () => {
      const before = (await pg.db.select().from(schema.documents)).length;
      const bad = await req('POST', '/approvals', { who: 'tmod', body: newBody([{ key: 't', kind: 'term', op: 'add', name: '고객주소', abbr: 'CUST_ADDR', dom: '번호V20' }]) });
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items', detail: { items: [{ key: 't' }] } });
      expect(String((bad.body.detail as J).reason)).toContain('미등록 단어: 주소');
      expect((await pg.db.select().from(schema.documents)).length).toBe(before);
      await submit('tmod', [{ key: 'w', kind: 'word', op: 'add', name: '경고단어', abbr: 'CUSTY' }]); // 비슷한 약어 경고만
    });

    it('[F-409][T-P3-008] 미리 검사 바뀐 칸(chg) — 주면 원본 대비 새 위반만(기존 약어 규칙 위반은 설명만 바꾸면 막지 않음), 안 주면 전체 검사', async () => {
      await W('W-BAD', '옛약어', 'BAD_AB');
      const base = { key: 'c', kind: 'word', op: 'change', id: 'W-BAD', name: '옛약어', abbr: 'BAD_AB', desc: '새 설명' };
      const full = await check('tmod', [base]);
      expect(full.status, full.raw).toBe(200);
      expect(full.body.blocking).toBe(true);
      const r = await check('tmod', [{ ...base, chg: ['description'] }]);
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ blocking: false });
      expect((await check('tmod', [{ ...base, chg: 'description' }])).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items[0].chg' });
    });

    it('[TP3008-02 · F-373] 분해 결과(decomp)도 검사와 같은 최종 행 · 같은 묶음 — 같은 묶음에서 단어 이름만 바꾸고 약어를 생략해도 원본 약어로 자동 채움', async () => {
      await W('W-RN', '옛구성', 'RNWD');
      const items = [
        { key: 'w', kind: 'word', op: 'change', id: 'W-RN', name: '새구성', chg: ['name'] },
        { key: 't', kind: 'term', op: 'add', name: '새구성번호', abbr: 'RNWD_NO', dom: '번호V20' },
      ];
      const r = await check('tmod', items);
      expect(r.status, r.raw).toBe(200);
      const res = r.body.results as Array<{ key: string; problems: Array<{ f: string; lvl: string; msg: string }>; decomp: { abbr: string; parts: Array<{ w: string; abbr: string }>; unknown: string[] } | null }>;
      // 고치기 전: 검사는 원본 약어(RNWD)를 합친 행으로 보는데 decomp는 요청 본문(약어 없음)이라 '?_NO'
      expect(res[1]!.decomp).toMatchObject({ abbr: 'RNWD_NO', unknown: [] });
      expect(res[1]!.decomp!.parts[0]).toMatchObject({ w: '새구성', abbr: 'RNWD' });
      // 검사도 같은 약어를 기대한다 — 신청 약어 RNWD_NO에 약어 불일치 · 미등록 막음이 없다
      expect(res[1]!.problems.filter((p) => p.lvl === 'block')).toEqual([]);
      expect(res[0]!.decomp).toBeNull();
    });

    it('[TP3007-01 · F-414 · F-398 · F-402][T-P3-008] 신청 검사 = 반영 판정 — 대상 명시적 비움 · 모르는 시스템 · 없는 그룹 id · 정수 상한은 신청에서 400', async () => {
      await W('W-SYS', '전용단어', 'SYSW', { scope: 'system', targetSystem: 'ERP' });
      const chgItem = (after: J) => ({ key: 'c', kind: 'word', op: 'change', itemId: 'W-SYS', itemVer: 1, name: '전용단어', abbr: 'SYSW', after });
      const bad = async (items: unknown[], want: string) => {
        const s = await req('POST', '/approvals', { who: 'tmod', body: newBody(items) });
        expect(s.status, JSON.stringify(s.body)).toBe(400);
        expect(JSON.stringify(s.body)).toContain(want);
      };
      await bad([chgItem({ targetSystem: null })], '시스템 전용인데 대상 시스템이 없음');
      await bad([chgItem({ targetSystem: 'NOPE' })], "대상 시스템 'NOPE'이 없음");
      await bad([{ key: 'n', kind: 'word', op: 'add', name: '공통새말', abbr: 'CMNEW', after: { targetSystem: 'ERP' } }], '기관 공통인데 대상 시스템이 있음');
      await bad([{ key: 'd', kind: 'domain', op: 'add', name: '번호V30', abbr: '', after: { dataType: 'VARCHAR', length: 30, groupId: 'G-NOPE' } }], "도메인 그룹 'G-NOPE'이 없음");
      await bad([{ key: 'd', kind: 'domain', op: 'add', name: '번호V31', abbr: '', after: { dataType: 'VARCHAR', length: 2147483648 } }], 'items[0].after.length');
      // 범위만 common으로(대상 생략 = 대상 없음 — F-952)는 통과
      const ok = await req('POST', '/approvals', { who: 'tmod', body: newBody([chgItem({ scope: 'common' })]) });
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    });

    it('입력 검사 — 0건 · 501건 · 키 겹침 · 모르는 종류 · 모르는 칸 400, 본문 아님 400 VALIDATION_MALFORMED', async () => {
      const one = { key: 'a', kind: 'word', name: '가' };
      expect((await check('tmod', [])).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items', message: '검사하지 않았습니다. 항목은 한 번에 1 ~ 500건입니다. 나눠서 검사하세요' });
      expect((await check('tmod', Array.from({ length: 501 }, (_, i) => ({ ...one, key: `k${i}` })))).status).toBe(400);
      expect((await check('tmod', [one, one])).body).toMatchObject({ field: 'items', message: '검사하지 않았습니다. 항목 키가 겹칩니다. 행마다 다른 키를 주세요' });
      expect((await check('tmod', [{ ...one, kind: 'table' }])).body).toMatchObject({ field: 'items[0].kind' });
      expect((await check('tmod', [{ ...one, zz: 1 }])).body).toMatchObject({ field: 'items[0].zz' });
      expect((await req('POST', '/dictionary/check', { who: 'tmod', body: [1] })).body).toMatchObject({ code: 'VALIDATION_MALFORMED' });
      expect((await check('tmod', [{ key: 'e', kind: 'word', name: '' }])).body).toMatchObject({ blocking: true, results: [{ key: 'e', problems: [{ msg: '이름이 비어 있음' }] }] });
    });
  });

  describe('변경 내역(dictionaryListChanges)', () => {
    async function applied(id: string, key: string, daysAgo: number, items: Array<{ key: string; kind: string; op: string; name: string; abbr?: string; itemId?: string; itemVer?: number; before?: J | null; after: J }>, by = 'tda') {
      const at = new Date(Date.now() - daysAgo * 86_400_000);
      await pg.owner.db.insert(schema.documents).values({ id, type: 'dict', step: 'done', line: ['da'], req: 'tmod', key, title: id, why: '반영', doneAt: at, createdAt: at } as never);
      await pg.owner.db.insert(schema.docItems).values(items.map((it, i) => ({ docId: id, seq: i + 1, status: 'applied', abbr: '', ...it })) as never);
      await pg.owner.db.insert(schema.docHistory).values([{ docId: id, at, step: 'da', act: 'submit', who: 'tmod' }, { docId: id, at, step: 'da', act: 'approve', who: by }] as never);
    }
    beforeAll(async () => {
      await applied('REQ-2026-9001', 'b-h1', 1, [
        { key: 'a', kind: 'word', op: 'add', name: '이력단어', abbr: 'HISW', after: { id: 'W-H1', name: '이력단어', abbr: 'HISW', ver: 1 } },
        { key: 'c', kind: 'word', op: 'change', name: '고객', itemId: 'W-1', itemVer: 1, before: { name: '고객', description: '옛 설명', ver: 1 }, after: { name: '고객', description: '새 설명', ver: 2 } },
      ]);
      await applied('REQ-2026-9002', 'dict-direct:r-1', 2, [
        { key: 'r', kind: 'word', op: 'retire', name: '보완단어', itemId: 'W-H2', itemVer: 1, before: { name: '보완단어', status: 'active', ver: 1 }, after: { name: '보완단어', status: 'retired', ver: 2 } },
      ], 'tda');
      await applied('REQ-2026-9003', 'b-h3', 40, [{ key: 'o', kind: 'word', op: 'add', name: '오래된단어', after: { id: 'W-H3', name: '오래된단어', ver: 1 } }]);
    });
    const list = (who: string, qs = '') => req('GET', `/dictionary/changes${qs}`, { who });

    it('[T-P2-202b] 활성 계정 9개 200 · 기한 만료 · 사용 중지는 세션이 끊겨 401(서비스 재검사 403은 단위 시험)', async () => {
      const got: Record<string, number> = {};
      for (const who of [...NINE, 'texp', 'tstop']) got[who] = (await list(who)).status;
      expect(got).toEqual({ tadm: 200, tda: 200, tda2: 200, tmod: 200, tmodin: 200, town: 200, taud: 200, tview: 200, tbiz: 200, texp: 401, tstop: 401 });
    });

    it('[D-036] 기본(최근 30일) — 최근 순 · 칸별 전후 · 반영 구분(직접 등록 dict-direct: = direct) · total · base · since', async () => {
      const r = await list('tview');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const b = r.body as { items: J[]; total: number; base: number; since: string };
      expect(b.items.map((x) => [x.docId, x.item, x.act, x.origin])).toEqual([
        ['REQ-2026-9001', '고객', 'change', 'approved'], ['REQ-2026-9001', '이력단어', 'add', 'approved'], ['REQ-2026-9002', '보완단어', 'retire', 'direct'],
      ]);
      expect(b).toMatchObject({ total: 3, base: 3 });
      expect(new Date(b.since).getTime()).toBeLessThan(Date.now() - 29 * 86_400_000);
      expect(b.items[0]).toMatchObject({ itemId: 'W-1', ver: 2, req: 'tmod', reqName: '시험 tmod', by: 'tda', byName: '시험 tda', pub: null, fields: [{ field: 'description', before: '옛 설명', after: '새 설명' }] });
      expect(b.items[1]).toMatchObject({ itemId: 'W-H1', fields: [] });
    });

    it('[D-036] 필터 · 쪽 — act · per · q(낱말 AND · 신청번호) · page · limit · 10,000건 상한 · 잘못된 값 400', async () => {
      const ids = async (qs: string) => ((await list('tmod', qs)).body.items as J[]).map((x) => `${x.docId}/${x.item}`);
      expect(await ids('?act=add')).toEqual(['REQ-2026-9001/이력단어']);
      expect(await ids('?act=retire')).toEqual(['REQ-2026-9002/보완단어']);
      expect(await ids('?act=publish')).toEqual([]);
      expect(await ids('?per=7&act=add')).toEqual(['REQ-2026-9001/이력단어']);
      expect(await ids('?per=all&act=add')).toEqual(['REQ-2026-9001/이력단어', 'REQ-2026-9003/오래된단어']);
      expect(await ids('?q=9002')).toEqual(['REQ-2026-9002/보완단어']);
      expect(await ids('?q=이력 hisw')).toEqual(['REQ-2026-9001/이력단어']);
      const p2 = await list('tmod', '?limit=2&page=2');
      expect(p2.body).toMatchObject({ total: 3, base: 3 });
      expect((p2.body.items as J[]).map((x) => x.item)).toEqual(['보완단어']);
      const q = await list('tmod', '?q=고객&act=all');
      expect(q.body).toMatchObject({ total: 1, base: 3 });
      expect((await list('tmod', '?page=51&limit=200')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'page', message: '목록을 불러오지 않았습니다. 10,000건 뒤 쪽은 볼 수 없습니다. 기간이나 검색어로 좁혀 보세요' });
      expect((await list('tmod', '?act=zz')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'act' });
      expect((await list('tmod', '?per=9')).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'per' });
      expect((await list('tmod', '?limit=0')).status).toBe(400);
    });
  });
});
