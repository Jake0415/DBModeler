// @vitest-environment jsdom
// 시스템 상태(SC-OPS, T-P6-401) — 목업 docs/ux/mockups/ops-status.html · 추적 BH-ops-status-*. 가짜 서버로 상태 API(계약 ops.openapi.json OpsStatus) 응답만 정한다.
// BH-ops-status-005(목업 상태 칩)는 Q-4 목업 전용이라 만들지 않는다 · 021 · 033(자동 닫힘 · 앱 알림)은 서버(T-P6-201) · 034 ~ 036(점검 페이지)은 infra(T-P6-701).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Me } from '@neodb/api-client';
import { OPS_CARD_KEYS, OPS_JOBS, OPS_SERVICES, OPS_TEXT, type OpsAlert, type OpsCard, type OpsCardKey, type OpsStatus } from '@neodb/domain';
import { renderApp, type Responder } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { forbiddenPath } from '../src/session/authRedirect';

afterEach(() => cleanup());

const T = '2026-11-25T05:35:00Z'; // KST 11-25 14:35
const GB = 1024 ** 3;
const TB = 1024 ** 4;
const cards = (o: Partial<Record<OpsCardKey, OpsCard>> = {}) => ({ ...Object.fromEntries(OPS_CARD_KEYS.map((k) => [k, { at: T, fresh: 'fresh' }])), ...o }) as Record<OpsCardKey, OpsCard>;

