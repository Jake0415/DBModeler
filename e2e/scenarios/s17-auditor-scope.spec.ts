// S-17 감리 범위 · 조회만 · 외주 · 감리 기한(T-P4-207, 역할 시나리오 QA) — taud(감리) · tview(조회만) · tmod(외주) · texp(기한 지남).
// 정의: docs/impl/01-task-list.md S-17 — 감리: 끝난 문서 · 조회 범위 감사 로그만(진행 중 문서 · 기관 관리 기록 제외),
//   조회만: 내려받기 · 개인정보 컬럼 목록 거부, 외주 · 감리 기한 지나면 권한 없음.
// 기대 근거(목업 = 사양): approvals.html 696줄(볼 수 없는 문서 = ‘문서를 찾을 수 없습니다’) · audit.html(감리 띠 · 범위 밖 없음) ·
//   outputs.html(조회 전용 — 만들기 흐리게 + 이유), login.html(기한 지남 문구), 29-rbac-r2 R-12 · R-14 · R-15, 판정 = packages/rules auditScopeOf · canUser,
//   서버 = T-P4-202(감리 감사 범위 · F-1237 외주 시스템 코드 숨김 · 조회만 out.export 없음).
// - 자료는 모두 API로 만든다(DB 직접 쓰기 없음): tmod 신청 → 완료 · 반려 · 진행 중, RQMS 전용 단어(F-1237).
// - 감리 기한 지남: Admin(tadm)이 사용자 API로 taud의 사용 기한을 어제로 줄인다(줄이기 = 바로 적용) — 열린 세션 · 다시 로그인 모두 거절을 본다. DB 시각 칸 UPDATE 없음.
// - 한 흐름(감리 열람 → 조회만 → 외주 → 기한 지남)이라 차례대로 돈다. 기한 지남은 taud를 못 쓰게 만드므로 맨 끝. 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { apiLogin, makeSystem, ok, requestDict, type Doc } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab } from './collab-server';
import { collabEnvProblem, loginWith, openAs, shot, startFixedCollab, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });
resetScenarioBeforeAll();

const RUN = randomUUID().slice(0, 4).toUpperCase();
const kst = (n = 0): string => new Date(Date.now() + 9 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const idem = () => ({ 'Idempotency-Key': randomUUID() });

const ctxs = new Map<string, APIRequestContext>();
const pages: Page[] = [];
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  if (!ctxs.has(id)) ctxs.set(id, await apiLogin(baseURL, id));
  return ctxs.get(id)!;
}
async function as(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await openAs(browser, baseURL, id);
  await p.setViewportSize({ width: 1600, height: 1000 });
  pages.push(p);
  return p;
}
test.afterEach(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
});
test.afterAll(async () => {
  for (const c of ctxs.values()) await c.dispose().catch(() => undefined);
  ctxs.clear();
});

type ErrBody = { code?: string; message?: string; detail?: Record<string, unknown> };
type AuditList = { items: Array<{ act: string; target: string; actor: { id: string | null } }>; counts: { matched: number }; scope: unknown };
const audit = async (c: APIRequestContext, q = ''): Promise<AuditList> =>
  ok(await c.get(`/api/v1/audit/events?period=all&limit=200${q ? `&q=${encodeURIComponent(q)}` : ''}`), `감사 로그 ${q}`);

// 결재함 · 감사 로그 화면
async function openAppr(p: Page, qs = ''): Promise<void> {
  await p.goto(`/approvals${qs}`);
  await expect(p.locator('#rows')).toBeVisible();
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#rows')).not.toHaveAttribute('aria-busy', 'true');
}
const pn = (p: Page) => p.getByRole('complementary', { name: '결재 문서' });
const auditRows = (p: Page) => p.locator('#ab tr:not(.er):not([aria-hidden="true"])');

const W = {
  // 영문약어는 6자까지(검수 기준 word.abbr.max)
  done: { name: `감리끝${RUN}`, abbr: `QD${RUN}` },
  rej: { name: `감리반${RUN}`, abbr: `QR${RUN}` },
  wait: { name: `감리중${RUN}`, abbr: `QW${RUN}` },
  rq: { name: `요구전용${RUN}`, abbr: `QQ${RUN}` },
};
const S = { done: '', rej: '', wait: '', rqWord: '', area: '', model: '', rqModel: '' };

