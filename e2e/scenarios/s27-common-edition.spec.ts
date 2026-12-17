// S-27 공통표준 새 판(T-P3-605, 역할 시나리오): 새 판 올리기 → 비교 · 충돌 검토 → 신청 → 결재 → worker 반영 → 사전 · 적재 이력 → 용어 자동분석 → 모델 · 폐기 용어 재검토.
// 계정: tmod(모델러 — 모델 · 비교 보기) → tview(조회 전용) → tda(DA — 올리기 · 신청) → tda2(DA 승인) → town(최종 승인) → tmod(자동분석).
// 기대 근거: 목업 std-common.html · term-wizard.html · standardize.html + docs/impl/trace/behaviors/{std-common,term-wizard}.json 문장, 권한표 packages/rules PERMS(dict.common = DA · Admin).
// 자료: DB 직접 쓰기 없음. 시스템 · 영역 · 기관 단어는 API, 원본 엑셀은 시드(2025.11)에 줄을 더해 만든다(e2e/fixtures/common-book.ts). 거부 경로는 API로도 확인한다.
// 앞 시험의 결과를 뒤 시험이 잇는다(serial).
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { bookXlsx, seedRows, termRow, wordRow } from '../fixtures/common-book';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, gotoIdle, importModel, makeSystem, ok, pageAs, requestDict, toastWith, type Doc } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from './collab-server';
import { approveInPanel, collabEnvProblem, openDoc, startFixedCollab } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
// afterAll은 등록 순서대로 — 서버를 끈 뒤 DB 복원
test.afterAll('collab · worker 끄기', async () => {
  try {
    const h = collab;
    collab = null;
    await stopCollab(h);
  } finally {
    stopImportWorker(worker);
    worker = null;
  }
});
resetScenarioBeforeAll();

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const R9 = '9차(2026-05)';
const DOM = '명V100';
const FILE = '공공데이터 공통표준(2026.05월).xlsx';
const ENT = '이칠표';
const AREA = '이칠영역';
/** 새 판이 들여오는 단어 · 용어 */
const NEW = { word: '이이탄소', wordAbbr: 'ZQCBN', name: '이이탄소명', abbr: 'ZQCBN_NM' };
/** 기관 단어와 이름이 같고 약어가 다른 새 판 단어(충돌 ①) */
const CLASH = { name: '이이산출', org: 'ZQOUT', common: 'ZQOX' };
/** 다른 신청에서 이미 신청 중인 단어 */
const BUSY = { name: '이이감축', abbr: 'ZQRDC' };
/** 새 판이 폐기하는, 모델에서 쓰는 공통 용어 */
const OLD = { name: '탄소배출량', abbr: 'CRBN_EHQTY' };
/**
 * 가져오는 속성 이름 — 공통 용어 이름에 띄어쓰기 하나. 가져온 속성의 표준 상태는 이름 기준(목업 import.html 143 · 253 stdOf — D-180):
 * 용어 이름 그대로면 가져올 때 이미 표준(ok)이라 ‘미준수만’ 분석에서 빠진다. 띄어 쓴 이름은 가져올 때 미준수, 용어 자동분석은
 * 제외 문자(기본 ‘공백’)를 빼고 분해하므로 사전 용어 ‘탄소배출량’ → ‘사전에 있음 · 모델 반영 필요’, 반영하면 이름이 용어 이름으로 바뀐다(목업 term-wizard.html 816).
 */
const OLD_IN = '탄소 배출량';

const up = (p: Page, buffer: Buffer) => p.locator('#nv-file').setInputFiles({ name: FILE, mimeType: XLSX, buffer });
const compared = (p: Page) => expect(p.locator('#st2-sub')).toContainText('차이', { timeout: 120_000 });
const rowOf = (p: Page, name: string) => p.locator('.diff-tbl tbody tr[data-key]').filter({ has: p.locator('td:nth-child(4) > b', { hasText: new RegExp(`^${name}$`) }) });
const submitBtn = (p: Page) => p.getByRole('button', { name: '신청하기', exact: true });
const picked = async (p: Page) => Number((await p.locator('#nv-picked b').innerText()).replace(/,/g, ''));
const resRow = (p: Page, name: string) => p.locator('#r-rows tr').filter({ has: p.locator(`td.tw-nm[title="${name}"]`) });

interface Batch { id: string; rev: number; status: string }
interface Align { items: Array<{ name: string; phys: string; st: string; itemId: string }> }

