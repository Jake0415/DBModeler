// S-07 담당 밖 시스템 · 영역 접근 → 403(주소 직접 입력 포함) — T-P2-407, 역할 시나리오 QA. 결재 문서 범위 밖 열람은 T-P2-604 몫.
// 기대 근거(구현에서 베끼지 않음):
// - 목업 docs/ux/mockups/model.html 292줄(범위 밖 → need ‘이 시스템 조회 범위(내 담당 시스템)’ · what ‘<시스템> 모델’) · 2870 ~ 2876줄(조회 전용 —
//   도구 흐리게 · 역할 없으면 body.norole → assets/model.css 280줄 도구 숨김 · #savest 툴팁 ‘조회 전용 — 모델 편집은 모델러 역할만 할 수 있습니다 · 지금 역할: <역할>’ ·
//   담당 밖이면 #ban-view ‘조회 전용 — 내 담당 시스템(<내 시스템>)에 <시스템>이/가 없습니다.’). ddl.html 87줄 · outputs.html 98줄(need ‘이 시스템 조회 범위’ ·
//   what ‘<시스템> DDL’ · ‘<시스템> 산출물’). assets/app.js 990줄(주소의 ?system= · ?area=가 범위 밖이면 공통 403 — need ‘이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만’ ·
//   what <시스템 이름>: system.html · import-excel.html은 이 공통 판정). system.html 131 ~ 135줄([+ 업무 영역] 담당 밖이면 흐리게 + 이유).
// - 동작 목록 BH-model-002 · 037 · BH-ddl-001 · BH-outputs-001 · BH-import-excel-021 · BH-_shell-080(볼 수 있는 시스템만).
// - 권한표 packages/rules PERMS: model.view(36줄, '*' — 내부 = 기관 전체, 외주 · 감리 = 담당 시스템) · model.edit(37줄, modeler · biz, 담당 시스템) ·
//   area.create(38줄, modeler · da · admin, 담당 시스템) · out.export(42줄). 계약 catalog: 범위 제한 계정은 모르는 영역도 403 FORBIDDEN_SCOPE, 기관 전체 조회 계정은 404.
// - collab 접속 판정 packages/model-doc/src/protocol.ts 21 ~ 31줄 DenyReason: 조회 범위 밖 = 'not-found'(존재 숨김 §13.2 — ‘forbidden’ 사유는 없다) ·
//   쓰기 거부 RejectReason 'read-only' · 저장 ACK { t: 'ack' }.
// - 계정 packages/domain test-accounts: tmod(modeler · 외주 · ERP) · taud(auditor · 감리 · ERP) · tda2(da · 내부 · RQMS) · tmodin(modeler · 내부 · ERP) · tadm(준비).
// 준비: 시드에 catalog가 없다(D-043) — tadm이 API로 ERP · SCM · RQMS와 영역 ERP ‘인사관리’ · SCM ‘구매’ · RQMS ‘요구사항’을 만든다(DB 직접 삽입 없음).
//   collab은 이 파일이 DB 초기화 뒤에 띄우고 끝에 끈다(collab-server.ts).
// 판정: 흐름에 꼭 필요한 값(영역 id · 403 화면으로 바뀜)은 그 자리에서 단언하고, 목업 문구 · 코드 비교는 await sx(실패로 남고 뒤 단계는 계속 돈다).
// what의 시스템 이름: 범위 밖 영역은 영역 조회가 403이라 화면이 시스템 이름을 모른다(존재 숨김) — s08(T-P2-503)과 같이 ‘<시스템> X’ 또는 ‘X’를 받고 관찰로 남긴다.
// 알려진 열린 결함: F-457(GET /areas/{id}/versions 미구현 404 — T-P2-602) — 관찰로만.
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse, type Browser, type BrowserContext, type Page, type Response } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { PERMS } from '../../packages/rules/src/perms';
import { addEntity, entitiesMap, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { XLSX_MIME, defXlsx, okRows } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, startCollab, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { ROLE_NAME, gapExpect, loginWith, roleLine, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

// afterAll은 등록 순서대로 돈다 — collab 종료(프로세스가 끝날 때까지 기다림)를 DB 복원 · 잠금 해제(resetScenarioBeforeAll)보다 먼저 등록한다(TP2407-01)
test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  for (const c of clients) c.destroy();
  const h = collab;
  collab = null;
  await stopCollab(h);
  for (const c of contexts) await c.close().catch(() => undefined);
  if (notes.length) console.info(`[S-07 관찰]\n${notes.join('\n')}`);
});

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const VIEW = { width: 1920, height: 1080 };
const SHOT_DIR = resolve(ROOT, 'test-results/s407');

const ERP = { code: 'ERP', name: '통합ERP' };
const SCM = { code: 'SCM', name: '공급망' };
const RQMS = { code: 'RQMS', name: '요구사항관리' };
const UNKNOWN = '00000000-0000-4000-8000-0000000000aa';
/** 목업 model.html 292줄 · ddl.html 87줄 · outputs.html 98줄 · app.js 990줄 */
// 모델 화면 주소의 범위 밖 영역은 403 화면이 아니라 첫 영역 + 안내(D-084 ①) — screenMoved
const NEED_VIEW = '이 시스템 조회 범위';
const NEED_SHELL = '이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만';
/** 조회 전용 툴팁 — D-052 ②(D4): 편집 역할은 PERMS model.edit(modeler · biz) 그대로 ‘모델러 · 업무 담당자’(목업 model.html 2874줄 ‘모델러’와의 차이는 F-541) */
const EDIT_ROLES = (PERMS.find((p) => p.id === 'model.edit')?.roles ?? []).map((r) => ROLE_NAME[r]).join(' · ');
const roTip = (roles: readonly string[]) => `조회 전용 — 모델 편집은 ${EDIT_ROLES} 역할만 할 수 있습니다 · 지금 역할: ${roleLine(roles)}`;

