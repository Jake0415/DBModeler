// S-12 사업 종료 → 인계 → 일괄 중지(T-P4-108, 역할 시나리오 QA) — tadm(Admin) · tmod(외주 모델러, 사업 PJ-01 ‘통합ERP 고도화 2단계’).
// 정의: docs/impl/01-task-list.md S-12 — 사업 종료 → 인계(진행 중 신청 · 업무 영역 담당 · 엑셀 묶음) → 일괄 중지.
// 기대 근거(목업 = 사양): settings.html 783 ~ 810줄 openPjEnd(창 문구 · 인수자 · 일괄 중지 · 감사 ‘사업 종료 — 계정 일괄 중지’ · 인수자 알림 ‘인계 — 사업명’ · 알림 문구),
//   org.openapi.json orgGetProjectClosePlan · orgCloseProject(users + settings — Admin만), S-13(중지 → 열린 세션 401 SESSION_REVOKED · 로그인 AUTH_ACCOUNT_STOPPED · collab 4401).
// - 결재 이력의 인계 기록(D-135 ③): 목업 이력 act ‘인계’ = 계약 act handover(T-P4-201/202 · 0038) + 사유
//   ‘인계 — 원래 신청자 이름(id) → 인수자 이름(id) · 사업 종료 사업명 · 종료 사유’로 남긴다(org.service.ts closeTx 주석) — 지금 main의 모양 그대로 단언한다.
// - 준비(시스템 · 영역 담당 · 진행 중 신청)는 API, 엑셀 묶음은 tmod가 화면(엑셀 가져오기 › 올리기)으로 만든다. 종료 · 인계 · 확인은 화면 조작 + API · 감사 · 알림.
// - 차례로 이어지는 흐름이라 serial. collab은 이 파일이 빈 포트로 띄운다(collab-server.ts startCollab — 시작 DB 복원 뒤).
//   끄기는 별도 afterAll이 아니라 DB 복원 훅의 관문(beforeRestore)으로 — 소켓을 닫고 collab 프로세스가 끝난 것을 확인한 뒤에만 DB를 되돌린다
//   (collab-server.ts stopCollab 주석의 순서 · TP4108-04). 확인하지 못하면 DB를 되돌리지 않고 종료 정리를 실패시킨다.
// - 중지 대상 = 시드에서 사업 PJ-01에 연결된 외부 계정(packages/domain test-accounts.ts — tmod · texp, kind out · project PJ-01).
//   종료 창 · 종료 응답과 대조하고, 두 계정의 저장된 상태(stopped)를 따로 읽는다(TP4108-06).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page, type Response } from '@playwright/test';
import { apiLogin, ok } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, startCollab, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { expectApiError, loginWith, openAs, shot, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

let closing = false;
/** DB 복원 전 관문 — 공동 편집 소켓을 닫고 collab 프로세스가 끝난 것을 확인한다. 못 하면 던진다(DB를 되돌리지 않음) */
async function stopCollabBeforeRestore(): Promise<void> {
  closing = true;
  if (ws) {
    ws.destroy();
    const sock = ws.socket;
    await waitUntil(() => sock.webSocket === null || sock.webSocket.readyState === 3, 15_000, '공동 편집 소켓 닫힘');
    ws = null;
  }
  // 띄운 즉시 등록한 핸들(spawned)로 확인한다 — startCollab이 준비 실패 · 내부 종료 확인 실패로 던져 collab이 null이어도 프로세스를 놓치지 않는다(TP4108-R03)
  const h = spawned ?? collab;
  if (h) {
    await stopCollab(h); // 끝나지 않으면 던진다(이미 끝났으면 비밀 파일만 지운다)
    if (h.proc.pid !== undefined && h.proc.exitCode === null && h.proc.signalCode === null) throw new Error(`collab(pid ${h.proc.pid})이 아직 살아 있습니다`);
    spawned = null;
    collab = null;
  }
}
/** startCollab이 자식 프로세스를 띄운 즉시 받은 핸들 — 준비 전 · 시작 실패여도 복원 관문이 이것으로 종료를 확인한다 */
let spawned: CollabHandle | null = null;
resetScenarioBeforeAll({ beforeRestore: stopCollabBeforeRestore });

const PJ = { id: 'PJ-01', name: '통합ERP 고도화 2단계' };
/** 시드 기준 사업 PJ-01의 외부 계정 = 일괄 중지 대상(test-accounts.ts) */
const STOP_IDS = ['texp', 'tmod'];
const WHY = 'S-12 1단계 검수 완료';
const AREA_NAME = 'S12 인사급여';
const REVOKED_BANNER = '계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.';

type PersonRef = { id: string; name: string };
type Plan = { project: { id: string; name: string; rev: number }; stop: PersonRef[]; inner: PersonRef[]; docs: Array<{ id: string; title: string; req: string }>; areas: Array<{ id: string; name: string; owner: string }>; batches: Array<{ id: string; file: string; by: string }>; heirs: PersonRef[] };
type CloseResult = { project: { endedAt: string | null }; stopped: string[]; unlinked: string[]; docs: number; areas: number; batches: number; heir: string | null };
type Hist = { act: string; label: string; who: string; why: string };

let adm: APIRequestContext;
let A: Page; // tadm
let M: Page; // tmod(열린 세션 — 일괄 중지로 끝나야 함)
let collab: CollabHandle | null = null;
let ws: CollabClient | null = null;
let areaId = '';
let areaVer = 1;
let docId = '';
let batchId = '';
let plan: Plan;
let closed: CloseResult;

const toast = (p: Page, text: string | RegExp) => p.locator('.toast', { hasText: text });
const isRes = (path: string, method: string) => (r: Response) => new URL(r.url()).pathname === path && r.request().method() === method;

test.beforeAll('시스템 ERP · tmod 담당 영역(API) · collab · tadm · tmod 로그인 화면', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  adm = await apiLogin(baseURL!, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'PostgreSQL', dbmsVersion: '16', schema: 'erp' } });
    expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
  }
  const a = await adm.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: AREA_NAME, description: '', owner: 'tmod' } });
  expect(a.status(), `영역 — ${await a.text()}`).toBe(201);
  const area = (await a.json()) as { id: string; owner?: string | null; version?: { ver: number } };
  areaId = area.id;
  areaVer = area.version?.ver ?? 1;
  if (closing) throw new Error('종료 정리가 시작돼 collab을 띄우지 않습니다');
  collab = await startCollab(undefined, (h) => (spawned = h));
  if (closing) {
    await stopCollab(collab);
    collab = null;
    throw new Error('종료 정리가 시작돼 띄운 collab을 바로 껐습니다');
  }
  A = await openAs(browser, baseURL, 'tadm');
  M = await openAs(browser, baseURL, 'tmod');
});
test.afterAll(async () => {
  // collab · 소켓은 DB 복원 훅의 관문(stopCollabBeforeRestore)에서 이미 끝났다 — 여기서는 화면 · API 연결만
  await adm?.dispose().catch(() => undefined);
  for (const p of [A, M]) await p?.context().close().catch(() => undefined);
});

