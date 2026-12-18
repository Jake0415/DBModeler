// P2 끝 관문 보강(T-P2-G6B03) — 모델 화면 캔버스 동작 E2E: 속성 입력 · 자동완성 · 엔터티 표시 · 표시 단계 · 관계선 · 관계 만들기 ·
//   중복 속성 해소 창 · 자식 고르기 · 메모 · 엔터티 삭제 · 키보드 · 확대 막대(BH-model-160 ~ 231 중 지시서 행).
// 기대 근거(목업 = 사양): docs/impl/trace/behaviors/model.json 각 행의 expected(목업 model.html · assets/app.js에서 뽑은 문장) — 구현에서 기대를 베끼지 않는다.
//   문구는 그 행의 expected 문장 그대로, 숫자(30 · 20 · 1.2배 · 15 ~ 200% · 16px · 0.15초 · 11/9px)도 expected 그대로.
// 데이터: tadm이 API로 시스템 ERP · 묶음마다 새 업무 영역(D-043, 고유 이름). 모델 내용은 화면(tmod — 모델러, 담당 ERP)으로만 만든다. API는 확인(GET)에만.
// 공동 편집: 이 파일이 collab을 띄운다(model-history.spec.ts와 같은 꼴 — API · 웹은 playwright.config가 채운 COLLAB_PORT · COLLAB_RPC_URL ·
//   COLLAB_RPC_SECRET_FILE을 받는다). 구현이 기대와 다르면 시험은 실패로 둔다(skip · fixme · 기대 완화 없음).
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { addEntity, addView, transactAtomic } from '../../packages/model-doc/src/index';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { openAs, submitBasket } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'only-on-failure', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ timeout: 120_000 });

const ROOT = resolve(__dirname, '../..');
const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let mod: Page | null = null;
let view: Page | null = null;

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    await mod?.context().close();
    await view?.context().close();
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

/* ───────── collab(고정 포트 — API · 웹이 받은 값) ───────── */
function collabEnvProblem(): string | null {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) return '환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE이 필요합니다';
  const u = new URL(url);
  if (!['127.0.0.1', 'localhost'].includes(u.hostname) || !u.port) return `환경: COLLAB_RPC_URL은 이 컴퓨터의 고정 포트여야 합니다(${u.host})`;
  if (!isAbsolute(file)) return '환경: COLLAB_RPC_SECRET_FILE은 절대 경로여야 합니다';
  const rel = relative(resolve(ROOT, 'test-results'), resolve(file));
  if (rel.startsWith('..') || resolve(file) === resolve(ROOT, 'test-results')) return '환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래여야 합니다';
  return null;
}
async function startFixedCollab(): Promise<CollabHandle> {
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(process.env.COLLAB_RPC_SECRET_FILE!);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: new URL(process.env.COLLAB_RPC_URL!).port, COLLAB_RPC_SECRET_FILE: secretFile },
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
  const port = Number(process.env.COLLAB_PORT);
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
}

