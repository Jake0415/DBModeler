// S-05 두 사람 동시 편집 → 저장 ACK · 충돌 없음 — T-P2-407(프로토콜 ⑨) · T-P2-407b(화면 ①~⑧), 역할 시나리오 QA.
// 화면 단계 ①~⑧(T-P2-407b — 406w로 웹 모델 화면이 실제 collab에 붙은 뒤): 두 브라우저 컨텍스트 tmod ‖ tmodin(+ ⑧ tview)이 같은 영역을 연다.
// - 기대 근거(목업 = 사양): docs/ux/mockups/model.html 19줄 · 1724 ~ 1728줄 drawParticipants(접속자 ‘<n>명 접속 · <m>명 편집’ · 아바타 툴팁 ‘<이름> · 편집 중|조회’ · 조회 = 흐린 원) ·
//   1206 ~ 1207줄(영역 요약 ‘접속자’ 목록) · 589줄(‘<이름> 편집 중’ 태그) · 1225줄(우측 패널 ‘…가 이 엔터티를 편집 중입니다. 같이 고칠 수 있고, 같은 칸을 동시에 고치면 마지막 입력이 남습니다.’) ·
//   1762줄(‘…가 ‘<엔터티>’에 ‘<속성>’을 추가했습니다’) · 552줄(되돌리기 토스트) · 1786 ~ 1795줄(삭제 확인 창 · 편집 중 경고 · 초점 [삭제]) · 295 · 2876 ~ 2878줄 + assets/model.css 280줄(조회 전용 · PERMS 문구 툴팁 · 역할 없으면 편집 도구 숨김 — F-541 · F-655, 15-rbac 25 · 29-rbac-r2 78).
//   docs/impl/trace/behaviors/model.json BH-model-029 · 037 · 038 · 118 · 145 · 146 · 216 · 243.
// - collab: 웹은 vite 프록시(/collab → COLLAB_PORT)로 붙으므로 화면 단계는 고정 포트 collab을 따로 띄운다(s19 startFixedCollab과 같은 꼴). ⑨는 지금처럼 빈 포트 collab(startCollab)을 쓴다 —
//   두 서버는 서로 다른 영역 문서만 연다(⑨ = tadm이 만든 ‘인사관리’, 화면 = tmod가 엑셀 정의서로 가져온 ‘인사기록’ — 같은 이름은 영역 이름 중복이라 다른 이름).
// - ④ ‘ACK 전에는 저장됨(서버)이 아님’: 페이지 안에서 WebSocket 수신(ACK 알림 { t: 'ack' } — protocol.ts 46줄)과 저장 표시 글자 변화를 같은 시계(Date.now)로 기록해 순서를 본다.
//   ‘modelVersionsGetSnapshot에 둘 다’: 편집본(edit)의 스냅숏 API는 계약상 404(⑨ 머리 주석 TP2407-05)라, ⑨와 같이 collab을 끝내고 다시 띄운 뒤(DB에서 새로 적재) 서버본으로 판정한다.
// - 판정: 흐름에 꼭 필요한 값만 그 자리에서 단언하고, 목업 · BH와 다른 점은 gapExpect로 모아 파일 끝 시험이 판정한다(s19와 같은 방식 — 앞 단계 실패가 ⑨를 건너뛰게 하지 않음).
// 프로토콜 단계 ⑨(T-P2-407):
// 기대 근거(구현에서 베끼지 않음):
// - packages/model-doc/src/protocol.ts 33 ~ 43줄 ServerNotice — 저장 ACK { t: 'ack', seq, n }(내구 저장 뒤) · 쓰기 거부 { t: 'reject', reason: 'read-only' }(반영 · 저장 · 방송 없음) ·
//   state { readOnly }. 설계 docs/arch/01-backend-architecture-v1.md §13.1(거부 1 — 받지 않은 쓰기는 서버 상태로 재동기화).
// - 권한표 packages/rules PERMS: model.edit(37줄, modeler · biz, 담당 시스템) · model.view(36줄, '*').
// - 계정 packages/domain test-accounts: tmod(modeler · 외주 · ERP) · tmodin(modeler · 내부 · ERP) · tview(역할 없음 · 내부) · tadm(준비).
// 준비: tadm이 API로 시스템 ERP · 영역 ‘인사관리’를 만든다(D-043 — DB 직접 삽입 없음). 쓰기는 @neodb/model-doc 원자 연산(transactAtomic)만 — 서버 쓰기 검증을 거친다.
// 내구 저장: 편집본(edit)은 스냅숏 API가 계약상 404(model-versions.openapi.json 562줄)라, collab을 다시 띄워 DB에서 적재한 문서로 판정한다(TP2407-05).
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { addEntity, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, okRows } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, startCollab, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { gapExpect, loginWith, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

// afterAll은 등록 순서대로 돈다 — collab 종료(끝날 때까지 기다림)를 DB 복원 · 잠금 해제보다 먼저 등록한다(TP2407-01)
test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  for (const c of clients) c.destroy();
  const h = collab;
  collab = null;
  await stopCollab(h);
  for (const c of Object.values(C)) await c.close().catch(() => undefined);
});
test.afterAll('화면 단계 — 고정 포트 collab · worker 끄기 · 컨텍스트 닫기', async () => {
  stopImportWorker(uiWorker);
  uiWorker = null;
  for (const c of Object.values(S)) await c.close().catch(() => undefined);
  const h = fixedCollab;
  fixedCollab = null;
  await stopCollab(h);
});

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const W = { origin: BASE };

type Id = 'tadm' | 'tmod' | 'tmodin' | 'tview';
const C = {} as Record<Id, BrowserContext>;
let collab: CollabHandle | null = null;
const clients: CollabClient[] = [];
let areaId = '';
let ver = 1;
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s05-${Date.now()}-${keyN++}` });
const api = (id: Id): APIRequestContext => C[id].request;
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${await r.text()}`).toBe(status);
  return (await r.json()) as T;
};
/** collab을 끝내고(프로세스 종료까지 기다림) 다시 띄운다 — 문서는 DB에서 새로 적재된다 */
async function restartCollab(): Promise<void> {
  for (const c of clients.splice(0)) c.destroy();
  const h = collab;
  collab = null;
  await stopCollab(h);
  collab = await startCollab();
}