test('[S-12] ① 준비 — tmod: 진행 중 신청 1건(API) · 엑셀 묶음(화면 올리기) · 담당 영역 문서 공동 편집 접속', async ({ baseURL }) => {
  // 진행 중 사전 신청(DA 단계에 머묾)
  const mod = await apiLogin(baseURL!, 'tmod');
  try {
    const r = await mod.post('/api/v1/approvals', {
      headers: { 'Idempotency-Key': randomUUID() },
      data: { type: 'dict', basket: `S12-${randomUUID()}`, title: 'S-12 인계 신청', why: 'S-12 사업 종료 인계', items: [{ key: 'k1', kind: 'word', op: 'add', name: 'S12인계단어', abbr: 'SXII' }] },
    });
    expect(r.status(), `신청 — ${await r.text()}`).toBeLessThan(300);
    docId = ((await r.json()) as { id: string }).id;
  } finally {
    await mod.dispose();
  }
  // 엑셀 묶음 — 화면에서 단어 파일 올리기(검증 worker 없이 ‘읽는 중’에 머무는 끝나지 않은 묶음)
  await M.goto('/excel-import?kind=' + encodeURIComponent('단어'));
  await expect(M.locator('#next')).toHaveText('파일 올리기');
  const csv = Buffer.from('﻿' + [['단어명', '영문약어명', '영문명', '설명'], ['S12묶음단어', 'SXIIB', 'S12 Batch', '']].map((x) => x.join(',')).join('\r\n'), 'utf8');
  await M.locator('#file-in').setInputFiles({ name: 's12-단어.csv', mimeType: 'text/csv', buffer: csv });
  await expect(M.locator('#filecard')).toBeVisible();
  const [up] = await Promise.all([M.waitForResponse(isRes('/api/v1/dict-batches', 'POST')), M.locator('#next').click()]);
  expect(up.status(), await up.text()).toBe(202);
  batchId = ((await up.json()) as { id: string }).id;
  // 담당 영역 문서에 공동 편집 접속(일괄 중지 뒤 끊겨야 함)
    ws = await CollabClient.open({ url: collab!.url, name: `model:${areaId}:${areaVer}`, sid: await sidOf(M.context()) });
  expect(ws.synced, 'tmod 공동 편집 접속').toBe(true);
  expect((await M.request.get('/api/v1/auth/me')).status()).toBe(200);
});

