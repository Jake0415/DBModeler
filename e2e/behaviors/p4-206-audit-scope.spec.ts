// 감사 로그 감리 범위(T-P4-206) — 목업 docs/ux/mockups/audit.html + docs/impl/trace/behaviors/audit.json(BH-audit-001 ~ 021) · MS-audit-1.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll). 자료는 API로만 만든다(DB 직접 insert 없음):
//   tmod 신청 → 결재선 승인(완료) · DA 반려 · 진행 중, 사용 중지 → 영구 삭제, 사전 공표, DA의 감사 로그 내보내기.
// - 감리 범위 비교(R-12 · R-15 · BH-audit-003): 같은 자료를 tda(전체)와 taud(감리 · 담당 ERP)로 열어 범위 밖(반려 · 진행 중 문서 · 계정 기록 · DA 내보내기 = 기관 관리)이
//   감리 화면 · API에 정말 없는지, 범위 안(완료 문서 · 공표 · 영구 삭제 · 감리 자신의 내보내기)은 보이는지 본다.
// - 빈 상태 017(기록 0건) · 019(기간 안 0건)는 실제 DB에서 만들 수 없다(로그인만 해도 기록이 생기고 모두 최근) — 목록 응답만 page.route로 바꿔 화면 갈래를 본다.
// - 담당 밖 시스템의 승인 완료 기록(TP4206-02 · T-P4-201 §2): ERP 영역 모델을 확정 신청 → 승인 완료(시스템 = ERP인 결재 문서)로 만들고,
//   담당이 다른 시스템(QZM)뿐인 감리 계정을 등록 API로 만든다 — DA · 감리 ERP(taud)에는 보이고 감리 QZM에게는 화면 · 목록 API · CSV 모두 없다.
//   모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기 — collab은 준비 동안만 띄운다.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { APIRequestContext, Browser, Locator, Page } from '@playwright/test';
import type * as Y from 'yjs';
import { addEntity, addRelation, addView, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { test } from '../fixtures/account-auth';
import { acct, apiLogin, expect, makeSystem, ok, requestDict, search, toastWith, type Doc } from '../fixtures/p3cov-data';
import { apiLoginAs } from '../fixtures/p4-307-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const base = () => test.info().project.use.baseURL!;
const M = '이공육';
const W = { done: { name: `${M}가`, abbr: 'QZUA' }, gone: { name: `${M}나`, abbr: 'QZUB' }, rej: { name: `${M}다`, abbr: 'QZUC' }, wait: { name: `${M}라`, abbr: 'QZUD' } };
const ODD = `<i>반려</i> & "인용" '홑'`;
// BH-audit-021 — 필드마다 다른 기호 글(문서 제목 · 공표 사유 · 영구 삭제 사유). 화면이 요소로 바꾸면 그 태그(b · u · s)가 표에 생긴다
const ODD_TITLE = `${M} 반려 <b>제목</b> & "쌍" '홑'`;
const ODD_PUB = `${M} 공표 <u>사유</u> & "쌍" '홑'`;
const ODD_PURGE = `${M} 정리 <s>사유</s> & "쌍" '홑'`;
const S = { done: '', gone: '', rej: '', wait: '', goneId: '', round: 0, model: '' };
/** 담당이 QZM뿐인 감리(등록 API로 만든 시험 전용 계정) · ERP 모델 확정 문서 제목 */
const AUD2 = 'qzaud206';
const OTHER = { code: 'QZM', name: '이공육다른시스템' };
const MODEL_TITLE = `${M} 모델 확정`;
const RUN = randomUUID().slice(0, 6).toUpperCase();

/** 확정 신청할 수 있는 엔터티 둘 + 관계(model-erd-export.spec.ts model과 같은 꼴) */
function model(d: Y.Doc): void {
  const k = 'QZ';
  const A = (id: string, name: string, phys: string, o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name}을 나타낸다`, s: 'ex', exReason: '감사 범위 시험 — 표준 예외', ...o });
  const p = `e-${k}p-${RUN}`, c = `e-${k}c-${RUN}`;
  addEntity(d, { id: p, name: `${k}부모`, phys: `${k}_PRNT`, desc: `${k} 부모 정보를 관리한다`, attrs: [A(`a-${k}p1`, `${k}부모번호`, `${k}_PRNT_NO`, { pk: true, nn: true })] });
  addEntity(d, { id: c, name: `${k}자식`, phys: `${k}_CHLD`, desc: `${k} 자식 정보를 관리한다`, attrs: [A(`a-${k}c1`, `${k}자식번호`, `${k}_CHLD_NO`, { pk: true, nn: true }), A(`a-${k}c2`, `${k}부모번호`, `${k}_PRNT_NO`, { nn: true })] });
  addView(d, { id: 'all', name: '전체', pos: [{ entity: p, x: 60, y: 60 }, { entity: c, x: 400, y: 300 }] });
  addRelation(d, { id: `r-${k}-${RUN}`, from: p, to: c, kind: 'nonid', name: '가지다', card: '0n', opt: 'must', fk: [{ child: `a-${k}c2`, parent: `a-${k}p1` }] });
}
async function editVer(req: APIRequestContext, areaId: string): Promise<{ ver: number; rev: number }> {
  const r = await ok<{ items: Array<{ ver: number; state: string; rev: number }> }>(await req.get(`/api/v1/areas/${areaId}/versions`), '버전 목록');
  return r.items.find((x) => x.state === 'edit')!;
}
/** ERP 영역 하나에 모델을 쓰고(collab) 확정 신청 → 결재선 끝까지 승인(done). 반환 = 결재 문서 번호 */
async function confirmedModel(browser: Browser): Promise<string> {
  const problem = collabEnvProblem();
  if (problem) throw new Error(problem);
  const collab = await startFixedCollab();
  const adm = await apiLogin(base(), 'tadm');
  const ctx = await browser.newContext({ baseURL: base() });
  try {
    const ar = await adm.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `${M} 영역 ${RUN}` } });
    if (ar.status() !== 201) throw new Error(`영역 만들기 실패 ${ar.status()} ${await ar.text()}`);
    const areaId = ((await ar.json()) as { id: string }).id;
    const lg = await ctx.request.post('/api/v1/auth/login', { data: { id: 'tmod', password: testPassword() } });
    if (lg.status() !== 200) throw new Error(`tmod 로그인 실패 ${lg.status()}`);
    const { ver } = await editVer(ctx.request, areaId);
    const ws = await CollabClient.open({ url: collab.url, name: `model:${areaId}:${ver}`, sid: await sidOf(ctx) });
    try {
      const before = ws.acked;
      transactAtomic(ws.doc, model);
      await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
      if (ws.of('reject').length) throw new Error(`공동 편집 쓰기 거부 ${ws.of('reject').map((x) => x.reason).join(',')}`);
    } finally {
      ws.destroy();
    }
    const post = async (seq: number) => {
      const v = await editVer(ctx.request, areaId);
      return ctx.request.post(`/api/v1/areas/${areaId}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID(), origin: base() }, data: { expectedRev: v.rev, expectedSeq: seq, title: MODEL_TITLE, why: `${M} 확정` } });
    };
    let r = await post(0);
    if (r.status() === 409) {
      const b = (await r.json()) as { detail?: { frozenSeq?: number } };
      if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
    }
    if (r.status() !== 201) throw new Error(`확정 신청 실패 ${r.status()} ${await r.text()}`);
    const { docId } = (await r.json()) as { docId: string };
    for (let i = 0; i < 5; i++) {
      const dd = await ok<{ rev: number; step: string; line: { systemCode: string | null } }>(await ctx.request.get(`/api/v1/approvals/${docId}`), '결재 문서');
      if (dd.line.systemCode !== 'ERP') throw new Error(`모델 결재 문서의 시스템이 ERP가 아님(${dd.line.systemCode})`);
      if (dd.step === 'done') return docId;
      const who = await apiLogin(base(), dd.step === 'da' ? 'tda' : dd.step === 'biz' ? 'tbiz' : 'town');
      try {
        await ok(await who.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(dd.rev) }, data: { why: `${M} 승인` } }), `승인(${dd.step})`);
      } finally {
        await who.dispose();
      }
    }
    throw new Error('모델 결재가 끝나지 않음');
  } finally {
    await ctx.close();
    await adm.dispose();
    await stopCollab(collab);
  }
}
/** 담당 QZM뿐인 외부 감리(kind aud — 조회 범위 기본 = 담당 시스템, taud와 같은 꼴)를 등록 API로 만든다 → 기관 담당자(town) 확인 → 임시 비밀번호를 시험 비밀번호로 */
async function makeAuditor(adm: APIRequestContext): Promise<void> {
  const until = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const r = await adm.post('/api/v1/users', {
    headers: { 'idempotency-key': randomUUID() },
    data: { id: AUD2, name: '이공육 감리', company: '감리 법인', org: '감리팀', phone: '02-555-0206', mail: `${AUD2}@example.com`, kind: 'aud', until, roles: ['auditor'], systems: [OTHER.code] },
  });
  if (![200, 201].includes(r.status())) throw new Error(`감리 등록 실패 ${r.status()} ${await r.text()}`);
  const made = (await r.json()) as { tempPassword: string; adminRequest: { id: string } | null };
  if (made.adminRequest) {
    const c = await apiLogin(base(), 'town');
    try {
      const l = await ok<{ items: Array<{ id: string; rev: number }> }>(await c.get('/api/v1/admin-requests?status=all&limit=200'), '확인 요청 목록');
      const x = l.items.find((y) => y.id === made.adminRequest!.id);
      if (!x) throw new Error('감리 등록 확인 요청 없음');
      await ok(await c.post(`/api/v1/admin-requests/${x.id}/confirm`, { headers: { 'If-Match': String(x.rev) } }), '감리 등록 확인');
    } finally {
      await c.dispose();
    }
  }
  const first = await apiLoginAs(base(), AUD2, made.tempPassword);
  try {
    await ok(await first.post('/api/v1/auth/password', { data: { current: made.tempPassword, next: testPassword() } }), '감리 비밀번호 바꾸기');
  } finally {
    await first.dispose();
  }
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(420_000);
  await makeSystem(base(), 'ERP', '통합ERP');
  await makeSystem(base(), OTHER.code, OTHER.name);
  // 범위 안: 승인 완료(done) 문서 둘(추가 · 삭제 보관)
  S.done = (await requestDict(base(), `${M} 완료`, [{ key: 'a', kind: 'word', op: 'add', name: W.done.name, abbr: W.done.abbr }, { key: 'b', kind: 'word', op: 'add', name: W.gone.name, abbr: W.gone.abbr }])).id;
  const g = (await search(base(), W.gone.name, '&src=org')).find((x) => x.name === W.gone.name);
  if (!g) throw new Error('시험 자료 없음');
  S.gone = (await requestDict(base(), `${M} 삭제`, [{ key: 'd', kind: 'word', op: 'delete', name: g.name, abbr: g.abbr, itemId: g.id, itemVer: g.ver }])).id;
  const da = await apiLogin(base(), 'tda');
  try {
    // 영구 삭제(삭제 보관 · 참조 없음)
    const h = (await search(base(), W.gone.name, '&src=org')).find((x) => x.name === W.gone.name) ?? g;
    S.goneId = h.id;
    const pr = await da.post(`/api/v1/dictionary/word/${h.id}/purge`, { headers: { 'If-Match': String(h.ver), 'Idempotency-Key': randomUUID() }, data: { confirmName: W.gone.name, why: ODD_PURGE } });
    if (!pr.ok()) throw new Error(`영구 삭제 실패 ${pr.status()} ${await pr.text()}`);
    // 사전 공표
    const st = await ok<{ round: number; pending: { targetHash: string } }>(await da.get('/api/v1/publication-state'), '공표 상태');
    const pb = await da.post('/api/v1/publications', { headers: { 'If-Match': String(st.round), 'Idempotency-Key': randomUUID() }, data: { why: ODD_PUB, targetHash: st.pending.targetHash } });
    if (!pb.ok()) throw new Error(`공표 실패 ${pb.status()} ${await pb.text()}`);
    S.round = st.round + 1;
    // 범위 밖: DA 반려 문서 · 진행 중 문서
    const rej = await requestDict(base(), ODD_TITLE, [{ key: 'c', kind: 'word', op: 'add', name: W.rej.name, abbr: W.rej.abbr }], 'none');
    S.rej = rej.id;
    await ok<Doc>(await da.post(`/api/v1/approvals/${rej.id}/reject`, { headers: { 'If-Match': String(rej.rev) }, data: { why: ODD } }), '반려');
    S.wait = (await requestDict(base(), `${M} 진행`, [{ key: 'w', kind: 'word', op: 'add', name: W.wait.name, abbr: W.wait.abbr }], 'none')).id;
    // 범위 밖: DA(전체 범위)의 감사 로그 내보내기 = 기관 관리 기록
    const ex = await da.get('/api/v1/audit/events/export?period=30');
    if (!ex.ok()) throw new Error(`DA 내보내기 실패 ${ex.status()}`);
  } finally {
    await da.dispose();
  }
  // 담당 밖 시스템의 승인 완료 기록 — ERP 모델 확정(done), 그리고 담당 QZM뿐인 감리(높은 역할 → 기관 담당자 확인)
  S.model = await confirmedModel(browser);
  const adm = await apiLogin(base(), 'tadm');
  try {
    await makeAuditor(adm);
  } finally {
    await adm.dispose();
  }
});

