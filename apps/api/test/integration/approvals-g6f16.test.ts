import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, like } from 'drizzle-orm';
import * as Y from 'yjs';
import { appendYdocUpdates, schema } from '@neodb/db';
import { addEntity, createDoc } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { APPR_ATTACH_FINAL_WHY, apprActLabel, type Role } from '@neodb/domain';
// worker의 실제 훑기 · 짓기(판정 투영) — 사전 문서가 끝난 뒤 다시 판정되는지 실제 경로로 본다(F-704)
import { runJudgeBuild, type JudgeBuildData } from '../../../worker/src/judge/build.js';
import { applyScanPlan, planScan, runJudgeScan } from '../../../worker/src/judge/scan.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P2-G6F16 통합 — 결재 계약 구현(실제 DB · 실제 반영 포트): 참여 판정 · 의견 · 상세 선택 칸(n · approveBlock · impact · warnAtSubmit · recheck · rulesVerAtSubmit) ·
 * 목록 n · handledAny · 서버 이력 final_unassigned · 사전 검색 · 상세 · 검사 문맥의 새 칸 · 사전 문서가 끝날 때 투영 낡음 처리.
 * 추적 ID: BH-approvals-023 · 027 · 046 · 047 · 053 · 081 · 086 · 087 · 090 · 108 · 115 · 118 · 158 · 165 · BH-dictionary-058 · 191 · F-695 · F-704.
 */
const D = schema.documents, H = schema.docHistory, O = schema.outboxEvents, AE = schema.auditEvents;
type Method = 'GET' | 'POST' | 'PUT';
interface MkUser { roles?: Role[]; systems?: string[]; kind?: 'in' | 'out' }
const ACCOUNTS: Record<string, MkUser> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  tdac: { roles: ['da'], systems: ['ERP'] }, // 의견만 남기고 권한을 잃는 계정
  tdax: { roles: ['da'], systems: ['ERP'] }, // 승인한 뒤 권한을 잃는 계정
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tmodin: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  tmulti: { roles: ['modeler', 'da'], systems: ['ERP'] },
  tview: { roles: [], systems: ['ERP'], kind: 'out' },
  tnew: { roles: ['modeler'], systems: ['ERP'] }, // 결재 이력이 하나도 없는 계정
  tmo: { roles: ['modeler'], systems: ['ERP'] }, // 시험 안에서만 owner(최종 승인 권한)를 더 받는 신청자(TPG6F16-03)
};
type Hist = { at: string; step: string; act: string; label: string; who: string; whoName?: string; forId: string | null; self: boolean; why: string; items: string[] };
type Doc = { id: string; rev: number; step: string; type: string; n?: number; approveBlock?: string; history: Hist[]; actions: { approve: boolean }; items: Array<{ key: string; name: string; after: Record<string, unknown> | null }> } & Record<string, unknown>;

