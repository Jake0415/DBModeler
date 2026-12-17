// 시스템 상태(SC-OPS, T-P6-401) — 기대 = 목업 docs/ux/mockups/ops-status.html + docs/impl/trace/behaviors/ops-status.json 문장(문구 = @neodb/domain OPS_TEXT).
// - 로그인 · 메뉴 · 경로 가드(권한)는 실제 API · 실제 세션. 상태 API(GET /api/v1/ops/status) · [확인](POST …/ack)은 T-P6-201(BE)이 아직 없어
//   계약 조각 ops.openapi.json OpsStatus 꼴의 응답을 page.route로 준다 — 화면 갈래(배너 · 칸 · 카드 · 확인 창)를 본다.
//   실제 API로 확인할 행(상태 응답 · 확인 기록 · 감사 ‘운영 알림 확인’)은 맨 아래 test.fixme('T-P6-201 대기') — 병합 때 조정자가 풀기 작업을 만든다.
// - 만들지 않는 행: 005(목업 상태 칩 — Q-4 목업 전용) · 021 · 033(자동 닫힘 · 앱 알림 — 서버) · 034 ~ 036(점검 페이지 — infra T-P6-701).
import type { Browser, Page, Route } from '@playwright/test';
import { OPS_CARD_KEYS, OPS_JOBS, OPS_SERVICES, OPS_TEXT, type OpsAlert, type OpsCard, type OpsCardKey, type OpsStatus } from '../../packages/domain/src/ops';
import { test } from '../fixtures/account-auth';
import { expect, pageAs, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
resetScenarioBeforeAll();

const base = () => test.info().project.use.baseURL!;
const T = '2026-11-25T05:35:00Z'; // KST 11-25 14:35
const GB = 1024 ** 3;
const TB = 1024 ** 4;
const cards = (o: Partial<Record<OpsCardKey, OpsCard>> = {}) => ({ ...Object.fromEntries(OPS_CARD_KEYS.map((k) => [k, { at: T, fresh: 'fresh' }])), ...o }) as Record<OpsCardKey, OpsCard>;
function status(o: Partial<OpsStatus> = {}): OpsStatus {
  return {
    at: T,
    fresh: 'fresh',
    nextCheckAt: null,
    services: OPS_SERVICES.map((s) => ({ name: s.name, role: s.role, level: 'ok' as const, uptimeSec: (9 * 24 + 4) * 3600, restarts1h: 0, version: '1.0.0-b20261125' })),
    db: { connUsed: 18, connMax: 200, sizeBytes: 42.6 * GB },
    backup: { lastOkAt: '2026-11-24T17:10:00Z', lastOkKind: 'diff', level: 'ok', walLastAt: new Date(Date.now() - 60_000).toISOString(), walLevel: 'ok', recoverPoint: '2026-11-25T05:33:00Z', recoverWhy: 'verified', restoreTestAt: '2026-11-23T18:00:00Z', repoFreeBytes: 1.2 * TB, repoFreePct: 61 },
    runs: [{ id: 'r1', at: '2026-11-24T17:10:00Z', kind: 'diff', ok: true, durationSec: 14 * 60, sizeBytes: 3.1 * GB }],
    disk: [
      { key: 'data', name: '데이터 (DB · 파일)', usedBytes: 1.84 * TB, totalBytes: 4 * TB, pct: 46 },
      { key: 'pgwal', name: 'WAL 보관 대기', usedBytes: 12 * GB, totalBytes: 400 * GB, pct: 3 },
      { key: 'log', name: '로그', usedBytes: 42 * GB, totalBytes: 200 * GB, pct: 21 },
    ],
    queue: { wait: 2, run: 1, fail24: 0 },
    jobs: OPS_JOBS.map((j) => ({ key: j.key, name: j.name, cycle: j.cycle, level: 'ok' as const, at: T, note: null })),
    cert: { level: 'ok', until: '2027-08-31', daysLeft: 279 },
    clock: { level: 'ok', driftMs: 200, ntpSynced: true },
    version: { level: 'ok', version: '1.0.0-b20261125', same: true },
    bundle: { name: 'neodb-bundle-1.0.0-b20261125', signed: true },
    alerts: [],
    cards: cards(),
    ...o,
  };
}
const AID = '0b6f9a1e-4c3d-4e5f-8a9b-1c2d3e4f5a6b';
const WHAT = '데이터 저장 공간 74% — 80%를 넘으면 장애로 바뀝니다. 오래된 업로드 정리 또는 저장 공간 증설이 필요합니다.';
const alert = (o: Partial<OpsAlert> = {}): OpsAlert => ({ id: AID, key: 'disk.data', level: 'warn', state: 'open', what: WHAT, since: '2026-11-25T00:05:00Z', last: T, to: ['admin', 'owner'], count: 1, ack: null, resolvedAt: null, rev: 3, ...o });

/** 상태 API를 계약 꼴 응답으로 바꾼다 — next()가 부를 때마다 응답을 정한다 */
async function fakeStatus(p: Page, next: () => OpsStatus): Promise<{ gets: () => number }> {
  let n = 0;
  await p.route('**/api/v1/ops/status', (r: Route) => {
    n += 1;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(next()) });
  });
  return { gets: () => n };
}
async function admin(browser: Browser, next: () => OpsStatus = () => status()) {
  const p = await pageAs(browser, base(), 'tadm');
  const f = await fakeStatus(p, next);
  await p.goto('/ops-status');
  await expect(p.locator('#os-banner .banner')).toBeVisible();
  return { p, ...f };
}
const nav = (p: Page) => p.getByRole('navigation', { name: '주 메뉴' });
const tileVals = (p: Page) => p.locator('#os-sum .card .val');