test('[S-12] ② 권한 — 사업 종료는 Admin만: 기관 담당자 town · 외주 모델러 tmod는 종료 창 · 종료 API 403', async ({ baseURL }) => {
  for (const id of ['town', 'tmod'] as const) {
    const c = await apiLogin(baseURL!, id);
    try {
      expect((await c.get(`/api/v1/projects/${PJ.id}/close-plan`)).status(), `${id} 종료 창`).toBe(403);
      const r = await c.post(`/api/v1/projects/${PJ.id}/close`, { headers: { 'if-match': '1', 'idempotency-key': randomUUID() }, data: { pick: ['tmod'], heir: 'tmodin', why: '권한 없음 시험' } });
      expect(r.status(), `${id} 종료 — ${await r.text()}`).toBe(403);
    } finally {
      await c.dispose();
    }
  }
  expect((await ok<{ status: string }>(await adm.get('/api/v1/users/tmod'), 'tmod')).status, '거부 뒤 그대로').toBe('active');
});

test('[S-12] ③ tadm: 사업 종료 창 — 중지할 외부 계정 · 인계할 일(신청 · 업무 영역 · 엑셀 묶음) · 인수자 → 인계하고 계정 일괄 중지', async () => {
  for (const id of STOP_IDS) expect((await ok<{ status: string }>(await adm.get(`/api/v1/users/${id}`), id)).status, `${id} 종료 전 사용 중`).toBe('active');
  plan = await ok<Plan>(await adm.get(`/api/v1/projects/${PJ.id}/close-plan`), '종료 창');
  expect(plan.stop.map((u) => u.id).sort(), '중지할 외부 계정 = 시드의 PJ-01 외부 계정 tmod · texp').toEqual(STOP_IDS);
  expect(plan.docs.map((d) => d.id)).toEqual([docId]);
  expect(plan.areas).toEqual([{ id: areaId, name: AREA_NAME, owner: 'tmod' }]);
  expect(plan.batches.map((b) => b.id)).toEqual([batchId]);
  expect(plan.heirs.map((h) => h.id), '인수자 후보 = 내부 모델러').toContain('tmodin');
  await A.goto('/settings#org');
  await A.waitForLoadState('networkidle');
  await A.locator('#pj-box tbody tr').filter({ hasText: PJ.name }).getByRole('button', { name: '사업 종료…' }).click();
  const dlg = A.getByRole('dialog', { name: `사업 종료 — ${PJ.name}` });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText(`중지할 외부 계정 ${plan.stop.length}명`);
  await expect(dlg.getByRole('checkbox', { name: /시험 모델러\(외주\)/ })).toBeChecked();
  await expect(dlg.getByRole('checkbox', { name: /시험 기한 만료/ })).toBeChecked();
  await expect(dlg).toContainText(`진행 중 신청 1건 — ${docId}`);
  await expect(dlg).toContainText(`업무 영역 담당 1곳 — ${AREA_NAME}`);
  await expect(dlg).toContainText('엑셀 묶음 1개');
  await expect(dlg).toContainText('진행 중 신청은 인수자에게 넘어갑니다(이력에 인계 · 원래 신청자 보존)');
  await dlg.getByLabel('인수자').selectOption('tmodin');
  const why = dlg.getByLabel(/종료 사유/);
  await expect(why).toHaveValue(`${PJ.name} 종료`);
  await why.fill(WHY);
  await shot(A, 's12-3-tadm-close-dialog');
  const [res] = await Promise.all([A.waitForResponse(isRes(`/api/v1/projects/${PJ.id}/close`, 'POST')), dlg.getByRole('button', { name: '인계하고 계정 일괄 중지' }).click()]);
  expect(res.status(), await res.text()).toBe(200);
  closed = (await res.json()) as CloseResult;
  await expect(toast(A, `${PJ.name}: 계정 ${plan.stop.length}명을 중지했습니다 · 인계 3건 · 감사 로그에 기록`)).toBeVisible();
  await expect(dlg).toBeHidden();
  await shot(A, 's12-3-tadm-closed');
  expect(closed.stopped.sort(), '중지 응답 = tmod · texp').toEqual(STOP_IDS);
  // 저장된 중지 상태 — 계정마다 다시 읽는다(응답만 맞고 저장이 빠지지 않았는지)
  for (const id of STOP_IDS) expect((await ok<{ status: string }>(await adm.get(`/api/v1/users/${id}`), id)).status, `${id} 저장된 상태`).toBe('stopped');
  expect({ docs: closed.docs, areas: closed.areas, batches: closed.batches, heir: closed.heir }).toEqual({ docs: 1, areas: 1, batches: 1, heir: 'tmodin' });
  expect(closed.project.endedAt, '사업 끝남').toBeTruthy();
});