/** tadm이 사용자를 바꾸고, 확인 요청이 생기면 기관 담당자 town이 확인(실제 API — DB 직접 쓰기 없음). 바뀐 사람의 열린 API 세션은 버린다(세션 회수) */
async function setUser(baseURL: string, id: string, data: Record<string, unknown>): Promise<{ roles: string[]; systems: string[] }> {
  const adm = await api(baseURL, 'tadm');
  const r = await ok<{ adminRequest: { id: string } | null }>(await adm.patch(`/api/v1/users/${id}`, { headers: idem(), data }), `${id} 수정`);
  if (r.adminRequest) {
    const own = await api(baseURL, 'town');
    const x = await ok<{ id: string; rev: number }>(await own.get(`/api/v1/admin-requests/${r.adminRequest.id}`), `${id} 수정 요청`);
    await ok(await own.post(`/api/v1/admin-requests/${x.id}/confirm`, { headers: { 'If-Match': String(x.rev) } }), `${id} 수정 확인`);
  }
  await ctxs.get(id)?.dispose().catch(() => undefined);
  ctxs.delete(id);
  return ok(await adm.get(`/api/v1/users/${id}`), `${id} 읽기`);
}

test.beforeAll('준비 — 시스템 · 완료 · 반려 · 진행 중 문서 · RQMS 전용 단어 · 영역', async ({ baseURL }) => {
  test.setTimeout(300_000);
  await makeSystem(baseURL!, 'ERP', '통합ERP');
  await makeSystem(baseURL!, 'RQMS', '요구사항관리');
  S.done = (await requestDict(baseURL!, `S17 완료 ${RUN}`, [{ key: 'a', kind: 'word', op: 'add', name: W.done.name, abbr: W.done.abbr }])).id;
  const rej: Doc = await requestDict(baseURL!, `S17 반려 ${RUN}`, [{ key: 'b', kind: 'word', op: 'add', name: W.rej.name, abbr: W.rej.abbr }], 'none');
  await ok(await (await api(baseURL!, 'tda')).post(`/api/v1/approvals/${rej.id}/reject`, { headers: { 'If-Match': String(rej.rev) }, data: { why: 'S-17 반려' } }), '반려');
  S.rej = rej.id;
  S.wait = (await requestDict(baseURL!, `S17 진행 ${RUN}`, [{ key: 'c', kind: 'word', op: 'add', name: W.wait.name, abbr: W.wait.abbr }], 'none')).id;
  // 적용 범위 = 다른 시스템(RQMS) 전용 단어(F-1237) — 외주(조회 범위 = 담당 ERP)는 그 시스템 코드를 보면 안 된다
  await requestDict(baseURL!, `S17 다른 시스템 전용 ${RUN}`, [{ key: 'r', kind: 'word', op: 'add', name: W.rq.name, abbr: W.rq.abbr, after: { scope: 'system', targetSystem: 'RQMS' } }]);
  const found = (await ok<{ items: Array<{ id: string; name: string }> }>(await (await api(baseURL!, 'tda')).get(`/api/v1/dictionary/search?q=${encodeURIComponent(W.rq.name)}&limit=20`), 'RQMS 전용 단어')).items;
  S.rqWord = found.find((x) => x.name === W.rq.name)!.id;
  // 조회만 계정이 산출물 화면을 열 영역(ERP) — 내려받기는 승인된 확정본만이라 확정 신청 → DA → 기관 담당자 승인으로 확정본을 만든다(통합ERP 모델 완료 문서)
  S.area = (await ok<{ id: string }>(await (await api(baseURL!, 'tadm')).post('/api/v1/systems/ERP/areas', { headers: idem(), data: { name: `S17 산출물 ${RUN}` } }), '영역')).id;
  const envProblem = collabEnvProblem();
  expect(envProblem, envProblem ?? '').toBeNull();
  const collab = await startFixedCollab();
  try {
    S.model = await submitArea(baseURL!, S.area, `S17 모델 확정 ${RUN}`);
    // 다른 시스템(RQMS) 모델의 승인 완료 결재 기록(TP4207-04 · D-144 ⑤) — 감리(담당 ERP) 감사에서는 시스템 범위로 빠져야 한다.
    //   RQMS 결재선: 신청 tmodin(담당 RQMS로 옮김) → DA tda2(담당 RQMS) → 기관 담당자 town2(담당 RQMS로 옮김). 모두 사용자 · 결재 API
    expect((await setUser(baseURL!, 'tmodin', { roles: ['modeler'], systems: ['RQMS'] })).systems, '준비 — tmodin 담당 = RQMS').toEqual(['RQMS']);
    expect((await setUser(baseURL!, 'town2', { roles: ['owner'], systems: ['RQMS'] })).systems, '준비 — town2 담당 = RQMS').toEqual(['RQMS']);
    const rqArea = (await ok<{ id: string }>(await (await api(baseURL!, 'tadm')).post('/api/v1/systems/RQMS/areas', { headers: idem(), data: { name: `S17 다른 시스템 ${RUN}` } }), 'RQMS 영역')).id;
    S.rqModel = await submitArea(baseURL!, rqArea, `S17 다른 시스템 모델 확정 ${RUN}`, 'tmodin');
  } finally {
    await stopCollab(collab);
  }
  for (const [doc, line] of [[S.model, ['tda', 'town']], [S.rqModel, ['tda2', 'town2']]] as const) {
    for (const who of line) {
      const c = await api(baseURL!, who);
      const d = await ok<{ rev: number }>(await c.get(`/api/v1/approvals/${doc}`), `${doc} 읽기`);
      await ok(await c.post(`/api/v1/approvals/${doc}/approve`, { headers: { 'X-NeoDB-Actor': who, 'If-Match': String(d.rev) }, data: {} }), `${doc} 승인(${who})`);
    }
    expect((await ok<{ step: string }>(await (await api(baseURL!, 'tda')).get(`/api/v1/approvals/${doc}`), `모델 문서 ${doc}`)).step, `${doc} 승인 완료`).toBe('done');
  }
});