test.describe('권한 · 메뉴', () => {
  test('[BH-ops-status-001][R-15] settings 권한이 없으면 주소 직접 입력 → 403(need Admin · what 시스템 상태), 뒤로 가면 직전 화면', async ({ browser }) => {
    for (const id of ['tda', 'town', 'tmod', 'taud', 'tview']) {
      const p = await pageAs(browser, base(), id);
      let asked = 0;
      await p.route('**/api/v1/ops/status', (r) => {
        asked += 1;
        return r.continue();
      });
      await p.goto('/');
      await p.goto('/ops-status');
      await expect(p).toHaveURL(/\/error\?code=403&need=Admin&what=/);
      expect(new URL(p.url()).searchParams.get('what')).toBe('시스템 상태');
      await expect(p.locator('h1')).not.toHaveText('시스템 상태');
      await p.goBack();
      await expect(p).toHaveURL(`${base()}/`);
      expect(asked, `${id} 상태 요청`).toBe(0);
      await p.context().close();
    }
  });

  test('[BH-ops-status-002][R-15] 관리 › 시스템 상태 — Admin만 메뉴에 보이고 누르면 화면, 그 밖 역할은 메뉴에 없다', async ({ browser }) => {
    const p = await pageAs(browser, base(), 'tadm');
    await fakeStatus(p, () => status());
    await p.goto('/');
    await nav(p).getByRole('button', { name: '관리', exact: true }).click();
    await nav(p).locator('.menu.open .mi', { hasText: '시스템 상태' }).click();
    await expect(p).toHaveURL(`${base()}/ops-status`);
    await expect(p.locator('h1')).toHaveText('시스템 상태');
    await p.context().close();
    for (const id of ['tda', 'town', 'tmod', 'taud', 'tview']) {
      const q = await pageAs(browser, base(), id);
      await q.goto('/');
      await expect(nav(q)).toBeVisible();
      const adm = nav(q).getByRole('button', { name: '관리', exact: true });
      if (await adm.count()) {
        await adm.click();
        await expect(nav(q).locator('.menu.open .mi')).not.toHaveCount(0);
      }
      await expect(nav(q).getByText('시스템 상태', { exact: true })).toHaveCount(0);
      await q.context().close();
    }
  });
});