test('[S-12] ④ 인계 — 신청은 인수자 것 · 결재 이력에 인계 기록 · 업무 영역 담당 = 인수자 · 인수자 알림 · 감사', async ({ browser, baseURL }) => {
  const heir = await apiLogin(baseURL!, 'tmodin');
  try {
    const d = await ok<{ req: string; step: string; history: Hist[] }>(await heir.get(`/api/v1/approvals/${docId}`), '인계된 신청');
    expect(d.req, '신청자 = 인수자').toBe('tmodin');
    const h = d.history.find((x) => x.why.startsWith('인계 — '));
    expect(h, `이력에 인계 기록 — ${JSON.stringify(d.history.map((x) => [x.act, x.why]))}`).toBeTruthy();
    // D-135 ③ — 사유(원래 신청자 · 인수자 · 사업 · 종료 사유)
    // 전용 act 인계(handover) — domain APPR_NOTE_ACTS · apprActLabel ‘인계’(0038 · T-P4-202), 목업 settings.html 805줄 addHist act ‘인계’
    expect(h!.act).toBe('handover');
    expect(h!.who).toBe('tadm');
    expect(h!.why).toBe(`인계 — 원래 신청자 시험 모델러(외주)(tmod) → 인수자 시험 모델러(내부)(tmodin) · 사업 종료 ${PJ.name} · ${WHY}`);
    // 인수자 알림(목업 pushNotif — ‘인계 — 사업명’ · ‘신청 1건 · 업무 영역 1곳 · 엑셀 묶음 1개를 넘겨받았습니다’)
    const n = JSON.stringify(await ok<unknown>(await heir.get('/api/v1/notifications?limit=100'), '알림'));
    expect(n).toContain(`인계 — ${PJ.name}`);
    expect(n).toContain('신청 1건 · 업무 영역 1곳 · 엑셀 묶음 1개를 넘겨받았습니다');
    // 엑셀 묶음 인계 — tmod가 올린 묶음이 인수자의 ‘내 묶음’ 목록(who=me = 올린 사람이 나)에 있고 주인이 인수자(TP4108-05)
    const mine = await ok<{ items: Array<{ id: string; by: string }> }>(await heir.get('/api/v1/dict-batches?who=me&limit=100'), '인수자 내 묶음');
    expect(mine.items.find((b) => b.id === batchId), `인수자 내 묶음에 ${batchId}`).toMatchObject({ id: batchId, by: 'tmodin' });
  } finally {
    await heir.dispose();
  }
  // 인수자 화면 — 결재함 › 내 신청에서 그 문서 · 이력에 인계 기록이 보인다
  const H = await openAs(browser, baseURL, 'tmodin');
  try {
    await H.goto(`/approvals?box=mine&doc=${docId}`);
    await H.waitForLoadState('networkidle');
    await expect(H.getByRole('heading', { level: 2, name: 'S-12 인계 신청' })).toBeVisible();
    await H.getByRole('tab', { name: /처리 이력/ }).click();
    await expect(H.getByRole('tabpanel')).toContainText('인계 — 원래 신청자 시험 모델러(외주)(tmod) → 인수자 시험 모델러(내부)(tmodin)');
    await shot(H, 's12-4-tmodin-history');
  } finally {
    await H.context().close();
  }
  // 업무 영역 담당 = 인수자
  const area = await ok<{ owner: string | null }>(await adm.get(`/api/v1/areas/${areaId}`), '영역');
  expect(area.owner, '업무 영역 담당 인계').toBe('tmodin');
  // 감사 — 사업 종료 한 행(인계 수 · 인수자 · 사유) + 계정별 중지 행
  const ev = await ok<{ items: Array<{ act: string; target: string; why: string }> }>(await adm.get(`/api/v1/audit/events?q=${encodeURIComponent(PJ.name)}&limit=100`), '감사');
  const close = ev.items.find((x) => x.act === '사업 종료 — 계정 일괄 중지');
  expect(close, '감사 사업 종료').toBeTruthy();
  expect(close!.target).toBe(PJ.name);
  expect(close!.why).toContain('신청 1건 인계 · 영역 1 · 엑셀 1 → 시험 모델러(내부)');
  expect(close!.why).toContain(WHY);
  const stopEv = await ok<{ items: Array<{ act: string; target: string; why: string }> }>(await adm.get(`/api/v1/audit/events?q=${encodeURIComponent('tmod')}&limit=100`), '감사');
  expect(stopEv.items.some((x) => x.act === '계정 사용 중지' && x.target === '시험 모델러(외주) (tmod)' && x.why.includes(`사업 종료 — ${PJ.name}`)), '계정별 중지 감사').toBe(true);
});

