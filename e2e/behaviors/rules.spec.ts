// 검수 기준 E2E(T-P3-304) — SC-43 · 목업 docs/ux/mockups/rules.html + docs/impl/trace/behaviors/rules.json.
// - 서버 T-P3-302(검수 기준 API · 영향 작업)가 있어야 돈다. 영향은 worker 작업이라 worker를 띄운다.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드에서 다시 만든다. 자료는 API · 화면으로만 만든다(DB 직접 넣기 없음).
// - 단위 시험만: 020(verify unit). 051은 목업 전용(exempt).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { apiLogin, gotoIdle, ok, pageAs, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
let worker: ChildProcess | null = null;
// afterAll은 등록 순서대로 — worker 끄기가 DB 되돌리기보다 먼저
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker', async () => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
});
test.beforeEach(() => test.setTimeout(120_000));

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
interface Rule { lvl: string; max: number | null; chars: string[] | null; special: string[] | 'all' }
interface Body {
  dbms: string;
  fields: Record<string, Record<string, Rule>>;
  model: { entitySuffix: Array<{ w: string; a: string }>; entitySuffixLvl: string };
  naming: { sep: string; composeLvl: string; scaleSep: string };
  modelInput: { defEmpty: string; defShort: string; minLen: number };
}
interface Policy { ver: number; body: Body }
const api: Record<string, APIRequestContext> = {};
const as = async (id: string) => (api[id] ??= await apiLogin(BASE, id));
const pages = new Map<string, Page>();
const pg = async (browser: Browser, id: string) => {
  if (!pages.has(id)) pages.set(id, await pageAs(browser, BASE, id));
  return pages.get(id)!;
};
const actor = (id: string) => ({ 'X-NeoDB-Actor': id });
const policy = async () => ok<Policy>(await (await as('tda')).get('/api/v1/rule-policy'), '검수 기준');
/** 화면 밖에서(다른 사람이) 저장 — 영향 작업이 끝난 뒤 PUT */
async function saveAs(id: string, fn: (b: Body) => void): Promise<Policy> {
  const ctx = await as(id);
  const cur = await ok<Policy>(await ctx.get('/api/v1/rule-policy'), '검수 기준');
  const body = structuredClone(cur.body);
  fn(body);
  let imp = await ok<{ id: string; state: string }>(await ctx.post('/api/v1/rule-policy/impacts', { headers: { ...actor(id), 'Idempotency-Key': randomUUID() }, data: { body } }), '영향 시작');
  for (let i = 0; i < 60 && imp.state !== 'done'; i++) {
    expect(imp.state, '영향 작업').not.toBe('failed');
    await new Promise((r) => setTimeout(r, 1_000));
    imp = await ok(await ctx.get(`/api/v1/rule-policy/impacts/${imp.id}`), '영향');
  }
  return (await ok<{ policy: Policy }>(await ctx.put('/api/v1/rule-policy', { headers: { ...actor(id), 'If-Match': String(cur.ver) }, data: { body, impactId: imp.id, ack: true } }), '저장')).policy;
}
const auditText = async () => JSON.stringify(await ok<unknown>(await (await as('tda')).get('/api/v1/audit/events'), '감사 로그'));

/** 화면 열기 — 고치던 값이 남아 있으면 떠나기 확인이 뜨므로 받아들인다 */
async function open(p: Page, q = '') {
  p.removeAllListeners('dialog');
  p.on('dialog', (d) => void d.accept());
  await gotoIdle(p, `/rules${q}`);
  await expect(p.locator('#pol-head')).toBeVisible({ timeout: 20_000 });
}
const row = (p: Page, id: string) => p.locator(`#row-${id}`);
const ex = (p: Page, id: string) => p.locator(`#ex-${id}`);
const edit = async (p: Page, id: string) => {
  await p.locator(`[data-tog="${id}"]`).click();
  await expect(ex(p, id)).toBeVisible();
};
const bar = (p: Page) => p.locator('#r-bar-t');
const dlg = (p: Page) => p.getByRole('dialog');
const saveDlg = async (p: Page) => {
  await p.locator('#r-save').click();
  await expect(dlg(p)).toBeVisible();
};
const saveOk = async (p: Page) => {
  await expect(p.locator('#rc-ok')).toBeEnabled({ timeout: 60_000 });
  await p.locator('#rc-ok').click();
  await expect(dlg(p)).toBeHidden({ timeout: 20_000 });
};