async function ws(id: Id): Promise<CollabClient> {
  const r = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaId}:${ver}`, sid: await sidOf(C[id]) });
  expect(r.denied, `${id} collab 연결`).toBeNull();
  clients.push(r.client);
  return r.client;
}
/** 새 연결로 다시 읽은 서버본의 살아 있는 엔터티 이름 */
async function serverNames(id: Id): Promise<string[]> {
  const c = await ws(id);
  const names = liveItems(c.doc).entities.map((e) => e.name).sort();
  c.destroy();
  return names;
}
const write = (c: CollabClient, name: string) => transactAtomic(c.doc, (work) => addEntity(work, { name, phys: name.toUpperCase() }));

test.beforeAll('시스템 ERP · 영역 인사관리(API) · 계정 컨텍스트 · collab', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const id of ['tadm', 'tmod', 'tmodin', 'tview'] as const) {
    C[id] = await browser.newContext({ baseURL: BASE });
    const r = await C[id].request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
    expect(r.status(), `${id} 로그인`).toBe(200);
  }
  const s = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
  expect(s.status(), `시스템 ERP — ${await s.text()}`).toBe(201);
  const a = await json<{ id: string; version?: { ver: number } }>(await api('tadm').post('/api/v1/systems/ERP/areas', { headers: idem(), data: { name: '인사관리', description: '', owner: null } }), 201);
  areaId = a.id;
  ver = a.version?.ver ?? 1;
  collab = await startCollab();
});

// ── 화면 단계 ①~⑧(T-P2-407b) ──
type UiId = 'tadm' | 'tmod' | 'tmodin' | 'tview';
const S = {} as Record<UiId, BrowserContext>;
const P = {} as Record<UiId, Page>;
let fixedCollab: CollabHandle | null = null;
let uiWorker: ReturnType<typeof spawn> | null = null;
let hrId = '';
/** 엔터티 A(부서) · B(사원)의 노드 id — 이름이 바뀌어도 같은 노드를 가리킨다 */
let idA = '';
let idB = '';
const VIEW = { width: 1920, height: 1080 };
const HR = '인사기록';
/** packages/domain/src/test-accounts.ts 34 · 35 · 39줄 */
const NAME = { tmod: '시험 모델러(외주)', tmodin: '시험 모델러(내부)', tview: '시험 조회만' } as const;
const SAVED = /^저장됨\(서버\) · \d{2}:\d{2}/;
const ATTR2 = '비고란';
const ATTR4 = '주소란';
const B_NEW = '사원S05';
const gaps: string[] = [];
const sx = gapExpect(gaps);
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  test.info().annotations.push({ type: '관찰', description: s });
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** 고정 포트 collab — 웹(vite 프록시 /collab → COLLAB_PORT)이 붙는 서버. s19-save-recover.spec.ts startFixedCollab과 같은 꼴 */
async function startFixedCollab(): Promise<CollabHandle> {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, port = process.env.COLLAB_PORT;
  if (!url || !file || !port) throw new Error('환경: collab 변수(COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE)가 없습니다 — playwright.config.ts applyCollabEnv');
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(file);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_PORT: port, COLLAB_RPC_PORT: new URL(url).port, COLLAB_RPC_SECRET_FILE: secretFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  proc.stderr!.on('data', (b: Buffer) => (err = (err + b.toString()).slice(-2000)));
  try {
    await new Promise<void>((ok, bad) => {
      const t = setTimeout(() => bad(new Error(`collab이 90초 안에 듣기 시작하지 않았습니다 — ${err.slice(-300)}`)), 90_000);
      let out = '';
      proc.stdout!.on('data', (b: Buffer) => {
        out += b.toString();
        if (/COLLAB_LISTENING \d+/.test(out)) {
          clearTimeout(t);
          ok();
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(t);
        bad(new Error(`collab이 끝났습니다(종료 코드 ${code}) — ${err.slice(-300)}`));
      });
    });
  } catch (e) {
    await stopCollab({ proc, port: 0, url: '', secretFile });
    throw e;
  }
  return { proc, port: Number(port), url: `ws://127.0.0.1:${port}`, secretFile };
}

/** 페이지 안 기록 — 저장 표시 글자 변화 · 저장 ACK 알림 수신 시각(같은 시계 Date.now). ACK 듣기는 제품 핸들러보다 먼저 붙는다(생성자 안 addEventListener) */
const PROBE = () => {
  const w = window as unknown as { __s05: { save: Array<[string, number]>; acks: number[] } };
  w.__s05 = { save: [], acks: [] };
  const Base = window.WebSocket;
  class Probe extends Base {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.addEventListener('message', (ev: MessageEvent) => {
        const d: unknown = ev.data;
        const s = typeof d === 'string' ? d : d instanceof ArrayBuffer ? new TextDecoder().decode(d) : '';
        if (s.includes('"t":"ack"')) w.__s05.acks.push(Date.now());
      });
    }
  }
  window.WebSocket = Probe;
  const tick = () => {
    const t = document.querySelector('#savest')?.textContent?.trim() ?? '';
    const log = w.__s05.save;
    if (t && (log.length === 0 || log[log.length - 1]![0] !== t)) log.push([t, Date.now()]);
  };
  new MutationObserver(tick).observe(document, { subtree: true, childList: true, characterData: true });
};
type Probed = { save: Array<[string, number]>; acks: number[] };
const probe = (p: Page): Promise<Probed> => p.evaluate(() => (window as unknown as { __s05: Probed }).__s05);
const resetProbe = (p: Page) =>
  p.evaluate(() => {
    const w = window as unknown as { __s05: Probed };
    w.__s05.save = [];
    w.__s05.acks = [];
  });

const savest = (p: Page) => p.locator('#savest');
const byId = (p: Page, id: string): Locator => p.locator(`#cv [id="${id}"]`);
const nodes = (p: Page) => p.locator('#cv [id^="n-"][role="group"]');
const nameOf = async (p: Page, id: string) => ((await byId(p, id).getAttribute('aria-label')) ?? '').split(',')[0]!.trim();
const attrHas = (p: Page, id: string, name: string) => byId(p, id).locator('[data-a]', { hasText: name });
const toasts = (p: Page) => p.locator('#toasts .toast');

