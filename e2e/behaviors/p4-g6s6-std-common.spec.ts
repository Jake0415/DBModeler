// T-P4-G6S6 — 공통표준 › 행정표준코드 목록 E2E(BH-std-common-004 ~ 008 — 단위 시험만 있던 행) + 새 판 원본 읽기(034 — 시험 없던 행, F-1284 · P4 G6 1회차).
// 기대 근거(목업 = 사양): docs/ux/mockups/std-common.html(목록 · 소관기관 select · 원문 칩 · 결과 줄) + docs/impl/trace/behaviors/std-common.json 004 ~ 008 문장.
// - 실제 브라우저 · 실제 API · 시드 DB(파일 시작에 시드 TEMPLATE으로 되돌림). 기대 수(코드 수 · 기관별 수 · 원문 일부 수 · 코드값 수)는
//   화면이 아니라 이 worktree DB의 시드 행을 SELECT로만 읽어 만든다(쓰기 없음).
// - 시드의 소관기관 표기 없음은 ''이거나 '-'(원문 표기)다 — 둘 다 ‘표기 없음’으로 센다.
// - ‘보완 담음’은 화면에서 코드값 보완을 담아 만든다(서버에 저장하지 않는 담기 — BH-std-common-014).
import { expect, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { test } from '../fixtures/account-auth';
import { gotoIdle, pageAs } from '../fixtures/p3cov-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { bookXlsx, seedRows, wordRow } from '../fixtures/common-book';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
// 한 시험이 실패해도 나머지 행을 확인하도록 serial이 아니다 — 화면은 시험마다 새로 연다(앞 시험 상태에 기대지 않음)
test.describe.configure({ timeout: 120_000 });
resetScenarioBeforeAll();

interface Code {
  id: string;
  name: string;
  abbr: string;
  org: string;
  partial: boolean;
  round: string;
  values: number;
}
let codes: Code[] = [];
const NONE = '(소관기관 표기 없음)';
const fmt = (n: number) => n.toLocaleString('ko-KR');

test.beforeAll('시드의 공통 행정표준코드(SELECT만)', async () => {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const r = await c.query<Code>(
      `select c.id, c.name, c.abbr, case when btrim(c.org_name) in ('', '-') then '' else c.org_name end as org, c.partial, c.enact_round as round, (select count(*) from dict.code_values v where v.code_id = c.id)::int as values
         from dict.codes c where c.src = 'common' and c.scope = 'common' and c.status = 'active' order by c.id`,
    );
    codes = r.rows;
  } finally {
    await c.end();
  }
  // 시험이 뜻을 가지려면 시드에 원문 일부 · 원문 전체 · 소관기관 없는 코드가 모두 있어야 한다
  expect(codes.length, '시드 공통 행정표준코드').toBeGreaterThan(10);
  expect(codes.some((x) => x.partial) && codes.some((x) => !x.partial), '원문 일부 · 전체 모두 있음').toBe(true);
  expect(codes.some((x) => !x.org), '소관기관 없는 코드 있음').toBe(true);
});

let page: Page;
test.beforeEach(async ({ browser, baseURL }) => {
  page = await pageAs(browser, baseURL!, 'tda');
});
test.afterEach(async () => {
  await page?.context().close();
});
const rows = () => page.locator('#rows tr[data-id]');
const row = (id: string) => page.locator(`#rows tr[data-id="${id}"]`);
const lh = () => page.locator('#lh');
const orgSel = () => page.getByRole('combobox', { name: '소관기관' });
const partChip = (name: RegExp) => page.getByRole('group', { name: '원문 코드값' }).getByRole('button', { name });
const search = () => page.getByRole('searchbox', { name: '코드명 · 영문 · 연결 용어 검색' });
async function ids(): Promise<string[]> {
  return rows().evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-id')!));
}
const cells = (r: Locator) => r.locator('td');
const byOrg = () => {
  const m = new Map<string, number>();
  for (const x of codes) if (x.org) m.set(x.org, (m.get(x.org) ?? 0) + 1);
  return m;
};