type Id = 'tadm' | 'tmod' | 'taud' | 'tda2' | 'tmodin';
const acct = (id: Id) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
};

/** 목업 · 권한표 · 계약과 다른 점 — 파일 끝 시험이 판정 */
const gaps: string[] = [];
const sx = gapExpect(gaps);
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  test.info().annotations.push({ type: '관찰', description: s });
};

const P = {} as Record<Id, Page>;
const contexts: BrowserContext[] = [];
let collab: CollabHandle | null = null;
const clients: CollabClient[] = [];
const AREA = {} as Record<'erp' | 'scm' | 'rq', string>;
const VER = {} as Record<'erp' | 'scm' | 'rq', number>;

const api = (id: Id): APIRequestContext => P[id].context().request;
const W = { origin: BASE };
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s07-${Date.now()}-${keyN++}` });
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${await r.text()}`).toBe(status);
  return (await r.json()) as T;
};
/** 오류 응답 상태 · code(소프트 — 실패로 남고 계속) */
const softErr = async (label: string, r: APIResponse, status: number, code: string) => {
  const body = await r.text();
  let got: string | undefined;
  try {
    got = (JSON.parse(body || '{}') as { code?: string }).code;
  } catch {
    got = undefined;
  }
  await sx({ status: r.status(), code: got }, `${label} — ${new URL(r.url()).pathname} ${body.slice(0, 160)}`).toEqual({ status, code });
};

async function shot(id: Id, step: string): Promise<void> {
  await P[id].screenshot({ path: resolve(SHOT_DIR, `${step}-${id}.png`), fullPage: false }).catch(() => undefined);
}

/**
 * 403 화면의 분기 — 요청마다 미리 고정한 기대값(TP4203-R201: 응답의 scope 유무를 보고 분기를 고르지 않는다).
 * D-123 ⑤: 시스템 코드는 요청 경로에 사용자가 넣은 값을 되돌려 줄 때만 싣는다.
 * - 'scope' = ?system=<범위 밖 코드>(/system · /import-excel): 403 + &scope=<그 코드> → error.html 46 ~ 48 · 55줄 범위 문구 + [담당 시스템 추가 요청](미리 채움 sys).
 * - 'role'  = ?area=<범위 밖 영역>(/ddl · /outputs · /import-excel — 영역만 거부, 서버가 코드를 싣지 않음): scope 없음 + 지금 역할 문구 + [역할 변경 요청].
 *   (목업 app.js 997줄은 ?area=에도 sysCodeOfArea로 &scope=를 붙이지만, 존재 숨김 D-123 ⑤가 우선 — 조정자 지시 T-P4-203 수정 3)
 * - 'areaScope' = 영역 화면(/ddl · /outputs ?area= — 목업 ddl.html 87 · outputs.html 101 · F-502 · F-1769): 코드 없는 빈 &scope= →
 *   같은 범위 문구 + [마이페이지](/mypage#profile) · [홈으로], 역할 문구 · [역할 변경 요청] · [담당 시스템 추가 요청] 없음(error.html 48 ~ 50)
 */
type Branch403 = 'scope' | 'role' | 'areaScope';
const BRANCH_403 = { system: 'scope', area: 'role', areaScreen: 'areaScope' } as const satisfies Record<'system' | 'area' | 'areaScreen', Branch403>;

/**
 * 403 화면(목업 error.html) — 바뀜은 단언, 문구는 소프트. whatAlt = 시스템 이름 없는 형(존재 숨김 — 관찰).
 * branch = 이 요청의 기대 분기(BRANCH_403 — 호출하는 쪽이 요청 주소 종류로 고정해 넘긴다).
 */
