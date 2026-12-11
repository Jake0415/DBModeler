// S-24 후보 큐 → 공표(T-P3-205 · 206, 역할 시나리오): 모델러 후보 등록 → DA 결정(신청 전환 · 반려) → 결재 · 반영 → 공표(제정차수) → 변경 내역 · 사전 항목에 차수
// 계정: tmod(외주 모델러 — 가져오기 · 후보 등록) → tda(DA — 후보 결정 · 전환 신청 · 공표) → tmulti(다른 DA — 1단계 승인, 자기 승인을 피함) → town(최종 승인). 거부 관찰: tmod · tview(+ 공표는 town · tadm).
// 기대 근거: 목업 candidates.html 102(‘후보 처리는 DA만’) · dictionary.html 199 ~ 205 · 446 ~ 478(공표) · dict-history.html · 권한표 perms.ts cand.decide · dict.publish = da · D-109(전환은 cand.decide만).
// 데이터: 시스템 ERP 한 개만 tadm API(시드에 시스템이 없다), 나머지는 모두 화면(엑셀 가져오기 · 모델 사전 패널 · 후보 큐 · 바구니 · 결재함 · 공표 창). 그 밖의 API는 확인(GET) · 거부(403)에만.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type APIResponse, type Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from './collab-server';
import { approveInPanel, auditRows, collabEnvProblem, getDoc, openAs, openDoc, startFixedCollab, submitBasket } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
// afterAll은 등록 순서대로 — 서버를 끈 뒤 DB 복원
test.afterAll('worker · collab 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

const AREA = '에스이사영역';
const ENT = '에스이사원장';
const OK = { name: '에스이사채택', abbr: 'XSCA', eng: 'Scenario Accept' };
const NO = '에스이사기각';
const ATTR = `${OK.name}명칭`;
const REJECT_WHY = 'S-24 업무에서 쓰지 않는 말';
const PUB_WHY = 'S-24 정기 공표';
const IDS = ['tmod', 'tda', 'tmulti', 'town', 'tview', 'tadm'] as const;
type Id = (typeof IDS)[number];

interface Cand { id: string; rev: number; name: string; state: string }

test.describe.serial('S-24 후보 큐 → 공표(제정차수)', () => {
  test.setTimeout(180_000);
  const P = {} as Record<Id, Page>;
  let area = '';
  let docId = '';
  const cand: Record<string, Cand> = {};

  test.beforeAll('collab · worker · 로그인 · 시스템 ERP', async ({ browser, baseURL }) => {
    test.setTimeout(300_000);
    const problem = collabEnvProblem();
    expect(problem, problem ?? '').toBeNull();
    collab = await startFixedCollab();
    worker = await startImportWorker();
    for (const id of IDS) P[id] = await openAs(browser, baseURL, id);
    await P.tadm.goto('/');
    const s = await P.tadm.request.post('/api/v1/systems', { headers: { origin: baseURL!, 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(s.status(), `시스템 ERP — ${await s.text()}`).toBe(201);
  });
  test.afterAll(async () => {
    for (const p of Object.values(P)) await p.context().close().catch(() => undefined);
  });

  const go = async (p: Page, url: string) => {
    await p.goto(url);
    await p.waitForLoadState('networkidle');
  };
  const toast = (p: Page, t: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: t }).first();
  const foot = (p: Page) => p.locator('#cd-foot');
  const row = (p: Page, name: string) => p.locator('#crows tr[data-c]').filter({ has: p.locator('b').getByText(name, { exact: true }) });
  const chip = (p: Page, name: string) => p.getByRole('group', { name: '후보 상태' }).getByRole('button', { name: new RegExp(`^${name} \\d`) });
  const pubBtn = (p: Page) => p.locator('main').getByRole('button', { name: '공표', exact: true });
  const pubDlg = (p: Page) => p.getByRole('dialog', { name: /^제정 \d+차 공표$/ });
  const unpubLink = (p: Page) => p.locator('main').getByRole('link', { name: /^공표 \(/ });
  const getCand = async (id: string): Promise<Cand> => {
    const r = await P.tda.request.get(`/api/v1/candidates/${id}`);
    expect(r.status()).toBe(200);
    return (await r.json()) as Cand;
  };
  const round = async (): Promise<number> => ((await (await P.tda.request.get('/api/v1/publication-state')).json()) as { round: number }).round;
  const post = (p: Page, path: string, data: object, headers: Record<string, string> = {}): Promise<APIResponse> =>
    p.request.post(`/api/v1${path}`, { headers: { origin: new URL(p.url()).origin, 'idempotency-key': randomUUID(), ...headers }, data });
  async function expect403(r: APIResponse, what: string): Promise<void> {
    expect(r.status(), `${what} — ${await r.text()}`).toBe(403);
    expect(((await r.json()) as { code: string }).code, what).toMatch(/^FORBIDDEN/);
  }
  /** 종 알림 목록에 그 글이 있다 */
  async function expectNotice(p: Page, text: string | RegExp): Promise<void> {
    await go(p, '/candidates');
    await p.locator('#btn-bell').click();
    const pn = p.getByRole('dialog', { name: '알림', exact: true });
    await expect(pn.locator('.ni').filter({ hasText: text }).first()).toBeVisible();
    await p.keyboard.press('Escape');
  }

  test('[S-24] 1. tmod — 엑셀로 모델을 가져와 모델 화면 사전 패널에서 단어 후보 둘을 등록(발생 위치 포함)', async () => {
    const p = P.tmod;
    await p.goto(`/import-excel?system=ERP&name=${encodeURIComponent(AREA)}`);
    const buffer = await defXlsx([
      { table_name: 'S24_LEDG_M', table_logical_name: ENT, table_description: 'S-24 원장', column_name: 'S24_ACPT_NM', column_logical_name: ATTR, data_type: 'VARCHAR2', length: '20', pk_yn: 'Y', required: 'Y', description: 'S-24 속성' },
    ]);
    await p.locator('#xi-file').setInputFiles({ name: 's24.xlsx', mimeType: XLSX_MIME, buffer });
    await expect(p.locator('#xi-new')).toHaveValue(AREA);
    await p.locator('#xi-next').click();
    await expect(p.locator('#xi-next')).toHaveText('가져오기', { timeout: 60_000 });
    await expect(p.locator('#xi-next')).toBeEnabled();
    await p.locator('#xi-next').click();
    await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${AREA} v1 작업 중`, { timeout: 30_000 });
    area = new URL((await p.getByRole('link', { name: '모델 열기', exact: true }).getAttribute('href')) ?? '', p.url()).searchParams.get('area') ?? '';
    expect(area, '가져온 영역 id').not.toBe('');

    await go(p, `/model?area=${area}`);
    await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
    const n = p.locator('#cv [id^="n-"]').filter({ hasText: ENT }).first();
    await expect(n).toBeVisible({ timeout: 20_000 });
    await n.focus();
    await n.dispatchEvent('click');
    await expect(p.locator('#rp')).toBeVisible();
    if ((await p.locator('#tr-col').getAttribute('aria-expanded')) === 'false') await p.locator('#tr-exp').click();
    await p.locator('#lt-d').click();
    for (const name of [OK.name, NO]) {
      await p.locator('#dict-q').fill(name);
      await p.locator('#dict-cand').click();
      await expect(toast(p, `‘${name}’을 단어 후보로 등록했습니다 — 발생 위치 1곳 · DA가 후보 큐에서 처리합니다`)).toBeVisible();
    }
    const l = (await (await p.request.get('/api/v1/candidates')).json()) as { items: Cand[] };
    expect(l.items.map((c) => [c.name, c.state]).sort()).toEqual([[NO, 'open'], [OK.name, 'open']].sort());
    for (const c of l.items) cand[c.name] = c;
  });

  test('[S-24] 2. 거부 — tmod · tview는 후보를 결정할 수 없다(화면에 처리 단추 없음 + 안내 · 결정 API 넷 403 · 후보를 실은 신청 403) · tview는 등록도 403', async () => {
    const c = cand[OK.name]!;
    for (const id of ['tmod', 'tview'] as const) {
      const p = P[id];
      await go(p, `/candidates?c=${c.id}`);
      await expect(p.locator('#cd-name')).toHaveText(OK.name);
      await expect(foot(p)).toContainText('후보 처리는 DA만 할 수 있습니다');
      await expect(foot(p).getByRole('button')).toHaveCount(0);
      await expect(foot(p).getByRole('link')).toHaveCount(0);
      const h = { 'If-Match': String(c.rev) };
      await expect403(await post(p, `/candidates/${c.id}/reject`, { why: id }, h), `${id} 반려`);
      await expect403(await post(p, `/candidates/${c.id}/guide`, { itemId: 'W-C1259', msg: id }, h), `${id} 안내`);
      await expect403(await post(p, `/candidates/${c.id}/link`, { docId: 'REQ-2026-0001', itemKey: 'i1' }, h), `${id} 연결`);
      await expect403(await post(p, `/candidates/${c.id}/reopen`, {}, h), `${id} 다시 열기`);
      const items = [{ key: 'i1', kind: 'word', op: 'add', name: OK.name, abbr: OK.abbr, after: { eng: OK.eng } }];
      await expect403(await post(p, '/approvals', { type: 'dict', basket: `S24-${randomUUID()}`, title: 'S-24 거부', why: id, items, candLinks: [{ candId: c.id, itemKey: 'i1' }] }), `${id} 후보를 실은 신청`);
    }
    await expect403(await post(P.tview, '/candidates', { items: [{ kind: 'word', name: '에스이사조회', places: [] }] }), 'tview 후보 등록');
    expect(await getCand(c.id), '후보 그대로').toMatchObject({ state: 'open', rev: c.rev });
    const l = (await (await P.tda.request.get('/api/v1/approvals?box=all&limit=100')).json()) as { items: unknown[] };
    expect(l.items, '막힌 신청은 문서를 남기지 않음').toEqual([]);
  });

  test('[S-24] 3. tda — 후보 하나는 사유를 적어 반려 → 목록에서 빠지고 tmod에게 알림', async () => {
    const p = P.tda;
    await go(p, '/candidates');
    await expect(chip(p, '대기')).toHaveText('대기 2');
    await row(p, NO).click();
    await expect(p.locator('#cd-places tbody tr')).toHaveText([new RegExp(`${AREA} › ${ENT}.*${ATTR}`)]);
    await foot(p).getByRole('button', { name: '반려' }).click();
    await p.locator('#crej-why').fill(REJECT_WHY);
    await p.locator('#crej-go').click();
    await expect(toast(p, `${NO}: 반려 — 요청자 1명에게 알림`)).toBeVisible();
    await expect(row(p, NO)).toHaveCount(0);
    expect((await getCand(cand[NO]!.id)).state).toBe('rejected');
    await expectNotice(P.tmod, NO);
    const m = P.tmod;
    await go(m, `/candidates?c=${cand[NO]!.id}`);
    await expect(m.locator('#cd-body > .banner')).toContainText(REJECT_WHY);
    expect((await auditRows(p, NO)).some((e) => e.target.includes(NO) && e.why.includes(REJECT_WHY)), '감사 로그에 반려 사유').toBe(true);
  });

  test('[S-24] 4. tda — [단어 신청으로 전환] → 폼 확인 → 바구니 → 신청 201, 후보는 ‘신청 전환’ · 신청 번호', async () => {
    const p = P.tda;
    await go(p, `/candidates?c=${cand[OK.name]!.id}`);
    await foot(p).getByRole('link', { name: '단어 신청으로 전환' }).click();
    await expect(p.locator('#wd-name')).toHaveValue(OK.name);
    await expect(p.locator('#cand-band')).toContainText(`후보 ‘${OK.name}’을 단어 신청으로 전환 — 발생 위치 1곳`);
    const why = await p.locator('#rq-why').inputValue();
    expect(why).toBe(`후보 큐 1곳 발생 — ${OK.name}`);
    await p.locator('#wd-abbr').fill(OK.abbr);
    await p.locator('#wd-eng').fill(OK.eng);
    await p.locator('#wd-desc').fill('S-24 시나리오 단어');
    await p.locator('#add-word').click();
    await expect(p.locator('#q-body tr[data-key]')).toHaveCount(1);
    docId = await submitBasket(p, why);
    expect((await getCand(cand[OK.name]!.id)).state).toBe('converting');
    await go(p, '/candidates');
    await chip(p, '신청 전환').click();
    await expect(row(p, OK.name).getByRole('link', { name: docId })).toBeVisible();
    // 아직 사전에 없다 · 공표 대상도 없다
    await go(p, '/dict-history');
    await expect(unpubLink(p)).toHaveText('공표 (미공표 0건)');
  });

  test('[S-24] 5. 결재 — tmulti(DA) 승인 → town 최종 승인 → 사전 반영, 후보는 ‘등록 완료’ · 모델러에게 보이는 항목은 아직 미공표', async () => {
    const line: string[] = [];
    for (let i = 0; i < 3; i++) {
      const step = (await getDoc(P.tda, docId)).doc!.step;
      if (step === 'done') break;
      line.push(step);
      const p = step === 'da' ? P.tmulti : P.town;
      await openDoc(p, docId);
      const r = await approveInPanel(p, docId);
      expect(r.status(), `${step} 승인 — ${await r.text()}`).toBe(200);
    }
    expect((await getDoc(P.tda, docId)).doc!.step).toBe('done');
    expect(line, '결재선').toEqual(['da', 'final']);
    const p = P.tda;
    await go(p, `/candidates?c=${cand[OK.name]!.id}`);
    await expect(p.locator('#cd-st')).toHaveText('등록 완료');
    await go(P.tmod, `/dict-history?q=${encodeURIComponent(OK.name)}`);
    const tr = P.tmod.locator('#cb tr').filter({ hasText: OK.name });
    await expect(tr).toHaveCount(1);
    await expect(tr.locator('td').nth(3)).toHaveText('추가');
    await expect(tr.locator('td').last()).toHaveText('미공표');
  });

  test('[S-24] 6. 거부 — [공표]는 DA에게만 보이고, tmod · tview · town · tadm은 공표 API 403(차수 그대로)', async () => {
    const r0 = await round();
    expect(r0).toBe(0);
    const st = (await (await P.tda.request.get('/api/v1/publication-state')).json()) as Record<string, unknown>;
    const hash = /[0-9a-f]{64}/.exec(JSON.stringify(st))?.[0] ?? 'a'.repeat(64);
    for (const [id, n] of [['tda', 1], ['tmod', 0], ['tview', 0], ['town', 0], ['tadm', 0]] as const) {
      const p = P[id];
      await go(p, '/dictionary');
      await expect(p.locator('main').getByRole('heading', { name: '표준 사전' })).toBeVisible();
      await expect(pubBtn(p), `${id} 사전 [공표]`).toHaveCount(n);
      await go(p, '/dict-history');
      await expect(p.locator('#pubtag'), id).toHaveText('현재 제정 0차 · 공표 전');
      await expect(unpubLink(p), `${id} 변경 내역 [공표]`).toHaveCount(n);
      if (!n) await expect403(await post(p, '/publications', { why: 'S-24 거부', targetHash: hash }, { 'If-Match': '0' }), `${id} 공표`);
    }
    expect(await round(), '차수 그대로').toBe(0);
  });

  test('[S-24] 7. tda 공표 → 제정 1차 · 변경 내역의 공표 행과 그 항목 행에 1차 · 사전 항목 제정차수 1차 · 모델러 알림 · 감사', async () => {
    const p = P.tda;
    await go(p, '/dict-history');
    await unpubLink(p).click();
    await expect(pubDlg(p)).toBeVisible();
    await expect(pubDlg(p).getByRole('heading').first()).toHaveText('제정 1차 공표');
    await expect(pubDlg(p)).toContainText('항목 1개(변경 기록 1건)');
    await pubDlg(p).getByLabel(/공표 사유/).fill(PUB_WHY);
    await pubDlg(p).getByRole('button', { name: '공표', exact: true }).click();
    await expect(toast(p, '제정 1차를 공표했습니다')).toBeVisible();
    expect(await round()).toBe(1);

    // 다른 사람 화면(모델러 · 조회만)에서도 그 차수가 보인다
    const itemId = await (async () => {
      const r = await P.tmod.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent(OK.name)}&kind=word&src=org`);
      const f = ((await r.json()) as { items: Array<{ id: string; name: string }> }).items.find((x) => x.name === OK.name);
      expect(f, '사전에 반영된 단어').toBeTruthy();
      return f!.id;
    })();
    for (const id of ['tda', 'tmod', 'tview'] as const) {
      const q = P[id];
      await go(q, '/dict-history');
      await expect(q.locator('#pubtag'), id).toHaveText(/^현재 제정 1차 · \d{4}-\d{2}-\d{2} \d{2}:\d{2} 공표$/);
      const pub = q.locator('#pub-1');
      await expect(pub).toContainText('제정 1차 공표');
      await expect(pub).toContainText(PUB_WHY);
      const item = q.locator('#cb tr:not([id^="pub-"])').filter({ hasText: OK.name });
      await expect(item).toHaveCount(1);
      await expect(item.locator('td').last()).toHaveText('1차');
      await go(q, `/dictionary?sel=${encodeURIComponent(`word/${itemId}`)}`);
      await expect(q.getByRole('complementary', { name: '항목 상세' })).toContainText('제정차수1차');
    }
    await expectNotice(P.tmod, '기관 사전 제정 1차 공표');
    expect((await auditRows(p, PUB_WHY)).filter((e) => e.actor.id === 'tda' && e.why.includes(PUB_WHY)), '감사 로그의 공표 한 줄').toHaveLength(1);
    // 반려한 단어는 사전에 없다
    const no = await P.tmod.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent(NO)}`);
    expect(await no.text()).not.toContain(NO);
  });
});