/* ───────── 데이터(API — 시스템 · 영역만) ───────── */
async function ensureSystem(api: APIRequestContext, code: string, name: string, dbms: string) {
  if ((await api.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
  expect(r.status(), `시스템 ${code} 만들기 — ${await r.text()}`).toBe(201);
}
async function mkArea(name: string): Promise<string> {
  const r = await adm!.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `${name}-${randomUUID().slice(0, 6)}` } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

/** 사전 바구니(화면)로 엔터티 용어 신청 → 결재 문서 번호 */
async function requestEntityTerm(p: Page, name: string, abbr: string, why: string): Promise<string> {
  await p.goto('/dictionary');
  const panel = p.getByRole('complementary', { name: '바구니 · 신청하기' });
  if (!(await panel.isVisible())) await p.locator('#b-req').click();
  await expect(panel).toBeVisible();
  if (await panel.locator('.rq-form[data-rq="entity"]').isHidden()) await panel.locator('[data-rq="entity"].chip').click();
  await p.locator('#en-name').fill(name);
  // 목업 dictionary.html 119 ~ 121: 영문약어명은 자동 분석 결과(#en-res)로 정해지고 입력 칸이 없다 — 분석 준비 전에만 #en-abbr 직접 입력 칸이 나온다(RequestPanel)
  const res = p.locator('#en-res');
  await expect(res.or(p.locator('#en-abbr')).first(), '엔터티 용어 폼').toBeVisible();
  if (await p.locator('#en-abbr').isVisible()) await p.locator('#en-abbr').fill(abbr);
  else await expect(res, `엔터티 용어 ‘${name}’ 분석 결과 약어 ${abbr}`).toContainText(abbr, { timeout: 15_000 });
  await p.locator('#add-entity').click();
  await expect(p.locator('#q-body tr[data-key]').filter({ hasText: name }), `엔터티 용어 ‘${name}’ 바구니에 담김`).toHaveCount(1, { timeout: 15_000 });
  return submitBasket(p, why);
}
/** 결재(API) — DA(tda) → 최종(town) 차례로 승인해 끝냄 */
async function approveAll(id: string): Promise<void> {
  for (const who of ['tda', 'town']) {
    const api = await apiAs(BASE, who);
    try {
      const g = await api.get(`/api/v1/approvals/${encodeURIComponent(id)}`);
      expect(g.status(), `${who} 문서 조회`).toBe(200);
      const d = (await g.json()) as { rev: number; step: string };
      if (d.step === 'done') return;
      const r = await api.post(`/api/v1/approvals/${encodeURIComponent(id)}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'G6B03 준비 승인' } });
      expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
      if (((await r.json()) as { step: string }).step === 'done') return;
    } finally {
      await api.dispose();
    }
  }
  throw new Error(`결재 ${id}가 끝나지 않았습니다`);
}

/**
 * 엔터티 용어(단어 조합 — 시드 단어) 준비: 활성 용어가 이미 있으면 그대로, 없으면 tmod가 API로 신청하고 결재(API)로 끝낸다 → 엔터티 물리명이 생긴다.
 * 약어 규칙은 서버 신청 검사가 ‘단어 약어 조합 <약어>여야 함’으로 알려 주면 그 약어로 한 번 더(model-g6b02와 같은 준비)
 */
async function ensureEntityTerm(parts: string[]): Promise<string> {
  const name = parts.join('');
  const api = await apiAs(BASE, 'tmod');
  try {
    const found = await api.get(`/api/v1/dictionary/search?kind=entity-term&q=${encodeURIComponent(name)}&limit=20`);
    if (found.ok()) {
      const hit = ((await found.json()) as { items: Array<{ name: string; status: string }> }).items.find((x) => x.name === name && x.status === 'active');
      if (hit) return name;
    }
    const abbrs: string[] = [];
    for (const w of parts) {
      const r = await api.get(`/api/v1/dictionary/search?kind=word&q=${encodeURIComponent(w)}&limit=20`);
      expect(r.status(), `단어 ${w} 검색`).toBe(200);
      const a = ((await r.json()) as { items: Array<{ name: string; abbr: string; status: string }> }).items.find((x) => x.name === w && x.status === 'active')?.abbr;
      expect(a, `준비: 단어 ‘${w}’가 사전(시드)에 있어야 함`).toBeTruthy();
      abbrs.push(a!);
    }
    let abbr = abbrs.join('_');
    const send = () =>
      api.post('/api/v1/approvals', {
        headers: { 'idempotency-key': randomUUID() },
        data: { type: 'dict', basket: `G6B03-${randomUUID()}`, title: `엔터티 용어 ${name}`, why: 'G6B03 194 물리명 준비', items: [{ key: randomUUID(), kind: 'entity-term', op: 'add', name, abbr, parts, after: { description: `${name} 시험용 엔터티 용어` } }] },
      });
    let r = await send();
    if (r.status() === 400) {
      const m = /단어 약어 조합 ([A-Z0-9_]+)여야 함/.exec(await r.text());
      if (m) {
        abbr = m[1];
        r = await send();
      }
    }
    expect(r.status(), `엔터티 용어 ${name} 신청 — ${await r.text()}`).toBe(201);
    await approveAll(((await r.json()) as { id: string }).id);
    return name;
  } finally {
    await api.dispose();
  }
}

/* ───────── 화면 도우미 ───────── */
const toast = (p: Page, text: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: text });
const cv = (p: Page) => p.locator('#cv');
const nodes = (p: Page) => p.locator('.react-flow__node-entity .node');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ent = (p: Page, name: string) => nodes(p).filter({ has: p.locator('.nh .title', { hasText: new RegExp(`^${esc(name)}$`) }) });
const attr = (e: Locator, name: string) => e.locator('.ar[data-a]').filter({ has: e.page().locator('.n', { hasText: new RegExp(`^${esc(name)}( \\(FK\\))?$`) }) });
const attrIn = (p: Page) => p.getByRole('combobox', { name: '속성 이름' });
const opts = (p: Page) => p.getByRole('listbox', { name: '용어 제안' }).getByRole('option');
/** 자동완성의 실제 용어 행의 용어명 칸(첫 칸의 첫 글자 마디 — 배지 · 도메인 · 약어 제외). 추가 행(비슷한 용어 · 돌아가기 · 후보 등록 · 그대로 입력)은 뺀다 */
const termNames = (p: Page) =>
  opts(p).evaluateAll((os) =>
    os
      .map((o) => (o.firstElementChild?.firstChild?.textContent ?? '').trim())
      .filter((t) => t && !/^(비슷한 용어|← |단어 후보 등록|＋ )/.test(t)),
  );
const edges = (p: Page) => p.locator('g[data-rel]');
const zl = (p: Page) => p.locator('#zl');

async function openModel(p: Page, areaId: string): Promise<void> {
  await p.goto(`/model?area=${areaId}`);
  await expect(cv(p)).toBeVisible();
  await expect(p.locator('#savest')).toBeVisible({ timeout: 30_000 });
  await expect(p.locator('.cv-toolbar')).toBeVisible();
}
async function savedServer(p: Page): Promise<void> {
  await expect(p.getByText(/저장됨\(서버\)/).first()).toBeVisible({ timeout: 30_000 });
}
/**
 * 처음 물리 기준(목업 2764 · 2924) — 빈 영역에 그린 작업본은 기준이 없어(내용 0이면 잡지 않음) 다음에 열 때 화면이 기준을 잡고, 그동안 편집을 보류한다(TP6R06-03).
 * 시험이 그 보류에 걸리지 않게 준비 단계에서 다시 열어 기준을 잡게 하고, 서버(GET phys-basis)에 기준과 본문이 저장된 것을 확인한다(TP6G6R1-01)
 */
async function basisReady(p: Page, areaId: string): Promise<void> {
  await openModel(p, areaId);
  const vr = await p.request.get(`/api/v1/areas/${areaId}/versions`);
  expect(vr.status(), `버전 목록 — ${await vr.text()}`).toBe(200);
  const v = ((await vr.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit');
  expect(v, '작업 버전(edit)').toBeTruthy();
  await expect
    .poll(async () => {
      const r = await p.request.get(`/api/v1/areas/${areaId}/versions/${v!.ver}/phys-basis`);
      const b = r.ok() ? ((await r.json()) as { basis?: { hash?: string } | null; model?: unknown }) : null;
      return b?.basis?.hash && b.model ? b.basis.hash : null;
    }, { message: '처음 물리 기준(기준 · 본문)', timeout: 30_000 })
    .not.toBeNull();
}
/** #cv 안 상대 좌표 클릭 */
async function clickCv(p: Page, x: number, y: number): Promise<void> {
  const b = (await cv(p).boundingBox())!;
  await p.mouse.click(b.x + x, b.y + y);
}
/** 속성 한 개 입력 — term이면 그 용어 행이 보일 때까지 기다렸다 Enter(정확히 같은 용어 고름), 아니면 ‘그대로 입력’ 행을 골라 확정 */
async function typeAttr(p: Page, name: string, o: { term?: boolean; shift?: boolean } = {}): Promise<void> {
  const inp = attrIn(p);
  await expect(inp).toBeVisible();
  await inp.fill(name);
  if (o.term) {
    await expect(opts(p).filter({ hasText: new RegExp(`^${esc(name)} `) }).first()).toBeVisible({ timeout: 15_000 });
    await inp.press(o.shift ? 'Shift+Enter' : 'Enter');
  } else {
    const raw = opts(p).filter({ hasText: `＋ ‘${name}’ 그대로 입력` });
    await expect(raw).toBeVisible({ timeout: 15_000 });
    await raw.dispatchEvent('mousedown');
  }
}
/** 열린 속성 입력 행 닫기(Esc) — 확정 직후 이어 열린 행이 다시 그려지는 사이에 누른 Esc를 놓치지 않게 닫힐 때까지 */
async function closeAttrIn(p: Page): Promise<void> {
  await expect(async () => {
    if (await attrIn(p).count()) await attrIn(p).press('Escape', { timeout: 2_000 }).catch(() => undefined);
    await expect(attrIn(p)).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}
interface EntSpec { name: string; x: number; y: number; pk?: { name: string; term?: boolean }; attrs?: Array<{ name: string; term?: boolean }> }
/** 화면으로 엔터티 그리기 — [엔터티] 도구 → 캔버스 클릭 → 이름 Enter → 식별자 → 속성들 → Esc */
async function draw(p: Page, s: EntSpec): Promise<Locator> {
  await p.locator('.cv-toolbar').getByRole('button', { name: /^엔터티/ }).click();
  await clickCv(p, s.x, s.y);
  const nm = p.getByRole('combobox', { name: '엔터티 이름' });
  await expect(nm).toBeVisible();
  await nm.fill(s.name);
  await nm.press('Enter');
  const e = ent(p, s.name);
  await expect(e).toHaveCount(1, { timeout: 15_000 });
  await expect(attrIn(p)).toBeVisible();
  if (s.pk) {
    await typeAttr(p, s.pk.name, { term: s.pk.term });
    await expect(attr(e, s.pk.name)).toHaveCount(1, { timeout: 15_000 });
  }
  for (const a of s.attrs ?? []) {
    await typeAttr(p, a.name, { term: a.term });
    await expect(attr(e, a.name)).toHaveCount(1, { timeout: 15_000 });
  }
  await closeAttrIn(p);
  return e;
}
/**
 * 엔터티 선택 — 키보드 포커스(BH-model-220: 포커스된 엔터티가 선택된다).
 * 마우스 클릭 선택은 이 실행에서 막힌다(엔터티 노드 pointer-events: none — 클릭이 React Flow 판으로 감). 그 결함은 클릭이 동작의 핵심인 행
 * (162 · 191 · 192)이 마우스로 그대로 확인해 실패로 남기고, 다른 행은 키보드 경로로 그 행의 기대를 확인한다.
 */
async function pick(p: Page, name: string): Promise<void> {
  await ent(p, name).focus();
  await expect(p.locator('#sel-info')).toHaveText(`선택: ${name}`);
}
/** 마우스로 엔터티 머리 클릭 */
async function clickEnt(p: Page, name: string): Promise<void> {
  await ent(p, name).locator('.nh .title').click({ timeout: 5_000 });
}
/** 관계 도구(도구 막대 관계 ▾ 메뉴) 켜기(종류: nonid 비식별 · id 식별 · one 1:1 · mn M:N) */
async function relTool(p: Page, kind: 'nonid' | 'id' | 'one' | 'mn'): Promise<void> {
  await p.locator('#relbtn').click();
  await expect(p.locator('#relmenu')).toBeVisible();
  await p.locator(`#relmenu [data-rt="${kind}"]`).click();
  await expect(p.locator('#relmenu')).toHaveCount(0);
}
/** 관계 만들기 — 키보드 경로(BH-model-203 · 205): 부모 선택 → R → 종류 1 · 2 · 3 → 자식 고르기(자기 자신 = 재귀) */
async function link(p: Page, kind: 'nonid' | 'id' | 'one', from: string, to: string): Promise<void> {
  await pick(p, from);
  await p.keyboard.press('r');
  const dlg = p.locator('#cpick');
  await expect(dlg).toBeVisible();
  await p.keyboard.press(kind === 'nonid' ? '1' : kind === 'id' ? '2' : '3');
  await dlg.getByRole('option', { name: from === to ? `${to} (재귀)` : to, exact: true }).click();
  await expect(dlg).toHaveCount(0);
}
/** 속성 이름 고치기 시작 — 우측 패널 속성 표의 그 행에서 F2(캔버스 입력 칸이 열림) */
async function renameAttr(p: Page, entName: string, attrName: string): Promise<void> {
  await pick(p, entName);
  const row = p.locator(`#rp tr[data-a][aria-label^="${attrName}"]`).first();
  await row.focus();
  await row.press('F2');
  await expect(attrIn(p)).toBeVisible();
}
/** 캔버스에 포커스를 두고 키 */
async function cvKey(p: Page, key: string): Promise<void> {
  await cv(p).focus();
  await p.keyboard.press(key);
}
const zoomPct = async (p: Page) => Number((await zl(p).innerText()).replace('%', ''));
/** 배율을 100%에서 dir 방향으로 n번 */
async function zoomSteps(p: Page, n: number, dir: '+' | '-'): Promise<void> {
  await zl(p).click();
  for (let i = 0; i < n; i++) await p.locator(dir === '+' ? '#zi' : '#zo').click();
}
/** 한글 조합 중 키(isComposing · keyCode 229 — 입력기가 보내는 키 이벤트 그대로) */
async function composingKey(inp: Locator, key: 'Enter' | 'Escape'): Promise<void> {
  await inp.evaluate((el, k) => {
    const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, isComposing: true });
    Object.defineProperty(ev, 'keyCode', { get: () => 229 });
    el.dispatchEvent(ev);
  }, key);
}

/* ───────── 공통 준비 ───────── */
test.beforeAll('준비 — collab · 시스템 ERP · tmod(모델러) · tview(역할 없음) 컨텍스트', async ({ browser }) => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  await ensureSystem(adm, 'ERP', '통합ERP', 'Oracle');
  mod = await (async () => {
    const pg = await openAs(browser, BASE, 'tmod');
    await pg.setViewportSize({ width: 1920, height: 1080 });
    return pg;
  })();
  view = await openAs(browser, BASE, 'tview');
  await view.setViewportSize({ width: 1920, height: 1080 });
});

/* ═════════ 1. 속성 입력 · 자동완성 ═════════ */
test.describe('속성 입력 · 자동완성(tmod — model.edit, 작업 중 버전)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    area = await mkArea('G6B03 자동완성');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true }, attrs: [{ name: '쀍비고' }] });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });

  test('[BH-model-160] 한글 조합 중 Enter · Esc는 입력기에만 — 엔터티 이름 · 속성 이름 모두 확정 · 취소되지 않는다', async () => {
    const p = mod!;
    await openModel(p, area);
    // 엔터티 이름 — 새 엔터티 입력
    await p.locator('.cv-toolbar').getByRole('button', { name: /^엔터티/ }).click();
    await clickCv(p, 800, 600);
    const nm = p.getByRole('combobox', { name: '엔터티 이름' });
    await nm.fill('조합중엔터티');
    await composingKey(nm, 'Enter');
    await composingKey(nm, 'Escape');
    await expect(nm, '조합 중 Enter · Esc 뒤에도 이름 입력 칸이 그대로').toBeVisible();
    await expect(nm).toHaveValue('조합중엔터티');
    await expect(ent(p, '조합중엔터티'), '조합 중 Enter로 엔터티가 만들어지지 않음').toHaveCount(0);
    await nm.press('Escape');
    await expect(nm).toHaveCount(0);
    // 속성 이름 — 선택 후 Enter로 연 입력 행
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    const inp = attrIn(p);
    await expect(inp).toBeVisible();
    await inp.fill('조합중속성');
    await composingKey(inp, 'Enter');
    await composingKey(inp, 'Escape');
    await expect(inp, '조합 중 Enter · Esc 뒤에도 속성 입력 칸이 그대로').toBeVisible();
    await expect(inp).toHaveValue('조합중속성');
    await expect(attr(ent(p, '고객'), '조합중속성')).toHaveCount(0);
    await inp.press('Escape');
  });

  test('[BH-model-161] 엔터티 선택 후 Enter · Alt+Enter · Insert → 그 엔터티 끝에 ‘속성명 입력 · Enter’ 행 + 자동완성 + 왼쪽 사전 탭', async () => {
    const p = mod!;
    await openModel(p, area);
    for (const key of ['Enter', 'Alt+Enter', 'Insert']) {
      await pick(p, '고객');
      await cvKey(p, key);
      const e = ent(p, '고객');
      const inp = e.getByRole('combobox', { name: '속성 이름' });
      await expect(inp, `${key} — 고른 엔터티 안에 입력 행`).toBeVisible();
      await expect(inp).toHaveAttribute('placeholder', '속성명 입력 · Enter');
      // 끝에 — 입력 행이 마지막 속성(쀍비고) 뒤
      const order = await e.evaluate((n) => [...n.querySelectorAll('.ar')].map((r) => (r.querySelector('input') ? '#입력' : (r.querySelector('.n')?.textContent ?? ''))));
      expect(order.indexOf('#입력'), `${key} — 입력 행이 엔터티 끝`).toBe(order.length - 1);
      await inp.fill('고객');
      await expect(opts(p).first(), `${key} — 자동완성 목록`).toBeVisible({ timeout: 15_000 });
      await expect(p.locator('#side #dict-q'), `${key} — 왼쪽 열의 사전 탭이 함께 열림`).toBeVisible();
      await inp.press('Escape');
    }
  });

  test('[BH-model-162] 속성 행 두 번 클릭 → 그 속성 이름 입력 칸(기존 값 유지)', async () => {
    const p = mod!;
    await openModel(p, area);
    await attr(ent(p, '고객'), '쀍비고').dblclick({ timeout: 5_000 });
    const inp = ent(p, '고객').getByRole('combobox', { name: '속성 이름' });
    await expect(inp).toBeVisible();
    await expect(inp).toHaveValue('쀍비고');
    await inp.press('Escape');
  });

  test('[BH-model-163] 글자 입력 → 포함 용어 30개까지(이름 · 출처 · 도메인 · 약어) · 정확한 용어가 없으면 비슷한 용어 · 단어 후보 등록 · 그대로 입력 행', async () => {
    const p = mod!;
    await openModel(p, area);
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    const inp = attrIn(p);
    const terms = opts(p).filter({ hasNotText: /비슷한 용어|단어 후보 등록|그대로 입력/ });
    // 시드 공통 사전에 ‘번호’를 포함하는 용어는 수백 개 — 30개까지만, 용어명 칸 자체가 입력을 포함(TPG6B03-01)
    await inp.fill('번호');
    await expect(terms.first()).toBeVisible({ timeout: 15_000 });
    await expect(terms).toHaveCount(30);
    for (const n of await termNames(p)) expect(n, `용어명 ‘${n}’이 입력 ‘번호’를 포함`).toContain('번호');
    // 행 내용: 이름 · 출처 배지 · 도메인 · 약어(고객번호 = 공통 · 번호V10 · CUST_NO)
    await inp.fill('고객번호');
    const row = terms.filter({ hasText: /^고객번호 / });
    await expect(row).toHaveCount(1, { timeout: 15_000 });
    expect(await termNames(p), '용어명 칸').toContain('고객번호');
    await expect.soft(row, '출처 배지(공통)').toContainText('공통');
    await expect.soft(row, '도메인').toContainText('번호V10');
    await expect.soft(row, '약어').toContainText('CUST_NO');
    // 개인정보 표시: 시드 사전에 개인정보 도메인(보안 속성)이 하나도 없어 이 실행에서는 확인할 용어가 없다(보고에 ‘준비 데이터 없음’)
    // 정확히 같은 용어가 없는 입력 — 아래에 세 줄
    await inp.fill('고객쀍');
    await expect(opts(p).filter({ hasText: /^비슷한 용어 \d+\+?개 보기/ })).toHaveCount(1, { timeout: 15_000 });
    await expect(opts(p).filter({ hasText: /^단어 후보 등록 — ‘.*쀍.*’$/ })).toHaveCount(1);
    await expect(opts(p).filter({ hasText: '＋ ‘고객쀍’ 그대로 입력(미준수로 집계)' })).toHaveCount(1);
    await inp.press('Escape');
  });

  test('[BH-model-164] ↑ · ↓ → 목록의 모든 행(추가 행 포함) 사이를 움직인다 — 첫 행에서 시작 · 양 끝에서 멈춤(model.html 1656 · 1676 · 1921–1922)', async () => {
    const p = mod!;
    await openModel(p, area);
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    const inp = attrIn(p);
    // 용어 행 + 추가 행(비슷한 용어 · 후보 등록 · 그대로 입력)이 함께 있는 입력
    await inp.fill('고객번');
    const all = opts(p);
    await expect(all.filter({ hasText: '그대로 입력' })).toHaveCount(1, { timeout: 15_000 });
    await expect(all.filter({ hasText: /^고객번호 / }), '용어 행이 도착할 때까지').toHaveCount(1, { timeout: 15_000 });
    const texts = await all.allInnerTexts();
    const n = texts.length;
    expect(n, '용어 행과 추가 행이 함께').toBeGreaterThanOrEqual(2);
    expect(texts.some((t) => !/^(비슷한 용어|단어 후보 등록|＋ )/.test(t)), '용어 행이 하나 이상').toBe(true);
    const on = p.getByRole('listbox', { name: '용어 제안' }).locator('[role="option"][aria-selected="true"]');
    await expect(on, '처음 = 첫 행이 골라진 상태').toHaveText(texts[0]!);
    for (let i = 1; i < n; i++) {
      await inp.press('ArrowDown');
      await expect(on).toHaveText(texts[i]!);
    }
    await expect(on, '마지막 = 추가 행(그대로 입력)').toContainText('그대로 입력');
    await inp.press('ArrowDown');
    await expect(on, '↓ 아래 끝에서 멈춤').toContainText('그대로 입력');
    for (let i = n - 2; i >= 0; i--) {
      await inp.press('ArrowUp');
      await expect(on).toHaveText(texts[i]!);
    }
    await inp.press('ArrowUp');
    await expect(on, '↑ 위 끝에서 멈춤').toHaveText(texts[0]!);
    await inp.press('Escape');
  });

  test('[BH-model-168] ‘비슷한 용어 <n>개 보기’ → 두 글자 조각이 겹치는 용어 20개까지 + ‘← ‘<입력>’ 포함 용어로 돌아가기’', async () => {
    const p = mod!;
    await openModel(p, area);
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    const inp = attrIn(p);
    await inp.fill('고객쀍');
    // ‘비슷한 용어 20+개 보기’(20개 이상이면 +)도 인식(TPG6B03-05)
    const sim = opts(p).filter({ hasText: /^비슷한 용어 \d+\+?개 보기/ });
    await expect(sim).toHaveCount(1, { timeout: 15_000 });
    await sim.dispatchEvent('mousedown');
    const back = opts(p).filter({ hasText: '← ‘고객쀍’ 포함 용어로 돌아가기' });
    await expect(back).toHaveCount(1, { timeout: 15_000 });
    // 실제 용어 행만 센다 — 돌아가기 · 후보 등록 · 그대로 입력 행은 남아 있어도 된다(model.html 1662–1674)
    const names = await termNames(p);
    expect(names.length, '비슷한 용어 1 ~ 20개').toBeGreaterThan(0);
    expect(names.length).toBeLessThanOrEqual(20);
    // 용어명이 입력의 두 글자 조각(고객 · 객쀍) 중 하나를 포함
    for (const t of names) expect(/고객|객쀍/.test(t), `용어명 ‘${t}’ — 두 글자 조각 겹침`).toBe(true);
    await back.dispatchEvent('mousedown');
    await expect(opts(p).filter({ hasText: '그대로 입력' })).toHaveCount(1);
    await inp.press('Escape');
  });

  test('[BH-model-169] ‘＋ ‘<입력>’ 그대로 입력’ · 맞는 용어 없이 Enter → 입력 그대로 저장 + 토스트 ‘용어 없이 입력했습니다 — 미준수로 집계됩니다’', async () => {
    const p = mod!;
    await openModel(p, area);
    const e = ent(p, '고객');
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    await typeAttr(p, '쀍그대로');
    await expect(attr(e, '쀍그대로')).toHaveCount(1);
    await expect(toast(p, '용어 없이 입력했습니다 — 미준수로 집계됩니다')).toBeVisible();
    // 맞는 용어 없이 Enter
    const inp = attrIn(p);
    await inp.fill('쀍엔터만');
    await expect(opts(p).filter({ hasText: '그대로 입력' })).toHaveCount(1, { timeout: 15_000 });
    await inp.press('Shift+Enter');
    await expect(attr(e, '쀍엔터만')).toHaveCount(1);
    await expect(toast(p, '용어 없이 입력했습니다 — 미준수로 집계됩니다').last()).toBeVisible();
  });

  test('[BH-model-171] 새 속성 Enter → 다음 입력 행이 이어 열림 · Shift+Enter는 이어 열지 않음 · 이름 고치기도 이어 열지 않음', async () => {
    const p = mod!;
    await openModel(p, area);
    const e = ent(p, '고객');
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    await attrIn(p).fill('쀍이어1');
    await expect(opts(p).filter({ hasText: '그대로 입력' })).toHaveCount(1, { timeout: 15_000 });
    await attrIn(p).press('Enter');
    await expect(attr(e, '쀍이어1')).toHaveCount(1);
    await expect(attrIn(p), 'Enter — 다음 입력 행이 바로').toBeVisible();
    await expect(attrIn(p)).toHaveValue('');
    await attrIn(p).fill('쀍이어2');
    await expect(opts(p).filter({ hasText: '그대로 입력' })).toHaveCount(1, { timeout: 15_000 });
    await attrIn(p).press('Shift+Enter');
    await expect(attr(e, '쀍이어2')).toHaveCount(1);
    await expect(attrIn(p), 'Shift+Enter — 이어 열지 않음').toHaveCount(0);
    // 이름 고치기
    await renameAttr(p, '고객', '쀍이어2');
    await attrIn(p).fill('쀍이어2고침');
    await expect(opts(p).filter({ hasText: '그대로 입력' })).toHaveCount(1, { timeout: 15_000 });
    await attrIn(p).press('Enter');
    await expect(attr(e, '쀍이어2고침')).toHaveCount(1);
    await expect(attrIn(p), '이름 고치기 — 이어 열지 않음').toHaveCount(0);
  });

  test('[BH-model-172] 입력 중 Esc → 새 행은 버림 · 이름 고치기는 원래 값(되돌리기 기록 없음)', async () => {
    const p = mod!;
    await openModel(p, area);
    const e = ent(p, '고객');
    // 직전 편집 = 속성 추가(되돌리기 기록 하나)
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    await typeAttr(p, '쀍에스크', { shift: true });
    await expect(attr(e, '쀍에스크')).toHaveCount(1);
    await closeAttrIn(p);
    const before = await e.locator('.ar[data-a]').count();
    // 새 행 Esc
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    await attrIn(p).fill('쀍버릴행');
    await attrIn(p).press('Escape');
    await expect(attrIn(p)).toHaveCount(0);
    await expect(attr(e, '쀍버릴행'), '새 행은 버림').toHaveCount(0);
    await expect(e.locator('.ar[data-a]')).toHaveCount(before);
    // 이름 고치기 Esc
    await renameAttr(p, '고객', '쀍에스크');
    await attrIn(p).fill('쀍바뀐이름');
    await attrIn(p).press('Escape');
    await expect(attr(e, '쀍에스크'), '원래 값으로').toHaveCount(1);
    await expect(attr(e, '쀍바뀐이름')).toHaveCount(0);
    // 되돌리기 기록 없음 — Ctrl+Z는 그 앞의 편집(속성 추가)을 되돌린다
    await cvKey(p, 'Control+z');
    await expect(attr(e, '쀍에스크'), 'Ctrl+Z = 직전 기록(속성 추가)이 되돌려짐').toHaveCount(0);
    await cvKey(p, 'Control+y');
    await expect(attr(e, '쀍에스크')).toHaveCount(1);
  });

  test('[BH-model-173] 이름을 바꾸지 않고 확정 → 아무것도 바뀌지 않고 되돌리기 기록도 남지 않음', async () => {
    const p = mod!;
    await openModel(p, area);
    const e = ent(p, '고객');
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    await typeAttr(p, '쀍그대로확정', { shift: true });
    await expect(attr(e, '쀍그대로확정')).toHaveCount(1);
    await closeAttrIn(p);
    await renameAttr(p, '고객', '쀍그대로확정');
    await expect(attrIn(p)).toHaveValue('쀍그대로확정');
    await attrIn(p).press('Enter');
    await expect(attrIn(p)).toHaveCount(0);
    await expect(attr(e, '쀍그대로확정')).toHaveCount(1);
    await expect(toast(p, /이름을 바꿨습니다|용어 없이 입력했습니다/).filter({ hasText: '쀍그대로확정' }), '바뀐 것이 없다는 듯 토스트 없음').toHaveCount(0);
    await cvKey(p, 'Control+z');
    await expect(attr(e, '쀍그대로확정'), 'Ctrl+Z = 그 앞의 기록(속성 추가)').toHaveCount(0);
    await cvKey(p, 'Control+y');
    await expect(attr(e, '쀍그대로확정')).toHaveCount(1);
  });
});

/* ═════════ 2. FK · PK 이름을 용어로(166 · 167) ═════════ */
test.describe('FK · PK 속성 이름을 용어로 바꾸기', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    area = await mkArea('G6B03 FK이름');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true } });
    await draw(mod!, { name: '주문', x: 520, y: 140, pk: { name: '주문번호', term: true } });
    await link(mod!, 'nonid', '고객', '주문');
    await expect(attr(ent(mod!, '주문'), '고객번호')).toHaveCount(1, { timeout: 15_000 });
    // 167용 별도 쌍(166이 자식 FK를 바꿔도 겹치지 않게)
    await draw(mod!, { name: '거래처', x: 150, y: 520, pk: { name: '고객번호', term: true } });
    await draw(mod!, { name: '계약', x: 520, y: 520, pk: { name: '주문번호', term: true } });
    await link(mod!, 'nonid', '거래처', '계약');
    await expect(attr(ent(mod!, '계약'), '고객번호')).toHaveCount(1, { timeout: 15_000 });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });
  /** 속성의 세 값 — 물리명(논리 보기 오른쪽) · 타입(통합 보기 오른쪽 칸) · 도메인(우측 패널 속성 표) */
  async function facts(p: Page, entName: string, attrName: string): Promise<{ phys: string; type: string; dom: string }> {
    await p.locator('#lp button[data-v="L"]').click();
    const phys = (await attr(ent(p, entName), attrName).locator('.p').innerText()).trim();
    await pick(p, entName);
    const dom = (await p.locator(`#rp tr[data-a][aria-label^="${attrName}"]`).first().innerText()).replace(/\s+/g, ' ');
    const A = p.locator('#lp button[data-v="A"]');
    await expect(A).toBeEnabled({ timeout: 15_000 });
    await A.click();
    const type = (await attr(ent(p, entName), attrName).locator('.p').innerText()).trim();
    await p.locator('#lp button[data-v="L"]').click();
    return { phys, type, dom };
  }

  test('[BH-model-166] FK 속성 이름을 용어로 → 새 용어의 이름 · 물리명은 적용, 타입 · 도메인 · 보안 속성 · 부모 키 짝은 부모를 따름 + 토스트 끝 ‘· FK라 타입·도메인·보안 속성은 부모를 따릅니다’(model.html 576 · 1688–1694)', async () => {
    const p = mod!;
    await openModel(p, area);
    const child = ent(p, '주문');
    await expect(attr(child, '고객번호')).toContainText('(FK)');
    // 부모 키 = 고객번호(CUST_NO · 번호V10 · VARCHAR(10)) → 새 용어 = 고객명(CUST_NM · 명V100 · VARCHAR(100)) — 세 값이 모두 서로 다르다
    const before = await facts(p, '주문', '고객번호');
    // 통합 보기 타입 칸은 이 실행에서 시스템 매핑 결함으로 ‘— 타입 미정’일 수 있다(178) — soft로 기록하고 도메인 · 물리명 판정은 계속
    expect.soft(before.type, '바꾸기 전 FK 타입 = 부모 키 타입(길이 10)').toMatch(/\(10\)/);
    await renameAttr(p, '주문', '고객번호');
    await attrIn(p).fill('고객명');
    await expect(opts(p).filter({ hasText: /^고객명 / }).first()).toBeVisible({ timeout: 15_000 });
    await attrIn(p).press('Enter');
    await expect.soft(toast(p, '· FK라 타입·도메인·보안 속성은 부모를 따릅니다'), '토스트 끝 문구').toBeVisible({ timeout: 15_000 });
    const renamed = attr(child, '고객명');
    await expect(renamed, '이름은 새 용어').toHaveCount(1);
    await expect(renamed, '부모 키 짝 그대로(FK)').toContainText('(FK)');
    const after = await facts(p, '주문', '고객명');
    expect.soft(after.phys, '물리명 = 새 용어의 물리명(CUST_NM — 1690 fromTerm)').toBe('CUST_NM');
    expect.soft(after.type, '타입 = 부모 키 타입 그대로(길이 10, 새 용어 100 아님)').toMatch(/\(10\)/);
    expect.soft(after.dom, '도메인 = 부모 키 도메인(번호V10)').toContain('번호V10');
    expect.soft(after.dom, '도메인이 새 용어 것(명V100)이 아님').not.toContain('명V100');
    // 부모 키 짝 — 관계는 그대로 FK 1개(고객 → 주문)
    await expect(edges(p)).toHaveCount(2);
  });

  test('[BH-model-167] PK 이름을 바꿔 물리명 · 타입이 달라지면 자식 FK도 같은 물리명 · 타입 · 도메인으로 + 토스트 ‘자식 FK <n>개도 <물리명>(으)로 맞췄습니다’(model.html 1695–1696)', async () => {
    const p = mod!;
    await openModel(p, area);
    const parent = ent(p, '거래처');
    const before = await facts(p, '계약', '고객번호');
    expect.soft(before.type, '바꾸기 전 자식 FK 타입(길이 10)').toMatch(/\(10\)/);
    // 고객번호(CUST_NO · 번호V10 · 10) → 고객계좌번호(CUST_ACTNO · 계좌번호V20 · 20)
    await renameAttr(p, '거래처', '고객번호');
    await attrIn(p).fill('고객계좌번호');
    await expect(opts(p).filter({ hasText: /^고객계좌번호 / }).first()).toBeVisible({ timeout: 15_000 });
    await attrIn(p).press('Enter');
    // 목업 model.html 1696 문구는 글자 그대로 ‘(으)로’ — 괄호를 정규식 그룹이 아닌 글자로 맞춘다
    await expect.soft(toast(p, /자식 FK 1개도 CUST_ACTNO\(으\)로 맞췄습니다/), '토스트').toBeVisible({ timeout: 15_000 });
    await expect(attr(parent, '고객계좌번호').locator('.p')).toHaveText('CUST_ACTNO', { timeout: 15_000 });
    const fkName = (await ent(p, '계약').locator('.ar[data-a]').filter({ hasText: '(FK)' }).locator('.n').innerText()).replace(' (FK)', '').trim();
    const after = await facts(p, '계약', fkName);
    expect.soft(after.phys, '자식 FK 물리명 = 새 PK 물리명').toBe('CUST_ACTNO');
    expect.soft(after.type, '자식 FK 타입 = 새 PK 타입(길이 20)').toMatch(/\(20\)/);
    expect.soft(after.dom, '자식 FK 도메인 = 새 PK 도메인(계좌번호V20)').toContain('계좌번호V20');
  });
});