function status(o: Partial<OpsStatus> = {}): OpsStatus {
  return {
    at: T,
    fresh: 'fresh',
    nextCheckAt: '2026-11-25T05:40:00Z',
    services: OPS_SERVICES.map((s) => ({ name: s.name, role: s.role, level: 'ok' as const, uptimeSec: s.name === 'neodb-postgres' ? (23 * 24 + 2) * 3600 : (9 * 24 + 4) * 3600, restarts1h: 0, version: s.name === 'neodb-postgres' ? '16.4' : '1.0.0-b20261125' })),
    db: { connUsed: 18, connMax: 200, sizeBytes: 42.6 * GB },
    backup: {
      lastOkAt: '2026-11-24T17:10:00Z',
      lastOkKind: 'diff',
      level: 'ok',
      walLastAt: new Date(Date.now() - 60_000).toISOString(),
      walLevel: 'ok',
      recoverPoint: '2026-11-25T05:33:00Z',
      recoverWhy: 'verified',
      restoreTestAt: '2026-11-23T18:00:00Z',
      repoFreeBytes: 1.2 * TB,
      repoFreePct: 61,
    },
    runs: [
      { id: 'r1', at: '2026-11-24T17:10:00Z', kind: 'diff', ok: true, durationSec: 14 * 60, sizeBytes: 3.1 * GB },
      { id: 'r2', at: '2026-11-22T17:10:00Z', kind: 'full', ok: true, durationSec: 112 * 60, sizeBytes: 41.8 * GB },
      { id: 'r3', at: '2026-11-21T17:10:00Z', kind: 'diff', ok: false, durationSec: 120, sizeBytes: null },
    ],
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
const alert = (o: Partial<OpsAlert> = {}): OpsAlert => ({
  id: AID,
  key: 'disk.data',
  level: 'warn',
  state: 'open',
  what: '데이터 저장 공간 74% — 80%를 넘으면 장애로 바뀝니다. 오래된 업로드 정리 또는 저장 공간 증설이 필요합니다.',
  since: '2026-11-25T00:05:00Z',
  last: T,
  to: ['admin', 'owner'],
  count: 2,
  ack: null,
  resolvedAt: null,
  rev: 3,
  ...o,
});

type Reply = { status: number; body?: unknown } | Response;
function server(me: Me, o: { status?: () => Reply | Promise<Reply>; ack?: (id: string) => Reply | Promise<Reply> } = {}) {
  const auth = fakeAuth(me);
  const gets: string[] = [];
  const acks: Array<{ id: string; method: string; ifMatch: string | null }> = [];
  const responder: Responder = (url, init) => {
    const path = new URL(url, 'http://x').pathname;
    if (path === '/api/v1/ops/status') {
      gets.push(path);
      return o.status?.() ?? { status: 200, body: status() };
    }
    const m = /^\/api\/v1\/ops\/alerts\/([^/]+)\/ack$/.exec(path);
    if (m) {
      acks.push({ id: m[1]!, method: init.method ?? 'GET', ifMatch: new Headers(init.headers).get('if-match') });
      return o.ack?.(m[1]!) ?? { status: 200, body: alert({ ack: { byId: me.id, byName: me.name, at: '2026-11-25T06:02:00Z' }, rev: 4 }) };
    }
    return auth.responder(url, init);
  };
  return { responder, gets, acks, auth };
}

const location = () => screen.getByTestId('location').textContent;
const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const txt = (sel: string) => ($(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** 카드 머리 meta의 칸들(목업 — 칸 사이 ‘·’는 CSS) */
const metaParts = (sel: string) => [...document.querySelectorAll(`${sel} > span`)].map((x) => x.textContent);
const ready = () => waitFor(() => expect($('#os-sum .card')).toBeTruthy());
const tiles = () => [...document.querySelectorAll<HTMLElement>('#os-sum .card')];
const tile = (i: number) => tiles()[i]!;
const dotOf = (el: Element) => el.querySelector('.dot-i')?.className.replace('dot-i', '').trim();
const cellRows = (sel: string) => [...document.querySelectorAll(`${sel} tbody tr`)].map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').trim()));

async function open(me = meOf('tadm'), o: Parameters<typeof server>[1] = {}) {
  const s = server(me, o);
  renderApp('/ops-status', s.responder);
  await ready();
  return s;
}

describe('권한 · 머리', () => {
  it('[BH-ops-status-001] settings 권한이 없으면 /error?code=403&need=Admin&what=시스템 상태로 바뀐다(기록 없이) — 상태 요청 0건', async () => {
    for (const id of ['tda', 'tmod', 'town', 'taud', 'tview', 'tbiz', 'tmulti']) {
      const s = server(meOf(id));
      renderApp('/ops-status', s.responder);
      await waitFor(() => expect(location()).toBe(forbiddenPath('Admin', '시스템 상태')));
      expect(forbiddenPath('Admin', '시스템 상태')).toBe('/error?code=403&need=Admin&what=%EC%8B%9C%EC%8A%A4%ED%85%9C+%EC%83%81%ED%83%9C');
      expect(s.gets).toHaveLength(0);
      cleanup();
    }
  });

  it('[BH-ops-status-003][BH-ops-status-032] Admin — 제목 · Admin 배지(툴팁) · [새로 고침](툴팁) · 화면 아래 안내', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('시스템 상태');
    const badge = $('.page-header .badge')!;
    expect(badge.textContent).toBe('Admin');
    expect(badge.title).toBe(OPS_TEXT.adminTip);
    const r = screen.getByRole('button', { name: '새로 고침' });
    expect(r.title).toBe(OPS_TEXT.refreshTip);
    expect(txt('#os-foot')).toBe(OPS_TEXT.footer);
    expect($('#os-foot .mono')?.textContent).toBe('neodb.sh status');
    // 목업 상태 칩(BH-ops-status-005)은 목업 전용 — 화면에 없다
    expect(document.querySelectorAll('[data-st]')).toHaveLength(0);
  });

  it('[BH-ops-status-004] [새로 고침] — 상태를 다시 받아 그리고 토스트 ‘마지막 확인 결과를 다시 불러왔습니다.’', async () => {
    let n = 0;
    const s = await open(meOf('tadm'), { status: () => ({ status: 200, body: status(n++ ? { queue: { wait: 7, run: 0, fail24: 0 } } : {}) }) });
    expect(tile(3).querySelector('.val')?.textContent).toBe('2건');
    fireEvent.click(screen.getByRole('button', { name: '새로 고침' }));
    expect(await screen.findByText(OPS_TEXT.refreshed)).toBeTruthy();
    await waitFor(() => expect(tile(3).querySelector('.val')?.textContent).toBe('7건'));
    expect(s.gets).toHaveLength(2);
  });

  it('상태를 읽지 못하면(500 · 연결 끊김) 읽기 실패 배너 — 요약 · 카드는 그리지 않는다', async () => {
    const s = server(meOf('tadm'), { status: () => ({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }) });
    renderApp('/ops-status', s.responder);
    await waitFor(() => expect(txt('#os-banner')).toBe(`${OPS_TEXT.banner.error.title} ${OPS_TEXT.banner.error.sub}`));
    expect($('#os-sum .card')).toBeNull();
  });

  it('[TP6401-01] 정상 응답 뒤 [새로 고침]이 500이면 — 남은 값보다 읽기 실패가 먼저(초록 배너 · 옛 카드 없음, 토스트 없음)', async () => {
    let n = 0;
    await open(meOf('tadm'), { status: () => (n++ ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: status() }) });
    const okTitle = OPS_TEXT.banner.ok('').title;
    expect(txt('#os-banner')).toContain(okTitle);
    fireEvent.click(screen.getByRole('button', { name: '새로 고침' }));
    await waitFor(() => expect(txt('#os-banner')).toBe(`${OPS_TEXT.banner.error.title} ${OPS_TEXT.banner.error.sub}`));
    expect($('#os-banner .banner')?.className ?? '').not.toContain('success');
    expect(txt('#os-banner')).not.toContain(okTitle);
    expect($('#os-sum .card')).toBeNull();
    expect(screen.queryByText(OPS_TEXT.refreshed)).toBeNull();
    expect(n).toBe(2);
  });

  it('[F-1820][BH-ops-status-001] 상태 요청이 403이면 403 화면으로(서버 판정 — 권한이 그 사이 바뀜) — need=Admin · what=시스템 상태를 넘긴다', async () => {
    const s = server(meOf('tadm'), { status: () => ({ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다' } }) });
    renderApp('/ops-status', s.responder);
    await waitFor(() => expect(location()).toBe(forbiddenPath('Admin', '시스템 상태')));
  });

  it('[T-P6-201 503] 상태 API 503 SERVER_UNAVAILABLE(retryAfter 30 · Retry-After) — 읽기 실패 배너, 요약 · 카드 없음, [새로 고침] 토스트 없음', async () => {
    let n = 0;
    const s = server(meOf('tadm'), {
      status: () =>
        n++ === 0
          ? { status: 200, body: status() }
          : new Response(JSON.stringify({ code: 'SERVER_UNAVAILABLE', message: '요청을 처리하지 못했습니다. DB에 연결하지 못했습니다. 잠시 후 다시 시도하세요', detail: { retryAfter: 30 } }), { status: 503, headers: { 'content-type': 'application/json', 'retry-after': '30' } }),
    });
    renderApp('/ops-status', s.responder);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '새로 고침' }));
    await waitFor(() => expect(txt('#os-banner')).toBe(`${OPS_TEXT.banner.error.title} ${OPS_TEXT.banner.error.sub}`));
    expect($('#os-sum .card')).toBeNull();
    expect(screen.queryByText(OPS_TEXT.refreshed)).toBeNull();
    expect(location()).toBe('/ops-status');
    expect(n).toBe(2);
  });
});

describe('배너(opsBanner)', () => {
  it('[BH-ops-status-006] 모두 정상 — 초록 배너 ‘모든 확인 항목이 정상입니다.’ · ‘마지막 확인 {시각} · 다음 확인 5분 뒤’', async () => {
    await open();
    expect($('#os-banner .banner')!.className).toContain('success');
    expect(txt('#os-banner')).toBe('모든 확인 항목이 정상입니다. 마지막 확인 11-25 14:35 · 다음 확인 5분 뒤');
  });

  it('[BH-ops-status-007] 주의 알림만 — 주황 배너 ‘주의 N건 …’', async () => {
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ alerts: [alert(), alert({ id: 'b', key: 'cert.tls' })] }) }) });
    expect($('#os-banner .banner')!.className).toContain('warning');
    expect(txt('#os-banner')).toBe('주의 2건 — 지금 장애는 아니지만 미리 손보세요. 아래 열린 알림에서 무엇을 해야 하는지 확인하세요.');
  });

  it('[BH-ops-status-008] 장애 알림이 있으면 — 빨간 배너 ‘장애 N건 — 바로 조치가 필요합니다.’', async () => {
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ alerts: [alert({ level: 'fail' }), alert({ id: 'b', key: 'cert.tls' })] }) }) });
    expect($('#os-banner .banner')!.className).toContain('danger');
    expect(txt('#os-banner')).toBe('장애 1건 — 바로 조치가 필요합니다. Admin과 기관 담당자에게 앱 알림을 보냈습니다(메일 설정 시 메일도).');
  });

  it('[BH-ops-status-009] 점검이 15분 넘게 멈춤(stale) — 주황 배너 ‘… 아래 값은 {시각} 기준입니다.’', async () => {
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ fresh: 'stale', at: '2026-11-25T04:02:00Z' }) }) });
    expect($('#os-banner .banner')!.className).toContain('warning');
    expect(txt('#os-banner')).toBe('상태 확인이 오래되었습니다 — 아래 값은 13:02 기준입니다. 확인 작업(neodb-job-worker)이 멈춘 것 같아요. 서버에서 neodb.sh status로 확인하세요.');
  });

  it('[BH-ops-status-022] none · error · 일부 카드만 신선하지 않음 — 서로 다른 배너 글', async () => {
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ fresh: 'none', at: null }) }) });
    expect(txt('#os-banner')).toBe(`${OPS_TEXT.banner.none.title} ${OPS_TEXT.banner.none.sub}`);
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ fresh: 'error' }) }) });
    expect(txt('#os-banner')).toBe(`${OPS_TEXT.banner.error.title} ${OPS_TEXT.banner.error.sub}`);
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ disk: null, cards: cards({ disk: { at: null, fresh: 'none' } }) }) }) });
    const p = OPS_TEXT.banner.partial(['저장 공간']);
    expect(txt('#os-banner')).toBe(`${p.title} ${p.sub}`);
  });
});