async function screen403(id: Id, label: string, what: string, need: string, whatAlt: string | undefined, branch: Branch403): Promise<void> {
  const p = P[id];
  if (!(await sx(p, `${label} 403 화면으로 바뀜`).toHaveURL(/\/error\?code=403/, { timeout: 15_000 }))) return;
  const q = new URL(p.url()).searchParams;
  const box = p.locator('#err');
  await sx(box.locator('.code'), `${label} 머리`).toHaveText('403 · 권한 없음');
  await sx(box.getByRole('heading', { level: 1 }), `${label} 제목`).toHaveText('이 화면을 볼 권한이 없습니다');
  await sx(q.get('need'), `${label} need(필요한 것)`).toBe(need);
  // scope 유무도 요청별 기대값으로 단언한다 — ?system=은 입력한 코드 그대로, ?area=는 없음(서버가 영역의 시스템 코드를 알려 주지 않음)
  if (branch === 'scope') await sx(q.get('scope'), `${label} scope(범위 밖 시스템 코드 — 입력값 되돌림, D-123 ⑤)`).toBe(SCM.code);
  else if (branch === 'areaScope') await sx(q.get('scope'), `${label} 빈 scope(범위 분기 · 시스템 코드는 싣지 않음 — D-123 ⑤ · F-1769)`).toBe('');
  else await sx(q.get('scope'), `${label} scope 없음(영역만 거부 — 시스템 코드를 싣지 않음, D-123 ⑤)`).toBeNull();
  const gotWhat = q.get('what');
  if (whatAlt !== undefined && gotWhat === whatAlt) {
    note(`${label}: what = ‘${whatAlt}’(목업 ‘${what}’ — 범위 밖 시스템 이름은 존재 숨김으로 모름, 조정자 채택 · s08과 같이 받음)`);
    // 이름 없는 형을 받을 때는 범위 밖 시스템 이름 · 코드가 403 화면 어디에도 나오지 않아야 한다(존재 숨김)
    await sx(box, `${label} 범위 밖 시스템 이름 숨김`).not.toContainText(SCM.name);
    await sx(box, `${label} 범위 밖 시스템 코드 숨김`).not.toContainText(SCM.code);
  } else await sx(gotWhat, `${label} what(대상)`).toBe(what);
  const josa = (w: string) => {
    const c = w.charCodeAt(w.length - 1);
    return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0 ? '은' : '는');
  };
  const shownWhat = gotWhat === whatAlt && whatAlt !== undefined ? whatAlt : what;
  if (branch === 'scope') {
    // 범위 문구(error.html 48줄) — 조회 범위 = 내 담당 시스템 이름(이 계정 = 통합ERP), 역할 문구 · [역할 변경 요청]은 없다
    const mine = acct(id).systems.map((c) => [ERP, SCM, RQMS].find((s) => s.code === c)?.name ?? c).join(', ') || '없음';
    await sx(box.locator('p'), `${label} 이유 줄(범위)`).toHaveText(`${josa(shownWhat)} 내 조회 범위 밖이라 볼 수 없습니다. 조회 범위: 내 담당 시스템(${mine}).`);
    const req = box.getByRole('link', { name: '담당 시스템 추가 요청', exact: true });
    await sx(req, `${label} 담당 시스템 추가 요청`).toBeVisible();
    await sx(req, `${label} 담당 시스템 추가 요청 — 미리 채움(error.html 55줄)`).toHaveAttribute('href', `/mypage?req=sys&sys=${encodeURIComponent(SCM.code)}`);
    await sx(box.getByRole('link', { name: '역할 변경 요청', exact: true }), `${label} 역할 변경 요청 없음(범위 403)`).toHaveCount(0);
    return;
  }
  if (branch === 'areaScope') {
    // 빈 scope — 같은 범위 문구(error.html 48), 요청할 시스템을 모르므로 [마이페이지] · [홈으로](error.html 50 · F-1769)
    const mine = acct(id).systems.map((c) => [ERP, SCM, RQMS].find((s) => s.code === c)?.name ?? c).join(', ') || '없음';
    await sx(box.locator('p'), `${label} 이유 줄(범위 — 빈 scope)`).toHaveText(`${josa(shownWhat)} 내 조회 범위 밖이라 볼 수 없습니다. 조회 범위: 내 담당 시스템(${mine}).`);
    const acts = box.locator('.acts a');
    await sx(acts, `${label} 단추 = [마이페이지] · [홈으로]`).toHaveText(['마이페이지', '홈으로']);
    await sx(acts.nth(0), `${label} [마이페이지] → /mypage#profile`).toHaveAttribute('href', '/mypage#profile');
    await sx(acts.nth(1), `${label} [홈으로] → /`).toHaveAttribute('href', '/');
    await sx(box.getByRole('link', { name: '담당 시스템 추가 요청', exact: true }), `${label} 담당 시스템 추가 요청 없음(코드 모름)`).toHaveCount(0);
    await sx(box.getByRole('link', { name: '역할 변경 요청', exact: true }), `${label} 역할 변경 요청 없음(범위 403)`).toHaveCount(0);
    return;
  }
  await sx(box.locator('p'), `${label} 이유 줄`).toHaveText(`${josa(shownWhat)} ${need} 역할이 필요합니다. 지금 역할: ${roleLine(acct(id).roles)}.`);
  await sx(box.getByRole('link', { name: '역할 변경 요청', exact: true }), `${label} 역할 변경 요청`).toBeVisible();
  await sx(box.getByRole('link', { name: '담당 시스템 추가 요청', exact: true }), `${label} 담당 시스템 추가 요청 없음(영역 거부)`).toHaveCount(0);
}

/**
 * 범위 밖 영역의 모델 화면 주소(D-084 ① · D-070 3 · BH-model-001) — 403 화면이 아니라 열 수 있는 첫 영역(ERP 인사관리)으로 옮기고 안내 토스트.
 * 존재 숨김: 범위 밖 시스템 · 영역 이름이 화면과 카탈로그 응답 본문에 나오지 않는다. 서버 경계는 그대로 — 같은 영역 API 직접 호출은 403 FORBIDDEN_SCOPE.
 */