async function openModel(p: Page): Promise<void> {
  await p.goto(`/model?area=${hrId}`);
  await expect(p.locator('#cv')).toBeVisible();
  await expect(savest(p)).toHaveText(SAVED, { timeout: 30_000 });
  await expect(nodes(p).first()).toBeVisible({ timeout: 30_000 });
}
/** 엔터티 선택 — React Flow 판(pane)이 포인터를 가로채는 자리가 있어(첫 실행) 노드에 초점 + click 이벤트로 선택한다(키보드 조작이 노드 초점에서 이어지게) */
async function selectEnt(p: Page, id: string): Promise<void> {
  const n = byId(p, id);
  await n.focus();
  await n.dispatchEvent('click');
}
async function addAttr(p: Page, id: string, name: string): Promise<void> {
  await selectEnt(p, id);
  await p.keyboard.press('Enter');
  const inp = p.locator('input.attr-in');
  await expect(inp).toBeVisible();
  await inp.fill(name);
  await inp.press('Enter');
  await expect(attrHas(p, id, name)).toHaveCount(1);
  await p.keyboard.press('Escape');
}
async function renameEnt(p: Page, id: string, to: string): Promise<void> {
  await byId(p, id).locator('.nh .title').dispatchEvent('dblclick');
  const inp = p.locator('input.ren-in');
  await expect(inp).toBeVisible();
  await inp.fill(to);
  await inp.press('Enter');
  await expect.poll(() => nameOf(p, id)).toBe(to);
  await p.keyboard.press('Escape');
}
/** 편집 뒤 저장 표시가 ‘저장됨(서버)’로 돌아올 때까지(기록 기준 — 처음부터 저장됨이던 표시를 잘못 세지 않게) */
async function settled(p: Page): Promise<Probed> {
  await expect
    .poll(async () => {
      const s = (await probe(p)).save;
      return s.length > 0 && SAVED.test(s[s.length - 1]![0]);
    }, { timeout: 30_000 })
    .toBe(true)
    .catch(() => undefined);
  return probe(p);
}

/** 서버본 — tadm(조회)이 모델 화면을 새로 열어 읽고 바로 떠난다(접속자 수에 남지 않게) */
async function server(): Promise<Map<string, { name: string; attrs: string[] }>> {
  const p = P.tadm;
  await p.goto(`/model?area=${hrId}`);
  await expect(byId(p, idA)).toBeVisible({ timeout: 30_000 });
  await expect(nodes(p)).toHaveCount(2);
  const ents = await nodes(p).evaluateAll((gs) =>
    gs.map((g) => ({ id: g.id, name: (g.getAttribute('aria-label') ?? '').split(',')[0]!.trim(), attrs: [...g.querySelectorAll('[data-a]')].map((a) => (a.textContent ?? '').trim()) })));
  await p.goto('about:blank');
  return new Map(ents.map((e) => [e.id, { name: e.name, attrs: e.attrs }]));
}
const countIn = (attrs: readonly string[] | undefined, name: string) => (attrs ?? []).filter((a) => a.includes(name)).length;