describe('요약 5칸(opsTiles)', () => {
  it('[BH-ops-status-010][BH-ops-status-011][BH-ops-status-012][BH-ops-status-013][BH-ops-status-014] 정상 — 값 · 아래 글 · 상태 점', async () => {
    await open();
    expect(tiles().map((t) => t.querySelector('.lbl')?.textContent)).toEqual(['서비스', '백업', '저장 공간', '작업 대기열', '인증서']);
    expect(tiles().map((t) => t.querySelector('.val')?.textContent)).toEqual(['6 / 6', '11-25 02:10', '46%', '2건', '279일 남음']);
    expect(tiles().map((t) => t.querySelector('.sub')?.textContent)).toEqual(['모두 응답함', '마지막 성공 · WAL 보관 1분 전', '데이터 · 1.84 / 4.0 TB', '대기 · 실행 1 · 24시간 실패 0', '만료 2027-08-31']);
    expect(tiles().map(dotOf)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
  });

  it('[BH-ops-status-010][BH-ops-status-011][BH-ops-status-012][BH-ops-status-013][BH-ops-status-014] 장애 · 주의 · 확인 안 됨', async () => {
    const svc = status().services.map((r) => (r.name === 'neodb-job-worker' ? { ...r, level: 'fail' as const } : r.name === 'neodb-web' ? { ...r, level: 'unk' as const } : r));
    const s = status({
      services: svc,
      backup: { ...status().backup, walLevel: 'fail' },
      disk: status().disk!.map((d) => (d.key === 'data' ? { ...d, pct: 74 } : d)),
      queue: { wait: 412, run: 0, fail24: 9 },
      cert: { level: 'warn', until: '2026-12-31', daysLeft: 36 },
    });
    await open(meOf('tadm'), { status: () => ({ status: 200, body: s }) });
    expect(tiles().map(dotOf)).toEqual(['fail', 'fail', 'warn', 'fail', 'warn']);
    expect(tile(0).querySelector('.sub')?.textContent).toBe('neodb-web, neodb-job-worker 확인 필요');
    expect(tile(0).querySelector('.val')?.textContent).toBe('4 / 6');
    // 확인 안 됨만 있으면 확인 안 됨 · 저장 공간 · 대기열이 없으면 ‘—’ · ‘확인 안 됨’(카드는 신선)
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ services: status().services.map((r, i) => (i === 0 ? { ...r, level: 'unk' as const } : r)), disk: null, queue: null }) }) });
    expect(tiles().map(dotOf)).toEqual(['unk', 'ok', 'unk', 'unk', 'ok']);
    expect(tile(2).querySelector('.val')?.textContent).toBe('—');
    expect(tile(2).querySelector('.sub')?.textContent).toBe('확인 안 됨');
    expect(tile(3).querySelector('.val')?.textContent).toBe('—');
  });

  it('[BH-ops-status-022] 오래된 카드의 정상값은 정상으로 보이지 않는다 — 칸에 ‘오래됨 · 마지막 확인’ 배지 · 툴팁', async () => {
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ cards: cards({ queue: { at: '2026-11-25T04:02:00Z', fresh: 'stale' } }) }) }) });
    expect(dotOf(tile(3))).toBe('unk');
    expect(tile(3).querySelector('.sub')?.textContent).toBe('오래됨 · 마지막 확인 11-25 13:02');
    const b = tile(3).querySelector<HTMLElement>('.badge')!;
    expect(b.textContent).toBe('오래됨');
    expect(b.title).toBe('마지막 확인이 15분보다 오래됨 — 확인 작업이 멈췄을 수 있음');
  });
});

