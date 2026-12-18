// S-30 운영 상태 · 점검 안내(T-P6-801, 역할 시나리오 · 03-test-plan §3-3 T13 화면 몫)
// 계정: tadm(Admin — settings 권한, 시스템 상태 화면 · 알림 확인) · 거부 관찰 tmod · tmodin · tda · town · taud · tbiz · tview(settings 없음).
// 기대 근거(목업 = 사양): docs/ux/mockups/ops-status.html(머리 61 · 배너 163 · 칸 174 · 알림 표 181 · 백업 카드 191 ~ 194 · 새로 고침 215) ·
//   maintenance.html · error.html 42(code=maint — 정적 점검 페이지와 같은 말) · behaviors/ops-status.json 001 ~ 004 · 017 ~ 020 · 024 · 032 ·
//   권한 PERMS settings(docs/ux/15-rbac.md R-15 — 관리 메뉴는 Admin만, 그 밖은 403 화면 need Admin).
// - 실제 API · 실제 worker 자체 점검(ops.check)만 쓴다 — 상태 응답을 꾸미지 않는다(page.route 없음). 화면 값은 같은 순간의 상태 API 응답에
//   계약 규칙(@neodb/rules opsBanner · opsTiles)을 적용한 값과 맞춘다.
// - 점검 상태(nginx가 api에 닿지 못할 때 내보내는 정적 maintenance.html)는 공개 API · 화면으로 만들 수 없다(OPS_MAINTENANCE — 켬 · 끔 API 없음,
//   정적 파일은 infra 몫) → 이 파일은 앱 안 점검 안내(/error?code=maint)를 일반 사용자로 본다. 정적 페이지 단계는 보고에 남긴다.
// - 복구 리허설 기록(T13): 백업 카드 ‘마지막 복구 시험’ · ‘복구 가능 시점’ 칸을 상태 API 값과 맞춘다(값이 없으면 ‘확인 안 됨’).
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { OPS_ALERT_ACK_ACT, OPS_FRESHNESS_NAME, OPS_TEXT, opsAtText, opsBytesText, opsDurationText, type OpsAlert, type OpsStatus } from '../../packages/domain/src/ops';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { opsBanner, opsTiles } from '../../packages/rules/src/ops';
import { startImportWorker, stopImportWorkerAndWait, stopThenCleanup, workerTracker } from '../fixtures/import-worker';
import { runWorkerJob } from '../fixtures/p4-307-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { auditRows, expect403Screen, openAs } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const workers = workerTracker();
resetScenarioBeforeAll({ beforeRestore: workers.stopAll });

const TB = 1024 ** 4;
const DENIED = ['tmod', 'tmodin', 'tda', 'town', 'taud', 'tbiz', 'tview'] as const;
const rolesOf = (id: string): readonly string[] => TEST_ACCOUNTS.find((a) => a.id === id)!.roles;

/** 역할별 스크린샷 — test-results/s30/<단계>-<계정>.png(커밋하지 않음) */
async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: resolve(__dirname, '../../test-results/s30', `${name}.png`), fullPage: false }).catch(() => undefined);
}
const nav = (p: Page) => p.getByRole('navigation', { name: '주 메뉴' });
const toasts = (p: Page) => p.locator('#toasts');

async function liveStatus(p: Page): Promise<OpsStatus> {
  const r = await p.request.get('/api/v1/ops/status');
  expect(r.status(), 'Admin 상태 API').toBe(200);
  expect(r.headers()['cache-control'] ?? '', '상태 응답 no-store').toContain('no-store');
  return (await r.json()) as OpsStatus;
}