/* ═════════ 3. 엔터티 표시(175 · 176 · 178) ═════════ */
test.describe('엔터티 표시 — 논리 · 통합', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(300_000);
    // 엔터티 물리명은 엔터티 용어에서 온다 — 시드에 엔터티 용어가 없어 ‘고객’(CUST)을 사전 바구니로 신청하고 결재(API)로 승인해 활성 용어로 만든다
    const doc = await requestEntityTerm(mod!, '고객', 'CUST', 'G6B03 엔터티 머리 물리명 확인');
    await approveAll(doc);
    // 188: 자식 ‘주문’도 테이블 물리명이 있어야 제약 탭에 FK 행이 나온다(물리명이 없으면 경고 띠만 — 목업 model.html 1203 consRows)
    await approveAll(await requestEntityTerm(mod!, '주문', 'ORDR', 'G6B03 관계선 FK 제약 이름 확인'));
    area = await mkArea('G6B03 표시');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true }, attrs: [{ name: '고객명', term: true }, { name: '쀍미등록' }] });
    await draw(mod!, { name: '주문', x: 520, y: 140, pk: { name: '주문번호', term: true } });
    await link(mod!, 'nonid', '고객', '주문');
    await expect(attr(ent(mod!, '주문'), '고객번호')).toHaveCount(1, { timeout: 15_000 });
    // 175: 캔버스 머리 분류는 문서 cls만 쓴다(이름 추정 없음 — T-P5-405 수정 1) — 화면(엔터티 탭 분류 칸)으로 ‘고객’ 분류를 메인(M, 목업 의도)으로 정한다
    await pick(mod!, '고객');
    await mod!.locator('#rp').getByRole('tab', { name: '엔터티' }).click();
    await mod!.locator('#rp #ent-cls').selectOption('M');
    await expect(ent(mod!, '고객').locator('.nh .cls')).toHaveText('M');
    await savedServer(mod!);
    await basisReady(mod!, area);
  });

  test('[BH-model-175] 논리 엔터티 — 머리 분류(K/M/A) · 논리명 · 물리명, PK 구역(줄 앞 ‘PK’ — ‘#’ 없음), 상태 점 · 비표준 글자 배지, FK ‘(FK)’, 오른쪽 물리명', async () => {
    const p = mod!;
    await openModel(p, area);
    const e = ent(p, '고객');
    await expect(e.locator('.nh .title')).toHaveText('고객');
    // PK 구역 + 줄 앞 ‘PK’
    const pk = attr(e, '고객번호');
    await expect(e.locator('.pk')).toContainText('고객번호');
    await expect(pk).toContainText(/^PK/);
    await expect(e, '‘#’는 쓰지 않음').not.toContainText('#');
    // 오른쪽 물리명
    await expect(pk).toContainText('CUST_NO');
    await expect(attr(e, '고객명')).toContainText('CUST_NM');
    // FK
    await expect(attr(ent(p, '주문'), '고객번호')).toContainText('고객번호 (FK)');
    // 머리 물리명(엔터티 용어 고객 = CUST — model.html 597 .sub)
    await expect.soft(e.locator('.nh'), '머리 물리명').toContainText('CUST');
    // 상태 점 — 상태가 다른 속성의 점이 구별된다(model.html 581: 표준 · 미등록 단어 …, 툴팁 = 상태 이름)
    await expect.soft(attr(e, '고객번호').locator('[title="표준"]'), '표준 속성(고객번호) — ‘표준’ 점').toHaveCount(1);
    await expect.soft(attr(e, '고객명').locator('[title="표준"]'), '표준 속성(고객명) — ‘표준’ 점').toHaveCount(1);
    await expect.soft(attr(e, '쀍미등록').locator('[title="미등록 단어"]'), '미등록 속성 — ‘미등록 단어’ 점(표준 점과 다름)').toHaveCount(1);
    await expect.soft(attr(e, '쀍미등록').locator('[title="표준"]'), '미등록 속성에 표준 점 없음').toHaveCount(0);
    await expect.soft(attr(e, '쀍미등록'), '미등록 단어 속성 — 글자 배지 ‘미등록’').toContainText('미등록');
    await expect.soft(e.locator('.nh .cls'), '머리 분류(K/M/A) — 문서 cls = M').toHaveText('M');
    // 개인정보 자물쇠(model.html 530 LOCKI · 586): 시드 사전에 개인정보 도메인이 없어 이 실행에서는 준비할 속성이 없다(보고에 ‘준비 데이터 없음’)
  });

  test('[BH-model-176] 미준수 속성이 있는 엔터티 → 머리에 ‘미준수 <n>’ 배지(툴팁 ‘미준수 속성 <n>개’)', async () => {
    const p = mod!;
    await openModel(p, area);
    const head = ent(p, '고객').locator('.nh');
    const badge = head.getByText(/^미준수 \d+$/);
    await expect(badge).toHaveCount(1);
    const n = Number((await badge.innerText()).replace(/\D/g, ''));
    expect(n).toBeGreaterThan(0);
    await expect(head.locator(`[title="미준수 속성 ${n}개"]`)).toHaveCount(1);
  });

  test('[BH-model-178] 통합 보기 — 한 줄 ‘논리명 │ 물리명 │ 타입’(PK 줄 앞 ‘PK’), 물리명 없으면 ‘— 미매핑’, 타입 없으면 ‘— 타입 미정’, 머리 ‘미매핑 <n>’', async () => {
    const p = mod!;
    await openModel(p, area);
    const seg = p.locator('#lp button[data-v="A"]');
    await expect(seg).toBeEnabled({ timeout: 15_000 });
    await seg.click();
    await expect(seg).toHaveAttribute('aria-pressed', 'true');
    const e = ent(p, '고객');
    await expect(e).toHaveClass(/\bint\b/);
    const pk = attr(e, '고객번호');
    await expect(pk.locator('.kc')).toHaveText('PK');
    // 정상 매핑 행 — 논리명 │ 물리명 │ 실제 타입(번호V10 → 길이 10)
    await expect(pk.locator('.n'), '논리명').toHaveText('고객번호');
    await expect(pk.locator('.pp'), '물리명').toHaveText('CUST_NO');
    await expect.soft(pk.locator('.p'), '실제 타입').toHaveText(/^[A-Z][A-Z0-9_ ]*\(10\)$/);
    await expect.soft(attr(e, '고객명').locator('.p'), '고객명 실제 타입(명V100 → 길이 100)').toHaveText(/^[A-Z][A-Z0-9_ ]*\(100\)$/);
    // 미등록 속성 — 물리명 없음
    const raw = attr(e, '쀍미등록');
    await expect(raw.locator('.pp')).toHaveText('— 미매핑');
    await expect(raw).toContainText('— 타입 미정');
    const badge = e.locator('.nh').getByText(/^미매핑 \d+$/);
    await expect(badge).toHaveCount(1);
    expect(Number((await badge.innerText()).replace(/\D/g, ''))).toBeGreaterThanOrEqual(1);
    await p.locator('#lp button[data-v="L"]').click();
  });

  test('[BH-model-188] 통합 보기 — 관계선마다 FK 제약 이름, 없으면 ‘FK 누락’(이유 툴팁) · ‘FK 제외’(model.html 723 · app.js fkOf 760)', async () => {
    const p = mod!;
    await openModel(p, area);
    const ids = () => p.locator('g[data-rel]').evaluateAll((gs) => gs.map((g) => g.getAttribute('data-rel') ?? ''));
    await expect(edges(p)).toHaveCount(1);
    const okId = (await ids())[0]!;
    // 누락 상태 준비 — 엔터티 용어 · 식별자 없는 부모(쀍무키) → 주문: FK 누락(app.js 766 ‘<부모> 테이블 물리명 없음’)
    if (!(await ent(p, '쀍무키').count())) await draw(p, { name: '쀍무키', x: 880, y: 140 });
    await link(p, 'nonid', '쀍무키', '주문');
    await expect.poll(async () => (await ids()).length).toBe(2);
    const missId = (await ids()).find((x) => x !== okId)!;
    const seg = p.locator('#lp button[data-v="A"]');
    await expect(seg).toBeEnabled({ timeout: 15_000 });
    await seg.click();
    await expect(seg).toHaveAttribute('aria-pressed', 'true');
    // 정상 — 선 위 글자 = 자식(주문) 제약 · 인덱스 탭의 FK 제약 이름(명명 템플릿)
    await pick(p, '주문');
    await p.getByRole('tab', { name: '제약·인덱스' }).click();
    const fkRow = p.locator('#cons tr[data-kind="FK"]').filter({ hasNotText: '누락' }).first();
    await expect.soft(fkRow, '제약 탭에 정상 FK 행(이름 = 명명 템플릿)').toHaveCount(1);
    const okTexts = (await p.locator(`g[data-rel="${okId}"] text`).allTextContents()).map((t) => t.trim()); // SVG text에는 innerText가 없다 — 글자 내용으로
    if (await fkRow.count()) {
      const fkName = (await fkRow.locator('td').nth(1).innerText()).trim();
      expect.soft(okTexts, '정상 관계선 = FK 제약 이름').toContain(fkName);
    } else {
      expect.soft(okTexts.filter((t) => /^FK/.test(t) && !/누락|제외/.test(t)), '정상 관계선 = FK 제약 이름').not.toHaveLength(0);
    }
    // 누락 — ‘FK 누락’ + 이유 툴팁(<title>)
    const missLabel = p.locator(`g[data-rel="${missId}"] text`).filter({ hasText: 'FK 누락' });
    await expect.soft(missLabel, '누락 관계선 = ‘FK 누락’').toHaveCount(1);
    await expect.soft(missLabel.locator('title'), '이유 툴팁').toHaveText('쀍무키 테이블 물리명 없음'); // 목업 fkOf는 테이블 물리명(766)을 PK(767)보다 먼저 본다 — 쀍무키는 엔터티 용어가 없어 물리명도 없다(PK 없음 경로 = 단위 시험 model-rel-units BH-model-188)
    // ‘FK 제외’(관계 noFk): 구현에 FK 제외를 정하는 화면이 없어 준비 경로가 없다(보고에 ‘준비 경로 없음’)
    await p.locator('#lp button[data-v="L"]').click();
  });
});