async function screenMoved(id: Id, label: string): Promise<void> {
  const p = P[id];
  // 대상 카탈로그 = 시스템 목록 · 시스템별 영역 목록(화면의 시스템 · 영역 고르기가 읽는 응답). 읽기 실패는 빈 문자열로 바꾸지 않고 그대로 남겨 실패로 센다(TPG6F27-02)
  type Got = { path: string; status: number; text?: string; err?: string };
  const bodies: Promise<Got>[] = [];
  const onRes = (r: Response) => {
    const path = new URL(r.url()).pathname;
    if (/^\/api\/v1\/systems(\/[^/]+\/areas)?$/.test(path) && r.request().method() === 'GET')
      bodies.push(r.text().then((text) => ({ path, status: r.status(), text }), (e: unknown) => ({ path, status: r.status(), err: String(e) })));
  };
  p.on('response', onRes);
  await p.goto(`/model?area=${AREA.scm}`);
  await sx(p, `${label} 오류 화면으로 바뀌지 않음`).not.toHaveURL(/\/error/, { timeout: 15_000 });
  await sx(p.locator('#ver'), `${label} 모델 화면이 열림`).toBeVisible({ timeout: 30_000 });
  await sx(p, `${label} 첫 영역(ERP 인사관리)으로`).toHaveURL(new RegExp(`area=${AREA.erp}`), { timeout: 15_000 });
  await sx(p.locator('.toast').filter({ hasText: '업무 영역을 열 수 없어' }).first(), `${label} 안내 토스트`).toBeVisible({ timeout: 10_000 });
  // 먼저 화면이 허용 영역 이름을 그렸는지 — 빈 화면이어서 ‘이름 없음’이 통과하지 않게
  await sx(p.locator('body'), `${label} 허용 영역 이름(인사관리)이 화면에`).toContainText('인사관리', { timeout: 15_000 });
  await sx(p.locator('body'), `${label} 범위 밖 시스템 이름 숨김`).not.toContainText(SCM.name);
  await sx(p.locator('body'), `${label} 범위 밖 영역 이름 숨김`).not.toContainText('구매');
  p.off('response', onRes);
  const got = await Promise.all(bodies);
  // 카탈로그 성공 응답을 실제로 받았고 본문을 읽었으며, 그 본문에 허용 영역 이름이 있다 — 그 뒤에 범위 밖 이름 없음을 본다
  await sx(got.filter((g) => g.err !== undefined), `${label} 카탈로그 응답 본문 읽기 실패 없음`).toEqual([]);
  const ok = got.filter((g) => g.status >= 200 && g.status < 300 && g.text !== undefined);
  await sx(ok.length, `${label} 카탈로그(시스템 · 영역 목록) 성공 응답 1건 이상 — 받은 것: ${got.map((g) => `${g.status} ${g.path}`).join(', ') || '없음'}`).toBeGreaterThan(0);
  await sx(ok.some((g) => g.text!.includes('"인사관리"')), `${label} 카탈로그 응답에 허용 영역 이름(인사관리)`).toBe(true);
  // 이름 노출은 성공 응답 확인과 별개로 수집한 모든 응답 본문(상태 상관없이 — 오류 본문 포함)에서 본다(D-084 ① · TPG6F27-R1-02)
  await sx(
    got.filter((g) => g.text !== undefined && (g.text.includes(SCM.name) || g.text.includes('"구매"'))).map((g) => `${g.status} ${g.path}`),
    `${label} 카탈로그 응답 본문(모든 상태)에 범위 밖 이름 없음`,
  ).toEqual([]);
  await softErr(`${label} 같은 영역 API 직접`, await api(id).get(`/api/v1/areas/${AREA.scm}`), 403, 'FORBIDDEN_SCOPE');
}

