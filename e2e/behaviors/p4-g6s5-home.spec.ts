// T-P4-G6S5 — 홈(SC-55) E2E 보강: 단위 시험만 · 시험 없음이던 BH-home 행을 실제 화면으로 덮는다(P4 G6 1회차 수정 ⑤).
// 기대 근거(목업 = 사양): docs/impl/trace/behaviors/home.json + docs/ux/mockups/home.html
//   70 ~ 72줄(머리 날짜 · 공통표준 · 기관 사전 제정 링크) · 103 ~ 132줄(오늘 할 일) · 136 ~ 145줄(업무 영역) · 147 ~ 164줄(현황) ·
//   166 ~ 176줄(내 신청 · 내 후보) · 189 ~ 195줄(막힘 사유) · 211 ~ 222줄(내 결재 · 기한 넘김 · 트리 접힘 안내) · 224 ~ 238줄(사전 구축 순서 · 배치).
// - 실제 브라우저 · 실제 API. 자료는 API로만 만든다(DB 직접 쓰기 없음). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll) —
//   앞 시험이 남긴 설정 · 자료에 기대지 않는다.
// - 화면이 아직 없는 행(업무 영역 표 · 현황 · 사전 변경 막대 · 내 후보 표 · 머리 링크 · 일부 할 일 줄)은 단언을 약하게 남기지 않고 test.fixme(사유)로 둔다.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { apiLogin, ok, pageAs, requestDict } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { offRules } from '../../packages/rules/src/policy';
import { addEntity, transactAtomic } from '../../packages/model-doc/src/index';
import { approveAll } from '../fixtures/dict-batch-data';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';
import type { PolicyBody } from '../../packages/domain/src/policy';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

// 가져오기 worker — 만든 즉시(준비 대기 전) 담고, DB를 되돌리기 전(beforeRestore)에 모두 끝난 것을 확인한다(p4-008-excel-import.spec.ts 선례 · TP4G6S5-08).
// 정리가 시작되면(closing) startImportWorker가 새 자식을 띄우지 않고, 정리 중에 담긴 자식은 담는 즉시 끈다.
const spawned = new Set<ChildProcess>();
let closing = false;
const isClosing = () => closing;
const track = (w: ChildProcess) => {
  spawned.add(w);
  if (closing) stopImportWorker(w);
};
async function stopAllWorkers(): Promise<void> {
  closing = true;
  while (spawned.size) {
    const batch = [...spawned];
    const res = await Promise.allSettled(batch.map((w) => stopImportWorkerAndWait(w)));
    const failed = res.flatMap((r) => (r.status === 'rejected' ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []));
    if (failed.length) throw new Error(`worker ${failed.length}개가 끝난 것을 확인하지 못했습니다 — ${failed.join(' / ')}`);
    for (const w of batch) spawned.delete(w);
  }
}
resetScenarioBeforeAll({ beforeRestore: stopAllWorkers });

const RUN = randomUUID().slice(0, 4).toUpperCase().replace(/[^A-Z]/g, 'Q');
const SYS = 'ERP';
const key = () => ({ 'idempotency-key': randomUUID() });
const ctxs: APIRequestContext[] = [];
const pages: Page[] = [];
/** 시험 안에서 연 화면 — 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다). beforeAll에서 연 공용 화면만 afterAll에서 닫는다 */
const testPages: Page[] = [];
let inTest = false;
const trackPage = (p: Page): void => void (inTest ? testPages : pages).push(p);
test.beforeEach(() => { inTest = true; });
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  inTest = false;
  for (const p of testPages.splice(0)) await p.context().close().catch(() => undefined);
});
let area = '';

async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  ctxs.push(c);
  return c;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  trackPage(p);
  return p;
}
test.afterAll(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
});