test('[SC-43][BH-rules-001][BH-rules-003][BH-rules-007] 머리 · 현재 기준 · 규칙 표', async ({ browser }) => {
  const saved = await saveAs('tda', (b) => (b.fields.word!.abbr!.max = 5));
  expect(saved.ver).toBe(4);
  const p = await pg(browser, 'tda');
  await open(p);
  await expect(p.locator('#r-ver')).toHaveText('v4');
  await expect(p.locator('#r-who')).toHaveText(/^적용 \d{4}-\d\d-\d\d \d\d:\d\d · .+/);
  await expect(p.locator('#pol-head')).toContainText(/^검수 기준 v4 · 적용 \d{4}-\d\d-\d\d \d\d:\d\d · .+ · 공통표준 기본값 대비 1건 변경/);
  for (const t of ['단어 영문약어명', '필수', '5자', '영문 대문자 · 숫자', '숫자로 시작 금지', '차단']) await expect(row(p, 'word-abbr')).toContainText(t);
  await expect(row(p, 'word-name')).toContainText('제한 없음');
  await expect(row(p, 'word-eng')).toContainText('경고');
  for (const id of ['entity-name', 'entity-phys', 'attr-name', 'attr-phys']) await expect(row(p, id)).toBeVisible();
  // 고치면 ‘변경’ 배지 · 충돌 배지(툴팁 = 사유) · 미적용 규칙
  await edit(p, 'word-abbr');
  await ex(p, 'word-abbr').locator('[data-ch="lower"]').check();
  await expect(row(p, 'word-abbr')).toContainText('변경');
  await p.locator('[data-rk="term"]').click();
  await expect(row(p, 'term-abbr').getByText('충돌', { exact: true })).toHaveAttribute('title', /용어 영문약어명은 허용하지 않습니다/);
  await p.locator('[data-nlvl="splitSuspectLvl"][data-v="off"]').click();
  await expect(p.locator('#pol-head')).toContainText('미적용 규칙 1개');
  // 같은 칸(단어 영문약어명)의 길이 · 글자 변경은 한 건
  await expect(p.locator('#pol-head')).toContainText('2건 변경');
});

test('[BH-rules-002][BH-rules-009][BH-rules-054] 모델러 — 조회 전용 · [제안] · 흐린 입력', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await open(p);
  await expect(p.locator('#r-ro')).toHaveText('조회 전용 — 검수 기준은 DA · Admin만 수정할 수 있습니다. 변경이 필요하면 해당 규칙의 [제안]으로 요청하세요.');
  for (const s of ['#t-def', '[data-tog]', '#r-bar']) await expect(p.locator(s)).toHaveCount(0);
  await expect(row(p, 'word-abbr').getByRole('button', { name: '단어 영문약어명 변경 제안' })).toBeVisible();
  for (const s of ['[data-mi]', '#mi-len', '[data-nsep]', '[data-nsc]', '[data-ndb]', '[data-nlvl]', '#t-sfx input']) for (const el of await p.locator(s).all()) await expect(el).toBeDisabled();
  await expect(p.locator('#mi')).toContainText('막음 · 비어 있음');
  await open(p, '?v=3');
  await expect(p.locator('[data-prop]')).toHaveCount(0);
});

test('[BH-rules-004][BH-rules-006] 항목 탭 · 변경 점 · 기본값과 다른 항목만', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p, '?k=domain');
  await expect(row(p, 'domain-name')).toBeVisible();
  await p.locator('[data-rk="word"]').click();
  await expect(row(p, 'domain-name')).toHaveCount(0);
  await edit(p, 'word-name');
  await p.locator('#ex-word-name [data-x="noReserved"]').check();
  await expect(p.locator('[data-rk="word"]').getByRole('img', { name: '변경 있음' })).toBeVisible();
  await p.locator('#t-diff').click();
  await expect(p.locator('#t-diff')).toHaveAttribute('aria-pressed', 'true');
  await expect(row(p, 'word-abbr')).toBeVisible();
  await expect(row(p, 'word-eng')).toHaveCount(0);
  await p.locator('[data-rk="code"]').click();
  await expect(p.locator('#t-dict')).toContainText('변경된 항목이 없습니다.');
  await p.locator('#t-diff').click();
  await expect(row(p, 'code-abbr')).toBeVisible();
});