test('[BH-std-common-004] 목록 — 공통 행정표준코드만 코드명 · 영문 · 코드값 수(원문 일부 · 보완 담음) · 소관기관(없으면 —) · 제정차수 · 연결 용어 수', async () => {
  await gotoIdle(page, '/std-common');
  await expect(rows()).toHaveCount(codes.length);
  expect((await ids()).sort()).toEqual(codes.map((x) => x.id).sort());
  await expect(page.locator('#rows').locator('xpath=ancestor::table[1]/thead/tr/th')).toHaveText(['코드명', '영문', '도메인', '코드값 수', '소관기관', '제정차수', '연결 용어']);
  // 원문 일부 · 소관기관 있음 / 원문 전체 / 소관기관 없음 — 시드 행마다 한 개씩
  const samples = [codes.find((x) => x.partial && x.org)!, codes.find((x) => !x.partial)!, codes.find((x) => !x.org)!];
  for (const x of samples) {
    const td = cells(row(x.id));
    await expect(td.nth(0).locator('b')).toHaveText(x.name);
    await expect(td.nth(0)).not.toContainText('신청 중');
    await expect(td.nth(1)).toHaveText(x.abbr);
    await expect(td.nth(3)).toContainText(fmt(x.values));
    if (x.partial) await expect(td.nth(3).locator('.badge.b-warning')).toHaveText('원문 일부');
    else await expect(td.nth(3).locator('.badge')).toHaveCount(0);
    // 목업 std-common.html 243줄 — 소관기관이 없거나 '-'면 흐린 ‘—’. 제품은 '-'를 그대로 보인다(G6S6 보고 — 제품 결함, 단언은 낮추지 않고 soft로 나머지도 확인)
    if (x.org) await expect(td.nth(4)).toHaveText(x.org);
    else await expect.soft(td.nth(4).locator('.faint')).toHaveText('—');
    await expect(td.nth(5)).toHaveText(x.round || '—');
    await expect(td.nth(6)).toHaveText(/^\d[\d,]*$/);
  }
  // 보완 담음 — 원문 일부 코드에 코드값 보완을 담으면 그 행에 ‘보완 담음’
  const sup = samples[0]!;
  await row(sup.id).click();
  await page.getByRole('complementary', { name: '행정표준코드 상세' }).getByRole('button', { name: /코드값 보완 담기/ }).click();
  const dlg = page.getByRole('dialog', { name: `코드값 보완 — ${sup.name}` });
  const area = dlg.getByRole('textbox');
  // 새 값은 지금 값과 같은 길이(도메인 코드 길이 — 원문 값 꼴)로
  const now = await area.inputValue();
  const len = now.split('\n')[0]!.split(':')[0]!.trim().length;
  await area.fill(`${now}\n${'9'.repeat(len)} : 시험보완`);
  await expect(dlg.getByText('검사 통과 — 새 판 반영에 담을 수 있습니다')).toBeVisible();
  await dlg.getByRole('button', { name: '새 판 반영에 담기' }).click();
  await expect(cells(row(sup.id)).nth(3).locator('.badge.b-info')).toHaveText('보완 담음');
  await expect(cells(row(samples[1]!.id)).nth(3)).not.toContainText('보완 담음');
});

test('[BH-std-common-008] 결과 줄 — 조건 없으면 ‘행정표준코드 n종 · 원문 일부 m종 · 연결 용어 k건’ · 낭독기 건수', async () => {
  await gotoIdle(page, '/std-common');
  await expect(rows()).toHaveCount(codes.length);
  const linked = (await rows().evaluateAll((trs) => trs.map((tr) => Number(tr.querySelectorAll('td')[6]!.textContent!.replace(/,/g, ''))))).reduce((a, b) => a + b, 0);
  const partial = codes.filter((x) => x.partial).length;
  await expect(lh()).toHaveText(`행정표준코드 ${fmt(codes.length)}종 · 원문 일부 ${fmt(partial)}종 · 연결 용어 ${fmt(linked)}건`);
  await expect(page.locator('[role="status"]').filter({ hasText: /종$/ })).toHaveText(`${fmt(codes.length)}종`);
  await expect(lh().getByRole('button', { name: '모두 지우기' })).toHaveCount(0);
});