/* ═════════ 4. 표시 단계 · 확대 막대 · 맞춤 키 ═════════ */
test.describe('표시 단계 · 확대(182 ~ 184 · 223 ~ 225 · 230 · 231)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    area = await mkArea('G6B03 확대');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true }, attrs: [{ name: '쀍일반' }] });
    await draw(mod!, { name: '주문', x: 880, y: 520, pk: { name: '주문번호', term: true } });
    await link(mod!, 'nonid', '고객', '주문'); // 단계 전환 때 관계선 비교용
    await expect(edges(mod!)).toHaveCount(1, { timeout: 15_000 });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });

  test('[BH-model-182] 표시: 자동 — 속성 글자 11px 이상 전체 · 9 ~ 11px 키만 · 9px 미만 이름만(0.15초 뒤)', async () => {
    const p = mod!;
    await openModel(p, area);
    await expect(p.locator('#lodsel')).toHaveValue('auto');
    const world = p.locator('#world');
    const plain = attr(ent(p, '고객'), '쀍일반');
    await zl(p).click();
    await expect(world).not.toHaveClass(/lod-(mid|low)/);
    await expect(plain, '100%(12px) = 전체 속성').toBeVisible();
    // 1.2배 축소 = 83%(10px) → 키만
    await p.locator('#zo').click();
    await expect(world).toHaveClass(/lod-mid/);
    await expect(plain, '키만 — 일반 속성 숨김').toBeHidden();
    await expect(attr(ent(p, '고객'), '고객번호'), '키만 — PK는 보임').toBeVisible();
    // 69%(8.3px) → 이름만
    await p.locator('#zo').click();
    await expect(world).toHaveClass(/lod-low/);
    await expect(attr(ent(p, '고객'), '고객번호'), '이름만 — 속성 숨김').toBeHidden();
    await expect(ent(p, '고객').locator('.nh .title')).toBeVisible();
    // 0.15초 뒤 — 바꾼 직후에는 아직 이전 단계(전체 = 클래스 없음 또는 lod-full 모두 허용 — model.html 745)
    await zl(p).click();
    await expect(world).not.toHaveClass(/lod-(mid|low)/);
    await expect(plain, '전체 단계 — 일반 속성 보임').toBeVisible();
    // 단계 전환 전 관계선 · 미니맵 모양(노드 높이가 바뀌면 선 끝점 · 미니맵 칸이 따라 바뀜 — model.html 746)
    const edgeD = () => p.locator('g[data-rel] path.rel-path').first().getAttribute('d');
    const miniH = () => p.locator('#cv-mini .react-flow__minimap-node').evaluateAll((ns) => ns.map((n) => n.getAttribute('height') ?? '').join(','));
    // 화면 이동 없이 같은 자리에서 비교하려고 배율 변화가 아닌 고정 단계로 노드 높이만 바꾼다
    await p.locator('#lodsel').selectOption({ label: '전체 속성' });
    const d0 = await edgeD(), m0 = await miniH();
    await p.locator('#lodsel').selectOption({ label: '키만' }); // 키만 = 일반 속성 줄이 빠져 노드 높이가 줄어드는 단계
    await expect(world).toHaveClass(/lod-mid/);
    await expect.poll(edgeD, { message: '관계선이 노드 높이를 따라 다시 그려짐' }).not.toBe(d0);
    await expect.poll(miniH, { message: '미니맵이 노드 높이를 따라 다시 그려짐' }).not.toBe(m0);
    await p.locator('#lodsel').selectOption({ label: '표시: 자동' });
    await zl(p).click();
    await expect(world).not.toHaveClass(/lod-(mid|low)/);
    await p.locator('#zo').click();
    expect(await world.getAttribute('class'), '0.15초 전에는 그대로(전체)').not.toMatch(/lod-mid/);
    await expect(world).toHaveClass(/lod-mid/);
    await zl(p).click();
  });

  test('[BH-model-183] ‘표시’ 목록에서 전체 속성 · 키만 · 요약(이름만) → 배율과 상관없이 고정, ‘표시: 자동’이면 다시 배율을 따름', async () => {
    const p = mod!;
    await openModel(p, area);
    const world = p.locator('#world');
    const sel = p.locator('#lodsel');
    await zl(p).click();
    await sel.selectOption({ label: '키만' });
    await expect(world).toHaveClass(/lod-mid/);
    await p.locator('#zi').click();
    await expect(zl(p)).toHaveText('120%');
    await p.waitForTimeout(400);
    await expect(world, '배율 120%에서도 키만').toHaveClass(/lod-mid/);
    await sel.selectOption({ label: '요약(이름만)' });
    await expect(world).toHaveClass(/lod-low/);
    await sel.selectOption({ label: '전체 속성' });
    await zoomSteps(p, 3, '-');
    await p.waitForTimeout(400);
    await expect(world, '58%에서도 전체 속성(lod-full 또는 클래스 없음)').not.toHaveClass(/lod-(mid|low)/);
    await expect(attr(ent(p, '고객'), '쀍일반'), '전체 속성 — 일반 속성 보임').toBeVisible();
    await sel.selectOption({ label: '표시: 자동' });
    await expect(world, '자동 — 58%(7px) = 이름만').toHaveClass(/lod-low/);
    await zl(p).click();
  });

  test('[BH-model-184] 자동 단계에서 20% 미만 축소 → 처음 한 번 토스트 ‘더 넓게 보려면 [시스템 전체] — 영역 묶음 보기로 전체를 봅니다’', async () => {
    const p = mod!;
    await openModel(p, area);
    const T = '더 넓게 보려면 [시스템 전체] — 영역 묶음 보기로 전체를 봅니다';
    await zoomSteps(p, 8, '-'); // 23%
    await p.waitForTimeout(400);
    await expect(toast(p, T), '20% 이상에서는 없음').toHaveCount(0);
    await p.locator('#zo').click(); // 19%
    await expect(zl(p)).toHaveText('19%');
    await expect(toast(p, T)).toHaveCount(1);
    // 처음 한 번만 — 다시 올렸다 내려도 새 토스트 없음
    await expect(toast(p, T), '안내 토스트가 닫힘(4초)').toHaveCount(0, { timeout: 15_000 });
    await p.locator('#zi').click();
    await p.locator('#zo').click();
    await p.waitForTimeout(600);
    await expect(toast(p, T), '두 번째는 없음').toHaveCount(0);
    await zl(p).click();
  });

  test('[BH-model-230] [−] · [+] → 1.2배씩(15 ~ 200%) · 가운데 배율 글자 갱신', async () => {
    const p = mod!;
    await openModel(p, area);
    await zl(p).click();
    await expect(zl(p)).toHaveText('100%');
    await p.locator('#zi').click();
    await expect(zl(p)).toHaveText('120%');
    await p.locator('#zi').click();
    await expect(zl(p)).toHaveText('144%');
    await zl(p).click();
    await p.locator('#zo').click();
    await expect(zl(p)).toHaveText('83%');
    for (let i = 0; i < 6; i++) await p.locator('#zi').click();
    await expect(zl(p), '위 끝 200%').toHaveText('200%');
    for (let i = 0; i < 20; i++) await p.locator('#zo').click();
    await expect(zl(p), '아래 끝 15%').toHaveText('15%');
  });

  test('[BH-model-231] 배율 글자 클릭 → 100%', async () => {
    const p = mod!;
    await openModel(p, area);
    await zoomSteps(p, 2, '+');
    await expect(zl(p)).toHaveText('144%');
    await zl(p).click();
    await expect(zl(p)).toHaveText('100%');
  });

  test('[BH-model-225] Ctrl+= · Ctrl+- · Ctrl+0(표 보기 아닐 때) → 브라우저 확대 대신 캔버스 확대 · 축소 · 100%', async () => {
    const p = mod!;
    await openModel(p, area);
    await zl(p).click();
    const dpr = await p.evaluate(() => window.devicePixelRatio);
    await cvKey(p, 'Control+Equal');
    await expect(zl(p)).toHaveText('120%');
    await cvKey(p, 'Control+Minus');
    await cvKey(p, 'Control+Minus');
    await expect(zl(p)).toHaveText('83%');
    await cvKey(p, 'Control+0');
    await expect(zl(p)).toHaveText('100%');
    expect(await p.evaluate(() => window.devicePixelRatio), '브라우저 확대는 그대로').toBe(dpr);
  });

  test('[BH-model-223] Shift+1 → 보기의 모든 엔터티가 보이게 맞춤(15 ~ 120%)', async () => {
    const p = mod!;
    await openModel(p, area);
    await zoomSteps(p, 6, '+'); // 200% — 둘 다 다 보이지 않음
    await cvKey(p, 'Shift+Digit1');
    await expect.poll(() => zoomPct(p)).toBeLessThanOrEqual(120);
    expect(await zoomPct(p)).toBeGreaterThanOrEqual(15);
    const box = (await cv(p).boundingBox())!;
    for (const n of ['고객', '주문']) {
      const b = (await ent(p, n).boundingBox())!;
      expect(b.x >= box.x && b.y >= box.y && b.x + b.width <= box.x + box.width && b.y + b.height <= box.y + box.height, `${n} — 캔버스 안에 보임`).toBe(true);
    }
  });

  test('[BH-model-224] Shift+2 → 선택 엔터티에 맞춰 확대 · 가운데(50 ~ 120%), 선택이 없으면 ‘맞출 엔터티를 먼저 고르세요 · 전체 맞춤은 Shift+1’', async () => {
    const p = mod!;
    await openModel(p, area);
    await zl(p).click();
    await clickCv(p, 420, 400); // 빈 곳 — 선택 풀기
    await expect(p.locator('#sel-info')).toHaveText('선택 없음');
    await cvKey(p, 'Shift+Digit2');
    await expect(toast(p, '맞출 엔터티를 먼저 고르세요 · 전체 맞춤은 Shift+1')).toBeVisible();
    await zoomSteps(p, 8, '-');
    await pick(p, '주문');
    await cvKey(p, 'Shift+Digit2');
    await expect.poll(() => zoomPct(p)).toBeGreaterThanOrEqual(50);
    expect(await zoomPct(p)).toBeLessThanOrEqual(120);
    const box = (await cv(p).boundingBox())!;
    const b = (await ent(p, '주문').boundingBox())!;
    const cx = b.x + b.width / 2 - (box.x + box.width / 2);
    expect(Math.abs(cx), '가로 가운데').toBeLessThan(box.width * 0.1);
  });
});