test('[BH-rules-005][BH-rules-028][BH-rules-029] 기본값 복원 · 저장 막대 · 되돌리기', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  await expect(p.locator('#r-bar')).toHaveCount(0);
  await p.locator('#t-def').click();
  await expect(toastWith(p, '공통표준 기본값을 불러왔습니다 — 저장해야 적용됩니다')).toBeVisible();
  await expect(row(p, 'word-abbr')).toContainText('6자');
  await expect(bar(p)).toHaveText('1건 변경 — 저장하면 검수 기준 v5로 올라갑니다');
  expect((await policy()).ver).toBe(4);
  await edit(p, 'word-abbr');
  await p.locator('#r-reset').click();
  await expect(toastWith(p, '마지막 저장값으로 되돌렸습니다')).toBeVisible();
  await expect(ex(p, 'word-abbr')).toHaveCount(0);
  await expect(row(p, 'word-abbr')).toContainText('5자');
  await expect(p.locator('#r-bar')).toHaveCount(0);
  await p.locator('[data-nsep][value="-"]').check();
  await expect(bar(p)).toHaveText(/^설정 충돌 1건 — 해결해야 저장할 수 있습니다\s*충돌 보기$/);
  await expect(p.locator('#r-save')).toHaveAttribute('aria-disabled', 'true');
});

test('[BH-rules-008][BH-rules-010][BH-rules-015][BH-rules-016][BH-rules-017][BH-rules-018] 규칙 편집기', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  const e = ex(p, 'word-abbr'), r = row(p, 'word-abbr'), btn = p.locator('[data-tog="word-abbr"]');
  await edit(p, 'word-abbr');
  await expect(e.locator('[data-ch="hangul"]')).toBeFocused();
  await expect(btn).toHaveText('닫기');
  await p.keyboard.press('Escape');
  await expect(e).toHaveCount(0);
  await expect(btn).toBeFocused();
  await btn.click();
  await expect(e).toContainText('한자 등 그 밖의 문자는 ‘제한 없음’일 때만 허용됩니다.');
  await e.locator('[data-ch="digit"]').uncheck();
  await expect(r).not.toContainText('숫자 ·');
  await e.locator('[data-ch="digit"]').check();
  await e.locator('[data-chnull]').check();
  await expect(e.locator('[data-ch="upper"]')).toBeDisabled();
  await e.locator('[data-chnull]').uncheck();
  const max = e.locator('[data-max]');
  await expect(e).toContainText('한글 · 영문 모두 1자로 셉니다.');
  await max.fill('4001');
  await expect(max).toHaveAttribute('aria-invalid', 'true');
  await expect(r).toContainText('5자');
  await max.fill('7');
  await expect(max).not.toHaveAttribute('aria-invalid', 'true');
  await expect(r).toContainText('7자');
  await e.locator('[data-maxnull]').check();
  await expect(max).toBeDisabled();
  await e.locator('[data-maxnull]').uncheck();
  await expect(r).toContainText('6자');
  for (const x of ['noDoubleSep', 'noReserved']) await e.locator(`[data-x="${x}"]`).check();
  await expect(r).toContainText('같은 특수문자 반복 금지 · 예약어 금지');
  await e.locator('[data-lvl="off"]').click();
  await expect(r).toContainText('미적용');
  await expect(e).toContainText('미적용: 이 규칙은 판정에 사용하지 않습니다. 준수율 대상 수는 유지됩니다.');
  await expect(e.locator('fieldset > .row').first()).toHaveCSS('opacity', '0.45');
});