test('[BH-std-common-006] 소관기관 — ‘소관기관 전체’ · ‘{기관} · {건수}’ · 끝에 ‘(소관기관 표기 없음)’, 고른 기관 코드만', async () => {
  await gotoIdle(page, '/std-common');
  const m = byOrg();
  const none = codes.filter((x) => !x.org).length;
  const opts = await orgSel().locator('option').allTextContents();
  expect(opts[0]).toBe('소관기관 전체');
  // 목업 std-common.html 235 ~ 236줄 — 표기 없음('' · '-')은 맨 끝 ‘(소관기관 표기 없음) · n’. 제품은 시드의 '-'를 기관 이름처럼 다룬다(G6S6 보고 — 제품 결함, soft)
  expect.soft(opts.at(-1), '맨 끝 = 표기 없음').toBe(`${NONE} · ${fmt(none)}`);
  expect.soft(opts.slice(1).sort(), '기관별 · 표기 없음 선택지').toEqual([...[...m].map(([o, n]) => `${o} · ${fmt(n)}`), `${NONE} · ${fmt(none)}`].sort());
  for (const [o, n] of m) expect(opts, `기관 ${o}`).toContain(`${o} · ${fmt(n)}`);
  // 가장 많은 기관을 고른다
  const [top, n] = [...m].sort((a, b) => b[1] - a[1])[0]!;
  await orgSel().selectOption({ label: `${top} · ${fmt(n)}` });
  await expect(rows()).toHaveCount(n);
  expect((await ids()).sort()).toEqual(codes.filter((x) => x.org === top).map((x) => x.id).sort());
  await expect(page).toHaveURL((u) => u.searchParams.get('org') === top);
  // 표기 없음 — 선택지가 있을 때만 고를 수 있다(없으면 위 soft 단언이 실패로 남는다)
  if (opts.includes(`${NONE} · ${fmt(none)}`)) {
    await orgSel().selectOption({ label: `${NONE} · ${fmt(none)}` });
    await expect(rows()).toHaveCount(none);
    for (const id of await ids()) await expect.soft(cells(row(id)).nth(4).locator('.faint'), '목업 243줄 — 흐린 ‘—’').toHaveText('—');
  }
});

test('[BH-std-common-007] 원문 칩 — 전체 · 원문 일부 n · 원문 전체 n, 누르면 그 코드만', async () => {
  await gotoIdle(page, '/std-common');
  const partial = codes.filter((x) => x.partial);
  const full = codes.filter((x) => !x.partial);
  await expect(page.getByRole('group', { name: '원문 코드값' })).toHaveText(`전체원문 일부 ${fmt(partial.length)}원문 전체 ${fmt(full.length)}`);
  await partChip(/^원문 일부/).click();
  await expect(partChip(/^원문 일부/)).toHaveAttribute('aria-pressed', 'true');
  await expect(rows()).toHaveCount(partial.length);
  expect((await ids()).sort()).toEqual(partial.map((x) => x.id).sort());
  await partChip(/^원문 전체/).click();
  await expect(rows()).toHaveCount(full.length);
  expect((await ids()).sort()).toEqual(full.map((x) => x.id).sort());
  await expect(page.locator('#rows .badge.b-warning')).toHaveCount(0);
  await partChip(/^전체$/).click();
  await expect(rows()).toHaveCount(codes.length);
});

test('[BH-std-common-005] 검색 — 코드명 · 영문 · 소관기관을 칸별로(초성 · 여러 단어 · 띄어쓰기 무시) 찾아 바로 바뀜', async () => {
  await gotoIdle(page, '/std-common');
  const x = codes.find((c) => c.name.length >= 2 && c.org)!;
  const chosung = [...x.name].map((ch) => {
    const k = ch.charCodeAt(0) - 0xac00;
    return k >= 0 && k < 11172 ? 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(k / 588)] : ch;
  }).join('');
  const spaced = [...x.name].join(' ');
  for (const q of [x.name, chosung, spaced, x.abbr]) {
    await search().fill(q);
    // 입력이 바로 목록을 거른다(서버 질의 — 응답을 기다린다)
    await expect.poll(async () => (await ids()).length, { message: `검색 ‘${q}’ — 거른 결과` }).toBeLessThan(codes.length);
    await expect(row(x.id), `검색 ‘${q}’`).toBeVisible();
  }
  // 소관기관 칸으로도 찾는다 — 그 기관 코드가 모두 나온다
  await search().fill(x.org);
  for (const c of codes.filter((y) => y.org === x.org)) await expect(row(c.id), `소관기관 ‘${x.org}’ 검색 — ${c.name}`).toBeVisible();
  // 바로 바뀜 — 맞는 것이 없으면 빈 안내
  await search().fill('없는코드이름가나다라');
  await expect(rows()).toHaveCount(0);
  await expect(page.locator('#rows')).toContainText('필터에 맞는 행정표준코드가 없습니다');
});

