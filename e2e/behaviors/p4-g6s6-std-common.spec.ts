// T-P4-G6S6 — 공통표준 › 행정표준코드 목록 E2E(BH-std-common-004 ~ 008 — 단위 시험만 있던 행) + 새 판 원본 읽기 · 신청 → ‘신청 중’(F-1284 · P4 G6 1회차).
// T-P4-G6S9 — 리뷰 TP4G6S6-02 ~ 05 · 07: 도메인 · 코드값 수 정확히 · 신청 중, 검색마다 응답 뒤 기대 행 ID(목업 listMatch), 시드 합계 · 검색 칩, 034(exempt) 태그 정리, worker 종료 대기.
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
import { startImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';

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
  /** 도메인 이름(없으면 '') */
  dom: string;
  /** 연결 용어(사용 중) 이름 · 약어 */
  terms: Array<{ name: string; abbr: string }>;
}
let codes: Code[] = [];
const NONE = '(소관기관 표기 없음)';
const fmt = (n: number) => n.toLocaleString('ko-KR');

test.beforeAll('시드의 공통 행정표준코드(SELECT만)', async () => {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const r = await c.query<Code>(
      `select c.id, c.name, c.abbr, case when btrim(c.org_name) in ('', '-') then '' else c.org_name end as org, c.partial, c.enact_round as round, (select count(*) from dict.code_values v where v.code_id = c.id)::int as values,
              coalesce((select d.name from dict.domains d where d.id = c.domain_id), '') as dom,
              coalesce((select json_agg(json_build_object('name', t.name, 'abbr', t.abbr) order by t.id) from dict.terms t where t.code_id = c.id and t.status = 'active'), '[]'::json) as terms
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
/** 연결 용어 수 합계 — 시드에서(화면 값으로 계산하지 않는다, TP4G6S6-04) */
const linkedTotal = () => codes.reduce((s, x) => s + x.terms.length, 0);

/* 목업 assets/app.js 3947 ~ 3958줄 listMatch(q, fields, 'name') 그대로 — 기대 행을 화면과 따로 계산한다(std-common.html 231줄 codeHit 칸 = 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어) */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const choOf = (s: string) => [...s].map((ch) => {
  const k = ch.charCodeAt(0) - 0xac00;
  return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : ch;
}).join('');
const normQ = (s: string | null | undefined) => String(s ?? '').normalize('NFC').replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/　/g, ' ').toLowerCase().trim();
function listMatch(q: string, fields: ReadonlyArray<string | null | undefined>): boolean {
  const words = normQ(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const fs = fields.map(normQ), fsNs = fs.map((f) => f.replace(/\s+/g, ''));
  const one = (w: string) => {
    if (/^[ㄱ-ㅎ]+$/.test(w)) return fs.some((f) => choOf(f).includes(w));
    if (words.length === 1 && w.length <= 2) return fs.slice(0, 2).some((f) => f.startsWith(w));
    return fs.some((f, i) => f.includes(w) || fsNs[i]!.includes(w));
  };
  if (words.length > 1 && one(words.join(''))) return true;
  return words.every(one);
}
const codeHit = (q: string) => (c: Code) => listMatch(q, [c.name, c.abbr, c.org, ...c.terms.flatMap((t) => [t.name, t.abbr])]);
/** 검색칸에 쓰고 그 검색어의 응답이 끝난 뒤 화면 행 ID가 기대와 정확히 같은지 */
async function searchExpect(q: string, want: readonly Code[]): Promise<void> {
  const done = page.waitForResponse((r) => r.url().includes('/api/v1/dictionary/search') && (new URL(r.url()).searchParams.get('q') ?? '') === q.trim() && r.request().method() === 'GET', { timeout: 30_000 });
  await search().fill(q);
  expect((await done).status(), `검색 ‘${q}’ 응답`).toBe(200);
  expect(want.length, `검색 ‘${q}’ — 기대 행이 있어야 뜻이 있다`).toBeGreaterThan(0);
  await expect.poll(async () => (await ids()).sort(), { message: `검색 ‘${q}’ — 행 ID` }).toEqual(want.map((x) => x.id).sort());
}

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
    // 목업 240줄 — 도메인 칸 = 실제 도메인 이름
    await expect(td.nth(2)).toHaveText(x.dom);
    // 목업 241줄 — 코드값 수(정확히) + 원문 일부 배지
    await expect(td.nth(3)).toHaveText(x.partial ? `${fmt(x.values)} 원문 일부` : fmt(x.values));
    if (x.partial) await expect(td.nth(3).locator('.badge.b-warning')).toHaveText('원문 일부');
    else await expect(td.nth(3).locator('.badge')).toHaveCount(0);
    // 목업 243줄 — 소관기관이 없거나 '-'면 흐린 ‘—’(T-P4-G6S9에서 제품 고침)
    if (x.org) await expect(td.nth(4)).toHaveText(x.org);
    else await expect(td.nth(4).locator('.faint')).toHaveText('—');
    await expect(td.nth(5)).toHaveText(x.round || '—');
    // 연결 용어 수 = 시드의 사용 중 연결 용어 수
    await expect(td.nth(6)).toHaveText(fmt(x.terms.length));
  }
  // 신청 중 — 시드에는 진행 중 공통표준 신청이 없다(신청 중 행은 아래 ‘공통표준 새 판 신청’ 시험이 만든 뒤 본다)
  await expect(page.locator('#rows').getByText('신청 중', { exact: true })).toHaveCount(0);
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
  await expect(cells(row(sup.id)).nth(3)).toHaveText(`${fmt(sup.values)} 원문 일부 보완 담음`);
  await expect(cells(row(samples[1]!.id)).nth(3)).not.toContainText('보완 담음');
});

test('[BH-std-common-008] 결과 줄 — 조건 없으면 ‘행정표준코드 n종 · 원문 일부 m종 · 연결 용어 k건’ · 낭독기 건수', async () => {
  await gotoIdle(page, '/std-common');
  await expect(rows()).toHaveCount(codes.length);
  // 합계는 시드에서(화면의 연결 용어 칸으로 계산하면 같은 오류를 통과시킨다 — TP4G6S6-04)
  const partial = codes.filter((x) => x.partial).length;
  await expect(lh()).toHaveText(`행정표준코드 ${fmt(codes.length)}종 · 원문 일부 ${fmt(partial)}종 · 연결 용어 ${fmt(linkedTotal())}건`);
  await expect(page.locator('[role="status"]').filter({ hasText: /종$/ })).toHaveText(`${fmt(codes.length)}종`);
  await expect(lh().getByRole('button', { name: '모두 지우기' })).toHaveCount(0);
});

test('[BH-std-common-006] 소관기관 — ‘소관기관 전체’ · ‘{기관} · {건수}’ · 끝에 ‘(소관기관 표기 없음)’, 고른 기관 코드만', async () => {
  await gotoIdle(page, '/std-common');
  const m = byOrg();
  const none = codes.filter((x) => !x.org).length;
  const opts = await orgSel().locator('option').allTextContents();
  expect(opts[0]).toBe('소관기관 전체');
  // 목업 std-common.html 235 ~ 236줄 — 표기 없음('' · '-')은 맨 끝 ‘(소관기관 표기 없음) · n’(T-P4-G6S9에서 제품 고침)
  expect(opts.at(-1), '맨 끝 = 표기 없음').toBe(`${NONE} · ${fmt(none)}`);
  expect(opts.slice(1).sort(), '기관별 · 표기 없음 선택지').toEqual([...[...m].map(([o, n]) => `${o} · ${fmt(n)}`), `${NONE} · ${fmt(none)}`].sort());
  for (const [o, n] of m) expect(opts, `기관 ${o}`).toContain(`${o} · ${fmt(n)}`);
  // 가장 많은 기관을 고른다
  const [top, n] = [...m].sort((a, b) => b[1] - a[1])[0]!;
  await orgSel().selectOption({ label: `${top} · ${fmt(n)}` });
  await expect(rows()).toHaveCount(n);
  expect((await ids()).sort()).toEqual(codes.filter((x) => x.org === top).map((x) => x.id).sort());
  await expect(page).toHaveURL((u) => u.searchParams.get('org') === top);
  // 표기 없음 — 그 코드만, 소관기관 칸은 흐린 ‘—’(목업 243줄) · 조건 칩 ‘소관기관: 표기 없음’(245줄)
  await orgSel().selectOption({ label: `${NONE} · ${fmt(none)}` });
  await expect(rows()).toHaveCount(none);
  expect((await ids()).sort()).toEqual(codes.filter((x) => !x.org).map((x) => x.id).sort());
  for (const id of await ids()) await expect(cells(row(id)).nth(4).locator('.faint'), '목업 243줄 — 흐린 ‘—’').toHaveText('—');
  await expect(lh().getByRole('button', { name: '소관기관: 표기 없음 필터 지우기' })).toBeVisible();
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
  const x = codes.find((c) => c.name.length >= 3 && c.org.length >= 3)!;
  const chosung = [...x.name].map((ch) => {
    const k = ch.charCodeAt(0) - 0xac00;
    return k >= 0 && k < 11172 ? 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(k / 588)] : ch;
  }).join('');
  const spaced = [...x.name].join(' ');
  // 연결 용어가 있는 코드 — 용어 이름 · 약어로도 찾는다(목업 231줄 codeHit)
  const t = codes.find((c) => c.terms.some((y) => y.name.length >= 3 && y.abbr.length >= 3))!;
  expect(t, '시드에 연결 용어가 있는 공통 코드').toBeTruthy();
  const term = t.terms.find((y) => y.name.length >= 3 && y.abbr.length >= 3)!;
  // 여러 단어 — 코드명 앞 글자와 소관기관(서로 다른 칸 — 단어마다 한 칸 안에서, 모든 단어 AND)
  const multi = `${x.name.slice(0, 2)} ${x.org}`;
  // 입력마다 그 검색어 응답이 끝난 뒤 화면 행 ID = 목업 규칙으로 따로 계산한 기대 행(앞 검색 결과가 남아 있으면 실패)
  for (const q of [x.name, chosung, spaced, x.abbr, x.org, term.name, term.abbr, multi]) await searchExpect(q, codes.filter(codeHit(q)));
  // 바로 바뀜 — 맞는 것이 없으면 빈 안내
  const none = '없는코드이름가나다라';
  const done = page.waitForResponse((r) => r.url().includes('/api/v1/dictionary/search') && new URL(r.url()).searchParams.get('q') === none);
  await search().fill(none);
  await done;
  await expect(rows()).toHaveCount(0);
  await expect(page.locator('#rows')).toContainText('필터에 맞는 행정표준코드가 없습니다');
});

test('[BH-std-common-008] 조건이 있으면 ‘n종 중 m종’ + 조건 칩 · [모두 지우기], 칩 ×는 다음 칩(없으면 검색칸)으로 포커스', async () => {
  await gotoIdle(page, '/std-common');
  // 원문 일부 코드가 있는 가장 큰 기관
  const [org, n] = [...byOrg()].sort((a, b) => b[1] - a[1]).find(([o]) => codes.some((x) => x.org === o && x.partial && x.name.length >= 3))!;
  const both = codes.filter((x) => x.org === org && x.partial).length;
  await orgSel().selectOption({ label: `${org} · ${fmt(n)}` });
  await partChip(/^원문 일부/).click();
  await expect(rows()).toHaveCount(both);
  await expect(lh().locator('b').first()).toContainText(`${fmt(codes.length)}종 중 ${fmt(both)}종`);
  await expect(lh().getByRole('button', { name: `소관기관: ${org} 필터 지우기` })).toBeVisible();
  await expect(lh().getByRole('button', { name: '원문 일부 필터 지우기' })).toBeVisible();
  await expect(lh().getByRole('button', { name: '모두 지우기' })).toBeVisible();
  await expect(page.locator('[role="status"]').filter({ hasText: /종$/ })).toHaveText(`${fmt(both)}종`);
  // 검색 조건 칩(목업 245줄 — 순서 검색 · 소관기관 · 원문) — 검색어를 더하면 ‘검색: {q}’ 칩, 건수는 세 조건 모두
  const pick = codes.find((x) => x.org === org && x.partial && x.name.length >= 3)!;
  const q = pick.name;
  const three = codes.filter((x) => x.org === org && x.partial && codeHit(q)(x));
  await searchExpect(q, three);
  await expect(lh().locator('b').first()).toHaveText(`${fmt(codes.length)}종 중 ${fmt(three.length)}종`);
  await expect(lh().locator('.fchip')).toHaveText([`검색: ${q}`, `소관기관: ${org}`, '원문 일부']);
  // 검색 칩 × — 검색어가 지워지고 다음 칩(소관기관)으로 포커스, 두 조건 건수로 돌아감
  await lh().getByRole('button', { name: `검색: ${q} 필터 지우기` }).click();
  await expect(search()).toHaveValue('');
  await expect(lh().getByRole('button', { name: `검색: ${q} 필터 지우기` })).toHaveCount(0);
  await expect(lh().getByRole('button', { name: `소관기관: ${org} 필터 지우기` })).toBeFocused();
  await expect(rows()).toHaveCount(both);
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
 * 실제 원본 읽기 · 공통표준 새 판 신청 → 목록 ‘신청 중’(BH-std-common-004 목업 240줄 c.pending — tag('run', '신청 중')).
 * BH-std-common-034(원본을 고를 때 고정 예시 차이 · ‘목업: 예시 차이로 보여 줍니다’)는 추적표(docs/impl/trace/behaviors/std-common.json 475줄)에서
 * verify exempt(목업 전용 데모)다 — 그 행 태그를 붙이지 않는다(TP4G6S6-05). 실제 파일을 읽어 그 파일의 차이로 비교하는 것은 제품 시험으로 여기 둔다.
 * 공통 코드는 일반 바구니로 바꿀 수 없어(dict.commonLock) ‘신청 중’ 자료는 코드값 보완을 담은 새 판 신청으로만 만든다 — 화면 · API로만(DB 쓰기 없음).
 * 원본 = 시드 공통표준(2025.11)에 새 단어 하나를 더한 2026.05 판(e2e/fixtures/common-book.ts — std-common-new.spec과 같은 꼴). worker가 읽기 · 비교를 한다.
 */
test('[BH-std-common-004] 신청 중 — 코드값 보완을 담아 새 판을 신청하면(올린 원본을 실제로 읽어 비교 — 목업 고정 예시 없음) 그 코드 행에 ‘신청 중’, 다른 행에는 없음', async () => {
  test.setTimeout(300_000);
  const worker = await startImportWorker();
  try {
    // ① 행정표준코드 탭에서 원문 일부 코드에 코드값 보완 담기
    const sup = codes.find((x) => x.partial && x.org)!;
    await gotoIdle(page, `/std-common?sel=${encodeURIComponent(sup.id)}`);
    await page.getByRole('complementary', { name: '행정표준코드 상세' }).getByRole('button', { name: /코드값 보완 담기/ }).click();
    const dlg = page.getByRole('dialog', { name: `코드값 보완 — ${sup.name}` });
    const area = dlg.getByRole('textbox');
    const now = await area.inputValue();
    const len = now.split('\n')[0]!.split(':')[0]!.trim().length;
    await area.fill(`${now}\n${'9'.repeat(len)} : 시험보완`);
    await expect(dlg.getByText('검사 통과 — 새 판 반영에 담을 수 있습니다')).toBeVisible();
    await dlg.getByRole('button', { name: '새 판 반영에 담기' }).click();
    await expect(cells(row(sup.id)).nth(3).locator('.badge.b-info')).toHaveText('보완 담음');
    await page.getByRole('complementary', { name: '행정표준코드 상세' }).getByRole('button', { name: '새 판 반영 보기' }).click();

    // ② 새 판 원본 올리기 — 고른 파일을 실제로 읽어 그 파일의 차이(목업 안내 없음)
    const r = seedRows();
    const word = `이삼사${Date.now().toString(36).slice(-3)}`;
    r.word.push(wordRow('9차(2026-05)', word, 'ZQGSX'));
    const file = '공공데이터 공통표준(2026.05월).xlsx';
    await page.locator('#nv-file').setInputFiles({ name: file, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: await bookXlsx(r) });
    await expect(page.locator('#st2-sub')).toContainText('차이', { timeout: 120_000 });
    await expect(page.locator('#fname')).toHaveText(file);
    await expect(page.locator('#st2-sub')).toContainText('8차(2025.11) → 9차(2026.05)');
    await expect(page.locator('.diff-tbl tbody tr[data-key]').filter({ hasText: word }).first()).toContainText('신규');
    await expect(page.locator('#st2-sum')).toContainText('신규 단어 1');
    await expect(page.getByText('목업: 예시 차이로 보여 줍니다')).toHaveCount(0);
    // 보완이 비교에 함께 들어갔다
    await expect(page.locator('.diff-tbl tbody tr[data-key]').filter({ hasText: sup.name }).first()).toContainText('원본 보완');

    // ③ 신청 — 결재함으로 간다
    await page.locator('#nv-reason').fill('G6S9 신청 중 시험');
    await page.getByRole('button', { name: '신청하기', exact: true }).click();
    await page.waitForURL(/\/approvals\?/, { timeout: 120_000 });
    const docId = new URL(page.url()).searchParams.get('doc')!;
    expect(docId, '신청 문서 번호').toBeTruthy();
    // 이 신청에 든 공통 코드 항목(보완한 코드 + 새 판 비교에서 바뀐 코드) — 신청 문서에서 읽는다
    const doc = await page.request.get(`/api/v1/approvals/${encodeURIComponent(docId)}`);
    expect(doc.status(), `신청 문서 ${docId}`).toBe(200);
    const items = ((await doc.json()) as { items: Array<{ kind: string; itemId: string | null }> }).items;
    const inDoc = [...new Set(items.filter((i) => i.kind === 'code' && i.itemId).map((i) => i.itemId!))].filter((id) => codes.some((c) => c.id === id)).sort();
    expect(inDoc, '보완한 코드가 신청에 들었다').toContain(sup.id);

    // ④ 목록 — 그 신청에 든 코드 행만 ‘신청 중’(목업 240줄), 다른 행에는 없음
    await gotoIdle(page, '/std-common');
    await expect(rows()).toHaveCount(codes.length);
    await expect(cells(row(sup.id)).nth(0)).toHaveText(`${sup.name} 신청 중`);
    const pending = await rows().evaluateAll((trs) => trs.filter((tr) => [...tr.querySelectorAll('td:first-child .badge')].some((b) => b.textContent === '신청 중')).map((tr) => tr.getAttribute('data-id')!));
    expect(pending.sort(), '‘신청 중’ 행 = 신청에 든 코드').toEqual(inDoc);
  } finally {
    // 다음 파일의 DB 되돌리기 전에 worker가 정말 끝났는지 기다린다(TP4G6S6-07)
    await stopImportWorkerAndWait(worker);
  }
});