test.beforeAll('화면 단계 준비 — 고정 포트 collab · worker · 계정 컨텍스트(tmod는 로그인 화면 1회) · 인사기록(엑셀 정의서 가져오기)', async ({ browser }) => {
  test.setTimeout(300_000);
  fixedCollab = await startFixedCollab();
  uiWorker = await startImportWorker();
  for (const id of ['tadm', 'tmodin', 'tview'] as const) {
    S[id] = await browser.newContext({ baseURL: BASE, viewport: VIEW });
    const r = await S[id].request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
    expect(r.status(), `${id} 로그인`).toBe(200);
    await S[id].addInitScript(PROBE);
    P[id] = await S[id].newPage();
  }
  S.tmod = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  await S.tmod.addInitScript(PROBE);
  P.tmod = await S.tmod.newPage();
  expect((await loginWith(P.tmod, 'tmod', testPassword())).status(), 'tmod 로그인').toBe(200);
  // 인사기록 = tmod가 엑셀 정의서 가져오기(새 업무 영역 — S-15 화면 경로 · 실제 model-imports API + worker)
  const p = P.tmod;
  await p.goto(`/import-excel?system=ERP&name=${encodeURIComponent(HR)}`);
  await p.locator('#xi-file').setInputFiles({ name: 'S05인사.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(okRows('S05')) });
  await expect(p.locator('#xi-new')).toHaveValue(HR);
  await p.locator('#xi-next').click();
  await expect(p.locator('#xi-next')).toHaveText('가져오기', { timeout: 60_000 });
  await expect(p.locator('#xi-next')).toBeEnabled();
  await p.locator('#xi-next').click();
  await expect(p.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${HR} v1 작업 중`, { timeout: 30_000 });
  const href = (await p.getByRole('link', { name: '모델 열기', exact: true }).getAttribute('href')) ?? '';
  hrId = new URL(href, BASE).searchParams.get('area') ?? '';
  expect(hrId, '인사기록 영역 id').not.toBe('');
  stopImportWorker(uiWorker);
  uiWorker = null;
  await openModel(p);
  idA = (await p.locator('#cv [id^="n-"][role="group"][aria-label^="부서,"]').getAttribute('id')) ?? '';
  idB = (await p.locator('#cv [id^="n-"][role="group"][aria-label^="사원,"]').getAttribute('id')) ?? '';
  expect(idA && idB, '가져온 엔터티 A = 부서 · B = 사원').toBeTruthy();
  await p.goto('about:blank');
});

test('[S-05][BH-model-029][BH-model-038][BH-model-243] ① tmod ‖ tmodin 같은 영역 열기 — 둘 다 ‘저장됨(서버) · HH:MM’ · ‘2명 접속 · 2명 편집’ · 아바타 툴팁 ‘<이름> · 편집 중’ · 영역 요약 접속자', async () => {
  test.setTimeout(120_000);
  await Promise.all([openModel(P.tmod), openModel(P.tmodin)]);
  for (const [me, other] of [['tmod', 'tmodin'], ['tmodin', 'tmod']] as const) {
    const p = P[me];
    await sx(savest(p), `① ${me} 첫 그림 저장 표시 ‘저장됨(서버) · HH:MM’(BH-029)`).toHaveText(SAVED);
    await sx(p.locator('#avcap'), `① ${me} 접속자 문구(BH-038 · 목업 1727줄)`).toHaveText('2명 접속 · 2명 편집');
    await sx(p.locator(`#av-list .av[title="${NAME[other]} · 편집 중"]`), `① ${me} 화면 — ${other} 아바타 툴팁 ‘<이름> · 편집 중’(BH-038 · 목업 1726줄)`).toHaveCount(1);
    await sx(p.locator('#av-list .av.view'), `① ${me} 조회(흐린 원) 없음`).toHaveCount(0);
    await p.locator('#cv').focus();
    await p.keyboard.press('Escape');
    const rp = p.locator('#rp');
    await sx(rp, `① ${me} 영역 요약 제목(BH-243 · 목업 1202줄)`).toContainText('업무 영역 요약');
    await sx(rp, `① ${me} 영역 요약 접속자 — 나(목업 1207줄)`).toContainText(`${NAME[me]} (나)`);
    await sx(rp, `① ${me} 영역 요약 접속자 — 함께 편집 중인 사람(BH-243 · 목업 1207줄)`).toContainText(new RegExp(`${esc(NAME[other])} · 편집`));
    note(`① ${me} 접속자 = ${await p.locator('#avcap').textContent()} · 아바타 = ${(await p.locator('#av-list .av').evaluateAll((as) => as.map((a) => a.getAttribute('title')))).join(' / ')}`);
  }
});

test('[S-05][BH-model-146] ② tmod: 엔터티 A(부서)에 속성 추가 → tmodin 캔버스에 바로 + 토스트 ‘<이름>가 ‘<A>’에 ‘<속성>’을 추가했습니다’', async () => {
  test.setTimeout(120_000);
  await addAttr(P.tmod, idA, ATTR2);
  await expect(attrHas(P.tmodin, idA, ATTR2), '② tmodin 캔버스에 새 속성이 바로').toHaveCount(1, { timeout: 10_000 });
  const t = toasts(P.tmodin).filter({ hasText: '추가했습니다' }).last();
  await sx(t, '② tmodin 토스트 — 추가한 사람 이름(BH-146 · 목업 1762줄)').toContainText(NAME.tmod);
  await sx(t, '② tmodin 토스트 문구(BH-146 · 목업 1762줄)').toContainText(`‘부서’에 ‘${ATTR2}’을 추가했습니다`);
  note(`② tmodin 토스트 = ${flat(await t.textContent({ timeout: 3_000 }).catch(() => '(없음)'))}`);
  await expect(savest(P.tmod)).toHaveText(SAVED, { timeout: 30_000 });
});

test('[S-05][BH-model-145] ③ tmodin: A 선택(편집) → tmod 화면 A에 ‘<이름> 편집 중’ 태그 · 색 테두리 · 우측 패널 문구', async () => {
  test.setTimeout(120_000);
  await P.tmod.locator('#cv').focus();
  await P.tmod.keyboard.press('Escape');
  await selectEnt(P.tmodin, idA);
  const tag = byId(P.tmod, idA).locator('.rtag');
  await sx(tag, '③ tmod 화면 A — ‘<이름> 편집 중’ 태그(BH-145 · 목업 589줄)').toHaveText(`${NAME.tmodin} 편집 중`);
  const ring = await byId(P.tmod, idA).evaluate((el) => {
    const s = getComputedStyle(el);
    return { shadow: s.boxShadow, outline: s.outlineStyle };
  });
  note(`③ tmod 화면 A 테두리 = box-shadow ${ring.shadow} · outline ${ring.outline}`);
  await sx(ring.shadow !== 'none' || ring.outline !== 'none', '③ tmod 화면 A — 색 테두리(BH-145)').toBe(true);
  await selectEnt(P.tmod, idA);
  const rp = P.tmod.locator('#rp');
  await sx(rp, '③ 우측 패널 — 편집 중인 사람 이름(BH-145 · 목업 1225줄)').toContainText(NAME.tmodin);
  await sx(rp, '③ 우측 패널 문구(BH-145 · 목업 1225줄)').toContainText('이 엔터티를 편집 중입니다. 같이 고칠 수 있고, 같은 칸을 동시에 고치면 마지막 입력이 남습니다.');
  await sx(byId(P.tmodin, idA).locator('.rtag'), '③ tmodin 화면 A — tmod도 편집 중 태그(같은 엔터티를 둘이 선택)').toHaveText(`${NAME.tmod} 편집 중`);
});

test('[S-05] ④ 동시 — tmod는 A 속성, tmodin은 B 이름을 같은 순간에 → 둘 다 ‘저장 중’ → ‘저장됨(서버)’(ACK 뒤에만) · 새로고침 · collab 재시작 뒤 두 편집 모두 · 유실 · 중복 0', async () => {
  test.setTimeout(240_000);
  for (const id of ['tmod', 'tmodin'] as const) {
    await P[id].locator('#cv').focus();
    await P[id].keyboard.press('Escape');
  }
  // 입력 칸까지 준비해 두고 Enter를 같은 순간에(Promise.all)
  await selectEnt(P.tmod, idA);
  await P.tmod.keyboard.press('Enter');
  const inA = P.tmod.locator('input.attr-in');
  await expect(inA).toBeVisible();
  await inA.fill(ATTR4);
  await byId(P.tmodin, idB).locator('.nh .title').dispatchEvent('dblclick');
  const inB = P.tmodin.locator('input.ren-in');
  await expect(inB).toBeVisible();
  await inB.fill(B_NEW);
  await Promise.all([resetProbe(P.tmod), resetProbe(P.tmodin)]);
  const t0 = Date.now();
  await Promise.all([inA.press('Enter'), inB.press('Enter')]);
  const logs = { tmod: await settled(P.tmod), tmodin: await settled(P.tmodin) };
  for (const id of ['tmod', 'tmodin'] as const) {
    const { save, acks } = logs[id];
    note(`④ ${id} 저장 표시 = ${save.map(([t, at]) => `${t} @+${at - t0}ms`).join(' → ') || '(변화 없음)'} · ACK 수신 = ${acks.map((a) => `+${a - t0}ms`).join(', ') || '(없음)'}`);
    const run = save.findIndex(([t]) => t === '저장 중');
    const ok = save.findIndex(([t], i) => i > run && SAVED.test(t));
    await sx(run >= 0, `④ ${id} 편집 뒤 ‘저장 중’ 단계(BH-029)`).toBe(true);
    await sx(ok >= 0, `④ ${id} ‘저장 중’ 뒤 ‘저장됨(서버)’`).toBe(true);
    await sx(acks.length > 0, `④ ${id} 저장 ACK 알림 수신(protocol.ts 46줄)`).toBe(true);
    if (ok >= 0 && acks.length > 0) await sx(save[ok]![1] >= acks[0]!, `④ ${id} ‘저장됨(서버)’은 ACK 뒤에만(BH-029 ‘쓰기가 끝난 뒤에만’)`).toBe(true);
  }
  await P.tmod.keyboard.press('Escape');
  // 방송으로 서로의 편집이 들어온다
  for (const id of ['tmod', 'tmodin'] as const) {
    await expect(attrHas(P[id], idA, ATTR4), `④ ${id} 화면 A에 ${ATTR4}`).toHaveCount(1, { timeout: 15_000 });
    await expect.poll(() => nameOf(P[id], idB), { message: `④ ${id} 화면 B 이름`, timeout: 15_000 }).toBe(B_NEW);
  }
  // 새로고침 뒤 두 화면 모두 둘 다(한 번씩)
  await Promise.all([openModel(P.tmod), openModel(P.tmodin)]);
  for (const id of ['tmod', 'tmodin'] as const) {
    await sx(attrHas(P[id], idA, ATTR4), `④ ${id} 새로고침 뒤 A의 ${ATTR4} 한 번`).toHaveCount(1);
    await sx(await nameOf(P[id], idB), `④ ${id} 새로고침 뒤 B 이름`).toBe(B_NEW);
    await sx(nodes(P[id]), `④ ${id} 새로고침 뒤 엔터티 수 2(중복 0)`).toHaveCount(2);
  }
  // 내구 저장: collab을 끝내고 다시 띄운 뒤(DB에서 새로 적재) 서버본에 두 편집이 정확히 한 번씩(⑨ TP2407-05와 같은 판정 — 편집본 스냅숏 API는 계약상 404)
  for (const id of ['tmod', 'tmodin'] as const) await P[id].goto('about:blank');
  const h = fixedCollab;
  fixedCollab = null;
  await stopCollab(h);
  fixedCollab = await startFixedCollab();
  const sv = await server();
  note(`④ 재시작 뒤 서버본 = ${[...sv.values()].map((e) => `${e.name}[${e.attrs.join(', ')}]`).join(' / ')}`);
  await sx(countIn(sv.get(idA)?.attrs, ATTR4), `④ 재시작 뒤 서버본 A의 ${ATTR4} = 한 번(유실 · 중복 0)`).toBe(1);
  await sx(countIn(sv.get(idA)?.attrs, ATTR2), `④ 재시작 뒤 서버본 A의 ${ATTR2}(②) = 한 번`).toBe(1);
  await sx(sv.get(idB)?.name, '④ 재시작 뒤 서버본 B 이름').toBe(B_NEW);
  await Promise.all([openModel(P.tmod), openModel(P.tmodin)]);
});

let aName = '부서';
test('[S-05][BH-model-145] ⑤ 동시 — 같은 칸(A 이름)을 서로 다른 값으로 → 두 화면 같은 값으로 수렴(마지막 입력) · 서버본도 그 값 · 오류 · 저장 실패 표시 없음', async () => {
  test.setTimeout(120_000);
  const VA = '부서가', VB = '부서나';
  for (const id of ['tmod', 'tmodin'] as const) {
    await P[id].locator('#cv').focus();
    await P[id].keyboard.press('Escape');
  }
  await byId(P.tmod, idA).locator('.nh .title').dispatchEvent('dblclick');
  await byId(P.tmodin, idA).locator('.nh .title').dispatchEvent('dblclick');
  const ia = P.tmod.locator('input.ren-in'), ib = P.tmodin.locator('input.ren-in');
  await expect(ia).toBeVisible();
  await expect(ib).toBeVisible();
  await ia.fill(VA);
  await ib.fill(VB);
  await Promise.all([resetProbe(P.tmod), resetProbe(P.tmodin)]);
  await Promise.all([ia.press('Enter'), ib.press('Enter')]);
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([nameOf(P.tmod, idA), nameOf(P.tmodin, idA)]);
      return a === b ? a : `${a} ≠ ${b}`;
    }, { message: '⑤ 두 화면 A 이름 수렴', timeout: 15_000 })
    .toMatch(/^부서[가나]$/);
  aName = await nameOf(P.tmod, idA);
  await Promise.all([settled(P.tmod), settled(P.tmodin)]);
  note(`⑤ 수렴한 값 = ${aName}`);
  for (const id of ['tmod', 'tmodin'] as const) {
    const p = P[id];
    await p.keyboard.press('Escape');
    await sx(savest(p), `⑤ ${id} 저장 표시 ‘저장됨(서버)’(오류 없음)`).toHaveText(SAVED);
    await sx(p.locator('#save-retry'), `⑤ ${id} [다시 시도] 없음`).toHaveCount(0);
    await sx(toasts(p).filter({ hasText: /실패|충돌|오류|거부/ }), `⑤ ${id} 실패 · 충돌 토스트 없음`).toHaveCount(0);
  }
  const sv = await server();
  await sx(sv.get(idA)?.name, '⑤ 서버본 A 이름 = 수렴한 값').toBe(aName);
});

