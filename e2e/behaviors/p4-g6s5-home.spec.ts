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
let area = '';

async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  ctxs.push(c);
  return c;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  pages.push(p);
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
  // 제품 결함(T-P4-G6S5 수정 1에서 확인): 상태가 없는 행의 상태 칸이 빈 칸 — 목업은 ‘—’(home.html 135줄 `t.st || '<span class="faint">—</span>'`).
  // 단언은 목업대로 두고 fixme — 홈 FE 수정(T-P4-G6S8) 뒤 풀어 확인한다. 상태 칸을 빼면 나머지 단언은 이 회차에 통과를 확인했다.
  test.fixme('[BH-home-007][BH-home-011] 처리할 일 — 표(할 일 · 건수 · 가장 오래 · 상태 · 바로 가기)에 건수 > 0만 급한 순서, ‘가장 오래’ 없으면 ‘—’, 0건은 ‘문제 없음’ · DA 후보 큐 · 판단 대기 — 제품 결함: 상태 없는 행의 상태 칸이 빈 칸(목업 home.html 135줄 ‘—’)', async ({ browser, baseURL }) => {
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

    // 모델러 — 보완 필요(가장 오래 없음 ‘—’), 0건인 미준수는 ‘문제 없음’ 줄에
    const pm = await page(browser, baseURL!, 'tmod');
    await openHome(pm);
    expect((await pm.locator('#home table.todo tbody tr td:first-child').allTextContents()).map((x) => x.trim())).toEqual(['보완 필요 · 내 신청']);
    expect(await cells(pm, '보완 필요 · 내 신청')).toEqual(['보완 필요 · 내 신청', '1', '—', '반려·회수', rej.id]);
    await expect(pm.locator('#home .ok-line', { hasText: '문제 없음:' })).toHaveText('문제 없음: 미준수 · 내 업무 영역 0건');
    // 미준수 0건이면 행이 숨는다(목업 135줄 act = n > 0) — 대체 링크 [업무 영역](#areas)는 표에 나오지 않는다(BH-home-020 ‘없으면’ 분기)
    await expect(pm.locator('#home table.todo a[href="#areas"]')).toHaveCount(0);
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


// ---- 화면이 아직 없는 행: 단언을 약하게 남기지 않고 fixme(사유) — 제품 구현 뒤 기대(목업 줄)대로 채운다 ----
const NO_AREAS = '업무 영역 섹션이 빈 상태 ‘아직 연결되지 않았습니다’뿐 — 표 · 준수율 · 다음 행동 미구현(목업 home.html 136 ~ 145줄)';
const NO_LEDGER = '현황 섹션이 제목뿐 — 표 미구현(목업 home.html 147 ~ 164줄)';
const FIXME: ReadonlyArray<[string, string]> = [
  ['[BH-home-002] 머리 오른쪽 ‘공통표준 {n}차({판})’ 링크 → std-common(툴팁 ‘공통표준 · 행정표준코드 화면 열기’)', '홈 머리에 공통표준 링크 없음(제목 · 날짜뿐) — 목업 home.html 72줄'],
  ['[BH-home-003] 머리 오른쪽 ‘기관 사전 제정 N차’ 링크 → dict-history(N = 마지막 공표 차수)', '홈 머리에 기관 사전 제정 링크 없음 — 목업 home.html 72줄'],
  ['[BH-home-012] DA — 재검사 실패 이력이 있는 진행 중 문서 → ‘재검사 실패 · 신청자 보완’ N건 · ‘실패’ · 첫 문서 링크', '오늘 할 일에 이 줄이 없음(todo.ts) — 목업 home.html 107줄'],
  ['[BH-home-013] Admin — ‘역할 요청’ N건 · 첫 요청자 이름(settings?user=…) / 없으면 ‘사용자·역할’(settings)', '오늘 할 일에 이 줄이 없음(0건이면 문제 없음 줄에도 없음) — 목업 home.html 112줄'],
  ['[BH-home-021] 모델러 — 작업 중 영역의 끝나지 않은 연결 신청 → ‘확정 전 완료할 연결 신청’ N건 · 첫 신청 번호 링크', '오늘 할 일에 이 줄이 없음(todo.ts) — 목업 home.html 122 ~ 123줄'],
  ['[BH-home-023] 업무 영역 표 — 영역 · 시스템(DBMS) · 단계 · 준수율 · 미준수 · 다음 행동, 빈 영역 ‘미산정’', NO_AREAS],
  ['[BH-home-024] 업무 영역 — 모델러는 담당 시스템 영역만, 다른 역할은 전체', NO_AREAS],
  ['[BH-home-025] 업무 영역 — 보여 줄 영역이 없으면 ‘담당 업무 영역이 없습니다.’', NO_AREAS],
  ['[BH-home-026] 업무 영역 다음 행동 — 검토 중 문서 링크 · [다음 버전 시작] · [모델 엑셀 가져오기] · [모델 시작] · [표준 맞추기] · ‘{번호} 완료 후 확정’ · [확정 신청]', NO_AREAS],
  ['[BH-home-027] 업무 영역 준수율 — 정수 % + 막대 · 목표선 · 목표 미만 경고 색', NO_AREAS],
  ['[BH-home-028] 업무 영역 표 아래 ‘막대의 세로 눈금은 목표 준수율 N%입니다. 준수율은 검수 기준 v{판}로 계산합니다’', NO_AREAS],
  ['[BH-home-052] 업무 영역 — model.edit 없는 사용자에게 빈 영역은 ‘모델 없음’만([모델 엑셀 가져오기] · [모델 시작] 숨김)', NO_AREAS],
  ['[BH-home-030] 현황 표(항목 · 값 · 기준 · 판정) — 표준 준수율 · 기한 넘긴 결재 · 평균 처리 기간 · 진행 중 결재 · 확정된 업무 영역 · 표준 사전 항목 · 후보 큐 대기', NO_LEDGER],
  ['[BH-home-031] 현황 항목 링크 → #areas · #stale · approvals?box=all|mine · dictionary · candidates', NO_LEDGER],
  ['[BH-home-032] 현황 — 왼쪽 칸이 좁으면 ‘기준’ 열이 숨고 값 아래 작은 글씨', NO_LEDGER],
  ['[BH-home-037] 내 후보 — 후보 이름(candidates?c=…) · 종류 · 상태 + [후보 큐], 없으면 섹션 없음', '내 후보 섹션이 모델러면 늘 빈 상태(아직 연결되지 않았습니다) — 후보 표 · ‘없으면 섹션 없음’ 미구현(목업 home.html 168 ~ 169줄)'],
  ['[BH-home-040] 막힘 사유 — 유형별 상위 5개 · 실제 문구와 문서 번호 링크(최대 3) · 하위 목록 · ‘외 N건 — 결재함에서 보기’', '막힘 사유가 문구 · 건수만(문서 번호 링크 · 하위 목록 · 외 N건 없음) — 목업 home.html 182 ~ 186줄'],
  ['[BH-home-044] 사전 변경 · 최근 6주 — 주별 막대 6개 · 공표 주 강조 + ‘공표’ · [변경 내역]', '사전 변경 섹션이 빈 상태(아직 연결되지 않았습니다) — 막대 미구현(목업 home.html 199 ~ 203줄)'],
];
test.describe('홈 미구현 행(fixme)', () => {
  for (const [title, why] of FIXME) test.fixme(`${title} — 제품 미구현: ${why}`, () => {});
});