describe('통합: 결재 계약 구현(T-P2-G6F16)', () => {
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
  const word = (name: string, o: Record<string, unknown> = {}) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr: `GS${++seq}`, after: { eng: `Gs ${seq}`, description: `${name} 설명` }, ...o });
  const newBody = (items: unknown[]) => ({ type: 'dict', basket: `g6f16-${++seq}`, title: `신청 ${seq}`, why: '업무 용어 추가', items });
  async function submit(who: string, items: unknown[]): Promise<Doc> {
    const r = await req('POST', '/approvals', { who, body: newBody(items) });
    expect(r.status, r.raw).toBe(201);
    return r.body as unknown as Doc;
  }
  const getDoc = async (who: string, id: string) => (await req('GET', `/approvals/${id}`, { who })).body as unknown as Doc;
  const act = async (who: string, id: string, kind: 'approve' | 'reject' | 'reject-items' | 'withdraw', body: unknown = {}) =>
    req('POST', `/approvals/${id}/${kind}`, { who, ifMatch: (await getDoc(who, id)).rev, body });
  const comment = (who: string, id: string, body: unknown) => req('POST', `/approvals/${id}/comments`, { who, body });
  const histOf = (id: string) => pg.db.select({ act: H.act, step: H.step, who: H.who, self: H.self, why: H.why, items: H.items }).from(H).where(eq(H.docId, id)).orderBy(H.id);
  const auditOf = async (id: string) => (await pg.owner.db.select({ act: AE.act }).from(AE).where(like(AE.target, `%(${id})`)).orderBy(AE.id)).map((a) => a.act);
  const listIds = async (who: string, box: string) => {
    const r = await req('GET', `/approvals?box=${box}&limit=200`, { who });
    expect(r.status, r.raw).toBe(200);
    return { ids: (r.body.items as Array<{ id: string }>).map((x) => x.id), body: r.body as { items: Array<{ id: string; n?: number }>; handledAny?: boolean } };
  };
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
  const dropRoles = (id: string) => pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, id));
  const setRoles = async (id: string, roles: Role[]) => { await dropRoles(id); for (const role of roles) await pg.db.insert(schema.userRoles).values({ userId: id, role }); };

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

  /* ---------- 2. 의견 남기기 ---------- */

  it('[BH-approvals-090][BH-approvals-158] 의견 남기기 — 201 이력 행(act comment · label 의견 · 앞뒤 공백 뺀 글) · 단계 · rev 그대로 · 감사 · 신청자가 아니면 알림 outbox 한 건', async () => {
    await setPolicy(true, true);
    const d = await submit('tmod', [word('의견말')]);
    const r = await comment('tda', d.id, { text: '  도메인 길이를 다시 확인해 주세요  ' });
    expect(r.status, r.raw).toBe(201);
    expect(r.body).toMatchObject({ step: 'da', act: 'comment', label: '의견', who: 'tda', whoName: '시험 tda', forId: null, self: false, why: '도메인 길이를 다시 확인해 주세요', items: [] });
    expect(Number.isNaN(Date.parse(String(r.body.at)))).toBe(false);
    expect(Object.keys(r.body).sort()).toEqual(['act', 'at', 'forId', 'items', 'label', 'self', 'step', 'who', 'whoName', 'why']);
    const after = await getDoc('tmod', d.id);
    expect([after.step, after.rev]).toEqual(['da', d.rev]);
    expect(after.history.map((h) => [h.act, h.label, h.why])).toEqual([['submit', '신청', '업무 용어 추가'], ['comment', '의견', '도메인 길이를 다시 확인해 주세요']]);
    expect(await auditOf(d.id)).toContain('의견');
    const box = await pg.owner.db.select({ payload: O.payload }).from(O).where(like(O.bizKey, `appr:${d.id}:comment:%`));
    expect(box.map((b) => b.payload)).toEqual([expect.objectContaining({ docId: d.id, act: 'comment', req: 'tmod', by: 'tda', text: '도메인 길이를 다시 확인해 주세요' })]);
    // 신청자가 쓴 의견은 알림을 만들지 않는다. 같은 글을 두 번 보내면 두 줄(멱등 키 없음)
    expect((await comment('tmod', d.id, { text: '확인했습니다' })).status).toBe(201);
    expect((await comment('tmod', d.id, { text: '확인했습니다' })).status).toBe(201);
    expect((await pg.owner.db.select({ k: O.bizKey }).from(O).where(like(O.bizKey, `appr:${d.id}:comment:%`))).length).toBe(1);
    expect((await histOf(d.id)).filter((h) => h.act === 'comment').length).toBe(3);
    // 의견이 달린 뒤에도 읽을 때 받은 rev로 승인된다(If-Match를 깨지 않는다)
    const ok = await req('POST', `/approvals/${d.id}/approve`, { who: 'tda', ifMatch: d.rev, body: {} });
    expect(ok.status, ok.raw).toBe(200);
  });

  it('[BH-approvals-090] 의견 판정 순서 — 볼 수 없는 문서 404(글이 틀려도) → 끝난 문서 · 모델 문서 409 CONFLICT_STATE → 글 400(field text)', async () => {
    const d = await submit('tmod', [word('순서말')]);
    // 볼 수 없는 사람(결재선 · 신청자 아님) — 글이 비어도 404가 먼저
    expect((await comment('tview', d.id, { text: '' })).status).toBe(404);
    expect((await comment('tview', d.id, { text: '보임?' })).body).toMatchObject({ code: 'NOT_FOUND' });
    expect((await comment('tda', 'REQ-2026-0000', { text: '없는 문서' })).status).toBe(404);
    // 글 400
    for (const [body, code] of [[{ text: '' }, 'VALIDATION_REQUIRED_INPUT'], [{ text: '   ' }, 'VALIDATION_REQUIRED_INPUT'], [{}, 'VALIDATION_REQUIRED_INPUT'], [{ text: 'x'.repeat(201) }, 'VALIDATION_REQUIRED_INPUT'],
      [{ text: 3 }, 'VALIDATION_MALFORMED'], [{ text: 'ok', more: 1 }, 'VALIDATION_MALFORMED'], [[], 'VALIDATION_MALFORMED']] as const) {
      const r = await comment('tda', d.id, body);
      expect([r.status, r.body.code], JSON.stringify(body)).toEqual([400, code]);
    }
    expect((await comment('tda', d.id, { text: '' })).body).toMatchObject({ field: 'text', message: '의견을 입력해야 합니다' });
    expect((await comment('tda', d.id, { text: 'x'.repeat(201) })).body).toMatchObject({ field: 'text', message: '의견은 200자까지 입력할 수 있습니다' });
    // 끝난 문서(회수) — 글이 틀려도 409가 먼저
    expect((await act('tmod', d.id, 'withdraw', { why: '다시 올림' })).status).toBe(200);
    const done = await comment('tmod', d.id, { text: '' });
    expect([done.status, done.body.code], done.raw).toEqual([409, 'CONFLICT_STATE']);
    expect((await histOf(d.id)).some((h) => h.act === 'comment')).toBe(false);
  });

  it('[F-695][BH-approvals-090] 의견 글 경계 — 200자(UTF-16 단위, domain apprCommentText)는 저장 · 201자는 400 · 이모지 100자(200단위) 저장 · 101자 400 · NUL 문자는 400(저장하지 않음)', async () => {
    const d = await submit('tmod', [word('경계말')]);
    const EMO = String.fromCodePoint(0x1f600); // UTF-16 2단위 · 코드 포인트 1
    const NUL = String.fromCharCode(0);
    expect((await comment('tda', d.id, { text: 'x'.repeat(200) })).status).toBe(201);
    expect((await comment('tda', d.id, { text: EMO.repeat(100) })).status).toBe(201);
    const over = await comment('tda', d.id, { text: EMO.repeat(101) }); // 코드 포인트로는 101자(스키마 통과)지만 domain 판정(UTF-16 202)이 기준
    expect([over.status, over.body.code, over.body.field], over.raw).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'text']);
    // 앞뒤 공백을 빼기 전 길이로 센다(domain — 목업 maxlength)
    expect((await comment('tda', d.id, { text: ` ${'x'.repeat(200)}` })).status).toBe(400);
    const nul = await comment('tda', d.id, { text: `가${NUL}나` });
    expect([nul.status, nul.body.field], nul.raw).toEqual([400, 'text']);
    expect((await histOf(d.id)).filter((h) => h.act === 'comment').map((h) => h.why.length)).toEqual([200, 200]);
  });

  /* ---------- 1. 참여 판정 ---------- */

  it('[BH-approvals-090][TPG6F15-01] 의견만 남긴 뒤 결재선 권한이 회수된 계정 → 상세 404 · 목록 제외 · 의견도 404. 승인한 계정(APPR_PART_ACTS)은 그대로 본다', async () => {
    await setPolicy(true, true);
    const d = await submit('tmod', [word('참여말')]);
    expect((await comment('tdac', d.id, { text: '의견만 남김' })).status).toBe(201);
    expect((await act('tdax', d.id, 'approve')).status).toBe(200); // da → final
    for (const who of ['tdac', 'tdax']) expect((await listIds(who, 'all')).ids, who).toContain(d.id);
    await dropRoles('tdac');
    await dropRoles('tdax');
    try {
      // 의견만 남긴 계정 — 다른 열람 근거가 없다
      expect((await req('GET', `/approvals/${d.id}`, { who: 'tdac' })).status).toBe(404);
      for (const box of ['all', 'queue', 'mine', 'cc']) expect((await listIds('tdac', box)).ids, box).not.toContain(d.id);
      expect((await comment('tdac', d.id, { text: '또 의견' })).status).toBe(404);
      // 승인 행이 있는 계정 — 참여자
      expect((await req('GET', `/approvals/${d.id}`, { who: 'tdax' })).status).toBe(200);
      expect((await listIds('tdax', 'all')).ids).toContain(d.id);
      // 신청자 · 최종 승인자는 그대로
      expect((await req('GET', `/approvals/${d.id}`, { who: 'tmod' })).status).toBe(200);
      expect((await req('GET', `/approvals/${d.id}`, { who: 'town' })).status).toBe(200);
    } finally {
      await setRoles('tdac', ['da']);
      await setRoles('tdax', ['da']);
    }
  });

  /* ---------- 6. 목록 handledAny · n ---------- */

  it('[BH-approvals-027][BH-approvals-023] 목록 handledAny — 처리 행(APPR_PART_ACTS)이 있는 계정만 true(신청 · 의견 · 서버 이력은 세지 않음) · 쪽 · box와 상관없이 같은 값 · 항목 n = 신청 항목 수', async () => {
    const d = await submit('tnew', [word('건수가'), word('건수나'), word('건수다')]);
    expect((await comment('tnew', d.id, { text: '내 의견' })).status).toBe(201);
    for (const box of ['queue', 'mine', 'all', 'cc']) expect((await listIds('tnew', box)).body.handledAny, box).toBe(false);
    expect((await listIds('tview', 'queue')).body.handledAny).toBe(false);
    // tda는 앞 시험에서 승인했다
    for (const box of ['queue', 'mine', 'all']) expect((await listIds('tda', box)).body.handledAny, box).toBe(true);
    expect((await req('GET', '/approvals?box=all&limit=1', { who: 'tda' })).body.handledAny).toBe(true);
    const row = (await listIds('tnew', 'mine')).body.items.find((x) => x.id === d.id)!;
    expect(row.n).toBe(3);
    // 회수(withdraw)는 처리 행이다
    expect((await act('tnew', d.id, 'withdraw', { why: '회수' })).status).toBe(200);
    expect((await listIds('tnew', 'queue')).body.handledAny).toBe(true);
    // 항목별 반려된 항목도 n에 포함
    const e = await submit('tmod', [word('건수라'), word('건수마')]);
    expect((await act('tda', e.id, 'reject-items', { items: ['w-건수라'], why: '반려' })).status).toBe(200);
    expect((await getDoc('tmod', e.id)).n).toBe(2);
  });

  /* ---------- 4. approveBlock ---------- */

  it('[BH-approvals-108] approveBlock — 자기 승인 비허용이면 self · 허용인데 신청자가 아닌 최종 승인자가 없으면 no_final(실행도 같은 이유로 403) · 그 밖에는 칸 없음', async () => {
    // ① 비허용 정책 — 내 신청 · DA 권한 있음
    await setPolicy(false, false);
    const a = await submit('tmulti', [word('막힘가')]);
    const mine = await getDoc('tmulti', a.id);
    expect([mine.actions.approve, mine.approveBlock]).toEqual([false, 'self']);
    expect((await req('POST', `/approvals/${a.id}/approve`, { who: 'tmulti', ifMatch: mine.rev, body: { why: '자기 승인' } })).status).toBe(403);
    // 남의 신청을 보는 DA · DA 권한이 없는 신청자에게는 칸이 없다
    expect('approveBlock' in (await getDoc('tda', a.id))).toBe(false);
    const b = await submit('tmod', [word('막힘나')]);
    expect('approveBlock' in (await getDoc('tmod', b.id))).toBe(false);
    // ② 허용 정책인데 최종 승인자(owner)가 없다 → no_final, 실행 403(같은 함수)
    await setPolicy(false, true);
    await dropRoles('town');
    try {
      const c = await submit('tmulti', [word('막힘다')]);
      const v = await getDoc('tmulti', c.id);
      expect([v.actions.approve, v.approveBlock]).toEqual([false, 'no_final']);
      const run = await req('POST', `/approvals/${c.id}/approve`, { who: 'tmulti', ifMatch: v.rev, body: { why: '자기 승인' } });
      expect([run.status, run.body.message], run.raw).toEqual([403, '자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요']);
      // ③ 최종 승인자가 생기면 승인 가능 → 칸 없음, 실행 200
      await setRoles('town', ['owner']);
      const v2 = await getDoc('tmulti', c.id);
      expect([v2.actions.approve, 'approveBlock' in v2]).toEqual([true, false]);
      expect((await req('POST', `/approvals/${c.id}/approve`, { who: 'tmulti', ifMatch: v2.rev, body: { why: '자기 승인' } })).status).toBe(200);
      // 끝났거나 다른 단계(final)면 칸 없음
      expect('approveBlock' in (await getDoc('tmulti', c.id))).toBe(false);
    } finally {
      await setRoles('town', ['owner']);
      await setPolicy(true, true);
    }
  });

  it('[BH-approvals-108][TPG6F16-03] 최종 승인 권한만 가진 신청자가 자기 문서의 DA 단계 — 상세 approveBlock 없음, 실행 403도 자기 승인 문구가 아닌 단계 문구(상세와 같은 판정 함수 · 같은 결과)', async () => {
    await setPolicy(true, false);
    await setRoles('tmo', ['modeler', 'owner']);
    try {
      const a = await submit('tmo', [word('막힘라')]);
      const v = await getDoc('tmo', a.id);
      expect([v.step, v.actions.approve, 'approveBlock' in v]).toEqual(['da', false, false]);
      const run = await req('POST', `/approvals/${a.id}/approve`, { who: 'tmo', ifMatch: v.rev, body: { why: '자기 승인' } });
      expect(run.status, run.raw).toBe(403);
      expect(run.body.message).toMatch(/^지금 단계\(.+\)를 처리할 수 있는 결재자만 승인할 수 있습니다$/);
      expect((run.body.detail as { self?: boolean } | undefined)?.self).toBeUndefined();
      // 자기 승인 허용 · 최종 승인자가 자기뿐이어도(no_final 조건) DA 단계 승인 자격이 없으니 같은 단계 문구
      await setPolicy(true, true);
      await dropRoles('town');
      const v2 = await getDoc('tmo', a.id);
      expect('approveBlock' in v2).toBe(false);
      const run2 = await req('POST', `/approvals/${a.id}/approve`, { who: 'tmo', ifMatch: v2.rev, body: { why: '자기 승인' } });
      expect([run2.status, run2.body.message], run2.raw).toEqual([403, run.body.message]);
    } finally {
      await setRoles('town', ['owner']);
      await setRoles('tmo', ['modeler']);
      await setPolicy(true, true);
    }
  });

  /* ---------- 3 · 5. recheck · n · warnAtSubmit · impact ---------- */

  it('[BH-approvals-046][BH-approvals-047][BH-approvals-087] 사전 문서 상세 — recheck(ApprovalRecheckDict: 항목별 오늘 검사 결과, 반려 항목 제외) · warnAtSubmit · impact · n. dict.request가 없는 최종 승인자도 읽는다. 끝나면 recheck 없음', async () => {
    await setPolicy(true, true);
    const first = word('재검가');
    const d1 = await submit('tmodin', [first]);
    const d2 = await submit('tmod', [word('재검나', { abbr: first.abbr }), word('재검다'), word('재검형', { after: { eng: 'Fmt Word', description: '형식단어 시험', isFormat: true } })]);
    // 처음에는 막음 없음(경고만) — 항목 순서대로, 모든 항목이 실린다
    const v0 = await getDoc('tda', d2.id);
    const rc0 = v0.recheck as { rulesVer: number; items: Array<{ key: string; problems: Array<{ f: string; msg: string; lvl: string }> }> };
    expect(rc0.rulesVer).toBeGreaterThanOrEqual(1);
    expect(Object.keys(rc0).sort()).toEqual(['items', 'rulesVer']);
    expect(rc0.items.map((x) => x.key)).toEqual(v0.items.map((x) => x.key));
    expect(rc0.items.flatMap((x) => x.problems).filter((p) => p.lvl === 'block')).toEqual([]);
    expect(v0.n).toBe(3);
    expect(v0.warnAtSubmit).toContainEqual({ key: 'w-재검형', name: '재검형', problems: ['형식단어 — 연결할 도메인분류를 고르면 도메인 등록 때 바로 씁니다'] });
    const warnN = (v0.warnAtSubmit as unknown[]).length;
    expect((v0.impact as Array<{ key: string; isNew: boolean; use: number; deps: string[]; warn: string[] }>).map((x) => [x.key, x.isNew, x.use])).toEqual(v0.items.map((x) => [x.key, true, 0]));
    // [BH-approvals-081][T-P3-008] 사전 문서도 신청 시점 검수 기준 판(0022 check_ver)을 싣는다 — 신청 직후라 오늘 판과 같다. 기록 없는 옛 문서는 null(‘신청 시점 기록 없음’)
    expect(v0.rulesVerAtSubmit).toBe(rc0.rulesVer);
    await pg.owner.pool.query('update appr.documents set check_ver = null where id = $1', [d1.id]);
    expect((await getDoc('tda', d1.id)).rulesVerAtSubmit).toBeNull();
    // 같은 약어가 먼저 반영되면 그 항목만 막음
    expect((await act('tda', d1.id, 'approve')).status).toBe(200);
    expect((await act('town', d1.id, 'approve')).status).toBe(200);
    // 최종 승인자(town — dict.request 없음)가 볼 수 있는 단계로 넘긴 뒤 읽는다
    const chk = await req('POST', '/dictionary/check', { who: 'town', body: { items: [] } });
    expect(chk.status).toBe(403);
    const blockedOf = (v: Doc) => (v.recheck as typeof rc0).items.filter((x) => x.problems.some((p) => p.lvl === 'block')).map((x) => x.key);
    expect(blockedOf(await getDoc('tda', d2.id))).toEqual(['w-재검나']);
    // 막힌 항목을 반려하면 recheck에서 빠진다(반려 항목 제외) → 승인 → 최종 승인자가 읽는다
    expect((await act('tda', d2.id, 'reject-items', { items: ['w-재검나'], why: '약어 겹침' })).status).toBe(200);
    expect((await act('tda', d2.id, 'approve')).status).toBe(200);
    const fin = await getDoc('town', d2.id);
    expect(fin.step).toBe('final');
    expect((fin.recheck as typeof rc0).items.map((x) => x.key)).toEqual(fin.items.map((x) => x.key).filter((k) => k !== 'w-재검나'));
    expect(fin.n).toBe(3);
    // 끝난 문서 — recheck 없음, 나머지는 그대로
    expect((await act('town', d2.id, 'approve')).status).toBe(200);
    const done = await getDoc('town', d2.id);
    expect([done.step, 'recheck' in done, done.n, (done.warnAtSubmit as unknown[]).length]).toEqual(['done', false, 3, warnN]);
    // 볼 수 없는 사람에게는 문서 자체가 404(칸이 새지 않는다)
    expect((await req('GET', `/approvals/${d2.id}`, { who: 'tview' })).status).toBe(404);
  });

  it('[BH-approvals-086][BH-approvals-165][BH-approvals-081][BH-approvals-023] 모델 문서 상세 — recheck(ApprovalRecheckModelDoc: 제출 사본을 오늘 기준으로) · n = 제출 사본의 엔터티 수(지운 것 제외) · rulesVerAtSubmit · 사전 칸(impact · warnAtSubmit) 없음. 사본 없는 옛 문서는 n 0 · recheck 없음', async () => {
    const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F16 모델' } })).body.id as string;
    const body = { entities: [
      { id: 'e1', name: '부서', phys: 'TB_DEPT', attrs: [{ id: 'a1', name: '부서모름값', phys: '', type: 'V', len: 10 }] },
      { id: 'e2', name: '지운것', phys: 'TB_GONE', attrs: [], del: { at: '2026-12-08T00:00:00Z', by: 'tmod', grp: 'g1' } },
      { id: 'e3', name: '직원', phys: 'TB_EMP', attrs: [] },
    ], relations: [] };
    const snap = (await pg.owner.pool.query<{ id: string }>(
      `insert into model.snapshots (area_id, ver, hash, body, seq, "by", check_ver) values ($1, 1, $2, $3::jsonb, 0, 'tmod', 3) returning id`, [area, 'c'.repeat(64), JSON.stringify(body)])).rows[0]!.id;
    const id = 'REQ-2026-9116';
    await pg.owner.db.insert(D).values({
      id, type: 'model', step: 'da', line: ['da', 'final'], systemCode: 'ERP', policyVer: 0, req: 'tmod', cc: [], key: `model:${area}:1`, area, modelVer: 1, title: 'G6F16 모델 확정', why: '재검사 조회',
      snapshotId: snap, snapshotHash: 'c'.repeat(64), snapshotLegacy: false,
    } as never);
    await pg.owner.db.insert(H).values({ docId: id, step: 'da', act: 'submit', who: 'tmod', why: '재검사 조회' });
    const v = await getDoc('tda', id);
    expect(v.n).toBe(2);
    expect(v.rulesVerAtSubmit).toBe(3);
    expect(['impact' in v, 'warnAtSubmit' in v]).toEqual([false, false]);
    const rc = v.recheck as { rulesVer: number; model: { block: number; warn: number; groups: Record<string, { block: number; warn: number }>; rows?: Array<{ grp: string; lvl: string }> } };
    expect(Object.keys(rc).sort()).toEqual(['model', 'rulesVer']);
    expect(Object.keys(rc.model.groups).sort()).toEqual(['name', 'std', 'struct', 'sync']);
    expect(rc.model.block).toBe(Object.values(rc.model.groups).reduce((n, g) => n + g.block, 0));
    expect(rc.model.warn).toBe(Object.values(rc.model.groups).reduce((n, g) => n + g.warn, 0));
    expect(rc.model.block, '미등록 속성이 있는 사본 — 막음 1건 이상').toBeGreaterThan(0);
    expect((await listIds('tda', 'all')).body.items.find((x) => x.id === id)!.n).toBe(2);
    // 모델 문서에는 의견을 남길 수 없다
    const c = await comment('tda', id, { text: '모델 의견' });
    expect([c.status, c.body.code], c.raw).toEqual([409, 'CONFLICT_STATE']);
    // 사본 없는 옛 문서
    const old = 'REQ-2026-9117';
    const area2 = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F16 옛 모델' } })).body.id as string;
    // 0009 이전 문서 흉내 — 이전 판 표시는 새 문서에서 켤 수 없다(보호 트리거). 시험 DB에서만 소유 계정으로 트리거를 잠깐 끄고 넣는다
    await pg.owner.pool.query('alter table appr.documents disable trigger documents_snapshot_legacy_guard');
    try {
      await pg.owner.pool.query(`insert into appr.documents (id, type, step, line, system_code, policy_ver, req, cc, key, area, model_ver, title, why, snapshot_hash, snapshot_legacy)
        values ($1, 'model', 'da', '{da,final}', 'ERP', 0, 'tmod', '{}', $2, $3, 1, '옛 모델', '옛', $4, true)`, [old, `model:${area2}:1`, area2, 'd'.repeat(64)]);
    } finally {
      await pg.owner.pool.query('alter table appr.documents enable trigger documents_snapshot_legacy_guard');
    }
    await pg.owner.db.insert(H).values({ docId: old, step: 'da', act: 'submit', who: 'tmod', why: '옛' });
    const o = await getDoc('tda', old);
    expect([o.n, 'recheck' in o, o.rulesVerAtSubmit ?? null]).toEqual([0, false, null]);
  });

  /* ---------- 8. 이력 ---------- */

  it('[BH-approvals-118] 최종 단계로 넘어갔는데 최종 승인자가 0명이면 서버 이력 final_unassigned(step final · who = 승인자 · 라벨 = domain) + 감사, 있으면 남기지 않는다', async () => {
    await setPolicy(true, true);
    const ok = await submit('tmod', [word('담당가')]);
    expect((await act('tda', ok.id, 'approve')).status).toBe(200);
    expect((await histOf(ok.id)).map((h) => h.act)).toEqual(['submit', 'approve']);
    // 신청 뒤 최종 승인자가 사라짐(신청 때는 결재선 공백 검사를 지났다)
    const d = await submit('tmod', [word('담당나')]);
    await dropRoles('town');
    try {
      const r = await act('tda', d.id, 'approve');
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toMatchObject({ step: 'final', stepApprovers: 0 });
      const hist = await histOf(d.id);
      expect(hist.map((h) => [h.act, h.step, h.who])).toEqual([['submit', 'da', 'tmod'], ['approve', 'da', 'tda'], ['final_unassigned', 'final', 'tda']]);
      const row = (r.body.history as Hist[]).find((h) => h.act === 'final_unassigned')!;
      expect(row.label).toBe(apprActLabel('final', 'final_unassigned'));
      expect(row.label).toBe('최종 승인 담당자 없음 — 담당 지정 필요');
      expect(await auditOf(d.id)).toContain('최종 승인 담당자 없음 — 담당 지정 필요');
    } finally {
      await setRoles('town', ['owner']);
    }
  });

  it('[BH-approvals-115][BH-approvals-114] 재검사 실패 이력 — 라벨 · 감사 종류 모두 domain apprActLabel(‘재검사 실패. 승인 취소’), 자기 승인 이력 사유도 domain 상수', async () => {
    await setPolicy(true, true);
    const first = word('라벨가');
    const d1 = await submit('tmodin', [first]);
    const d2 = await submit('tmod', [word('라벨나', { abbr: first.abbr })]);
    expect((await act('tda', d1.id, 'approve')).status).toBe(200);
    expect((await act('town', d1.id, 'approve')).status).toBe(200);
    const r = await act('tda', d2.id, 'approve');
    expect(r.status, r.raw).toBe(409);
    const v = await getDoc('tda', d2.id);
    expect(v.history.find((h) => h.act === 'recheck_fail')!.label).toBe('재검사 실패. 승인 취소');
    expect(await auditOf(d2.id)).toContain("재검사 실패"); // 감사 종류는 그대로(audit/kinds.ts 결재 칩) — 이력 글자만 domain 라벨
    // 최종 단계의 재검사 실패도 같다 — 다른 약어 충돌을 최종 단계에서 만든다
    const second = word('라벨다');
    const d3 = await submit('tmodin', [second]);
    const d4 = await submit('tmod', [word('라벨라', { abbr: second.abbr })]);
    expect((await act('tda', d4.id, 'approve')).status).toBe(200); // d4 → final(아직 겹치는 사전 항목 없음)
    expect((await act('tda', d3.id, 'approve')).status).toBe(200);
    expect((await act('town', d3.id, 'approve')).status).toBe(200); // d3 반영 — 같은 약어
    const f = await act('town', d4.id, 'approve');
    expect(f.status, f.raw).toBe(409);
    const hist = await histOf(d4.id);
    expect(hist.map((h) => [h.act, h.step])).toEqual([['submit', 'da'], ['approve', 'da'], ['recheck_fail', 'final']]);
    expect((await getDoc('town', d4.id)).step).toBe('final');
    expect(APPR_ATTACH_FINAL_WHY).toBe('자기 승인한 문서는 최종 승인을 거칩니다(R-02)');
  });

  /* ---------- 7. 사전 검색 · 상세 · 검사 문맥 ---------- */

  it('[BH-dictionary-058][BH-dictionary-191] 사전 검색 새 칸(updatedAt · use · pending · pendingDoc · pendingMine · forbidHit · 코드 scope) · 상세 usageTotal · 검사 문맥 linePreview', async () => {
    await setPolicy(true, true);
    const W = schema.words;
    await pg.owner.db.insert(W).values({ id: 'W-S1', src: 'org', name: '검색어가', abbr: 'SRCHA', chosung: '', forbidden: ['금지표현'] } as never);
    await pg.owner.db.insert(W).values({ id: 'W-S2', src: 'org', name: '검색어나', abbr: 'SRCHB', chosung: '' } as never);
    // 진행 중 변경 신청(W-S2) — tmod가 올림
    const d = await submit('tmod', [{ key: 'c-s2', kind: 'word', op: 'change', itemId: 'W-S2', itemVer: 1, name: '검색어나', abbr: 'SRCHB', after: { description: '바꾼 설명' } }]);
    type Row = { id: string; updatedAt?: string; use?: number; pending?: boolean; pendingDoc?: string | null; pendingMine?: boolean; forbidHit?: string | null; scope?: string };
    const search = async (who: string, q: string) => {
      const r = await req('GET', `/dictionary/search?q=${encodeURIComponent(q)}`, { who });
      expect(r.status, r.raw).toBe(200);
      return Object.fromEntries((r.body.items as Row[]).map((x) => [x.id, x]));
    };
    const mine = await search('tmod', '검색어');
    expect(Number.isNaN(Date.parse(mine['W-S1']!.updatedAt!))).toBe(false);
    expect(mine['W-S1']).toMatchObject({ use: 0, pending: false, pendingDoc: null, pendingMine: false, forbidHit: null });
    expect(mine['W-S1']!.scope).toBe('common'); // 적용 범위는 다섯 종류 모두(T-P3-007 · 0022)
    expect(mine['W-S2']).toMatchObject({ pending: true, pendingDoc: d.id, pendingMine: true });
    // 결재선(DA)은 번호를 본다 · 볼 수 없는 사람은 여부만(번호 null)
    expect(await search('tda', '검색어')).toMatchObject({ 'W-S2': { pending: true, pendingDoc: d.id, pendingMine: false } });
    expect(await search('tview', '검색어')).toMatchObject({ 'W-S2': { pending: true, pendingDoc: null, pendingMine: false } });
    // 금칙어로 맞은 항목
    expect((await search('tmod', '금지표현'))['W-S1']).toMatchObject({ forbidHit: '금지표현' });
    // 상세 usageTotal
    const one = await req('GET', '/dictionary/word/W-S1', { who: 'tmod' });
    expect(one.status, one.raw).toBe(200);
    expect([one.body.usages, one.body.usageTotal]).toEqual([[], 0]);
    // 검사 문맥 결재선 미리보기 — 수 · 여부만
    const ctx = await req('GET', '/dictionary/check-context', { who: 'tmod' });
    expect(ctx.status, ctx.raw).toBe(200);
    const das = (await pg.db.select({ u: schema.userRoles.userId }).from(schema.userRoles).where(eq(schema.userRoles.role, 'da'))).length;
    expect(ctx.body.linePreview).toEqual({ da: das, final: true, finalN: 1 });
    await setPolicy(false, true);
    try {
      const c2 = await req('GET', '/dictionary/check-context', { who: 'tmod' });
      expect(c2.body.linePreview).toEqual({ da: das, final: false, finalN: 0 });
      expect(c2.headers.etag, '값이 바뀌면 ETag도 바뀐다').not.toBe(ctx.headers.etag);
    } finally {
      await setPolicy(true, true);
    }
  });

  /* ---------- 10. 사전 문서가 끝날 때 투영 낡음 처리 ---------- */

  it('[F-704][ARCH-13.3] 사전 신청 → 영역 판정 ‘신청 중’(fresh) → 회수 — 같은 트랜잭션에서 머리 stale(알림 전달을 기다리지 않음) → worker 훑기 · 짓기 뒤 ‘미등록’. 반려 · 최종 승인도 머리를 stale로', async () => {
    await setPolicy(true, true);
    const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F16 투영' } })).body.id as string;
    await pg.owner.pool.query(`insert into model.model_versions (area_id, ver, state) values ($1, 1, 'edit') on conflict do nothing`, [area]);
    const doc = createDoc({ systemCode: 'ERP', area, ver: 1 });
    addEntity(doc, { id: 'e1', name: '투영', phys: 'TB_PRJ', attrs: [{ id: 'p1', name: '투영낱말', phys: '', type: 'V', len: 20 }, { id: 'p2', name: '투영둘째', phys: '', type: 'V', len: 20 }, { id: 'p3', name: '투영셋째', phys: '', type: 'V', len: 20 }] });
    await appendYdocUpdates(pg.owner.db, [{ areaId: area, ver: 1, seq: 1, update: Buffer.from(Y.encodeStateAsUpdate(doc)) }]);
    const log = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} } as never;
    const scan = async () => {
      const builds: JudgeBuildData[] = [];
      await runJudgeScan({ db: pg.owner.db, log, sendBuild: async (b) => { builds.push(b); return 'job'; } });
      for (const b of builds) await runJudgeBuild({ db: pg.owner.db, log }, b);
    };
    const head = async () => (await pg.owner.pool.query<{ state: string }>('select state from model.judge_heads where area_id = $1 and ver = 1', [area])).rows[0]?.state;
    const codes = async () => Object.fromEntries((await pg.owner.pool.query<{ item_id: string; code: string }>('select item_id, code from model.attr_idx where area_id = $1', [area])).rows.map((r) => [r.item_id, r.code]));
    await pg.owner.db.insert(schema.words).values({ id: 'W-P0', src: 'org', name: '투영', abbr: 'PRJ', chosung: '' } as never);
    // 단어 신청 세 건(회수 · 반려 · 최종 승인으로 끝낸다)
    const d1 = await submit('tmod', [word('낱말')]);
    const d2 = await submit('tmod', [word('둘째')]);
    const d3 = await submit('tmod', [word('셋째')]);
    await scan();
    expect(await head()).toBe('fresh');
    expect(await codes()).toEqual({ p1: 'W-PEND', p2: 'W-PEND', p3: 'W-PEND' });
    // ① 회수 — 응답이 돌아온 때 이미 stale(알림 outbox는 아직 전달 전)
    expect((await act('tmod', d1.id, 'withdraw', { why: '회수' })).status).toBe(200);
    expect(await head()).toBe('stale');
    await scan();
    expect(await head()).toBe('fresh');
    expect(await codes()).toMatchObject({ p1: 'W-UNREG', p2: 'W-PEND' });
    // ② 반려
    expect((await act('tda', d2.id, 'reject', { why: '반려' })).status).toBe(200);
    expect(await head()).toBe('stale');
    await scan();
    expect(await codes()).toMatchObject({ p2: 'W-UNREG', p3: 'W-PEND' });
    // ③ 최종 승인(반영) — stale → 다시 판정하면 등록된 단어로
    expect((await act('tda', d3.id, 'approve')).status).toBe(200);
    expect(await head()).toBe('fresh'); // 끝나지 않은 승인(DA → 최종)은 판정을 바꾸지 않는다
    expect((await act('town', d3.id, 'approve')).status).toBe(200);
    expect(await head()).not.toBe('fresh');
    await scan();
    expect(await head()).toBe('fresh');
    expect((await codes()).p3).not.toBe('W-PEND');
    // 의견은 머리를 건드리지 않는다
    const d4 = await submit('tmod', [word('넷째')]);
    await scan();
    expect((await comment('tda', d4.id, { text: '의견' })).status).toBe(201);
    expect(await head()).toBe('fresh');
  });

  it('[F-704][TPG6F16-02][TPG6F16-07] 훑기 계획(mark) 뒤 결재가 머리를 stale로 바꾸면 늦게 온 mark는 fresh로 덮지 않는다 · 항목 반려 직후 stale · 전이 롤백이면 머리 그대로', async () => {
    await setPolicy(true, true);
    const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F16 경합' } })).body.id as string;
    await pg.owner.pool.query(`insert into model.model_versions (area_id, ver, state) values ($1, 1, 'edit') on conflict do nothing`, [area]);
    const doc = createDoc({ systemCode: 'ERP', area, ver: 1 });
    addEntity(doc, { id: 'e1', name: '경합', phys: 'TB_RACE', attrs: [{ id: 'q1', name: '경합하나', phys: '', type: 'V', len: 20 }, { id: 'q2', name: '경합두울', phys: '', type: 'V', len: 20 }, { id: 'q3', name: '경합세엣', phys: '', type: 'V', len: 20 }] });
    await appendYdocUpdates(pg.owner.db, [{ areaId: area, ver: 1, seq: 1, update: Buffer.from(Y.encodeStateAsUpdate(doc)) }]);
    const log = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} } as never;
    const builds: JudgeBuildData[] = [];
    const deps = { db: pg.owner.db, log, sendBuild: async (b: JudgeBuildData) => { builds.push(b); return 'job'; } };
    const drain = async () => { for (const b of builds.splice(0)) await runJudgeBuild({ db: pg.owner.db, log }, b); };
    const scan = async () => { await runJudgeScan(deps); await drain(); };
    const head = async () => (await pg.owner.pool.query<{ state: string }>('select state from model.judge_heads where area_id = $1 and ver = 1', [area])).rows[0]?.state;
    const codes = async () => Object.fromEntries((await pg.owner.pool.query<{ item_id: string; code: string }>('select item_id, code from model.attr_idx where area_id = $1', [area])).rows.map((r) => [r.item_id, r.code]));
    await pg.owner.db.insert(schema.words).values({ id: 'W-R0', src: 'org', name: '경합', abbr: 'RACE', chosung: '' } as never);
    const d5 = await submit('tmod', [word('하나'), word('두울')]);
    const d6 = await submit('tmod', [word('세엣')]);
    await scan();
    expect(await head()).toBe('fresh');
    expect(await codes()).toEqual({ q1: 'W-PEND', q2: 'W-PEND', q3: 'W-PEND' });

    // ① 항목 반려 직후 — 문서는 진행 중이어도 반려한 항목 이름의 머리는 같은 트랜잭션에서 stale(리뷰 07)
    expect((await act('tda', d5.id, 'reject-items', { items: ['w-하나'], why: '항목 반려' })).status).toBe(200);
    expect(await head()).toBe('stale');
    await scan();
    expect(await head()).toBe('fresh');
    expect(await codes()).toMatchObject({ q1: 'W-UNREG', q2: 'W-PEND' });

    // ② 전이 실패(롤백) — 머리를 stale로 바꾼 뒤 같은 트랜잭션의 outbox 쓰기가 실패하면 머리도 그대로 fresh(리뷰 07)
    await pg.owner.pool.query(`create or replace function public.g6f16_fail_notify() returns trigger language plpgsql as $$ begin raise exception 'g6f16 시험 — outbox 실패'; end $$`);
    await pg.owner.pool.query(`create trigger g6f16_fail_notify before insert on outbox.events for each row when (new.topic = 'appr.notify') execute function public.g6f16_fail_notify()`);
    try {
      const failed = await act('tmod', d6.id, 'withdraw', { why: '회수' });
      expect(failed.status, failed.raw).toBe(500);
    } finally {
      await pg.owner.pool.query('drop trigger g6f16_fail_notify on outbox.events');
      await pg.owner.pool.query('drop function public.g6f16_fail_notify()');
    }
    expect(await head()).toBe('fresh');
    expect((await getDoc('tmod', d6.id)).step).toBe('da');

    // ③ 계획 → 결재 stale → mark 적용 — 이 영역과 무관한 사전 변경으로 세대만 오르게 해(영향 항목 0) 계획에 mark를 만든다(리뷰 02)
    await pg.owner.db.insert(schema.words).values({ id: 'W-R9', src: 'org', name: '무관말', abbr: 'NREL', chosung: '' } as never);
    const plan = await planScan(pg.owner.db);
    const i = plan.targets.findIndex((t) => t.areaId === area && t.ver === 1);
    expect(plan.decisions[i]).toEqual({ action: 'mark' });
    expect((await act('tmod', d6.id, 'withdraw', { why: '회수' })).status).toBe(200);
    expect(await head()).toBe('stale');
    await applyScanPlan(deps, plan);
    expect(await head(), '계획 뒤 결재가 바꾼 stale을 늦게 온 mark가 fresh로 덮지 않는다').toBe('stale');
    await drain();
    // 다시 훑어 지으면 fresh · 회수된 신청의 이름은 미등록
    await scan();
    expect(await head()).toBe('fresh');
    expect(await codes()).toMatchObject({ q3: 'W-UNREG' });
    // 끼어든 쓰기가 없으면 mark는 그대로 적용된다(세대만 올림)
    await pg.owner.db.insert(schema.words).values({ id: 'W-R8', src: 'org', name: '무관둘', abbr: 'NREL2', chosung: '' } as never);
    const plan2 = await planScan(pg.owner.db);
    expect(plan2.decisions[plan2.targets.findIndex((t) => t.areaId === area && t.ver === 1)]).toEqual({ action: 'mark' });
    expect((await applyScanPlan(deps, plan2)).marked).toBeGreaterThanOrEqual(1);
    expect(await head()).toBe('fresh');
    expect(Number((await pg.owner.pool.query<{ g: string }>('select dict_gen g from model.judge_heads where area_id = $1 and ver = 1', [area])).rows[0]!.g)).toBe(plan2.gens.dict);
  });

  it('[BH-approvals-163][F-729] 신청 본문 area — 볼 수 있는 영역이면 문서 area로 저장 · 응답, 형식 · 없는 · 지운 · 사용 중지 · 범위 밖 영역은 같은 400 VALIDATION_FORMAT(field area) · 문서 안 생김', async () => {
    // 칸이 없으면 지금처럼 영역 없는 사전 신청
    const d0 = await submit('tmod', [word('영역말')]);
    expect(d0.area).toBeNull();
    const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F19 신청 영역' } })).body.id as string;
    const ok = await req('POST', '/approvals', { who: 'tmodin', body: { ...newBody([word('영역하나')]), area } });
    expect(ok.status, ok.raw).toBe(201);
    expect(ok.body.area, ok.raw.slice(0, 600)).toBe(area);
    expect((await pg.db.select({ area: D.area }).from(D).where(eq(D.id, ok.body.id as string))).map((x) => x.area)).toEqual([area]);
    expect((await getDoc('tmodin', ok.body.id as string)) as unknown as { area: string }).toMatchObject({ area });
    const gone = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F19 지운 영역' } })).body.id as string;
    await pg.db.update(schema.areas).set({ deletedAt: new Date(), purgeAt: new Date(Date.now() + 30 * 86_400_000), off: true, offAt: new Date() }).where(eq(schema.areas.id, gone));
    const off = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F19 중지 영역' } })).body.id as string;
    await pg.db.update(schema.areas).set({ off: true, offAt: new Date() }).where(eq(schema.areas.id, off));
    expect((await req('POST', '/approvals', { who: 'tmod', body: { ...newBody([word('영역안')]), area } })).status, '담당 시스템 안 외부 모델러는 신청 가능').toBe(201);
    const before = (await pg.db.select({ id: D.id }).from(D)).length;
    for (const a of ['x', 123, '00000000-0000-4000-8000-000000000000', gone, off]) {
      const r = await req('POST', '/approvals', { who: 'tmodin', body: { ...newBody([word(`영역${++seq}`)]), area: a } });
      expect([r.status, r.body.code, r.body.field], `${String(a)} ${r.raw}`).toEqual([400, 'VALIDATION_FORMAT', 'area']);
    }
    // 범위 밖 — 담당 시스템을 잃은 외부 모델러(열람 범위 = 담당 시스템, model.view 없음)는 같은 400(영역 존재를 드러내지 않음)
    const tid = 'tmod';
    await pg.db.delete(schema.userSystems).where(eq(schema.userSystems.userId, tid));
    try {
      const r = await req('POST', '/approvals', { who: 'tmod', body: { ...newBody([word('영역밖')]), area } });
      expect([r.status, r.body.code, r.body.field], r.raw).toEqual([400, 'VALIDATION_FORMAT', 'area']);
    } finally {
      await pg.db.insert(schema.userSystems).values({ userId: tid, systemCode: 'ERP' });
    }
    expect((await pg.db.select({ id: D.id }).from(D)).length).toBe(before);
    // D-082 제약(0020) — 영역 없는 사전 문서는 그대로 둔다 · 모델 문서는 여전히 시스템 · 영역이 있어야 한다
    expect((await pg.db.select({ area: D.area }).from(D).where(eq(D.id, d0.id))).map((x) => x.area)).toEqual([null]);
    await expect(pg.owner.pool.query("update appr.documents set type = 'model', system_code = 'ERP', area = null where id = $1", [d0.id])).rejects.toMatchObject({ code: '23514' });
    await expect(pg.owner.pool.query("update appr.documents set system_code = 'ERP' where id = $1", [ok.body.id])).rejects.toMatchObject({ code: '23514' });
  });

  it('[F-735][TPG6F19-01] 같은 멱등 키 재생도 영역 재검사 — 첫 신청 201 → 열람 범위 회수 · 영역 사용 중지 뒤 같은 키는 저장된 201이 아니라 400 VALIDATION_FORMAT(field area)', async () => {
    const send = (key: string, body: unknown) => api.app.inject({ method: 'POST', url: '/api/v1/approvals', headers: { 'idempotency-key': key }, payload: body as object, cookies: { neodb_sid: ck.tmod! } });
    const area = (await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: 'G6F19 재생 영역' } })).body.id as string;
    // ① 열람 범위 회수(담당 시스템 잃음)
    const body1 = { ...newBody([word('재생영역')]), area };
    const key1 = `g6f19-replay-${Math.random()}`;
    const first = await send(key1, body1);
    expect(first.statusCode, first.body).toBe(201);
    expect((await send(key1, body1)).statusCode, '권한이 그대로면 재생 201').toBe(201);
    await pg.db.delete(schema.userSystems).where(eq(schema.userSystems.userId, 'tmod'));
    try {
      const r = await send(key1, body1);
      const b = r.json() as Record<string, unknown>;
      expect([r.statusCode, b.code, b.field], r.body).toEqual([400, 'VALIDATION_FORMAT', 'area']);
    } finally {
      await pg.db.insert(schema.userSystems).values({ userId: 'tmod', systemCode: 'ERP' });
    }
    // ② 영역 사용 중지
    const body2 = { ...newBody([word('재생중지')]), area };
    const key2 = `g6f19-replay-${Math.random()}`;
    expect((await send(key2, body2)).statusCode).toBe(201);
    await pg.db.update(schema.areas).set({ off: true, offAt: new Date() }).where(eq(schema.areas.id, area));
    const r2 = await send(key2, body2);
    const b2 = r2.json() as Record<string, unknown>;
    expect([r2.statusCode, b2.code, b2.field], r2.body).toEqual([400, 'VALIDATION_FORMAT', 'area']);
  });
});