/* ═════════ 5. 관계선 · 관계 만들기 · 해소 창 ═════════ */
test.describe('관계 만들기 · 관계선(185 · 189 · 191 ~ 194 · 196)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(240_000);
    area = await mkArea('G6B03 관계');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true } });
    await draw(mod!, { name: '주문', x: 520, y: 140, pk: { name: '주문번호', term: true } });
    await draw(mod!, { name: '쀍상품', x: 880, y: 140 });
    await draw(mod!, { name: '부서', x: 150, y: 520, pk: { name: '부서코드' } });
    await draw(mod!, { name: '사원', x: 520, y: 520, pk: { name: '사원번호' } });
    await draw(mod!, { name: '가족', x: 880, y: 520, pk: { name: '가족순번' } });
    await draw(mod!, { name: '쀍재고', x: 520, y: 760 });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });

  test('[BH-model-191] 관계 도구로 부모 클릭 → 부모 표시 · 미리보기 점선 · 안내 ‘자식 엔터티를 클릭하세요 · 같은 엔터티를 누르면 재귀 관계 · Esc 취소’', async () => {
    const p = mod!;
    await openModel(p, area);
    await relTool(p, 'nonid');
    // 부모 클릭 전 캔버스의 점선 요소 — 클릭으로 새로 생긴 선만 미리보기로 특정한다(TPG6B03-13)
    const dashed = () =>
      p.locator('#cv svg line, #cv svg path').evaluateAll((ls) =>
        ls
          .map((l, i) => ({ i, dash: (l.getAttribute('stroke-dasharray') ?? getComputedStyle(l).strokeDasharray ?? 'none') !== 'none' && !(l.closest('g[data-rel]')), b: l.getBoundingClientRect() }))
          .filter((x) => x.dash)
          .map((x) => ({ i: x.i, x: x.b.x, y: x.b.y, w: x.b.width, h: x.b.height })),
      );
    const before = (await dashed()).map((x) => x.i);
    await clickEnt(p, '고객');
    await expect(p.locator('#hint')).toHaveText('자식 엔터티를 클릭하세요 · 같은 엔터티를 누르면 재귀 관계 · Esc 취소');
    await expect(ent(p, '고객'), '부모가 표시됨').toHaveClass(/sel|src|from|parent/);
    // 포인터를 두 곳으로 옮기면 새 점선의 끝이 포인터를 따라간다(시작은 부모 상자)
    const pb = (await ent(p, '고객').boundingBox())!;
    const b = (await cv(p).boundingBox())!;
    for (const [mx, my] of [[b.x + 700, b.y + 600], [b.x + 400, b.y + 750]] as const) {
      await p.mouse.move(mx, my, { steps: 4 });
      await expect
        .poll(async () => {
          const pv = (await dashed()).filter((x) => !before.includes(x.i));
          // 점선 상자가 부모 상자 근처에서 시작해 포인터(±12px)까지 닿는다
          return pv.some((x) => mx >= x.x - 12 && mx <= x.x + x.w + 12 && my >= x.y - 12 && my <= x.y + x.h + 12 && x.x <= pb.x + pb.width + 12 && x.y <= pb.y + pb.height + 12 && x.x + x.w >= pb.x - 12);
        }, { message: `미리보기 점선이 부모에서 포인터(${Math.round(mx)},${Math.round(my)})까지` })
        .toBe(true);
    }
    await cvKey(p, 'Escape');
    await expect(p.locator('#hint')).toHaveCount(0);
  });

  test('[BH-model-192] 관계 도구로 부모 → 자식 클릭(같은 이름 속성 없음) → 묻지 않고 관계 + 부모 식별자 = 자식 FK(필수) · 관계 패널 · 토스트 + [실행 취소]', async () => {
    const p = mod!;
    await openModel(p, area);
    const n0 = await edges(p).count();
    await relTool(p, 'nonid');
    await clickEnt(p, '고객');
    await clickEnt(p, '주문');
    await expect(p.locator('#dw'), '묻지 않음').toHaveCount(0);
    const t = toast(p, '고객 → 주문 관계 · FK 1개 추가');
    await expect(t).toBeVisible({ timeout: 15_000 });
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await expect(edges(p)).toHaveCount(n0 + 1);
    const fk = attr(ent(p, '주문'), '고객번호');
    await expect(fk).toContainText('(FK)');
    await expect(p.locator('#rel-name'), '관계 패널 열림').toBeVisible();
    // 자식 FK = 필수(model.html 2953–2955 opt 'must' → FK NOT NULL)
    await pick(p, '주문');
    await expect(p.getByRole('checkbox', { name: '고객번호 필수' }), '자식 FK 필수').toBeChecked();
  });

  test('[BH-model-185] 관계 그리기 — 식별 실선 · 비식별 점선, 끝 모양은 관계 내용대로(자식 쪽 · 부모 쪽), 재귀는 고리', async () => {
    const p = mod!;
    await openModel(p, area);
    const ids = () => p.locator('g[data-rel]').evaluateAll((gs) => gs.map((g) => g.getAttribute('data-rel') ?? ''));
    /** 방금 생긴 관계선(그리기 순서와 상관없이 id 차이로) */
    const added = async (before: string[]) => {
      let id = '';
      await expect.poll(async () => (id = (await ids()).find((x) => !before.includes(x)) ?? '')).not.toBe('');
      return p.locator(`g[data-rel="${id}"] path.rel-path`);
    };
    // 끝 표식 = 관계 내용(model.html 717–721): 부모 쪽 = 반드시 m-one · 없어도 됨 m-one0, 자식 쪽 = 0개 이상 m-many0 · 정확히 1개 m-one
    const ends = async (path: Locator) => ({ start: (await path.getAttribute('marker-start')) ?? '', end: (await path.getAttribute('marker-end')) ?? '' });
    const b0 = await ids();
    await link(p, 'nonid', '고객', '쀍재고');
    const nonid = await added(b0);
    await expect(nonid, '비식별 = 점선').toHaveClass(/\bdash\b/);
    const e1 = await ends(nonid);
    expect.soft(e1.start, '1:N 비식별 — 부모 쪽 = 반드시(정확히 1)').toBe('url(#m-one)');
    expect.soft(e1.end, '1:N 비식별 — 자식 쪽 = 0개 이상').toBe('url(#m-many0)');
    const b1 = await ids();
    await link(p, 'id', '부서', '쀍재고');
    const id = await added(b1);
    await expect(id, '식별 = 실선').not.toHaveClass(/\bdash\b/);
    // 1:1 — 자식 쪽 = 정확히 1
    const b2 = await ids();
    await link(p, 'one', '사원', '쀍재고');
    const one = await added(b2);
    const e3 = await ends(one);
    expect.soft(e3.start, '1:1 — 부모 쪽 = 반드시').toBe('url(#m-one)');
    expect.soft(e3.end, '1:1 — 자식 쪽 = 정확히 1').toBe('url(#m-one)');
    // 재귀 — 부모 없어도 됨(m-one0) · 양 끝이 고리(곧은 선이 아님)
    const b3 = await ids();
    await link(p, 'nonid', '고객', '고객');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    await dw.locator('[data-ok]').click();
    const rec = await added(b3);
    const e4 = await ends(rec);
    expect.soft(e4.start, '재귀 — 부모 쪽 = 없어도 됨').toBe('url(#m-one0)');
    expect.soft(e4.end, '재귀 — 자식 쪽 = 0개 이상').toBe('url(#m-many0)');
    expect((await rec.getAttribute('d')) ?? '', '재귀 = 고리 모양(꺾인 경로)').toMatch(/^M[^L]*H[^L]*V/);
  });

  test('[BH-model-193][BH-model-185] 1:N 식별 → FK가 자식 식별자(PK)에 · 자식의 식별 관계 손자까지 FK가 이어짐 · 식별 = 실선', async () => {
    const p = mod!;
    await openModel(p, area);
    await expect(ent(p, '사원')).toHaveCount(1);
    await p.waitForTimeout(800); // 관계선은 노드 크기를 잰 뒤 그려진다
    const solid = edges(p).filter({ has: p.locator('path.rel-path:not(.dash)') });
    const s0 = await solid.count();
    // 준비 ① 자식(사원)의 재귀 관계(상위사원번호) ② 손자(가족)와의 식별 관계 ③ 손자에 같은 이름(부서코드) 속성 — 내려가는 길의 이름 충돌
    await link(p, 'nonid', '사원', '사원');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    await dw.locator('[data-ok]').click();
    await expect(dw).toHaveCount(0);
    await link(p, 'id', '사원', '가족');
    await expect(toast(p, '사원 → 가족 관계 · FK 1개 추가 (자식 식별자)')).toBeVisible({ timeout: 15_000 });
    await pick(p, '가족');
    await cvKey(p, 'Enter');
    await typeAttr(p, '부서코드', { shift: true });
    await expect(attr(ent(p, '가족'), '부서코드')).toHaveCount(1, { timeout: 15_000 });
    await closeAttrIn(p);
    const famBefore = await ent(p, '가족').locator('.ar[data-a]').count();
    // 1:N 식별 부서 → 사원 — 손자 쪽 이름 충돌이 해소 창에 함께 나온다
    await link(p, 'id', '부서', '사원');
    await expect(dw, '내려가는 길에서 이름이 겹침 → 해소 창').toBeVisible();
    await expect(dw.locator('.dw-row').filter({ hasText: '가족' }), '해소 창에 손자(가족)의 충돌 행').not.toHaveCount(0);
    await dw.locator('[data-ok]').click();
    await expect(dw).toHaveCount(0);
    await expect(toast(p, /부서 → 사원 관계 · FK \d+개.*\(자식 식별자\)/)).toBeVisible({ timeout: 15_000 });
    await expect(ent(p, '사원').locator('.pk'), '자식 식별자에 부서코드').toContainText('부서코드 (FK)');
    await expect(ent(p, '가족').locator('.pk'), '손자 식별자까지 부서코드').toContainText('부서코드');
    expect(await ent(p, '가족').locator('.ar[data-a]').count(), '손자는 충돌 속성을 해소한 대로(행 수 그대로 또는 새 이름 1개)').toBeLessThanOrEqual(famBefore + 1);
    // 자식의 재귀 관계로도 키가 이어진다 — 사원에 부서코드를 담은 FK가 PK 말고 하나 더(재귀 쪽)
    await expect(ent(p, '사원').locator('.ar[data-a]').filter({ hasText: /부서코드.*\(FK\)/ }), '재귀 관계로 전파된 부서코드 FK 포함 2개').toHaveCount(2);
    await expect(solid, '식별 = 실선(새 식별 관계 2개)').toHaveCount(s0 + 2);
  });

  test('[BH-model-194] 1:1 → 자식 FK 컬럼에 1:1 보장 UK', async () => {
    test.setTimeout(240_000);
    const p = mod!;
    // 제약 · 인덱스 탭은 테이블 물리명이 있어야 행을 그린다(model.html 1180 consRows — ‘—’이면 게이트 A 경고뿐) →
    //   부모 · 자식 두 개를 엔터티 용어(시드 단어 조합)로 준비해 물리명을 갖게 한다(TPG6F27-01). 부모도 물리명이 있어야 FK 행이 ‘FK 누락’이 아니라 컬럼으로 그려진다(1182 fkOf)
    const par = await ensureEntityTerm(['회원', '기본']);
    const ch1 = await ensureEntityTerm(['주문', '기본']);
    const ch2 = await ensureEntityTerm(['배송', '기본']);
    await openModel(p, area);
    if (!(await ent(p, par).count())) await draw(p, { name: par, x: 150, y: 760, pk: { name: '회원번호', term: true } });
    if (!(await ent(p, ch1).count())) await draw(p, { name: ch1, x: 880, y: 300, pk: { name: '상세순번' } });
    if (!(await ent(p, ch2).count())) await draw(p, { name: ch2, x: 880, y: 760 });
    await savedServer(p);
    // 저장된 제약 행(model.html 1181 ~ 1186 — PK · UK · FK · IX) — 물리 보기 · 제약 · 인덱스 탭
    const consOf = async (name: string) => {
      // 제약 · 인덱스 탭은 논리가 아닌 배치(물리 · 통합)에서 — 통합으로
      const A = p.locator('#lp button[data-v="A"]');
      await expect(A).toBeEnabled({ timeout: 15_000 });
      await A.click();
      await expect(A).toHaveAttribute('aria-pressed', 'true');
      await pick(p, name);
      await p.getByRole('tab', { name: '제약·인덱스' }).click();
      const warn = p.locator('#rp').getByText('테이블 물리명이 정해지지 않아 제약조건 이름을 만들 수 없습니다 — 게이트 A 경고');
      await expect(p.locator('#cons tbody tr[data-kind="PK"]'), `${name} — 테이블 물리명이 있어 제약 행이 그려짐(엔터티 용어 준비)`).toHaveCount(1, { timeout: 15_000 });
      await expect(warn).toHaveCount(0);
      const rows = await p.locator('#cons tbody tr').evaluateAll((rs) =>
        rs.map((r) => ({ kind: r.getAttribute('data-kind') ?? '', name: r.querySelectorAll('td')[1]?.textContent?.trim() ?? '', cols: r.querySelectorAll('td')[2]?.textContent?.trim() ?? '' })),
      );
      await p.locator('#lp button[data-v="L"]').click();
      return rows;
    };
    const tableOf = (rows: Array<{ kind: string; name: string }>) => rows.find((r) => r.kind === 'PK')!.name.replace(/_PK$/, '');

    // ① 자식에 자기 PK(상세순번)가 있고 FK(회원번호)는 PK가 아님 → FK 컬럼에 1:1 보장 UK 하나
    await link(p, 'one', par, ch1);
    await expect(toast(p, new RegExp(`${esc(par)} → ${esc(ch1)} 관계 · FK 1개 추가.* · 1:1 보장 UK`))).toBeVisible({ timeout: 15_000 });
    await expect(attr(ent(p, ch1), '회원번호')).toContainText('(FK)');
    const c1 = await consOf(ch1);
    const t1 = tableOf(c1);
    expect(t1, `${ch1} 테이블 물리명`).not.toBe('—');
    const fk1 = c1.filter((r) => r.kind === 'FK');
    expect(fk1, '부모 → 자식 FK 행 하나').toHaveLength(1);
    expect(fk1[0].cols, `FK 컬럼이 정해짐 — ${JSON.stringify(c1)}`).not.toBe('—');
    // UK는 정확히 하나, 이름 <테이블>_UK1(model.html 1183), 컬럼 = 자식 FK 컬럼(2964 syncUk — relCols 물리명)
    expect(c1.filter((r) => r.kind === 'UK'), '1:1 보장 UK = 자식 FK 컬럼').toEqual([{ kind: 'UK', name: `${t1}_UK1`, cols: fk1[0].cols }]);
    expect(c1.find((r) => r.kind === 'PK')!.cols, 'PK는 자식 자기 식별자(FK 아님)').not.toBe(fk1[0].cols);

    // ② 자식 PK가 정확히 FK 컬럼이면 UK를 붙이지 않음(BH-model-194 expected 예외 · model.html 2933 주석) — 1:1을 식별로 바꿔 FK가 자식 유일한 PK가 될 때
    //   (비식별 FK로 자식 PK를 쓰는 것은 목업 866과 같이 막힌다). 목업 2935 pkOnly는 PK가 비면 every()가 참이 되는 결함 의심(F-784) —
    //   그래서 PK 없는 자식에 1:1을 만든 직후의 UK 유무는 단언하지 않고, 사양 문구대로 ‘PK = FK’가 된 뒤의 결과(정확한 PK · UK 없음)만 본다
    await link(p, 'one', par, ch2);
    await expect(toast(p, new RegExp(`${esc(par)} → ${esc(ch2)} 관계 · FK 1개 추가`))).toBeVisible({ timeout: 15_000 });
    await expect(p.locator('#rel-name'), '관계 패널').toBeVisible();
    await p.getByRole('group', { name: '유형' }).getByRole('button', { name: '식별', exact: true }).click();
    await p.locator('#rel-kind-pend [data-rk-go]').click();
    await expect(toast(p, /식별 관계로 바꿨습니다/)).toBeVisible({ timeout: 15_000 });
    await expect(ent(p, ch2).locator('.pk'), 'FK가 자식 PK가 됨').toContainText('회원번호');
    const c2 = await consOf(ch2);
    const t2 = tableOf(c2);
    const fk2 = c2.filter((r) => r.kind === 'FK');
    expect(fk2, '부모 → 자식 FK 행 하나').toHaveLength(1);
    expect(fk2[0].cols, 'FK 컬럼이 정해짐').not.toBe('—');
    expect(c2.filter((r) => r.kind === 'PK'), '자식 PK = 정확히 FK 컬럼').toEqual([{ kind: 'PK', name: `${t2}_PK`, cols: fk2[0].cols }]);
    expect(c2.filter((r) => r.kind === 'UK'), 'PK가 FK와 같으면 UK 없음').toEqual([]);
  });

  test('[BH-model-196] 부모에 식별자가 없을 때 → 관계만 · FK 대기 토스트 + [실행 취소] · [식별자 지정]', async () => {
    const p = mod!;
    await openModel(p, area);
    const n0 = await edges(p).count();
    const fk0 = await ent(p, '고객').locator('.ar[data-a]').filter({ hasText: '(FK)' }).count();
    await link(p, 'nonid', '쀍상품', '고객');
    const t = toast(p, '‘쀍상품’에 식별자가 없어 FK를 만들지 않았습니다(FK 대기) — 식별자를 정하면 FK가 채워집니다');
    await expect(t).toBeVisible({ timeout: 15_000 });
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await expect(t.getByRole('button', { name: '식별자 지정' })).toBeVisible();
    await expect(edges(p)).toHaveCount(n0 + 1);
    await expect(ent(p, '고객').locator('.ar[data-a]').filter({ hasText: '(FK)' }), 'FK를 만들지 않음(FK 수 그대로)').toHaveCount(fk0);
  });

  test('[BH-model-189] 관계선 클릭 → 엔터티 선택이 풀리고 우측 패널이 ‘관계’ 패널로', async () => {
    const p = mod!;
    await openModel(p, area);
    // 준비: 클릭할 관계선 하나 — 앞 시험들이 가족 · 쀍재고에 같은 이름 키(부서코드 · 사원번호)를 쌓아 두 엔터티를 이으면 중복 속성 해소 창이 뜬다(198 ~ 202).
    // 속성이 없는 쀍상품을 자식으로 두면 충돌 없이 바로 관계(시험 순서와 상관없음)
    const relIds = () => edges(p).evaluateAll((gs) => gs.map((g) => g.getAttribute('data-rel') ?? ''));
    const before = await relIds();
    await link(p, 'nonid', '주문', '쀍상품');
    await expect(toast(p, '주문 → 쀍상품 관계')).toBeVisible({ timeout: 15_000 });
    await pick(p, '고객');
    // 관계선은 id 순으로 그려진다 — 마지막 요소가 새 선이라는 보장이 없어(숨은 재귀 선일 수도) 새로 생긴 선을 id로 집는다
    await expect.poll(async () => (await relIds()).length).toBe(before.length + 1);
    const newId = (await relIds()).find((x) => !before.includes(x))!;
    const e = p.locator(`g[data-rel="${newId}"]`);
    // 수평선이면 g 높이가 0이라 ‘보임’ 판정이 안 된다 — 새 선의 굵은 hit 경로 가운데 점을 화면 좌표로 구하고,
    // 그 점의 맨 위 요소가 새 선인지(겹친 다른 선 · 엔터티가 아닌지) 확인한 뒤 그 점을 실제로 누른다(TP3024-02 · D-091 — 강제 클릭 금지)
    const hit = e.locator('path.hit');
    await expect(hit).toHaveCount(1);
    // 가운데 점이 앞 시험들이 남긴 다른 선과 겹칠 수 있다(파일 전체 실행 — G6 1회차 실패: 쀍상품 → 왼쪽 엔터티 선이 주문 → 쀍상품 선과 거의 같은 높이로 지나감).
    // 선을 따라 가운데부터 바깥으로, 점마다 선에 수직으로 0 · ±3 · ±5px(새 선의 누르는 폭 안)까지 훑어 새 선이 맨 위인 첫 점을 고른다(없으면 가운데 점 — 아래 단언이 실패)
    const at = await hit.evaluate((el, id) => {
      const path = el as SVGPathElement;
      const m = path.getScreenCTM()!;
      const len = path.getTotalLength();
      const ptAt = (t: number, off: number) => {
        const q = path.getPointAtLength(len * t);
        const q2 = path.getPointAtLength(Math.min(len, len * t + 1));
        const dx = q2.x - q.x, dy = q2.y - q.y, n = Math.hypot(dx, dy) || 1;
        const lx = q.x - (dy / n) * off, ly = q.y + (dx / n) * off;
        const x = m.a * lx + m.c * ly + m.e;
        const y = m.b * lx + m.d * ly + m.f;
        return { x, y, top: document.elementFromPoint(x, y)?.closest('g[data-rel]')?.getAttribute('data-rel') ?? null };
      };
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8])
        for (const off of [0, 3, -3, 5, -5]) {
          const r = ptAt(t, off);
          if (r.top === id) return r;
        }
      return ptAt(0.5, 0);
    }, newId);
    expect(at.top, '누를 점의 맨 위 요소 = 새 관계선').toBe(newId);
    await p.mouse.click(at.x, at.y);
    await expect(p.locator('#sel-info'), '엔터티 선택 풀림').toHaveText('선택 없음');
    await expect(p.locator('#rel-name'), '관계 패널').toBeVisible();
    await expect(p.locator('#rp-sub'), '열린 패널 = 새 관계(주문 → 쀍상품)').toHaveText('주문 → 쀍상품');
  });
});