test('[BH-std-common-008] 조건이 있으면 ‘n종 중 m종’ + 조건 칩 · [모두 지우기], 칩 ×는 다음 칩(없으면 검색칸)으로 포커스', async () => {
  await gotoIdle(page, '/std-common');
  // 원문 일부 코드가 있는 가장 큰 기관
  const [org, n] = [...byOrg()].sort((a, b) => b[1] - a[1]).find(([o]) => codes.some((x) => x.org === o && x.partial))!;
  const both = codes.filter((x) => x.org === org && x.partial).length;
  await orgSel().selectOption({ label: `${org} · ${fmt(n)}` });
  await partChip(/^원문 일부/).click();
  await expect(rows()).toHaveCount(both);
  await expect(lh().locator('b').first()).toContainText(`${fmt(codes.length)}종 중 ${fmt(both)}종`);
  await expect(lh().getByRole('button', { name: `소관기관: ${org} 필터 지우기` })).toBeVisible();
  await expect(lh().getByRole('button', { name: '원문 일부 필터 지우기' })).toBeVisible();
  await expect(lh().getByRole('button', { name: '모두 지우기' })).toBeVisible();
  await expect(page.locator('[role="status"]').filter({ hasText: /종$/ })).toHaveText(`${fmt(both)}종`);
  // 칩 × — 다음 칩으로 포커스
  await lh().getByRole('button', { name: `소관기관: ${org} 필터 지우기` }).click();
  await expect(lh().getByRole('button', { name: '원문 일부 필터 지우기' })).toBeFocused();
  await expect(orgSel()).toHaveValue('');
  // 마지막 칩 × — 검색칸으로
  await lh().getByRole('button', { name: '원문 일부 필터 지우기' }).click();
  await expect(search()).toBeFocused();
  await expect(rows()).toHaveCount(codes.length);
  // [모두 지우기] — 모든 조건을 지우고 검색칸으로
  await search().fill(codes[0]!.name);
  await partChip(/^원문 전체/).click();
  await lh().getByRole('button', { name: '모두 지우기' }).click();
  await expect(search()).toHaveValue('');
  await expect(search()).toBeFocused();
  await expect(rows()).toHaveCount(codes.length);
  await expect(lh()).toHaveText(new RegExp(`^행정표준코드 ${fmt(codes.length)}종 · `));
});

/*
 * BH-std-common-034 — 목업은 원본 파일을 읽지 않고 고정 예시 차이를 쓰며 ‘목업: 예시 차이로 보여 줍니다’(std-common.html 117줄)를 보인다.
 * 행의 note대로 구현은 실제 원본을 읽어 실제 차이를 만든다 — 고른 파일의 이름 · 판 표기 · 그 파일에만 있는 새 단어가 비교에 나오고, 목업 안내는 없다.
 * 원본 = 시드 공통표준(2025.11)에 새 단어 하나를 더한 2026.05 판(e2e/fixtures/common-book.ts — std-common-new.spec과 같은 꼴). worker가 읽기 · 비교를 한다.
 */
test('[BH-std-common-034] 1 원본 올리기 — 고른 원본 파일을 실제로 읽어 그 파일의 차이로 비교(목업의 고정 예시 · ‘목업: 예시 차이로 보여 줍니다’ 없음)', async () => {
  test.setTimeout(300_000);
  const worker = await startImportWorker();
  try {
    const r = seedRows();
    const word = `이삼사${Date.now().toString(36).slice(-3)}`;
    r.word.push(wordRow('9차(2026-05)', word, 'ZQGSX'));
    const file = '공공데이터 공통표준(2026.05월).xlsx';
    await gotoIdle(page, '/std-common?tab=new');
    await page.locator('#nv-file').setInputFiles({ name: file, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await bookXlsx(r) });
    await expect(page.locator('#st2-sub')).toContainText('차이', { timeout: 120_000 });
    await expect(page.locator('#fname')).toHaveText(file);
    await expect(page.locator('#st2-sub')).toContainText('8차(2025.11) → 9차(2026.05)');
    // 그 파일에만 있는 단어가 신규로 나온다 — 예시가 아니라 올린 파일의 내용
    await expect(page.locator('.diff-tbl tbody tr[data-key]').filter({ hasText: word }).first()).toContainText('신규');
    await expect(page.locator('#st2-sum')).toContainText('신규 단어 1');
    await expect(page.getByText('목업: 예시 차이로 보여 줍니다')).toHaveCount(0);
  } finally {
    stopImportWorker(worker);
  }
});
