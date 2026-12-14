import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import type { Role } from '@neodb/domain';
import { ApprovalsService } from '../../src/approvals/approvals.service.js';
import type { ModelEffectsPort, ModelRecheckResult } from '../../src/approvals/model-effects.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P2-G6F11 통합 — 사전 신청 · 결재 규칙(실제 DB · 실제 반영 포트): 먼저 들어온 신청 충돌 코드 · 신청 시점 경고 저장 · 자기 승인 감사 종류 · DA 승인 재검사.
 * 추적 ID: BH-dictionary-197 · 198 · BH-approvals-107 · 114 · 115 · 123 · 127.
 */
const D = schema.documents, I = schema.docItems, H = schema.docHistory, R = schema.itemReservations, O = schema.outboxEvents, AE = schema.auditEvents;
type Method = 'GET' | 'POST' | 'PUT';
interface MkUser { roles?: Role[]; systems?: string[]; kind?: 'in' | 'out' }
const ACCOUNTS: Record<string, MkUser> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tmodin: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  tmulti: { roles: ['modeler', 'da'], systems: ['ERP'] },
};
type Doc = { id: string; rev: number; step: string; line: { steps: string[] }; items: Array<{ key: string; name: string; status: string; rejectWhy: string | null; after: Record<string, unknown> | null }> } & Record<string, unknown>;