test.describe.serial('S-27 공통표준 새 판 → 결재 → 반영 → 용어 자동분석', () => {
  test.setTimeout(240_000);
  let base = '';
  let area = '';
  let book: Buffer;
  let busyDoc: Doc;
  let docId = '';

  test.beforeAll('준비 — 기관 단어 · 모델 · 원본 엑셀', async ({ baseURL }) => {
    test.setTimeout(300_000);
    const problem = collabEnvProblem();
    expect(problem, problem ?? '').toBeNull();
    base = baseURL!;
    collab = await startFixedCollab();
    worker = await startImportWorker();
    await requestDict(base, 'S-27 기관 단어', [{ key: 'w', kind: 'word', op: 'add', name: CLASH.name, abbr: CLASH.org }]);
    await makeSystem(base, 'ERP', '통합ERP');
    const col = (c: string, n: string, t: string) => ({ table_name: 'S27_TB', table_logical_name: ENT, column_name: c, column_logical_name: n, data_type: t });
    area = await importModel(base, 'ERP', AREA, [col('S27_OLD', NEW.name, 'VARCHAR2(20)'), col('S27_CO2', OLD_IN, 'NUMBER(22,10)')]);
    const r = seedRows();
    const gone = r.term.findIndex((x) => x[1] === OLD.name);
    expect(gone, `시드 공통 용어 ‘${OLD.name}’`).toBeGreaterThanOrEqual(0);
    r.term[gone]![0] = `${String(r.term[gone]![0])}(폐기)`;
    r.word.push(wordRow(R9, NEW.word, NEW.wordAbbr), wordRow(R9, CLASH.name, CLASH.common), wordRow(R9, BUSY.name, BUSY.abbr));
    r.term.push(termRow(R9, NEW.name, NEW.abbr, DOM));
    book = await bookXlsx(r);
  });

  async function approve(p: Page): Promise<void> {
    await openDoc(p, docId);
    const r = await approveInPanel(p, docId);
    expect(r.status(), await r.text()).toBe(200);
  }
  /** 그 계정의 새 창에서 할 일 */
  async function as(browser: Browser, id: string, fn: (p: Page) => Promise<void>): Promise<void> {
    const p = await pageAs(browser, base, id);
    try {
      await fn(p);
    } finally {
      await p.context().close();
    }
  }
  async function api<T>(id: string, fn: (c: APIRequestContext, actor: string) => Promise<T>): Promise<T> {
    const c = await apiLogin(base, id);
    try {
      return await fn(c, (await ok<{ id: string }>(await c.get('/api/v1/auth/me'), '내 정보')).id);
    } finally {
      await c.dispose();
    }
  }
  const post = (c: APIRequestContext, url: string, rev: number, data: object) => c.post(url, { headers: { 'If-Match': String(rev), 'Idempotency-Key': randomUUID() }, data });
  /** 이 사람이 올린 신청 전 묶음 */
  const draftOf = async (c: APIRequestContext): Promise<Batch> => {
    const l = await ok<{ items: Array<Batch & { mine: boolean }> }>(await c.get('/api/v1/common-batches?limit=50'), '묶음 목록');
    const b = l.items.find((x) => x.mine && x.status === 'ready');
    expect(b, '신청 전 묶음').toBeTruthy();
    return b!;
  };
  const align = (name: string) =>
    api('tmod', async (c) => {
      const ver = (await ok<{ version: { ver: number } }>(await c.get(`/api/v1/areas/${area}`), '영역')).version.ver;
      return (await ok<Align>(await c.get(`/api/v1/areas/${area}/versions/${ver}/std-align?limit=500`), '표준 맞추기 목록')).items.find((x) => x.name === name);
    });
  /** 저장한 분석을 비우고 ① → ② */
  async function analyzed(p: Page): Promise<void> {
    await api('tmod', (c, me) => c.delete(`/api/v1/areas/${area}/term-draft`, { headers: { 'x-neodb-actor': me } }));
    await gotoIdle(p, `/term-wizard?area=${area}`);
    await p.locator('#next').click();
    await expect(p.locator('#h-p2')).toBeFocused();
  }
  async function to(p: Page, n: number): Promise<void> {
    for (let i = Number(await p.locator('#steps [aria-current="step"]').getAttribute('data-go')); i < n; i++) await p.locator('#next').click();
    await expect(p.locator(`#h-p${n}`)).toBeFocused();
  }
  /** ⑤에서 이 속성만 골라 모델에 반영 */
  async function reflect(p: Page, name: string): Promise<void> {
    // ⑤에 들어가면 지금 작업본으로 다시 계산한다 — 그 결과가 ‘그사이 바뀜’ 행의 체크를 풀 수 있어 끝난 뒤에 고른다
    const preview = p.waitForResponse((r) => r.url().endsWith('/std-align/preview') && r.ok());
    await to(p, 5);
    await preview;
    await p.waitForLoadState('networkidle');
    await p.locator('#m-all').check();
    await p.locator('#m-all').uncheck();
    await p.getByRole('checkbox', { name: `${ENT}.${name} 반영` }).check();
    await p.locator('#m-go').click();
    await expect(toastWith(p, '용어 자동분석 — 반영 1건')).toBeVisible();
  }

  test('[S-27] ① tmod — 새 판 전: 새 용어는 미등록, 공통 용어는 모델에 표준으로 반영한다', async ({ browser }) => {
    await as(browser, 'tmod', async (p) => {
      await analyzed(p);
      await expect(resRow(p, NEW.name)).toContainText('미등록 단어 포함');
      await expect(resRow(p, OLD_IN)).toContainText('사전에 있음 · 모델 반영 필요');
      await reflect(p, OLD_IN);
    });
    await expect.poll(() => align(OLD.name), { timeout: 30_000 }).toMatchObject({ phys: OLD.abbr, st: 'ok' });
  });

  for (const id of ['tmod', 'tview']) {
    test(`[S-27][BH-std-common-030] ② ${id} — 비교는 보지만 고르기 · 사유는 흐리고 [신청하기]가 없다(서버도 403)`, async ({ browser }) => {
      await as(browser, id, async (p) => {
        await gotoIdle(p, '/std-common?tab=new');
        await expect(p.locator('#nv-block .banner.violet')).toContainText(`공통표준 새 판 신청은 DA · Admin만 작성합니다(지금 ${acct(id).name})`);
        await up(p, book);
        await compared(p);
        await expect(rowOf(p, NEW.word)).toContainText('신규');
        const boxes = p.locator('.diff-tbl input[type=checkbox]');
        expect(await boxes.count()).toBeGreaterThan(1);
        for (const c of await boxes.all()) await expect(c).toBeDisabled();
        await expect(p.locator('#nv-reason')).toBeDisabled();
        await expect(submitBtn(p)).toHaveCount(0);
      });
      await api(id, async (c) => {
        const b = await draftOf(c);
        const put = await c.put(`/api/v1/common-batches/${b.id}/picks`, { headers: { 'If-Match': String(b.rev) }, data: { picked: false, all: {} } });
        expect(put.status(), '고르기').toBe(403);
        expect((await post(c, `/api/v1/common-batches/${b.id}/submit`, b.rev, { round: 9, why: '권한 없음' })).status(), '신청').toBe(403);
      });
    });
  }

  test('[S-27][BH-std-common-042][BH-std-common-054] ③ tda — 코드값을 보완하고 새 판을 올려 충돌 · 폐기를 검토하고 고른다', async ({ browser }) => {
    busyDoc = await requestDict(base, 'S-27 겹치는 단어', [{ key: 'w', kind: 'word', op: 'add', name: BUSY.name, abbr: BUSY.abbr }], 'none');
    await as(browser, 'tda', async (p) => {
      await gotoIdle(p, '/std-common?sel=C-S001');
      await p.getByRole('button', { name: /코드값 보완 담기/ }).click();
      const dlg = p.getByRole('dialog', { name: '코드값 보완 — 가족관계' });
      const ta = dlg.getByRole('textbox');
      await ta.fill(`${await ta.inputValue()}\n777 : 이이관계`);
      await dlg.getByRole('button', { name: '새 판 반영에 담기' }).click();
      await p.getByRole('complementary', { name: '행정표준코드 상세' }).getByRole('button', { name: '새 판 반영 보기' }).click();
      // 앞 시험의 두 사람이 남긴 신청 전 묶음은 보이지 않는다
      await expect(p.locator('#fname')).toHaveCount(0);
      await up(p, book);
      await compared(p);
      await expect(p.locator('#st2-sub')).toContainText('8차(2025.11) → 9차(2026.05)');
      await expect(rowOf(p, '가족관계')).toContainText('+777 이이관계');
      await expect(rowOf(p, '가족관계').getByRole('checkbox')).toBeChecked();
      // 막음 — 기관 단어와 이름이 같고 약어가 다르다
      const block = p.locator('#st2-body .banner.warning').filter({ hasText: 'DA 처리 목록' });
      await expect(block).toContainText('기관 항목과 충돌 1건 — DA 처리 목록');
      await expect(block.locator('li').filter({ hasText: CLASH.name }).first()).toContainText(`기관 ${CLASH.org}`);
      await expect(rowOf(p, CLASH.name)).toContainText('기관 충돌 ①');
      await expect(rowOf(p, CLASH.name).getByRole('checkbox')).toBeDisabled();
      await expect(rowOf(p, CLASH.name).getByRole('checkbox')).not.toBeChecked();
      // 폐기 — 모델에서 쓰는 용어는 ④ 경고로 알리고 고를 수 있다
      await p.locator('#f-g').getByRole('button', { name: /^폐기/ }).click();
      const old = rowOf(p, OLD.name);
      await expect(old).toContainText('사용 중지');
      await expect(old).toContainText('확인 ④');
      await expect(old).toContainText('모델 1곳');
      await expect(old.getByRole('checkbox')).toBeChecked();
      await expect(p.locator('#st2-body')).toContainText('폐기 항목은 지우지 않고 사용 중지로 바꿉니다. 모델에서 쓰는 곳은 그대로 두고 다음 표준 맞추기에서 다시 검토합니다.');
      // 고르기 — 하나 빼면 수가 줄고 다시 고르면 돌아온다
      const n = await picked(p);
      await old.getByRole('checkbox').uncheck();
      await expect(p.locator('#nv-picked b')).toHaveText(String(n - 1));
      await old.getByRole('checkbox').check();
      await expect(p.locator('#nv-picked b')).toHaveText(String(n));
    });
  });

  test('[S-27][BH-std-common-048] ④ tda — 다른 신청에서 신청 중인 항목이 있으면 올리지 못한다', async ({ browser }) => {
    await as(browser, 'tda', async (p) => {
      await gotoIdle(p, '/std-common?tab=new');
      await compared(p);
      await expect(rowOf(p, BUSY.name).getByRole('checkbox')).toBeChecked();
      await p.locator('#nv-reason').fill('2026.05 개정 반영');
      await submitBtn(p).click();
      await expect(toastWith(p, /다른 신청에서 신청 중인 항목이 있어 올리지 못했습니다: .*이이감축/)).toBeVisible({ timeout: 60_000 });
      await expect(p).toHaveURL((u) => u.pathname === '/std-common');
    });
    await api('tda', async (c) => expect((await draftOf(c)).status, '신청되지 않음').toBe('ready'));
  });

  test('[S-27][BH-std-common-029] ⑤ tda — 겹치던 신청이 회수되면 신청하고, 진행 중에는 아무도 새 판을 올릴 수 없다', async ({ browser }) => {
    await api('tmod', async (c) => {
      const r = await post(c, `/api/v1/approvals/${busyDoc.id}/withdraw`, busyDoc.rev, { why: '공통표준 새 판에 들어감' });
      expect(r.status(), await r.text()).toBe(200);
    });
    await as(browser, 'tda', async (p) => {
      await gotoIdle(p, '/std-common?tab=new');
      await compared(p);
      const n = await picked(p);
      await expect(p.getByLabel('제정 차수 *')).toHaveValue('9');
      await p.locator('#nv-reason').fill('2026.05 개정 반영');
      await submitBtn(p).click();
      await p.waitForURL(/\/approvals\?/, { timeout: 120_000 });
      docId = /REQ-\d{4}-\d{4,}/.exec(p.url())![0];
      await expect(p.locator('#pn-doc').getByRole('heading', { level: 2 })).toHaveText(`공통표준 9차(2026.05) 반영 — ${n}건`);
      await gotoIdle(p, '/std-common?tab=new');
      await expect(p.locator('#nv-block')).toContainText(`공통표준 신청 ${docId}(DA 승인 차례)가 진행 중입니다 — 끝날 때까지 새 신청을 올릴 수 없습니다.`);
      await expect(p.getByRole('button', { name: '원본 파일 고르기' })).toHaveAttribute('aria-disabled', 'true');
    });
    for (const id of ['tda', 'tda2', 'tmod']) {
      await api(id, async (c) => {
        const r = await c.post('/api/v1/common-batches', { headers: { 'Idempotency-Key': randomUUID() }, multipart: { ver: '2026.11', file: { name: '공통표준(2026.11월).xlsx', mimeType: XLSX, buffer: book } }, timeout: 60_000 });
        expect(r.status(), `${id} 새 판 올리기 — ${await r.text()}`).toBe(409);
      });
    }
    // 결재선 밖 · 차례가 아닌 사람은 승인할 수 없다
    const rev = await api('tda2', async (c) => (await ok<Doc>(await c.get(`/api/v1/approvals/${docId}`), '문서')).rev);
    for (const id of ['tview', 'tmod', 'town']) {
      await api(id, async (c) => {
        const r = await post(c, `/api/v1/approvals/${docId}/approve`, rev, {});
        expect([403, 404], `${id} 승인 — ${r.status()} ${await r.text()}`).toContain(r.status());
      });
    }
  });

  test('[S-27][BH-std-common-053] ⑥ tda2 → town 승인 → worker 반영 — 사전에 새 용어, 이전 판은 적재 이력에 남는다', async ({ browser }) => {
    await as(browser, 'tda2', async (p) => {
      await approve(p);
      // 아직 최종 승인 전 — 지금 판은 8차
      await gotoIdle(p, '/std-common');
      await expect(p.locator('#ed-card')).toContainText('8차(2025.11)');
    });
    await as(browser, 'town', async (p) => {
      await approve(p);
    });
    await as(browser, 'tview', async (p) => {
      await expect(async () => {
        await gotoIdle(p, '/std-common');
        await expect(p.locator('#ed-card')).toContainText('공공데이터 공통표준 9차(2026.05)', { timeout: 3_000 });
      }).toPass({ timeout: 120_000 });
      await p.getByRole('tab', { name: /^적재 이력/ }).click();
      await expect(p.locator('#h-rows tr').filter({ hasText: '새 판 신청' })).toContainText('반영됨');
      const first = p.locator('#h-rows tr').last();
      await expect(first).toContainText('이전 판');
      await first.getByRole('button', { name: '8차(2025.11) 항목 보기' }).click();
      const dlg = p.getByRole('dialog', { name: '공통표준 8차(2025.11) — 읽기 전용' });
      await dlg.getByRole('searchbox').fill(NEW.name);
      await expect(dlg).toContainText('맞는 항목이 없습니다');
    });
    await as(browser, 'tmod', async (p) => {
      const dict = p.locator('table tbody tr');
      await gotoIdle(p, `/dictionary?q=${encodeURIComponent(NEW.name)}`);
      await expect(dict.filter({ hasText: NEW.abbr }).first()).toContainText('유효');
      // 폐기된 용어는 지우지 않고 사용 중지로
      await gotoIdle(p, `/dictionary?q=${encodeURIComponent(OLD.name)}&disc=1`);
      await expect(dict.filter({ hasText: OLD.abbr }).first()).toContainText('사용 중지');
      // 충돌로 빠진 단어는 기관 것 그대로
      await gotoIdle(p, `/dictionary?q=${encodeURIComponent(CLASH.name)}`);
      await expect(dict.filter({ hasText: CLASH.org })).toHaveCount(1);
      await expect(dict.filter({ hasText: CLASH.common })).toHaveCount(0);
    });
    const code = await api('tmod', async (c) => (await c.get('/api/v1/dictionary/code/C-S001')).text());
    expect(code, '보완한 코드값').toContain('이이관계');
  });

  test('[S-27] ⑦ tmod — 폐기된 용어를 쓰던 자리: 물리명은 그대로, 표준 맞추기 · 자동분석 · 모델 검증이 다시 검토하라고 한다', async ({ browser }) => {
    await expect.poll(() => align(OLD.name), { timeout: 60_000 }).toMatchObject({ phys: OLD.abbr, st: 'comb' });
    await as(browser, 'tmod', async (p) => {
      await gotoIdle(p, `/standardize?area=${area}`);
      const row = p.locator('#rows tr[data-id]').filter({ hasText: OLD.name });
      await expect(row).toContainText('조합 가능');
      await expect(row).toContainText(OLD.abbr);
      await analyzed(p);
      await expect(resRow(p, OLD.name)).toContainText('조합 가능');
      await gotoIdle(p, `/model?area=${area}&check=1`);
      await expect(p.locator('#ck-n')).not.toHaveText('차단 —', { timeout: 60_000 });
      await expect(p.locator('#pn-check')).toContainText(`${ENT}.${OLD.name}`);
    });
  });

  test('[S-27] ⑧ tmod — 반영된 새 용어를 용어 자동분석으로 모델에 반영한다', async ({ browser }) => {
    await as(browser, 'tmod', async (p) => {
      await analyzed(p);
      const row = resRow(p, NEW.name);
      await expect(row).toContainText('사전에 있음 · 모델 반영 필요');
      await expect(row).toContainText(NEW.abbr);
      await expect(row).toContainText(DOM);
      await reflect(p, NEW.name);
    });
    await expect.poll(() => align(NEW.name), { timeout: 30_000 }).toMatchObject({ phys: NEW.abbr, st: 'ok' });
    // 고르지 않은 폐기 용어 자리는 그대로
    expect(await align(OLD.name)).toMatchObject({ phys: OLD.abbr, st: 'comb' });
    await as(browser, 'tview', async (p) => {
      await gotoIdle(p, `/standardize?area=${area}`);
      await expect(p.locator('#ro-band')).toContainText('조회 전용');
    });
  });
});