/** 화면 = 같은 순간의 상태 응답 + 계약 규칙 — 배너 제목 · 요약 칸 이름 · 수준, 카드 머리 ‘마지막 확인’, 백업 카드 복구 칸 */
async function expectScreenMatches(p: Page, s: OpsStatus): Promise<void> {
  const b = opsBanner(s);
  await expect(p.locator('#os-banner'), '배너 제목 = opsBanner(상태)').toContainText(b.title);
  await expect(p.locator('#os-banner'), '배너 설명 = opsBanner(상태)').toContainText(b.sub);
  // 요약 5칸(목업 168 ~ 175 · BH-ops-status-010 ~ 014) — 이름 · 수준(점 색 class) · 신선도 배지 · 값 · 설명(title 포함)을 같은 응답 + opsTiles와 맞춘다.
  // 백업 칸 설명의 ‘WAL 보관 n분 전’은 분 단위라 화면이 그린 순간과 지금 사이에 한 분이 넘어갈 수 있다 → 지금 · 1분 전 두 계산 중 하나와 같아야 한다.
  const now = new Date();
  const tiles = opsTiles(s, now);
  const prev = opsTiles(s, new Date(now.getTime() - 60_000));
  const cards = p.locator('#os-sum .card');
  await expect(cards, '요약 5칸').toHaveCount(tiles.length);
  for (const [i, t] of tiles.entries()) {
    const c = cards.nth(i);
    await expect(c.locator('.lbl'), `칸 ${t.key} 이름 + 신선도 배지`).toHaveText(t.label + (t.fresh === 'fresh' ? '' : OPS_FRESHNESS_NAME[t.fresh]));
    await expect(c.locator('.lbl .dot-i'), `칸 ${t.key} 수준 = ${t.level}`).toHaveClass(new RegExp(`(^|\\s)${t.level}(\\s|$)`));
    await expect(c.locator('.val'), `칸 ${t.key} 값`).toHaveText(t.value);
    const sub = (await c.locator('.sub').textContent()) ?? '';
    expect([t.sub, prev[i].sub], `칸 ${t.key} 설명`).toContain(sub);
    await expect(c.locator('.sub'), `칸 ${t.key} 설명 title(잘려도 전체를 볼 수 있게)`).toHaveAttribute('title', sub);
    expect(t.value.trim(), `칸 ${t.key} 값이 비지 않음`).not.toBe('');
    expect(sub.trim(), `칸 ${t.key} 설명이 비지 않음`).not.toBe('');
  }
  // 서비스 카드 — 머리(마지막 확인 · DB 연결 · DB 크기, 목업 meta + ‘DB 연결 n / m’ · ‘DB 크기 …’) · 서비스별 행(컨테이너 · 하는 일 · 상태 · 실행 시간 · 재시작 · 버전)
  const svc = s.cards.svc;
  const svcMeta = p.locator('#os-svc-m');
  if (svc.fresh !== 'none') await expect(svcMeta, '서비스 카드 마지막 확인').toContainText(OPS_TEXT.lastChecked(opsAtText(svc.at)));
  else await expect(svcMeta, '한 번도 확인 못 함 — 마지막 확인 시각 없음').not.toContainText('마지막 확인');
  const conn = s.db.connUsed == null || s.db.connMax == null ? OPS_TEXT.unknown : `${s.db.connUsed} / ${s.db.connMax}`;
  await expect(svcMeta.locator('span', { hasText: /^DB 연결 / }), 'DB 연결').toHaveText(`DB 연결 ${conn}`);
  await expect(svcMeta.locator('span', { hasText: /^DB 크기 / }), 'DB 크기').toHaveText(`DB 크기 ${s.db.sizeBytes == null ? OPS_TEXT.unknown : opsBytesText(s.db.sizeBytes)}`);
  const rows = p.locator('#os-svc tbody tr');
  await expect(rows, '서비스 행 수 = 상태 응답 services').toHaveCount(s.services.length);
  for (const [i, r] of s.services.entries()) {
    const td = rows.nth(i).locator('td');
    await expect(td.nth(0), `서비스 ${i} 컨테이너`).toHaveText(r.name);
    await expect(td.nth(1), `${r.name} 하는 일`).toHaveText(r.role);
    await expect(td.nth(2), `${r.name} 상태 글`).toHaveText(OPS_TEXT.svcLevel[r.level]);
    await expect(td.nth(2).locator('.dot-i'), `${r.name} 상태 점 = ${r.level}`).toHaveClass(new RegExp(`(^|\\s)${r.level}(\\s|$)`));
    await expect(td.nth(3), `${r.name} 실행 시간`).toHaveText(opsDurationText(r.uptimeSec));
    await expect(td.nth(4), `${r.name} 1시간 내 재시작`).toHaveText(`${r.restarts1h}번`);
    await expect(td.nth(5), `${r.name} 버전`).toHaveText(r.version ?? '—');
  }
  const bk = p.locator('#os-bk dl.kv');
  const dd = (label: string) => bk.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');
  await expect(bk.locator('dt', { hasText: '마지막 복구 시험' }), '백업 카드 — 마지막 복구 시험 칸(T13 리허설 기록)').toHaveCount(1);
  await expect(dd('마지막 복구 시험')).toHaveText(s.backup.restoreTestAt ? opsAtText(s.backup.restoreTestAt) : OPS_TEXT.unknown);
  await expect(bk.locator('dt', { hasText: '복구 가능 시점' }), '백업 카드 — 복구 가능 시점 칸').toHaveCount(1);
  if (s.backup.recoverWhy !== 'verified' || !s.backup.recoverPoint) await expect(dd('복구 가능 시점')).toHaveText(OPS_TEXT.unknown);
  await expect(p.locator('#os-foot'), '하단 안내(BH-ops-status-032)').toHaveText(OPS_TEXT.footer);
}