test('[BH-rules-011][BH-rules-012][BH-rules-013][BH-rules-014] 특수문자', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  await edit(p, 'word-abbr');
  const e = ex(p, 'word-abbr'), res = p.locator('#sp-res-word-abbr'), dash = e.locator('[data-sym="-"]'), sy = p.locator('#sy-word-abbr');
  await expect(res).toHaveText('특수문자를 허용하지 않습니다.');
  await expect(dash).toBeDisabled();
  await e.locator('[data-spm][value="pick"]').check();
  await expect(res).toHaveText('선택한 문자가 없습니다.');
  await dash.click();
  await expect(res).toHaveText('허용: -');
  await dash.click();
  await expect(dash).toHaveAttribute('aria-pressed', 'false');
  await sy.fill('＃a');
  await sy.press('Enter');
  await expect(toastWith(p, '특수문자 #를 추가했습니다 · 전각 문자를 반각으로 바꿨습니다 · 문자 · 숫자(a)는 제외했습니다 — 허용 문자에서 선택하세요')).toBeVisible();
  await sy.fill('#');
  await e.locator('[data-syadd]').click();
  await expect(toastWith(p, '추가할 특수문자가 없습니다')).toBeVisible();
  await expect(sy).toBeFocused();
  await e.getByRole('button', { name: '특수문자 # 삭제' }).click();
  await expect(e.locator('[data-sym="#"]')).toHaveCount(0);
  await e.locator('[data-spm][value="all"]').check();
  await expect(res).toHaveText('모든 특수문자를 허용합니다. 공백은 허용 문자에서 정합니다.');
  await expect(dash).toBeDisabled();
});

test('[BH-rules-019] 값 검사 — 현재 기준 · 변경 후', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  await edit(p, 'word-abbr');
  const out = p.locator('#tryo-word-abbr'), box = p.locator('#try-word-abbr');
  await box.fill('QLTRVW');
  await ex(p, 'word-abbr').locator('[data-max]').fill('6');
  await expect(out).toHaveText(/^현재 기준\(v4\)차단 · .*5자 초과변경 후통과$/);
  await ex(p, 'word-abbr').locator('[data-lvl="warn"]').click();
  await ex(p, 'word-abbr').locator('[data-ex="custNo"]').click();
  await expect(box).toHaveValue('custNo');
  await expect(out).toContainText('변경 후경고 · ');
  await ex(p, 'word-abbr').locator('[data-lvl="off"]').click();
  await expect(out).toContainText('변경 후미적용');
  await box.fill('');
  await expect(out).toHaveText('현재 기준(v4)—변경 후—');
});

test('[BH-rules-021][BH-rules-022][BH-rules-023][BH-rules-024][BH-rules-025][BH-rules-026] 분류어 · 명명 규칙 · 미리보기', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  const prev = p.locator('#n-prev');
  await p.locator('#sa-0').fill('b');
  await expect(p.locator('#sa-0')).toHaveValue('B');
  await expect(p.locator('#sfx-tools')).toContainText('산출물기본 → DLVRBL_B');
  await expect(prev.locator('s', { hasText: 'DLVRBL_M' })).toBeVisible();
  const n = await p.locator('#t-sfx tbody tr').count();
  await p.locator('#s-add').click();
  await expect(p.locator(`#sw-${n}`)).toBeFocused();
  await p.locator(`[data-sdel="${n}"]`).click();
  await expect(p.locator('#t-sfx tbody tr')).toHaveCount(n);
  await p.locator('[data-sdel="0"]').click();
  await expect(prev).toContainText('‘기본’ 분류어가 없습니다');
  await expect(p.locator('#naming')).toContainText('단어 경계가 구분되지 않아 약어가 중복될 수 있습니다');
  await expect(p.locator('#naming')).toContainText('물리명에는 사용할 수 없습니다(DB 따옴표 필요)');
  await p.locator('[data-nsep][value=""]').check();
  await expect(prev.locator('b', { hasText: 'RISKRSPNSCMPTNYMD' })).toBeVisible();
  for (const k of ['composeLvl', 'endsWithFormatWordLvl', 'splitSuspectLvl', 'entitySuffixLvl']) {
    const b = p.locator(`[data-nlvl="${k}"][data-v="off"]`);
    await b.click();
    await expect(b).toHaveAttribute('aria-checked', 'true');
    await expect(b).toBeFocused();
  }
  await p.locator('[data-nsc][value="_"]').check();
  await expect(prev).toContainText('금액N18_2');
  await p.locator('[data-ndb][value="postgresql"]').check();
  await expect(p.locator('#naming')).toContainText('모델 물리명은 시스템 설정의 대상 DBMS를 우선합니다.');
  await p.locator('[data-rk="term"]').click();
  await edit(p, 'term-abbr');
  await ex(p, 'term-abbr').locator('[data-ch="lower"]').check();
  await expect(prev).toContainText('사전 custNo → DDL CUSTNO');
  // 조회 전용은 목록 문구만
  const m = await pg(browser, 'tmod');
  await open(m);
  await expect(m.locator('#sfx-tools')).toHaveText(/^기본 → M · 내역 → D/);
});

