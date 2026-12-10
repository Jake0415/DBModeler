// 표준 사전 검색 규칙 · 상세 · 공통표준 보기 E2E(T-P2-104) — SC-10 통합 검색 · PN-11 항목 상세 · SC-18 공통표준 · 행정표준코드.
// 기대: docs/ux/mockups/dictionary.html(검색 칸 66 · 도움말 68 · 결과 표 94 ~ 96 · 일치 match1 · match 251 ~ 268 · 순위 list 282 ~ 295 · draw 298 ~ 325 ·
//   주소 340 ~ 344 · 상세 detail 374 ~) · std-common.html(탭 75 ~ 78 · drawHead 208 · drawCodes 220 · codePanel 241 · drawHist 458) +
//   docs/impl/trace/behaviors/{dictionary,std-common}.json 문장 + 목록 표준 docs/ux/22-list-standard.md L-2 · L-6 · L-7 + 출발점 docs/impl/specs/T-P2-104-cases.md.
//   상수는 @neodb/domain(SEARCH_COUNT_CAP · SEARCH_WORDS_MAX · searchCapMessage) — 사양 숫자를 시험에 다시 적지 않는다.
// - 시드는 기관 사전이 0건(설치 직후)이다 — 빈 사전(BH-dictionary-211)은 시드 그대로 본다(목업 데모 장치 ?empty=1은 쓰지 않음).
//   기관 항목이 필요한 묶음은 표지 행(e2e/fixtures/dict-data.ts — id E2E104-…)을 넣고 끝에 지운다. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서
//   다시 만든다(resetScenarioBeforeAll — 끝에 지문 비교, 실행 끝 globalTeardown이 한 번 더).
// - 계약에 없는 칸 · 필터(F-305 · F-307 · 원문 허용값)와 다른 작업 몫(신청 · 바구니 · 공표 — T-P2-204 등, 새 판 반영 — P3)은 시험을 두지 않는다(보고 ‘못 덮은 BH’).
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme 없음).
import { expect, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { SEARCH_COUNT_CAP, SEARCH_WORDS_MAX, searchCapMessage } from '../../packages/domain/src/dict';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { ORG_ITEMS, chosung, insertCommonCodes, insertOrgItems, removeMarked, testPassword } from '../fixtures/dict-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

// 비밀번호 입력 과정이 첨부에 남지 않게(screens-p1 과 같은 설정)
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

resetScenarioBeforeAll();

type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}

async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    return (await c.query<T>(text, values)).rows;
  } finally {
    await c.end();
  }
}
const fmt = (n: number) => n.toLocaleString('en-US');
/** 종류별 건수(출처 무관) — 칩 건수 · 전체 건수의 기대 */
async function kindCounts(src?: 'common' | 'org', searchable = false) {
  // searchable = 검색 · 목록 건수 — 원본 폐기(공통표준 원문에서 폐기 = 공통 항목의 retired)는 기본 검색에서 빠진다(목업 fdisc 기본 끔 · 결과 줄 ‘원본 폐기 · V0 삭제 보관 제외’, T-P3-008 · 009). 판 건수(공통표준 카드 · 적재 이력 · 빈 사전 안내)는 원문 전체
  const vis = searchable ? `not (src = 'common' and status = 'retired')` : '';
  const w = [src ? `src = '${src}'` : '', vis].filter(Boolean).join(' and ').replace(/^(.)/, ' where $1');
  const r = await sql<Record<string, number>>(
    `select (select count(*) from dict.words${w})::int word, (select count(*) from dict.terms${w})::int term, (select count(*) from dict.domains${w})::int domain,
       (select count(*) from dict.codes${w})::int code, (select count(*) from dict.entity_terms${w})::int et`,
  );
  const k = r[0]!;
  return { ...k, all: k.word! + k.term! + k.domain! + k.code! + k.et! } as { word: number; term: number; domain: number; code: number; et: number; all: number };
}

const main = (page: Page) => page.locator('main');
const searchBox = (page: Page) => main(page).getByRole('textbox', { name: '사전 검색' });
// 결과 행만(data-id가 있는 행 — 표 끝 이어 받기 감시 행 · 빈 결과 행 · 가상화 여유 칸 제외)
const bodyRows = (page: Page) => main(page).locator('table').first().locator('tbody tr[data-id]');
/** 결과 표 열 칸 선택자 — 순번 대신 머리글 이름으로 찾는다(dict.request가 있으면 맨 앞에 체크 칸 열이 붙는다 — T-P2-204) */
async function col(page: Page, header: string): Promise<string> {
  const heads = (await main(page).locator('table').first().locator('thead th').allInnerTexts()).map((h) => h.trim());
  const i = heads.indexOf(header);
  if (i < 0) throw new Error(`결과 표에 ‘${header}’ 열이 없다: ${heads.join(' | ')}`);
  return `td:nth-child(${i + 1})`;
}
const detail = (page: Page) => page.getByRole('complementary', { name: '항목 상세' });
const isSearch = (q?: string) => (r: { url(): string }) => {
  const u = new URL(r.url());
  return u.pathname === '/api/v1/dictionary/search' && (q === undefined || u.searchParams.get('q') === q);
};
/** 결과 표의 이름 칸 글자(그려진 행 — 가상화로 화면 근처 행만 DOM에 있다) */
async function rowNames(page: Page, n = 50): Promise<string[]> {
  return (await bodyRows(page).locator(`${await col(page, '이름')} b`).allInnerTexts()).slice(0, n).map((s) => s.trim());
}
/** 표 끝 행(이어 받기 감시 행)이 보일 때까지 내린다 — 사용자가 목록 끝까지 스크롤한 것과 같다(L-7) */
async function scrollToEnd(_page: Page, table: Locator) {
  await table.locator('tbody tr').last().scrollIntoViewIfNeeded();
}