const pages = new Map<string, Page>();
async function as(browser: Browser, baseURL: string | undefined, who: string): Promise<Page> {
  const p = pages.get(who);
  if (p && !p.isClosed()) return p;
  const np = await openAs(browser, baseURL, who);
  pages.set(who, np);
  return np;
}
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close().catch(() => undefined);
  pages.clear();
});

let statusGets = 0;

test.describe('S-30 시스템 상태 — Admin 진입 · 거부 경로', () => {
  test('① Admin(tadm): 관리 › 시스템 상태 메뉴로 진입 — 제목 · Admin 배지 · [새로 고침] · 배너 · 요약 칸 · 카드가 같은 순간의 상태 API와 일치', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    p.on('request', (r) => {
      if (r.method() === 'GET' && new URL(r.url()).pathname === '/api/v1/ops/status') statusGets += 1;
    });
    await p.goto('/');
    await nav(p).getByRole('button', { name: '관리', exact: true }).click();
    await nav(p).locator('.menu.open .mi', { hasText: '시스템 상태' }).click();
    await expect(p).toHaveURL(`${baseURL}/ops-status`);
    await expect(p.locator('h1')).toHaveText(OPS_TEXT.title);
    await expect(p.locator('.page-header .badge', { hasText: 'Admin' })).toHaveAttribute('title', OPS_TEXT.adminTip);
    await expect(p.locator('#os-refresh')).toHaveText(OPS_TEXT.refresh);
    await expect(p.locator('#os-refresh')).toHaveAttribute('title', OPS_TEXT.refreshTip);
    await expect(p.locator('#os-banner .banner')).toBeVisible();
    await expectScreenMatches(p, await liveStatus(p));
    await shot(p, '1-status-tadm');
  });

  test('② 거부: settings 권한이 없는 계정 — 관리 메뉴에 ‘시스템 상태’ 없음 · 주소 직접 입력 → 403 화면(need Admin · what 시스템 상태) · 상태 API 403 · 알림 확인 API 403', async ({ browser, baseURL }) => {
    for (const who of DENIED) {
      const p = await openAs(browser, baseURL, who);
      try {
        await p.goto('/');
        await expect(nav(p)).toBeVisible();
        const adm = nav(p).getByRole('button', { name: '관리', exact: true });
        if (await adm.count()) {
          await adm.click();
          await expect(nav(p).locator('.menu.open .mi'), `${who} 관리 메뉴가 열림`).not.toHaveCount(0);
        }
        await expect(nav(p).getByText('시스템 상태', { exact: true }), `${who} 메뉴에 시스템 상태 없음(숨김 — 목업)`).toHaveCount(0);
        let asked = 0;
        p.on('request', (r) => {
          if (new URL(r.url()).pathname === '/api/v1/ops/status') asked += 1;
        });
        await p.goto('/ops-status');
        await expect(p).toHaveURL(/\/error\?code=403&need=Admin&what=/);
        expect(new URL(p.url()).searchParams.get('what'), `${who} what`).toBe(OPS_TEXT.title);
        await expect403Screen(p, OPS_TEXT.title, 'Admin', rolesOf(who));
        expect(asked, `${who} 화면이 상태 API를 부르지 않음`).toBe(0);
        await shot(p, `2-denied-${who}`);
        const r = await p.request.get('/api/v1/ops/status');
        expect(r.status(), `${who} 상태 API`).toBe(403);
        expect(((await r.json()) as { code?: string }).code, `${who} 상태 API code`).toBe('FORBIDDEN');
        const ack = await p.request.post('/api/v1/ops/alerts/0b6f9a1e-4c3d-4e5f-8a9b-1c2d3e4f5a6b/ack', { headers: { 'If-Match': '1' }, data: {} });
        expect(ack.status(), `${who} 알림 확인 API`).toBe(403);
      } finally {
        await p.context().close();
      }
    }
  });
});