test('[S-05][BH-model-118] ⑥ tmod Ctrl+Z → ‘내 편집 1건을 되돌렸습니다 · 다른 사람의 편집은 그대로입니다’ · tmodin 편집 유지(F-474 관련)', async () => {
  test.setTimeout(120_000);
  const MINE = '임시란', PEER = '부서다';
  for (const id of ['tmod', 'tmodin'] as const) {
    await P[id].locator('#cv').focus();
    await P[id].keyboard.press('Escape');
  }
  await addAttr(P.tmod, idB, MINE); // 내 편집(마지막 내 편집)
  await expect(attrHas(P.tmodin, idB, MINE)).toHaveCount(1, { timeout: 10_000 });
  await renameEnt(P.tmodin, idA, PEER); // 그 뒤 다른 사람의 편집
  await expect.poll(() => nameOf(P.tmod, idA), { timeout: 10_000 }).toBe(PEER);
  await expect(savest(P.tmod)).toHaveText(SAVED, { timeout: 30_000 });
  await expect(savest(P.tmodin)).toHaveText(SAVED, { timeout: 30_000 });
  await Promise.all([resetProbe(P.tmod), resetProbe(P.tmodin)]);
  await P.tmod.locator('#cv').focus();
  await P.tmod.keyboard.press('Control+z');
  const t = toasts(P.tmod).filter({ hasText: '되돌' }).last();
  await sx(t, '⑥ 되돌리기 토스트(BH-118 · 목업 552줄)').toContainText('내 편집 1건을 되돌렸습니다 · 다른 사람의 편집은 그대로입니다');
  note(`⑥ tmod 토스트 = ${flat(await t.textContent({ timeout: 3_000 }).catch(() => '(없음)'))}`);
  await sx(attrHas(P.tmod, idB, MINE), '⑥ tmod 화면 — 내 편집(B의 임시란) 되돌림').toHaveCount(0);
  await sx(attrHas(P.tmodin, idB, MINE), '⑥ tmodin 화면에도 되돌림 반영').toHaveCount(0);
  const saved = await settled(P.tmod);
  note(`⑥ tmod 저장 표시 = ${saved.save.map(([s]) => s).join(' → ') || '(변화 없음)'} · ACK ${saved.acks.length}건`);
  for (const id of ['tmod', 'tmodin'] as const) {
    await sx(await nameOf(P[id], idA), `⑥ ${id} 화면 — tmodin 편집(A 이름 ${PEER}) 유지`).toBe(PEER);
    await sx(await nameOf(P[id], idB), `⑥ ${id} 화면 — tmodin 편집(B 이름 ${B_NEW}) 유지`).toBe(B_NEW);
    await sx(attrHas(P[id], idA, ATTR4), `⑥ ${id} 화면 — 앞선 내 편집(${ATTR4})은 그대로(1건만 되돌림)`).toHaveCount(1);
    await sx(savest(P[id]), `⑥ ${id} 저장 표시 ‘저장됨(서버)’(되돌리기 쓰기 거부 없음 — F-474)`).toHaveText(SAVED);
  }
  const sv = await server();
  note(`⑥ 서버본 = ${[...sv.values()].map((e) => `${e.name}[${e.attrs.join(', ')}]`).join(' / ')}`);
  await sx(countIn(sv.get(idB)?.attrs, MINE), '⑥ 서버본 — 되돌린 임시란 없음(F-474)').toBe(0);
  await sx(sv.get(idA)?.name, '⑥ 서버본 — tmodin의 A 이름 유지').toBe(PEER);
  await sx(sv.get(idB)?.name, '⑥ 서버본 — tmodin의 B 이름 유지').toBe(B_NEW);
  aName = PEER;
});