test.describe('재귀 · 중복 속성 해소 창(198 ~ 202)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(240_000);
    area = await mkArea('G6B03 해소창');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true } });
    // 자식에 같은 이름(고객번호)의 일반 속성 — 용어 없이 입력해 타입 · 도메인이 부모와 다르다
    await draw(mod!, { name: '주문', x: 520, y: 140, pk: { name: '주문번호', term: true }, attrs: [{ name: '고객번호' }] });
    await draw(mod!, { name: '부서', x: 150, y: 520, pk: { name: '부서코드' } });
    await draw(mod!, { name: '사원', x: 520, y: 520, pk: { name: '사원번호' } });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });

  test('[BH-model-198] 같은 엔터티를 부모 · 자식으로 → ‘재귀 관계 — 역할명을 정하세요’(제안 ‘상위<키>’ · UPR_, [기존 속성을 FK로 사용] 흐리게 + 이유) — 확정해야 재귀 관계(‘상위’)', async () => {
    const p = mod!;
    await openModel(p, area);
    const n0 = await edges(p).count();
    await link(p, 'nonid', '고객', '고객');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    await expect(dw).toContainText('재귀 관계 — 역할명을 정하세요');
    await expect(edges(p), '확정 전에는 관계 없음').toHaveCount(n0);
    const nm = dw.getByRole('textbox').first();
    await expect(nm).toHaveValue('상위고객번호');
    await expect(dw).toContainText('UPR_CUST_NO');
    const use = dw.locator('.dw-opt').filter({ hasText: '기존 속성을 FK로 사용' });
    await expect(use, '흐리게').toHaveClass(/\bdis\b/);
    await expect(use.locator('.dw-why'), '이유').not.toBeEmpty();
    await dw.locator('[data-ok]').click();
    await expect(dw).toHaveCount(0);
    await expect(edges(p)).toHaveCount(n0 + 1);
    await expect(attr(ent(p, '고객'), '상위고객번호')).toContainText('(FK)');
    const rec = edges(p).filter({ has: p.locator('text.relname', { hasText: /^상위$/ }) });
    await expect(rec, '관계명 ‘상위’').toHaveCount(1);
    await expect(rec.locator('path.rel-path'), '비식별 = 점선').toHaveClass(/\bdash\b/);
  });

  test('[BH-model-199][BH-model-201] 같은 이름 속성 → 관계를 만들지 않은 채 창(1건 = 팝오버) · 제목 · 두 선택지 / Esc → 아무것도 만들지 않음 · 토스트 · 포커스 = 부모', async () => {
    const p = mod!;
    await openModel(p, area);
    const n0 = await edges(p).count();
    await link(p, 'nonid', '고객', '주문');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    await expect(dw, '1건은 팝오버(모달 아님)').toHaveClass(/\bpop\b/);
    await expect(dw).toContainText('자식 엔터티에 같은 이름의 속성이 있습니다 (1건)');
    await expect(edges(p), '관계를 만들지 않은 채').toHaveCount(n0);
    const row = dw.locator('.dw-row');
    await expect(row).toHaveCount(1);
    await expect(row.locator('.dw-opt').filter({ hasText: '기존 속성을 FK로 사용' }), '바뀌는 값을 전 → 후로').toContainText('→');
    const neu = row.locator('.dw-opt').filter({ hasText: '새 이름으로 만들기' });
    await expect(neu.getByRole('textbox')).toHaveValue('원고객번호');
    await expect(neu).toContainText('ORG_');
    // 201 — Esc
    await p.keyboard.press('Escape');
    await expect(dw).toHaveCount(0);
    await expect(toast(p, '연결을 취소했습니다 — 모델은 그대로입니다')).toBeVisible();
    await expect(edges(p)).toHaveCount(n0);
    await expect.poll(() => p.evaluate(() => document.activeElement?.id ?? '')).toBe((await ent(p, '고객').getAttribute('id'))!);
    await expect(attr(ent(p, '주문'), '고객번호')).not.toContainText('(FK)');
  });

  test('[BH-model-201] [연결 취소 (Esc)] · 창 밖 Esc도 같음 — 저장하지 않고 머리 저장 상태도 그대로', async () => {
    const p = mod!;
    await openModel(p, area);
    await savedServer(p);
    const st0 = await p.locator('#savest').innerText();
    const n0 = await edges(p).count();
    await link(p, 'nonid', '고객', '주문');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    await dw.getByRole('button', { name: '연결 취소 (Esc)' }).click();
    await expect(dw).toHaveCount(0);
    await expect(toast(p, '연결을 취소했습니다 — 모델은 그대로입니다')).toBeVisible();
    await expect(edges(p)).toHaveCount(n0);
    await expect(p.locator('#savest')).toHaveText(st0);
    // 창 밖(캔버스)에서 Esc
    await link(p, 'nonid', '고객', '주문');
    await expect(dw).toBeVisible();
    await cvKey(p, 'Escape');
    await expect(dw).toHaveCount(0);
    await expect(edges(p)).toHaveCount(n0);
    await expect(p.locator('#savest')).toHaveText(st0);
  });

  test('[BH-model-200] Enter 또는 [확정 (Enter)] → 관계와 FK를 한 번에 · 관계 패널 · 토스트(기존 속성 사용) + [실행 취소] — 되돌리기 한 건', async () => {
    const p = mod!;
    await openModel(p, area);
    const n0 = await edges(p).count();
    await link(p, 'nonid', '고객', '주문');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    await dw.locator('.dw-opt').filter({ hasText: '기존 속성을 FK로 사용' }).locator('input[type="radio"]').check();
    await p.keyboard.press('Enter');
    await expect(dw).toHaveCount(0);
    const t = toast(p, '고객 → 주문 관계 · FK 1개(기존 속성 사용 1)');
    await expect(t).toBeVisible({ timeout: 15_000 });
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await expect(edges(p)).toHaveCount(n0 + 1);
    await expect(attr(ent(p, '주문'), '고객번호')).toContainText('(FK)');
    await expect(p.locator('#rel-name'), '관계 패널').toBeVisible();
    // 되돌리기 한 건 = 관계 · FK가 함께
    await cvKey(p, 'Control+z');
    await expect(edges(p)).toHaveCount(n0);
    await expect(attr(ent(p, '주문'), '고객번호')).not.toContainText('(FK)');
    await cvKey(p, 'Control+y');
    await expect(edges(p)).toHaveCount(n0 + 1);
  });

  test('[BH-model-202] 같은 두 엔터티의 두 번째 관계 → ‘기존 관계 열기’ → 창을 닫고(새 관계 없음) 기존 관계 패널', async () => {
    const p = mod!;
    await openModel(p, area);
    await link(p, 'nonid', '부서', '사원');
    await expect(toast(p, '부서 → 사원 관계 · FK 1개 추가')).toBeVisible({ timeout: 15_000 });
    const n1 = await edges(p).count();
    await clickCv(p, 420, 400);
    await link(p, 'nonid', '부서', '사원');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    await expect(dw).toContainText('같은 두 엔터티의 두 번째 관계 — 역할명을 정하세요');
    await dw.getByText('기존 관계 열기').click();
    await expect(dw).toHaveCount(0);
    await expect(edges(p), '새 관계 없음').toHaveCount(n1);
    await expect(p.locator('#rel-name'), '기존 관계 패널').toBeVisible();
  });
});

/* ═════════ 6. 자식 고르기(R) ═════════ */
test.describe('자식 고르기 — 키보드 R(203 ~ 207)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    area = await mkArea('G6B03 자식고르기');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true } });
    await draw(mod!, { name: '주문', x: 520, y: 140, pk: { name: '주문번호', term: true } });
    await draw(mod!, { name: '배송', x: 520, y: 520, pk: { name: '배송번호' } });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });

  test('[BH-model-203][BH-model-206] 엔터티 선택 후 R → ‘<부모> → 자식 고르기’(종류 칩 1 · 2 · 3 · 거르기 · 목록 — 자기 자신 ‘(재귀)’) / Esc → 닫히고 포커스 = 부모', async () => {
    const p = mod!;
    await openModel(p, area);
    await pick(p, '고객');
    await cvKey(p, 'r');
    const dlg = p.locator('#cpick');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('고객 → 자식 고르기');
    const chips = dlg.getByRole('radio');
    await expect(chips).toHaveText(['1비식별', '2식별', '31:1']);
    await expect(dlg.getByRole('combobox', { name: '자식 엔터티 찾기' })).toBeFocused();
    const list = dlg.getByRole('option');
    await expect(list.filter({ hasText: '고객' })).toContainText('(재귀)');
    // 이 보기의 엔터티 전부(순서는 사양에 없음)
    expect((await list.allInnerTexts()).map((t) => t.trim()).sort()).toEqual(['고객 (재귀)', '배송', '주문'].sort());
    await p.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect.poll(() => p.evaluate(() => document.activeElement?.id ?? '')).toBe((await ent(p, '고객').getAttribute('id'))!);
    // [취소 (Esc)] 단추도 같음
    await cvKey(p, 'r');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: '취소 (Esc)' }).click();
    await expect(dlg).toHaveCount(0);
    await expect.poll(() => p.evaluate(() => document.activeElement?.id ?? '')).toBe((await ent(p, '고객').getAttribute('id'))!);
  });

  test('[BH-model-204] 1 · 2 · 3 또는 칩 · ←→ → 관계 종류가 바뀌고 도구 막대 관계 버튼 글자도 같이', async () => {
    const p = mod!;
    await openModel(p, area);
    await pick(p, '고객');
    await cvKey(p, 'r');
    const dlg = p.locator('#cpick');
    await expect(dlg).toBeVisible();
    const on = dlg.locator('[role="radio"][aria-checked="true"]');
    const label = p.locator('#reltype');
    await p.keyboard.press('2');
    await expect(on).toContainText('식별');
    const l2 = await label.innerText();
    await p.keyboard.press('3');
    await expect(on).toContainText('1:1');
    const l3 = await label.innerText();
    expect(l3, '도구 막대 글자가 종류를 따라 바뀜').not.toBe(l2);
    await p.keyboard.press('1');
    await expect(on).toContainText('비식별');
    expect(await label.innerText()).not.toBe(l3);
    // 칩 클릭 · ←→
    await dlg.getByRole('radio', { name: /식별/ }).filter({ hasNotText: '비' }).click();
    await expect(on).toContainText(/^2식별$/);
    await expect(label).toHaveText(l2);
    await on.focus();
    await p.keyboard.press('ArrowRight');
    await expect(on).toContainText('1:1');
    await expect(label).toHaveText(l3);
    await p.keyboard.press('Escape');
  });

  test('[BH-model-205] 거르기 입력 · ↑↓ · Enter · 항목 클릭 → 이름으로 걸러지고(없으면 ‘맞는 엔터티가 없습니다’) 고른 엔터티를 자식으로 관계', async () => {
    const p = mod!;
    await openModel(p, area);
    const n0 = await edges(p).count();
    await pick(p, '고객');
    await cvKey(p, 'r');
    const dlg = p.locator('#cpick');
    const q = dlg.getByRole('combobox', { name: '자식 엔터티 찾기' });
    await q.fill('없는이름쀍');
    await expect(dlg).toContainText('맞는 엔터티가 없습니다');
    await q.fill('주');
    await expect(dlg.getByRole('option')).toHaveText(['주문']);
    // ↑↓ — 목록 순서는 사양에 없으므로 ‘주문’ 자리를 찾아 그만큼 내려간다
    await q.fill('');
    await p.keyboard.press('1');
    const order = await dlg.getByRole('option').allInnerTexts();
    const at = await dlg.locator('[role="option"][aria-selected="true"]').innerText();
    const steps = order.map((t) => t.trim()).indexOf('주문') - order.map((t) => t.trim()).indexOf(at.trim());
    for (let i = 0; i < Math.abs(steps); i++) await q.press(steps > 0 ? 'ArrowDown' : 'ArrowUp');
    await expect(dlg.locator('[role="option"][aria-selected="true"]')).toHaveText('주문');
    await q.press('Enter');
    await expect(dlg).toHaveCount(0);
    await expect(toast(p, '고객 → 주문 관계 · FK 1개 추가')).toBeVisible({ timeout: 15_000 });
    await expect(edges(p)).toHaveCount(n0 + 1);
    // 항목 클릭
    await pick(p, '주문');
    await cvKey(p, 'r');
    await dlg.getByRole('option', { name: '배송' }).click();
    await expect(toast(p, '주문 → 배송 관계 · FK 1개 추가')).toBeVisible({ timeout: 15_000 });
    await expect(edges(p)).toHaveCount(n0 + 2);
  });

  test('[BH-model-207] 조회 전용(tview — 편집 권한 없음)에서 R → 창 · 도구 대신 편집 불가 이유 토스트', async () => {
    const p = view!;
    await openModel(p, area);
    await expect(ent(p, '고객')).toHaveCount(1, { timeout: 15_000 });
    await expect(p.locator('#relbtn'), '편집 도구 숨김').toHaveCount(0);
    await pick(p, '고객');
    await cvKey(p, 'r');
    await expect(p.locator('#cpick'), '창 없음').toHaveCount(0);
    await expect(p.locator('#hint'), '도구 없음').toHaveCount(0);
    await expect(p.locator('#toasts .toast').last(), '편집 불가 이유').toContainText(/역할|권한|조회/);
  });
});