test.describe('S-30 자체 점검 → 새로 고침 → 알림 확인(실제 worker)', () => {
  let worker: ChildProcess | null = null;
  let dir = '';
  const ENV_KEYS = ['OPS_DATABASE_URL', 'OPS_DATABASE_ROLE', 'OPS_HOST_SUMMARY'] as const;
  const saved: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    // 호스트 요약(서버가 5분마다 쓰는 파일 — 04 §3.5)은 시험이 임시 파일로 준다: 데이터 저장 공간 74%(주의 — 70% 이상)
    dir = mkdtempSync(join(tmpdir(), 'neodb-s30-'));
    const host = join(dir, 'host-summary.json');
    writeFileSync(host, JSON.stringify({ at: new Date().toISOString(), disks: { data: { usedBytes: Math.round(0.74 * 4 * TB), totalBytes: 4 * TB } }, ntpSynced: true, services: {} }));
    // ops 쓰기는 neodb_ops_worker 역할(SET ROLE) — 시험은 ops-status 행 시험과 같은 접속 방법(T-P6-201 보고)
    const su = new URL(databaseUrl());
    su.username = 'neodb';
    su.password = process.env.NEODB_PG_SUPER_PASSWORD ?? 'neodb-dev';
    for (const k of ENV_KEYS) saved[k] = process.env[k];
    process.env.OPS_DATABASE_URL = su.toString();
    process.env.OPS_DATABASE_ROLE = 'neodb_ops_worker';
    process.env.OPS_HOST_SUMMARY = host;
    worker = await startImportWorker(120_000, workers.track, workers.isClosing);
  });
  test.afterAll(async () => {
    await stopThenCleanup(
      () => stopImportWorkerAndWait(worker),
      () => {
        for (const k of ENV_KEYS) {
          if (saved[k] === undefined) delete process.env[k];
          else process.env[k] = saved[k];
        }
      },
      () => {
        if (dir) rmSync(dir, { recursive: true, force: true });
      },
    );
  });

  test('③ 자체 점검 한 번 → [새로 고침] — 다시 받아 그림 · 토스트 ‘마지막 확인 결과를 다시 불러왔습니다.’ · 배너 주의 · 열린 알림 disk.data · 카드 마지막 확인 시각', async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const p = await as(browser, baseURL, 'tadm');
    if (!p.url().endsWith('/ops-status')) await p.goto('/ops-status');
    await expect(p.locator('#os-banner .banner')).toBeVisible();
    await runWorkerJob('ops.check');
    let live = null as OpsStatus | null;
    await expect
      .poll(
        async () => {
          live = await liveStatus(p);
          return live.alerts.filter((a) => a.key === 'disk.data' && a.state === 'open').length;
        },
        { timeout: 90_000, intervals: [1000, 2000] },
      )
      .toBe(1);
    // 클릭 직전의 마지막 점검 시각(BH-ops-status-004 — 새로 고침은 마지막 확인 결과를 다시 받을 뿐, 점검을 다시 돌리지 않는다)
    const checkedBefore = live!;
    expect(checkedBefore.at, '점검 한 번 뒤 마지막 점검 시각이 있음').not.toBeNull();
    const before = statusGets;
    const [resp] = await Promise.all([
      p.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === '/api/v1/ops/status', { timeout: 15_000 }),
      p.locator('#os-refresh').click(),
    ]);
    expect(resp.status(), '[새로 고침] 클릭으로 받은 상태 응답').toBe(200);
    const s = (await resp.json()) as OpsStatus;
    await expect(toasts(p)).toContainText(OPS_TEXT.refreshed);
    expect(statusGets, '[새로 고침]이 상태 API를 다시 부름').toBeGreaterThan(before);
    await expect(p.locator('#os-refresh')).toBeEnabled();
    expect(s.at, '클릭 전후 마지막 점검 시각이 같음(점검을 다시 돌리지 않음)').toBe(checkedBefore.at);
    expect(s.cards.svc.at, '서비스 카드 마지막 확인 시각도 같음').toBe(checkedBefore.cards.svc.at);
    expect(s.fresh, '점검 뒤 상태는 신선함').toBe('fresh');
    expect(s.cards.svc.fresh, '서비스 카드 신선함').toBe('fresh');
    // 실제 점검 값이 비면 실패 — 서비스 행 · DB 연결 · DB 크기 · 요약 칸 값
    expect(s.services.length, '서비스 행이 있음').toBeGreaterThan(0);
    expect(s.db.connUsed, 'DB 연결 수').not.toBeNull();
    expect(s.db.connMax, 'DB 연결 한도').not.toBeNull();
    expect(s.db.sizeBytes, 'DB 크기').not.toBeNull();
    for (const t of opsTiles(s, new Date()).filter((x) => x.key === 'svc' || x.key === 'disk' || x.key === 'queue')) expect(t.value, `칸 ${t.key} 값(점검 뒤)`).not.toBe('—');
    // 화면 = 클릭으로 받은 바로 그 응답
    await expectScreenMatches(p, s);
    await expect(p.locator('#os-svc-m'), '화면 마지막 확인 = 클릭 전 점검 시각').toContainText(OPS_TEXT.lastChecked(opsAtText(checkedBefore.cards.svc.at)));
    const row = p.locator('#os-alerts tbody tr', { hasText: 'disk.data' });
    await expect(row).toHaveCount(1);
    await expect(row.locator('td').nth(0)).toHaveText('주의');
    await expect(row.locator('td').nth(2)).toHaveText(s.alerts.find((a) => a.key === 'disk.data')!.what);
    await expect(p.locator('#os-disk'), '저장 공간 카드 — 데이터 74%').toContainText('74%');
    await shot(p, '3-checked-tadm');
  });

  test('④ Admin [확인] → 확인 기록(다시 읽어도 확인됨) · 감사 ‘운영 알림 확인’ · 같은 알림을 낡은 rev로 다시 확인 → 409, 거부 계정은 여전히 403', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    const s = await liveStatus(p);
    const a = s.alerts.find((x) => x.key === 'disk.data') as OpsAlert;
    expect(a.ack, '아직 확인 안 됨').toBeNull();
    const row = p.locator('#os-alerts tbody tr', { hasText: 'disk.data' });
    await row.getByRole('button', { name: '확인' }).click();
    const dlg = p.getByRole('dialog', { name: '알림 확인' });
    await expect(dlg).toContainText(`“${a.what}”`);
    await shot(p, '4-ack-dialog-tadm');
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(toasts(p)).toContainText(OPS_TEXT.ackDone);
    await expect(row.locator('.acked')).toHaveText(/^시험 Admin · \d{2}:\d{2} 확인함$/);
    await p.reload();
    const again = p.locator('#os-alerts tbody tr', { hasText: 'disk.data' });
    await expect(again.locator('.acked')).toHaveText(/^시험 Admin · \d{2}:\d{2} 확인함$/);
    await expect(again.getByRole('button', { name: '확인' })).toHaveCount(0);
    const b = (await liveStatus(p)).alerts.find((x) => x.id === a.id)!;
    expect(b.ack).toMatchObject({ byId: 'tadm', byName: '시험 Admin' });
    expect(b.rev).toBe(a.rev + 1);
    // 낡은 rev로 다시 확인 — 이미 확인됨 · rev 다름은 409(opsAckGate · If-Match)
    const stale = await p.request.post(`/api/v1/ops/alerts/${a.id}/ack`, { headers: { 'If-Match': String(a.rev) }, data: {} });
    expect(stale.status(), '낡은 rev 확인').toBe(409);
    // 감사 — 대상 = 알림 키 · 수행자 Admin
    const ev = (await auditRows(p, OPS_ALERT_ACK_ACT)).filter((e) => e.act === OPS_ALERT_ACK_ACT);
    expect(ev).toEqual([expect.objectContaining({ act: OPS_ALERT_ACK_ACT, target: 'disk.data', actor: expect.objectContaining({ id: 'tadm', name: '시험 Admin' }) })]);
    await shot(p, '4-acked-tadm');
    // 거부 계정 — 알림이 열린 뒤에도 실제 알림 id로 확인 403 · 상태 403(존재를 알려 주지 않는다)
    for (const who of ['tmod', 'town'] as const) {
      const q = await openAs(browser, baseURL, who);
      try {
        expect((await q.request.post(`/api/v1/ops/alerts/${a.id}/ack`, { headers: { 'If-Match': String(b.rev) }, data: {} })).status(), `${who} 실제 알림 확인`).toBe(403);
        expect((await q.request.get('/api/v1/ops/status')).status(), `${who} 상태`).toBe(403);
      } finally {
        await q.context().close();
      }
    }
  });
});