test('[S-12] ⑤ 일괄 중지 — tmod: 열린 세션 401 · 화면은 로그인(안내) · 다시 로그인 거부 · 공동 편집 끊김 · 새 접속 거부', async () => {
  expect((await ok<{ status: string }>(await adm.get('/api/v1/users/tmod'), 'tmod')).status).toBe('stopped');
  // 공동 편집 — 열린 연결이 끊기고(4401 세션 회수), 같은 세션으로 다시 붙을 수 없다
  const sid = await sidOf(M.context());
  await waitUntil(() => ws!.closeReasons.some((r) => r !== ''), 30_000, 'tmod 공동 편집 끊김');
  expect(ws!.closeReasons.filter((r) => r !== '')[0], '끊긴 이유').toMatch(/session-revoked|account-stopped|session-invalid/);
    const again = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaId}:${areaVer}`, sid });
  expect(again.denied, '중지 계정의 새 접속 거부').not.toBeNull();
  // 열린 화면 세션 — API 401 SESSION_REVOKED, 새 화면은 로그인(revoked 안내)
  await expectApiError(await M.request.get('/api/v1/auth/me'), 401, 'SESSION_REVOKED');
  await M.goto('/approvals');
  await expect(M).toHaveURL(/\/login\?.*revoked=1/);
  await expect(M.locator('#lg-banner')).toHaveText(REVOKED_BANNER);
  // 다시 로그인 — 거부(이유 문구 · 401 AUTH_ACCOUNT_STOPPED)
  const res = await loginWith(M, 'tmod', testPassword());
  expect(res.status()).toBe(401);
  expect(((await res.json()) as { code: string }).code).toBe('AUTH_ACCOUNT_STOPPED');
  await expect(M.locator('#lg-err')).toHaveText('사용이 중지된 계정입니다. 관리자에게 문의하세요');
  await shot(M, 's12-5-tmod-stopped');
});

test('[S-12] ⑥ 끝난 사업 — 다시 종료 409 · 계정 양식의 사업에서 빠짐 · 사업 연결', async () => {
  const pj = await ok<{ items: Array<{ id: string; endedAt: string | null; rev: number }> }>(await adm.get('/api/v1/projects'), '사업');
  const p = pj.items.find((x) => x.id === PJ.id);
  expect(p?.endedAt, '사업 끝남 저장').toBeTruthy();
  const r = await adm.post(`/api/v1/projects/${PJ.id}/close`, { headers: { 'if-match': String(p!.rev), 'idempotency-key': randomUUID() }, data: { pick: ['tmod'], heir: null, why: '다시 종료' } });
  expect(r.status(), await r.text()).toBe(409);
  expect(await r.text()).toContain('project_ended');
  await A.goto('/settings#users');
  await A.waitForLoadState('networkidle');
  await A.getByRole('button', { name: '사용자 등록' }).click();
  await expect(A.getByLabel('사업').locator('option')).not.toContainText([PJ.name]);
});
