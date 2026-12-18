// T-P2-G6F01 — 배타 관계 E2E(BH-model-187 · 208 · 209 · 210): 보강 시험(G6B03)에 없던 행을 이 FE 작업에서 함께 쓴다(장부 g6b-ledger G6B03 112행).
// 기대 근거(목업 = 사양): docs/impl/trace/behaviors/model.json 각 행의 expected + docs/ux/mockups/model.html 725 ~ 731줄(보라색 호 · ‘배타’ 글자) ·
//   2137 ~ 2145줄(배타 도구 — 고름 표시 · 안내 · 묶기 · 다시 고르기). 문구는 expected 문장 그대로.
// 데이터: tadm이 API로 시스템 ERP · 새 업무 영역(고유 이름). 모델 내용은 화면(tmod — 모델러, 담당 ERP)으로만 만든다.
// 공동 편집: 이 파일이 collab을 띄운다(model-g6b03.spec.ts와 같은 꼴). 구현이 기대와 다르면 시험은 실패로 둔다(skip · fixme · 기대 완화 없음).
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { apiAs } from '../fixtures/dict-changes-data';
import { openAs } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'only-on-failure', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ timeout: 120_000 });

const ROOT = resolve(__dirname, '../..');
const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let mod: Page | null = null;

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    await mod?.context().close();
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