test('[BH-rules-052][BH-rules-053] 모델 입력 규칙', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p, '?sec=input');
  const mi = p.locator('#mi'), len = p.locator('#mi-len');
  await expect(p.locator('#sec-input')).toHaveClass(/\bhl\b/);
  await expect(p.locator('#sec-input')).toBeInViewport();
  for (const t of ['(빈 값)', '막음 · 비어 있음', '경고 · 이름과 같음', '경고 · 5자 미만', '통과']) await expect(mi).toContainText(t);
  await expect(len).toHaveValue('5');
  await len.fill('101');
  await expect(len).toHaveAttribute('aria-invalid', 'true');
  await expect(p.locator('#r-bar')).toHaveCount(0);
  await len.fill('3');
  await expect(bar(p)).toHaveText('1건 변경 — 저장하면 검수 기준 v5로 올라갑니다');
  await expect(p.locator('#pol-head')).toContainText('공통표준 기본값 대비 2건 변경');
  await expect(mi.getByText('변경', { exact: true })).toBeVisible();
  const warn = p.locator('[data-mi="defEmpty"][data-v="warn"]');
  await warn.click();
  await expect(warn).toBeFocused();
  await expect(mi).toContainText('경고 · 비어 있음');
  await p.locator('[data-mi="defShort"][data-v="off"]').click();
  await expect(len).toBeDisabled();
});

test('[BH-rules-027][BH-rules-031][BH-rules-049] 설정 충돌 · 잘못된 값 · 주소로 규칙 열기', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p, '?k=word&f=abbr');
  await expect(row(p, 'word-abbr')).toHaveClass(/\bhl\b/);
  await expect(row(p, 'word-abbr')).toBeInViewport();
  await p.locator('#mx-word-abbr').fill('8');
  await expect(p.locator('#conf')).toContainText('확인 필요');
  await p.locator('#mx-word-abbr').fill('0');
  await p.locator('#r-save').click();
  await expect(toastWith(p, '저장하지 않았습니다. 최대 길이는 1~4000 사이의 정수입니다')).toBeVisible();
  await expect(p.locator('#mx-word-abbr')).toBeFocused();
  await p.locator('[data-nsep][value="-"]').check();
  await expect(p.locator('#conf')).toContainText('설정 충돌 — 해결해야 저장할 수 있습니다');
  await p.locator('[data-fix="term-abbr"]').first().click();
  await expect(row(p, 'term-abbr')).toHaveClass(/\bhl\b/);
  await expect(row(p, 'term-abbr')).toBeInViewport();
  await expect(ex(p, 'term-abbr')).toBeVisible();
  const m = await pg(browser, 'tmod');
  await open(m, '?k=attr&f=phys');
  await expect(row(m, 'attr-phys')).toHaveClass(/\bhl\b/);
  await expect(ex(m, 'attr-phys')).toHaveCount(0);
});

test('[BH-rules-032][BH-rules-035][BH-rules-055] 저장 영향 확인 · 취소', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  await p.locator('[data-mi="defEmpty"][data-v="warn"]').click();
  await p.locator('#mi-len').fill('3');
  await saveDlg(p);
  await expect(dlg(p)).toContainText('검수 기준 v5 저장');
  await expect(p.locator('#rc-ok')).toBeEnabled({ timeout: 60_000 });
  for (const t of ['① 설정 충돌 없음', '② 변경 규칙 2건', '모델 입력 · 정의 비어 있음: 막음 → 경고', '모델 입력 · 최소 글자 수: 5자 → 3자', '③ 새 기준 적용 시 영향', '④ 적용 방식']) await expect(dlg(p)).toContainText(t);
  await expect(dlg(p)).toContainText(/사전 항목 신규 차단 \d+건.* · 신규 경고 \d+건 · 신규 통과 \d+건/);
  await expect(dlg(p)).toContainText(/진행 중 신청 항목 신규 차단 \d+건/);
  await expect(dlg(p)).toContainText(/모델 속성 신규 미준수 \d+개/);
  await expect(dlg(p)).toContainText(/재검증 대상 엑셀 묶음 \d+개/);
  await expect(dlg(p)).toContainText(/모델 정의 · 설명 신규 막음 \d+개.* · 신규 경고 \d+개 · 완화\(막음 → 경고 · 통과\) \d+개 — 막음이 있으면 그 영역은 확정 신청이 막힙니다/);
  await p.keyboard.press('Escape');
  await expect(dlg(p)).toBeHidden();
  await expect(p.locator('#r-save')).toBeFocused();
  await saveDlg(p);
  await p.locator('#rc-no').click();
  await expect(p.locator('#r-save')).toBeFocused();
  expect((await policy()).ver, '취소하면 저장하지 않음').toBe(4);
  await saveDlg(p);
  await saveOk(p);
  expect((await policy()).body.modelInput).toEqual({ defEmpty: 'warn', defShort: 'warn', minLen: 3 });
});