test('[S-05][BH-model-216] ⑦ tmodin: tmod가 편집 중인 A 삭제 시도 → 확인 창에 다른 사람이 편집 중 경고 · [취소]', async () => {
  test.setTimeout(120_000);
  for (const id of ['tmod', 'tmodin'] as const) {
    await P[id].locator('#cv').focus();
    await P[id].keyboard.press('Escape');
  }
  await selectEnt(P.tmod, idA);
  await sx(byId(P.tmodin, idA).locator('.rtag'), '⑦ tmodin 화면 — tmod 편집 중 태그(준비 · BH-145)').toContainText('편집 중');
  await selectEnt(P.tmodin, idA);
  await P.tmodin.keyboard.press('Delete');
  const dlg = P.tmodin.getByRole('dialog').filter({ hasText: '삭제할까요' });
  await expect(dlg, '⑦ 삭제 확인 창').toBeVisible();
  note(`⑦ 확인 창 = ${flat(await dlg.textContent())}`);
  await sx(dlg, '⑦ 확인 창 제목(BH-216 · 목업 1789줄)').toContainText(`‘${aName}’`);
  await sx(dlg, '⑦ 편집 중 경고 — 편집 중인 사람 이름(BH-216 · 목업 1790줄)').toContainText(NAME.tmod);
  await sx(dlg, '⑦ 편집 중 경고 문구(BH-216 · 목업 1790줄)').toContainText('이 엔터티를 편집 중입니다');
  await sx(dlg.getByRole('button', { name: '삭제', exact: true }), '⑦ 초점 [삭제](BH-216 · 목업 1795줄)').toBeFocused();
  await dlg.getByRole('button', { name: '취소', exact: true }).click();
  await expect(dlg).toHaveCount(0);
  for (const id of ['tmod', 'tmodin'] as const) await sx(byId(P[id], idA), `⑦ [취소] 뒤 ${id} 화면 A 그대로`).toHaveCount(1);
  await sx(nodes(P.tmod), '⑦ [취소] 뒤 엔터티 수 2').toHaveCount(2);
});

test('[S-05][BH-model-037][BH-model-038] ⑧ tview 같은 영역 열기 → ‘조회 전용’ + 툴팁 · 편집 도구 숨김(역할 없음) · tmod 접속자 ‘3명 접속 · 2명 편집’(조회 = 흐린 원)', async () => {
  test.setTimeout(120_000);
  for (const id of ['tmod', 'tmodin'] as const) {
    await P[id].locator('#cv').focus();
    await P[id].keyboard.press('Escape');
  }
  const p = P.tview;
  await p.goto(`/model?area=${hrId}`);
  await expect(p.locator('#cv')).toBeVisible();
  await expect(byId(p, idA), '⑧ tview — 모델이 열림(model.view 내부 = 기관 전체)').toBeVisible({ timeout: 30_000 });
  await sx(savest(p), '⑧ tview 저장 표시 ‘조회 전용’(BH-037 · 목업 2878줄)').toHaveText('조회 전용');
  // F-655 · F-541: 목업 295줄 NO_EDIT_ROLE(PERMS model.edit 역할 이름 ‘모델러 · 업무 담당자’) + 2878줄 ‘· 지금 역할: <역할 · 역할>’(없으면 ‘없음’)
  await sx(savest(p), '⑧ tview 툴팁(BH-037 · 목업 295 · 2878줄)').toHaveAttribute('title', '조회 전용 — 모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다 · 지금 역할: 없음');
  // 편집 도구: 목업 2876줄(noEditRole → body.norole) + model.css 280줄 — 편집 역할(PERMS model.edit)이 없으면 .cv-toolbar 편집 도구(data-edit:
  // 엔터티 · 관계 · 메모 · 자동 배치 · 되돌리기 · 다시 실행)를 **숨긴다**(흐리게 아님 — 15-rbac 25 · 29-rbac-r2 78 R-17)
  const tools = await p.locator('.cv-toolbar button').evaluateAll((bs) =>
    bs.map((b) => ({
      t: (b.textContent ?? '').replace(/\s+/g, ' ').trim(),
      title: b.getAttribute('title') ?? '',
      dis: b.getAttribute('aria-disabled') === 'true' || (b as HTMLButtonElement).disabled,
      vis: (b as HTMLElement).offsetParent !== null,
    })));
  note(`⑧ tview 도구 막대 = ${tools.map((x) => `${x.t || x.title}${x.dis ? '(흐림)' : ''}${x.vis ? '' : '(숨김)'}`).join(' · ') || '(없음)'}`);
  const want: Array<[string, (x: (typeof tools)[number]) => boolean]> = [
    ['엔터티', (x) => x.t.startsWith('엔터티')],
    ['관계', (x) => x.title.startsWith('관계') || x.t.includes('비식별') || x.t.startsWith('관계')],
    ['메모', (x) => x.t.startsWith('메모')],
    ['자동 배치', (x) => x.t.startsWith('자동 배치')],
    ['되돌리기', (x) => x.title.includes('되돌리기') || x.t.includes('되돌리기')],
    ['다시 실행', (x) => x.title.includes('다시 실행') || x.t.includes('다시 실행')],
  ];
  for (const [name, f] of want) {
    // DOM에 없거나(렌더하지 않음) 보이지 않으면 숨김 — 둘 다 목업의 display:none과 같다
    const b = tools.filter(f).find((x) => x.vis);
    await sx(b ? `보임 · ${b.dis ? '흐림' : '누를 수 있음'}` : '숨김', `⑧ tview 편집 도구 [${name}] 숨김(BH-037 · 목업 2876줄 · model.css 280줄)`).toBe('숨김');
  }
  // 편집 단축키도 쓸 수 없다 — 삭제 확인 창이 열리지 않는다(쓰기는 collab read-only 거부 — ⑨ 프로토콜)
  await selectEnt(p, idA);
  await p.keyboard.press('Delete');
  await sx(p.getByRole('dialog').filter({ hasText: '삭제할까요' }), '⑧ tview Delete — 삭제 확인 창 없음').toHaveCount(0);
  // tmod 접속자: 3명 접속 · 2명 편집, tview 아바타 = 흐린 원 + ‘<이름> · 조회’
  await sx(P.tmod.locator('#avcap'), '⑧ tmod 접속자 문구(BH-038 · 목업 1727줄)').toHaveText('3명 접속 · 2명 편집');
  await sx(P.tmod.locator(`#av-list .av.view[title="${NAME.tview} · 조회"]`), '⑧ tmod 화면 — tview 흐린 원 + 툴팁 ‘<이름> · 조회’(BH-038)').toHaveCount(1);
  // 영역 요약은 선택이 없을 때(BH-243) — Escape는 선택을 풀지 않아(첫 실행) 빈 캔버스(판)를 눌러 선택을 푼다
  await P.tmod.locator('.react-flow__pane').first().dispatchEvent('click', { clientX: 8, clientY: 8 });
  await sx(P.tmod.locator('#rp'), '⑧ tmod 영역 요약 접속자 — 조회 중인 사람(BH-243)').toContainText(`${NAME.tview} · 조회`);
  note(`⑧ tmod 접속자 = ${await P.tmod.locator('#avcap').textContent()} · tview 접속자 = ${await p.locator('#avcap').textContent()}`);
});