/* ═════════ 7. 메모 ═════════ */
test.describe('메모(211 ~ 215)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    area = await mkArea('G6B03 메모');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true } });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });
  const memos = (p: Page) => p.locator('.react-flow__node-memo .memo');
  async function newMemo(p: Page, x: number, y: number): Promise<Locator> {
    // 메모는 id 순으로 그려진다(무작위 id) — 마지막 요소가 새 메모라는 보장이 없어, 새로 생긴 메모 id로 집는다
    const idsOf = () => memos(p).evaluateAll((xs) => xs.map((x) => x.id));
    const ids0 = await idsOf();
    await p.locator('.cv-toolbar').getByRole('button', { name: /^메모/ }).click();
    await clickCv(p, x, y);
    await expect(memos(p)).toHaveCount(ids0.length + 1);
    const id = (await idsOf()).find((x) => !ids0.includes(x));
    expect(id, '새 메모 id').toBeTruthy();
    return p.locator(`.react-flow__node-memo .memo[id="${id}"]`);
  }

  test('[BH-model-211] 메모 도구로 빈 곳 클릭 → ‘메모 · <내 이름>’ 메모 + 본문 포커스 — 통합 보기에서 만든 메모는 논리 메모', async () => {
    const p = mod!;
    await openModel(p, area);
    const m = await newMemo(p, 450, 450);
    // 문장의 세 가지 기대(본문 포커스 · 머리 ‘메모 · <내 이름>’ · 통합에서 만든 메모 = 논리)를 각각 판정(soft — 앞이 실패해도 뒤를 확인)
    await expect.soft(m.getByRole('textbox', { name: '메모 본문' }), '본문에 포커스').toBeFocused();
    const me = ((await (await p.request.get('/api/v1/auth/me')).json()) as { name?: string; user?: { name?: string } });
    const myName = me.name ?? me.user?.name ?? '';
    expect(myName, '내 이름(/auth/me)').not.toBe('');
    await expect.soft(m.locator('.mh'), '머리 ‘메모 · <내 이름>’').toContainText(`메모 · ${myName}`);
    await m.getByRole('textbox', { name: '메모 본문' }).fill('논리에서 쓴 메모');
    await m.getByRole('textbox', { name: '메모 본문' }).press('Escape');
    // 통합 보기에서 만든 메모 = 논리 메모(논리 보기에서 보임)
    await p.locator('#lp button[data-v="A"]').click();
    const mi = await newMemo(p, 450, 700);
    await mi.getByRole('textbox', { name: '메모 본문' }).fill('통합에서 쓴 메모');
    await mi.getByRole('textbox', { name: '메모 본문' }).press('Escape');
    await p.locator('#lp button[data-v="L"]').click();
    await expect.poll(async () => (await memos(p).locator('textarea').evaluateAll((ts) => ts.map((t) => (t as HTMLTextAreaElement).value))).includes('통합에서 쓴 메모'), { message: '통합에서 만든 메모가 논리 보기에 보임' }).toBe(true);
  });

  test('[BH-model-212] 본문 입력 후 밖으로 → 바뀌었으면 저장(되돌리기 한 건) · 안 바뀌었으면 기록 없음 · Esc는 입력을 끝냄', async () => {
    const p = mod!;
    await openModel(p, area);
    const m = await newMemo(p, 800, 200);
    const body = m.getByRole('textbox', { name: '메모 본문' });
    await body.fill('저장할 본문');
    await body.press('Escape');
    await expect(body, 'Esc = 입력 끝').not.toBeFocused();
    await savedServer(p);
    // 안 바뀐 채 나가기 = 기록 없음 → Ctrl+Z는 본문 저장(그 한 건)을 되돌린다(되돌리기 기록은 이 화면 세션 것 — 새로 열기 전에 확인)
    await body.focus(); // 메모 클릭은 포인터 결함으로 막힘(213 · 214에서 확인) — 본문 저장 규칙만 키보드 포커스로
    await body.press('Escape');
    await cvKey(p, 'Control+z');
    await expect(body, 'Ctrl+Z 한 번 = 본문 저장 한 건이 되돌려짐(빈 본문)').toHaveValue('');
    await cvKey(p, 'Control+y');
    await expect(body).toHaveValue('저장할 본문');
    await savedServer(p);
    // 서버 반영 — 새로 열어도 본문
    await openModel(p, area);
    await expect.poll(() => p.locator('.react-flow__node-memo textarea').evaluateAll((ts) => ts.map((t) => (t as HTMLTextAreaElement).value))).toContain('저장할 본문');
  });

  test('[BH-model-213] 메모 머리 끌기 → 움직이고 놓으면 저장', async () => {
    const p = mod!;
    await openModel(p, area);
    const m = await newMemo(p, 800, 450);
    const body = m.getByRole('textbox', { name: '메모 본문' });
    await body.fill('끌 메모');
    await body.press('Escape');
    const h = m.locator('.mh');
    const b0 = (await h.boundingBox())!;
    const e0 = (await ent(p, '고객').boundingBox())!;
    await p.mouse.move(b0.x + 10, b0.y + b0.height / 2);
    await p.mouse.down();
    await p.mouse.move(b0.x + 110, b0.y + 120, { steps: 8 });
    await p.mouse.up();
    const b1 = (await h.boundingBox())!;
    const e1 = (await ent(p, '고객').boundingBox())!;
    // 화면 이동(판 끌기)이 아니라 메모만 움직였는지 — 엔터티 ‘고객’ 기준 상대 위치로
    expect((b1.x - e1.x) - (b0.x - e0.x), '메모가 가로로 움직임(엔터티 기준)').toBeGreaterThan(60);
    expect((b1.y - e1.y) - (b0.y - e0.y), '메모가 세로로 움직임(엔터티 기준)').toBeGreaterThan(60);
    await savedServer(p);
    // 다시 열어도 옮긴 자리(상대 위치: 엔터티 ‘고객’ 기준)
    const rel0 = b1.x - (await ent(p, '고객').boundingBox())!.x;
    await openModel(p, area);
    const m2 = p.locator('.react-flow__node-memo').filter({ has: p.locator('textarea') });
    const idx = await m2.locator('textarea').evaluateAll((ts) => ts.findIndex((t) => (t as HTMLTextAreaElement).value === '끌 메모'));
    expect(idx).toBeGreaterThanOrEqual(0);
    const bx = (await m2.nth(idx).locator('.mh').boundingBox())!;
    expect(Math.abs(bx.x - (await ent(p, '고객').boundingBox())!.x - rel0), '저장된 자리').toBeLessThan(8);
  });

  test('[BH-model-214] 메모의 × → 지우고 토스트 ‘메모를 삭제했습니다 · Ctrl+Z’', async () => {
    const p = mod!;
    await openModel(p, area);
    const m = await newMemo(p, 150, 650);
    await m.getByRole('textbox', { name: '메모 본문' }).fill('지울 메모');
    await m.getByRole('textbox', { name: '메모 본문' }).press('Escape');
    const n1 = await memos(p).count();
    await m.getByRole('button', { name: '메모 삭제' }).click();
    await expect(memos(p)).toHaveCount(n1 - 1);
    await expect(toast(p, '메모를 삭제했습니다 · Ctrl+Z')).toBeVisible();
  });

  test('[BH-model-215] 보기 전환 — 메모는 만든 보기(논리/물리)에만, 통합에서는 논리 메모가 ‘논리’ 태그와 함께 · 조회 전용이면 본문을 고칠 수 없음', async () => {
    const p = mod!;
    await openModel(p, area);
    // 빈 자리(앞 시험 메모 · 통합에서 만든 논리 메모와 겹치지 않는 곳 — 겹치면 메모 위를 눌러 새 메모가 생기지 않는다)
    const m = await newMemo(p, 300, 400);
    await m.getByRole('textbox', { name: '메모 본문' }).fill('보기전환 논리메모');
    await m.getByRole('textbox', { name: '메모 본문' }).press('Escape');
    await savedServer(p);
    const vals = (pg: Page) => pg.locator('.react-flow__node-memo textarea').evaluateAll((ts) => ts.map((t) => (t as HTMLTextAreaElement).value));
    // 물리 보기 — 논리 메모는 보이지 않음
    const P = p.locator('#lp button[data-v="P"]');
    await expect(P).toBeEnabled({ timeout: 15_000 });
    await P.click();
    // 경고가 있으면 게이트 A 패널(‘경고 확인 후 계속’)을 거친다(물리 전환 첫 회)
    const go = p.locator('#gate-go');
    if (await go.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) await go.click();
    await expect(P).toHaveAttribute('aria-pressed', 'true');
    // 세 기대(물리에서 숨김 · 통합에서 ‘논리’ 태그 · 조회 전용 고칠 수 없음)를 각각 판정(soft)
    await expect.soft.poll(() => vals(p), { message: '물리 보기 — 논리 메모는 보이지 않음' }).not.toContain('보기전환 논리메모');
    // 통합 — 논리 메모 + ‘논리’ 태그
    await p.locator('#lp button[data-v="A"]').click();
    await expect.poll(() => vals(p)).toContain('보기전환 논리메모');
    const memoA = p.locator('.react-flow__node-memo .memo').filter({ has: p.locator('textarea') }).nth((await vals(p)).indexOf('보기전환 논리메모'));
    await expect.soft(memoA, '통합 — ‘논리’ 태그').toContainText('논리');
    await p.locator('#lp button[data-v="L"]').click();
    // 조회 전용(tview) — 본문을 고칠 수 없음
    const v = view!;
    await openModel(v, area);
    await expect.poll(() => vals(v), { timeout: 15_000 }).toContain('보기전환 논리메모');
    const ro = v.locator('.react-flow__node-memo textarea').nth((await vals(v)).indexOf('보기전환 논리메모'));
    await expect(ro).not.toBeEditable();
    await expect(v.locator('.react-flow__node-memo').getByRole('button', { name: '메모 삭제' })).toHaveCount(0);
  });
});

/* ═════════ 8. 엔터티 삭제 ═════════ */
test.describe('엔터티 삭제(218 · 219)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    area = await mkArea('G6B03 삭제');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true } });
    await draw(mod!, { name: '주문', x: 520, y: 140, pk: { name: '주문번호', term: true } });
    await link(mod!, 'nonid', '고객', '주문');
    await expect(attr(ent(mod!, '주문'), '고객번호')).toHaveCount(1, { timeout: 15_000 });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });
  const delDlg = (p: Page) => p.getByRole('dialog').filter({ hasText: '삭제할까요?' });

  test('[BH-model-219] [취소] 또는 Esc → 창이 닫히고 그대로', async () => {
    const p = mod!;
    await openModel(p, area);
    await pick(p, '고객');
    await cvKey(p, 'Delete');
    await expect(delDlg(p)).toBeVisible();
    await delDlg(p).getByRole('button', { name: '취소' }).click();
    await expect(delDlg(p)).toHaveCount(0);
    await expect(ent(p, '고객')).toHaveCount(1);
    await pick(p, '고객');
    await cvKey(p, 'Delete');
    await expect(delDlg(p)).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(delDlg(p)).toHaveCount(0);
    await expect(ent(p, '고객')).toHaveCount(1);
    await expect(edges(p)).toHaveCount(1);
  });

  test('[BH-model-218] [삭제] → 엔터티 · 관계 · 보기 배치가 지워지고 자식 FK는 고른 대로, 토스트 ‘‘<엔터티>’을(를) 삭제했습니다 · 관계 <n> · FK <n> 삭제’ + [실행 취소]', async () => {
    const p = mod!;
    await openModel(p, area);
    await pick(p, '고객');
    await cvKey(p, 'Delete');
    const d = delDlg(p);
    await expect(d).toBeVisible();
    await d.getByLabel(/FK 속성도 삭제/).check();
    await d.getByRole('button', { name: '삭제', exact: true }).click();
    await expect(d).toHaveCount(0);
    const t = toast(p, /‘고객’(을|를|을\(를\)) 삭제했습니다 · 관계 1 · FK 1 삭제/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await expect(ent(p, '고객')).toHaveCount(0);
    await expect(edges(p)).toHaveCount(0);
    await expect(attr(ent(p, '주문'), '고객번호'), '자식 FK 삭제(고른 대로)').toHaveCount(0);
    // [실행 취소]
    await t.getByRole('button', { name: '실행 취소' }).click();
    await expect(ent(p, '고객')).toHaveCount(1);
    await expect(edges(p)).toHaveCount(1);
    // 일반 속성으로 남기기
    await pick(p, '고객');
    await cvKey(p, 'Delete');
    await d.getByLabel(/일반 속성으로 남기기/).check();
    await d.getByRole('button', { name: '삭제', exact: true }).click();
    await expect(toast(p, /‘고객’(을|를|을\(를\)) 삭제했습니다 · 관계 1 · FK 1 일반 속성으로 유지/)).toBeVisible();
    await expect(attr(ent(p, '주문'), '고객번호'), '일반 속성으로 남음').toHaveCount(1);
    await expect(attr(ent(p, '주문'), '고객번호')).not.toContainText('(FK)');
  });
});