const upload = async (id: Id, sys: string, form: Record<string, string>, prefix: string) =>
  api(id).post(`/api/v1/systems/${sys}/model-imports`, {
    headers: idem(),
    multipart: { ...form, file: { name: `${prefix}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(okRows(prefix)) } },
  });

async function openApi(browser: Browser, id: Id): Promise<void> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  const r = await ctx.request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  P[id] = await ctx.newPage();
}

const docOf = (k: 'erp' | 'scm' | 'rq') => `model:${AREA[k]}:${VER[k]}`;
async function ws(id: Id, k: 'erp' | 'scm' | 'rq') {
  const r = await CollabClient.tryOpen({ url: collab!.url, name: docOf(k), sid: await sidOf(P[id].context()) });
  if (!r.denied) clients.push(r.client);
  return r;
}
/** 서버 문서의 살아 있는 엔터티 이름(새 클라이언트로 다시 읽음 — 받은 것 = 서버본) */
async function serverEntities(id: Id, k: 'erp' | 'scm' | 'rq'): Promise<string[]> {
  const r = await ws(id, k);
  expect(r.denied, `${id} 다시 읽기 접속`).toBeNull();
  const names = liveItems(r.client.doc).entities.map((e) => e.name).sort();
  r.client.destroy();
  return names;
}
/** 원자 연산으로 엔터티 하나 쓰기 */
const writeEntity = (c: CollabClient, name: string) => transactAtomic(c.doc, (work) => addEntity(work, { name, phys: name.toUpperCase() }));

test.beforeAll('시스템 3 · 영역 3(API) · 역할별 컨텍스트 · collab', async ({ browser }) => {
  test.setTimeout(240_000);
  mkdirSync(SHOT_DIR, { recursive: true });
  await openApi(browser, 'tadm');
  for (const id of ['taud', 'tda2', 'tmodin'] as const) await openApi(browser, id);
  // tmod는 로그인 화면을 실제로 한 번 거친다(① 뒤 ②에서)
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  contexts.push(ctx);
  P.tmod = await ctx.newPage();
  collab = await startCollab();
});


test('[S-07] ① 준비 — tadm: 시스템 ERP · SCM · RQMS, 영역 ERP 인사관리 · SCM 구매 · RQMS 요구사항(API 201)', async () => {
  for (const s of [ERP, SCM, RQMS]) {
    const r = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: s.code, name: s.name, dbms: 'Oracle', dbmsVersion: '19c', schema: s.code } });
    expect(r.status(), `시스템 ${s.code} — ${await r.text()}`).toBe(201);
  }
  for (const [k, sys, name] of [['erp', ERP.code, '인사관리'], ['scm', SCM.code, '구매'], ['rq', RQMS.code, '요구사항']] as const) {
    const a = await json<{ id: string; version: { ver: number; state: string } }>(await api('tadm').post(`/api/v1/systems/${sys}/areas`, { headers: idem(), data: { name, description: '', owner: null } }), 201);
    AREA[k] = a.id;
    VER[k] = a.version?.ver ?? 1;
  }
  expect((await loginWith(P.tmod, 'tmod', testPassword())).status(), 'tmod 로그인(화면)').toBe(200);
});

test('[S-07][BH-_shell-080] ② tmod: 주소 직접 입력 /system?system=SCM → 403 화면(app.js 990줄)', async () => {
  await P.tmod.goto(`/system?system=${SCM.code}`);
  await screen403('tmod', '② tmod /system SCM', SCM.name, NEED_SHELL, '이 시스템', BRANCH_403.system);
  await shot('tmod', '02-system-scm');
});

test('[S-07][BH-model-001][R-11] ③ tmod: /model?area=<SCM 구매> → 편집할 수 있는 첫 영역 + 안내(D-084 ① · D-070 3), 이름 숨김, 같은 영역 API 403', async () => {
  test.setTimeout(90_000);
  await screenMoved('tmod', '③ tmod /model SCM');
  await shot('tmod', '03-model-scm');
});

test('[S-07][BH-ddl-001][BH-outputs-001] ④ tmod: /ddl · /outputs · /import-excel ?area=<SCM> → 403 화면', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  await p.goto(`/ddl?area=${AREA.scm}`);
  await screen403('tmod', '④ tmod /ddl SCM', `${SCM.name} DDL`, NEED_VIEW, 'DDL', BRANCH_403.areaScreen);
  await p.goto(`/outputs?area=${AREA.scm}`);
  await screen403('tmod', '④ tmod /outputs SCM', `${SCM.name} 산출물`, NEED_VIEW, '산출물', BRANCH_403.areaScreen);
  await p.goto(`/import-excel?area=${AREA.scm}`);
  await screen403('tmod', '④ tmod /import-excel ?area=SCM', SCM.name, NEED_SHELL, '이 시스템', BRANCH_403.area);
  await p.goto(`/import-excel?system=${SCM.code}`);
  await screen403('tmod', '④ tmod /import-excel ?system=SCM', SCM.name, NEED_SHELL, '이 시스템', BRANCH_403.system);
  await shot('tmod', '04-import-scm');
});

/** ⑤ · ⑦ 공통 — 범위 밖(SCM) API는 모두 403 FORBIDDEN_SCOPE, 모르는 영역도 403(범위 제한 계정) */
async function scopeApis(id: Id, step: string): Promise<void> {
  const a = api(id);
  await softErr(`${step} ${id} 영역 조회`, await a.get(`/api/v1/areas/${AREA.scm}`), 403, 'FORBIDDEN_SCOPE');
  await softErr(`${step} ${id} 시스템 조회`, await a.get(`/api/v1/systems/${SCM.code}`), 403, 'FORBIDDEN_SCOPE');
  await softErr(`${step} ${id} 영역 목록`, await a.get(`/api/v1/systems/${SCM.code}/areas`), 403, 'FORBIDDEN_SCOPE');
  const v = await a.get(`/api/v1/areas/${AREA.scm}/versions`);
  if (v.status() === 404) note(`${step} ${id} 모델 버전 목록 404 — F-457 열림(T-P2-602, 미구현)`);
  else await softErr(`${step} ${id} 모델 버전 목록`, v, 403, 'FORBIDDEN_SCOPE');
  await softErr(`${step} ${id} DDL 미리보기`, await a.get(`/api/v1/areas/${AREA.scm}/ddl`), 403, 'FORBIDDEN_SCOPE');
  await softErr(`${step} ${id} 산출물 목록`, await a.get(`/api/v1/areas/${AREA.scm}/exports`), 403, 'FORBIDDEN_SCOPE');
  // 엑셀 올리기: 기존 영역 대상(model.edit 범위) — tmod는 model.edit가 있으니 범위 판정 FORBIDDEN_SCOPE, taud는 model.edit 자체가 없어 FORBIDDEN
  const permCode = acct(id).roles.includes('modeler') ? 'FORBIDDEN_SCOPE' : 'FORBIDDEN';
  await softErr(`${step} ${id} 엑셀 올리기(SCM 구매)`, await upload(id, SCM.code, { target: 'existing_area', areaId: AREA.scm }, `S07U${id}`), 403, permCode);
  const areaCode = acct(id).roles.some((r) => ['modeler', 'da', 'admin'].includes(r)) ? 'FORBIDDEN_SCOPE' : 'FORBIDDEN';
  await softErr(`${step} ${id} SCM에 영역 만들기`, await a.post(`/api/v1/systems/${SCM.code}/areas`, { headers: idem(), data: { name: `S07${id}`, description: '', owner: null } }), 403, areaCode);
  await softErr(`${step} ${id} 모르는 영역 uuid`, await a.get(`/api/v1/areas/${UNKNOWN}`), 403, 'FORBIDDEN_SCOPE');
}

test('[S-07][F-469] ⑤ tmod: API 직접 — 영역 · 버전 · DDL · 산출물 · 엑셀 올리기 · 영역 만들기(SCM) · 모르는 영역 = 403 FORBIDDEN_SCOPE', async () => {
  await scopeApis('tmod', '⑤');
  // 아무것도 생기지 않았다(대조 — tadm으로 SCM 영역 목록)
  const areas = await json<{ items: Array<{ name: string }> }>(await api('tadm').get(`/api/v1/systems/${SCM.code}/areas`));
  await sx(areas.items.map((x) => x.name), '⑤ SCM 영역은 구매 하나 그대로').toEqual(['구매']);
});

test('[S-07][BH-_shell-080] ⑥ tmod: 볼 수 있는 시스템 = ERP만(시스템 목록 API · 영역 고르기 · 시스템 홈 · [시스템 바꾸기] 메뉴)', async () => {
  test.setTimeout(120_000);
  const p = P.tmod;
  const sys = await json<{ items: Array<{ code: string }> }>(await api('tmod').get('/api/v1/systems'));
  await sx(sys.items.map((s) => s.code).sort(), '⑥ 시스템 목록').toEqual([ERP.code]);
  await p.goto('/model');
  await sx(p.locator('body'), '⑥ 영역 고르기에 ERP 인사관리').toContainText('인사관리', { timeout: 15_000 });
  await sx(p.locator('body'), '⑥ 영역 고르기에 SCM 구매 없음').not.toContainText('구매');
  await sx(p.locator('body'), '⑥ 영역 고르기에 RQMS 요구사항 없음').not.toContainText('요구사항');
  await shot('tmod', '06-model-picker');
  await p.goto('/system');
  await sx(p.locator('#sys-name'), '⑥ 시스템 홈 = 통합ERP').toHaveText(ERP.name);
  // BH-_shell-080 · 목업 app.js 3132줄: 모델 트리 머리 button[aria-label=시스템 바꾸기] → #mn-sys 메뉴(볼 수 있는 시스템만, 고르면 system?system=<코드>)
  const sw = p.getByRole('button', { name: '시스템 바꾸기', exact: true });
  if (await sx(sw, '⑥ [시스템 바꾸기] 버튼 있음(BH-_shell-080)').toBeVisible({ timeout: 10_000 })) {
    await sw.click();
    // 목업은 #mn-sys 안의 a.mi, 구현은 role=menu(이름 ‘시스템 바꾸기’) 안의 menuitem — 둘 다 같은 메뉴로 본다
    const items = p.locator('#mn-sys a, [role="menu"][aria-label="시스템 바꾸기"] [role="menuitem"]');
    if (await sx(items.first(), '⑥ [시스템 바꾸기] 메뉴 열림').toBeVisible({ timeout: 5_000 })) {
      await sx(items, '⑥ 메뉴 = 통합ERP만(SCM · RQMS 없음)').toHaveCount(1);
      await sx(items.first(), '⑥ 메뉴 항목 = 통합ERP').toContainText(ERP.name);
      await shot('tmod', '06-system-switch');
    }
  }
});

test('[S-07][BH-model-002][BH-ddl-001][BH-outputs-001] ⑦ taud(감리 · ERP): ② ~ ⑤를 SCM에 — tmod와 같이 403(모델 화면 주소는 첫 영역 + 안내, D-084 ①)', async () => {
  test.setTimeout(120_000);
  const p = P.taud;
  await p.goto(`/system?system=${SCM.code}`);
  await screen403('taud', '⑦ taud /system SCM', SCM.name, NEED_SHELL, '이 시스템', BRANCH_403.system);
  // 모델 화면 주소는 403 화면이 아니라 볼 수 있는 첫 영역(조회 전용) + 안내 — D-084 ①
  await screenMoved('taud', '⑦ taud /model SCM');
  await p.goto(`/ddl?area=${AREA.scm}`);
  await screen403('taud', '⑦ taud /ddl SCM', `${SCM.name} DDL`, NEED_VIEW, 'DDL', BRANCH_403.areaScreen);
  await p.goto(`/outputs?area=${AREA.scm}`);
  await screen403('taud', '⑦ taud /outputs SCM', `${SCM.name} 산출물`, NEED_VIEW, '산출물', BRANCH_403.areaScreen);
  await p.goto(`/import-excel?area=${AREA.scm}`);
  await screen403('taud', '⑦ taud /import-excel ?area=SCM', SCM.name, NEED_SHELL, '이 시스템', BRANCH_403.area);
  await p.goto(`/import-excel?system=${SCM.code}`);
  await screen403('taud', '⑦ taud /import-excel ?system=SCM', SCM.name, NEED_SHELL, '이 시스템', BRANCH_403.system);
  await shot('taud', '07-outputs-scm');
  await scopeApis('taud', '⑦');
});

test('[S-07][BH-model-037][BH-import-excel-021] ⑧ taud: ERP 인사관리 — 모델 조회 전용 + 툴팁 · 도구 숨김 · 엑셀 영역 (편집 권한 없음) · 쓰기 API 403 FORBIDDEN', async () => {
  test.setTimeout(120_000);
  const p = P.taud;
  await p.goto(`/model?area=${AREA.erp}`);
  await sx(p.locator('h1'), '제목(영역 이름)').toHaveText('인사관리', { timeout: 15_000 });
  await sx(p.locator('#savest'), '⑧ 저장 표시 = 조회 전용').toHaveText('조회 전용');
  await sx(p.locator('#savest'), '⑧ 조회 전용 툴팁(model.html 2874줄)').toHaveAttribute('title', roTip(acct('taud').roles));
  // 감리는 모델 편집 역할이 없다 → body.norole → 편집 도구 숨김(model.html 2872줄 · model.css 280줄)
  await sx(p.locator('.cv-toolbar .tb[data-edit]:visible, button.tb[data-edit]:visible'), '⑧ 편집 도구 숨김').toHaveCount(0);
  await shot('taud', '08-model-erp');
  await p.goto(`/import-excel?system=${ERP.code}`);
  // BH-import-excel-021: 영역 목록에 ‘인사관리 · v1 (편집 권한 없음)’ 흐리게 — 로딩 끝까지 기다려 단언하고, 없으면 미충족(TP2407-03)
  const opt = p.locator('select#xi-area option', { hasText: '인사관리' });
  if (await sx(opt, '⑧ 엑셀 영역 목록에 인사관리(BH-import-excel-021)').toHaveCount(1, { timeout: 15_000 })) {
    await sx(opt, '⑧ 엑셀 영역 목록 (편집 권한 없음)').toContainText('(편집 권한 없음)');
    await sx(opt, '⑧ 흐리게(disabled)').toBeDisabled();
  }
  await shot('taud', '08-import-erp');
  await softErr('⑧ taud 엑셀 올리기(ERP 인사관리)', await upload('taud', ERP.code, { target: 'existing_area', areaId: AREA.erp }, 'S07AUD'), 403, 'FORBIDDEN');
  const r = await upload('taud', ERP.code, { target: 'existing_area', areaId: AREA.erp }, 'S07AUD2');
  const body = (await r.json().catch(() => ({}))) as { detail?: { perm?: string } };
  await sx(body.detail?.perm, '⑧ detail.perm').toBe('model.edit');
});

test('[S-07] ⑨ tda2(DA · 내부): SCM · ERP 모델 열림(200) · 조회 전용(model.edit 없음) · 모르는 영역 404', async () => {
  const p = P.tda2;
  for (const [k, name] of [['scm', '구매'], ['erp', '인사관리']] as const) {
    await sx((await api('tda2').get(`/api/v1/areas/${AREA[k]}`)).status(), `⑨ tda2 영역 조회 ${name}`).toBe(200);
    await p.goto(`/model?area=${AREA[k]}`);
    await sx(p, `⑨ tda2 ${name} 403 아님`).not.toHaveURL(/\/error\?code=403/, { timeout: 5_000 });
    await sx(p.locator('h1'), '제목(영역 이름)').toHaveText(name, { timeout: 15_000 });
    await sx(p.locator('#savest'), `⑨ tda2 ${name} 조회 전용`).toHaveText('조회 전용');
    await sx(p.locator('#savest'), `⑨ tda2 ${name} 툴팁`).toHaveAttribute('title', roTip(acct('tda2').roles));
    await shot('tda2', `09-model-${k}`);
  }
  await softErr('⑨ tda2 모르는 영역 uuid', await api('tda2').get(`/api/v1/areas/${UNKNOWN}`), 404, 'NOT_FOUND');
});

test('[S-07] ⑩ tda2: 영역 만들기 — ERP 403 FORBIDDEN_SCOPE · RQMS 201(대조) · ERP 시스템 홈 [+ 업무 영역] 흐리게 + 이유(system.html 135줄)', async () => {
  await softErr('⑩ tda2 ERP에 영역 만들기', await api('tda2').post(`/api/v1/systems/${ERP.code}/areas`, { headers: idem(), data: { name: 'S07DA', description: '', owner: null } }), 403, 'FORBIDDEN_SCOPE');
  const ok = await api('tda2').post(`/api/v1/systems/${RQMS.code}/areas`, { headers: idem(), data: { name: 'S07DA요구', description: '', owner: null } });
  await sx(ok.status(), `⑩ tda2 RQMS에 영역 만들기 — ${await ok.text()}`).toBe(201);
  const p = P.tda2;
  await p.goto(`/system?system=${ERP.code}`);
  const b = p.locator('#add-area');
  await sx(b, '⑩ [+ 업무 영역] 보임').toBeVisible({ timeout: 15_000 });
  await sx(b, '⑩ [+ 업무 영역] aria-disabled').toHaveAttribute('aria-disabled', 'true');
  await sx(b, '⑩ [+ 업무 영역] 이유').toHaveAttribute('title', `내 담당 시스템에 ${ERP.name}가 없어 업무 영역을 만들 수 없습니다`);
  await shot('tda2', '10-system-erp');
  await p.goto(`/system?system=${RQMS.code}`);
  await sx(p.locator('#add-area'), '⑩ RQMS [+ 업무 영역] 눌림').not.toHaveAttribute('aria-disabled', 'true');
});

test('[S-07][F-391] ⑪ collab WS — tmod SCM 거부(not-found) · taud ERP 연결 · 쓰기 read-only · 서버본 그대로 · tmodin ERP 쓰기 ACK', async () => {
  test.setTimeout(120_000);
  // tmod → SCM 구매 문서: 조회 범위 밖 = 'not-found'(protocol.ts 26줄 — 존재 숨김)
  const d = await ws('tmod', 'scm');
  await sx(d.denied, '⑪ tmod SCM 문서 접속 거부 사유').toBe('not-found');
  // taud → ERP: 연결됨 · 조회 전용
  const before = await serverEntities('tmodin', 'erp');
  const au = await ws('taud', 'erp');
  expect(au.denied, '⑪ taud ERP 연결').toBeNull();
  await sx(au.client.readOnly, '⑪ taud state.readOnly').toBe(true);
  writeEntity(au.client, 'S07감리쓰기');
  await waitUntil(() => au.client.of('reject').length > 0 || au.client.acked > 0, 15_000, 'taud 쓰기 응답').catch(() => undefined);
  await sx(au.client.of('reject').map((r) => r.reason), '⑪ taud 쓰기 거부 사유').toContain('read-only');
  await sx(au.client.acked, '⑪ taud ACK 없음').toBe(0);
  await sx(await serverEntities('tmodin', 'erp'), '⑪ 서버본 그대로').toEqual(before);
  // tmodin → ERP: 쓰기 ACK
  const mi = await ws('tmodin', 'erp');
  expect(mi.denied, '⑪ tmodin ERP 연결').toBeNull();
  await sx(mi.client.readOnly, '⑪ tmodin state.readOnly').toBe(false);
  writeEntity(mi.client, 'S07내부쓰기');
  await waitUntil(() => mi.client.acked > 0 || mi.client.of('reject').length > 0, 15_000, 'tmodin 쓰기 ACK');
  await sx(mi.client.of('reject'), '⑪ tmodin 거부 없음').toEqual([]);
  await sx(mi.client.acked, '⑪ tmodin ACK').toBeGreaterThan(0);
  await sx(await serverEntities('tmod', 'erp'), '⑪ 다시 읽기 — tmodin 쓰기 반영').toContain('S07내부쓰기');
  await sx(entitiesMap(mi.client.doc).size, '⑪ tmodin 문서 엔터티 수').toBe(before.length + 1);
});

test('[S-07] ⑫ tmodin(내부 · ERP) 대조: SCM 조회 200 · 화면 열림 + 담당 밖 띠 · SCM 편집 쓰기 403(API) · WS read-only', async () => {
  const p = P.tmodin;
  await sx((await api('tmodin').get(`/api/v1/areas/${AREA.scm}`)).status(), '⑫ tmodin SCM 영역 조회').toBe(200);
  await p.goto(`/model?area=${AREA.scm}`);
  await sx(p, '⑫ tmodin SCM 403 아님').not.toHaveURL(/\/error\?code=403/, { timeout: 5_000 });
  await sx(p.locator('h1'), '제목(영역 이름)').toHaveText('구매', { timeout: 15_000 });
  await sx(p.locator('#savest'), '⑫ 조회 전용').toHaveText('조회 전용');
  await sx(p.locator('#ban-view'), '⑫ 담당 밖 띠(model.html 2876줄)').toContainText(`조회 전용 — 내 담당 시스템(${ERP.name})에 ${SCM.name}이 없습니다.`);
  await sx(p.locator('.cv-toolbar .tb[data-edit]').first(), '⑫ 편집 도구 흐리게').toHaveAttribute('aria-disabled', 'true');
  await shot('tmodin', '12-model-scm');
  await softErr('⑫ tmodin SCM 엑셀 올리기(기존 영역)', await upload('tmodin', SCM.code, { target: 'existing_area', areaId: AREA.scm }, 'S07IN'), 403, 'FORBIDDEN_SCOPE');
  const w = await ws('tmodin', 'scm');
  expect(w.denied, '⑫ tmodin SCM 문서 연결(조회)').toBeNull();
  await sx(w.client.readOnly, '⑫ tmodin SCM state.readOnly').toBe(true);
  writeEntity(w.client, 'S07담당밖쓰기');
  await waitUntil(() => w.client.of('reject').length > 0 || w.client.acked > 0, 15_000, 'tmodin SCM 쓰기 응답').catch(() => undefined);
  await sx(w.client.of('reject').map((r) => r.reason), '⑫ tmodin SCM 쓰기 거부').toContain('read-only');
  await sx(await serverEntities('tda2', 'scm'), '⑫ SCM 서버본 그대로(빈 문서)').toEqual([]);
});

test('[S-07] 판정 — 목업 · 권한표 · 계약과 다른 점 0', async () => {
  expect(gaps, `다른 점 ${gaps.length}건:\n${gaps.join('\n')}`).toEqual([]);
});