test('[S-05] F-503 · F-504 확인만(고치지 않음) — 트리 Shift+F10 메뉴 Escape · 초점 복원 · [사전] 탭 초점', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  await openModel(p);
  // F-503: 객체 트리 행에서 Shift+F10 → 메뉴 → Escape → 메뉴 닫힘 · 초점 행 복원
  const row = p.locator('#tr-obj [role="treeitem"]').first();
  await expect(row, '객체 트리 행').toBeVisible({ timeout: 15_000 });
  await row.focus();
  await p.keyboard.press('Shift+F10');
  const menu = p.locator('#tr-ctx');
  const menuOpen = await menu.isVisible().catch(() => false);
  const inMenu = await p.evaluate(() => !!document.activeElement?.closest('#tr-ctx'));
  await p.keyboard.press('Escape');
  const closed = !(await menu.isVisible().catch(() => false));
  const back = await row.evaluate((el) => el === document.activeElement || el.contains(document.activeElement));
  note(`F-503 트리 Shift+F10 = 메뉴 ${menuOpen ? '열림' : '안 열림'} · 초점 메뉴 안 ${inMenu ? '예' : '아니오'} · Escape 뒤 메뉴 ${closed ? '닫힘' : '그대로'} · 초점 행 복원 ${back ? '예' : '아니오'}`);
  await p.keyboard.press('Escape');
  // F-504: [사전] 탭 → 검색창 초점(BH-model-070)
  await p.locator('#lt-d').click();
  const act = await p.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    return a ? `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''}${a.getAttribute('type') ? `[type=${a.getAttribute('type')}]` : ''} ${a.getAttribute('aria-label') ?? a.getAttribute('placeholder') ?? ''}`.trim() : '(없음)';
  });
  note(`F-504 [사전] 탭 뒤 activeElement = ${act}`);
  await p.locator('#lt-m').click();
});

// TP3037-R1-02(T-P3-037 수정 2): 미니맵 표시 · 숨김 계약(F-517 · F-665)은 실행되는 시험에 둔다(D-091 · D-094 §6) — fixme는 아래 끌기 단언만
test('[S-05] F-517 · F-665 시스템 전체 ERD 미니맵 — 시스템 미니맵 하나만 보이고 캔버스 미니맵은 숨김', async () => {
  test.setTimeout(60_000);
  const p = P.tmod;
  await p.locator('nav.mtree a.tl', { hasText: '시스템 전체 ERD' }).click();
  await expect(p).toHaveURL(/\/model\?sys=1/, { timeout: 15_000 });
  await expect(p.locator('#sys-mini'), 'F-517 시스템 전체 ERD 미니맵(#sys-mini) 보임').toBeVisible({ timeout: 10_000 });
  await expect(p.locator('#cv-mini'), 'F-665 시스템 전체 ERD에서 캔버스 미니맵은 숨김(미니맵 하나)').toBeHidden();
});