test.describe('화면(상태 응답은 계약 꼴 — T-P6-201 전)', () => {
  test('[BH-ops-status-003][BH-ops-status-006][BH-ops-status-010][BH-ops-status-011][BH-ops-status-012][BH-ops-status-013][BH-ops-status-014][BH-ops-status-015][BH-ops-status-016][BH-ops-status-032] Admin — 머리 · 정상 배너 · 요약 5칸 · 빈 알림 · 아래 안내', async ({ browser }) => {
    const { p } = await admin(browser);
    await expect(p.locator('.page-header .badge').first()).toHaveText('Admin');
    await expect(p.locator('.page-header .badge').first()).toHaveAttribute('title', OPS_TEXT.adminTip);
    await expect(p.locator('#os-refresh')).toHaveAttribute('title', OPS_TEXT.refreshTip);
    await expect(p.locator('#os-banner .banner.success')).toContainText('모든 확인 항목이 정상입니다.');
    await expect(p.locator('#os-banner')).toContainText('마지막 확인 11-25 14:35 · 다음 확인 5분 뒤');
    await expect(tileVals(p)).toHaveText(['6 / 6', '11-25 02:10', '46%', '2건', '279일 남음']);
    await expect(p.locator('#os-sum .card .sub')).toHaveText(['모두 응답함', '마지막 성공 · WAL 보관 1분 전', '데이터 · 1.84 / 4.0 TB', '대기 · 실행 1 · 24시간 실패 0', '만료 2027-08-31']);
    await expect(p.locator('#os-al-n')).toHaveText('없음');
    await expect(p.locator('#os-alerts .empty')).toContainText('열린 알림이 없습니다');
    await expect(p.locator('#os-alerts .empty')).toContainText(OPS_TEXT.alertsEmpty.sub);
    await expect(p.locator('#os-foot')).toHaveText(OPS_TEXT.footer);
    await p.context().close();
  });

  test('[BH-ops-status-004] [새로 고침] — 다시 받아 그리고 토스트', async ({ browser }) => {
    // 개발 서버(StrictMode)는 첫 요청을 두 번 보낼 수 있다 — 횟수가 아니라 단계로 응답을 정한다
    let wait = 2;
    const { p, gets } = await admin(browser, () => status({ queue: { wait, run: 0, fail24: 0 } }));
    await expect(tileVals(p).nth(3)).toHaveText('2건');
    const before = gets();
    wait = 7;
    await p.locator('#os-refresh').click();
    await expect(toastWith(p, OPS_TEXT.refreshed)).toBeVisible();
    await expect(tileVals(p).nth(3)).toHaveText('7건');
    expect(gets()).toBeGreaterThan(before);
    await p.context().close();
  });

  test('[BH-ops-status-007][BH-ops-status-008][BH-ops-status-009][BH-ops-status-022] 배너 — 주의 · 장애 · 오래됨 · 일부 카드 측정 안 됨', async ({ browser }) => {
    let mode = 'warn';
    const { p } = await admin(browser, () =>
      mode === 'warn'
        ? status({ alerts: [alert(), alert({ id: 'b', key: 'cert.tls' })] })
        : mode === 'fail'
          ? status({ alerts: [alert({ level: 'fail' })] })
          : mode === 'stale'
            ? status({ fresh: 'stale', at: '2026-11-25T04:02:00Z' })
            : status({ disk: null, cards: cards({ disk: { at: null, fresh: 'none' } }) }),
    );
    await expect(p.locator('#os-banner .banner.warning')).toContainText('주의 2건 — 지금 장애는 아니지만 미리 손보세요.');
    for (const [m, sel, text] of [
      ['fail', '.banner.danger', '장애 1건 — 바로 조치가 필요합니다.'],
      ['stale', '.banner.warning', '상태 확인이 오래되었습니다 — 아래 값은 13:02 기준입니다.'],
      ['part', '.banner.warning', '일부 항목을 확인하지 못했습니다 — 저장 공간.'],
    ] as const) {
      mode = m;
      await p.locator('#os-refresh').click();
      await expect(p.locator(`#os-banner ${sel}`)).toContainText(text);
    }
    await expect(p.locator('#os-disk-m .badge')).toHaveText('측정 안 됨');
    await expect(p.locator('#os-disk-m .badge')).toHaveAttribute('title', '아직 한 번도 확인하지 못함');
    await expect(p.locator('#os-disk')).toContainText(OPS_TEXT.diskMissing);
    await p.context().close();
  });

  test('[BH-ops-status-017][BH-ops-status-018][BH-ops-status-019][BH-ops-status-020] 열린 알림 표 · [확인] 창 · 취소 · 확인(If-Match rev) · ‘{이름} · HH:MM 확인함’ · 토스트', async ({ browser }) => {
    const { p } = await admin(browser, () => status({ alerts: [alert()] }));
    const acks: Array<{ ifMatch: string | null; actor: string | null }> = [];
    await p.route(`**/api/v1/ops/alerts/${AID}/ack`, (r) => {
      acks.push({ ifMatch: r.request().headers()['if-match'] ?? null, actor: r.request().headers()['x-neodb-actor'] ?? null });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(alert({ ack: { byId: 'tadm', byName: '시험 Admin', at: '2026-11-25T06:02:00Z' }, rev: 4 })) });
    });
    await expect(p.locator('#os-al-n')).toHaveText('1건');
    await expect(p.locator('#os-alerts thead th')).toHaveText(['수준', '항목', '무엇이 · 무엇을 할지', '처음 발생', '마지막 확인', '받는 사람', '조치']);
    const row = p.locator('#os-alerts tbody tr').first();
    await expect(row.locator('td')).toHaveText(['주의', 'disk.data', WHAT, '11-25 09:05', '11-25 14:35', 'Admin · 기관 담당자', '확인']);
    const btn = row.getByRole('button', { name: '확인' });
    await expect(btn).toHaveAttribute('title', OPS_TEXT.ackTip);
    // 020 — 취소 · Esc는 아무것도 바꾸지 않는다
    await btn.click();
    const dlg = p.getByRole('dialog', { name: '알림 확인' });
    await expect(dlg).toContainText(`“${WHAT}”`);
    await expect(dlg).toContainText('확인하면 24시간마다 다시 알리는 것이 멈춥니다. 원인이 해결되기 전에는 알림이 닫히지 않습니다.');
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toHaveCount(0);
    await btn.click();
    await p.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    expect(acks).toHaveLength(0);
    // 019 — 확인
    await btn.click();
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(toastWith(p, OPS_TEXT.ackDone)).toBeVisible();
    await expect(row.locator('.acked')).toHaveText('시험 Admin · 15:02 확인함');
    await expect(row.locator('.acked')).toHaveAttribute('title', OPS_TEXT.ackedTip);
    await expect(row.getByRole('button', { name: '확인' })).toHaveCount(0);
    expect(acks).toEqual([{ ifMatch: '3', actor: expect.any(String) }]);
    await p.context().close();
  });

  test('[BH-ops-status-022][BH-ops-status-023][BH-ops-status-024][BH-ops-status-025][BH-ops-status-026][BH-ops-status-028][BH-ops-status-029][BH-ops-status-030][BH-ops-status-031] 카드 — 머리 신선도 · 서비스 · 백업 · 저장 공간 · 대기열 · 정기 작업 · 인증서', async ({ browser }) => {
    let mode = 'ok';
    const svc = status().services.map((r, i) => (i === 4 ? { ...r, level: 'fail' as const, restarts1h: 4, uptimeSec: 180 } : r));
    const { p } = await admin(browser, () =>
      mode === 'ok'
        ? status({ services: svc, cards: cards({ svc: { at: '2026-11-25T04:02:00Z', fresh: 'stale' } }) })
        : status({ queue: null, backup: { ...status().backup, walLevel: 'fail', recoverPoint: null, recoverWhy: 'wal-fail' }, cards: cards({ queue: { at: T, fresh: 'error' } }) }),
    );
    await expect(p.locator('#os-svc-m .badge')).toHaveText('오래됨');
    await expect(p.locator('#os-svc-m')).toContainText('DB 연결 18 / 200');
    await expect(p.locator('#os-svc tbody tr').nth(4).locator('td')).toHaveText(['neodb-job-worker', '뒤에서 도는 작업', '응답 없음', '3분', '4번', '1.0.0-b20261125']);
    await expect(p.locator('#os-svc .os-n.f')).toHaveText('4번');
    await expect(p.locator('#os-bk dd').nth(2)).toHaveText('11-25 14:33 까지');
    await expect(p.locator('#os-bk-runs tbody tr').first().locator('td')).toHaveText(['11-25 02:10', '차등', '성공', '14분', '3.1 GB']);
    await expect(p.locator('#os-disk .os-meter .n')).toHaveText(['46% · 1.84 / 4.0 TB', '3% · 12 / 400 GB', '21% · 42 / 200 GB']);
    await expect(p.locator('#os-disk')).toContainText(OPS_TEXT.diskNote);
    await expect(p.locator('#os-q dd')).toHaveText(['2건 · 1건', '0건']);
    await expect(p.locator('#os-jobs tbody tr')).toHaveCount(OPS_JOBS.length);
    await expect(p.locator('#os-jobs tbody tr').first().locator('td')).toHaveText(['백업 (전체 · 차등)', '매일 02:10', '11-25 14:35']);
    await expect(p.locator('#os-etc dd')).toHaveText(['2027-08-31 (279일 남음)', '차이 0.2초 (호스트 NTP 동기화됨)', '1.0.0-b20261125 · 모든 서비스 같음', 'neodb-bundle-1.0.0-b20261125 · 서명 확인됨']);
    await expect(p.locator('#os-etc dt .dotted').first()).toHaveAttribute('title', OPS_TEXT.certTip);
    // 복구점 확인 안 됨(WAL 장애) · 대기열 읽기 실패
    mode = 'bad';
    await p.locator('#os-refresh').click();
    await expect(p.locator('#os-bk dd').nth(2)).toHaveText('확인 안 됨');
    await expect(p.locator('#os-bk dd').nth(2).locator('.muted')).toHaveAttribute('title', 'WAL 보관이 끊겨 복구 시험 뒤 변경분을 되돌릴 수 있는지 확인되지 않습니다.');
    await expect(p.locator('#os-q')).toHaveText(OPS_TEXT.queueMissing);
    await expect(p.locator('#os-job-m .badge')).toHaveText('읽기 실패');
    await p.context().close();
  });
});

test.describe('실제 API(T-P6-201 대기)', () => {
  test.fixme('[BH-ops-status-001][BH-ops-status-019] T-P6-201 대기 — 실제 상태 API: Admin 200 · 그 밖 403, 열린 알림 [확인] → 확인 기록 · 감사 ‘운영 알림 확인’', async ({ browser }) => {
    const p = await pageAs(browser, base(), 'tadm');
    expect((await p.request.get('/api/v1/ops/status')).status()).toBe(200);
    await p.goto('/ops-status');
    await expect(p.locator('#os-sum .card')).toHaveCount(5);
    const da = await pageAs(browser, base(), 'tda');
    expect((await da.request.get('/api/v1/ops/status')).status()).toBe(403);
    await p.context().close();
    await da.context().close();
  });
});