/* ═════════ 9. 키보드 ═════════ */
test.describe('캔버스 키보드(220 ~ 222 · 226 · 227 · 229)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    area = await mkArea('G6B03 키보드');
    await openModel(mod!, area);
    await draw(mod!, { name: '고객', x: 150, y: 140, pk: { name: '고객번호', term: true }, attrs: [{ name: '쀍미준수' }] });
    await draw(mod!, { name: '주문', x: 520, y: 140, pk: { name: '주문번호', term: true } });
    await draw(mod!, { name: '배송', x: 150, y: 520, pk: { name: '배송번호' } });
    await savedServer(mod!);
    await basisReady(mod!, area);
  });
  const activeId = (p: Page) => p.evaluate(() => document.activeElement?.id ?? '');

  test('[BH-model-220] Tab으로 캔버스 진입 → 엔터티 하나에만 탭이 머물고 포커스 엔터티가 선택 · 패널이 따라옴(읽기 이름 ‘<이름>, 속성 <n>개, 미준수 <n>, 선택됨’)', async () => {
    const p = mod!;
    await openModel(p, area);
    await clickCv(p, 420, 400);
    await expect(p.locator('#sel-info')).toHaveText('선택 없음');
    await expect(p.locator('.react-flow__node-entity .node[tabindex="0"]'), '탭이 머무는 엔터티는 하나').toHaveCount(1);
    // 캔버스 안 도구 막대를 지나 Tab으로 들어간다 — 처음 닿는 엔터티 = 첫 엔터티, 다음 Tab은 다른 엔터티로 가지 않음
    await cv(p).focus();
    let id = '';
    for (let i = 0; i < 40 && !id.startsWith('n-'); i++) {
      await p.keyboard.press('Tab');
      id = await activeId(p);
    }
    expect(id, 'Tab으로 엔터티에 닿음').toMatch(/^n-/);
    const name = (await p.locator(`#${id} .nh .title`).innerText()).trim();
    await expect(p.locator('#sel-info'), '포커스 = 선택').toHaveText(`선택: ${name}`);
    await expect(p.locator('#rp-title'), '패널이 따라옴').toContainText(name);
    await expect.soft(p.locator(`#${id}`), '읽기 이름').toHaveAttribute('aria-label', /^.+, 속성 \d+개, 미준수 \d+, 선택됨$/);
    await p.keyboard.press('Tab');
    expect(await activeId(p), '다음 Tab은 다른 엔터티로 가지 않음(탭 정지 하나)').not.toMatch(/^n-/);
    // 선택된 것이 있으면 그 엔터티로
    await pick(p, '배송');
    await expect(p.locator('.react-flow__node-entity .node[tabindex="0"]')).toHaveCount(1);
    await expect(p.locator('.react-flow__node-entity .node[tabindex="0"]')).toHaveAttribute('id', (await ent(p, '배송').getAttribute('id'))!);
  });

  test('[BH-model-221] 포커스 엔터티에서 방향키 → 그 방향의 가장 가까운 엔터티로 선택 · 포커스, 없으면 ‘<방향>에 엔터티가 없습니다’', async () => {
    const p = mod!;
    await openModel(p, area);
    const focusedName = () => p.evaluate(() => document.activeElement?.closest('.node')?.querySelector('.nh .title')?.textContent ?? `(엔터티 아님: ${document.activeElement?.tagName})`);
    await pick(p, '고객');
    await p.keyboard.press('ArrowRight');
    await expect(p.locator('#sel-info')).toHaveText('선택: 주문');
    await expect.poll(focusedName, { message: '포커스도 주문으로' }).toBe('주문');
    await p.keyboard.press('ArrowLeft');
    await expect(p.locator('#sel-info')).toHaveText('선택: 고객');
    await p.keyboard.press('ArrowDown');
    await expect(p.locator('#sel-info')).toHaveText('선택: 배송');
    await expect.poll(focusedName, { message: '포커스도 배송으로' }).toBe('배송');
    await p.keyboard.press('ArrowDown');
    await expect(p.locator('#cv-live')).toHaveText('아래에 엔터티가 없습니다');
    await expect(p.locator('#sel-info')).toHaveText('선택: 배송');
  });

  test('[BH-model-222] 포커스 엔터티에서 Shift+방향키 → 16px씩 움직이고 저장(포커스 유지)', async () => {
    const p = mod!;
    await openModel(p, area);
    await zl(p).click();
    await pick(p, '주문');
    await ent(p, '주문').focus();
    const b0 = (await ent(p, '주문').boundingBox())!;
    await p.keyboard.press('Shift+ArrowRight');
    await p.keyboard.press('Shift+ArrowDown');
    await expect.poll(async () => Math.round((await ent(p, '주문').boundingBox())!.x - b0.x)).toBe(16);
    await expect.poll(async () => Math.round((await ent(p, '주문').boundingBox())!.y - b0.y)).toBe(16);
    expect(await activeId(p), '포커스 유지').toBe((await ent(p, '주문').getAttribute('id'))!);
    await savedServer(p);
    const rel = (await ent(p, '주문').boundingBox())!.x - (await ent(p, '고객').boundingBox())!.x;
    await openModel(p, area);
    await zl(p).click();
    await expect.poll(async () => Math.round((await ent(p, '주문').boundingBox())!.x - (await ent(p, '고객').boundingBox())!.x), { message: '저장됨 — 다시 열어도 옮긴 자리' }).toBe(Math.round(rel));
  });

  test('[BH-model-226] Esc → 열린 작은 창 · 메뉴를 닫고 선택 도구로(해소 창이면 그 창의 취소)', async () => {
    const p = mod!;
    await openModel(p, area);
    const selBtn = p.locator('.cv-toolbar [data-tool="select"]');
    await cvKey(p, 'm');
    await expect(selBtn).toHaveAttribute('aria-pressed', 'false');
    await cvKey(p, 'Escape');
    await expect(selBtn, '선택 도구로').toHaveAttribute('aria-pressed', 'true');
    // 관계 종류 메뉴
    await p.locator('#relbtn').click();
    await expect(p.locator('#relmenu')).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(p.locator('#relmenu')).toHaveCount(0);
    await cvKey(p, 'Escape');
    await expect(selBtn).toHaveAttribute('aria-pressed', 'true');
    // 표 보기
    await p.locator('#b-grid').click();
    await expect(p.locator('#grid')).toBeVisible();
    await p.locator('#grid').press('Escape');
    await expect(p.locator('#grid'), '표 보기 닫힘').toHaveCount(0);
    // 중복 해소 창이 열려 있으면 Esc = 그 창의 취소(연결 취소 — model.html 1977). 재귀로 역할명 창을 연다
    await link(p, 'nonid', '고객', '고객');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    const n0 = await edges(p).count();
    await cvKey(p, 'Escape');
    await expect(dw, '해소 창 닫힘').toHaveCount(0);
    await expect(toast(p, '연결을 취소했습니다 — 모델은 그대로입니다'), '그 창의 취소로 처리').toBeVisible();
    await expect(edges(p), '관계 없음').toHaveCount(n0);
  });

  test('[BH-model-226] Esc → 내보내기 메뉴를 닫음', async () => {
    const p = mod!;
    await openModel(p, area);
    // 내보내기 메뉴(model.html 26 #mi-export · 2005 expmenu) — ⋯ ‘이미지로 내보내기’로 열고(머리 단추는 목업이 숨김 — T-P3-033 조정자 결정) Esc로 닫힘
    await p.getByRole('button', { name: '더 보기' }).first().click();
    await p.getByRole('menuitem', { name: '이미지로 내보내기' }).click();
    const menu = p.locator('#expmenu');
    await expect(menu, '내보내기 메뉴 열림').toBeVisible();
    await cvKey(p, 'Escape');
    await expect(menu, '내보내기 메뉴 Esc로 닫힘').toBeHidden();
  });

  test('[BH-model-227] Ctrl+F → 표 보기를 열고 찾기 칸에 포커스', async () => {
    const p = mod!;
    await openModel(p, area);
    await cvKey(p, 'Control+f');
    await expect(p.locator('#grid')).toBeVisible();
    await expect(p.locator('#g-find')).toBeFocused();
    await p.keyboard.press('Escape');
  });

  test('[BH-model-229] 버튼 · 링크 · 메뉴 항목에서 Enter · Space → 그 버튼만 · 캔버스 속성 추가 등으로 새지 않음 · 우측 패널 안에서는 캔버스 단축키 없음', async () => {
    const p = mod!;
    await openModel(p, area);
    await pick(p, '고객');
    // 확대 막대 [맞춤] 단추에서 Enter · Space — 속성 입력 행이 열리지 않음
    await zl(p).click();
    const fit = p.locator('#zfit');
    await fit.focus();
    await p.keyboard.press('Enter');
    await p.keyboard.press('Space');
    await expect(attrIn(p), 'Enter가 캔버스 속성 추가로 새지 않음').toHaveCount(0);
    // 배율 글자 단추 Space = 그 단추만(100%)
    await p.locator('#zi').click();
    await zl(p).focus();
    await p.keyboard.press('Space');
    await expect(zl(p)).toHaveText('100%');
    await expect(attrIn(p)).toHaveCount(0);
    // 우측 패널 안에서 e · m · r — 도구가 바뀌지 않음
    const selBtn = p.locator('.cv-toolbar [data-tool="select"]');
    await p.locator('#rp-title').focus();
    for (const k of ['e', 'm', 'r', 'Enter']) await p.keyboard.press(k);
    await expect(selBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#cpick')).toHaveCount(0);
    await expect(attrIn(p)).toHaveCount(0);
  });
});

/* ═════════ 10. 엔터티 용어 신청 중 표시(181) ═════════ */
test.describe('엔터티 용어 신청 중인 엔터티(181)', () => {
  // 사전 단어로만 이뤄진 이름(지난 회차 ‘쀍신청엔터티’는 미등록 단어 검사로 바구니에 담기지 않음)
  const NAME = '배송';
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    // tmod가 사전 바구니로 엔터티 용어를 신청(화면) — 결재 진행 중 = 신청 중(승인하지 않음)
    const p = mod!;
    await requestEntityTerm(p, NAME, 'DLVR', 'G6B03 엔터티 용어 신청 중 표시 확인');
    area = await mkArea('G6B03 신청중');
    await openModel(p, area);
    await draw(p, { name: NAME, x: 150, y: 140 });
    await savedServer(p);
  });

  test('[BH-model-181] 엔터티 용어 신청 중인 엔터티 → 머리에 조합 색 점(툴팁 ‘엔터티 용어 신청 중’ — model.html 597 dot-i s-comb)', async () => {
    const p = mod!;
    await openModel(p, area);
    const dot = ent(p, NAME).locator('.nh [title="엔터티 용어 신청 중"]');
    await expect(dot, '툴팁 ‘엔터티 용어 신청 중’인 점').toHaveCount(1);
    // 조합 상태 색 — 같은 화면의 ‘조합’ 상태 표시와 같은 색 계열(목업 s-comb)
    await expect(dot, '조합 상태 점').toHaveClass(/comb/);
  });
});

/* ═════════ 11. 확정 직전 실행 시점 확인(174) — 영역을 확정 신청 상태로 바꾸므로 파일 맨 끝 ═════════ */
test.describe('확정 직전 실행 시점 확인(174)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(180_000);
    area = await mkArea('G6B03 실행시점');
    // 확정 신청이 모델 검증에 막히지 않게(막음 0) — 엔터티 정의 · 테이블명 · 속성 설명 · PK(표준 예외)를 공동 편집 쓰기로 넣는다(p3cov cleanModel과 같은 꼴)
    const vr = (await (await mod!.request.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; state: string }> };
    const ver = vr.items.find((x) => x.state === 'edit')!.ver;
    const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(mod!.context()) });
    try {
      const before = ws.acked;
      const eid = `e-g6b03-174-${randomUUID().slice(0, 8)}`;
      transactAtomic(ws.doc, (d) => {
        addEntity(d, { id: eid, name: '고객', phys: 'CUST', desc: '고객 정보를 관리한다', attrs: [{ id: `a-${eid}`, name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '고객번호를 나타내는 값입니다', s: 'ex', exReason: 'G6B03 시험 — 표준 예외' }] });
        addView(d, { id: 'all', name: '전체', pos: [{ entity: eid, x: 150, y: 140 }] });
      });
      await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
      expect(ws.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
    } finally {
      ws.destroy();
    }
  });

  // 실행 시점 조건을 바꾸는 방법 = 다른 탭(같은 사용자 · API)에서 확정 신청(목업 model.html 327 guard — ‘another tab may have submitted’).
  // 계정 사용 중지(세션 회수)는 알림 연결(SSE bye — T-P3-703)이 곧바로 로그인 화면으로 보내 입력 자체가 사라지므로 이 행의 조건이 아니다(G6 1회차 실패 원인).
  test('[BH-model-174] 입력 중 다른 탭에서 확정 신청돼 편집할 수 없게 된 뒤 확정 → 입력을 되돌리고(새 행 삭제) 이유 토스트', async () => {
    const p = mod!;
    await openModel(p, area);
    const e = ent(p, '고객');
    await pick(p, '고객');
    await cvKey(p, 'Enter');
    await attrIn(p).fill('쀍확정직전');
    await expect(opts(p).filter({ hasText: '그대로 입력' })).toHaveCount(1, { timeout: 15_000 });
    // 입력하는 사이 실행 시점 조건이 바뀜 — 같은 사용자가 다른 탭(API)에서 v1 확정 신청
    const vs = async () => ((await (await p.request.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; rev: number; state: string }> }).items;
    const v = (await vs()).find((x) => x.state === 'edit')!;
    const post = (seq: number) => p.request.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: 'G6B03 실행 시점 신청', why: 'G6B03 실행 시점 확인 시험' } });
    let r = await post(0);
    if (r.status() === 409) {
      const b = (await r.json()) as { detail?: { frozenSeq?: number } };
      if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
    }
    expect(r.status(), `확정 신청 — ${await r.text()}`).toBe(201);
    await expect.poll(async () => (await vs()).some((x) => x.state === 'review')).toBe(true);
    const why = p.locator('#toasts .toast').filter({ hasText: /상태가 바뀌었습니다|검토 중이라 편집할 수 없/ });
    // 바뀐 상태가 화면(공동 편집 연결)에 닿을 때까지 — 바뀐 순간 알림이 뜨면 닿은 것(뜨지 않아도 아래 확정 순간 토스트로 판정)
    await why.first().waitFor({ timeout: 15_000 }).catch(() => undefined);
    // 입력 칸이 먼저 사라지는 경로로 통과하지 않는다(TPG6B03-06): 확정 동작 직전까지 입력은 열려 있어야 한다(model.html 1683 — 확정 직전에 다시 확인)
    await expect(attrIn(p), '확정 직전까지 입력 칸이 열려 있음').toBeVisible();
    await expect(attrIn(p)).toHaveValue('쀍확정직전');
    const n0 = await why.count();
    await attrIn(p).press('Enter');
    await expect(why, '확정 순간 이유 토스트(새로)').toHaveCount(n0 + 1, { timeout: 10_000 });
    await expect(attrIn(p), '입력을 되돌림').toHaveCount(0);
    await expect(attr(e, '쀍확정직전'), '새 행은 삭제(속성이 생기지 않음)').toHaveCount(0);
  });
});