// TP3037-02(T-P3-037 수정 1): 끌기 단언을 고치자 제품 결함이 드러나 끌기 부분만 떼어 fixme(D-091 — 단언 약화 금지 · 직렬 묶음의 뒤 시험은 계속 돈다)
test('[S-05] F-517 시스템 전체 ERD 미니맵 — 테두리를 끌면 보이는 범위가 끈 거리만큼 따라옴', async () => {
  test.fixme(true, 'F-517 제품 결함: 시스템 전체 ERD 미니맵(SystemView.tsx 75 onPointerDown)은 누른 점을 가운데로 옮기기만 하고 끌기(pointermove)를 따라가지 않음 — 목업 model.html 2076 · 2093 ~ 2097 테두리 끌기. 2026-12-10 실행: 누른 직후 {x:1276,y:910} 뒤 (30,20) 끌어도 테두리 그대로');
  test.setTimeout(60_000);
  const p = P.tmod;
  // F-517: 시스템 전체 ERD 미니맵 끌기
  await p.locator('nav.mtree a.tl', { hasText: '시스템 전체 ERD' }).click();
  await expect(p).toHaveURL(/\/model\?sys=1/, { timeout: 15_000 });
  // F-924 · F-931: F-665 고침(#cv data-sys — 캔버스 미니맵 숨김) 뒤 원래 강도로 — 시스템 미니맵(#sys-mini)을 지정해 잡고, 못 찾거나 끌어도 보이는 범위가 그대로면 실패
  const mm = p.locator('#sys-mini');
  await expect(mm, 'F-517 시스템 전체 ERD 미니맵(#sys-mini) 보임').toBeVisible({ timeout: 10_000 });
  // 미니맵 안 ‘보이는 범위’ 테두리(rect[data-frame])의 위치가 끌기로 바뀌는지
  // TP3037-02: 목업 model.html 2076 · 2093 ~ 2097 — 테두리 안을 누르면 그 자리에서 잡기만 하고(이동 없음), 끄는 동안 · 놓은 뒤 테두리가 끈 거리만큼 따라온다.
  // 기준 = 누른 ‘직후’ 위치 — 누르는 순간의 이동(클릭 = 가운데로)만으로는 통과하지 않는다. 위치는 화면 좌표(미니맵 크기 배율과 무관)
  const frame = mm.locator('rect[data-frame]');
  const framePos = async () => {
    const b = await frame.boundingBox();
    return b ? { x: Math.round(b.x), y: Math.round(b.y) } : null;
  };
  const box = await mm.boundingBox();
  const fbox = await frame.boundingBox();
  expect(box, 'F-517 미니맵 위치').not.toBeNull();
  expect(fbox, 'F-517 보이는 범위 테두리 위치').not.toBeNull();
  // 누를 곳 = 테두리와 미니맵이 겹치는 부분의 가운데(테두리 안)
  const ix0 = Math.max(box!.x, fbox!.x), iy0 = Math.max(box!.y, fbox!.y);
  const ix1 = Math.min(box!.x + box!.width, fbox!.x + fbox!.width), iy1 = Math.min(box!.y + box!.height, fbox!.y + fbox!.height);
  const sx = (ix0 + ix1) / 2, sy = (iy0 + iy1) / 2;
  const DX = 30, DY = 20;
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  const pressed = await framePos();
  expect(pressed, 'F-517 누른 직후 테두리').not.toBeNull();
  const moved = { x: pressed!.x + DX, y: pressed!.y + DY };
  const near = (q: { x: number; y: number } | null) => !!q && Math.abs(q.x - moved.x) <= 3 && Math.abs(q.y - moved.y) <= 3;
  await p.mouse.move(sx + DX, sy + DY, { steps: 5 });
  // 끄는 중(아직 놓지 않음) — 테두리가 끈 거리만큼 따라옴
  await expect.poll(async () => near(await framePos()), { message: `F-517 끄는 중 테두리 = 누른 직후 ${JSON.stringify(pressed)} + (${DX},${DY})`, timeout: 5_000 }).toBe(true);
  await p.mouse.up();
  // 놓은 뒤 — 그 자리 그대로
  await expect.poll(async () => near(await framePos()), { message: `F-517 놓은 뒤 테두리 = 누른 직후 + (${DX},${DY})`, timeout: 5_000 }).toBe(true);
  note(`F-517 시스템 미니맵 끌기 = 누른 직후 ${JSON.stringify(pressed)} → ${JSON.stringify(await framePos())} — 해소 창 토스트 문구는 중복 속성 해소 흐름이 S-05 밖이라 확인하지 않음`);
});


test('[S-05][F-391] ⑨ 프로토콜 — tmod · tmodin 같은 문서에 서로 다른 엔터티 동시 쓰기 = 둘 다 ACK · 다시 읽으면 둘 다(유실 · 중복 0) · tview 쓰기 read-only 거부 · 서버본 그대로', async () => {
  test.setTimeout(120_000);
  const [a, b] = await Promise.all([ws('tmod'), ws('tmodin')]);
  expect.soft(a.readOnly, 'tmod state.readOnly').toBe(false);
  expect.soft(b.readOnly, 'tmodin state.readOnly').toBe(false);
  // 같은 순간에 서로 다른 엔터티
  await Promise.all([Promise.resolve().then(() => write(a, 'S05외주')), Promise.resolve().then(() => write(b, 'S05내부'))]);
  await waitUntil(() => (a.acked > 0 || a.of('reject').length > 0) && (b.acked > 0 || b.of('reject').length > 0), 20_000, '두 쓰기의 ACK');
  expect.soft(a.of('reject'), 'tmod 거부 없음').toEqual([]);
  expect.soft(b.of('reject'), 'tmodin 거부 없음').toEqual([]);
  expect.soft(a.acked, 'tmod ACK').toBeGreaterThan(0);
  expect.soft(b.acked, 'tmodin ACK').toBeGreaterThan(0);
  // 방송으로 서로의 편집이 들어온다(같은 문서로 수렴)
  await waitUntil(() => liveItems(a.doc).entities.length === 2 && liveItems(b.doc).entities.length === 2, 15_000, '두 클라이언트 수렴').catch(() => undefined);
  expect.soft(liveItems(a.doc).entities.map((e) => e.name).sort(), 'tmod 문서').toEqual(['S05내부', 'S05외주']);
  expect.soft(liveItems(b.doc).entities.map((e) => e.name).sort(), 'tmodin 문서').toEqual(['S05내부', 'S05외주']);
  a.destroy();
  b.destroy();
  // 내구 저장(TP2407-05): 같은 서버에 다시 붙으면 메모리 문서를 읽을 수 있다 — collab 프로세스를 끝내고(트리째 강제 종료) 다시 띄운 뒤
  // DB에서 적재한 문서에 두 엔터티가 정확히 한 번씩 있어야 한다(ACK = 커밋 뒤, protocol.ts 37줄). 편집본(edit)의 스냅숏 API 404는 계약상 정상이라 쓰지 않는다
  await restartCollab();
  expect.soft(await serverNames('tmodin'), '재시작 뒤 서버본(DB 적재) = 둘 다 한 번씩').toEqual(['S05내부', 'S05외주']);
  // tview(역할 없음 · 내부): 연결은 되지만 조회 전용 — 쓰기 reject read-only, ACK 없음, 서버본 그대로
  const v = await ws('tview');
  expect.soft(v.readOnly, 'tview state.readOnly').toBe(true);
  write(v, 'S05조회만쓰기');
  await waitUntil(() => v.of('reject').length > 0 || v.acked > 0, 15_000, 'tview 쓰기 응답').catch(() => undefined);
  expect.soft(v.of('reject').map((r) => r.reason), 'tview 쓰기 거부 사유').toContain('read-only');
  expect.soft(v.acked, 'tview ACK 없음').toBe(0);
  v.destroy();
  await restartCollab();
  expect.soft(await serverNames('tmod'), 'tview 거부 뒤 재시작 — 서버본 그대로').toEqual(['S05내부', 'S05외주']);
});

test('[S-05] 목업 · BH 대조 판정 — 화면 단계 ①~⑧에서 모은 차이가 없어야 한다', async () => {
  for (const n of notes) console.log(`[관찰] ${n}`);
  expect(gaps, gaps.join('\n')).toEqual([]);
});