test('[BH-rules-033][BH-rules-036][BH-rules-045] 확인 표시 · 저장 · 변경 이력', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  await p.locator('[data-nsep][value=""]').check();
  await p.locator('[data-nlvl="composeLvl"][data-v="warn"]').click();
  await saveDlg(p);
  const ack = p.locator('#rc-ack');
  await expect(ack).toBeVisible({ timeout: 60_000 });
  await expect(dlg(p)).toContainText('영향을 확인했습니다(구분자 변경 또는 차단 대상 다수)');
  await expect(p.locator('#rc-ok')).toBeDisabled();
  await ack.check();
  await saveOk(p);
  await expect(toastWith(p, '검수 기준 v6로 저장했습니다 — 다음 신청 · 검사부터 적용합니다 · 감사 로그에 남았습니다')).toBeVisible();
  await expect(p.locator('#r-ver')).toHaveText('v6');
  await expect(p.locator('#r-bar')).toHaveCount(0);
  const now = p.locator('#pol-hist tr').first();
  await expect(now).toContainText(/v6.*단어 구분자 외 1곳.*현재/);
  await now.locator('summary').click();
  await expect(now).toContainText('용어 약어 조합 일치: 차단 → 경고');
  await expect(p.locator('#pol-hist a[href="/rules?v=4"]')).toBeVisible();
  await expect(p.locator('#pol-hist tr').last()).toContainText('v3');
  expect(await auditText()).toContain('검수 기준 v6');
  await p.locator('#pol-hist a[href="/rules?v=4"]').click();
  await expect(p.locator('#r-ver')).toHaveText('v4');
});

test('[BH-rules-046][BH-rules-047][BH-rules-048] 주소 배너', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p, '?v=4');
  await expect(p.locator('#r-ban')).toContainText('검수 기준 v4 · 조회 전용 — 그때 검사한 신청 · 엑셀 묶음은 이 기준으로 판정했습니다.');
  await expect(row(p, 'word-abbr')).toContainText('5자');
  for (const s of ['[data-tog]', '[data-prop]', '#t-def']) await expect(p.locator(s)).toHaveCount(0);
  await p.getByRole('link', { name: '현재 기준(v6) 보기' }).click();
  await expect(p.locator('#r-ver')).toHaveText('v6');
  await open(p, '?from=5');
  await expect(p.locator('#r-ban')).toContainText('v5 → v6 변경 2건');
  await expect(p.locator('#r-ban')).toContainText('단어 구분자: _ → 없음');
  await saveAs('tda', (b) => (b.fields.word!.desc!.lvl = 'off'));
  await open(p, '?f=off');
  await expect(p.locator('#r-ban')).toContainText('미적용 규칙 1개 — 이 규칙들은 판정에 사용하지 않습니다. 준수율 대상 수는 유지됩니다.');
  await expect(p.locator('#r-ban')).toContainText('단어 설명');
});

