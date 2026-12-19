// T-P4-109 — 다른 화면에서 P4로 끌려온 행(D-123 ①) 중 결재함 · 용어 마법사 행의 E2E.
// 기대 근거(목업 = 사양): docs/impl/trace/behaviors/approvals.json(BH-approvals-009 · 164) · term-wizard.json(BH-term-wizard-083) 행 문장 +
//   docs/ux/mockups/approvals.html 106 ~ 109(#pol-props-note — 검수 기준 변경 제안 띠 · ‘검토하기’ rules.html?sec=props) ·
//   docs/ux/mockups/term-wizard.html 457(keyVer 2로 저장) · 468 ~ 475(형식 표시 없는 분석 = 예전 형식으로 바꿔 되살림).
// - 실제 브라우저 · 실제 API. 자료는 API로만 만든다(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll).
// - 기대와 구현이 다르면 시험을 실패로 둔다(skip · fixme 없음 — D-094 §6).
// - BH-term-wizard-083: 제품의 저장한 분석(term-draft)은 처음부터 형식 표시 v: 2 · 행 열쇠 ‘attr|entity:<id>:<id>’만 받는다(domain parseTermDraft).
//   목업의 ‘예전 저장 방식(엔터티.속성 키)’ 분석은 제품에 생길 수 없다 — 시험은 서버가 형식 표시 없는 · 예전 열쇠 분석을 받지 않아
//   [이어서]로 열릴 예전 분석이 남지 않는 것을 본다(되살림 띠는 생길 자리가 없음 — 보고서에 면제 제안).
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiLogin, ok, pageAs } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ timeout: 120_000 });

resetScenarioBeforeAll();

const RUN = randomUUID().slice(0, 6).toUpperCase();
const actor = (id: string) => ({ 'X-NeoDB-Actor': id });
const ctxs: APIRequestContext[] = [];
/** 시험 안에서 연 컨텍스트 — 만든 직후 등록하고 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다. 로그인 실패 때도 닫힘) */
const testCtxs: BrowserContext[] = [];
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  for (const c of testCtxs.splice(0)) await c.close().catch(() => undefined);
});
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  ctxs.push(c);
  return c;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  return pageAs(browser, baseURL, id, (c) => void testCtxs.push(c));
}
test.afterAll(async () => {
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
});

async function openAppr(p: Page, qs = ''): Promise<void> {
  await p.goto(`/approvals${qs}`);
  await expect(p.locator('#rows')).toBeVisible();
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#rows')).not.toHaveAttribute('aria-busy', 'true');
}
const pn = (p: Page) => p.getByRole('complementary', { name: '결재 문서' });
/** 끼워 넣은 마크업이 실행 · 해석되지 않았는지 — onerror 표시 · 끼운 요소가 없다 */
async function noMarkup(p: Page, flag: string, sel: string): Promise<void> {
  expect(await p.evaluate((k) => (window as unknown as Record<string, unknown>)[k], flag), `${flag} — 스크립트가 실행되지 않음`).toBeUndefined();
  await expect(p.locator(sel), '끼워 넣은 요소가 DOM에 없음').toHaveCount(0);
}

test.describe('결재함 — 검수 기준 변경 제안 띠(BH-approvals-009)', () => {
  test('[BH-approvals-009] 검토 대기 제안이 있으면 rules.edit(DA · Admin)에게 띠 ‘검수 기준 변경 제안 n건이 검토를 기다립니다 …’ + [검토하기](규칙 화면 제안 절), 권한 없는 모델러는 띠 없음', async ({ browser, baseURL }) => {
    const mod = await api(baseURL!, 'tmod');
    await ok(await mod.post('/api/v1/rule-policy/proposals', { headers: { ...actor('tmod'), 'Idempotency-Key': randomUUID() }, data: { k: 'term', f: 'abbr', want: `P109 소문자 허용 ${RUN}`, why: 'T-P4-109 시험' } }), '제안');
    const da = await api(baseURL!, 'tda');
    const props = await ok<{ items: Array<{ state: string }> }>(await da.get('/api/v1/rule-policy/proposals'), '제안 목록');
    const n = props.items.filter((x) => x.state === 'open').length;
    expect(n, '검토 대기 제안').toBeGreaterThan(0);
    for (const who of ['tda', 'tadm']) {
      const p = await page(browser, baseURL!, who);
      await openAppr(p);
      const note = p.locator('#pol-props-note .banner');
      await expect(note, `${who} — 띠`).toBeVisible();
      await expect(note).toContainText(`검수 기준 변경 제안 ${n}건이 검토를 기다립니다 — 모델러가 보낸 기준 변경 요청입니다.`);
      const go = note.getByRole('link', { name: '검토하기' });
      await expect(go).toHaveAttribute('href', '/rules?sec=props');
      await go.click();
      await expect(p).toHaveURL(/\/rules\?sec=props/);
    }
    const m = await page(browser, baseURL!, 'tmod');
    await openAppr(m);
    await expect(m.getByText('검토를 기다립니다', { exact: false }), 'tmod(rules.edit 없음) — 띠 없음').toHaveCount(0);
  });
});