describe('통합: 사전 신청 · 결재 규칙(T-P2-G6F11)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; ifMatch?: string | number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && (url === '/approvals' || url.startsWith('/systems'))) headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const word = (name: string, o: Record<string, unknown> = {}) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr: `GF${++seq}`, after: { eng: `Gf ${seq}`, description: `${name} 설명` }, ...o });
  const newBody = (items: unknown[]) => ({ type: 'dict', basket: `g6f11-${++seq}`, title: `신청 ${seq}`, why: '업무 용어 추가', items });
  const create = (who: string, items: unknown[]) => req('POST', '/approvals', { who, body: newBody(items) });
  async function submit(who: string, items: unknown[]): Promise<Doc> {
    const r = await create(who, items);
    expect(r.status, r.raw).toBe(201);
    return r.body as unknown as Doc;
  }
  const getDoc = async (who: string, id: string) => (await req('GET', `/approvals/${id}`, { who })).body as unknown as Doc;
  const act = async (who: string, id: string, kind: 'approve' | 'reject' | 'reject-items', body: unknown = {}) =>
    req('POST', `/approvals/${id}/${kind}`, { who, ifMatch: (await getDoc(who, id)).rev, body });
  const histOf = (id: string) => pg.db.select({ act: H.act, step: H.step, who: H.who, self: H.self, why: H.why, items: H.items }).from(H).where(eq(H.docId, id)).orderBy(H.id);
  const auditOf = async (id: string) => (await pg.owner.db.select({ act: AE.act, why: AE.why, actor: AE.actorId }).from(AE).where(like(AE.target, `%(${id})`)).orderBy(AE.id)).map((a) => a.act);
  const docCount = async () => (await pg.db.select({ id: D.id }).from(D)).length;
  async function setPolicy(finalDict: boolean, selfAppr: boolean) {
    const p = (await req('GET', '/approval-policy', { who: 'tadm' })).body as { ver: number; finalDict: boolean; selfAppr: boolean };
    if (p.finalDict === finalDict && p.selfAppr === selfAppr) return;
    const r = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p.ver, body: { finalDict, selfAppr, why: '시험 정책' } });
    expect(r.status, r.raw).toBe(200);
    // 느슨해지는 칸은 관리 변경 확인 요청(T-P4-102 · R-01) — 기관 담당자(town)가 확인해야 적용된다
    const ar = r.body.adminRequest as { id: string } | null;
    if (ar) {
      const c = await req('POST', `/admin-requests/${ar.id}/confirm`, { who: 'town', ifMatch: 1 });
      expect(c.status, c.raw).toBe(200);
      expect(c.body).toMatchObject({ applied: true });
    }
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    ck.tadm = (await api.login('tadm', PW)).cookie!;
    const s = await req('POST', '/systems', { who: 'tadm', body: { code: 'ERP', name: 'ERP 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(s.status, s.raw).toBe(201);
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      if (id !== 'tadm') await addUser(pg.db, { id, roles: o.roles ?? [] });
      await pg.db.update(schema.users).set({ kind: o.kind ?? 'in', name: `시험 ${id}`, ...(o.kind === 'out' ? { until: '2099-12-31' } : {}) }).where(eq(schema.users.id, id));
      for (const systemCode of (o.systems ?? []).filter((x) => x !== '전체')) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
  }, 180_000);

  afterAll(async () => {
    await api?.close();
    await pg?.stop();
  });

  /* ---------- 5. 사전 신청 ---------- */

  it('[BH-dictionary-198] 같은 이름을 다른 신청이 먼저 올렸으면 400이 아니라 409 CONFLICT_DUPLICATE + ‘다른 신청이 먼저 들어왔습니다 — {이름}. …’, 문서 · 예약을 만들지 않는다', async () => {
    await setPolicy(true, true);
    const first = await submit('tda', [word('충돌말')]);
    const before = await docCount();
    const r = await create('tmod', [word('충돌말'), word('무관말')]); // 약어가 달라 예약 키는 안 겹친다 — 신청 검사(같은 이름 신청 중)에서 걸린다
    expect(r.status, r.raw).toBe(409);
    expect(r.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'items', message: '다른 신청이 먼저 들어왔습니다 — 충돌말. 그 항목을 바구니에서 빼고 다시 신청하세요', detail: { items: ['w-충돌말'] } });
    expect(await docCount()).toBe(before);
    // 예약 키(같은 이름 · 같은 약어)가 겹쳐도 같은 코드 · 같은 문구
    const firstAbbr = (await pg.db.select({ abbr: I.abbr }).from(I).where(eq(I.docId, first.id)))[0]!.abbr;
    const r2 = await create('tmod', [word('충돌말', { abbr: firstAbbr })]);
    expect(r2.status, r2.raw).toBe(409);
    expect(r2.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'items', message: '다른 신청이 먼저 들어왔습니다 — 충돌말. 그 항목을 바구니에서 빼고 다시 신청하세요', detail: { items: ['w-충돌말'] } });
    expect((await pg.db.select({ d: R.docId }).from(R).where(eq(R.nameKey, '충돌말'))).map((x) => x.d)).toEqual([first.id]);
  });

  it('[BH-dictionary-198] 다른 막음(형식 · 규칙 위반)은 그대로 400 VALIDATION_FORMAT — 충돌만 409로 바뀐다', async () => {
    const r = await create('tmod', [word('소문자약어', { abbr: 'bad abbr!' })]);
    expect(r.status, r.raw).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items' });
  });

  it('[BH-dictionary-197] 신청 시점 경고를 문서 항목에 저장(doc_items.after.warnAtSubmit) — 경고 없는 항목에는 없고, 응답 after에는 싣지 않는다(닫힌 계약)', async () => {
    const d = await submit('tmod', [word('시험형말', { after: { eng: 'Fmt Word', description: '형식단어 시험', isFormat: true } }), word('시험올말', { after: { eng: 'Plain Word', description: '경고 없는 단어' } })]);
    const rows = await pg.db.select({ name: I.name, after: I.after }).from(I).where(eq(I.docId, d.id)).orderBy(I.seq);
    const by = Object.fromEntries(rows.map((x) => [x.name, (x.after ?? {}) as Record<string, unknown>]));
    expect(by['시험형말']!.warnAtSubmit).toEqual(['형식단어 — 연결할 도메인분류를 고르면 도메인 등록 때 바로 씁니다']);
    expect(by['시험올말']!.warnAtSubmit, JSON.stringify(by['시험올말'])).toBeUndefined();
    // 항목 after에는 서버 칸이 새지 않는다 — 신청 시점 경고는 최상위 warnAtSubmit 칸으로만(계약 G6F15 · 구현 G6F16)
    for (const doc of [d, await getDoc('tda', d.id)]) {
      expect(JSON.stringify(doc.items)).not.toContain('warnAtSubmit');
      expect((doc as unknown as { warnAtSubmit: unknown }).warnAtSubmit).toEqual([{ key: 'w-시험형말', name: '시험형말', problems: ['형식단어 — 연결할 도메인분류를 고르면 도메인 등록 때 바로 씁니다'] }]);
      expect(doc.items.find((x) => x.name === '시험형말')!.after).toMatchObject({ isFormat: true });
    }
  });

  it('[TPG6F11-04][BH-dictionary-198] 예약 충돌(같은 이름 · 약어) + 규칙 위반이 함께면 409가 아니라 400 VALIDATION_FORMAT — 막음이 모두 ‘같은 항목 신청 중’일 때만 409', async () => {
    const first = await submit('tda', [word('섞임말')]);
    const abbr = (await pg.db.select({ abbr: I.abbr }).from(I).where(eq(I.docId, first.id)))[0]!.abbr;
    const before = await docCount();
    // 다른 항목의 규칙 위반과 섞임
    const mixed = await create('tmod', [word('섞임말', { abbr }), word('섞임규칙', { abbr: 'bad abbr!' })]);
    expect(mixed.status, mixed.raw).toBe(400);
    expect(mixed.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items' });
    expect(((mixed.body.detail as { items: Array<{ key: string }> }).items).map((x) => x.key).sort()).toEqual(['w-섞임규칙', 'w-섞임말']);
    // 같은 항목에 충돌 + 규칙 위반(영문명 없음은 경고지만 이름 규칙 위반은 막음)
    const self = await create('tmod', [word('섞임말', { abbr, after: { eng: 'x', description: 'y', synonyms: ['섞임말'] } }), word('섞임 규칙!', { abbr: 'MIXRULE' })]);
    expect(self.status, self.raw).toBe(400);
    // 충돌뿐이면 409
    const only = await create('tmod', [word('섞임말', { abbr })]);
    expect(only.status, only.raw).toBe(409);
    expect(only.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { items: ['w-섞임말'] } });
    expect(await docCount()).toBe(before);
  });

  it('[TPG6F11-R1-02][BH-dictionary-198] 변경 신청(수정 대상)의 예약 충돌 + 다른 항목의 규칙 위반 → 400이고 detail.items에 두 항목 모두(충돌 항목은 ‘다른 신청이 먼저’ 이유로)', async () => {
    await pg.owner.db.insert(schema.words).values({ id: 'W-R102', src: 'org', name: '예약말', abbr: 'RSVW', chosung: '', eng: 'Reserved Word', description: '예약 충돌 시험' } as never);
    const chg = (key: string, eng: string) => ({ key, kind: 'word', op: 'change', itemId: 'W-R102', itemVer: 1, name: '예약말', abbr: 'RSVW', after: { eng } });
    await submit('tda', [chg('c0', 'First Change')]);
    const mixed = await create('tmod', [chg('c1', 'Second Change'), word('예약규칙', { abbr: 'bad abbr!' })]);
    expect(mixed.status, mixed.raw).toBe(400);
    expect(mixed.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items' });
    const items = (mixed.body.detail as { items: Array<{ key: string; problems: Array<{ lvl: string; msg: string }> }> }).items;
    expect(items.map((i) => i.key).sort()).toEqual(['c1', 'w-예약규칙']);
    expect(items.find((i) => i.key === 'c1')!.problems).toEqual([expect.objectContaining({ lvl: 'block', msg: expect.stringContaining('다른 신청이 먼저') })]);
    // 충돌뿐이면 그대로 409
    const only = await create('tmod', [chg('c2', 'Third Change')]);
    expect(only.status, only.raw).toBe(409);
    expect(only.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { items: ['c2'] } });
  });

  it('[TPG6F11-08][BH-dictionary-197] 클라이언트가 after.warnAtSubmit을 보내도 저장하지 않는다 — 신청 시점 경고는 서버 검사 결과로만', async () => {
    const d = await submit('tmod', [
      word('꾸민말', { after: { eng: 'Fake Word', description: '경고 없는 단어', warnAtSubmit: ['클라이언트가 꾸민 경고'] } }),
      word('꾸민형말', { after: { eng: 'Fake Format', description: '형식단어', isFormat: true, warnAtSubmit: ['가짜'] } }),
    ]);
    const rows = await pg.db.select({ name: I.name, after: I.after }).from(I).where(eq(I.docId, d.id)).orderBy(I.seq);
    const by = Object.fromEntries(rows.map((x) => [x.name, (x.after ?? {}) as Record<string, unknown>]));
    expect(by['꾸민말']!.warnAtSubmit, JSON.stringify(by['꾸민말'])).toBeUndefined();
    expect(by['꾸민형말']!.warnAtSubmit).toEqual(['형식단어 — 연결할 도메인분류를 고르면 도메인 등록 때 바로 씁니다']);
  });

  /* ---------- 4. 결재 규칙 ---------- */

  it('[BH-approvals-107] 자기 승인 — 감사 종류가 ‘DA 승인’이 아니라 ‘자기 승인’(사유 · self) · 이력 self · 최종 단계 추가', async () => {
    await setPolicy(false, true);
    const d = await submit('tmulti', [word('자기말')]);
    const r = await act('tmulti', d.id, 'approve', { why: 'G6F11 자기 승인 사유' });
    expect(r.status, r.raw).toBe(200);
    expect(r.body).toMatchObject({ step: 'final' });
    const acts = await auditOf(d.id);
    expect(acts, acts.join(' | ')).toContain('자기 승인');
    expect(acts).not.toContain('DA 승인');
    const row = (await pg.owner.db.select({ why: AE.why, after: AE.after }).from(AE).where(and(like(AE.target, `%(${d.id})`), eq(AE.act, '자기 승인'))))[0]!;
    expect(row.why).toBe('G6F11 자기 승인 사유');
    expect(row.after).toMatchObject({ self: true, step: 'final' });
    const hist = await histOf(d.id);
    expect(hist.map((h) => [h.act, h.self])).toEqual([['submit', false], ['approve', true], ['attach_final', true]]);
    // [TPG6F11-03] 감사 목록 API — 분류 self · ‘자기 승인’ 필터(목업 audit.html 29줄 칩)에 나온다
    const list = await req('GET', '/audit/events?kind=self&limit=50', { who: 'tadm' });
    expect(list.status, list.raw).toBe(200);
    const mine = (list.body.items as Array<{ act: string; kind: string | null; target: string; why: string }>).filter((e) => e.target.includes(d.id));
    expect(mine).toEqual([expect.objectContaining({ act: '자기 승인', kind: 'self', why: 'G6F11 자기 승인 사유' })]);
    const appr = await req('GET', '/audit/events?kind=appr&limit=200', { who: 'tadm' });
    // 목업 audit.html 55줄: 결재 이력 행은 f = 'appr' + (h.self ? ' self' : '') — 자기 승인 행은 ‘자기 승인’ 칩과 ‘결재’ 칩 둘 다에 나온다
    // (82줄 r.f.split(' ').includes(kind)). T-P4-APL APPR_AUDIT_ACTS가 목업대로 ‘자기 승인’을 결재 칩에 넣는다.
    expect(appr.status, appr.raw).toBe(200);
    const apprMine = (appr.body.items as Array<{ act: string; target: string; why: string }>).filter((e) => e.target.includes(d.id) && e.act === '자기 승인');
    expect(apprMine, '결재 칩에도 자기 승인 행이 정확히 한 건').toEqual([expect.objectContaining({ act: '자기 승인', why: 'G6F11 자기 승인 사유' })]);
    // 남의 문서 승인은 그대로 ‘DA 승인’
    await setPolicy(true, true);
    const o = await submit('tmod', [word('남의말')]);
    expect((await act('tda', o.id, 'approve')).status).toBe(200);
    expect(await auditOf(o.id)).toContain('DA 승인');
    expect(await auditOf(o.id)).not.toContain('자기 승인');
  });

  it('[BH-approvals-115] DA 승인도 지금 사전 기준으로 재검사 — 같은 약어가 먼저 반영됐으면 승인하지 않고 409 CONFLICT_STATE(detail.recheck) · 이력 recheck_fail · 감사 ‘재검사 실패’ · 단계 · rev 그대로', async () => {
    await setPolicy(true, true);
    const first = word('약어가');
    const d5 = await submit('tmodin', [first]);
    const d6 = await submit('tmod', [word('약어나', { abbr: first.abbr })]);
    expect((await act('tda', d5.id, 'approve')).status).toBe(200);
    expect((await act('town', d5.id, 'approve')).status).toBe(200);
    expect((await pg.db.select({ abbr: schema.words.abbr }).from(schema.words).where(eq(schema.words.name, '약어가')))[0]?.abbr).toBe(first.abbr);
    const before = await getDoc('tda', d6.id);
    const r = await act('tda', d6.id, 'approve');
    expect(r.status, r.raw).toBe(409);
    expect(r.body).toMatchObject({ code: 'CONFLICT_STATE' });
    const recheck = (r.body.detail as { recheck: Array<{ key: string; message: string }> }).recheck;
    expect(recheck.map((p) => p.key)).toEqual(['w-약어나']);
    const after = await getDoc('tda', d6.id);
    expect([after.step, after.rev]).toEqual(['da', before.rev]);
    const hist = await histOf(d6.id);
    expect(hist.map((h) => [h.act, h.step])).toEqual([['submit', 'da'], ['recheck_fail', 'da']]);
    expect(hist[1]!.why).toContain('w-약어나');
    expect(await auditOf(d6.id)).toContain('재검사 실패');
    // 응답 이력 라벨(화면 ‘재검사 실패. 승인 취소’의 근거 act)
    expect((after.history as Array<{ act: string }>).map((h) => h.act)).toContain('recheck_fail');
    // 통과하는 문서의 DA 승인은 그대로 다음 단계로
    const ok = await submit('tmod', [word('통과말')]);
    expect((await act('tda', ok.id, 'approve')).body).toMatchObject({ step: 'final' });
  });

  it('[BH-approvals-114] 모델 문서 DA 승인도 제출 사본을 재검사 — 실패면 승인하지 않고 409 · 이력 recheck_fail(단계 da 그대로), 통과면 최종 단계로', async () => {
    const svc = api.app.get(ApprovalsService) as unknown as { model: ModelEffectsPort };
    const real = svc.model;
    let next: ModelRecheckResult = { ok: false, problems: [{ key: '부서.부서유형', message: '연결한 용어 신청이 반려됨', grp: 'std' }, { key: '부서.부서명', message: '물리에 반영 대기', grp: 'sync' }] };
    const calls: string[] = [];
    svc.model = { ...real, recheckBeforeConfirm: async (_tx, doc) => { calls.push(doc.id); return next; }, confirm: real.confirm.bind(real), backToEdit: real.backToEdit.bind(real) };
    try {
      const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F11 재검사' } })).body.id as string;
      const id = 'REQ-2026-9114';
      // 제출 사본(새 model 문서는 사본이 붙어야 한다 — documents_snapshot_ck · legacy guard)
      const snap = (await pg.owner.pool.query<{ id: string }>(
        `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, '{}'::jsonb, 0, 'tmod', 1) returning id`, [area, 'b'.repeat(64)])).rows[0]!.id;
      await pg.owner.db.insert(D).values({
        id, type: 'model', step: 'da', line: ['da', 'final'], systemCode: 'ERP', policyVer: 0, req: 'tmod', cc: [], key: `model:${area}:1`, area, modelVer: 1, title: 'G6F11 모델 확정', why: '재검사 시험',
        snapshotId: snap, snapshotHash: 'b'.repeat(64), snapshotLegacy: false,
      } as never);
      await pg.owner.db.insert(H).values({ docId: id, step: 'da', act: 'submit', who: 'tmod', why: '재검사 시험' });
      const r = await act('tda', id, 'approve');
      expect(r.status, r.raw).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: '부서.부서유형', message: '연결한 용어 신청이 반려됨', grp: 'std' }, { key: '부서.부서명', grp: 'sync' }] } });
      // F-841 — 이력 사유 = 목업 approvals.html 895줄(알림과 같은 나눔). 무엇이 막았는지는 감사에 남긴다
      expect((await getDoc('tda', id)).history as Array<{ act: string; why: string }>).toContainEqual(expect.objectContaining({ act: 'recheck_fail', why: '제출 모델 미준수 1건 · 논리 · 물리 미동기화 1건' }));
      expect((await pg.owner.pool.query<{ why: string }>("select why from audit.events where act = '재검사 실패' and target like $1", ['%(' + id + ')'])).rows[0]!.why).toContain('연결한 용어 신청이 반려됨');
      expect(calls).toEqual([id]);
      expect((await getDoc('tda', id)).step).toBe('da');
      expect((await histOf(id)).map((h) => [h.act, h.step])).toEqual([['submit', 'da'], ['recheck_fail', 'da']]);
      expect(await auditOf(id)).toContain('재검사 실패');
      next = { ok: true };
      const ok = await act('tda', id, 'approve');
      expect(ok.status, ok.raw).toBe(200);
      expect(ok.body).toMatchObject({ step: 'final' });
    } finally {
      svc.model = real;
    }
  });

  /* ---------- 3. 반려 항목 ---------- */

  it('[BH-approvals-123][BH-approvals-127] 항목 반려 → 항목 status · rejectWhy · 반려자 · 예약 해제 · 이력 items(건수) · 알림 outbox items, 문서 반려 → 예약 전부 해제 · 알림', async () => {
    await setPolicy(true, true);
    const d = await submit('tmod', [word('반려가'), word('남김나')]);
    const r = await act('tda', d.id, 'reject-items', { why: 'G6F11 항목 반려 사유', items: ['w-반려가'] });
    expect(r.status, r.raw).toBe(200);
    const body = r.body as unknown as Doc;
    expect(body.items.find((x) => x.key === 'w-반려가')).toMatchObject({ status: 'rejected', rejectWhy: 'G6F11 항목 반려 사유' });
    const row = (await pg.db.select({ by: I.rejectedBy, at: I.rejectedAt }).from(I).where(and(eq(I.docId, d.id), eq(I.key, 'w-반려가'))))[0]!;
    expect(row.by).toBe('tda');
    expect(row.at).toBeInstanceOf(Date);
    // 반려자 · 단계(BH-approvals-057)는 화면이 이력의 reject_items 행에서 만든다 — 그 행에 항목 키 · 실행자 · 단계가 있다
    const h = (body.history as Array<{ act: string; step: string; who: string; whoName?: string; items: string[] }>).find((x) => x.act === 'reject_items')!;
    expect(h).toMatchObject({ step: 'da', who: 'tda', whoName: '시험 tda', items: ['w-반려가'] });
    expect((await pg.db.select({ key: R.itemKey }).from(R).where(eq(R.docId, d.id))).map((x) => x.key)).toEqual(['w-남김나']);
    const note = (await pg.owner.db.select({ payload: O.payload }).from(O).where(eq(O.bizKey, `appr:${d.id}:${body.rev}:notify`)))[0]!.payload as Record<string, unknown>;
    expect(note).toMatchObject({ docId: d.id, act: 'reject_items', req: 'tmod', items: ['w-반려가'] });
    // 문서 반려 — 남은 예약 전부 해제 · 신청자에게 알림
    const rj = await act('tda', d.id, 'reject', { why: 'G6F11 문서 반려' });
    expect(rj.status, rj.raw).toBe(200);
    expect(rj.body).toMatchObject({ step: 'rejected' });
    expect(await pg.db.select({ key: R.itemKey }).from(R).where(eq(R.docId, d.id))).toEqual([]);
    const note2 = (await pg.owner.db.select({ payload: O.payload }).from(O).where(eq(O.bizKey, `appr:${d.id}:${(rj.body as { rev: number }).rev}:notify`)))[0]!.payload as Record<string, unknown>;
    expect(note2).toMatchObject({ act: 'reject', to: 'rejected', req: 'tmod' });
  });
});