type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}
const main = (p: Page) => p.locator('main');
const rows = (p: Page) => p.locator('#ab tr:not(.er):not([aria-hidden="true"])');
const head = (p: Page) => p.locator('#alh');
const cell = (r: Locator, n: number) => r.locator(`td:nth-child(${n})`);
const withText = (p: Page, t: string | RegExp) => rows(p).filter({ hasText: t });
const xl = (p: Page) => p.locator('#axl');
const loaded = async (p: Page) => expect(xl(p)).toHaveText(/^내려받기 \(\d+건\)$/);
/** 표 끝 감시 행까지 내려 이어 받기(L-7)를 끝낸다 — 첫 페이지 50건 밖의 옛 행(시드 · 처음 자료)까지 본다. 보이는 행 = 건수 줄의 거른 수 */
const loadAll = async (p: Page) => {
  await loaded(p);
  const total = Number(/\((\d+)건\)/.exec(await xl(p).innerText())![1]);
  // F-1484: 반복마다 행 수를 한 번만 읽어 끝(= 전체) · 더 받기를 함께 판정 — 두 번 읽으면 그 사이 마지막 쪽이 붙어 n = total인 채 ‘더 늘기’를 기다리다 시간 초과
  for (let i = 0; i < 20; i++) {
    const n = await rows(p).count();
    if (n >= total) break;
    // 감시 행이 이미 보여 화면이 다음 쪽을 스스로 받았으면 감시 행이 사라진다 — 있을 때만, 사용자처럼 표 위로 올렸다가 끝으로 내린다
    // (기간을 바꿀 때 이미 표 끝이 보이던 채면 감시 행이 화면 안에 머물러 새로 닿지 않는다 — followups). 행이 늘었는지는 아래 poll이 보고, 끝까지 못 받으면 poll · toHaveCount가 실패
    const s = p.locator('#ab tr[aria-hidden="true"]');
    if (await s.count()) {
      await rows(p).first().scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => undefined);
      await s.last().scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => undefined);
    }
    await expect.poll(() => rows(p).count()).toBeGreaterThan(n);
  }
  await expect(rows(p)).toHaveCount(total);
};
const params = (p: Page) => new URL(p.url()).searchParams;
/**
 * 화면이 다음에 보내는 감사 목록(또는 CSV) 요청의 기간 매개변수(TP4206-R01) — 기간을 고른 뒤 · 주소로 연 뒤 첫 요청이 그 기간을 그대로 싣는다.
 * 기간 밖 행이 실제로 빠지는지는 API 통합 시험(apps/api/test/integration/p4-206-audit-period.test.ts — 오늘 · 31일 전 · 400일 전)이 같은 period 값으로 단언한다.
 */