test.describe('빈 사전 · 검색 규칙(SC-10)', () => {
  test('[SC-10][BH-dictionary-211] tda — 기관 사전 0건(설치 직후): 공통표준만 보이고 안내 띠(판 · 건수 · [엑셀로 초기 적재]) · 결과 줄 ‘기관 사전이 비어 있어 공통표준만 보입니다’', async ({ page, accountAuth }) => {
    const org = await kindCounts('org');
    expect(org.all, '시드 = 기관 사전 0건').toBe(0);
    const common = await kindCounts('common');
    await open(page, accountAuth, 'tda', '/dictionary');
    await expect(main(page).getByRole('heading', { level: 1, name: '표준 사전' })).toBeVisible();
    await expect(main(page).getByText(`기관 사전이 비어 있습니다 — 공통표준 8차(2025.11) 전체 ${fmt(common.all)}건`, { exact: false })).toBeVisible();
    await expect(main(page).getByRole('link', { name: '엑셀로 초기 적재' })).toHaveAttribute('href', /\/excel-import\?mode=init$/);
    await expect(main(page).getByText('기관 사전이 비어 있어 공통표준만 보입니다', { exact: false })).toBeVisible();
    await expect(main(page).getByText(`${fmt((await kindCounts('common', true)).all)}건`, { exact: true }).first()).toBeVisible();
    const src = await bodyRows(page).locator(`${await col(page, '출처')}`).allInnerTexts();
    expect(src.length).toBeGreaterThan(0);
    expect(new Set(src.map((s) => s.trim())), '출처 칸 = 공통뿐').toEqual(new Set(['공통']));
  });

  test('[SC-10][BH-dictionary-001] tda — 머리 배지 ‘공통표준 8차(2025.11)’(기관 제정 차수 칸은 계약 없음 F-305)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    await expect(main(page).getByText('공통표준 8차(2025.11)', { exact: true })).toBeVisible();
  });

  test('[SC-10][BH-dictionary-034] tda — [ⓘ 검색 도움말]은 찾는 칸 · 2글자 앞부분 일치 안내를 알린다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    await expect(searchBox(page)).toHaveAttribute('placeholder', '이름·약어·초성 검색');
    await main(page).getByRole('button', { name: '검색 도움말' }).click();
    await expect(page.getByText('이름 · 영문약어 · 영문명 · 이음동의어 · 금칙어 · 과거 이름 · 초성(ㅅㅊㅁ)으로 찾습니다. 2글자 이하는 앞부분 일치.', { exact: true })).toBeVisible();
  });

  test('[SC-10][BH-dictionary-026][BH-dictionary-023][BH-dictionary-052] tmod — 2글자 ‘고객’: 입력이 멈춘 뒤 한 번 요청, 앞부분 일치 안내 · 이름/약어가 ‘고객’으로 시작 · 주소 q', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    const sent: string[] = [];
    page.on('request', (r) => { if (isSearch()(r)) sent.push(new URL(r.url()).searchParams.get('q') ?? ''); });
    const respP = page.waitForResponse(isSearch('고객'));
    await searchBox(page).pressSequentially('고객', { delay: 40 });
    const resp = await respP;
    const body = (await resp.json()) as { mode: string; total: number };
    expect(body.mode, '2글자 = 앞부분 일치(prefix)').toBe('prefix');
    // 150ms 디바운스(L-2) — 글자마다 요청하지 않는다(‘고’ 요청 없음)
    expect(sent.filter((q) => q === '고'), '조합 중간 글자로 요청하지 않음').toHaveLength(0);
    // 최종 검색어는 한 번만 요청한다(디바운스 뒤 중복 없음) — 응답 뒤 디바운스(150ms)보다 넉넉히 기다려 늦은 요청이 없는지 본다
    await page.waitForTimeout(600);
    expect(sent.filter((q) => q === '고객'), '최종 검색어 요청 = 1번').toHaveLength(1);
    await expect(main(page).getByText('2글자 이하는 앞부분 일치로 찾습니다', { exact: false })).toBeVisible();
    await expect(page).toHaveURL(/[?&]q=%EA%B3%A0%EA%B0%9D(&|$)/);
    await expect(main(page).getByRole('status')).toHaveText(`${fmt(body.total)}건`);
    const rows = await bodyRows(page).evaluateAll((trs) => trs.map((tr) => [tr.children[3]?.querySelector('b')?.textContent ?? '', tr.children[4]?.textContent ?? '']));
    expect(rows.length).toBe(Math.min(body.total, 200));
    for (const [name, abbr] of rows) expect(name.startsWith('고객') || abbr.toUpperCase().startsWith('고객'), `${name}/${abbr}`).toBe(true);
    // 새로 고침해도 같은 검색(주소 q)
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(searchBox(page)).toHaveValue('고객');
  });

  test('[SC-10][BH-dictionary-024] tmod — 3글자: 부분 일치(가운데 글자) · 검색어 강조 mark · 이름이 아닌 칸으로 맞으면 일치 이유(약어 · 영문·설명)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?q=관리번');
    await expect(main(page).getByText('2글자 이하는 앞부분 일치로 찾습니다', { exact: false })).toHaveCount(0);
    const mid = bodyRows(page).filter({ hasText: '건물관리번호' }).first();
    await expect(mid, '가운데에 든 이름도 찾는다(부분 일치)').toBeVisible();
    await expect(mid.locator('mark').first()).toHaveText('관리번');
    // 약어로 맞음
    const cusP = page.waitForResponse(isSearch('CUS'));
    await searchBox(page).fill('CUS');
    await cusP;
    const byAbbr = bodyRows(page).filter({ has: page.locator(`${await col(page, '이름')} b`, { hasText: /^고객$/ }) }).first();
    await expect(byAbbr).toContainText('약어');
    await expect(byAbbr.locator(`${await col(page, '영문약어')} mark`)).toHaveText('CUS');
    // 영문 · 설명으로 맞음(이름 · 약어에 없는 말)
    const descP = page.waitForResponse(isSearch('물건을'));
    await searchBox(page).fill('물건을');
    await descP;
    const first = bodyRows(page).first();
    // 맞은 곳 배지 ‘영문·설명’은 이름 칸 옆(목업 318줄 m.t). ‘영문명·설명’ 열은 영문명(it.eng)만 그린다(T-P3-009 — 목록 영문명) — 설명 글자는 열에 없다
    await expect(first.locator(`${await col(page, '이름')}`)).toContainText('영문·설명');
    const hit = ((await descP.then((r) => r.json())) as { items: Array<{ name: string; description?: string | null }> }).items[0]!;
    await expect(first.locator(`${await col(page, '이름')} b`).first()).toHaveText(hit.name);
  });

  test('[SC-10][BH-dictionary-027] tda — 초성 ‘ㅅㅊㅁ’: 결과 줄 ‘(초성)’, 모든 행의 이름 초성에 ㅅㅊㅁ', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary?q=ㅅㅊㅁ');
    await expect(main(page).getByText('(초성)', { exact: false }).first()).toBeVisible();
    await expect(main(page).getByText('‘ㅅㅊㅁ’ 검색', { exact: false }).first()).toBeVisible();
    const names = await rowNames(page);
    expect(names).toContain('산출물');
    for (const n of names) expect(chosung(n), n).toContain('ㅅㅊㅁ');
  });

  test('[SC-10][BH-dictionary-029][ST-R03] tda — 1,000건이 넘는 3글자 검색: 건수 1,000에서 끊고 ‘1,000건 이상 — 더 입력하세요’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    const respP = page.waitForResponse(isSearch('따위를'));
    await searchBox(page).fill('따위를');
    const body = (await (await respP).json()) as { total: number; totalCapped: boolean; mode: string };
    expect(body).toMatchObject({ mode: 'contains', total: SEARCH_COUNT_CAP, totalCapped: true });
    await expect(main(page).getByText(searchCapMessage(), { exact: false })).toBeVisible();
    await expect(main(page).getByText(`${fmt(SEARCH_COUNT_CAP)}건`, { exact: true }).first()).toBeVisible();
  });

  test(`[SC-10][F-302] tda — 단어 ${SEARCH_WORDS_MAX + 1}개 검색어: ‘앞 ${SEARCH_WORDS_MAX}단어로 찾았습니다’ 안내 + 앞 ${SEARCH_WORDS_MAX}단어로 찾은 결과(설명이 긴 공통 용어 T-C00001)`, async ({ page, accountAuth }) => {
    // 앞 5단어는 T-C00001 설명의 앞부분. 여섯째 단어는 기대 행(T-C00001)에도, 사전 어디에도 없는 말 두 개(TP2104-03)
    // — 서버가 6단어 모두로 찾으면 결과가 0건이 되어 아래 단언이 깨진다.
    const five = '만 3세 이상 소비계층이 통상적으로';
    expect(five.split(' ')).toHaveLength(SEARCH_WORDS_MAX);
    const sixths = ['쿼크양자얽힘', '표본밖낱말'];
    for (const w of sixths) {
      const hit = await sql<{ n: number }>(
        `select ((select count(*) from dict.words where concat_ws(' ', name, abbr, eng, description, array_to_string(synonyms, ' '), array_to_string(forbidden, ' ')) like $1)
           + (select count(*) from dict.terms where concat_ws(' ', name, abbr, eng, description, array_to_string(synonyms, ' '), array_to_string(forbidden, ' ')) like $1))::int n`,
        [`%${w}%`],
      );
      expect(hit[0]!.n, `여섯째 단어 ‘${w}’는 사전에 없다`).toBe(0);
    }
    const tc = await sql<{ d: string }>(`select description d from dict.terms where id = 'T-C00001'`);
    for (const w of sixths) expect(tc[0]!.d, 'T-C00001 설명에 여섯째 단어 없음').not.toContain(w);
    await open(page, accountAuth, 'tda', '/dictionary');
    const ref = (await (await page.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent(five)}`)).json()) as { total: number; items: { id: string }[] };
    expect(ref.items.map((i) => i.id), '앞 5단어 결과에 T-C00001').toContain('T-C00001');
    for (const w of sixths) {
      const six = `${five} ${w}`;
      expect(six.split(' ')).toHaveLength(SEARCH_WORDS_MAX + 1);
      const respP = page.waitForResponse(isSearch(six));
      await searchBox(page).fill(six);
      const got = (await (await respP).json()) as { total: number; items: { id: string }[] };
      expect(got.total, `6단어(여섯째 ‘${w}’) 결과 = 앞 5단어 결과`).toBe(ref.total);
      expect(got.items.map((i) => i.id)).toEqual(ref.items.map((i) => i.id));
    }
    // 문구는 목업에 없다(UX 확인 필요 — 보고) — 지금 문구를 확인만 한다
    await expect(main(page).getByText(`검색어가 ${SEARCH_WORDS_MAX}단어를 넘어 앞 ${SEARCH_WORDS_MAX}단어로 찾았습니다`, { exact: false })).toBeVisible();
    await expect(bodyRows(page).filter({ hasText: '1회섭취참고량명' })).toHaveCount(1);
  });

  test('[SC-10][F-310] tda — 금칙어로만 맞은 표준(직원 ← 종업원)이 맨 위, 설명으로 맞은 행은 그 뒤(목업 match1: 이름 → 약어 → 영문·설명 → 동의어 → 금칙어 차례, 292줄 순위)', async ({ page, accountAuth }) => {
    const fb = await sql<{ id: string; name: string }>(`select id, name from dict.words where '종업원' = any(forbidden)`);
    expect(fb.map((r) => r.name)).toEqual(['직원']);
    await open(page, accountAuth, 'tda', '/dictionary?q=종업원');
    const names = await rowNames(page);
    expect(names[0], '금칙어로 맞은 표준이 맨 위').toBe('직원');
    const byDesc = await sql<{ name: string }>(`select name from dict.words where description like '%종업원%' union all select name from dict.terms where description like '%종업원%'`);
    expect(byDesc.length).toBeGreaterThan(0);
    for (const n of byDesc.map((r) => r.name)) expect(names.indexOf(n), `${n}(설명으로 맞음)은 금칙어 행 뒤`).toBeGreaterThan(0);
    // 설명으로 맞은 행은 금칙어가 아니라 ‘영문·설명’ 이유
    await expect(bodyRows(page).filter({ has: page.locator(`${await col(page, '이름')} b`, { hasText: /^대기업$/ }) })).toContainText('영문·설명');
  });

  test('[SC-10][BH-dictionary-030] tda — 많은 행(L-7): 빈 검색은 끝까지 내리면 cursor로, 검색어는 page로 200건씩 이어 받는다', async ({ page, accountAuth }) => {
    // 받은 건수는 응답 · aria-rowcount로 센다 — 가상화 표라 DOM에는 화면 근처 행(약 40)만 있다(T-P2-103d)
    const firstP = page.waitForResponse((r) => isSearch()(r) && !new URL(r.url()).searchParams.has('cursor') && new URL(r.url()).searchParams.get('limit') === '200');
    await open(page, accountAuth, 'tda', '/dictionary');
    const table = main(page).locator('table').first();
    const firstBody = (await (await firstP).json()) as { items: unknown[]; total: number };
    expect(firstBody.items.length, '첫 쪽 200건').toBe(200);
    await expect(table).toHaveAttribute('aria-rowcount', String(firstBody.total + 1));
    await expect(bodyRows(page).first()).toBeVisible();
    expect(await bodyRows(page).count(), 'DOM에 그린 결과 행 약 40 이하(가상화)').toBeLessThanOrEqual(45);
    const nextP = page.waitForRequest((r) => isSearch()(r) && new URL(r.url()).searchParams.has('cursor'));
    await scrollToEnd(page, table);
    const next = await nextP;
    expect(new URL(next.url()).searchParams.get('q') ?? '', '빈 검색').toBe('');
    const nextBody = (await (await next.response())!.json()) as { items: unknown[] };
    expect(nextBody.items.length, '다음 쪽 200건').toBe(200);
    // 이어 받은 행이 표에 붙는다 — 끝까지 내린 자리에 201번째 이후 행이 그려진다
    const maxIdx = async () => Math.max(...(await bodyRows(page).evaluateAll((trs) => trs.map((t) => Number(t.getAttribute('aria-rowindex'))))));
    await expect.poll(maxIdx, { message: '이어 받은 행이 표에 붙는다' }).toBeGreaterThan(201);
    expect(await bodyRows(page).count(), 'DOM 결과 행 약 40 이하(가상화)').toBeLessThanOrEqual(45);
    // 검색어 — page=2
    const respP = page.waitForResponse(isSearch('따위를'));
    // page=2 요청은 검색 전부터 기다린다 — 새 검색 뒤 스크롤 위치가 남아 첫 쪽 끝이 바로 보이면 내리기 전에 이어 받을 수 있다(조정자에게 보고한 제품 동작)
    const pageP = page.waitForRequest((r) => isSearch('따위를')(r) && new URL(r.url()).searchParams.get('page') === '2');
    await searchBox(page).fill('따위를');
    const resp = await respP;
    // 새 검색 결과 첫 쪽(200건)을 받아 그린 뒤 끝까지 내린다
    expect(((await resp.json()) as { items: unknown[] }).items.length, '검색어 첫 쪽 200건').toBe(200);
    await expect(main(page).getByRole('status')).toContainText(fmt(SEARCH_COUNT_CAP));
    await expect(bodyRows(page).first()).toBeVisible();
    expect(await bodyRows(page).count(), 'DOM 결과 행 약 40 이하(가상화)').toBeLessThanOrEqual(45);
    await scrollToEnd(page, table);
    const p2 = await pageP;
    expect(new URL(p2.url()).searchParams.has('cursor'), '검색어가 있으면 cursor를 쓰지 않음(D-032)').toBe(false);
    expect((await (await p2.response())!.json()).items.length).toBe(200);
  });

  test('[SC-10][BH-dictionary-036] town — 종류 칩: 칩에 종류별 전체 건수, [용어]는 눌림(aria-pressed) · 주소 kind=term · 용어만, [전체]로 돌아감', async ({ page, accountAuth }) => {
    test.fixme(true, 'F-837 제품 결함: 종류 칩 건수가 원본 폐기를 뺀 검색 건수다 — 목업 dictionary.html 299 kc는 필터 전 전체(I = getDict(), 원본 폐기 포함) · BH-036 ‘종류별 전체 건수’, 앱 apps/web/src/pages/dictionary/DictionaryPage.tsx 288 칩 건수 요청에 disc=1이 없어 원본 폐기(공통 retired)가 빠짐(T-P3-038 수정 1 재현: 시드 그대로 /dictionary → 칩 ‘전체 16,639 · 단어 3,282 · 용어 13,171 · 코드 57’, 기대 16,648 · 3,284 · 13,176 · 59)');
    // 칩 = 필터 전 전체 건수(목업 dictionary.html 299 `I.forEach(i => kc[i.k]++)` — 원본 폐기 포함, BH-036 ‘종류별 전체 건수’),
    // 결과 줄 = 검색 조건을 적용한 건수(원본 폐기 기본 숨김 — 목업 286 `(disc || !x.it.disc)`). 두 값이 달라야 이 시험이 둘을 가른다(TP3038-01).
    const k = await kindCounts(undefined, false);
    const s = await kindCounts(undefined, true);
    expect(k.term, '준비: 공통 원본 폐기 용어가 있어 칩(전체) ≠ 결과 줄(검색 조건)').toBeGreaterThan(s.term);
    await open(page, accountAuth, 'town', '/dictionary');
    const chips = main(page).getByRole('group', { name: '종류' });
    for (const [label, n] of [['전체', k.all], ['단어', k.word], ['용어', k.term], ['도메인', k.domain], ['코드', k.code]] as const) {
      await expect(chips.getByRole('button', { name: `${label} ${fmt(n)}`, exact: true })).toBeVisible();
    }
    const term = chips.getByRole('button', { name: `용어 ${fmt(k.term)}`, exact: true });
    await term.click();
    await expect(term).toHaveAttribute('aria-pressed', 'true');
    await expect(term).toBeFocused();
    await expect(page).toHaveURL(/[?&]kind=term(&|$)/);
    await expect(main(page).getByRole('status')).toHaveText(`${fmt(s.term)}건`);
    // 결과를 받은 뒤에도 칩 건수는 그대로(필터 전 전체)
    await expect(chips.getByRole('button', { name: `용어 ${fmt(k.term)}`, exact: true })).toBeVisible();
    const kinds = await bodyRows(page).locator(`${await col(page, '종류')}`).allInnerTexts();
    expect(new Set(kinds.map((s) => s.trim()))).toEqual(new Set(['용어']));
    await chips.getByRole('button', { name: `전체 ${fmt(k.all)}`, exact: true }).click();
    await expect(page).not.toHaveURL(/[?&]kind=/);
    // [전체]로 돌아가면 빈 검색 = 최근 변경(BH-031) — 칩 건수는 여전히 필터 전 전체
    await expect(chips.getByRole('button', { name: `용어 ${fmt(k.term)}`, exact: true })).toBeVisible();
  });

  test('[SC-10][BH-dictionary-051] tda — 맞는 항목이 없으면 안내(L-6) · [모두 지우기]는 검색어를 지우고 전체 사전으로', async ({ page, accountAuth }) => {
    const all = (await kindCounts(undefined, true)).all;
    await open(page, accountAuth, 'tda', '/dictionary?q=zzqqxx');
    await expect(main(page).getByText('‘zzqqxx’에 맞는 표준이 없습니다', { exact: true })).toBeVisible();
    await main(page).locator('tbody').getByRole('button', { name: '모두 지우기' }).click();
    await expect(searchBox(page)).toHaveValue('');
    await expect(main(page).getByRole('status')).toHaveText(`${fmt(all)}건`);
  });

  test('[SC-10][BH-dictionary-049] tda — 맞는 항목이 없으면 ‘‘검색어’에 맞는 표준이 없습니다’ · 안내 · [‘검색어’ 등록 신청] · [모두 지우기](목업 draw 빈 결과)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary?q=zzqqxx');
    const empty = main(page).locator('tbody');
    await expect(empty.getByText('‘zzqqxx’에 맞는 표준이 없습니다', { exact: true })).toBeVisible();
    await expect(empty.getByText('필터를 지우고 다시 찾거나, 없으면 등록 신청하세요.', { exact: true })).toBeVisible();
    await expect(empty.getByRole('button', { name: '모두 지우기' })).toBeVisible();
    await expect(empty.getByRole('button', { name: '‘zzqqxx’ 등록 신청' })).toBeVisible();
  });

  test('[SC-10][BH-dictionary-053] tda — [저장한 검색]: 지금 조건이 없으면 이름 칸 · [저장]이 흐리고 [저장] 풍선 도움말 ‘저장할 조건이 없습니다’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    await main(page).getByRole('button', { name: '저장한 검색' }).click();
    const menu = main(page).getByRole('menu');
    await expect(menu.getByRole('textbox', { name: '저장할 검색 이름' })).toBeDisabled();
    await expect(menu.getByRole('button', { name: '저장', exact: true })).toBeDisabled();
    // 목업 768줄: 흐린 [저장]의 title ‘저장할 조건이 없습니다’
    await expect(menu.getByRole('button', { name: '저장', exact: true })).toHaveAttribute('title', '저장할 조건이 없습니다');
  });

  test('[SC-10][BH-dictionary-053] tda — [저장한 검색] 메뉴는 누르기 전에는 닫혀 있고, 누르면 열리며 바깥을 누르면 닫힌다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    const ssBtn = main(page).getByRole('button', { name: '저장한 검색' });
    const menu = main(page).getByRole('menu');
    await expect(ssBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(menu, '누르기 전 — 메뉴 닫힘').toBeHidden();
    await ssBtn.click();
    await expect(menu).toBeVisible();
    await main(page).getByRole('heading', { level: 1, name: '표준 사전' }).click();
    await expect(menu, '바깥 클릭 — 닫힘').toBeHidden();
  });

  test('[SC-10][BH-dictionary-054][BH-dictionary-055][BH-dictionary-057] tda — 저장한 검색: 이름을 쓰고 저장 · 이름을 눌러 불러오기 · 지우기', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    const ssBtn = main(page).getByRole('button', { name: '저장한 검색' });
    const menu = main(page).getByRole('menu');
    const ssP = page.waitForResponse(isSearch('산출물'));
    await searchBox(page).fill('산출물');
    await ssP;
    await ssBtn.click();
    await menu.getByRole('textbox', { name: '저장할 검색 이름' }).fill('E2E104 산출물');
    await menu.getByRole('button', { name: '저장', exact: true }).click();
    await expect(page.getByText('검색 ‘E2E104 산출물’을 저장했습니다', { exact: false })).toBeVisible();
    await expect(menu.getByText('E2E104 산출물', { exact: false }).first()).toBeVisible();
    await expect(menu.getByText('1개 조건', { exact: false })).toBeVisible();
    // 불러오기 — 조건을 지운 뒤 저장한 이름을 누르면 같은 검색
    await page.goto('/dictionary');
    await page.waitForLoadState('networkidle');
    await ssBtn.click();
    await menu.getByText('E2E104 산출물', { exact: false }).first().click();
    await expect(searchBox(page)).toHaveValue('산출물');
    await expect(page).toHaveURL(/[?&]q=/);
    // 지우기
    await ssBtn.click();
    await menu.getByRole('button', { name: /지우기/ }).first().click();
    await expect(menu.getByText('E2E104 산출물', { exact: false })).toHaveCount(0);
  });
});

test.describe('항목 상세(PN-11)', () => {
  test('[PN-11][BH-dictionary-059][BH-dictionary-078][BH-dictionary-080][BH-dictionary-081][BH-dictionary-084][BH-dictionary-085][BH-dictionary-091][BH-dictionary-092] tmodin — 행 클릭: 머리 · 공통 안내 · 기본 칸 · 탭 4개 건수 · 주소 sel', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmodin', '/dictionary?q=산출물명');
    const row = bodyRows(page).filter({ hasText: '산출물명' }).first();
    await row.click();
    const d = detail(page);
    await expect(d.getByRole('heading', { level: 2, name: '산출물명' })).toBeVisible();
    await expect(page).toHaveURL(/[?&]sel=[^&]*T-C05187/);
    await expect(row).toHaveAttribute('aria-selected', 'true');
    for (const b of ['공통', '용어', '유효']) await expect(d.getByText(b, { exact: true }).first()).toBeVisible();
    await expect(d.getByText('OUTPUT_NM · T-C05187', { exact: false })).toBeVisible();
    await expect(d.getByRole('button', { name: '상세 닫기 — 항목은 그대로' })).toBeVisible();
    await expect(d.getByText('공통 표준 — 조회 전용입니다. 기관에서 바꿀 수 없습니다.', { exact: false })).toBeVisible();
    for (const t of ['영문약어명', '도메인 / 형식', '이음동의어', '금칙어', '설명', '항목 버전', '제정차수', '변경일']) await expect(d.getByRole('term').filter({ hasText: new RegExp(`^${t}$`) })).toHaveCount(1);
    await expect(d.getByRole('definition').filter({ hasText: '(공통 원문)' })).toHaveCount(1);
    await expect(d.getByRole('definition').filter({ hasText: /^명V200$/ })).toHaveCount(1);
    // 탭 4개 — 건수 · 처음은 이력
    const api = (await (await page.request.get('/api/v1/dictionary/term/T-C05187')).json()) as { history: unknown[]; usages: unknown[]; pending: unknown[] };
    const tabs = d.getByRole('tablist', { name: '항목 상세' }).getByRole('tab');
    await expect(tabs).toHaveText([/^이력 \d+$/, /^연관 \d+$/, /^사용처 \d+$/, /^진행 중 신청 \d+$/]);
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.nth(0)).toHaveText(`이력 ${api.history.length}`);
    await expect(tabs.nth(2)).toHaveText(`사용처 ${api.usages.length}`);
    await expect(tabs.nth(3)).toHaveText(`진행 중 신청 ${api.pending.length}`);
    await expect(d.getByRole('tabpanel')).toHaveText('이력이 없습니다.');
    // ← → 로 탭 이동(BH-084)
    await tabs.nth(0).focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    const relN = Number((await tabs.nth(1).innerText()).replace(/\D+/g, ''));
    await expect(d.getByRole('tabpanel').locator('tbody tr')).toHaveCount(relN);
    await tabs.nth(2).click();
    await expect(d.getByRole('tabpanel')).toHaveText('저장된 작업 모델에서 쓰지 않습니다(안 씀).');
    await page.keyboard.press('End');
    await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
    await expect(d.getByRole('tabpanel')).toHaveText('진행 중 신청이 없습니다.');
  });

  test('[PN-11][BH-dictionary-035][BH-dictionary-059] tmodin — 검색칸 ↓는 첫 행으로, 행에서 ↓ · Enter는 그 행 상세를 연다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmodin', '/dictionary?q=산출물');
    await expect(main(page)).toContainText(/↑\s*↓\s*이동\s*Enter\s*열기/);
    await searchBox(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect(bodyRows(page).nth(0)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(bodyRows(page).nth(1)).toBeFocused();
    const name = (await bodyRows(page).nth(1).locator(`${await col(page, '이름')} b`).innerText()).trim();
    await page.keyboard.press('Enter');
    await expect(detail(page).getByRole('heading', { level: 2, name })).toBeVisible();
    await expect(page).toHaveURL(/[?&]sel=/);
    // 검색칸 Enter = 첫 행 상세
    await searchBox(page).focus();
    await page.keyboard.press('Enter');
    const first = (await bodyRows(page).nth(0).locator(`${await col(page, '이름')} b`).innerText()).trim();
    await expect(detail(page).getByRole('heading', { level: 2, name: first })).toBeVisible();
  });

  test('[PN-11][BH-dictionary-087][BH-dictionary-088][BH-dictionary-060] tda — 연관 탭(용어 → 구성 단어 · 도메인), 항목 이름을 누르면 그 항목 상세로 · ?sel 주소로 바로 열기', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary?q=산출물명');
    await bodyRows(page).filter({ hasText: '산출물명' }).first().click();
    const d = detail(page);
    await d.getByRole('tab', { name: /^연관/ }).click();
    const panel = d.getByRole('tabpanel');
    await expect(panel.getByRole('cell', { name: '구성 단어' }).first()).toBeVisible();
    await expect(panel.getByRole('cell', { name: '도메인', exact: true })).toBeVisible();
    await panel.getByRole('link', { name: '산출물', exact: true }).click();
    await expect(d.getByRole('heading', { level: 2, name: '산출물' })).toBeVisible();
    await expect(page).toHaveURL(/[?&]sel=[^&]*W-C1259/);
    // 연관 탭 — 단어 → 그 단어를 쓰는 용어
    await d.getByRole('tab', { name: /^연관/ }).click();
    await expect(panel.getByRole('link', { name: '산출물명', exact: true })).toBeVisible();
    // ?sel= 주소로 바로 열기(목록에 없는 항목이어도)
    await page.goto(`/dictionary?sel=${encodeURIComponent('term/T-C05187')}`);
    await page.waitForLoadState('networkidle');
    await expect(detail(page).getByRole('heading', { level: 2, name: '산출물명' })).toBeVisible();
  });

  test('[PN-11][BH-dictionary-082][BH-dictionary-083] tda — 행정표준코드 상세: 소관기관 · 제정 안내, 연결 용어, [원문 보기], 원문 일부 경고, 코드값 표', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary?q=가족관계&kind=code');
    await bodyRows(page).filter({ hasText: '가족관계' }).first().click();
    const d = detail(page);
    await expect(d.getByRole('heading', { level: 2, name: '가족관계' })).toBeVisible();
    await expect(d.getByText('행정표준코드 · 소관기관 인사혁신처 · 제정 2차(2020-12)', { exact: false })).toBeVisible();
    await expect(d.getByRole('link', { name: '가족관계코드' })).toBeVisible();
    await expect(d.getByRole('link', { name: '원문 보기' })).toHaveAttribute('href', /\/std-common\?code=C-S001$/);
    await expect(d.getByText('공통표준 · 행정표준코드 화면에서 새 판 신청으로 올립니다.', { exact: false })).toBeVisible();
    const vals = await sql<{ n: number }>(`select count(*)::int n from dict.code_values where code_id = 'C-S001'`);
    await expect(d.getByText(/^코드값/).first()).toBeVisible();
    const table = d.locator('table').filter({ has: page.getByRole('columnheader', { name: '값', exact: true }) });
    await expect(table.getByRole('columnheader')).toHaveText(['값', '이름', '순서', '상태']);
    await expect(table.locator('tbody tr')).toHaveCount(vals[0]!.n);
    await expect(table.locator('tbody tr').first()).toHaveText(/001\s*본인\s*1\s*사용/);
    await expect(d.getByText('원문 일부', { exact: true }).first()).toBeVisible();
  });

  test('[PN-11][BH-dictionary-214] tda — 생애 상태는 저장 값 ‘사용’을 ‘유효’로 보여 준다(목록 배지 · 상세 배지)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary?q=산출물명');
    const row = bodyRows(page).filter({ hasText: '산출물명' }).first();
    await expect(row.locator(await col(page, '상태'))).toHaveText('유효');
    await row.click();
    await expect(detail(page).getByText('유효', { exact: true }).first()).toBeVisible();
    await expect(detail(page).getByText('사용', { exact: true })).toHaveCount(0);
  });
});

test.describe('권한(dict.view · dict.request)', () => {
  test('[SC-10] 미로그인 — 검색 · 상세 API는 401 AUTH_REQUIRED, /dictionary 주소는 로그인 화면으로', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL });
    try {
      for (const path of ['/api/v1/dictionary/search?q=산출물', '/api/v1/dictionary/term/T-C05187']) {
        const r = await ctx.request.get(path);
        expect(r.status(), path).toBe(401);
        expect((await r.json()).code, path).toBe('AUTH_REQUIRED');
      }
      const page = await ctx.newPage();
      await page.goto('/dictionary');
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByLabel('ID', { exact: true })).toBeVisible();
    } finally {
      await ctx.close();
    }
  });

  test('[SC-10] 임시 비밀번호(tdatmp) — 같은 API 403 SESSION_PASSWORD_CHANGE_REQUIRED, 화면은 열리지 않고 변경 단계(로그인)로 돌아간다(S-09)', async ({ browser, baseURL, page, accountAuth }) => {
    const ctx = await browser.newContext({ baseURL });
    try {
      expect((await ctx.request.post('/api/v1/auth/login', { data: { id: 'tdatmp', password: testPassword() } })).status()).toBe(200);
      for (const path of ['/api/v1/dictionary/search?q=산출물', '/api/v1/dictionary/term/T-C05187']) {
        const r = await ctx.request.get(path);
        expect(r.status(), path).toBe(403);
        expect((await r.json()).code, path).toBe('SESSION_PASSWORD_CHANGE_REQUIRED');
      }
    } finally {
      await ctx.close();
    }
    await accountAuth.login(TEST_ACCOUNTS.find((a) => a.id === 'tdatmp')!);
    await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeVisible();
    // S-09(e2e/scenarios/s09-temp-password.spec.ts)와 같은 동작: 다른 주소로 가도 화면이 열리지 않고 변경 단계(로그인)로 돌아간다
    for (const path of ['/dictionary', '/std-common']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(page).toHaveURL(/\/login(\?|$)/);
      await expect(page.getByRole('navigation', { name: '주 메뉴' })).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1, name: /표준 사전|공통표준/ })).toHaveCount(0);
    }
  });

  test('[SC-10][SC-18][BH-dictionary-093][BH-std-common-015] tview(역할 없음) — /dictionary · /std-common 열림, 상세 하단 ‘조회 전용 — 사전 품의…’ · 코드 상세 ‘조회 전용 — 공통표준 보완은…’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', '/dictionary?q=산출물명');
    await expect(main(page).getByRole('heading', { level: 1, name: '표준 사전' })).toBeVisible();
    await bodyRows(page).filter({ hasText: '산출물명' }).first().click();
    await expect(detail(page).getByText('조회 전용 — 사전 품의(변경 · 사용 중지 · 삭제 · 복사해서 신규)는 모델러 · DA만 올릴 수 있습니다', { exact: true })).toBeVisible();
    await page.goto('/std-common?sel=C-S001');
    await page.waitForLoadState('networkidle');
    await expect(main(page).getByRole('heading', { level: 1, name: '공통표준 · 행정표준코드' })).toBeVisible();
    const code = page.getByRole('complementary', { name: '행정표준코드 상세' });
    await expect(code.getByText('조회 전용 — 공통표준 보완은 DA · Admin만 담을 수 있습니다', { exact: true })).toBeVisible();
    await expect(code.getByRole('button', { name: /코드값 보완 담기/ })).toHaveCount(0);
  });
});

test.describe('기관 항목이 있는 사전(표지 행 E2E104-…)', () => {
  test.beforeAll(async () => {
    await insertOrgItems();
  });
  test.afterAll(async () => {
    await removeMarked();
  });

  test('[SC-10][ST-R03][BH-dictionary-048] tda — 빈 검색은 ‘{n}건 · 기관 사전 최근 변경’, [전체 보기]면 결과 줄 ‘{총}건 · 전체 사전’, 목록은 서버 순서 그대로', async ({ page, accountAuth }) => {
    const all = (await kindCounts(undefined, true)).all;
    expect((await kindCounts('org')).all).toBe(ORG_ITEMS.length);
    // 빈 /dictionary = 기관 사전 최근 변경(목업 isRecent — 8건까지, T-P3-009 · F-971)
    await open(page, accountAuth, 'tda', '/dictionary');
    await expect(main(page).getByRole('status')).toHaveText(`${Math.min(8, ORG_ITEMS.length)}건`);
    await expect(page.locator('#lh')).toContainText('기관 사전 최근 변경');
    await page.locator('#lh').getByRole('button', { name: '전체 보기' }).click();
    await expect(page).toHaveURL((u) => u.searchParams.get('all') === '1');
    await expect(main(page).getByText('전체 사전', { exact: false }).first()).toBeVisible();
    await expect(main(page).getByText('기관 사전이 비어 있', { exact: false })).toHaveCount(0);
    await expect(main(page).getByRole('status')).toHaveText(`${fmt(all)}건`);
    const api = (await (await page.request.get('/api/v1/dictionary/search?limit=20')).json()) as { items: { name: string }[] };
    expect(await rowNames(page, 20)).toEqual(api.items.map((i) => i.name));
  });

  test('[SC-10][BH-dictionary-037][BH-dictionary-038][BH-dictionary-047] town — 필터 › 출처 공통 끄기: 주소 src=기관 · 기관 항목만 · [필터] 배지 1 · 조건 칩, 둘 다 끄려 하면 알림, Esc는 [필터]로 포커스', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'town', '/dictionary');
    // 조건 수 배지가 붙으면 접근 이름이 ‘필터 1’이 된다
    const fBtn = main(page).getByRole('button', { name: /^필터( \d+)?$/ });
    await fBtn.click();
    const pop = page.getByRole('dialog', { name: '상세 필터' });
    await expect(pop).toBeVisible();
    const common = pop.getByRole('button', { name: '공통', exact: true });
    const org = pop.getByRole('button', { name: '기관', exact: true });
    await expect(common).toBeFocused();
    await common.click();
    await expect(common).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(/[?&]src=%EA%B8%B0%EA%B4%80(&|$)/);
    await expect(main(page).getByRole('status')).toHaveText(`${ORG_ITEMS.length}건`);
    expect(new Set(await rowNames(page))).toEqual(new Set(ORG_ITEMS.map((i) => i.name)));
    await expect(fBtn).toContainText('1');
    await expect(main(page).getByRole('button', { name: '출처: 기관 필터 지우기' })).toBeVisible();
    await org.click();
    await expect(page.getByText('출처는 하나 이상 골라야 합니다', { exact: false })).toBeVisible();
    await expect(org).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(fBtn).toBeFocused();
    // 조건 칩 × — 그 조건만 지운다
    await main(page).getByRole('button', { name: '출처: 기관 필터 지우기' }).click();
    await expect(page).not.toHaveURL(/[?&]src=/);
  });

  test('[PN-11][BH-dictionary-093] tview — 기관 항목도 하단 ‘조회 전용 — 사전 품의…’, 공통 안내는 없다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', '/dictionary?q=이투이시험');
    await bodyRows(page).filter({ hasText: '이투이시험항목' }).first().click();
    const d = detail(page);
    await expect(d.getByRole('heading', { level: 2, name: '이투이시험항목' })).toBeVisible();
    await expect(d.getByText('조회 전용 — 사전 품의(변경 · 사용 중지 · 삭제 · 복사해서 신규)는 모델러 · DA만 올릴 수 있습니다', { exact: true })).toBeVisible();
    await expect(d.getByText('공통 표준 — 조회 전용입니다', { exact: false })).toHaveCount(0);
  });

  test('[PN-11][BH-dictionary-080] tmodin(사전 신청 권한) — 기관 항목에 ‘조회 전용’ 안내가 없고, 공통 항목은 ‘공통 표준 — 조회 전용입니다…’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmodin', '/dictionary?q=이투이시험');
    await bodyRows(page).filter({ hasText: '이투이시험항목' }).first().click();
    const d = detail(page);
    await expect(d.getByRole('heading', { level: 2, name: '이투이시험항목' })).toBeVisible();
    await expect(d.getByText('조회 전용', { exact: false })).toHaveCount(0);
    const comP = page.waitForResponse(isSearch('산출물명'));
    await searchBox(page).fill('산출물명');
    await comP;
    await bodyRows(page).filter({ hasText: '산출물명' }).first().click();
    await expect(d.getByText('공통 표준 — 조회 전용입니다. 기관에서 바꿀 수 없습니다.', { exact: false })).toBeVisible();
    await expect(d.getByText('조회 전용 — 사전 품의', { exact: false })).toHaveCount(0);
  });
});

test.describe('공통표준 · 행정표준코드(SC-18)', () => {
  test('[SC-18][BH-std-common-001][BH-std-common-002][BH-std-common-051] tda — 머리 배지 · 현재 판 카드(8차(2025.11) · 단어 · 용어 · 도메인 · 행정표준코드 수 · 적재일 · 처음 적재 안내)', async ({ page, accountAuth }) => {
    const c = await kindCounts('common');
    await open(page, accountAuth, 'tda', '/std-common');
    await expect(main(page).getByRole('heading', { level: 1, name: '공통표준 · 행정표준코드' })).toBeVisible();
    await expect(main(page).getByText('공통표준 8차(2025.11)', { exact: true })).toBeVisible();
    await expect(main(page).getByRole('link', { name: '사전에서 공통 항목 보기' })).toHaveAttribute('href', `/dictionary?src=${'공통'}`);
    const card = main(page).getByLabel('현재 적용 판');
    await expect(card).toContainText('공공데이터 공통표준 8차(2025.11)');
    for (const [l, n] of [['단어', c.word], ['용어', c.term], ['도메인', c.domain], ['행정표준코드', c.code]] as const) await expect(card).toContainText(new RegExp(`${l}\\s*${fmt(n)}`));
    await expect(card).toContainText(/적재\s*\d{4}-\d{2}-\d{2}/);
    await expect(card).toContainText('행정안전부 배포 원문을 시스템이 적재한 판입니다');
  });

  test('[SC-18][BH-std-common-001] tda — [사전에서 공통 항목 보기]는 /dictionary?src=공통 — 공통 출처만', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/std-common');
    await main(page).getByRole('link', { name: '사전에서 공통 항목 보기' }).click();
    await expect(page).toHaveURL(/\/dictionary\?src=%EA%B3%B5%ED%86%B5/);
    await page.waitForLoadState('networkidle');
    await expect(main(page).getByRole('button', { name: '출처: 공통 필터 지우기' })).toBeVisible();
    // 첫 로딩 뼈대 행(L-6)이 아니라 결과 행이 그려진 뒤
    await expect(main(page).getByRole('status')).toHaveText(`${fmt((await kindCounts('common', true)).all)}건`);
    await expect(bodyRows(page).first().locator(`${await col(page, '출처')}`)).toHaveText('공통');
    const src = await bodyRows(page).locator(`${await col(page, '출처')}`).allInnerTexts();
    expect(new Set(src.map((s) => s.trim()))).toEqual(new Set(['공통']));
  });

  test('[SC-18][BH-std-common-003] tda — 탭 3개(행정표준코드 {n} · 새 판 반영 · 적재 이력 {n}), 누르면 주소 tab, ?tab=hist · ?tab=new로 열면 그 탭', async ({ page, accountAuth }) => {
    const codes = (await kindCounts('common', true)).code;
    await open(page, accountAuth, 'tda', '/std-common');
    const tabs = main(page).getByRole('tablist', { name: '공통표준 화면' }).getByRole('tab');
    // 새 판 반영은 P3 — 비교 전 · 담은 보완 0이면 건수 칸이 빈다(목업 380줄)
    await expect(tabs).toHaveText([`행정표준코드 ${codes}`, '새 판 반영', /^적재 이력 \d+$/]);
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await tabs.nth(2).click();
    await expect(page).toHaveURL(/[?&]tab=hist/);
    await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
    await page.goto('/std-common?tab=new');
    await page.waitForLoadState('networkidle');
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  });

  test('[SC-18][BH-std-common-009][BH-std-common-010] tda — 코드 검색(q) · 맞는 코드가 없으면 안내 + [모두 지우기], 주소 q · sel · ?code= 로 같은 목록 · 상세', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/std-common');
    const box = main(page).getByRole('searchbox', { name: '코드명 · 영문 · 연결 용어 검색' });
    await box.fill('가족관계');
    await expect(page).toHaveURL(/[?&]q=%EA%B0%80%EC%A1%B1%EA%B4%80%EA%B3%84/);
    await expect(main(page).getByRole('tabpanel').locator('tbody tr').filter({ hasText: '가족관계' }).first()).toBeVisible();
    await box.fill('zzqqxx');
    await expect(main(page).getByText('필터에 맞는 행정표준코드가 없습니다', { exact: true })).toBeVisible();
    await main(page).getByRole('tabpanel').locator('tbody').getByRole('button', { name: '모두 지우기' }).click();
    await expect(box).toHaveValue('');
    await page.goto('/std-common?q=가족관계&sel=C-S001');
    await page.waitForLoadState('networkidle');
    await expect(box).toHaveValue('가족관계');
    await expect(page.getByRole('complementary', { name: '행정표준코드 상세' }).getByRole('heading', { level: 2, name: '가족관계' })).toBeVisible();
    await page.goto('/std-common?code=C-S001');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('complementary', { name: '행정표준코드 상세' }).getByRole('heading', { level: 2, name: '가족관계' })).toBeVisible();
  });

  test('[SC-18][BH-std-common-011][BH-std-common-012][BH-std-common-013] tda — 코드 상세: 배지 · 이름 · 영문 · ID · 도메인 · 소관기관 · 제정차수 · 설명 · 코드값 표 · 연결 용어, 원문 일부 경고, [× 닫기]는 sel을 지운다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/std-common');
    await main(page).getByRole('row', { name: /^가족관계 / }).click();
    await expect(page).toHaveURL(/[?&]sel=C-S001/);
    const p = page.getByRole('complementary', { name: '행정표준코드 상세' });
    for (const b of ['공통', '행정표준코드', '원문 일부']) await expect(p.getByText(b, { exact: true }).first()).toBeVisible();
    await expect(p.getByRole('heading', { level: 2, name: '가족관계' })).toBeVisible();
    await expect(p.getByText('FAM_REL · C-S001', { exact: true })).toBeVisible();
    for (const [t, v] of [['도메인', '코드C3'], ['소관기관', '인사혁신처'], ['제정차수', '2차(2020-12)']] as const) {
      await expect(p.getByRole('term').filter({ hasText: new RegExp(`^${t}$`) })).toHaveCount(1);
      await expect(p.getByRole('definition').filter({ hasText: new RegExp(`^${v.replace(/[()]/g, '\\$&')}$`) })).toHaveCount(1);
    }
    await expect(p.getByRole('term').filter({ hasText: /^설명$/ })).toHaveCount(1);
    const vals = await sql<{ value: string; meaning: string }>(`select value, meaning from dict.code_values where code_id = 'C-S001' order by sort`);
    const table = p.locator('table').filter({ has: page.getByRole('columnheader', { name: '값', exact: true }) });
    await expect(table.getByRole('columnheader')).toHaveText(['값', '이름', '순서', '상태']);
    await expect(table.locator('tbody tr')).toHaveCount(vals.length);
    await expect(table.locator('tbody tr td:first-child')).toHaveText(vals.map((v) => v.value));
    await expect(p.getByRole('link', { name: '가족관계코드' })).toHaveAttribute('href', `/dictionary?q=${encodeURIComponent('가족관계코드')}`);
    await expect(p.getByText('소관기관 원본으로 보완 필요', { exact: false })).toBeVisible();
    await expect(p.getByText('원문은 값 일부만 싣습니다 — 소관기관(인사혁신처) 원본으로 코드값을 채우는 변경 신청을 올리세요. 공통 항목이라 일반 바구니가 아니라 새 판 반영(공통표준 신청)에 담깁니다.', { exact: false })).toBeVisible();
    await p.getByRole('button', { name: '상세 닫기 — 코드는 그대로' }).click();
    await expect(p).toBeHidden();
    await expect(page).not.toHaveURL(/[?&]sel=/);
  });

  // 조정자 판정(2026-12-07): 추적상 P3(coverage.md — 공통표준 신청)이라 지금은 건너뜀으로 둔다. P3 공통표준 신청 작업 때 fixme를 푼다.
  test.fixme('[SC-18][BH-std-common-014] P3: 공통표준 신청 — BH-std-common-014 · tda(공통표준 신청 권한 · 진행 중 신청 없음) — 코드 상세 하단 [＋ 코드값 보완 담기]가 켜져 있다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/std-common?sel=C-S001');
    const p = page.getByRole('complementary', { name: '행정표준코드 상세' });
    await expect(p.getByRole('heading', { level: 2, name: '가족관계' })).toBeVisible();
    await expect(p.getByRole('button', { name: /코드값 보완 담기/ })).toBeEnabled();
    await expect(p.getByText('조회 전용', { exact: false })).toHaveCount(0);
  });

  test('[SC-18][BH-std-common-050] tda — 적재 이력 탭: 안내 · 열 · 맨 아래 초기 적재 행(8차(2025.11) · 현재 판 · 시스템 · 단어 · 용어 · 도메인 · 행정표준코드 수)', async ({ page, accountAuth }) => {
    const c = await kindCounts('common');
    await open(page, accountAuth, 'tda', '/std-common?tab=hist');
    const panel = main(page).getByRole('tabpanel');
    await expect(panel.getByText('공통표준을 처음 적재한 기록과, 새 판을 반영하려고 올린 신청입니다.', { exact: false })).toBeVisible();
    await expect(panel.getByRole('columnheader')).toHaveText(['판', '구분', '문서', '상태', '일시', '올린 사람', '내용']);
    const last = panel.locator('tbody tr').last();
    await expect(last.locator('td')).toHaveText(['8차(2025.11)', '초기 적재', '—', '현재 판', /^\d{4}-\d{2}-\d{2}$/, '시스템', `단어 ${fmt(c.word)} · 용어 ${fmt(c.term)} · 도메인 ${fmt(c.domain)} · 행정표준코드 ${fmt(c.code)}`]);
  });

  test.describe('코드가 한 쪽(200건)을 넘을 때(표지 코드 250건)', () => {
    test.beforeAll(async () => {
      await insertCommonCodes(250);
    });
    test.afterAll(async () => {
      await removeMarked();
    });

    const rows = (page: Page) => main(page).getByRole('tabpanel').locator('tbody tr:has(td:nth-child(4))');
    const page2 = (page: Page) => page.waitForRequest((r) => isSearch('이투이코드')(r) && new URL(r.url()).searchParams.get('page') === '2', { timeout: 10_000 });

    test('[SC-18] tda — 대조: 검색 직후 코드 목록 끝까지 내리면 다음 쪽(page=2)을 이어 받는다(L-7)', async ({ page, accountAuth }) => {
      await open(page, accountAuth, 'tda', '/std-common?q=이투이코드');
      await expect(rows(page)).toHaveCount(200);
      const p2 = page2(page);
      await scrollToEnd(page, main(page).getByRole('tabpanel').locator('table'));
      await p2;
      await expect(rows(page)).toHaveCount(250);
    });

    test('[SC-18][F-314] tda — 같은 검색어로 적재 이력 탭을 다녀온 뒤 코드 목록 끝까지 내리면 다음 쪽을 이어 받는다(L-7)', async ({ page, accountAuth }) => {
      await open(page, accountAuth, 'tda', '/std-common?q=이투이코드');
      const rows = () => main(page).getByRole('tabpanel').locator('tbody tr:has(td:nth-child(4))');
      await expect(rows()).toHaveCount(200);
      const tabs = main(page).getByRole('tablist', { name: '공통표준 화면' }).getByRole('tab');
      await tabs.nth(2).click();
      await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
      await tabs.nth(0).click();
      await expect(rows()).toHaveCount(200);
      const p2 = page.waitForRequest((r) => isSearch('이투이코드')(r) && new URL(r.url()).searchParams.get('page') === '2', { timeout: 10_000 });
      await scrollToEnd(page, main(page).getByRole('tabpanel').locator('table'));
      await p2;
      await expect(rows()).toHaveCount(250);
    });
  });
});