test.describe('결재함 — 기호 글자 그대로(BH-approvals-164)', () => {
  const T = `P109 <img src=x onerror="window.__x164=1"> & "따옴" '홑' ${RUN}`;
  const WHY = `사유 <b>굵게</b> & <script>window.__x164=2</script> ${RUN}`;
  const REJ = `반려 <i data-x164="1">기울임</i> & "인용" ${RUN}`;
  test('[BH-approvals-164] 문서 제목 · 신청 사유 · 반려 사유 · 주소의 doc 값에 기호(< > & 따옴표)가 있어도 목록 · 상세 · 처리 이력 · 찾을 수 없는 문서 안내에서 글자 그대로', async ({ browser, baseURL }) => {
    const mod = await api(baseURL!, 'tmod');
    const abbr = `PZ${RUN.replace(/[^A-Z]/g, 'Q')}`.slice(0, 6);
    const doc = await ok<{ id: string; rev: number; step: string }>(
      await mod.post('/api/v1/approvals', {
        headers: { 'Idempotency-Key': randomUUID() },
        data: { type: 'dict', basket: `P109-${randomUUID()}`, title: T, why: WHY, items: [{ key: 'i1', kind: 'word', op: 'add', name: `기호말${RUN}`, abbr, after: { eng: 'symbol word', description: '시험 단어' } }] },
        timeout: 120_000,
      }),
      '기호 신청',
    );
    const p = await page(browser, baseURL!, 'tda');
    await openAppr(p, `?doc=${doc.id}`);
    // 목록 행 제목 · 상세 제목(h2) · 신청 사유 = 글자 그대로
    await expect(p.locator(`#rows tr[data-id="${doc.id}"]`)).toContainText(T);
    await expect(pn(p).getByRole('heading', { level: 2 })).toHaveText(T);
    await expect(pn(p)).toContainText(WHY);
    await noMarkup(p, '__x164', 'img[src="x"], #content b:text-is("굵게")');
    // 반려(사유에 기호) → 처리 이력에 글자 그대로
    const da = await api(baseURL!, 'tda');
    const r = await da.post(`/api/v1/approvals/${doc.id}/reject`, { headers: { 'If-Match': String(doc.rev) }, data: { why: REJ } });
    expect(r.status(), `반려 — ${await r.text()}`).toBe(200);
    await openAppr(p, `?doc=${doc.id}`);
    await pn(p).locator('#dt-hist').click();
    await expect(pn(p).locator('#dp-hist')).toContainText(REJ);
    await noMarkup(p, '__x164', '[data-x164]');
    // 주소의 doc 값에 마크업 — 찾을 수 없는 문서 안내에 글자 그대로
    const BAD = `<img src=y onerror="window.__x164=3">`;
    await openAppr(p, `?doc=${encodeURIComponent(BAD)}`);
    await expect(pn(p).getByRole('heading', { level: 2 })).toHaveText('문서를 찾을 수 없습니다');
    await expect(pn(p)).toContainText(`${BAD} 결재 문서가 없거나 볼 수 없습니다.`);
    await noMarkup(p, '__x164', 'img[src="y"]');
  });
});

test.describe('용어 마법사 — 예전 형식 분석(BH-term-wizard-083)', () => {
  test('[BH-term-wizard-083] 형식 표시(v 2)가 없거나 예전 열쇠(엔터티.속성 · A:/E: 이름)인 분석은 저장되지 않는다 — [이어서]로 열릴 예전 분석이 남지 않음', async ({ baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const sys = await adm.get('/api/v1/systems/ERP');
    if (sys.status() === 404) {
      const s = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
      expect(s.status(), `시스템 — ${await s.text()}`).toBe(201);
    }
    const a = await adm.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `P109 마법사 ${RUN}`, owner: 'tmod' } });
    expect(a.status(), `영역 — ${await a.text()}`).toBe(201);
    const area = ((await a.json()) as { id: string }).id;
    const mod = await api(baseURL!, 'tmod');
    const base = { step: 2, maxStep: 2, ver: 1, options: {}, entities: [], requests: {}, filter: null, listAll: false, current: null, docIds: [] };
    // 목업 term-wizard 468: keyVer 2가 없으면 예전 형식 — 제품은 그런 분석을 받지 않는다(형식 표시 v 칸)
    const old = await mod.put(`/api/v1/areas/${area}/term-draft`, { headers: { 'If-Match': '0' }, data: { ...base, rows: { '사원.사원명': { inc: true } } } });
    expect(old.status(), `형식 표시 없는 분석 — ${await old.text()}`).toBe(400);
    expect(((await old.json()) as { code: string; field?: string }), '형식 표시 칸').toMatchObject({ code: 'VALIDATION_FORMAT', field: 'v' });
    // 형식 표시는 있어도 열쇠가 예전 이름 형식(A: · E: 논리명)이면 받지 않는다 — 행 열쇠는 id로만(attr|entity:<id>:<id>)
    for (const k of ['사원.사원명', 'A:사원.사원명', 'E:사원']) {
      const r = await mod.put(`/api/v1/areas/${area}/term-draft`, { headers: { 'If-Match': '0' }, data: { v: 2, ...base, rows: { [k]: { inc: true } } } });
      expect(r.status(), `예전 열쇠 ${k} — ${await r.text()}`).toBe(400);
      expect(((await r.json()) as { field?: string }).field, `${k} — 행 열쇠 칸`).toBe('rows');
    }
    // 저장된 분석 없음 → [이어서]로 열릴 예전 분석이 없다
    const g = await mod.get(`/api/v1/areas/${area}/term-draft`);
    expect(g.status(), '저장한 분석 없음').toBe(204);
  });
});