const periodSent = (p: Page, path: '/api/v1/audit/events' | '/api/v1/audit/events/export') =>
  p.waitForRequest((r) => new URL(r.url()).pathname === path).then((r) => new URL(r.url()).searchParams.get('period'));
/** 내려받기를 눌러 보낸 CSV 요청의 기간 매개변수(TP4206-R01) — 내려받기가 끝날 때까지 기다린다. */
const csvPeriod = async (p: Page) => {
  const sent = periodSent(p, '/api/v1/audit/events/export');
  const dl = p.waitForEvent('download');
  await xl(p).click();
  await dl;
  return sent;
};
const ALLOWED = /^(내려받기|.*공표|.*사전 반영|영구 삭제)/;

test.describe('감사 로그 감리 범위(T-P4-206)', () => {
  test('[BH-audit-001][R-15] audit.view 없는 tmod · tview는 /error?code=403(need · what — 목업 45줄), API 목록 · 내보내기도 403', async ({ page, accountAuth }) => {
    for (const id of ['tmod', 'tview']) {
      await open(page, accountAuth, id, '/audit');
      await expect(page).toHaveURL(/\/error\?code=403/);
      expect(params(page).get('need')).toBe('DA · 기관 담당자 · Admin · 감리');
      expect(params(page).get('what')).toBe('감사 로그');
      const c = await apiLogin(base(), id);
      expect((await c.get('/api/v1/audit/events')).status(), id).toBe(403);
      expect((await c.get('/api/v1/audit/events/export')).status(), id).toBe(403);
      await c.dispose();
    }
  });

  test('[MS-audit-1][BH-audit-002] DA(tda) — 제목 · 보존 5년(툴팁) · 기간 고르기, 머리 조작은 내려받기 · 화면 안내뿐 @tda', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit?as=tda');
    await expect(main(page).getByRole('heading', { name: '감사 로그', level: 1 })).toBeVisible();
    await expect(main(page).locator('.page-header .badge')).toHaveText('보존 5년');
    await expect(main(page).locator('.page-header .badge')).toHaveAttribute('title', '수정·삭제 불가 · 5년 보관');
    await expect(main(page).getByRole('combobox', { name: '기간' })).toHaveValue('30');
    await loaded(page);
    const btns = await main(page).locator('.page-header button').allInnerTexts();
    expect(btns.map((b) => b.trim())).toEqual([expect.stringMatching(/^내려받기 \(\d+건\)$/), '화면 안내']);
    await expect(rows(page).locator('button, input, [contenteditable]')).toHaveCount(0);
    await expect(main(page).locator('.banner.info')).toHaveCount(0);
  });

  test('[BH-audit-004][BH-audit-005][BH-audit-007] tda 표 — 7칸 · 최근 순, 결재 이력 = 문서 번호 링크 + 제목 · 반려 빨강, 계정 기록(로그인 · 시험 계정 재생성)도 한 표에', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    await loadAll(page);
    await expect(main(page).locator('thead th')).toHaveText(['일시', '사용자', '종류', '대상', '내용 (전 → 후)', '사유', 'IP']);
    const ats = await rows(page).locator('td:first-child').allInnerTexts();
    expect(ats.length).toBeGreaterThan(3);
    for (const a of ats) expect(a).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/);
    expect([...ats].sort().reverse()).toEqual(ats);
    await expect(withText(page, '시험 계정 재생성').first()).toBeVisible();
    await expect(withText(page, '로그인').first()).toBeVisible();
    // 완료 문서의 결재 이력 — 대상 = 문서 번호(결재함 링크), 내용 = 문서 제목
    const done = withText(page, S.done);
    expect(await done.count()).toBeGreaterThanOrEqual(2);
    const link = cell(done.first(), 4).getByRole('link', { name: S.done, exact: true });
    await expect(link).toHaveAttribute('href', `/approvals?doc=${S.done}`);
    await expect(link).toHaveClass(/mono/);
    // F-1450: 문서를 승인 완료로 끝낸 마지막 이력(가장 최근 행)에만 꼬리 ‘ · 사전 반영’(사전 문서 — 목업 57줄, 굵게), 앞 이력은 제목만
    await expect(cell(done.first(), 5)).toHaveText(`${M} 완료 · 사전 반영`);
    await expect(cell(done.first(), 5).locator('b')).toHaveText('사전 반영');
    await expect(cell(done.last(), 5)).toHaveText(`${M} 완료`);
    // 반려 행 — 빨강 배지
    const rej = withText(page, S.rej).filter({ has: page.locator('.badge.b-danger') });
    await expect(rej).toHaveCount(1);
    await expect(cell(rej, 3)).toContainText('반려');
  });

  test('[BH-audit-006] 공표 행 — 보라 ‘공표’, 대상 ‘제정 n차 공표’ = 변경 내역 링크(?pub=n#pub-n · 툴팁), 내용 ‘기관 사전 제정차수 +1’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit?f=dict');
    await loaded(page);
    const pub = withText(page, `제정 ${S.round}차 공표`);
    await expect(pub).toHaveCount(1);
    await expect(cell(pub, 3).locator('.badge')).toHaveText('공표');
    await expect(cell(pub, 3).locator('.badge')).toHaveClass(/b-violet/);
    const a = cell(pub, 4).getByRole('link', { name: `제정 ${S.round}차 공표` });
    await expect(a).toHaveAttribute('href', `/dict-history?pub=${S.round}#pub-${S.round}`);
    await expect(a).toHaveAttribute('title', `변경 내역에서 제정 ${S.round}차 보기`);
    await expect(cell(pub, 5)).toHaveText('기관 사전 제정차수 +1');
    await expect(cell(pub, 6)).toHaveText(ODD_PUB);
  });

  test('[BH-audit-008] 영구 삭제 행 — 빨강 ‘영구 삭제’, 대상 ‘ID 이름’(ID 고정폭), 사유', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit?f=purge');
    await loaded(page);
    const r = withText(page, W.gone.name);
    await expect(r).toHaveCount(1);
    await expect(cell(r, 3).locator('.badge')).toHaveText('영구 삭제');
    await expect(cell(r, 3).locator('.badge')).toHaveClass(/b-danger/);
    await expect(cell(r, 4)).toHaveText(`${S.goneId} ${W.gone.name}`);
    await expect(cell(r, 4).locator('.mono')).toHaveText(S.goneId);
    // F-1450: 내용 ‘(종류) 항목 영구 삭제 · 근거 REQ-…’(목업 64줄) — 근거 = 삭제 보관한 결재 문서, 결재함 링크(고정폭)
    await expect(cell(r, 5)).toHaveText(`단어 항목 영구 삭제 · 근거 ${S.gone}`);
    const ref = cell(r, 5).getByRole('link', { name: S.gone, exact: true });
    await expect(ref).toHaveAttribute('href', `/approvals?doc=${S.gone}`);
    await expect(ref).toHaveClass(/mono/);
    await expect(cell(r, 6)).toHaveText(ODD_PURGE);
  });

  test('[BH-audit-003][R-12][R-15] 감리(taud) 범위 안 · 밖 비교 — tda에 보이는 반려 · 진행 중 문서 · 계정 기록 · DA 내보내기가 감리에게는 없다', async ({ page, accountAuth }) => {
    // 전체 범위(tda)에는 모두 있다
    await open(page, accountAuth, 'tda', '/audit');
    await loadAll(page);
    for (const t of [S.done, S.rej, S.wait, '로그인', '시험 계정 재생성']) expect(await withText(page, t).count(), `tda ${t}`).toBeGreaterThan(0);
    await expect(withText(page, '내려받기 — 감사 로그').filter({ hasText: '시험 DA' })).not.toHaveCount(0);

    // 감리 — 띠(시스템 이름) · 범위 밖 없음 · 범위 안 있음
    await open(page, accountAuth, 'taud', '/audit');
    await loadAll(page);
    await expect(main(page).locator('.banner.info')).toHaveText('감리 보기 — 조회 범위(통합ERP)의 끝난 결재 · 사전 반영 · 공표 · 영구 삭제 기록만 보입니다. 기관 관리 기록(설정 · 계정)은 기관 담당자에게 요청하세요.');
    for (const t of [S.rej, S.wait, '로그인', '시험 계정 재생성', '내려받기 — 감사 로그']) await expect(withText(page, t), `taud 범위 밖 ${t}`).toHaveCount(0);
    expect(await withText(page, S.done).count()).toBeGreaterThanOrEqual(2);
    await expect(withText(page, `제정 ${S.round}차 공표`)).toHaveCount(1);
    await expect(withText(page, W.gone.name).filter({ hasText: '영구 삭제' })).toHaveCount(1);
    // 감리에게 보이는 행 = 완료 문서의 결재 이력이거나 내려받기 · 공표 · 사전 반영 · 영구 삭제
    // 담당 안(ERP) 완료 문서 — 표준사전 신청 둘 + ERP 모델 확정
    const doneIds = [S.done, S.gone, S.model];
    const n = await rows(page).count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const r = rows(page).nth(i);
      const act = (await cell(r, 3).innerText()).trim();
      const tgt = (await cell(r, 4).innerText()).trim();
      expect(doneIds.includes(tgt) || ALLOWED.test(act), `${act} · ${tgt}`).toBe(true);
    }
    // 검색으로 범위 밖 문서를 찾아도 없다(빈 결과) — 같은 검색이 tda에는 걸린다
    await page.goto(`/audit?q=${S.rej}&per=0`);
    await expect(main(page).getByText('필터에 맞는 기록이 없습니다')).toBeVisible();

    // API 응답도 같다 — scope 칸 · 범위 밖 0건
    const aud = await apiLogin(base(), 'taud');
    const all = await apiLogin(base(), 'tda');
    try {
      const a = await ok<{ counts: { matched: number }; scope: unknown }>(await aud.get(`/api/v1/audit/events?period=all&q=${S.rej}`), '감리 목록');
      const b = await ok<{ counts: { matched: number }; scope: unknown }>(await all.get(`/api/v1/audit/events?period=all&q=${S.rej}`), 'DA 목록');
      expect(a.scope).toEqual({ kind: 'auditor', systems: ['ERP'] });
      expect(b.scope).toEqual({ kind: 'all', systems: null });
      expect(a.counts.matched).toBe(0);
      expect(b.counts.matched).toBeGreaterThan(0);
      const c = await ok<{ counts: { matched: number } }>(await aud.get('/api/v1/audit/events?period=all&q=로그인'), '감리 로그인 검색');
      expect(c.counts.matched).toBe(0);
    } finally {
      await aud.dispose();
      await all.dispose();
    }
  });

  test('[BH-audit-003][R-12][R-15][TP4206-02] 담당 밖 시스템의 승인 완료 기록 — DA · 감리(ERP)에게 보이고, 감리(QZM)에게는 화면 · 목록 API · CSV 모두 없다', async ({ page, accountAuth }) => {
    // 전체 범위(tda) — ERP 모델 확정 문서의 결재 이력(신청 · 승인)이 있고, 내용 = 문서 제목
    await open(page, accountAuth, 'tda', `/audit?q=${S.model}`);
    await loaded(page);
    const all = rows(page);
    expect(await all.count()).toBeGreaterThanOrEqual(2);
    // F-1450: 문서를 승인 완료로 끝낸 이력(최근 순 첫 행)만 꼬리 ‘ · 확정본’(모델 문서 — 목업 57줄), 앞 이력은 제목만
    for (let i = 0; i < (await all.count()); i++) {
      await expect(cell(all.nth(i), 4)).toHaveText(S.model);
      await expect(cell(all.nth(i), 5)).toHaveText(i === 0 ? `${MODEL_TITLE} · 확정본` : MODEL_TITLE);
    }
    await expect(cell(all.first(), 5).locator('b')).toHaveText('확정본');
    const daCount = await all.count();
    // 감리 ERP(taud) — 담당 안 완료 문서라 같은 행이 보인다(대조군)
    await open(page, accountAuth, 'taud', `/audit?q=${S.model}`);
    await loaded(page);
    await expect(rows(page)).toHaveCount(daCount);
    // 감리 QZM — 띠는 담당 시스템 이름, 같은 검색은 빈 결과, 기본 목록에도 그 문서 행이 없다
    await page.context().clearCookies();
    await accountAuth.login({ ...acct('taud'), id: AUD2 });
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.goto(`/audit?q=${S.model}&per=0`);
    await expect(main(page).locator('.banner.info')).toContainText(`감리 보기 — 조회 범위(${OTHER.name})`);
    await expect(main(page).getByText('필터에 맞는 기록이 없습니다')).toBeVisible();
    await expect(withText(page, S.model)).toHaveCount(0);
    await page.goto('/audit?per=0');
    await loadAll(page);
    await expect(withText(page, S.model)).toHaveCount(0);
    await expect(withText(page, MODEL_TITLE)).toHaveCount(0);
    // 감리 QZM의 CSV — 그 문서가 없다(첫 줄 = 감리 범위 QZM)
    const dl = page.waitForEvent('download');
    await xl(page).click();
    const text = readFileSync((await (await dl).path())!, 'utf8').replace(/^﻿/, '');
    expect(text.split('\r\n')[0]).toBe(`필터: 전체 기간 · 감리 범위(${OTHER.code} · 승인 완료 문서)`);
    expect(text).not.toContain(S.model);
    expect(text).not.toContain(MODEL_TITLE);

    // 목록 API · 내보내기 API — DA는 걸리고 감리 QZM은 0건 · 파일에 없음
    const aud = await apiLogin(base(), AUD2);
    const da = await apiLogin(base(), 'tda');
    try {
      const a = await ok<{ counts: { matched: number }; items: unknown[]; scope: unknown }>(await aud.get(`/api/v1/audit/events?period=all&q=${S.model}`), '감리 QZM 목록');
      const b = await ok<{ counts: { matched: number } }>(await da.get(`/api/v1/audit/events?period=all&q=${S.model}`), 'DA 목록');
      expect(a.scope).toEqual({ kind: 'auditor', systems: [OTHER.code] });
      expect(a.counts.matched).toBe(0);
      expect(a.items).toEqual([]);
      expect(b.counts.matched).toBe(daCount);
      const fa = await aud.get(`/api/v1/audit/events/export?period=all&q=${S.model}`);
      const fd = await da.get(`/api/v1/audit/events/export?period=all&q=${S.model}`);
      expect(fa.status()).toBe(200);
      expect(fd.status()).toBe(200);
      // 파일 = 첫 줄(필터 — 검색어가 적힌다) · 머리 줄 · 기록 줄. 감리 QZM은 기록 줄 0, DA는 문서 기록 줄이 화면 행 수만큼
      const body = async (x: typeof fa) => (await x.text()).replace(/^﻿/, '').trim().split('\r\n').slice(2);
      expect(await body(fa)).toEqual([]);
      // DA 파일에는 감리 QZM의 내려받기 기록(사유에 검색어)도 걸린다 — 문서 기록 줄(대상 ‘제목(문서 번호)’)만 센다
      const dRows = (await body(fd)).filter((l) => l.includes(`${MODEL_TITLE}(${S.model})`));
      expect(dRows).toHaveLength(daCount);
    } finally {
      await aud.dispose();
      await da.dispose();
    }
  });

  test('[BH-audit-020][BH-audit-003] 내려받기 — 지금 조건 · 건수 그대로 CSV(첫 줄 필터), 감리는 범위 표기 · 감리 자신의 내보내기만 감리에게 보인다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit?f=role&per=0');
    await loaded(page);
    const n = Number(/\((\d+)건\)/.exec(await xl(page).innerText())![1]);
    expect(n).toBeGreaterThan(0);
    await expect(head(page)).toContainText(`중 ${n}건`);
    let dl = page.waitForEvent('download');
    await xl(page).click();
    let file = await dl;
    expect(file.suggestedFilename()).toBe(`감사로그_전체기간_${n}건.csv`);
    let text = readFileSync((await file.path())!, 'utf8').replace(/^\ufeff/, '');
    expect(text.split('\r\n')[0]).toBe('필터: 전체 기간 · 종류 역할·권한');
    expect(text.trim().split('\r\n')).toHaveLength(n + 2);
    await expect(toastWith(page, `감사 로그 ${n}건을 엑셀로 내려받았습니다 — 필터: 전체 기간 · 종류 역할·권한 (파일 첫 줄에 기록)`)).toBeVisible();

    await open(page, accountAuth, 'taud', '/audit');
    await loaded(page);
    await expect(withText(page, '내려받기 — 감사 로그')).toHaveCount(0);
    const m = Number(/\((\d+)건\)/.exec(await xl(page).innerText())![1]);
    dl = page.waitForEvent('download');
    await xl(page).click();
    file = await dl;
    text = readFileSync((await file.path())!, 'utf8').replace(/^\ufeff/, '');
    expect(text.split('\r\n')[0]).toBe('필터: 최근 30일 · 감리 범위(ERP · 승인 완료 문서)');
    expect(text).not.toContain(S.rej);
    expect(text).not.toContain(S.wait);
    await expect(toastWith(page, `감사 로그 ${m}건을 엑셀로 내려받았습니다 — 필터: 최근 30일 · 감리 범위(ERP · 승인 완료 문서) (파일 첫 줄에 기록)`)).toBeVisible();
    // 감리 한 시스템 범위의 내보내기 = 그 시스템 업무 기록 → 감리 자신에게 보이고, DA의 내보내기(관리 기록)는 여전히 없다
    await page.reload();
    await loaded(page);
    const mine = withText(page, '내려받기 — 감사 로그');
    await expect(mine).toHaveCount(1);
    await expect(cell(mine, 2)).toHaveText('시험 감리');
  });

  test('[BH-audit-010][BH-audit-011][BH-audit-015] 검색 → 건수 줄 ‘N건 중 M건’ · 검색 칩 · 주소 q · 내려받기 건수, Esc로 지움, 모두 지우기', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    await loaded(page);
    await expect(head(page)).toContainText('결재 이력 · 공표 · 설정 · 역할 · 영구 삭제를 한 곳에서');
    const total = Number(/^(\d+)건/.exec(await head(page).innerText())![1]);
    const q = main(page).getByRole('textbox', { name: '사용자, 대상, 내용, 사유 찾기' });
    await q.fill(S.done);
    await expect.poll(() => params(page).get('q')).toBe(S.done);
    const m = await withText(page, S.done).count();
    await expect(rows(page)).toHaveCount(m);
    await expect(head(page)).toContainText(`${total}건 중 ${m}건 · 최근 30일 · 최근 순`);
    await expect(head(page).getByRole('button', { name: `검색: ${S.done} 필터 지우기` })).toBeVisible();
    await expect(xl(page)).toHaveText(`내려받기 (${m}건)`);
    await q.press('Escape');
    await expect(q).toHaveValue('');
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(head(page)).toContainText(`${total}건 · 최근 30일`);
    await q.fill(S.done);
    await main(page).getByRole('button', { name: '결재', exact: true }).click();
    await expect(head(page).getByRole('button', { name: '종류: 결재 필터 지우기' })).toBeVisible();
    await head(page).getByRole('button', { name: '모두 지우기' }).click();
    await expect(page).not.toHaveURL(/[?&](q|f|per)=/);
    await expect(q).toHaveValue('');
  });

  test('[BH-audit-009][BH-audit-012][BH-audit-013][BH-audit-014][BH-audit-016] 칩 · 더보기 · 기간 · 주소로 열기', async ({ page, accountAuth }) => {
    test.setTimeout(150_000); // 기간마다 끝까지 이어 받기 · CSV 내려받기 다섯 번(TP4206-R01 — 고른 30 · 1년 · 전체, 주소 per=0 · 365)
    await open(page, accountAuth, 'tda', '/audit');
    await loaded(page);
    const chip = (n: string) => main(page).getByRole('group', { name: '종류' }).getByRole('button', { name: n, exact: true });
    const more = main(page).getByRole('combobox', { name: '종류 더보기' });
    // 종류 분류(BH-audit-009) — 계정 기록은 역할·권한, 감사 로그 내보내기는 설정(목업 F2 기본)
    await chip('역할·권한').click();
    await expect(chip('역할·권한')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip('전체')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => params(page).get('f')).toBe('role');
    // 다시 받은 결과가 그려진 뒤(건수 줄 ‘N건 중 M건’ · 내려받기 건수)에 센다
    await expect(head(page)).toHaveText(/^\d+건 중 \d+건/);
    await loaded(page);
    const n = await rows(page).count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) expect(await cell(rows(page).nth(i), 3).innerText()).toMatch(/역할|계정|사용자|인증|비밀번호|잠금|로그인|최초 관리자/);
    await expect(withText(page, S.done)).toHaveCount(0);
    await chip('설정').click();
    await expect(withText(page, '내려받기 — 감사 로그').first()).toBeVisible();
    // 더보기 — 사전 반영 → 칩 모두 꺼짐, 칩을 누르면 더보기는 ‘더보기…’
    await more.selectOption('dict');
    await expect.poll(() => params(page).get('f')).toBe('dict');
    for (const c of ['전체', '자기 승인', '영구 삭제', '결재', '역할·권한', '설정']) await expect(chip(c)).toHaveAttribute('aria-pressed', 'false');
    await expect(withText(page, `제정 ${S.round}차 공표`)).toHaveCount(1);
    await chip('전체').click();
    await expect(more).toHaveValue('');
    // 기간 — 365 · 0은 주소에, 30은 생략
    const per = main(page).getByRole('combobox', { name: '기간' });
    // 기간을 바꾼 뒤 실제 행(BH-audit-014 · D-094 §6): 건수 = 서버가 그 기간으로 센 수, 보이는 행의 일시는 모두 그 기간 안, 범위 안 자료(완료 문서)는 남는다.
    // 기간 밖(30일 · 1년보다 오래된) 기록은 API로 만들 수 없다(감사 행 일시 = 서버 지금) — 빠지는 쪽은 모든 행의 일시 하한으로 본다.
    const da = await apiLogin(base(), 'tda');
    const dayStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const inWindow = async (days: number, matched: number) => {
      await expect(xl(page)).toHaveText(`내려받기 (${matched}건)`);
      await loadAll(page);
      const from = dayStr(new Date(Date.now() - days * 86_400_000));
      const ats = await rows(page).locator('td:first-child').allInnerTexts();
      // 끝까지 이어 받은 행 = 서버가 그 기간으로 센 수
      expect(ats.length).toBe(matched);
      for (const a of ats) expect(a.slice(0, 10) >= from, `${a} ≥ ${from}`).toBe(true);
      expect(await withText(page, S.done).count()).toBeGreaterThanOrEqual(2);
    };
    try {
      const count = async (period: string) => (await ok<{ counts: { matched: number } }>(await da.get(`/api/v1/audit/events?period=${period}`), `기간 ${period}`)).counts.matched;
      // 고른 기간 → 목록 요청 period · CSV 요청 period(주소 per 365 ↔ API period 365, 30 ↔ 30)
      let sent = periodSent(page, '/api/v1/audit/events');
      await per.selectOption('365');
      expect(await sent).toBe('365');
      await expect.poll(() => params(page).get('per')).toBe('365');
      await expect(head(page)).toContainText('최근 1년');
      await inWindow(365, await count('365'));
      sent = periodSent(page, '/api/v1/audit/events');
      await per.selectOption('30');
      expect(await sent).toBe('30');
      await expect(page).not.toHaveURL(/[?&]per=/);
      await expect(head(page)).toContainText('최근 30일');
      await inWindow(30, await count('30'));
      // CSV 요청 기간 — 행 확인이 끝난 뒤에(내려받기 자체가 감사 기록을 하나 더해 이어 받는 중이면 건수가 어긋난다)
      expect(await csvPeriod(page)).toBe('30');
      sent = periodSent(page, '/api/v1/audit/events');
      await per.selectOption('365');
      expect(await sent).toBe('365');
      await loaded(page);
      expect(await csvPeriod(page)).toBe('365');
      // 화면에서 전체 선택(TP4206-R01) — 목록 요청 · CSV 요청 모두 period=all, 주소 per=0
      sent = periodSent(page, '/api/v1/audit/events');
      await per.selectOption('0');
      expect(await sent).toBe('all');
      await expect.poll(() => params(page).get('per')).toBe('0');
      await expect(head(page)).toContainText('전체 기간');
      await loaded(page);
      expect(await csvPeriod(page)).toBe('all');
    } finally {
      await da.dispose();
    }
    // 주소로 열기(BH-audit-016) — 목업 상태 f=self&per=0&q: 자기 승인 기록이 없는 자료라 서버도 0건 → 필터 빈 결과
    const qbox = main(page).getByRole('textbox', { name: '사용자, 대상, 내용, 사유 찾기' });
    let urlSent = periodSent(page, '/api/v1/audit/events');
    await page.goto(`/audit?f=self&per=0&q=${encodeURIComponent(M)}`);
    expect(await urlSent).toBe('all'); // 주소 per=0 → API period all
    await expect(chip('자기 승인')).toHaveAttribute('aria-pressed', 'true');
    await expect(per).toHaveValue('0');
    await expect(qbox).toHaveValue(M);
    await expect(head(page)).toContainText('전체 기간');
    await expect(page.locator('#ab tr.er.none')).toContainText('필터에 맞는 기록이 없습니다');
    await expect(rows(page)).toHaveCount(0);
    // 주소로 열기 — 실제 행: 영구 삭제 · 전체 기간 · 검색 M → 영구 삭제 행 하나만 들어오고, M이 든 완료 문서 · 공표 행은 빠진다
    urlSent = periodSent(page, '/api/v1/audit/events');
    await page.goto(`/audit?f=purge&per=0&q=${encodeURIComponent(M)}`);
    expect(await urlSent).toBe('all');
    await expect(chip('영구 삭제')).toHaveAttribute('aria-pressed', 'true');
    await expect(qbox).toHaveValue(M);
    await loaded(page);
    await expect(rows(page)).toHaveCount(1);
    await expect(cell(rows(page).first(), 4)).toHaveText(`${S.goneId} ${W.gone.name}`);
    await expect(withText(page, S.done)).toHaveCount(0);
    await expect(withText(page, `제정 ${S.round}차 공표`)).toHaveCount(0);
    // 주소 per=0으로 연 뒤 CSV 요청도 period=all(TP4206-R01)
    expect(await csvPeriod(page)).toBe('all');
    // 사전 반영 · 1년 · 검색 M → 공표 행 + 사전 문서를 승인 완료로 끝낸 결재 이력(목업 56줄 f ‘dict’ — 완료 사전 문서의 마지막 승인)만 들어오고,
    // 영구 삭제 · 앞 단계 결재 이력(신청 등)은 빠진다(F-1449 · F-1450)
    urlSent = periodSent(page, '/api/v1/audit/events');
    await page.goto(`/audit?f=dict&per=365&q=${encodeURIComponent(M)}`);
    expect(await urlSent).toBe('365');
    await expect(more).toHaveValue('dict');
    await expect(per).toHaveValue('365');
    await loaded(page);
    await expect(withText(page, `제정 ${S.round}차 공표`)).toHaveCount(1);
    await expect(withText(page, W.gone.name)).toHaveCount(0);
    const apprRows = rows(page).filter({ has: page.locator('a[href^="/approvals?doc="]') });
    await expect(apprRows).toHaveCount(2);
    for (const id of [S.done, S.gone]) await expect(apprRows.filter({ has: page.locator(`a[href="/approvals?doc=${id}"]`) })).toHaveCount(1);
    for (const t of await apprRows.locator('td:nth-child(5)').allInnerTexts()) expect(t).toMatch(/ · 사전 반영$/);
    // 주소 per=365로 연 뒤 CSV 요청도 period=365(TP4206-R01)
    expect(await csvPeriod(page)).toBe('365');
  });

  test('[BH-audit-012] 칩 ‘결재’ = 결재 문서의 처리 이력(신청 · 승인 · 반려 — 목업 56줄 f=appr)', async ({ page, accountAuth }) => {
    // 전체로 연 뒤 칩을 실제로 누른다(TP4AUDF-01 · D-094 §6) — 누르기 전에는 다른 종류(공표 · 영구 삭제 · 내려받기) 행이 보이고, 누른 뒤 빠진다
    await open(page, accountAuth, 'tda', '/audit');
    await loadAll(page);
    const chip = (n: string) => main(page).getByRole('group', { name: '종류' }).getByRole('button', { name: n, exact: true });
    const others = [`제정 ${S.round}차 공표`, `${S.goneId} ${W.gone.name}`, '내려받기 — 감사 로그'];
    for (const t of others) await expect(withText(page, t).first()).toBeVisible();
    await expect(chip('전체')).toHaveAttribute('aria-pressed', 'true');
    await chip('결재').click();
    // 칩 켜짐(목업 chip on = aria-pressed) · 다른 칩 꺼짐 · 주소 f=appr
    await expect(chip('결재')).toHaveAttribute('aria-pressed', 'true');
    for (const c of ['전체', '자기 승인', '영구 삭제', '역할·권한', '설정']) await expect(chip(c)).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => params(page).get('f')).toBe('appr');
    // 다시 받은 결과가 그려진 뒤(건수 줄 ‘N건 중 M건’)에 끝까지 이어 받아 센다
    await expect(head(page)).toHaveText(/^\d+건 중 \d+건/);
    await loadAll(page);
    // 문서별 처리 이력 배지(셋째 칸) — 행 하나 = 문서 번호 링크 하나
    const badges = async (id: string) => (await rows(page).filter({ has: page.locator(`a[href="/approvals?doc=${id}"]`) }).locator('td:nth-child(3) .badge').allInnerTexts()).map((t) => t.trim());
    // 승인 완료 문서: 신청 + 승인(DA 승인 등)
    const done = await badges(S.done);
    expect(done, `완료 문서 ${S.done} 배지`).toContain('신청');
    expect(done.some((t) => / 승인$/.test(t)), `완료 문서 ${S.done} 배지 ${done.join(',')}`).toBe(true);
    // 반려 문서: 신청 + 반려(빨강)
    const rej = await badges(S.rej);
    expect(rej, `반려 문서 ${S.rej} 배지`).toContain('신청');
    expect(rej, `반려 문서 ${S.rej} 배지`).toContain('반려');
    const rejRow = rows(page).filter({ has: page.locator(`a[href="/approvals?doc=${S.rej}"]`) }).filter({ has: page.locator('td:nth-child(3) .badge', { hasText: /^반려$/ }) });
    await expect(rejRow.locator('td:nth-child(3) .badge')).toHaveClass(/b-danger/);
    // 진행 중 문서: 신청만
    expect(await badges(S.wait), `진행 중 문서 ${S.wait} 배지`).toEqual(['신청']);
    // 다른 종류 행은 빠진다 — 공표 · 영구 삭제 · 감사 로그 내보내기 · 계정 기록
    for (const t of others) await expect(withText(page, t)).toHaveCount(0);
    const n = await rows(page).count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const r = rows(page).nth(i);
      await expect(cell(r, 4).locator('a[href^="/approvals?doc="]')).toHaveCount(1);
      expect(await cell(r, 3).innerText()).not.toMatch(/공표|영구 삭제|내려받기|로그인|로그아웃|역할|비밀번호/);
    }
  });

  test('[BH-audit-017][BH-audit-018][BH-audit-019] 빈 상태 세 갈래 — 필터 때문(실제 DB) · 기록 없음 · 기간 때문(목록 응답만 바꿈)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', `/audit?q=${encodeURIComponent('없는검색어zz')}`);
    const none = page.locator('#ab tr.er.none');
    await expect(none).toContainText('필터에 맞는 기록이 없습니다');
    await none.getByRole('button', { name: '모두 지우기' }).click();
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(rows(page).first()).toBeVisible();

    const fake = (counts: { inPeriod: number; matched: number; older: number }) => (r: import('@playwright/test').Route) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], nextCursor: null, counts, scope: { kind: 'all', systems: null } }) });
    await page.route('**/api/v1/audit/events?*', fake({ inPeriod: 0, matched: 0, older: 0 }));
    await page.goto('/audit?f=role');
    await expect(page.locator('#ab tr.er.first')).toHaveText('아직 감사 기록이 없습니다결재 · 공표 · 설정 · 역할 변경 · 영구 삭제가 일어나면 시간순으로 쌓입니다.');
    await page.unroute('**/api/v1/audit/events?*');
    await page.route('**/api/v1/audit/events?*', fake({ inPeriod: 0, matched: 0, older: 7 }));
    await page.goto('/audit');
    const per = page.locator('#ab tr.er.none');
    await expect(per).toContainText('최근 30일 기록이 없습니다더 오래된 기록 7건이 있습니다.');
    await page.unroute('**/api/v1/audit/events?*');
    await per.getByRole('button', { name: '전체 기간 보기' }).click();
    await expect.poll(() => params(page).get('per')).toBe('0');
    await expect(rows(page).first()).toBeVisible();
  });

  test('[BH-audit-021][FC-07] 문서 제목 · 반려 사유 · 공표 사유 · 영구 삭제 항목 · 사유의 기호(< > & 따옴표)는 필드마다 글자 그대로 — 요소로 바뀌지 않는다', async ({ page, accountAuth }) => {
    const noTags = async () => {
      for (const t of ['i', 'u', 's']) await expect(page.locator(`#ab ${t}`), `<${t}> 요소`).toHaveCount(0);
      // 화면이 만든 완료 결재 꼬리 <b>확정본 | 사전 반영</b>(목업 57줄)만 굵게 — 기록 값에서 생긴 <b>는 없어야 한다
      await expect(page.locator('#ab b').filter({ hasNotText: /^(확정본|사전 반영)$/ }), '<b> 요소(꼬리 밖)').toHaveCount(0);
    };
    // 결재 이력 — 신청 행 · 반려 행 모두 내용 = 문서 제목 원문, 반려 행 사유 = 반려 사유 원문, 대상 = 문서 번호 링크
    await open(page, accountAuth, 'tda', `/audit?q=${S.rej}`);
    await loaded(page);
    const doc = rows(page);
    expect(await doc.count()).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < (await doc.count()); i++) {
      await expect(cell(doc.nth(i), 4)).toHaveText(S.rej);
      await expect(cell(doc.nth(i), 5)).toHaveText(ODD_TITLE);
    }
    const r = withText(page, ODD).filter({ has: page.locator('.badge.b-danger') });
    await expect(r).toHaveCount(1);
    await expect(cell(r, 5)).toHaveText(ODD_TITLE);
    await expect(cell(r, 6)).toHaveText(ODD);
    await noTags();
    // 공표 — 사유 원문(대상 · 내용은 화면이 만든 링크 · 글)
    await page.goto('/audit?f=dict');
    await loaded(page);
    const pub = withText(page, `제정 ${S.round}차 공표`);
    await expect(pub).toHaveCount(1);
    await expect(cell(pub, 6)).toHaveText(ODD_PUB);
    await noTags();
    // 영구 삭제 — 항목 ‘ID 이름’ · 사유 원문
    await page.goto('/audit?f=purge');
    await loaded(page);
    const pg = withText(page, W.gone.name);
    await expect(pg).toHaveCount(1);
    await expect(cell(pg, 4)).toHaveText(`${S.goneId} ${W.gone.name}`);
    await expect(cell(pg, 6)).toHaveText(ODD_PURGE);
    await noTags();
  });
});