type Ver = { ver: number; rev: number; state: string };
/** 영역의 작업 버전을 tmod가 확정 신청 — 반환 = 결재 문서 id(확정 신청은 collab에서 제출 사본을 받는다) */
async function submitArea(baseURL: string, area: string, title: string, by = 'tmod'): Promise<string> {
  const mod = await api(baseURL, by);
  const post = async (seq: number) => {
    const v = (await ok<{ items: Ver[] }>(await mod.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items.find((x) => x.state === 'edit');
    if (!v) throw new Error(`작업 버전 없음: ${area}`);
    return mod.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'X-NeoDB-Actor': by, ...idem() }, data: { expectedRev: v.rev, expectedSeq: seq, title, why: `S-17 ${title}` } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return (await ok<{ docId: string }>(r, `확정 신청 ${title}`)).docId;
}

test.describe('S-17 감리 범위 · 조회만 · 외주 · 감리 기한', () => {
  test('[S-17][R-12] ① 감리(taud) 결재함 — 끝난 문서(완료 · 반려)만 열람(읽기 전용), 결재 중 문서는 없는 문서와 같은 404 · ‘문서를 찾을 수 없습니다’', async ({ browser, baseURL }) => {
    const aud = await api(baseURL!, 'taud');
    const all = (await ok<{ items: Array<{ id: string; step: string }> }>(await aud.get('/api/v1/approvals?box=all&limit=200'), '감리 전체')).items;
    // 목업 app.js 1688줄 canUserSeeDoc — 결재 중(inReview)이면 신청자 · 결재선만, 끝난 문서(완료 · 반려 · 회수)는 appr.viewall(감리 = 조회 범위 안)
    const ids = all.map((x) => x.id);
    expect(ids, '끝난 문서(완료 · 반려)는 목록에').toEqual(expect.arrayContaining([S.done, S.rej]));
    expect(ids, '결재 중 문서는 목록에 없음').not.toContain(S.wait);
    expect(all.every((x) => ['done', 'rejected', 'withdrawn'].includes(x.step)), `감리 목록 = 끝난 문서만 (${all.map((x) => `${x.id}:${x.step}`).join(', ')})`).toBe(true);
    expect((await aud.get(`/api/v1/approvals/${S.done}`)).status()).toBe(200);
    expect((await aud.get(`/api/v1/approvals/${S.rej}`)).status(), '반려로 끝난 문서도 열람').toBe(200);
    // 진행 중 문서 = 없는 문서와 같은 404 · 같은 본문(문서 번호만 다름 — 존재 숨김)
    const ghost = S.wait.replace(/\d+$/, (m) => '9'.repeat(m.length));
    const [w, g] = [await aud.get(`/api/v1/approvals/${S.wait}`), await aud.get(`/api/v1/approvals/${ghost}`)];
    const norm = (t: string, id: string) => t.split(id).join('<ID>');
    expect([w.status(), g.status()]).toEqual([404, 404]);
    // F-1470: 본문 오류 코드까지 — 숨김 = 없는 문서와 같은 NOT_FOUND
    const code = async (res: typeof w) => ((await res.json()) as ErrBody).code;
    expect([await code(w), await code(g)], '진행 중 · 없는 문서 오류 코드').toEqual(['NOT_FOUND', 'NOT_FOUND']);
    expect(norm(await w.text(), S.wait), '진행 중 = 없는 문서와 같은 본문').toBe(norm(await g.text(), ghost));
    // 같은 문서가 DA(tda)에게는 보인다 — 범위 밖이 정말 숨겨진 것인지 비교
    expect((await (await api(baseURL!, 'tda')).get(`/api/v1/approvals/${S.wait}`)).status()).toBe(200);

    const p = await as(browser, baseURL!, 'taud');
    await openAppr(p, `?box=all&sel=${S.done}`);
    await expect(p.locator(`#rows tr[data-id="${S.done}"]`)).toBeVisible();
    await expect(p.locator(`#rows tr[data-id="${S.wait}"]`)).toHaveCount(0);
    await expect(pn(p).locator('#foot-note')).toContainText('완료');
    await expect(pn(p).locator('#btn-apr')).toHaveCount(0);
    await expect(pn(p).getByRole('button', { name: '반려', exact: true })).toHaveCount(0);
    await expect(p.locator('#boxes button[data-box="queue"]')).toHaveCount(0);
    await openAppr(p, `?box=all&sel=${S.wait}`);
    await expect(pn(p).getByRole('heading', { name: '문서를 찾을 수 없습니다' })).toBeVisible();
    await expect(pn(p)).toContainText(`${S.wait} 결재 문서가 없거나 볼 수 없습니다`);
    await shot(p, 's17-taud-approvals');
  });

  test('[S-17][R-12][R-15] ② 감리 감사 로그 — 조회 범위(통합ERP)의 끝난 결재 기록만, 진행 중 · 반려 문서 · 기관 관리 기록(로그인 · 계정)은 없다 · DA와 비교', async ({ browser, baseURL }) => {
    const aud = await audit(await api(baseURL!, 'taud'));
    const all = await audit(await api(baseURL!, 'tda'));
    expect(aud.scope).toEqual({ kind: 'auditor', systems: ['ERP'] });
    expect(all.scope).toEqual({ kind: 'all', systems: null });
    const t = (l: AuditList) => l.items.map((x) => `${x.act} ${x.target}`).join('\n');
    for (const id of [S.done, S.rej, S.wait, S.rqModel]) expect(t(all), `DA에는 ${id}`).toContain(id);
    // 다른 시스템(RQMS) 모델의 승인 완료 기록 — DA에는 승인 행(DA · 최종)이 있고 감리에는 없다(시스템 범위, D-144 ⑤)
    expect(all.items.filter((x) => x.target.endsWith(`(${S.rqModel})`) && ['tda2', 'town2'].includes(x.actor.id ?? '')).map((x) => x.actor.id).sort(), `DA — ${S.rqModel} 승인 기록`).toEqual(['tda2', 'town2']);
    expect(t(aud), '감리에는 끝난 문서 기록').toContain(S.done);
    expect(t(aud), '감리에는 담당(통합ERP) 모델 확정 완료 기록').toContain(S.model);
    for (const id of [S.rej, S.wait, S.rqModel]) expect(t(aud), `감리에 범위 밖 ${id} 없음`).not.toContain(id);
    expect(all.items.some((x) => x.act.startsWith('로그인')), '전제 — DA에는 로그인 기록').toBe(true);
    expect(aud.items.filter((x) => x.act.startsWith('로그인')), '감리에 기관 관리 기록(로그인) 없음').toEqual([]);
    // 검색으로 찾아도 없다 — 같은 검색이 DA에는 걸린다
    for (const id of [S.wait, S.rqModel]) {
      expect((await audit(await api(baseURL!, 'taud'), id)).counts.matched, `감리 검색 ${id}`).toBe(0);
      expect((await audit(await api(baseURL!, 'tda'), id)).counts.matched, `DA 검색 ${id}`).toBeGreaterThan(0);
    }

    const p = await as(browser, baseURL!, 'taud');
    await p.goto('/audit');
    await p.waitForLoadState('networkidle');
    await expect(p.locator('main .banner.info')).toHaveText('감리 보기 — 조회 범위(통합ERP)의 끝난 결재 · 사전 반영 · 공표 · 영구 삭제 기록만 보입니다. 기관 관리 기록(설정 · 계정)은 기관 담당자에게 요청하세요.');
    await expect(auditRows(p).filter({ hasText: S.done }).first()).toBeVisible();
    for (const x of [S.rej, S.wait, S.rqModel, '로그인']) await expect(auditRows(p).filter({ hasText: x }), `감리 화면 범위 밖 ${x}`).toHaveCount(0);
    for (const x of [S.wait, S.rqModel]) {
      await p.goto(`/audit?q=${x}&per=0`);
      await expect(p.locator('main').getByText('필터에 맞는 기록이 없습니다'), `감리 화면 검색 ${x}`).toBeVisible();
    }
    // 같은 검색을 DA 화면에서 하면 다른 시스템 기록이 보인다 — 감리 화면에서 빠진 것이 범위 때문인지 비교
    const d = await as(browser, baseURL!, 'tda');
    await d.goto(`/audit?q=${S.rqModel}&per=0`);
    await expect(auditRows(d).filter({ hasText: S.rqModel }).first()).toBeVisible();
    await shot(p, 's17-taud-audit');
  });

  test('[S-17][R-14] ③ 조회만(tview) — 산출물 만들기 흐리게 + 이유 · 눌러도 요청 없음, 서버는 내려받기 · 개인정보 컬럼 목록 · 감사 로그 모두 403', async ({ browser, baseURL }) => {
    const v = await api(baseURL!, 'tview');
    const vers = (await ok<{ items: Ver[] }>(await v.get(`/api/v1/areas/${S.area}/versions`), '버전 목록')).items.filter((x) => x.state !== 'edit');
    const ver = Math.max(...vers.map((x) => x.ver));
    expect(Number.isFinite(ver), '전제 — 확정본 있음').toBe(true);
    const body = (kind: string, reason?: string) => ({ kind, basis: 'confirmed', ver, ...(kind === 'ddl' ? { format: 'sql' } : {}), ...(reason ? { reason } : {}) });
    const ddl = await v.post(`/api/v1/areas/${S.area}/exports`, { headers: idem(), data: body('ddl') });
    const ddlBody = (await ddl.json()) as ErrBody;
    expect([ddl.status(), ddlBody.code], `조회만 DDL 내려받기 — ${JSON.stringify(ddlBody)}`).toEqual([403, 'FORBIDDEN']);
    const pii = await v.post(`/api/v1/areas/${S.area}/exports`, { headers: idem(), data: body('pii_cols', 'S-17 조회만 개인정보 컬럼 목록') });
    expect([pii.status(), ((await pii.json()) as ErrBody).code], '조회만 개인정보 컬럼 목록').toEqual([403, 'FORBIDDEN']);
    const au = await v.get('/api/v1/audit/events');
    expect([au.status(), ((await au.json()) as ErrBody).code], '조회만 감사 로그').toEqual([403, 'FORBIDDEN']);
    // 같은 요청을 감리(out.export · 개인정보 컬럼 목록 허용)가 보내면 받아들여진다 — 거부가 계정(조회만) 때문인지 비교
    const aud = await (await api(baseURL!, 'taud')).post(`/api/v1/areas/${S.area}/exports`, { headers: idem(), data: body('pii_cols', 'S-17 감리 개인정보 컬럼 목록') });
    expect(aud.status(), `감리 개인정보 컬럼 목록 — ${await aud.text()}`).toBe(202);

    const p = await as(browser, baseURL!, 'tview');
    let posts = 0;
    p.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/exports')) posts++;
    });
    await p.goto(`/outputs?area=${S.area}`);
    await p.waitForLoadState('networkidle');
    const go = p.locator('#o-go');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    await expect(go).toHaveAttribute('title', '조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
    await go.click({ force: true });
    await expect(p.locator('.toast').last()).toContainText('산출물 내려받기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다 — 조회 전용 계정은 미리보기만');
    expect(posts, '조회만 — 내려받기 요청을 보내지 않음').toBe(0);
    await shot(p, 's17-tview-outputs');
  });

  test('[S-17][R-12] ④ 기한 지남 — texp는 로그인 거절(기한 날짜 문구), 감리 taud는 기한을 어제로 줄이면 열린 세션 · 다시 로그인 모두 거절', async ({ browser, baseURL }) => {
    // texp(시드 — 기한 어제): 비밀번호가 맞아도 로그인 401 · 기한 문구 · 세션 없음
    const ctx = await browser.newContext({ baseURL });
    const p = await ctx.newPage();
    pages.push(p);
    const r = await loginWith(p, 'texp', testPassword());
    // F-1470: 로그인 거절 오류 코드까지 — 기한 지난 계정(AUTH_ACCOUNT_EXPIRED)
    expect([r.status(), ((await r.json()) as ErrBody).code], '기한 지난 계정 로그인').toEqual([401, 'AUTH_ACCOUNT_EXPIRED']);
    await expect(p.getByRole('alert')).toHaveText(/^사용 기한\(\d{4}-\d{2}-\d{2}\)이 지난 계정입니다\. 사업 담당자나 관리자에게 기한 연장을 요청하세요$/);
    await expect(p).toHaveURL(/\/login/);

    // 감리 — 열린 세션(화면 · API)
    const a = await as(browser, baseURL!, 'taud');
    await openAppr(a, '?box=all');
    const aud = await apiLogin(baseURL!, 'taud');
    try {
      expect((await aud.get('/api/v1/auth/me')).status()).toBe(200);
      // 감리 계약 기한을 어제로(Admin 사용자 API — 줄이기 = 바로 적용)
      const adm = await api(baseURL!, 'tadm');
      const ch = await ok<{ adminRequest: unknown; user: { until: string } }>(await adm.patch('/api/v1/users/taud', { headers: idem(), data: { until: kst(-1) } }), 'taud 기한 줄이기');
      expect([ch.adminRequest, ch.user.until]).toEqual([null, kst(-1)]);
      // 열린 API 세션 — 다음 요청부터 거절(권한 없음)
      // F-1470: 상태와 세션 오류 코드를 함께 — 계정 사용 기한 지남 = SESSION_EXPIRED(회수 SESSION_REVOKED · 쿠키 없음 AUTH_REQUIRED와 구별)
      const denied = async (path: string) => {
        const res = await aud.get(path);
        return [res.status(), ((await res.json().catch(() => ({}))) as ErrBody).code];
      };
      expect(await denied('/api/v1/auth/me'), '열린 세션 — 내 정보').toEqual([401, 'SESSION_EXPIRED']);
      expect(await denied('/api/v1/approvals?box=all'), '기한 지난 감리 — 결재함 API 거절').toEqual([401, 'SESSION_EXPIRED']);
      expect(await denied(`/api/v1/approvals/${S.done}`), '끝난 문서도 더는 못 봄').toEqual([401, 'SESSION_EXPIRED']);
      expect(await denied('/api/v1/audit/events'), '감사 로그도 못 봄').toEqual([401, 'SESSION_EXPIRED']);
    } finally {
      await aud.dispose();
    }
    // 열린 화면 — 다음 조작에서 로그인 화면으로
    await a.goto('/audit');
    await expect(a).toHaveURL(/\/login/);
    await shot(a, 's17-taud-expired');
    // 다시 로그인 — 기한 문구로 거절
    const r2 = await loginWith(a, 'taud', testPassword());
    expect([r2.status(), ((await r2.json()) as ErrBody).code], '기한 지난 감리 다시 로그인').toEqual([401, 'AUTH_ACCOUNT_EXPIRED']);
    await expect(a.getByRole('alert')).toHaveText(`사용 기한(${kst(-1)})이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요`);
  });
  // 외주는 감리 기한(④)과 상관없어 맨 끝 — 상세 응답의 누출 단언은 soft(화면 단언까지 판정)
  test('[S-17] ⑤ 외주(tmod — 조회 범위 = 담당 ERP) — 다른 시스템 코드가 사전 검색 · 상세 · 시스템 목록에 드러나지 않는다(F-1237)', async ({ browser, baseURL }) => {
    const mod = await api(baseURL!, 'tmod');
    const tin = await api(baseURL!, 'tmodin');
    const q = `/api/v1/dictionary/search?q=${encodeURIComponent(W.rq.name)}&limit=20`;
    const hit = (l: { items: Array<{ id: string; targetSystem?: string | null }> }) => l.items.find((x) => x.id === S.rqWord);
    const outS = hit(await ok(await mod.get(q), '외주 검색'));
    const inS = hit(await ok(await tin.get(q), '내부 검색'));
    expect(inS?.targetSystem, '내부 모델러(기관 전체)에게는 RQMS').toBe('RQMS');
    expect(outS, '외주도 단어 자체는 검색된다(사전은 기관 전체)').toBeTruthy();
    expect(outS?.targetSystem ?? null, '외주에게는 범위 밖 시스템 코드 없음').toBeNull();
    const det = await mod.get(`/api/v1/dictionary/word/${S.rqWord}`);
    expect(det.status()).toBe(200);
    const detText = await det.text();
    // 상세의 어느 칸(본문 targetSystem · 변경 이력 after 사본 등)에도 범위 밖 시스템 코드가 없어야 한다
    const leaks = detText.match(/.{0,120}RQMS.{0,60}/g) ?? [];
    expect.soft(leaks, '외주 상세 응답에 범위 밖 시스템 코드(RQMS) 없음').toEqual([]);
    // 시스템 목록은 담당만, 다른 시스템 조회는 없는 시스템과 같은 거절(존재 숨김)
    const sys = (await ok<{ items: Array<{ code: string }> }>(await mod.get('/api/v1/systems'), '외주 시스템 목록')).items.map((x) => x.code);
    expect(sys).toEqual(['ERP']);
    const [rq, zz] = [await mod.get('/api/v1/systems/RQMS'), await mod.get('/api/v1/systems/QZZZ')];
    const strip = (t: string, c: string) => t.split(c).join('<SYS>');
    expect([rq.status(), zz.status()]).toEqual([403, 403]);
    expect(strip(await rq.text(), 'RQMS'), '범위 밖 = 없는 시스템과 같은 본문').toBe(strip(await zz.text(), 'QZZZ'));

    // 화면 — 사전 검색 상세 필터 ‘적용 범위’ 선택지(목업 dictionary.html 239 — 시스템마다 ‘{시스템} 전용 + 기관 공통’):
    //   내부 모델러에게는 요구사항관리가 있고, 외주에게는 담당(통합ERP)뿐 — 같은 단어 상세에도 다른 시스템 이름 · 코드가 없다
    const scopeOptions = async (p: Page): Promise<string[]> => {
      await p.goto(`/dictionary?q=${encodeURIComponent(W.rq.name)}`);
      await p.waitForLoadState('networkidle');
      await p.locator('#f-btn').click();
      const pick = p.getByRole('dialog', { name: '상세 필터' }).getByLabel('적용 범위');
      await expect(pick.locator('option').first()).toBeAttached();
      return (await pick.locator('option').allInnerTexts()).map((x) => x.trim());
    };
    const pi = await as(browser, baseURL!, 'tmodin');
    expect(await scopeOptions(pi), '내부 모델러 — 다른 시스템 선택지 있음').toEqual(expect.arrayContaining(['통합ERP 전용 + 기관 공통', '요구사항관리 전용 + 기관 공통']));
    const po = await as(browser, baseURL!, 'tmod');
    const outOpts = await scopeOptions(po);
    expect(outOpts, '외주 — 담당 시스템 선택지').toContain('통합ERP 전용 + 기관 공통');
    expect(outOpts.filter((x) => /요구사항관리|RQMS/.test(x)), '외주 — 범위 밖 시스템 선택지 없음').toEqual([]);
    await po.keyboard.press('Escape');
    await po.goto(`/dictionary?sel=${encodeURIComponent(`word/${S.rqWord}`)}`);
    const detail = po.getByRole('complementary', { name: '항목 상세' });
    await expect(detail).toContainText(W.rq.name);
    await expect(detail).not.toContainText('RQMS');
    await expect(detail).not.toContainText('요구사항관리');
    await shot(po, 's17-tmod-dict');
  });

});