/* ───────── 화면 도우미 ───────── */
const toast = (p: Page, text: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: text });
const cv = (p: Page) => p.locator('#cv');
const nodes = (p: Page) => p.locator('.react-flow__node-entity .node');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ent = (p: Page, name: string) => nodes(p).filter({ has: p.locator('.nh .title', { hasText: new RegExp(`^${esc(name)}$`) }) });
const attrIn = (p: Page) => p.getByRole('combobox', { name: '속성 이름' });
const edges = (p: Page) => p.locator('g[data-rel]');
const relIds = (p: Page) => edges(p).evaluateAll((gs) => gs.map((g) => g.getAttribute('data-rel') ?? ''));
const hit = (p: Page, id: string) => p.locator(`g[data-rel="${id}"] path.hit`);
const arcs = (p: Page) => p.locator('#world g.xor');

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
/** 화면으로 엔터티 그리기(속성 없이) — [엔터티] 도구 → 캔버스 클릭 → 이름 Enter → 이어 열린 속성 입력 행은 Esc */
async function draw(p: Page, name: string, x: number, y: number): Promise<void> {
  await p.locator('.cv-toolbar').getByRole('button', { name: /^엔터티/ }).click();
  const b = (await cv(p).boundingBox())!;
  await p.mouse.click(b.x + x, b.y + y);
  const nm = p.getByRole('combobox', { name: '엔터티 이름' });
  await expect(nm).toBeVisible();
  await nm.fill(name);
  await nm.press('Enter');
  await expect(ent(p, name)).toHaveCount(1, { timeout: 15_000 });
  await expect(async () => {
    if (await attrIn(p).count()) await attrIn(p).press('Escape', { timeout: 2_000 }).catch(() => undefined);
    await expect(attrIn(p)).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}
/** 관계 만들기(키보드 — 부모 포커스 → R → 종류 1 → 자식 고르기). 새로 생긴 관계선 id를 돌려준다 */
async function link(p: Page, from: string, to: string): Promise<string> {
  const before = await relIds(p);
  await ent(p, from).focus();
  await expect(p.locator('#sel-info')).toHaveText(`선택: ${from}`);
  await p.keyboard.press('r');
  const dlg = p.locator('#cpick');
  await expect(dlg).toBeVisible();
  await p.keyboard.press('1');
  await dlg.getByRole('option', { name: from === to ? `${to} (재귀)` : to, exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(async () => (await relIds(p)).length, { message: `${from} → ${to} 관계선` }).toBe(before.length + 1);
  return (await relIds(p)).find((x) => !before.includes(x))!;
}
/** 배타 도구 켜기 — 관계 ▾ 메뉴의 ‘배타 관계 묶기’ */
async function xorTool(p: Page): Promise<void> {
  await p.locator('#relbtn').click();
  await expect(p.locator('#relmenu')).toBeVisible();
  await p.locator('#relmenu').getByText('배타 관계 묶기').click();
  await expect(p.locator('#hint')).toHaveText(HINT.tool);
}
const HINT = {
  tool: '같은 부모에서 나간 관계선 2개를 차례로 클릭하세요 · Esc 취소',
  next: '두 번째 관계선을 클릭하세요 · 같은 부모에서 나간 관계여야 합니다',
};
const BAD = '같은 부모에서 나간 관계선 2개를 고르세요';

test.describe('배타 관계 묶기(tmod — model.edit, 작업 중 버전)', () => {
  let area = '';
  // 부모 → 자식1 · 부모 → 자식2(같은 부모) · 자식1 → 자식2(다른 부모) · 부모 → 부모(재귀)
  const R = { a: '', b: '', other: '', self: '' };
  test.beforeAll('준비 — collab · 시스템 ERP · 영역 · 엔터티 3 · 관계 4', async ({ browser }) => {
    test.setTimeout(300_000);
    const problem = collabEnvProblem();
    expect(problem, problem ?? '').toBeNull();
    collab = await startFixedCollab();
    adm = await apiAs(BASE, 'tadm');
    await ensureSystem(adm, 'ERP', '통합ERP', 'Oracle');
    mod = await openAs(browser, BASE, 'tmod');
    await mod.setViewportSize({ width: 1920, height: 1080 });
    area = await mkArea('G6F01 배타');
    await openModel(mod, area);
    // 자리(재귀 고리 = 부모 오른쪽 위 모서리 위쪽 20px — 그 위쪽 선을 누른다):
    // · 부모보다 위에 엔터티가 하나 있어야 한다 — 화면을 열면 다이어그램 맨 위가 캔버스 위 끝에 맞춰져, 부모가 맨 위면 고리 위쪽 선이 캔버스 밖으로 잘린다.
    // · 부모에서 나가는 선이 고리를 가로지르면 안 된다 — 관계선 그리는 순서(id 순 — 실행마다 다름)에 따라 고리 대신 그 선이 눌린다.
    // → 자식일 = 왼쪽 위(선이 부모 위 · 왼쪽으로 나감), 자식이 = 같은 줄 오른쪽(선이 오른쪽 가운데로 나감), 자식일 → 자식이 선은 부모 위로 60px 넘게 지나간다.
    // · 그리는 순서: 왼쪽 위(자식일)부터 — 빈 캔버스 가운데(가로 50% · 세로 45%)에는 시작 안내(#cv-start — ‘모델 엑셀로 시작’ 링크)가 떠 있어,
    //   첫 엔터티를 가운데(부모 자리)에 놓으면 그 링크가 눌려 가져오기 화면으로 넘어간다. 엔터티가 하나 생기면 안내는 사라진다. 자리(좌표)는 그대로다.
    await draw(mod, '쀍자식일', 100, 160);
    await draw(mod, '쀍부모', 460, 420);
    await draw(mod, '쀍자식이', 900, 420);
    R.a = await link(mod, '쀍부모', '쀍자식일');
    R.b = await link(mod, '쀍부모', '쀍자식이');
    R.other = await link(mod, '쀍자식일', '쀍자식이');
    R.self = await link(mod, '쀍부모', '쀍부모');
    await mod.keyboard.press('Escape');
    await savedServer(mod);
    await basisReady(mod, area);
  });

  test('[BH-model-208] 배타 도구로 첫 관계선 클릭 → 선이 골라짐 표시 · 안내 ‘두 번째 관계선을 클릭하세요 · 같은 부모에서 나간 관계여야 합니다’', async () => {
    const p = mod!;
    await openModel(p, area);
    await expect(edges(p)).toHaveCount(4);
    await xorTool(p);
    await hit(p, R.a).click({ force: true });
    await expect(hit(p, R.a), '첫 선 = 골라짐 표시(model.html 32 · 721 path.hit.pick)').toHaveClass(/\bpick\b/);
    await expect(p.locator('#world path.hit.pick'), '고른 선은 하나').toHaveCount(1);
    await expect(p.locator('#hint')).toHaveText(HINT.next);
    // 배타 도구의 선 클릭은 고르기 — 관계 패널로 가지 않는다
    await expect(p.locator('#rel-name')).toHaveCount(0);
    await p.keyboard.press('Escape');
    await expect(p.locator('#world path.hit.pick'), 'Esc = 고르기 취소').toHaveCount(0);
  });

  test('[BH-model-210] 부모가 다르거나 재귀 관계를 고를 때 → 묶지 않고 토스트 ‘같은 부모에서 나간 관계선 2개를 고르세요’ · 다시 고르기', async () => {
    const p = mod!;
    await openModel(p, area);
    for (const [second, what] of [[R.other, '부모가 다른 관계'], [R.self, '재귀 관계']] as const) {
      await xorTool(p);
      await hit(p, R.a).click({ force: true });
      await expect(hit(p, R.a)).toHaveClass(/\bpick\b/);
      const n0 = await toast(p, BAD).count();
      // 재귀 고리는 상자 가운데가 선 위가 아니다 — 고리 위쪽 가로 선(상자 위 끝)을 누른다
      const hb = (await hit(p, second).boundingBox())!;
      if (second === R.self) {
        // 누를 지점에 실제로 있는 요소(재귀 고리 클릭 확인 — 선의 클릭 영역이어야 한다)
        const at = await p.evaluate(([x, y]) => {
          const el = document.elementFromPoint(x!, y!);
          const g = el?.closest('g[data-rel]');
          return { tag: el?.tagName ?? '', cls: String((el as SVGElement | null)?.getAttribute?.('class') ?? ''), rel: g?.getAttribute('data-rel') ?? '', d: document.querySelector(`g[data-rel] path.hit`) ? [...document.querySelectorAll('g[data-rel] path.hit')].map((h) => h.getAttribute('d')).join(' | ') : '' };
        }, [hb.x + hb.width / 2, hb.y + 2]);
        console.log('[g6f01 재귀 클릭 지점]', JSON.stringify({ hb, at }));
        expect({ rel: at.rel, tag: at.tag.toLowerCase(), hit: at.cls.split(' ').includes('hit') }, `재귀 고리 위쪽 지점의 요소(${at.tag}.${at.cls}) = 그 관계선의 클릭 영역(path.hit)`).toEqual({ rel: R.self, tag: 'path', hit: true });
        await p.mouse.click(hb.x + hb.width / 2, hb.y + 2);
      }
      else await hit(p, second).click({ force: true });
      await expect.poll(() => toast(p, BAD).count(), { message: `${what} — 토스트` }).toBeGreaterThan(n0);
      await expect(arcs(p), `${what} — 묶지 않음`).toHaveCount(0);
      // 다시 고르기: 고른 선이 비고 배타 도구가 켜진 채 처음 안내로
      await expect(p.locator('#world path.hit.pick'), `${what} — 고른 선 비움`).toHaveCount(0);
      await expect(p.locator('#hint'), `${what} — 다시 고르기 안내`).toHaveText(HINT.tool);
      await expect(p.locator('#relbtn')).toHaveAttribute('aria-pressed', 'true');
      await p.keyboard.press('Escape');
    }
    // 서버본에도 묶음 없음
    await openModel(p, area);
    await expect(edges(p)).toHaveCount(4);
    await expect(arcs(p)).toHaveCount(0);
  });

  test('[BH-model-209][BH-model-187] 같은 부모의 두 번째 관계선 클릭 → 배타로 묶고 토스트 · 두 선 사이에 보라색 호와 ‘배타’ 글자(다시 열어도)', async () => {
    const p = mod!;
    await openModel(p, area);
    await xorTool(p);
    await hit(p, R.a).click({ force: true });
    await expect(p.locator('#hint')).toHaveText(HINT.next);
    await hit(p, R.b).click({ force: true });
    await expect(toast(p, '‘쀍부모’에서 나가는 관계 2개를 배타 관계로 묶었습니다 — 한 행은 둘 중 하나와만 관계를 가집니다'), '209 토스트').toBeVisible({ timeout: 15_000 });
    await expect(p.locator('#relbtn'), '209 묶은 뒤 도구는 선택으로').toHaveAttribute('aria-pressed', 'false');
    // 187 — 호 하나 · 보라색 · ‘배타’ 글자
    const look = async () => {
      await expect(arcs(p), '187 배타 호 하나').toHaveCount(1);
      const c = await arcs(p).evaluate((g) => {
        const d = document.createElement('div');
        d.style.color = 'var(--violet)';
        document.body.appendChild(d);
        const violet = getComputedStyle(d).color;
        d.remove();
        const path = g.querySelector('path')!, text = g.querySelector('text')!;
        const box = path.getBoundingClientRect();
        return { violet, stroke: getComputedStyle(path).stroke, fill: getComputedStyle(text).fill, text: text.textContent, w: box.width, h: box.height };
      });
      expect(c.stroke, '187 호 = 보라색').toBe(c.violet);
      expect(c.fill, '187 글자 = 보라색').toBe(c.violet);
      expect(c.text, '187 글자 ‘배타’').toBe('배타');
      expect(c.w + c.h, '187 호가 그려짐(크기 있음)').toBeGreaterThan(10);
      await expect(arcs(p).locator('text')).toBeVisible();
    };
    await look();
    // 호는 두 선(부모 → 자식일 · 부모 → 자식이)의 부모 쪽 22px 지점 사이(model.html 725 along(p.d, 22))
    const pb = (await ent(p, '쀍부모').boundingBox())!, ab = (await arcs(p).locator('path').boundingBox())!;
    const cx = ab.x + ab.width / 2, cy = ab.y + ab.height / 2;
    expect(cx, '187 호는 부모 가까이(가로 — 상자에서 80px 안)').toBeGreaterThan(pb.x - 80);
    expect(cx, '187 호는 부모 가까이(가로 — 자식 쪽 아님)').toBeLessThan(pb.x + pb.width + 80);
    expect(cy, '187 호는 부모 가까이(세로)').toBeGreaterThan(pb.y - 80);
    expect(cy, '187 호는 부모 가까이(세로)').toBeLessThan(pb.y + pb.height + 80);
    await savedServer(p);
    await openModel(p, area);
    await look();
  });
});