describe('열린 알림 · [확인]', () => {
  it('[BH-ops-status-015][BH-ops-status-016] 없으면 머리 배지 ‘없음’ · 빈 안내 · 머리 안내 글', async () => {
    await open();
    expect(txt('#os-al-n')).toBe('없음');
    expect(txt('#os-alerts-card header .meta')).toBe(OPS_TEXT.alertsNote);
    expect(txt('#os-alerts .empty b')).toBe('열린 알림이 없습니다');
    expect(txt('#os-alerts .empty .caption')).toBe(OPS_TEXT.alertsEmpty.sub);
  });

  it('[BH-ops-status-015][BH-ops-status-017] 있으면 ‘N건’ 배지(장애 빨강 · 주의만 주황) · 표 7칸 · 수준 배지 · 받는 사람', async () => {
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ alerts: [alert(), alert({ id: 'f1', key: 'backup.run', level: 'fail', to: ['admin'] })] }) }) });
    expect(txt('#os-al-n')).toBe('2건');
    expect($('#os-al-n')!.className).toContain('b-danger');
    expect([...document.querySelectorAll('#os-alerts thead th')].map((t) => t.textContent)).toEqual(['수준', '항목', '무엇이 · 무엇을 할지', '처음 발생', '마지막 확인', '받는 사람', '조치']);
    const rows = cellRows('#os-alerts');
    expect(rows[0]!.slice(0, 6)).toEqual(['주의', 'disk.data', alert().what, '11-25 09:05', '11-25 14:35', 'Admin · 기관 담당자']);
    expect(rows[1]!.slice(0, 2)).toEqual(['장애', 'backup.run']);
    expect(document.querySelector('#os-alerts tbody tr .badge')!.className).toContain('b-warning');
    const b = within($('#os-alerts')!).getAllByRole('button', { name: '확인' })[0]!;
    expect(b.title).toBe(OPS_TEXT.ackTip);
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ alerts: [alert()] }) }) });
    expect($('#os-al-n')!.className).toContain('b-warning');
  });

  it('[BH-ops-status-018][BH-ops-status-019] [확인] → 확인 창 → If-Match(rev)로 확인 · ‘{이름} · HH:MM 확인함’(툴팁) · 토스트', async () => {
    const s = await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ alerts: [alert()] }) }) });
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    const dlg = await screen.findByRole('dialog', { name: '알림 확인' });
    expect([...dlg.querySelectorAll('.m-body p')].map((p) => p.textContent).join(' ')).toBe(OPS_TEXT.ackBody(alert().what));
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    expect(await screen.findByText(OPS_TEXT.ackDone)).toBeTruthy();
    expect(s.acks).toEqual([{ id: AID, method: 'POST', ifMatch: '3' }]);
    await waitFor(() => expect(cellRows('#os-alerts')[0]![6]).toBe('시험 Admin · 15:02 확인함'));
    expect($('#os-alerts .acked')!.title).toBe(OPS_TEXT.ackedTip);
    expect(within($('#os-alerts')!).queryByRole('button', { name: '확인' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('[BH-ops-status-019] 서버가 이미 확인한 알림은 버튼 대신 ‘{이름} · HH:MM 확인함’(다시 열어도 유지)', async () => {
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ alerts: [alert({ ack: { byId: null, byName: '지운 계정', at: '2026-11-25T01:09:00Z' } })] }) }) });
    expect(cellRows('#os-alerts')[0]![6]).toBe('지운 계정 · 10:09 확인함');
  });

  it('[BH-ops-status-020] 취소 · Esc — 요청 없이 그대로', async () => {
    const s = await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ alerts: [alert()] }) }) });
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(s.acks).toHaveLength(0);
    expect(within($('#os-alerts')!).getByRole('button', { name: '확인' })).toBeTruthy();
  });

  it('[BH-ops-status-019] 409(그 사이 바뀜 · 이미 확인 · 해결됨) — 문구 알림 후 상태를 다시 받는다', async () => {
    let n = 0;
    const s = await open(meOf('tadm'), {
      status: () => ({ status: 200, body: status({ alerts: n++ ? [alert({ ack: { byId: 'x', byName: '다른 Admin', at: '2026-11-25T06:00:00Z' }, rev: 4 })] : [alert()] }) }),
      ack: () => ({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '다른 사람이 먼저 바꿨습니다. 새로 고친 뒤 다시 하세요' } }),
    });
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '확인' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/\S/);
    await waitFor(() => expect(cellRows('#os-alerts')[0]![6]).toBe('다른 Admin · 15:00 확인함'));
    expect(s.gets.length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(OPS_TEXT.ackDone)).toBeNull();
  });

  // F-1823 — 계약 opsAckAlert 409 CONFLICT_STATE detail.reason acked · resolved(rules opsAckGate): 서버 문구 그대로 알리고 다시 받은 상태로 표가 바뀐다
  const STATE_MSG = '알림 확인하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요';
  it('[F-1823][BH-ops-status-019] 409 CONFLICT_STATE(acked — 이미 확인됨) — 서버 문구 알림 · 재조회로 ‘{이름} · HH:MM 확인함’', async () => {
    let n = 0;
    const s = await open(meOf('tadm'), {
      status: () => ({ status: 200, body: status({ alerts: n++ ? [alert({ ack: { byId: 'x', byName: '다른 Admin', at: '2026-11-25T06:00:00Z' }, rev: 4 })] : [alert()] }) }),
      ack: () => ({ status: 409, body: { code: 'CONFLICT_STATE', message: STATE_MSG, detail: { reason: 'acked' } } }),
    });
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '확인' }));
    expect(await screen.findByText(STATE_MSG)).toBeTruthy();
    await waitFor(() => expect(cellRows('#os-alerts')[0]![6]).toBe('다른 Admin · 15:00 확인함'));
    expect(within($('#os-alerts')!).queryByRole('button', { name: '확인' })).toBeNull();
    expect(s.gets).toHaveLength(2);
    expect(screen.queryByText(OPS_TEXT.ackDone)).toBeNull();
  });

  it('[F-1823][BH-ops-status-019] 409 CONFLICT_STATE(resolved — 이미 해결됨) — 서버 문구 알림 · 재조회로 열린 알림에서 빠지고 ‘없음’', async () => {
    let n = 0;
    const s = await open(meOf('tadm'), {
      status: () => ({ status: 200, body: status({ alerts: n++ ? [] : [alert()] }) }),
      ack: () => ({ status: 409, body: { code: 'CONFLICT_STATE', message: STATE_MSG, detail: { reason: 'resolved' } } }),
    });
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '확인' }));
    expect(await screen.findByText(STATE_MSG)).toBeTruthy();
    await waitFor(() => expect(txt('#os-al-n')).toBe('없음'));
    expect(txt('#os-alerts .empty b')).toBe('열린 알림이 없습니다');
    expect(document.querySelectorAll('#os-alerts button')).toHaveLength(0);
    expect(s.gets).toHaveLength(2);
  });

  it('[F-1820][BH-ops-status-019] [확인]이 403(권한이 그 사이 바뀜)이면 need=Admin · what=시스템 상태의 403 화면으로', async () => {
    const s = await open(meOf('tadm'), {
      status: () => ({ status: 200, body: status({ alerts: [alert()] }) }),
      ack: () => ({ status: 403, body: { code: 'FORBIDDEN', message: '권한이 없습니다', detail: { reason: 'no_perm' } } }),
    });
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '확인' }));
    await waitFor(() => expect(location()).toBe(forbiddenPath('Admin', '시스템 상태')));
    expect(s.acks).toHaveLength(1);
  });

  it('[TP6401-03][BH-ops-status-019] 조회 진행 중 [확인] — 확인 성공 뒤 늦게 온 옛 rev 응답이 ‘확인함’을 [확인] 버튼으로 되돌리지 않는다', async () => {
    let n = 0;
    let release: (r: Reply) => void = () => undefined;
    const s = await open(meOf('tadm'), {
      status: () => (n++ ? new Promise<Reply>((res) => (release = res)) : { status: 200, body: status({ alerts: [alert()] }) }),
    });
    // 조회 시작(응답 지연) — 그 사이 확인 제출
    fireEvent.click(screen.getByRole('button', { name: '새로 고침' }));
    await waitFor(() => expect(s.gets).toHaveLength(2));
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '알림 확인' })).getByRole('button', { name: '확인' }));
    expect(await screen.findByText(OPS_TEXT.ackDone)).toBeTruthy();
    await waitFor(() => expect(cellRows('#os-alerts')[0]![6]).toBe('시험 Admin · 15:02 확인함'));
    // 확인 전에 읽은 옛 응답(rev 3 · 미확인)이 이제 도착
    release({ status: 200, body: status({ alerts: [alert()] }) });
    await waitFor(() => expect($('#os-refresh')!.hasAttribute('disabled')).toBe(false));
    expect(cellRows('#os-alerts')[0]![6]).toBe('시험 Admin · 15:02 확인함');
    expect(within($('#os-alerts')!).queryByRole('button', { name: '확인' })).toBeNull();
    expect(s.acks).toHaveLength(1);
  });

  it('[TP6401-RR1-01][BH-ops-status-019] 옛 GET이 rev 3과 비교한 뒤 · 캐시에 저장하기 전에 확인 POST(rev 4)가 저장돼도 ‘확인함’이 남는다', async () => {
    let n = 0;
    let releaseGet: (r: Reply) => void = () => undefined;
    let releasePost: (r: Reply) => void = () => undefined;
    const s = await open(meOf('tadm'), {
      status: () => (n++ ? new Promise<Reply>((res) => (releaseGet = res)) : { status: 200, body: status({ alerts: [alert()] }) }),
      ack: () => new Promise<Reply>((res) => (releasePost = res)),
    });
    fireEvent.click(screen.getByRole('button', { name: '새로 고침' }));
    await waitFor(() => expect(s.gets).toHaveLength(2));
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '알림 확인' })).getByRole('button', { name: '확인' }));
    await waitFor(() => expect(s.acks).toHaveLength(1));
    // 같은 틱에 GET(옛 rev 3) 먼저 · POST(rev 4) 다음으로 풀린다 — GET 비교(캐시 rev 3) → POST 저장(rev 4) → GET 저장 순서
    releaseGet({ status: 200, body: status({ alerts: [alert()] }) });
    releasePost({ status: 200, body: alert({ ack: { byId: 'u', byName: '시험 Admin', at: '2026-11-25T06:02:00Z' }, rev: 4 }) });
    expect(await screen.findByText(OPS_TEXT.ackDone)).toBeTruthy();
    await waitFor(() => expect($('#os-refresh')!.hasAttribute('disabled')).toBe(false));
    expect(cellRows('#os-alerts')[0]![6]).toBe('시험 Admin · 15:02 확인함');
    expect(within($('#os-alerts')!).queryByRole('button', { name: '확인' })).toBeNull();
  });

  it('[TP6401-03] 서버가 더 새 rev를 주면 그 값을 따른다(해결 · 다른 사람 확인 등 — 내 확인 표시가 옛 값을 막지 않음)', async () => {
    let n = 0;
    await open(meOf('tadm'), {
      status: () => ({ status: 200, body: status({ alerts: [n++ ? alert({ ack: { byId: 'x', byName: '다른 Admin', at: '2026-11-25T06:00:00Z' }, rev: 9 }) : alert()] }) }),
    });
    fireEvent.click(within($('#os-alerts')!).getByRole('button', { name: '확인' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '알림 확인' })).getByRole('button', { name: '확인' }));
    await waitFor(() => expect(cellRows('#os-alerts')[0]![6]).toBe('시험 Admin · 15:02 확인함'));
    fireEvent.click(screen.getByRole('button', { name: '새로 고침' }));
    await waitFor(() => expect(cellRows('#os-alerts')[0]![6]).toBe('다른 Admin · 15:00 확인함'));
  });
});