/** 기관 기준 오늘(한국 시간) — 목업 70줄 `M/D(요일)` */
function kstLabel(): string {
  const s = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  return `${m}/${d}(${'일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}
/** 같은 브라우저 컨텍스트(같은 localStorage)에서 계정만 바꾼다 — 세션 쿠키를 지우고 로그인 화면으로 */
async function relogin(p: Page, id: string): Promise<void> {
  await p.context().clearCookies();
  await p.goto('/login');
  await p.getByLabel('ID', { exact: true }).fill(id);
  await p.getByLabel('비밀번호', { exact: true }).fill(testPassword());
  await p.getByRole('button', { name: '로그인', exact: true }).click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
}
async function openHome(p: Page): Promise<void> {
  await p.goto('/');
  await expect(p.getByRole('heading', { level: 1, name: '홈' })).toBeVisible();
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#home [aria-busy="true"]')).toHaveCount(0);
}
const todo = (p: Page, name: string | RegExp) => p.locator('#home table.todo tbody tr').filter({ has: p.locator('td:first-child', { hasText: name }) });
const cells = async (p: Page, name: string | RegExp) => (await todo(p, name).locator('td').allTextContents()).map((x) => x.trim());
const sec = (p: Page, title: string) => p.locator('#home section.sec').filter({ has: p.locator('.sec-h h2', { hasText: title }) });
/** 두 칸의 섹션 제목(사전 구축 순서 카드는 h2 대신 굵은 제목) */
async function columns(p: Page): Promise<{ lf: boolean; cols: string[][] }> {
  // 렌더링된 두 칸 너비 비율 — 8:4면 왼쪽이 오른쪽의 2배, 4:8(lf)이면 절반(목업 home.html 13 ~ 14줄 grid 8fr · 4fr)
  const [w0, w1] = await p.locator('#home .hl').evaluate((hl) => [...hl.children].map((c) => c.getBoundingClientRect().width));
  expect(w0! > 0 && w1! > 0, '두 칸 모두 그려짐').toBe(true);
  const lf = await p.locator('#home .hl').evaluate((hl) => hl.classList.contains('lf'));
  expect(w0! / w1!, `칸 너비 ${w0}:${w1}`).toBeCloseTo(lf ? 0.5 : 2, 1);
  return p.locator('#home .hl').evaluate((hl) => ({
    lf: hl.classList.contains('lf'),
    cols: [...hl.children].map((col) =>
      [...col.querySelectorAll(':scope > section')].map((s) => (s.id === 'build-guide' ? (s.querySelector('b')?.textContent ?? '').trim() : (s.querySelector('.sec-h h2')?.textContent ?? '').trim())),
    ),
  }));
}

test.beforeAll('준비 — 시스템 ERP · 빈 업무 영역(후보가 가리킬 곳)', async ({ baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  if (!(await adm.get(`/api/v1/systems/${SYS}`)).ok())
    await ok(await adm.post('/api/v1/systems', { headers: key(), data: { code: SYS, name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } }), '시스템');
  area = (await ok<{ id: string }>(await adm.post(`/api/v1/systems/${SYS}/areas`, { headers: key(), data: { name: `홈후보영역${RUN}` } }), '영역')).id;
});

test.describe('처음 상태(막힌 신청 · 내 신청 없음) · 머리 · 링크', () => {
  test('[BH-home-001][BH-home-041][BH-home-034][BH-home-042][BH-home-029] DA — 제목 옆 오늘 M/D(요일) · ‘막힌 신청이 없습니다.’ · ‘진행 중인 신청이 없습니다.’ · [검수 기준] → 검수 기준 · [시스템 홈] → 시스템 홈', async ({ browser, baseURL }) => {
    const p = await page(browser, baseURL!, 'tda');
    await openHome(p);
    // 001 — 제목 ‘홈’ 옆 날짜(기관 기준 오늘)
    await expect(p.locator('.page-header #today')).toHaveText(kstLabel());
    // 041 — 반려 · 재검사 실패 · 검사 문제가 하나도 없으면
    await expect(sec(p, '막힘 사유').locator('.ok-line')).toHaveText('막힌 신청이 없습니다.');
    await expect(sec(p, '막힘 사유').locator('ol.reasons')).toHaveCount(0);
    // 034 — 내가 낸 진행 중 신청이 없으면
    await expect(p.locator('#mine .ok-line').first()).toHaveText('진행 중인 신청이 없습니다.');
    await expect(p.locator('#mine table')).toHaveCount(0);
    // 042 — 막힘 사유 [검수 기준] → rules
    await sec(p, '막힘 사유').getByRole('link', { name: '검수 기준' }).click();
    await expect(p).toHaveURL(/\/rules$/);
    // 029 — 업무 영역 [시스템 홈] → system
    await openHome(p);
    await p.locator('#areas').getByRole('link', { name: '시스템 홈' }).click();
    await expect(p).toHaveURL(/\/system$/);
  });
});

test.describe('배치 · 사전 구축 순서', () => {
  test('[BH-home-051] 대표 역할별 배치 — 모델러 8:4(오늘 할 일 · 업무 영역 | 내 신청 · 내 후보) · DA · 겸임 · Admin · 기관 담당자(4:8 좌우 바뀜)', async ({ browser, baseURL }) => {
    // 모델러 · 겸임이 등록한 후보 하나씩(내 후보 섹션은 ‘내가 등록한 후보가 있을 때’ — 목업 166줄 · 후보가 없을 때 섹션 없음은 BH-home-037)
    for (const [who, nm] of [['tmod', `홈후보${RUN}`], ['tmulti', `홈겸후보${RUN}`]] as const) {
      const c = await api(baseURL!, who);
      await ok(await c.post('/api/v1/candidates', { headers: key(), data: { items: [{ kind: 'word', name: nm, places: [{ areaId: area, ver: 1, entId: 'e-홈엔터티', entName: '홈엔터티', attrId: `a-홈엔터티-${nm}`, attrName: nm }] }] } }), `후보 등록 ${who}`);
    }

    const pm = await page(browser, baseURL!, 'tmod');
    await openHome(pm);
    expect(await columns(pm)).toEqual({ lf: false, cols: [['오늘 할 일', '업무 영역'], ['내 신청', '내 후보']] });

    // DA(모델 편집 없음) — 첫 칸 맨 위 ‘내 결재 · 기한 넘김’, 구축 순서 카드, 결재 흐름 · 막힘 사유 / 오른쪽 현황 · 내 신청 · 오래 머무는 결재 · 사전 변경
    const pd = await page(browser, baseURL!, 'tda');
    await openHome(pd);
    expect(await columns(pd)).toEqual({
      lf: false,
      cols: [
        ['내 결재 · 기한 넘김', '오늘 할 일', '사전 구축 순서', '업무 영역', '결재 흐름', '막힘 사유'],
        ['현황', '내 신청', '오래 머무는 결재', '사전 변경 · 최근 6주'],
      ],
    });
    // 모델러 + DA 겸임(대표 역할 DA, 모델 편집 있음 — 내 결재 섹션 없음, 등록한 후보가 있어 오른쪽 끝에 내 후보)
    const pt = await page(browser, baseURL!, 'tmulti');
    await openHome(pt);
    expect(await columns(pt)).toEqual({
      lf: false,
      cols: [
        ['오늘 할 일', '사전 구축 순서', '업무 영역', '결재 흐름', '막힘 사유'],
        ['현황', '내 신청', '오래 머무는 결재', '사전 변경 · 최근 6주', '내 후보'],
      ],
    });
    // Admin · 기관 담당자 — 좌우가 바뀐 4:8(.hl.lf): 현황 · 오래 머무는 결재 · 사전 변경이 왼쪽
    // (모델러 겸임이 아니면 내 신청은 없다 — 목업 233줄 ME.has('modeler') ? mine : '')
    for (const id of ['tadm', 'town']) {
      const pa = await page(browser, baseURL!, id);
      await openHome(pa);
      expect(await columns(pa), id).toEqual({
        lf: true,
        cols: [
          ['내 결재 · 기한 넘김', '현황', '오래 머무는 결재', '사전 변경 · 최근 6주'],
          ['오늘 할 일', '업무 영역', '결재 흐름', '막힘 사유'],
        ],
      });
    }
    // Admin · 기관 담당자의 모델러 겸임 — 같은 4:8, 내 신청이 왼쪽 칸 끝(목업 233줄), 모델 편집이 있어 내 결재 섹션 없음(211줄)
    const adm = await api(baseURL!, 'tadm');
    const own = await api(baseURL!, 'town');
    for (const [id, roles] of [['tview', ['admin', 'modeler']], ['town2', ['owner', 'modeler']]] as const) {
      const r = await ok<{ adminRequest: { id: string } | null }>(await adm.patch(`/api/v1/users/${id}`, { headers: key(), data: { roles: [...roles], systems: [SYS] } }), `${id} 겸임`);
      if (r.adminRequest) {
        const q = await ok<{ rev: number }>(await own.get(`/api/v1/admin-requests/${r.adminRequest.id}`), '확인 요청');
        await ok(await own.post(`/api/v1/admin-requests/${r.adminRequest.id}/confirm`, { headers: { 'if-match': String(q.rev) } }), `${id} 겸임 확인`);
      }
      expect((await ok<{ roles: string[] }>(await adm.get(`/api/v1/users/${id}`), id)).roles.sort(), `${id} 겸임 적용`).toEqual([...roles].sort());
      const pa = await page(browser, baseURL!, id);
      await openHome(pa);
      expect(await columns(pa), `${id} 모델러 겸임`).toEqual({
        lf: true,
        cols: [
          ['현황', '오래 머무는 결재', '사전 변경 · 최근 6주', '내 신청'],
          ['오늘 할 일', '업무 영역', '결재 흐름', '막힘 사유'],
        ],
      });
    }
  });

  test('[BH-home-049][BH-home-050] DA — ‘사전 구축 순서’ 카드(도메인그룹 즉시 저장 → 분류 신청 후 반영 → 단어 · 도메인 · 용어 → 신청) · [다시 보지 않기] → 사라짐 · 토스트 · 사용자별 기억', async ({ browser, baseURL }) => {
    const p = await page(browser, baseURL!, 'tda');
    await openHome(p);
    const card = p.locator('#build-guide');
    await expect(card.locator('b').first()).toHaveText('사전 구축 순서');
    const steps = card.locator('ol.bsteps > li:not(.ar)');
    // 목업 233줄: 도메인그룹 → 분류 → 단어 · 도메인 · 용어 [직접 등록] → [신청]
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toContainText('도메인그룹');
    await expect(steps.nth(0)).toContainText('즉시 저장');
    await expect(steps.nth(0).getByRole('link', { name: '도메인그룹' })).toHaveAttribute('href', '/domain-groups');
    await expect(steps.nth(1)).toContainText('분류');
    await expect(steps.nth(1)).toContainText('신청 후 반영');
    await expect(steps.nth(1).getByRole('link', { name: '분류' })).toHaveAttribute('href', '/domain-groups');
    await expect(steps.nth(2)).toHaveText(/^단어 · 도메인 · 용어 직접 등록 → 신청 신청 후 반영$/);
    await expect(steps.nth(2).getByRole('link', { name: '직접 등록' })).toHaveAttribute('href', '/dict-grid');
    await expect(steps.nth(2).getByRole('link', { name: '신청', exact: true })).toHaveAttribute('href', '/dictionary?basket=1');
    await expect(card).toContainText('그룹은 DA가 바로 저장하고 감사 로그에 남습니다. 분류와 단어 · 도메인 · 용어는 결재가 끝나야 사전에 반영됩니다.');

    // 050 — 닫기 → 카드 사라짐 · 토스트 · 다시 열어도 없음(사용자별)
    await card.getByRole('button', { name: '다시 보지 않기' }).click();
    await expect(p.locator('#build-guide')).toHaveCount(0);
    await expect(p.locator('#toasts .toast').filter({ hasText: '사전 구축 순서 안내를 닫았습니다' }).first()).toBeVisible();
    await openHome(p);
    await expect(p.locator('#build-guide')).toHaveCount(0);
    // 다른 DA(겸임)는 그대로 본다 — 사용자별로 기억: 같은 브라우저 컨텍스트(같은 저장소)에서 계정만 바꿔 확인(목업 226 · 236줄 키 dbm-home-buildguide-<id>)
    await relogin(p, 'tmulti');
    await openHome(p);
    await expect(p.locator('#build-guide b').first()).toHaveText('사전 구축 순서');
    // 다시 처음 DA로 — 닫은 기억은 그 사람에게 그대로
    await relogin(p, 'tda');
    await openHome(p);
    await expect(p.locator('#build-guide')).toHaveCount(0);
  });
});

test.describe('오늘 할 일 표', () => {
  // 상태가 없는 행의 상태 칸은 ‘—’(목업 home.html 135줄 `t.st || '<span class="faint">—</span>'`) — T-P4-G6S8에서 제품을 고쳐 fixme를 풀었다
  test('[BH-home-007][BH-home-011] 처리할 일 — 표(할 일 · 건수 · 가장 오래 · 상태 · 바로 가기)에 건수 > 0만 급한 순서, ‘가장 오래’ 없으면 ‘—’, 0건은 ‘문제 없음’ · DA 후보 큐 · 판단 대기', async ({ browser, baseURL }) => {
    const atDa = await requestDict(baseURL!, `홈할일 DA ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈할일${RUN}`, abbr: `HT${RUN}` }], 'none');
    const rej = await requestDict(baseURL!, `홈할일 반려 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈반려${RUN}`, abbr: `HR${RUN}` }], 'none');
    const da = await api(baseURL!, 'tda');
    const cur = await ok<{ rev: number }>(await da.get(`/api/v1/approvals/${rej.id}`), '반려할 문서');
    await ok(await da.post(`/api/v1/approvals/${rej.id}/reject`, { headers: { 'if-match': String(cur.rev), ...key() }, data: { why: 'G6S5 반려' } }), '반려');
    const cand = await ok<{ total: number }>(await da.get('/api/v1/candidates?state=open&limit=50'), '후보 큐');
    expect(cand.total, '전제 — 앞 시험이 등록한 판단 대기 후보').toBeGreaterThanOrEqual(1);

    // DA — 결재 대기(내 차례 · 오늘 만든 문서라 가장 오래 0일) → 후보 큐 · 판단 대기(가장 오래 없음 ‘—’)
    const p = await page(browser, baseURL!, 'tda');
    await openHome(p);
    const tbl = p.locator('#home table.todo');
    await expect(tbl.locator('thead th')).toHaveText(['할 일', '건수', '가장 오래', '상태', '바로 가기']);
    const names = (await tbl.locator('tbody tr td:first-child').allTextContents()).map((x) => x.trim());
    expect(names).toEqual(['결재 대기 · 내 차례', '후보 큐 · 판단 대기']);
    const q = await cells(p, '결재 대기 · 내 차례');
    expect(Number(q[1])).toBeGreaterThanOrEqual(1);
    expect(q[2]).toBe('0일');
    // 상태 — 기한 넘김이 없으면 빈 칸 대신 ‘—’(목업 home.html 99 · 135줄), 바로 가기 [결재함](approvals?box=queue)
    expect(q[3]).toBe('—');
    expect(q[4]).toBe('결재함');
    await expect(todo(p, '결재 대기 · 내 차례').getByRole('link', { name: '결재함' })).toHaveAttribute('href', '/approvals?box=queue');
    expect(await cells(p, '후보 큐 · 판단 대기')).toEqual(['후보 큐 · 판단 대기', String(cand.total), '—', '—', '후보 큐']);
    await expect(todo(p, '후보 큐 · 판단 대기').getByRole('link', { name: '후보 큐' })).toHaveAttribute('href', '/candidates');
    for (const n of await tbl.locator('tbody tr td:nth-child(2)').allTextContents()) expect(Number(n)).toBeGreaterThan(0);
    await expect(p.locator('#home .ok-line', { hasText: '문제 없음:' })).toHaveText('문제 없음: 보완 필요 · 내 신청 0건');
    expect(atDa.id).toBeTruthy();

    // 모델러 — 보완 필요(가장 오래 없음 ‘—’). 미준수 0건 분기(행 숨김 · ‘문제 없음’ 줄 · #areas 링크 없음)는 BH-home-020 시험에서 본다(TP4G6S5-04)
    const pm = await page(browser, baseURL!, 'tmod');
    await openHome(pm);
    expect((await pm.locator('#home table.todo tbody tr td:first-child').allTextContents()).map((x) => x.trim())).toEqual(['보완 필요 · 내 신청']);
    expect(await cells(pm, '보완 필요 · 내 신청')).toEqual(['보완 필요 · 내 신청', '1', '—', '반려·회수', rej.id]);
  });
});

test.describe('내 신청 · 모델 트리', () => {
  test('[BH-home-035][BH-home-036] 내 신청 — 완료 신청이 있으면 ‘완료 N건: ’ + 최근 3건 번호 끝 4자리 링크, [전체] → 결재함 내 신청', async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const done: string[] = [];
    for (let i = 0; i < 4; i++) done.push((await requestDict(baseURL!, `홈완료 ${i} ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈완료${'가나다라'[i]}${RUN}`, abbr: `H${'ABCD'[i]}${RUN}` }], 'done', 'tmodin')).id);
    const p = await page(browser, baseURL!, 'tmodin');
    await openHome(p);
    const line = p.locator('#mine .ok-line', { hasText: '완료' });
    const recent = done.slice(-3).reverse();
    await expect(line).toHaveText(`완료 4건: ${recent.map((id) => id.slice(-4)).join(', ')}`);
    const links = line.getByRole('link');
    await expect(links).toHaveText(recent.map((id) => id.slice(-4)));
    for (let i = 0; i < 3; i++) await expect(links.nth(i)).toHaveAttribute('href', `/approvals?doc=${recent[i]}`);
    await p.locator('#mine').getByRole('link', { name: '전체', exact: true }).click();
    await expect(p).toHaveURL(/\/approvals\?box=mine$/);
  });

  test('[BH-home-047][BH-home-048] 기관 담당자(모델 편집 없음) — 내 결재 아래 트리 접힘 안내 · 트리가 접힌 채 시작, 펼치거나 접으면 그 선택을 따름(모델러는 펼친 채)', async ({ browser, baseURL }) => {
    const p = await page(browser, baseURL!, 'town');
    await openHome(p);
    await expect(p.locator('#my-appr .ok-line').last()).toHaveText('모델 편집 권한이 없어 왼쪽 모델 트리는 접어 두었습니다. 트리 아래 [접기] 단추로 펼칠 수 있습니다.');
    const app = p.locator('#app');
    const col = p.getByRole('button', { name: '왼쪽 칸 접기 (Ctrl+B)' });
    const exp = p.getByRole('button', { name: '왼쪽 칸 펼치기 (Ctrl+B)' });
    await expect(app).toHaveClass(/\btreemin\b/);
    await expect(exp).toBeVisible();
    await expect(exp).toHaveAttribute('aria-expanded', 'false');
    // [펼치기] → 다시 열어도 펼친 채(사용자 선택)
    await exp.click();
    await expect(app).not.toHaveClass(/\btreemin\b/);
    await openHome(p);
    await expect(app).not.toHaveClass(/\btreemin\b/);
    await expect(col).toHaveAttribute('aria-expanded', 'true');
    // 다시 접음 → 다시 열어도 접힌 채
    await col.click();
    await expect(app).toHaveClass(/\btreemin\b/);
    await openHome(p);
    await expect(app).toHaveClass(/\btreemin\b/);
    // 모델 편집이 있는 모델러는 선택 전에도 펼친 채 · 안내 없음
    const pm = await page(browser, baseURL!, 'tmod');
    await openHome(pm);
    await expect(pm.locator('#app')).not.toHaveClass(/\btreemin\b/);
    await expect(pm.locator('#home')).not.toContainText('모델 편집 권한이 없어 왼쪽 모델 트리는 접어 두었습니다');
  });
});

test.describe('모델러 미준수', () => {
  test('[BH-home-020] 모델러 — 작업 중 영역의 미준수 수 ‘미준수 · 내 업무 영역’ · 첫 미준수 영역의 [표준 맞추기](standardize?area=…&f=todo)', async ({ baseURL, browser }) => {
    test.setTimeout(360_000);
    // 먼저 ‘없으면’ 분기(TP4G6S5-04 · 목업 home.html 124 · 135줄): 미준수 영역이 없는 모델러 — 미준수 0건이라 행이 숨고(act = n > 0)
    // ‘문제 없음’ 줄에 실리며, 대체 링크 [업무 영역](#areas)는 할 일 표에 나오지 않는다. (앞 시험의 반려 문서로 ‘보완 필요’ 1건이 표에 있다)
    const p0 = await page(browser, baseURL!, 'tmod');
    await openHome(p0);
    await expect(todo(p0, '미준수 · 내 업무 영역')).toHaveCount(0);
    await expect(p0.locator('#home .ok-line', { hasText: '문제 없음:' })).toHaveText('문제 없음: 미준수 · 내 업무 영역 0건');
    await expect(p0.locator('#home table.todo a[href="#areas"]')).toHaveCount(0);

    await startImportWorker(undefined, track, isClosing);
    const mod = await api(baseURL!, 'tmod');
    // 사전에 없는 이름 · 약어(미준수)로 정의서 가져오기 → 새 영역. 미준수 영역을 둘 만들어 ‘첫’ 영역 선택을 가린다(TP4G6S5-04)
    async function importBad(tag: string): Promise<string> {
      const t = `HZ${tag}${RUN}_TB`;
      const rows: DefRow[] = [
        { table_name: t, table_logical_name: `홈미준수${tag}${RUN}`, column_name: `HZQ${tag}${RUN}_COL`, column_logical_name: `홈없는말${tag}${RUN}`, data_type: 'VARCHAR2', length: '10', pk_yn: 'Y', required: 'Y' },
        { table_name: t, table_logical_name: `홈미준수${tag}${RUN}`, column_name: `HZR${tag}${RUN}_COL`, column_logical_name: `홈모를말${tag}${RUN}`, data_type: 'VARCHAR2', length: '20' },
      ];
      const up = await mod.post(`/api/v1/systems/${SYS}/model-imports`, { headers: key(), multipart: { target: 'new_area', areaName: `홈미준수영역${tag}${RUN}`, file: { name: 'g6s5.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(rows) } } });
      expect(up.status(), await up.text()).toBe(202);
      const bid = ((await up.json()) as { id: string }).id;
      type Batch = { status: string; rev: number; areaId: string | null };
      const batch = async () => ((await (await mod.get(`/api/v1/model-imports/${bid}`)).json()) as { batch: Batch }).batch;
      await expect.poll(async () => (await batch()).status, { timeout: 60_000 }).toBe('ready');
      const plan = (await (await mod.get(`/api/v1/model-imports/${bid}/plan`)).json()) as { planSeq: number };
      const c = await mod.post(`/api/v1/model-imports/${bid}/commit`, { headers: { 'if-match': String((await batch()).rev), ...key() }, data: { planSeq: plan.planSeq } });
      expect(c.status(), await c.text()).toBe(200);
      return (await batch()).areaId!;
    }
    const made = [await importBad('A'), await importBad('B')];
    // 판정이 끝나 미준수 수가 잡힐 때까지(작업 중 영역들의 합)
    type A = { id: string; bad?: number; off?: boolean; version: { state: string } };
    const bad = async () => ((await ok<{ items: A[] }>(await mod.get(`/api/v1/systems/${SYS}/areas?bad=true&limit=100`), '영역 목록')).items).filter((a) => !a.off && a.version.state === 'edit' && (a.bad ?? 0) > 0);
    await expect.poll(async () => (await bad()).filter((a) => made.includes(a.id)).length, { timeout: 90_000, message: '두 영역 미준수 판정' }).toBe(2);
    const list = await bad();
    expect(list.length, '미준수 영역이 둘 이상').toBeGreaterThanOrEqual(2);
    const n = list.reduce((s, a) => s + (a.bad ?? 0), 0);

    const p = await page(browser, baseURL!, 'tmod');
    await openHome(p);
    // 상태 칸(목업 135줄 ‘—’)은 표 규칙(BH-home-007)이라 그 행에서 단언한다 — 지금 제품 결함으로 fixme. 여기서는 이 행의 나머지 칸을 정확히 본다
    const row = await cells(p, '미준수 · 내 업무 영역');
    expect(row).toHaveLength(5);
    expect([row[0], row[1], row[2], row[4]]).toEqual(['미준수 · 내 업무 영역', String(n), '—', '표준 맞추기']);
    // 첫 미준수 영역(목록 순서 첫째) — 둘째 영역이 아니다
    const link = todo(p, '미준수 · 내 업무 영역').getByRole('link', { name: '표준 맞추기' });
    await expect(link).toHaveAttribute('href', `/standardize?area=${encodeURIComponent(list[0]!.id)}&f=todo`);
    await expect(link).not.toHaveAttribute('href', `/standardize?area=${encodeURIComponent(list[1]!.id)}&f=todo`);
    // 처리가 끝났으니 worker를 끈다(파일 끝 beforeRestore가 끝난 것을 다시 확인)
    await stopAllWorkers();
  });
});


// ---- T-P4-G6S8 — 홈 섹션(머리 판 링크 · 역할 요청 · 업무 영역 · 현황 · 내 후보 · 사전 변경 6주). 기대는 같은 API를 따로 읽어 목업 계산대로 만든다 ----
/** 한국 날짜(YYYY-MM-DD) — 지금 또는 주어진 시각 */
const kstYmd = (at?: string) => new Date(at ?? Date.now()).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const ymdMs = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
type Sys = { code: string; name: string; dbms: string };
type Ar = { id: string; name: string; off: boolean; tables: number; version: { state: string } };
type Comp = { tot: number; bad: number };
/** 볼 수 있는 시스템 · 지우지 않은 영역 · 영역마다 준수 */
async function areasOf(c: APIRequestContext): Promise<Array<{ s: Sys; a: Ar; comp: Comp }>> {
  const out: Array<{ s: Sys; a: Ar; comp: Comp }> = [];
  for (const s of (await ok<{ items: Sys[] }>(await c.get('/api/v1/systems?limit=200'), '시스템')).items)
    for (const a of (await ok<{ items: Ar[] }>(await c.get(`/api/v1/systems/${s.code}/areas?limit=200`), `${s.code} 영역`)).items.filter((x) => !x.off))
      out.push({ s, a, comp: await ok<Comp>(await c.get(`/api/v1/areas/${a.id}/compliance`), `${a.name} 준수`) });
  return out;
}
/** 사전 항목마다 마지막 변경의 한국 날짜(from 이후) — 목업 getDict()의 dt */
async function changeDays(c: APIRequestContext, from: string): Promise<string[]> {
  const last = new Map<string, string>();
  for (let page = 1; page <= 50; page++) {
    const r = await ok<{ items: Array<{ at: string; kind: string; item: string; itemId: string | null }>; total: number }>(await c.get(`/api/v1/dictionary/changes?per=all&act=all&limit=200&page=${page}`), '변경 내역');
    for (const x of r.items) {
      const k = `${x.kind}:${x.itemId ?? x.item}`;
      const d = kstYmd(x.at);
      if (!last.has(k) || last.get(k)! < d) last.set(k, d);
    }
    if (!r.items.length || page * 200 >= r.total || kstYmd(r.items[r.items.length - 1]!.at) < from) break;
  }
  return [...last.values()].filter((d) => d >= from);
}
const areaRowOf = (p: Page, name: string) => p.locator('#areas tbody tr').filter({ has: p.locator('td:first-child', { hasText: name }) });

test.describe('홈 섹션(T-P4-G6S8)', () => {
  test('[BH-home-002][BH-home-003] 머리 오른쪽 ‘공통표준 {n}차({판})’ → std-common(툴팁) · ‘기관 사전 제정 N차’(마지막 공표 차수) → dict-history', async ({ browser, baseURL }) => {
    const da = await api(baseURL!, 'tda');
    const eds = (await ok<{ items: Array<{ round: number; ver: string; current: boolean }> }>(await da.get('/api/v1/dictionary/common-editions'), '공통표준 판')).items;
    const cur = eds.find((e) => e.current) ?? eds[0];
    expect(cur, '전제 — 시드에 공통표준 판').toBeTruthy();
    const pub = await ok<{ round: number }>(await da.get('/api/v1/publication-state'), '공표 상태');
    const p = await page(browser, baseURL!, 'tda');
    await openHome(p);
    const dv = p.locator('.page-header #dictver');
    const common = `공통표준 ${cur!.round}차(${cur!.ver})`;
    await expect(dv).toHaveText(`${common} · 기관 사전 제정 ${pub.round}차`);
    const cl = dv.getByRole('link', { name: common, exact: true });
    await expect(cl).toHaveAttribute('title', '공통표준 · 행정표준코드 화면 열기');
    await cl.click();
    await expect(p).toHaveURL(/\/std-common$/);
    await openHome(p);
    await dv.getByRole('link', { name: `기관 사전 제정 ${pub.round}차`, exact: true }).click();
    await expect(p).toHaveURL(/\/dict-history$/);
  });

  test('[BH-home-013] Admin — 역할 요청이 없으면 ‘역할 요청 0건’은 문제 없음 쪽, 있으면 ‘역할 요청’ N건 · 첫 요청자 이름 → settings?user=…', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    type AR = { id: string; kind: string; requester: string; requesterName: string; status: string; rev: number };
    const waiting = async () => (await ok<{ items: AR[] }>(await adm.get('/api/v1/admin-requests?status=wait&limit=50'), '관리 변경 요청')).items.filter((x) => x.kind === 'role_change');
    expect(await waiting(), '전제 — 대기 중인 역할 요청 없음').toHaveLength(0);
    const p = await page(browser, baseURL!, 'tadm');
    await openHome(p);
    await expect(todo(p, /^역할 요청$/)).toHaveCount(0);
    const calm = p.locator('#home .ok-line', { hasText: '문제 없음:' });
    const quiet = (await calm.count()) ? await calm.textContent() : await p.locator('#home .sec.calm .end').getAttribute('title');
    expect(quiet).toContain('역할 요청 0건');

    // 두 사람이 역할 변경을 요청 — 첫 요청자는 대기 목록 순서의 첫째
    const reqs: Array<{ who: string; id: string }> = [];
    for (const who of ['tmod', 'tmodin']) {
      const me = await api(baseURL!, who);
      const r = await ok<{ request: { id: string } }>(await me.post('/api/v1/me/role-request', { headers: key(), data: { want: 'role', role: 'da', why: `G6S8 역할 요청 ${RUN}` } }), `역할 요청 ${who}`);
      reqs.push({ who, id: r.request.id });
    }
    const w = await waiting();
    expect(w).toHaveLength(2);
    await openHome(p);
    expect(await cells(p, /^역할 요청$/)).toEqual(['역할 요청', '2', '—', '—', w[0]!.requesterName]);
    const go = todo(p, /^역할 요청$/).getByRole('link', { name: w[0]!.requesterName, exact: true });
    await expect(go).toHaveAttribute('href', `/settings?user=${encodeURIComponent(w[0]!.requester)}`);
    await go.click();
    await expect(p).toHaveURL(new RegExp(`/settings\\?user=${w[0]!.requester}$`));
    // 뒤 시험에 남기지 않는다 — 요청 취소
    for (const r of reqs) {
      const me = await api(baseURL!, r.who);
      const cur = w.find((x) => x.id === r.id)!;
      await ok(await me.post(`/api/v1/me/role-request/withdraw?requestId=${r.id}`, { headers: { 'if-match': String(cur.rev) } }), `역할 요청 취소 ${r.who}`);
    }
  });

  test('[BH-home-037] 내 후보 — 모델러가 등록한 후보(이름 → candidates?c=… · 종류 · 상태) + [후보 큐], 등록한 후보가 없으면 섹션 없음', async ({ browser, baseURL }) => {
    const mod = await api(baseURL!, 'tmod');
    // 공동 등록(TP4G6S8-03 · 목업 home.html 179줄 c.loc.some(l => l.by === ME.id)) — tmulti가 등록한 후보에 tmod가 발생 위치를 더하면 tmod의 내 후보
    const joint = `홈겸후보${RUN}`;
    await ok(await mod.post('/api/v1/candidates', { headers: key(), data: { items: [{ kind: 'word', name: joint, places: [{ areaId: area, ver: 1, entId: 'e-홈공동', entName: '홈공동', attrId: `a-홈공동-${joint}`, attrName: joint }] }] } }), '공동 등록');
    type C = { id: string; name: string; kind: 'word' | 'term'; state: string; createdBy: { id: string } };
    const all: C[] = [];
    let cursor = '';
    do {
      const r = await ok<{ items: C[]; nextCursor: string | null }>(await mod.get(`/api/v1/candidates?state=all&limit=200${cursor ? `&cursor=${cursor}` : ''}`), '후보');
      all.push(...r.items);
      cursor = r.nextCursor ?? '';
    } while (cursor);
    const placedBy = new Map<string, string[]>();
    for (const c of all.filter((x) => x.createdBy.id !== 'tmod')) {
      const d = await mod.get(`/api/v1/candidates/${encodeURIComponent(c.id)}`);
      if (d.ok()) placedBy.set(c.id, ((await d.json()) as { places: Array<{ by: { id: string } }> }).places.map((x) => x.by.id));
    }
    const mine = all.filter((c) => c.createdBy.id === 'tmod' || !!placedBy.get(c.id)?.includes('tmod'));
    const jc = all.find((c) => c.name === joint);
    expect(jc?.createdBy.id, '전제 — 공동 등록 후보는 tmulti가 먼저 등록').toBe('tmulti');
    expect(mine.map((c) => c.name), '공동 등록 후보도 내 후보').toContain(joint);
    expect(mine.length, '전제 — BH-home-051에서 tmod가 등록한 후보').toBeGreaterThanOrEqual(1);
    const KIND = { word: '단어', term: '용어' } as const;
    const ST: Record<string, string> = { open: '판단 대기', converting: '신청 전환', done: '등록 완료', rejected: '반려', guided: '기존 표준어 안내' };
    const p = await page(browser, baseURL!, 'tmod');
    await openHome(p);
    const s = sec(p, '내 후보');
    const rows = await s.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').trim())));
    expect(rows).toEqual(mine.map((c) => [`${c.name} ${KIND[c.kind]}`, ST[c.state]]));
    await expect(s.getByRole('link', { name: mine[0]!.name, exact: true })).toHaveAttribute('href', `/candidates?c=${encodeURIComponent(mine[0]!.id)}`);
    await expect(s.locator('.sec-h').getByRole('link', { name: '후보 큐' })).toHaveAttribute('href', '/candidates');
    // 판단 대기는 흐린 글씨(꼬리표 아님) — 목업 169줄
    if (mine[0]!.state === 'open') await expect(s.locator('tbody tr').first().locator('td.r .muted')).toHaveText('판단 대기');
    // 후보를 등록한 적 없는 모델러(tmodin) — 섹션 없음
    expect(all.some((c) => c.createdBy.id === 'tmodin'), '전제 — tmodin이 등록한 후보 없음').toBe(false);
    const pi = await page(browser, baseURL!, 'tmodin');
    await openHome(pi);
    await expect(sec(pi, '내 후보')).toHaveCount(0);
    expect(await columns(pi)).toEqual({ lf: false, cols: [['오늘 할 일', '업무 영역'], ['내 신청']] });
  });

  test('[BH-home-023][BH-home-024][BH-home-027][BH-home-028][BH-home-052][BH-home-025] 업무 영역 — 표 · 미산정 · 준수율 막대(목표선 · 목표 미만) · 아래 안내 · 모델러는 담당 시스템만 · 편집 없으면 ‘모델 없음’ · 영역 없으면 안내', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    // 다른 시스템의 영역(모델러 범위 밖) 하나 · 영역 없는 시스템 하나
    const other = `HO${RUN}`;
    const empty = `HE${RUN}`;
    for (const code of [other, empty]) await ok(await adm.post('/api/v1/systems', { headers: key(), data: { code, name: `홈시스템${code}`, dbms: 'PostgreSQL', dbmsVersion: '16', schema: code.toLowerCase() } }), `시스템 ${code}`);
    await ok(await adm.post(`/api/v1/systems/${other}/areas`, { headers: key(), data: { name: `홈밖영역${RUN}` } }), '다른 시스템 영역');
    const goal = (await ok<{ goalPct?: number }>(await adm.get('/api/v1/approval-policy'), '결재 정책')).goalPct;
    expect(typeof goal, '전제 — 운영 목표').toBe('number');
    const pol = await ok<{ ver: number; body: PolicyBody }>(await adm.get('/api/v1/rule-policy'), '검수 기준');
    const ver = pol.ver;
    // 꺼 둔 규칙(목업 home.html 148줄 offRulesHtml — TP4G6S8-04): 있으면 ‘ · 미적용 규칙 N개’ 링크(/rules?f=off, 툴팁 = 규칙 이름)
    const off = offRules(pol.body);
    const every = await areasOf(adm);

    // Admin — 모든 시스템의 영역(024), 머리 · 빈 영역(023 미산정 · 052 모델 없음) · 미준수 영역(027 막대) · 아래 안내(028)
    const p = await page(browser, baseURL!, 'tadm');
    await openHome(p);
    const s = p.locator('#areas');
    await expect(s.locator('thead th')).toHaveText(['영역', '시스템', '단계', '준수율', '미준수', '다음 행동']);
    expect((await s.locator('tbody tr td:first-child').allTextContents()).map((x) => x.trim())).toEqual(every.map((x) => x.a.name));
    const blank = every.find((x) => x.a.name === `홈후보영역${RUN}`)!;
    expect((await areaRowOf(p, `홈후보영역${RUN}`).locator('td').allTextContents()).map((x) => x.trim())).toEqual([`홈후보영역${RUN}`, `${blank.s.name} ${blank.s.dbms.split(' ')[0]}`, '작업', '미산정', '—', '모델 없음']);
    await expect(areaRowOf(p, `홈후보영역${RUN}`).locator('.badge.b-warning')).toHaveAttribute('title', '엔터티 · 속성이 없어 준수율을 계산하지 않았습니다');
    await expect(areaRowOf(p, `홈후보영역${RUN}`).getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
    const badA = every.find((x) => x.a.name === `홈미준수영역A${RUN}`)!;
    expect(badA.comp.tot, '전제 — BH-home-020이 가져온 미준수 영역').toBeGreaterThan(0);
    const rate = Math.floor(((badA.comp.tot - badA.comp.bad) / badA.comp.tot) * 100);
    const rowA = areaRowOf(p, `홈미준수영역A${RUN}`);
    expect((await rowA.locator('td').allTextContents()).map((x) => x.trim())).toEqual([`홈미준수영역A${RUN}`, `${badA.s.name} ${badA.s.dbms.split(' ')[0]}`, '표준 맞추기', `${rate}%`, String(badA.comp.bad), '표준 맞추기']);
    await expect(rowA.locator('.mbar')).toHaveClass(rate < goal! ? 'mbar bad' : 'mbar');
    await expect(rowA.locator('.mbar i')).toHaveAttribute('style', `width: ${rate}%;`);
    await expect(rowA.locator('.mbar b')).toHaveAttribute('style', `left: ${goal}%;`);
    await expect(rowA.getByRole('link', { name: '표준 맞추기' })).toHaveAttribute('href', `/standardize?area=${encodeURIComponent(badA.a.id)}&f=todo`);
    await expect(rowA.getByRole('link', { name: `홈미준수영역A${RUN}` })).toHaveAttribute('href', `/model?area=${encodeURIComponent(badA.a.id)}`);
    await expect(s.locator('.ok-line')).toHaveText(`막대의 세로 눈금은 목표 준수율 ${goal}%입니다. 준수율은 검수 기준 v${ver}로 계산합니다${off.length ? ` · 미적용 규칙 ${off.length}개` : ''}.`);
    if (off.length) {
      const offLink = s.locator('.ok-line').getByRole('link', { name: `미적용 규칙 ${off.length}개` });
      await expect(offLink).toHaveAttribute('href', '/rules?f=off');
      await expect(offLink).toHaveAttribute('title', off.join(' · '));
    } else await expect(s.locator('.ok-line a')).toHaveCount(0);
    await expect(areaRowOf(p, `홈밖영역${RUN}`)).toHaveCount(1);

    // 모델러(ERP 담당) — 담당 시스템 영역만(024), 편집이 있어 빈 영역은 [모델 엑셀 가져오기] · [모델 시작](052 대조)
    const pm = await page(browser, baseURL!, 'tmod');
    await openHome(pm);
    expect((await pm.locator('#areas tbody tr td:first-child').allTextContents()).map((x) => x.trim())).toEqual(every.filter((x) => x.s.code === SYS).map((x) => x.a.name));
    await expect(areaRowOf(pm, `홈밖영역${RUN}`)).toHaveCount(0);
    const nb = areaRowOf(pm, `홈후보영역${RUN}`);
    expect((await nb.locator('td').last().textContent())!.trim()).toBe('모델 엑셀 가져오기 · 모델 시작');
    await expect(nb.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveAttribute('href', `/import-excel?area=${encodeURIComponent(blank.a.id)}`);
    await expect(nb.getByRole('link', { name: '모델 시작' })).toHaveAttribute('href', `/model?area=${encodeURIComponent(blank.a.id)}`);

    // 영역 없는 시스템만 맡은 모델러 — ‘담당 업무 영역이 없습니다.’(025)
    const own = await api(baseURL!, 'town');
    const r = await ok<{ adminRequest: { id: string } | null }>(await adm.patch('/api/v1/users/tmodin', { headers: key(), data: { systems: [empty] } }), 'tmodin 담당 바꿈');
    if (r.adminRequest) {
      const q = await ok<{ rev: number }>(await own.get(`/api/v1/admin-requests/${r.adminRequest.id}`), '확인 요청');
      await ok(await own.post(`/api/v1/admin-requests/${r.adminRequest.id}/confirm`, { headers: { 'if-match': String(q.rev) } }), 'tmodin 담당 확인');
    }
    expect((await ok<{ systems: string[] }>(await adm.get('/api/v1/users/tmodin'), 'tmodin')).systems).toEqual([empty]);
    const pe = await page(browser, baseURL!, 'tmodin');
    await openHome(pe);
    await expect(pe.locator('#areas tbody tr')).toHaveCount(1);
    await expect(pe.locator('#areas tbody tr td')).toHaveText('담당 업무 영역이 없습니다.');
  });

  test('[BH-home-030][BH-home-031][BH-home-032] 현황 — 항목 · 값 · 기준 · 판정 7줄 · 항목 링크 · 좁은 칸이면 기준 열이 숨고 값 아래 작은 글씨', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const goal = (await ok<{ goalPct: number }>(await adm.get('/api/v1/approval-policy'), '결재 정책')).goalPct;
    const st = await ok<{ late: number; live: number; avgMs: number | null; slaDays: number }>(await adm.get('/api/v1/approval-stats?period=all'), '결재 집계');
    const every = await areasOf(adm);
    const tot = every.reduce((n, x) => n + x.comp.tot, 0);
    const okN = every.reduce((n, x) => n + x.comp.tot - x.comp.bad, 0);
    const rate = tot ? Math.floor((okN / tot) * 100) : 0;
    const dict = (await ok<{ total: number }>(await adm.get('/api/v1/dictionary/search?limit=1'), '사전')).total;
    const today = kstYmd();
    const month = (await changeDays(adm, `${today.slice(0, 7)}-01`)).length;
    let candN = 0;
    let cursor = '';
    do {
      const r = await ok<{ items: unknown[]; nextCursor: string | null }>(await adm.get(`/api/v1/candidates?state=open&limit=200${cursor ? `&cursor=${cursor}` : ''}`), '후보 큐');
      candN += r.items.length;
      cursor = r.nextCursor ?? '';
    } while (cursor);
    const avg = (st.avgMs ?? 0) / 864e5;
    const sla = st.slaDays;
    const conf = every.filter((x) => x.a.version.state === 'confirmed').length;
    const rev = every.filter((x) => x.a.version.state === 'review').length;

    const p = await page(browser, baseURL!, 'tadm');
    await openHome(p);
    const s = sec(p, '현황');
    await expect(s.locator('thead th')).toHaveText(['항목', '값', '기준', '판정']);
    // 값 칸 = 값 + (좁을 때만 보이는) 기준 작은 글씨 — 둘을 나눠 읽는다
    const rows = await s.locator('tbody tr').evaluateAll((trs) =>
      trs.map((tr) => {
        const td = [...tr.querySelectorAll('td')];
        const lb = td[1]!.querySelector('.lb')?.textContent ?? null;
        return [td[0]!.textContent, (td[1]!.firstChild?.textContent ?? '').trim(), lb, td[2]!.textContent, td[3]!.textContent, td[3]!.className];
      }),
    );
    const g = (bad: boolean) => `gap ${bad ? 'bad' : 'ok'}`;
    expect(rows).toEqual([
      ['표준 준수율', tot ? `${rate}%` : '미산정', `목표 ${goal}%`, `목표 ${goal}%`, tot ? (rate < goal ? `${goal - rate}%p 부족` : '충족') : '—', tot ? g(rate < goal) : 'gap ok'],
      ['기한 넘긴 결재 · 기관 전체', String(st.late), '0건', '0건', st.late ? `${st.late}건 넘김` : '충족', g(st.late > 0)],
      ['평균 처리 기간', `${avg.toFixed(1)}일`, `${sla}일 이내`, `${sla}일 이내`, avg > sla ? `${(avg - sla).toFixed(1)}일 초과` : '충족', g(avg > sla)],
      ['진행 중 결재', String(st.live), null, '—', '—', 'gap ok'],
      ['확정된 업무 영역', `${conf}/${every.length}`, null, '—', `검토 중 ${rev}`, 'gap ok'],
      ['표준 사전 항목', String(dict), null, '—', `이번 달 ${month}건 변경`, 'gap ok'],
      ['후보 큐 대기', String(candN), null, '—', '—', 'gap ok'],
    ]);
    // 031 — 항목 링크(Admin은 DA · 기관 담당자가 아니라 진행 중 결재 → 내 신청)
    const href = (n: string) => s.getByRole('link', { name: n, exact: true });
    await expect(href('표준 준수율')).toHaveAttribute('href', '#areas');
    await expect(href('기한 넘긴 결재 · 기관 전체')).toHaveAttribute('href', '#stale');
    await expect(href('진행 중 결재')).toHaveAttribute('href', '/approvals?box=mine');
    await expect(href('확정된 업무 영역')).toHaveAttribute('href', '#areas');
    await expect(href('표준 사전 항목')).toHaveAttribute('href', '/dictionary');
    await expect(href('후보 큐 대기')).toHaveAttribute('href', '/candidates');
    await expect(s.getByRole('link', { name: '평균 처리 기간' })).toHaveCount(0);
    // DA — 진행 중 결재 → 결재함 전체(box=all)
    const pd = await page(browser, baseURL!, 'tda');
    await openHome(pd);
    await expect(sec(pd, '현황').getByRole('link', { name: '진행 중 결재', exact: true })).toHaveAttribute('href', '/approvals?box=all');
    // 링크를 누르면 그 화면
    await href('표준 사전 항목').click();
    await expect(p).toHaveURL(/\/dictionary$/);
    await openHome(p);
    await href('후보 큐 대기').click();
    await expect(p).toHaveURL(/\/candidates$/);
    // 032 — 넓은 칸(1920, 트리 접힘): 기준 열 보임 · 작은 글씨 숨김 / 좁은 칸(화면 1600 = 앱 최소 폭 + 왼쪽 트리 펼침 → 두 칸 영역 1476px 이하):
    // 기준 열 숨김 · 값 아래 작은 글씨(목업 home.html 38 ~ 45줄 @container hl (max-width:1476px))
    await openHome(p);
    await expect(s.locator('th.bc')).toBeVisible();
    await expect(s.locator('.lb').first()).toBeHidden();
    await p.setViewportSize({ width: 1600, height: 1000 });
    await p.getByRole('button', { name: '왼쪽 칸 펼치기 (Ctrl+B)' }).click();
    expect(await p.locator('#home .hl').evaluate((e) => e.getBoundingClientRect().width), '전제 — 두 칸 영역이 1476px 이하').toBeLessThanOrEqual(1476);
    await expect(s.locator('th.bc')).toBeHidden();
    await expect(s.locator('td.bc').first()).toBeHidden();
    await expect(s.locator('.lb').first()).toBeVisible();
    const [vb, lb] = await s.locator('tbody tr').first().locator('td.v').evaluate((td) => [td.getBoundingClientRect().bottom, td.querySelector('.lb')!.getBoundingClientRect().top]);
    expect(lb! >= vb! - 20 && lb! > (await s.locator('tbody tr').first().locator('td.v').evaluate((td) => td.getBoundingClientRect().top)), '작은 글씨가 값 아래 줄').toBe(true);
    await p.getByRole('button', { name: '왼쪽 칸 접기 (Ctrl+B)' }).click();
    await p.setViewportSize({ width: 1920, height: 1080 });
  });

  test('[BH-home-044] 사전 변경 · 최근 6주 — 주별 막대 6개(끝 = 오늘 − 7i) · 바뀐 항목 수 · 공표 주 강조 + ‘공표’ · [변경 내역]', async ({ browser, baseURL }) => {
    // 이번 묶음에서 사전이 바뀐 날이 있게 — 반영까지 끝난 신청 하나
    await requestDict(baseURL!, `홈6주 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈육주${RUN}`, abbr: `HW${RUN}` }], 'done');
    const da = await api(baseURL!, 'tda');
    const today = kstYmd();
    const T0 = ymdMs(today);
    const W = [5, 4, 3, 2, 1, 0].map((i) => ({ end: T0 - i * 7 * 864e5, start: T0 - i * 7 * 864e5 - 6 * 864e5 }));
    const days = await changeDays(da, new Date(W[0]!.start).toISOString().slice(0, 10));
    const pubAt = (await ok<{ at: string | null }>(await da.get('/api/v1/publication-state'), '공표 상태')).at;
    const pub = pubAt ? ymdMs(kstYmd(pubAt)) : null;
    const want = W.map((w) => {
      const n = days.filter((d) => ymdMs(d) >= w.start && ymdMs(d) <= w.end).length;
      const isPub = pub !== null && pub >= w.start && pub <= w.end;
      const e = new Date(w.end);
      return { n: n ? String(n) : '', label: `${e.getUTCMonth() + 1}/${e.getUTCDate()}${isPub ? ' 공표' : ''}`, cls: isPub ? 'c pub' : 'c', raw: n };
    });
    expect(want[5]!.raw, '전제 — 이번 주에 바뀐 항목').toBeGreaterThan(0);
    const max = Math.max(...want.map((w) => w.raw), 1);
    const p = await page(browser, baseURL!, 'tda');
    await openHome(p);
    const s = sec(p, '사전 변경 · 최근 6주');
    const cs = s.locator('.cols6 .c');
    await expect(cs).toHaveCount(6);
    await expect(cs.locator('span')).toHaveText(want.map((w) => w.label));
    await expect(cs.locator('b')).toHaveText(want.map((w) => w.n));
    expect(await cs.evaluateAll((els) => els.map((e) => e.className))).toEqual(want.map((w) => w.cls));
    expect(await cs.locator('i').evaluateAll((els) => els.map((e) => (e as HTMLElement).style.height))).toEqual(want.map((w) => `${(w.raw / max) * 64}px`));
    await s.locator('.sec-h').getByRole('link', { name: '변경 내역' }).click();
    await expect(p).toHaveURL(/\/dict-history$/);
  });
});

// ---- 홈 집계(homeGetSummary — T-P5-002)로 채운 행(T-P5-006): 예전 fixme 012 · 021 · 026 · 040 ----
type Summary = {
  recheckFail: { n: number; first: string | null } | null;
  linkPending: { n: number; first: string | null } | null;
  blocks: Array<{ kind: string; n: number; texts: Array<{ text: string; docs: string[]; more: number }> }> | null;
  areas: Array<{ id: string; name: string; next: { kind: string; docId: string | null; docIds?: string[] } }>;
};
const summaryOf = async (c: APIRequestContext) => ok<Summary>(await c.get('/api/v1/home/summary'), '홈 집계');

test.describe('홈 집계 행(T-P5-006)', () => {
  test('[BH-home-012] DA — 재검사 실패 이력이 있는 진행 중 문서 → ‘재검사 실패 · 신청자 보완’ N건 · ‘실패’ · 첫 문서 링크(목업 home.html 102줄)', async ({ browser, baseURL }) => {
    // 같은 영문약어를 쓰는 두 신청 — 먼저 것이 반영된 뒤 뒤 것을 DA가 승인하면 반영 직전 재검사에서 막혀 ‘재검사 실패’ 이력이 남고 문서는 DA 단계 그대로(approvals-g6b11 failingDoc과 같은 방법)
    const abbr = `RF${RUN}`;
    const first = await requestDict(baseURL!, `홈재검사 먼저 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈재검사가${RUN}`, abbr, after: { eng: `${abbr} One` } }], 'none', 'tmodin');
    const late = await requestDict(baseURL!, `홈재검사 뒤 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈재검사나${RUN}`, abbr, after: { eng: `${abbr} Two` } }], 'none');
    await approveAll(baseURL!, first.id);
    const da = await api(baseURL!, 'tda');
    const cur = await ok<{ rev: number }>(await da.get(`/api/v1/approvals/${late.id}`), '뒤 문서');
    await da.post(`/api/v1/approvals/${late.id}/approve`, { headers: { 'if-match': String(cur.rev) }, data: { why: 'G6S5 재검사' }, timeout: 120_000 });
    const after = await ok<{ step: string }>(await da.get(`/api/v1/approvals/${late.id}`), '뒤 문서 다시');
    expect(after.step, '재검사 실패 — 반영하지 않고 DA 단계 그대로').toBe('da');
    const s = await summaryOf(da);
    expect(s.recheckFail, '전제 — DA 집계에 재검사 실패').not.toBeNull();
    expect(s.recheckFail!.n).toBeGreaterThanOrEqual(1);
    expect(s.recheckFail!.first).not.toBeNull();

    const p = await page(browser, baseURL!, 'tda');
    await openHome(p);
    expect(await cells(p, '재검사 실패 · 신청자 보완')).toEqual(['재검사 실패 · 신청자 보완', String(s.recheckFail!.n), '—', '실패', s.recheckFail!.first!]);
    await expect(todo(p, '재검사 실패 · 신청자 보완').locator('.badge.b-danger')).toHaveText('실패');
    await expect(todo(p, '재검사 실패 · 신청자 보완').getByRole('link', { name: s.recheckFail!.first! })).toHaveAttribute('href', `/approvals?doc=${encodeURIComponent(s.recheckFail!.first!)}`);
    // 모델러는 이 줄이 없다(DA만 — 서버도 null)
    const mod = await api(baseURL!, 'tmod');
    expect((await summaryOf(mod)).recheckFail).toBeNull();
  });

  test('[BH-home-040] 막힘 사유 — 유형별 문서 수 순 상위 5 · 글이 하나면 실제 문구 · N건 · 문서 번호 링크, 여럿이면 하위 목록(글 · 문서, 최대 3) · ‘외 N건 — 결재함에서 보기’(목업 home.html 188 ~ 196줄)', async ({ browser, baseURL }) => {
    // 고유한 반려 사유 하나(실제 문구 · 그 문서) — 012의 재검사 실패 이력도 함께 집계된다
    const why = `홈막힘사유${RUN} 영문약어가 표준과 다름`;
    const rej = await requestDict(baseURL!, `홈막힘 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈막힘${RUN}`, abbr: `BK${RUN}` }], 'none');
    const da = await api(baseURL!, 'tda');
    const cur = await ok<{ rev: number }>(await da.get(`/api/v1/approvals/${rej.id}`), '반려할 문서');
    await ok(await da.post(`/api/v1/approvals/${rej.id}/reject`, { headers: { 'if-match': String(cur.rev), ...key() }, data: { why } }), '반려');
    // 같은 유형(blockKey — 따옴표 안만 다름)에 서로 다른 반려 사유 4개 · 문서 5건(첫 사유는 2건) — 하위 목록 · 문서 링크 · ‘외 N건’을 조건 없이 본다(TP5006-03)
    const mark = `홈막힘묶음${RUN}`;
    const groupWhy = (i: number) => `${mark} 영문약어 ‘X${'ABCD'[i]}’ 표준과 다름`;
    const groupDocs: Array<{ id: string; why: string }> = [];
    for (const [i, w] of [0, 0, 1, 2, 3].entries()) {
      const d = await requestDict(baseURL!, `홈묶음 ${i} ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈묶음${'가나다라마'[i]}${RUN}`, abbr: `B${'ACDEF'[i]}${RUN}` }], 'none');
      const r = await ok<{ rev: number }>(await da.get(`/api/v1/approvals/${d.id}`), '묶음 반려할 문서');
      await ok(await da.post(`/api/v1/approvals/${d.id}/reject`, { headers: { 'if-match': String(r.rev), ...key() }, data: { why: groupWhy(w) } }), '묶음 반려');
      groupDocs.push({ id: d.id, why: groupWhy(w) });
    }
    const s = await summaryOf(da);
    const top = [...s.blocks!].sort((a, b) => b.n - a.n).slice(0, 5);
    expect(top.some((b) => b.texts.some((t) => t.text === why)), '전제 — 상위 5 안에 이 반려 사유').toBe(true);
    const grp = top.find((b) => b.texts.some((t) => t.text.startsWith(mark)));
    expect(grp, '전제 — 상위 5 안에 묶음(문서 5건)').toBeTruthy();
    expect(grp!.kind).toBe('반려 사유');
    expect(grp!.n).toBe(5);
    expect(grp!.texts.map((t) => t.text).sort()).toEqual([0, 1, 2, 3].map(groupWhy).sort());
    expect(grp!.texts.flatMap((t) => t.docs).sort()).toEqual(groupDocs.map((d) => d.id).sort());

    const p = await page(browser, baseURL!, 'tda');
    await openHome(p);
    const block = sec(p, '막힘 사유');
    const li = block.locator('ol.reasons > li');
    await expect(li).toHaveCount(top.length);
    // 줄마다 — 글 하나면 실제 문구, 여럿이면 유형 · 문서 수
    for (const [i, b] of top.entries()) {
      const head = b.texts.length === 1 ? b.texts[0]!.text : b.kind;
      await expect(li.nth(i)).toContainText(`${head} ${b.n}건`);
      if (b.texts.length === 1) {
        await expect(li.nth(i).locator('a.mono')).toHaveText(b.texts[0]!.docs.slice(0, 3));
      } else {
        const inst = b.texts.flatMap((t) => t.docs.map((d) => `${t.text} ${d}`));
        const total = b.texts.reduce((n, t) => n + t.docs.length + t.more, 0);
        const sub = li.nth(i).locator('ul.rx > li');
        await expect(sub).toHaveText([...inst.slice(0, 3), ...(total > 3 ? [`외 ${total - 3}건 — 결재함에서 보기`] : [])]);
        if (total > 3) await expect(sub.last().getByRole('link')).toHaveAttribute('href', '/approvals?box=all');
      }
    }
    const mine = li.filter({ hasText: why });
    await expect(mine).toHaveText(`${why} 1건 ${rej.id}`);
    await expect(mine.getByRole('link', { name: rej.id })).toHaveAttribute('href', `/approvals?doc=${encodeURIComponent(rej.id)}`);
    // 묶음 — 머리는 유형 · 5건(문서 번호 없음), 하위 목록은 (글 · 문서) 3개 + ‘외 2건 — 결재함에서 보기’(목업 home.html 188 ~ 196줄 reasonLi)
    const gli = li.filter({ hasText: mark });
    await expect(gli).toHaveCount(1);
    await expect(gli.locator(':scope > span > a.mono')).toHaveCount(0);
    await expect(gli).toContainText('반려 사유 5건');
    const ginst = grp!.texts.flatMap((t) => t.docs.map((d) => ({ text: t.text, doc: d })));
    const gsub = gli.locator('ul.rx > li');
    await expect(gsub).toHaveText([...ginst.slice(0, 3).map((x) => `${x.text} ${x.doc}`), '외 2건 — 결재함에서 보기']);
    for (const [j, x] of ginst.slice(0, 3).entries()) await expect(gsub.nth(j).getByRole('link', { name: x.doc })).toHaveAttribute('href', `/approvals?doc=${encodeURIComponent(x.doc)}`);
    await expect(gsub.last().getByRole('link', { name: '외 2건 — 결재함에서 보기' })).toHaveAttribute('href', '/approvals?box=all');
    await expect(block.locator('.sec-h').getByRole('link', { name: '검수 기준' })).toHaveAttribute('href', '/rules');
  });

  test.describe('연결 신청(공동 편집으로 속성에 신청 문서를 잇는다)', () => {
    let collab: CollabHandle | null = null;
    let judge: ChildProcess | null = null;
    test.beforeAll('collab · 표준 판정 worker', async () => {
      test.setTimeout(240_000);
      const problem = collabEnvProblem();
      expect(problem, problem ?? '').toBeNull();
      collab = await startFixedCollab();
      // 표준 판정(judge · 투영)은 worker가 만든다 — webServer에는 worker가 없어 띄운다(model-g6b05와 같은 방식). 정리는 파일 끝 beforeRestore(stopAllWorkers)
      // BH-home-020이 끝에서 stopAllWorkers로 자기 worker를 끄며 closing을 켜 둔다 — 파일 정리(beforeRestore)가 아직 시작되지 않았으니 다시 연다
      closing = false;
      judge = await startImportWorker(undefined, track, isClosing);
    });
    test.afterAll(async () => {
      const h = collab;
      collab = null;
      await stopCollab(h);
      if (judge) await stopImportWorkerAndWait(judge).catch(() => undefined);
      if (judge) spawned.delete(judge);
      judge = null;
    });

    test('[BH-home-021][BH-home-026] 모델러 — 작업 중 영역의 끝나지 않은 연결 신청 → 할 일 ‘확정 전 완료할 연결 신청’ N건 · 첫 신청 번호 링크 · 업무 영역 다음 행동 ‘{번호} 완료 후 확정’(목업 home.html 119 · 146줄)', async ({ browser, baseURL }) => {
      const adm = await api(baseURL!, 'tadm');
      const mod = await api(baseURL!, 'tmod');
      const name = `홈연결영역${RUN}`;
      const a = (await ok<{ id: string }>(await adm.post(`/api/v1/systems/${SYS}/areas`, { headers: key(), data: { name } }), '영역')).id;
      // tmod 단어 · 용어 · 엔터티 용어 신청(진행 중) — 테이블 · 속성이 이 문서에 연결된다(model-g6b05 연결 시험과 같은 모양 · 연결 판정은 문서에 같은 이름 항목이 있어야 한다)
      const w = `홈연${RUN.slice(0, 3)}`;
      const ent = `${w}정보`;
      const send = (entAbbr: string) =>
        mod.post('/api/v1/approvals', {
          headers: key(),
          data: {
            type: 'dict', basket: `G6S5-${randomUUID()}`, title: `홈연결 신청 ${RUN}`, why: 'T-P5-006 연결 신청 시험',
            items: [
              { key: 'k1', kind: 'word', op: 'add', name: w, abbr: `LK${RUN}`, after: { eng: `link ${RUN}` } },
              { key: 'k2', kind: 'term', op: 'add', name: `고객${w}`, abbr: `CUST_LK${RUN}`, dom: '명V100', parts: ['고객', w] },
              { key: 'k3', kind: 'entity-term', op: 'add', name: ent, abbr: entAbbr, parts: [w, '정보'], after: { description: `${ent} 시험용 엔터티 용어` } },
            ],
          },
        });
      let mk = await send(`LK${RUN}_INFO`);
      // 엔터티 접미 단어 약어 규칙은 서버 신청 검사가 알려 준다 — ‘단어 약어 조합 <약어>여야 함’이면 그 약어로 한 번 더(model-g6b02 requestEntityTerm과 같은 준비)
      let entAbbr = `LK${RUN}_INFO`;
      if (mk.status() === 400) {
        const m = /단어 약어 조합 ([A-Z0-9_]+)여야 함/.exec(await mk.text());
        if (m) mk = await send((entAbbr = m[1]!));
      }
      expect(mk.status(), `연결 신청 — ${await mk.text()}`).toBe(201);
      const doc = (await mk.json()) as { id: string };
      const p = await page(browser, baseURL!, 'tmod');
      const vers = await ok<{ items: Array<{ ver: number; state: string }> }>(await mod.get(`/api/v1/areas/${a}/versions`), '버전');
      const ver = vers.items.find((x) => x.state === 'edit')!.ver;
      const ws = await CollabClient.open({ url: collab!.url, name: `model:${a}:${ver}`, sid: await sidOf(p.context()) });
      try {
        const before = ws.acked;
        transactAtomic(ws.doc, (d) => {
          // 엔터티 용어 신청 중인 테이블(물리명 없음 + reqDoc — model-g6b05 E.req) · 공통표준 용어에 연결한 속성(시드 사전 — 부서번호 T-C04594 · 부서명 T-C04592,
          // approvals-g6b11-b STD와 같은 모양) + 신청 중 용어로 연결된 속성 — 미준수 0이고 연결 신청만 남는다
          addEntity(d, {
            name: ent, phys: entAbbr, desc: '홈 연결 신청 시험 테이블', reqDoc: doc.id,
            attrs: [
              { name: '부서번호', phys: 'DEPT_NO', type: 'VARCHAR2', len: 10, pk: true, nn: true, desc: '부서번호 설명', term: 'T-C04594', dom: '번호V10', s: 'ok' },
              { name: '부서명', phys: 'DEPT_NM', type: 'VARCHAR2', len: 200, desc: '부서명 설명', term: 'T-C04592', dom: '명V200', s: 'ok' },
              { name: `고객${w}`, phys: `CUST_LK${RUN}`, type: 'VARCHAR2', len: 100, desc: '신청 중 용어로 연결된 속성', dom: '명V100', s: 'req', reqDoc: doc.id },
            ],
          });
        });
        await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
        expect(ws.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
      } finally {
        ws.destroy();
      }
      // 전제 — 서버 집계: 이 영역은 연결 신청 대기(미준수 0 · 엔터티 있음), 모델러 연결 신청 수
      let s = await summaryOf(mod);
      const why = async () => {
        const al = (await (await mod.get(`/api/v1/areas/${a}/versions/${ver}/std-align`)).json()) as { items?: Array<{ kind: string; name: string; st: string; actions?: string[]; rule?: string }> };
        return `준수(작업본): ${(await (await mod.get(`/api/v1/areas/${a}/compliance?basis=work&entities=true`)).text()).slice(0, 300)}\n표준 맞추기: ${JSON.stringify((al.items ?? []).map((x) => [x.kind, x.name, x.st, x.rule, x.actions]))}`;
      };
      await expect.poll(async () => (s = await summaryOf(mod)).areas.find((x) => x.id === a)?.next.kind, { timeout: 60_000, message: '전제 — 연결 신청 대기(미준수 0)' }).toBe('linkWait').catch(async (e: Error) => {
        throw new Error(`${e.message}\n${await why()}`);
      });
      expect(s.areas.find((x) => x.id === a)!.next.docIds).toEqual([doc.id]);
      expect(s.linkPending!.n).toBeGreaterThanOrEqual(1);

      await openHome(p);
      // 021 — 할 일 줄(가장 오래 없음 ‘—’ · 상태 없음 ‘—’ · 첫 신청 번호 링크)
      expect(await cells(p, '확정 전 완료할 연결 신청')).toEqual(['확정 전 완료할 연결 신청', String(s.linkPending!.n), '—', '—', s.linkPending!.first!]);
      await expect(todo(p, '확정 전 완료할 연결 신청').getByRole('link', { name: s.linkPending!.first! })).toHaveAttribute('href', `/approvals?doc=${encodeURIComponent(s.linkPending!.first!)}`);
      // 026 — 업무 영역 다음 행동: 링크 없는 흐린 ‘{번호} 완료 후 확정’(확정 신청 대신)
      const row = p.locator('#areas tbody tr').filter({ has: p.locator('td:first-child', { hasText: name }) });
      const last = row.locator('td').last();
      await expect(last).toHaveText(`${doc.id} 완료 후 확정`);
      await expect(last.locator('.muted')).toHaveText(`${doc.id} 완료 후 확정`);
      await expect(last.getByRole('link')).toHaveCount(0);
      // DA에게는 할 일 줄이 없다(모델러만 — 서버도 null)
      expect((await summaryOf(await api(baseURL!, 'tda'))).linkPending).toBeNull();

      // TP5006-02 — 집계가 늦으면(응답 전) · 실패하면 대기 여부를 모르니 ‘확정 신청’ 링크 대신 흐린 보류(HomeAreaRow.next 계약)
      let release: () => void = () => undefined;
      const held = new Promise<void>((r) => (release = r));
      await p.route('**/api/v1/home/summary', async (route) => {
        await held;
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL', message: '시험 — 집계 실패' }) });
      });
      await p.goto('/');
      await expect(p.getByRole('heading', { level: 1, name: '홈' })).toBeVisible();
      await expect(last).toHaveText('연결 신청 확인 중');
      await expect(last.locator('.muted')).toHaveText('연결 신청 확인 중');
      await expect(last.getByRole('link')).toHaveCount(0);
      await expect(p.locator('#areas').getByRole('link', { name: '확정 신청' })).toHaveCount(0);
      release();
      await expect(last).toHaveText('확정 신청 보류 — 연결 신청 확인 실패');
      await expect(last.locator('.muted')).toHaveAttribute('title', '연결 신청 대기 여부를 확인하지 못해 확정 신청을 보류합니다');
      await expect(last.getByRole('link')).toHaveCount(0);
      await expect(p.locator('#areas').getByRole('link', { name: '확정 신청' })).toHaveCount(0);
      await p.unroute('**/api/v1/home/summary');
    });
  });
});

test.describe('기관 결재 기한(T-P5-006 수정 2 · TP5006-01)', () => {
  // 목업 app.js 2711줄 docLate — 머문 일 ≥ 기관 결재 기한(getOrg().sla, 없으면 3일). 목록(결재 날짜 = 브라우저 시계)으로 셀 때도 기관 기한을 쓴다.
  // 기한은 실제 API(PUT approval-policy slaDays)로 5일로 바꾸고, 서버 시계는 옮길 수 없어 브라우저 시계만 4일 · 6일 뒤로 옮긴다(p4-107-home.spec.ts 선례).
  test('[BH-home-004][BH-home-010][BH-home-045][BH-home-038] 기관 결재 기한 5일 — 4일 뒤엔 4일 된 결재가 기한 넘김 아님(배너 · 할 일 · 내 결재), 6일 뒤엔 기한 넘김 · 긴급 배너 · 결재 흐름 병목', async ({ browser, baseURL }) => {
    const DAY = 864e5;
    const LIVE = ['da', 'biz', 'final'];
    type Pol = { ver: number; finalDict: boolean; selfAppr: boolean; slaDays: number };
    type D = { id: string; step: string; createdAt: string; stepAt?: string | null };
    const adm = await api(baseURL!, 'tadm');
    const setSla = async (slaDays: number, why: string): Promise<Pol> => {
      const cur = await ok<Pol>(await adm.get('/api/v1/approval-policy'), '결재 정책');
      return ok<Pol>(await adm.put('/api/v1/approval-policy', { headers: { 'if-match': String(cur.ver) }, data: { finalDict: cur.finalDict, selfAppr: cur.selfAppr, slaDays, why } }), '결재 기한 저장');
    };
    const before = await ok<Pol>(await adm.get('/api/v1/approval-policy'), '결재 정책 처음');
    try {
      expect((await setSla(5, 'TP5006-01 시험 — 기관 결재 기한 5일')).slaDays, '기관 결재 기한 5일 저장').toBe(5);
      // 오늘 단계에 들어온 문서 — DA 차례(tda) 하나 · 최종 승인 차례(town) 하나
      const atDa = await requestDict(baseURL!, `홈기한 DA ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈기한가${RUN}`, abbr: `SD${RUN}` }], 'none');
      const atFinal = await requestDict(baseURL!, `홈기한 최종 ${RUN}`, [{ key: 'k1', kind: 'word', op: 'add', name: `홈기한나${RUN}`, abbr: `SF${RUN}` }], 'da');
      expect(atFinal.step, '전제 — DA 승인 뒤 최종 승인 단계').toBe('final');
      const base = Date.now();
      const kst = (ms: number) => Math.floor((ms + 9 * 36e5) / DAY);
      const ageAt = (d: D, ms: number) => Math.max(0, kst(ms) - kst(new Date(d.stepAt ?? d.createdAt).getTime()));
      const da = await api(baseURL!, 'tda');
      const q = (await ok<{ items: D[] }>(await da.get('/api/v1/approvals?box=queue&limit=200'), 'tda 내 차례')).items.filter((d) => LIVE.includes(d.step));
      const all = (await ok<{ items: D[] }>(await da.get('/api/v1/approvals?box=all&limit=200'), 'tda 전체')).items.filter((d) => LIVE.includes(d.step));
      expect(q.map((d) => d.id), '전제 — 오늘 만든 DA 문서가 tda 차례').toContain(atDa.id);
      const own = await api(baseURL!, 'town');
      const tq = (await ok<{ items: D[] }>(await own.get('/api/v1/approvals?box=queue&limit=200'), 'town 내 차례')).items.filter((d) => LIVE.includes(d.step));
      expect(tq.map((d) => d.id), '전제 — 오늘 만든 최종 승인 문서가 town 차례').toContain(atFinal.id);
      const lateAt = (ms: number, sla: number) => q.filter((d) => ageAt(d, ms) >= sla).length;
      // 고정 3일이었다면 4일 뒤 기한 넘김이 더 많다 — 이 시험이 기관 기한을 가려낸다
      expect(lateAt(base + 4 * DAY, 3), '전제 — 3일 기준이면 4일 된 결재도 기한 넘김').toBeGreaterThan(lateAt(base + 4 * DAY, 5));
      const worstAt = (ms: number): number => {
        const avg = LIVE.map((s) => all.filter((d) => d.step === s)).filter((x) => x.length).map((x) => x.reduce((n, d) => n + ageAt(d, ms), 0) / x.length);
        return avg.length ? Math.max(...avg) : 0;
      };
      expect(worstAt(base + 6 * DAY), '전제 — 6일 뒤 가장 느린 대기 단계 평균이 5일 이상').toBeGreaterThanOrEqual(5);

      for (const off of [4, 6]) {
        const t = base + off * DAY;
        const late = lateAt(t, 5);
        // DA — 긴급 배너 · 오늘 할 일 ‘결재 대기 · 내 차례’ · 결재 흐름 병목
        const p = await page(browser, baseURL!, 'tda');
        await p.clock.setFixedTime(t);
        await openHome(p);
        const ban = p.locator('#home > .urgent', { hasText: '기한 넘긴 결재' });
        if (late) await expect(ban, `${off}일 뒤 — 긴급 배너`).toContainText(`기한 넘긴 결재 ${late}건`);
        else await expect(ban, `${off}일 뒤 — 기한 넘긴 결재 배너 없음`).toHaveCount(0);
        const row = await cells(p, '결재 대기 · 내 차례');
        expect(row.slice(0, 2), `${off}일 뒤 — 결재 대기 · 내 차례`).toEqual(['결재 대기 · 내 차례', String(q.length)]);
        expect(row[3], `${off}일 뒤 — 상태`).toBe(late ? `기한 넘김 ${late}` : '—');
        const flow = p.locator('#home .sec', { has: p.getByRole('heading', { name: '결재 흐름' }) });
        await expect(flow).toBeVisible();
        if (worstAt(t) >= 5) await expect(flow.locator('.sec-h .badge'), `${off}일 뒤 — 병목`).toContainText('병목');
        else await expect(flow.locator('.sec-h'), `${off}일 뒤 — 병목 없음`).not.toContainText('병목');
        // 기관 담당자(모델 편집 없음) — 내 결재 · 기한 넘김: 오늘 최종 승인 단계에 들어온 문서
        const po = await page(browser, baseURL!, 'town');
        await po.clock.setFixedTime(t);
        await openHome(po);
        // 내 차례 먼저 · 기한 넘김 먼저 · 오래된 순 최대 5줄(목업 211 ~ 222줄) — 각 줄의 머문 일 · 기한 넘김을 기관 기한 5일로
        const oq = tq.map((d) => ({ id: d.id, age: ageAt(d, t) })).map((x) => ({ ...x, late: x.age >= 5 }));
        const want = [...oq].sort((a, b) => Number(b.late) - Number(a.late) || b.age - a.age).slice(0, 5);
        const appr = po.locator('#my-appr');
        await expect(appr.locator('tbody tr').first()).toBeVisible();
        const got = await appr.locator('tbody tr').evaluateAll((rs) => rs.map((r) => [r.querySelector('td')?.textContent?.trim() ?? '', r.querySelector('td:last-child')?.textContent?.trim() ?? '']));
        // 같은 머문 일끼리 순서는 정하지 않는다 — 머문 일 열은 순서대로, 문서는 집합으로 맞춘다
        expect(got.map((g) => g[1]), `${off}일 뒤 — 내 결재 머문 일 · 기한 넘김`).toEqual(want.map((w) => (w.late ? `기한 넘김 ${w.age}일` : `${w.age}일`)));
        for (const [id, cell] of got) expect(cell, `${off}일 뒤 — ${id}`).toBe(((x) => (x.late ? `기한 넘김 ${x.age}일` : `${x.age}일`))(oq.find((x) => x.id === id)!));
        const tLate = oq.filter((x) => x.late).length;
        if (tLate) await expect(appr.locator('.sec-h .badge'), `${off}일 뒤 — 머리 기한 넘김`).toHaveText(`기한 넘김 ${tLate}`);
        else await expect(appr.locator('.sec-h .badge'), `${off}일 뒤 — 머리 기한 넘김 없음`).toHaveCount(0);
      }
      expect(lateAt(base + 4 * DAY, 5), '4일 뒤보다 6일 뒤 기한 넘김이 많다').toBeLessThan(lateAt(base + 6 * DAY, 5));
    } finally {
      await setSla(before.slaDays, 'TP5006-01 시험 — 기관 결재 기한 되돌림');
    }
  });
});