test.describe('S-30 점검 안내 — 일반 사용자', () => {
  test('⑤ 일반 사용자(tview · tmod): 점검 안내 화면(error.html?code=maint = maintenance.html과 같은 말) · [다시 시도]는 페이지를 새로 읽음 · 점검이 아니면 원래 화면', async ({ browser, baseURL }) => {
    for (const who of ['tview', 'tmod'] as const) {
      const p = await openAs(browser, baseURL, who);
      try {
        await p.goto('/error?code=maint');
        const box = p.locator('#err');
        await expect(box.locator('.code')).toContainText('점검 중');
        await expect(box.getByRole('heading', { level: 1 })).toHaveText('서비스 점검 중입니다');
        await expect(box.locator('p').first()).toHaveText(
          '지금은 NeoDB에 연결할 수 없습니다. 점검이 끝나면 다시 쓸 수 있습니다. 작성 중이던 ERD는 마지막으로 저장된 상태까지 보관되어 있습니다. 예정 종료 시각은 공지를 확인하세요.',
        );
        await shot(p, `5-maint-${who}`);
        // [다시 시도] — 페이지를 새로 읽는다(표시를 남겨 새로 읽힌 것을 확인)
        await p.evaluate(() => void ((window as unknown as { __s30?: number }).__s30 = 1));
        await Promise.all([p.waitForEvent('load'), box.getByRole('button', { name: '다시 시도', exact: true }).click()]);
        expect(await p.evaluate(() => (window as unknown as { __s30?: number }).__s30), `${who} 새로 읽힘`).toBeUndefined();
        // 점검이 아닐 때(서비스 정상) 원래 화면 — 홈이 열린다
        await p.goto('/');
        await expect(nav(p)).toBeVisible();
        await expect(p.locator('#err')).toHaveCount(0);
      } finally {
        await p.context().close();
      }
    }
  });
});