describe('카드', () => {
  it('[BH-ops-status-022] 카드 머리 — ‘마지막 확인 {시각}’ · 오래됨 · 측정 안 됨 · 읽기 실패 배지(툴팁)', async () => {
    await open(meOf('tadm'), {
      status: () => ({
        status: 200,
        body: status({ disk: null, queue: null, cards: cards({ svc: { at: '2026-11-25T04:02:00Z', fresh: 'stale' }, disk: { at: null, fresh: 'none' }, queue: { at: T, fresh: 'error' } }) }),
      }),
    });
    expect(txt('#os-bk-m')).toBe('마지막 확인 11-25 14:35');
    expect(metaParts('#os-svc-m').slice(0, 2)).toEqual(['오래됨', '마지막 확인 11-25 13:02']);
    expect($('#os-svc-m .badge')!.title).toBe('마지막 확인이 15분보다 오래됨 — 확인 작업이 멈췄을 수 있음');
    expect(txt('#os-disk-m')).toBe('측정 안 됨');
    expect($('#os-disk-m .badge')!.title).toBe('아직 한 번도 확인하지 못함');
    expect(metaParts('#os-job-m')).toEqual(['읽기 실패', '마지막 확인 11-25 14:35']);
    expect($('#os-job-m .badge')!.className).toContain('b-danger');
    expect($('#os-job-m .badge')!.title).toBe('확인 결과를 읽지 못함');
  });

  it('[TP6401-02][BH-ops-status-022] 작업 대기열 · 정기 작업 — 두 항목의 마지막 확인 · 신선도를 각각 표시', async () => {
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ cards: cards({ jobs: { at: '2026-11-25T04:02:00Z', fresh: 'stale' } }) }) }) });
    // 대기열(머리) — 최신
    expect(metaParts('#os-job-m')).toEqual(['마지막 확인 11-25 14:35']);
    expect($('#os-job-m .badge')).toBeNull();
    // 정기 작업(표 위) — 오래됨 · 자기 시각
    expect(txt('#os-jobs-h')).toContain('정기 작업');
    expect(metaParts('#os-jobs-m')).toEqual(['오래됨', '마지막 확인 11-25 13:02']);
    expect($('#os-jobs-m .badge')!.title).toBe('마지막 확인이 15분보다 오래됨 — 확인 작업이 멈췄을 수 있음');
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ cards: cards({ jobs: { at: T, fresh: 'error' } }) }) }) });
    expect(metaParts('#os-job-m')).toEqual(['마지막 확인 11-25 14:35']);
    expect(metaParts('#os-jobs-m')).toEqual(['읽기 실패', '마지막 확인 11-25 14:35']);
    expect($('#os-jobs-m .badge')!.className).toContain('b-danger');
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ cards: cards({ jobs: { at: null, fresh: 'none' } }) }) }) });
    expect(txt('#os-jobs-m')).toBe('측정 안 됨');
  });

  it('[BH-ops-status-023] 서비스 표 — 6칸 · 응답함/응답 없음/확인 안 됨 · 재시작 색(3번 초과 빨강 · 1~3 주황 · 0 흐림) · 머리 DB 연결 · 크기', async () => {
    const svc = status().services.map((r, i) => (i === 1 ? { ...r, level: 'fail' as const, restarts1h: 4, uptimeSec: 180 } : i === 2 ? { ...r, level: 'unk' as const, restarts1h: 2, uptimeSec: null } : r));
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ services: svc }) }) });
    expect([...document.querySelectorAll('#os-svc thead th')].map((t) => t.textContent)).toEqual(['컨테이너', '하는 일', '상태', '실행 시간', '1시간 내 재시작', '버전']);
    const rows = cellRows('#os-svc');
    expect(rows[0]).toEqual(['neodb-web', '사용자 입구 (HTTPS)', '응답함', '9일 4시간', '0번', '1.0.0-b20261125']);
    expect(rows[1]!.slice(2, 5)).toEqual(['응답 없음', '3분', '4번']);
    expect(rows[2]!.slice(2, 5)).toEqual(['확인 안 됨', '—', '2번']);
    expect(rows[5]!.slice(3)).toEqual(['23일 2시간', '0번', '16.4']);
    expect(document.querySelectorAll('#os-svc .os-n.f')).toHaveLength(1);
    expect(document.querySelectorAll('#os-svc .os-n.w')).toHaveLength(1);
    expect(metaParts('#os-svc-m')).toEqual(['마지막 확인 11-25 14:35', 'DB 연결 18 / 200', 'DB 크기 42.6 GB']);
  });

  it('[BH-ops-status-024][BH-ops-status-025] 백업 — 마지막 성공 · WAL · 복구 가능 시점(확인된 경우만) · 복구 시험 · 저장소 · 최근 실행 표', async () => {
    await open();
    const kv = [...document.querySelectorAll('#os-bk dt')].map((d) => [d.textContent, d.nextElementSibling?.textContent]);
    expect(kv).toEqual([
      ['마지막 성공', '11-25 02:10 (차등)'],
      ['WAL 보관', '마지막 보관 1분 전'],
      ['복구 가능 시점', '11-25 14:33 까지'],
      ['마지막 복구 시험', '11-24 03:00 복구 시험 통과'],
      ['백업 저장소', '1.2 TB 남음 (61%)'],
    ]);
    expect($('#os-bk dt .dotted')!.title).toBe(OPS_TEXT.recoverTip);
    expect([...document.querySelectorAll('#os-bk-runs thead th')].map((t) => t.textContent)).toEqual(['최근 실행', '종류', '결과', '걸린 시간', '크기']);
    expect(cellRows('#os-bk-runs')).toEqual([
      ['11-25 02:10', '차등', '성공', '14분', '3.1 GB'],
      ['11-23 02:10', '전체', '성공', '1시간 52분', '41.8 GB'],
      ['11-22 02:10', '차등', '실패', '2분', '—'],
    ]);
  });

  it('[BH-ops-status-024] 복구점이 확인되지 않으면(WAL 장애 등) ‘확인 안 됨’ + 이유 툴팁 · WAL 확인 안 됨', async () => {
    const b = { ...status().backup, walLevel: 'unk' as const, walLastAt: null, recoverPoint: null, recoverWhy: 'wal-unk' as const, restoreTestAt: null, repoFreeBytes: null, repoFreePct: null };
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ backup: b }) }) });
    const dd = (label: string) => [...document.querySelectorAll('#os-bk dt')].find((d) => d.textContent === label)!.nextElementSibling as HTMLElement;
    expect(dd('WAL 보관').textContent).toBe('확인 안 됨');
    expect(dd('복구 가능 시점').textContent).toBe('확인 안 됨');
    expect(dd('복구 가능 시점').querySelector<HTMLElement>('.muted')!.title).toBe('WAL 보관 상태를 확인하지 못해 복구 가능 시점을 확인할 수 없습니다.');
    expect(dd('마지막 복구 시험').textContent).toBe('확인 안 됨');
    expect(dd('백업 저장소').textContent).toBe('확인 안 됨');
  });

  it('[BH-ops-status-026][BH-ops-status-027] 저장 공간 — 막대(70 주황 · 80 빨강) · ‘N% · 사용 / 전체’ · 안내, 없으면 1시간 안내', async () => {
    const d = status().disk!.map((x) => (x.key === 'data' ? { ...x, pct: 83 } : x.key === 'log' ? { ...x, pct: 71 } : x));
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ disk: d }) }) });
    const meters = [...document.querySelectorAll('#os-disk .os-meter')];
    expect(meters.map((m) => m.querySelector('span')?.textContent)).toEqual(['데이터 (DB · 파일)', 'WAL 보관 대기', '로그']);
    expect(meters.map((m) => m.querySelector('.n')?.textContent)).toEqual(['83% · 1.84 / 4.0 TB', '3% · 12 / 400 GB', '71% · 42 / 200 GB']);
    expect(meters.map((m) => m.querySelector('.progress > i')?.className)).toEqual(['f', '', 'w']);
    expect(meters[0]!.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('83');
    expect(txt('#os-disk .caption')).toBe(OPS_TEXT.diskNote);
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ disk: null, cards: cards({ disk: { at: null, fresh: 'none' } }) }) }) });
    expect(txt('#os-disk')).toBe(OPS_TEXT.diskMissing);
    expect(txt('#os-disk-m')).toBe('측정 안 됨');
  });

  it('[BH-ops-status-028][BH-ops-status-029][BH-ops-status-030] 대기열 · 정기 작업 표, 대기열을 못 읽으면 안내', async () => {
    const jobs = status().jobs.map((j, i) => (i === 4 ? { ...j, level: 'warn' as const, note: '1건 다시 시도' } : i === 5 ? { ...j, level: 'unk' as const, at: null } : j));
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ queue: { wait: 38, run: 2, fail24: 6 }, jobs }) }) });
    const kv = [...document.querySelectorAll('#os-q dt')].map((d) => [d.textContent, d.nextElementSibling?.textContent]);
    expect(kv).toEqual([
      ['대기 · 실행 중', '38건 · 2건'],
      ['24시간 실패', '6건'],
    ]);
    expect($('#os-q .badge')!.className).toContain('b-danger');
    expect([...document.querySelectorAll('#os-jobs thead th')].map((t) => t.textContent)).toEqual(['정기 작업', '주기', '마지막 결과']);
    const rows = cellRows('#os-jobs');
    expect(rows[0]).toEqual(['백업 (전체 · 차등)', '매일 02:10', '11-25 14:35']);
    expect(rows[4]).toEqual(['업로드 보존 기한 정리', '매일 03:30', '11-25 14:35 · 1건 다시 시도']);
    expect(rows[5]![2]).toBe('—');
    expect(dotOf(document.querySelectorAll('#os-jobs tbody tr')[4]!)).toBe('warn');
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ queue: { wait: 1, run: 0, fail24: 2 } }) }) });
    expect($('#os-q .badge')!.className).toContain('b-warning');
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ queue: { wait: 1, run: 0, fail24: 0 } }) }) });
    expect($('#os-q .badge')).toBeNull();
    expect([...document.querySelectorAll('#os-q dd')][1]!.textContent).toBe('0건');
    cleanup();
    await open(meOf('tadm'), { status: () => ({ status: 200, body: status({ queue: null, cards: cards({ queue: { at: null, fresh: 'none' } }) }) }) });
    expect(txt('#os-q')).toBe(OPS_TEXT.queueMissing);
    expect(txt('#os-job-m')).toBe('측정 안 됨');
  });

  it('[BH-ops-status-031] 인증서 · 시각 · 버전 · 설치 묶음(툴팁)', async () => {
    await open();
    const kv = [...document.querySelectorAll('#os-etc dt')].map((d) => [d.textContent, d.nextElementSibling?.textContent]);
    expect(kv).toEqual([
      ['HTTPS 인증서', '2027-08-31 (279일 남음)'],
      ['서버 시각', '차이 0.2초 (호스트 NTP 동기화됨)'],
      ['버전', '1.0.0-b20261125 · 모든 서비스 같음'],
      ['설치 묶음', 'neodb-bundle-1.0.0-b20261125 · 서명 확인됨'],
    ]);
    const tips = [...document.querySelectorAll<HTMLElement>('#os-etc dt .dotted')].map((d) => d.title);
    expect(tips).toEqual([OPS_TEXT.certTip, OPS_TEXT.ntpTip]);
  });
});