test('[BH-rules-034] 저장 창에서 막는 충돌 — 저장 흐리게 · [해당 규칙 수정]', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  // 화면이 먼저 막으므로 창 안의 충돌은 서버가 더 찾은 때만 생긴다 — 서버 응답에 충돌을 더한다
  await p.route(/\/rule-policy\/impacts(\/|$)/, async (r) => {
    const res = await r.fetch();
    const j = (await res.json()) as { conflicts: unknown[] };
    await r.fulfill({ response: res, json: { ...j, conflicts: [{ lvl: 'block', msg: '서버가 찾은 충돌', k: 'term', f: 'abbr' }] } });
  });
  await p.locator('[data-nlvl="splitSuspectLvl"][data-v="off"]').click();
  await saveDlg(p);
  await expect(dlg(p)).toContainText('① 설정 충돌 — 해결해야 저장할 수 있습니다');
  await expect(p.locator('#rc-ok')).toBeDisabled();
  await p.locator('[data-mfix="term-abbr"]').click();
  await expect(dlg(p)).toBeHidden();
  await expect(row(p, 'term-abbr')).toHaveClass(/\bhl\b/);
  await expect(ex(p, 'term-abbr')).toBeVisible();
  await p.unroute(/\/rule-policy\/impacts(\/|$)/);
});

test('그사이 다른 사람이 저장 — 고치던 값을 지우지 않고 알린 뒤 이어 간다', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  await edit(p, 'word-name');
  await p.locator('#ex-word-name [data-x="noReserved"]').check();
  await saveDlg(p);
  await expect(p.locator('#rc-ok')).toBeEnabled({ timeout: 60_000 });
  const theirs = await saveAs('tadm', (b) => (b.naming.composeLvl = 'block'));
  await p.locator('#rc-ok').click();
  await expect(p.locator('#r-stale')).toContainText(`v${theirs.ver}`);
  await expect(p.locator('#r-stale')).toContainText('용어 약어 조합 일치: 경고 → 차단');
  await expect(p.locator('#ex-word-name [data-x="noReserved"]')).toBeChecked();
  await p.locator('#r-rebase').click();
  await expect(p.locator('#r-ver')).toHaveText(`v${theirs.ver}`);
  await saveDlg(p);
  await saveOk(p);
  const now = await policy();
  expect(now.ver).toBe(theirs.ver + 1);
  expect(now.body.naming.composeLvl).toBe('block');
  // 나가기 확인 — 저장하지 않은 변경이 있을 때만
  await p.locator('[data-nlvl="splitSuspectLvl"][data-v="off"]').click();
  await p.getByRole('navigation', { name: '표준 사전 화면' }).getByRole('link', { name: '변경 내역' }).click();
  await expect(dlg(p)).toContainText('저장하지 않은 변경');
  await dlg(p).getByRole('button', { name: '버리고 이동' }).click();
  await expect(p).toHaveURL(/\/dict-history/);
});

test('[BH-rules-038][BH-rules-039][BH-rules-040][BH-rules-041][BH-rules-042] 모델러 — 기준 변경 제안', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await open(p);
  await expect(p.locator('#props')).toHaveText('보낸 제안이 없습니다. 변경이 필요한 규칙의 [제안]을 누르세요.');
  const b = p.locator('[data-prop="word-abbr"]');
  await b.click();
  await expect(dlg(p)).toContainText('기준 변경 제안 — 단어 · 단어 영문약어명');
  await expect(dlg(p)).toContainText('현재: 5자 · 영문 대문자 · 숫자 · 차단');
  for (const t of ['요청 내용 *', '사유 *']) await expect(dlg(p)).toContainText(t);
  await expect(p.locator('#pp-w')).toBeFocused();
  await p.locator('#pp-no').click();
  await expect(dlg(p)).toBeHidden();
  await expect(b).toBeFocused();
  await b.click();
  await p.keyboard.press('Escape');
  await expect(b).toBeFocused();
  await b.click();
  await p.locator('#pp-ok').click();
  await expect(toastWith(p, '요청 내용과 사유를 입력하세요')).toBeVisible();
  await expect(p.locator('#pp-w')).toBeFocused();
  await p.locator('#pp-w').fill('최대 8자');
  await p.locator('#pp-ok').click();
  await expect(p.locator('#pp-y')).toBeFocused();
  await p.locator('#pp-y').fill('연계 시스템 약어가 8자');
  await p.locator('#pp-ok').click();
  await expect(toastWith(p, 'PP-001 제안을 보냈습니다 — 변경 제안에서 상태를 확인하세요')).toBeVisible();
  await expect(dlg(p)).toBeHidden();
  await expect(p.locator('#props')).toContainText(/최대 8자.*검토 대기/);
  await expect(p.locator('#props button')).toHaveCount(0);
  expect(await auditText()).toContain('검수 기준 변경 제안');
});

test('[BH-rules-037][BH-rules-043][BH-rules-044] DA — 제안 처리', async ({ browser }) => {
  const d = await as('tmod');
  await ok(await d.post('/api/v1/rule-policy/proposals', { headers: { ...actor('tmod'), 'Idempotency-Key': randomUUID() }, data: { k: 'term', f: 'abbr', want: '소문자 허용', why: '시험' } }), '제안');
  const p = await pg(browser, 'tda');
  await open(p);
  const one = p.locator('#props tbody tr').filter({ hasText: '최대 8자' }), two = p.locator('#props tbody tr').filter({ hasText: '소문자 허용' });
  for (const t of ['단어 · 단어 영문약어명', '최대 8자', '연계 시스템 약어가 8자', '검토 대기']) await expect(one).toContainText(t);
  for (const t of ['규칙 열기', '반영 완료', '거절']) await expect(one.getByRole('button', { name: t })).toBeVisible();
  await two.getByRole('button', { name: '규칙 열기' }).click();
  await expect(toastWith(p, 'PP-002 — 요청 내용: 소문자 허용')).toBeVisible();
  await expect(ex(p, 'term-abbr')).toBeVisible();
  await expect(row(p, 'term-abbr')).toHaveClass(/\bhl\b/);
  await one.getByRole('button', { name: '반영 완료' }).click();
  await expect(toastWith(p, 'PP-001를 ‘반영’로 표시했습니다')).toBeVisible();
  await two.getByRole('button', { name: '거절' }).click();
  await expect(toastWith(p, 'PP-002를 ‘거절’로 표시했습니다')).toBeVisible();
  await expect(p.locator('#props')).toHaveText('검토할 제안이 없습니다.');
  const audit = await auditText();
  for (const t of ['검수 기준 제안 반영', '검수 기준 제안 거절']) expect(audit).toContain(t);
  const m = await pg(browser, 'tmod');
  await open(m);
  await expect(m.locator('#props')).toContainText('반영');
  await expect(m.locator('#props')).toContainText('거절');
});

test('[BH-rules-030] 권한을 잃은 뒤 저장 — 저장하지 않고 알린다', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  const before = (await policy()).ver;
  await p.locator('[data-nlvl="splitSuspectLvl"][data-v="off"]').click();
  await saveDlg(p);
  await expect(p.locator('#rc-ok')).toBeEnabled({ timeout: 60_000 });
  // 화면을 연 뒤 역할이 바뀐 상황 — 저장 요청만 서버의 권한 거절로 답한다
  await p.route(/\/rule-policy$/, (r) => (r.request().method() === 'PUT' ? r.fulfill({ status: 403, json: { code: 'FORBIDDEN', message: '권한이 없습니다' } }) : r.continue()));
  await p.locator('#rc-ok').click();
  await expect(toastWith(p, '저장하지 않았습니다. 검수 기준은 DA · Admin만 고칠 수 있습니다')).toBeVisible();
  await p.unroute(/\/rule-policy$/);
  expect((await policy()).ver).toBe(before);
  const denied = await (await as('tmod')).put('/api/v1/rule-policy', { headers: { ...actor('tmod'), 'If-Match': String(before) }, data: { body: (await policy()).body, impactId: randomUUID() } });
  expect(denied.status()).toBe(403);
});

test('[SC-43][BH-rules-050] 표준 제외 규칙 — 조회 전용', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await open(p);
  for (const [name, on] of [['가상(Pseudo)', true], ['외부(External)', true], ['공통 참조', true], ['삭제 예정(Drop)', false], ['시스템 컬럼', true], ['FK(부모가 표준이면 상속)', true], ['가상 속성', false]] as const) {
    const c = p.getByRole('checkbox', { name, exact: true });
    await expect(c).toBeDisabled();
    await expect(c).toBeChecked({ checked: on });
  }
  await expect(p.locator('#ex-pat')).toHaveValue('*_BAK, TMP_*, ETL_*');
  await expect(p.locator('#ex-pat')).toBeDisabled();
  await expect(p.locator('#rules')).toContainText('수정 기능은 구현 단계에서 검수 기준 버전과 함께 저장합니다.');
});
