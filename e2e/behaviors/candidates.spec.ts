// 후보 큐 E2E(T-P3-203) — SC-14 · 목업 docs/ux/mockups/candidates.html + docs/impl/trace/behaviors/candidates.json · BH-dictionary-200.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드에서 다시 만든다. 후보는 tmod가 API로 등록하고(발생 위치 포함) 신청 · 승인도 API로 만든다(DB 직접 넣기 없음).
// - BH-candidates-022(임시 비밀번호 DA)는 세션이 화면에 들어오지 못해(로그인에서 변경 강제) E2E로 만들 수 없다 — 단위 시험(apps/web/test/candidates)만.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { testPassword } from '../fixtures/dict-data';
import { acct, apiLogin, gotoIdle, ok, pageAs, requestDict, toastWith, type Doc } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
resetScenarioBeforeAll();

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
interface Cand {
  id: string;
  rev: number;
  name: string;
  state: string;
  createdBy: { name: string };
  similar: { id: string; name: string; abbr: string; src: 'common' | 'org' } | null;
}
const api: Record<string, APIRequestContext> = {};
const as = async (id: string) => (api[id] ??= await apiLogin(BASE, id));
const pages = new Map<string, Page>();
const pg = async (browser: Browser, id: string) => {
  if (!pages.has(id)) pages.set(id, await pageAs(browser, BASE, id));
  return pages.get(id)!;
};
let area = '';
const AREA = '후보큐영역';
const C: Record<string, Cand> = {};
const id = (name: string) => C[name]!.id;
const place = (ent: string, attr: string) => ({ areaId: area, ver: 1, entId: `e-${ent}`, entName: ent, attrId: `a-${ent}-${attr}`, attrName: attr });
const key = () => ({ 'Idempotency-Key': randomUUID() });
async function register(name: string, o: { kind?: 'word' | 'term'; abbr?: string; places?: object[] } = {}, by = 'tmod'): Promise<void> {
  const r = await ok<{ items: Array<{ candidate: Cand }> }>(
    await (await as(by)).post('/api/v1/candidates', { headers: key(), data: { items: [{ kind: o.kind ?? 'word', name, ...(o.abbr ? { abbr: o.abbr } : {}), places: o.places ?? [place('산출물기본', name)] }] } }),
    `후보 등록 ${name}`,
  );
  C[name] = r.items[0]!.candidate;
}
const getCand = async (cid: string) => ok<Cand>(await (await as('tda')).get(`/api/v1/candidates/${cid}`), '후보 상세');
const notices = async (who: string) => JSON.stringify(await ok<unknown>(await (await as(who)).get('/api/v1/notifications'), '알림'));
const auditText = async () => JSON.stringify(await ok<unknown>(await (await as('tda')).get('/api/v1/audit/events'), '감사 로그'));
const row = (p: Page, name: string) => p.locator('#crows tr[data-c]').filter({ has: p.locator('b', { hasText: name }) });
const chip = (p: Page, name: string) => p.getByRole('group', { name: '후보 상태' }).getByRole('button', { name: new RegExp(`^${name} \\d`) });
const panel = (p: Page) => p.locator('#pn-cand');
const foot = (p: Page) => p.locator('#cd-foot');
const q = (p: Page) => new URL(p.url()).searchParams;
async function pick(p: Page, name: string) {
  await row(p, name).click();
  await expect(p.locator('#cd-name')).toHaveText(name);
}

test.beforeAll('시스템 · 영역', async () => {
  test.setTimeout(120_000);
  const adm = await as('tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) await ok(await adm.post('/api/v1/systems', { headers: key(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } }), '시스템');
  area = (await ok<{ id: string }>(await adm.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name: AREA } }), '영역')).id;
});
test.afterAll(async () => {
  for (const p of pages.values())
    await p
      .context()
      .close()
      .catch(() => undefined);
  for (const c of Object.values(api)) await c.dispose();
});

test('[SC-14][BH-candidates-011][BH-candidates-013] 등록된 후보가 하나도 없음 — 빈 안내 · 상세는 비어 있음', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await expect(p.locator('h1')).toHaveText('후보 큐');
  await expect(p.locator('#crows')).toContainText('아직 등록된 후보가 없습니다');
  await expect(p.locator('#crows')).toContainText('모델 · 표준 맞추기에서 사전에 없는 단어 · 용어를 후보로 올리면 여기에 모입니다.');
  await expect(p.locator('#cd-name')).toHaveText('후보를 고르세요');
  await expect(p.locator('#cd-type, #cd-st')).toHaveCount(0);
  await expect(p.locator('#cd-body')).toBeEmpty();
  await expect(foot(p)).toBeEmpty();
});

test('[SC-14][BH-candidates-001][BH-candidates-004][BH-candidates-006][BH-candidates-008][MS-candidates-1] DA — 칩 · 건수 · 목록 칸 · 첫 후보 자동 선택', async ({ browser }) => {
  test.setTimeout(120_000);
  await register('수령자갑', { abbr: 'CUST', places: [place('산출물기본', '산출물수령자명'), place('산출물이력', '수령자ID')] });
  await register('납기을');
  await register('회신용어', { kind: 'term' });
  await register('신청중단어');
  C['수령자갑'] = await getCand(id('수령자갑'));
  const s = C['수령자갑'].similar!;
  expect(s, '같은 약어 CUST의 공통 단어가 유사 표준어').not.toBeNull();
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await expect(p.getByRole('group', { name: '후보 상태' }).getByRole('button')).toHaveText(['전체 4', '대기 4', '신청 전환 0', '등록 완료 0', '반려 0', '기존 표준어 안내 0']);
  await expect(chip(p, '대기')).toHaveAttribute('aria-pressed', 'true');
  await expect(p.locator('#cfilt')).toContainText('상태는 연결된 결재 문서를 따릅니다');
  await expect(p.locator('#clh')).toHaveText('4건 · 같은 이름은 한 행으로 묶어 발생 위치를 표시합니다');
  await expect(row(p, '수령자갑').locator('td')).toHaveText(['단어', '수령자갑', 'CUST', '2', C['수령자갑'].createdBy.name, '대기', `${s.src === 'common' ? '공통' : '기관'} ${s.name} ${s.abbr}`]);
  await expect(row(p, '회신용어').locator('td').nth(0)).toHaveText('용어');
  await expect(row(p, '회신용어').locator('td').nth(2)).toHaveText('—');
  await expect(row(p, '회신용어').locator('td').nth(6)).toHaveText('없음');
  await expect(panel(p)).toBeVisible();
  await expect(p.locator('#cd-name')).toHaveText('수령자갑');
  await expect(row(p, '수령자갑')).toHaveClass(/\bsel\b/);
});

test('[BH-candidates-009][BH-candidates-014][BH-candidates-017][BH-candidates-019][BH-candidates-020][BH-candidates-025] 행 클릭 · Enter — 선택 · 주소 · 포커스, 상세 머리 · 유사 표준어 · 발생 위치 · 요청자 · 처리 버튼', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await pick(p, '납기을');
  await expect.poll(() => q(p).get('sel')).toBe(id('납기을'));
  await expect(row(p, '납기을')).toBeFocused();
  await expect(p.locator('#cd-abbr')).toHaveText('제안 약어 없음 — 전환할 때 정합니다');
  await expect(foot(p).getByRole('button')).toHaveText(['반려']);
  await row(p, '수령자갑').focus();
  await p.keyboard.press('Enter');
  await expect(p.locator('#cd-name')).toHaveText('수령자갑');
  await expect(row(p, '수령자갑')).toBeFocused();
  await expect(p.locator('#cd-type')).toHaveText('단어 후보');
  await expect(p.locator('#cd-st')).toHaveText('대기');
  await expect(p.locator('#cd-abbr')).toHaveText('제안 약어 CUST');
  const s = C['수령자갑']!.similar!;
  await expect(p.locator('#cd-body .banner.warning')).toHaveText(`비슷한 표준어가 있습니다: ${s.name} ${s.abbr} (${s.src === 'common' ? '공통' : '기관'}). 같은 뜻이면 기존 단어를 쓰도록 안내하세요.`);
  await expect(p.locator('#cd-body .section-t').first()).toHaveText('발생 위치 2');
  const by = C['수령자갑']!.createdBy.name;
  const places = p.locator('#cd-places tbody tr');
  await expect(places).toHaveCount(2);
  const first = places.filter({ hasText: '산출물기본' });
  await expect(first.locator('td')).toHaveText([`${AREA} › 산출물기본`, '산출물수령자명', by]);
  await expect(first.getByRole('link')).toHaveAttribute('href', `/model?area=${area}&focus=${encodeURIComponent('e-산출물기본')}`);
  await expect(p.locator('#cd-body')).toContainText(`처리 결과는 요청자 ${by}에게 앱 알림으로 갑니다`);
  await expect(foot(p).getByRole('button')).toHaveText(['반려', '기존 표준어 사용 안내']);
  await expect(foot(p).getByRole('link', { name: '단어 신청으로 전환' })).toBeVisible();
});

test('[BH-candidates-019] 조회 범위 밖(외주 모델러 · 다른 시스템) 발생 위치는 이름만 — 링크 없이 ‘다른 시스템 › 엔터티’', async ({ browser }) => {
  const adm = await as('tadm');
  await ok(await adm.post('/api/v1/systems', { headers: key(), data: { code: 'CNDX', name: '밖시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'x' } }), '시스템');
  const out = (await ok<{ id: string }>(await adm.post('/api/v1/systems/CNDX/areas', { headers: key(), data: { name: '밖영역' } }), '영역')).id;
  const r = await adm.patch('/api/v1/users/tmodin', { headers: key(), data: { systems: ['CNDX'] } });
  expect(r.status(), await r.text()).toBe(200);
  await register('납기을', { places: [{ ...place('밖엔터티', '밖속성'), areaId: out }] }, 'tmodin');
  const p = await pg(browser, 'tmod');
  await gotoIdle(p, `/candidates?c=${id('납기을')}`);
  const tr = p.locator('#cd-places tbody tr').filter({ hasText: '밖엔터티' });
  await expect(tr.locator('td').first()).toHaveText('다른 시스템 › 밖엔터티');
  await expect(tr.getByRole('link')).toHaveCount(0);
});

test('[BH-candidates-021][MS-candidates-2] 모델러 — 처리 버튼 없이 안내 · 서버도 403', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await gotoIdle(p, '/candidates');
  await expect(p.locator('#cd-name')).toHaveText('수령자갑');
  await expect(foot(p)).toHaveText('후보 처리는 DA만 할 수 있습니다 — 내가 등록한 후보의 처리 결과는 알림으로 받습니다.');
  await expect(foot(p).getByRole('button')).toHaveCount(0);
  const r = await (await as('tmod')).post(`/api/v1/candidates/${id('수령자갑')}/reject`, { headers: { 'If-Match': String(C['수령자갑']!.rev) }, data: { why: '모델러' } });
  expect(r.status()).toBe(403);
});

test('[BH-candidates-015] 상세 닫기 × — 선택 해제 · 주소 일치 · 포커스는 그 행', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await pick(p, '납기을');
  await panel(p).getByRole('button', { name: '상세 닫기 — 후보는 그대로' }).click();
  await expect(panel(p)).toBeHidden();
  await expect.poll(() => q(p).get('sel')).toBeNull();
  await expect(row(p, '납기을')).toBeFocused();
  expect((await getCand(id('납기을'))).state).toBe('open');
});

test('[BH-candidates-028][BH-candidates-029][BH-candidates-034] 반려 창 — 문구 · 사유 포커스 · 빈 사유 막음 · 취소 · Esc는 연 버튼으로', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await pick(p, '수령자갑');
  const btn = foot(p).getByRole('button', { name: '반려' });
  await btn.click();
  const dlg = p.getByRole('dialog', { name: '후보 반려 · 수령자갑' });
  await expect(dlg).toContainText(`발생 위치 2곳의 요청자 ${C['수령자갑']!.createdBy.name}에게 앱 알림이 갑니다. 해당 속성은 미준수로 남습니다.`);
  const why = dlg.getByLabel('반려 사유 *');
  await expect(why).toBeFocused();
  for (const v of ['', '   ']) {
    await why.fill(v);
    await expect(dlg.locator('#crej-go')).toHaveAttribute('aria-disabled', 'true');
    await expect(dlg).toContainText('사유를 입력해야 합니다');
    await dlg.locator('#crej-go').click({ force: true });
    await expect(dlg).toBeVisible();
  }
  await p.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(btn).toBeFocused();
  await btn.click();
  await dlg.getByRole('button', { name: '취소' }).click();
  await expect(dlg).toBeHidden();
  await expect(btn).toBeFocused();
  expect((await getCand(id('수령자갑'))).state).toBe('open');
});

test('[BH-candidates-031][BH-candidates-032][BH-candidates-034] 기존 표준어 사용 안내 창 — 채워진 표준 · 문구 · 빈 문구 막음 · 취소', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await pick(p, '수령자갑');
  const s = C['수령자갑']!.similar!;
  const src = s.src === 'common' ? '공통' : '기관';
  const btn = foot(p).getByRole('button', { name: '기존 표준어 사용 안내' });
  await btn.click();
  const dlg = p.getByRole('dialog', { name: '기존 표준어 사용 안내' });
  await expect(dlg.getByLabel('안내할 표준').locator('option')).toHaveText([`${s.name} ${s.abbr} (${src} 단어)`]);
  const msg = dlg.getByLabel('요청자에게 보낼 안내 *');
  await expect(msg).toHaveValue(`‘수령자갑’ 대신 같은 뜻의 ${src} 표준 ‘${s.name}(${s.abbr})’를 쓰세요. 표준 맞추기에서 바로 바꿀 수 있습니다.`);
  await expect(dlg).toContainText(/요청자 1명 · 발생 위치 2곳에 ‘.+로 바꾸기’ 제안이 붙습니다\./);
  await msg.fill(' ');
  await expect(dlg.locator('#cstd-go')).toHaveAttribute('aria-disabled', 'true');
  await expect(dlg).toContainText('사유를 입력해야 합니다');
  await dlg.getByRole('button', { name: '취소' }).click();
  await expect(btn).toBeFocused();
});

test('[BH-candidates-030][BH-candidates-018][BH-candidates-023] 반려 — 그사이 위치가 더해지면(409) 다시 읽고 안내, 다시 누르면 반려 → 토스트 · 알림 · 감사 · 배너 · [다시 열기]', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await pick(p, '납기을');
  await foot(p).getByRole('button', { name: '반려' }).click();
  await p.locator('#crej-why').fill('<b>업무에서 안 쓰는 말</b>');
  await register('납기을', { places: [place('납품기본', '납기을')] });
  await p.locator('#crej-go').click();
  await expect(toastWith(p, '그사이 후보가 바뀌어 처리하지 않았습니다')).toBeVisible();
  await expect(p.locator('#crej-why')).toHaveValue('<b>업무에서 안 쓰는 말</b>');
  await expect(p.getByRole('dialog')).toContainText('발생 위치 3곳');
  await p.locator('#crej-go').click();
  await expect(toastWith(p, '납기을: 반려 — 요청자 2명에게 알림')).toBeVisible();
  await expect(row(p, '납기을')).toHaveCount(0);
  expect(await notices('tmod')).toContain('납기을');
  expect(await auditText()).toContain('업무에서 안 쓰는 말');
  await chip(p, '반려').click();
  await pick(p, '납기을');
  await expect(p.locator('#cd-body > .banner')).toHaveText('반려 — <b>업무에서 안 쓰는 말</b>');
  await expect(foot(p).locator('.badge')).toHaveText('반려');
  await expect(foot(p).getByRole('button')).toHaveText(['다시 열기']);
});

test('[BH-candidates-002][BH-candidates-004][BH-candidates-005][BH-candidates-012][BH-candidates-036] 칩 — 그 상태만 · 선택 풀림 · 주소 f / 필터 칩 × · [모두 지우기] / ?c · ?sel', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await expect(p.locator('#cd-name')).toHaveText('수령자갑');
  await chip(p, '반려').click();
  await expect(p.locator('#crows tr[data-c]')).toHaveCount(1);
  await expect(panel(p)).toBeHidden();
  await expect.poll(() => [q(p).get('f'), q(p).get('sel')]).toEqual(['반려', null]);
  await expect(p.locator('#clh')).toContainText('4건 중 1건');
  await expect(p.locator('#clh')).toContainText('상태: 반려');
  await p.getByRole('button', { name: '상태 필터 지우기' }).click();
  await expect(chip(p, '대기')).toBeFocused();
  await expect.poll(() => q(p).get('f')).toBeNull();
  await chip(p, '등록 완료').click();
  await expect(p.locator('#crows')).toContainText('‘등록 완료’ 후보가 없습니다');
  await p.getByRole('button', { name: '모두 지우기' }).click();
  await expect(chip(p, '대기')).toBeFocused();
  await expect(chip(p, '대기')).toHaveAttribute('aria-pressed', 'true');
  const cid = id('납기을');
  await gotoIdle(p, `/candidates?c=${cid}`);
  await expect(p.locator('#cd-name')).toHaveText('납기을');
  await expect(chip(p, '반려')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => [q(p).get('c'), q(p).get('sel')]).toEqual([null, cid]);
  await gotoIdle(p, `/candidates?sel=${id('회신용어')}`);
  await expect(p.locator('#cd-name')).toHaveText('회신용어');
  await gotoIdle(p, `/candidates?f=${encodeURIComponent('등록 완료')}&sel=${cid}`);
  await expect(panel(p)).toBeHidden();
  await expect.poll(() => q(p).get('sel')).toBeNull();
});

test('[BH-candidates-024] [다시 열기] — 대기로 돌아감', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, `/candidates?c=${id('납기을')}`);
  await foot(p).getByRole('button', { name: '다시 열기' }).click();
  await expect(chip(p, '반려')).toHaveText('반려 0');
  await chip(p, '대기').click();
  await pick(p, '납기을');
  await expect(p.locator('#cd-st')).toHaveText('대기');
});

test('[BH-candidates-033] 안내하고 후보 닫기 — 상태 · 알림 · 감사 · 토스트', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await pick(p, '수령자갑');
  await foot(p).getByRole('button', { name: '기존 표준어 사용 안내' }).click();
  await p.locator('#cstd-go').click();
  await expect(toastWith(p, '수령자갑: 기존 표준어 안내 — 요청자 1명에게 알림')).toBeVisible();
  await expect(chip(p, '기존 표준어 안내')).toHaveText('기존 표준어 안내 1');
  expect(await notices('tmod')).toContain('수령자갑');
  expect(await auditText()).toContain('‘수령자갑’ 대신 같은 뜻의');
});

test('[BH-candidates-016][BH-candidates-025][BH-candidates-027][BH-candidates-007][BH-candidates-003] 같은 이름을 신청 중 — 배너 · [연결] → 신청 전환 · 토스트 · 알림 · 결재 링크, 반려되면 다시 대기', async ({ browser }) => {
  test.setTimeout(120_000);
  const doc = await requestDict(BASE, '신청중단어 신청', [{ key: 'i1', kind: 'word', op: 'add', name: '신청중단어', abbr: 'ZQSC', after: { eng: 'ZQ word', description: '시험 단어' } }], 'none', 'tmod');
  const p = await pg(browser, 'tda');
  // 결재함은 ?doc=로 열고 나서 주소를 ?sel=로 바꿔 쓴다(목업 approvals.html 1017 — doc은 sel의 별칭). 둘 다 받고 그 문서가 실제로 열렸는지 본다
  const opened = async () => {
    await expect(p).toHaveURL(new RegExp(`/approvals\\?(doc|sel)=${doc.id}`));
    await expect(p.getByRole('complementary', { name: '결재 문서' })).toContainText(doc.id);
  };
  await gotoIdle(p, `/candidates?c=${id('신청중단어')}`);
  const ban = p.locator('#cd-body .banner.info');
  await expect(ban).toContainText(`이미 ${doc.id}에서 같은 이름을 신청 중입니다. 새 신청 대신 이 신청에 연결하세요.`);
  await ban.getByRole('link', { name: '결재 보기' }).click();
  await opened();
  await gotoIdle(p, `/candidates?c=${id('신청중단어')}`);
  await foot(p).getByRole('button', { name: `${doc.id}에 연결` }).click();
  await expect(toastWith(p, `신청중단어 후보를 ${doc.id}에 연결했습니다`)).toBeVisible();
  expect(await notices('tmod')).toContain(`${doc.id}`);
  await chip(p, '신청 전환').click();
  await expect(row(p, '신청중단어').getByRole('link', { name: doc.id })).toHaveAttribute('href', `/approvals?doc=${doc.id}`);
  await pick(p, '신청중단어');
  await foot(p).getByRole('link', { name: '결재 보기' }).click();
  await opened();
  const da = await as('tda');
  const d = await ok<Doc>(await da.get(`/api/v1/approvals/${doc.id}`), '문서');
  await ok(await da.post(`/api/v1/approvals/${doc.id}/reject`, { headers: { 'If-Match': String(d.rev) }, data: { why: '시험 반려' } }), '반려');
  await gotoIdle(p, `/candidates?c=${id('신청중단어')}`);
  await expect(p.locator('#cd-st')).toHaveText('대기');
});

test('[BH-candidates-026][BH-dictionary-200] DA — 단어 신청으로 전환 → 단어 폼 · 안내 · 사유 기본값 → 신청하면 후보가 그 신청에 연결', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await pg(browser, 'tda');
  await gotoIdle(p, `/candidates?c=${id('납기을')}`);
  await foot(p).getByRole('link', { name: '단어 신청으로 전환' }).click();
  await expect(p).toHaveURL(new RegExp(`/dictionary\\?.*cand=${id('납기을')}`));
  await expect(p.locator('#wd-name')).toHaveValue('납기을');
  await expect(p.locator('#cand-band')).toHaveText('후보 ‘납기을’을 단어 신청으로 전환 — 발생 위치 3곳. 값을 확인하고 [바구니에 담기] 후 신청하면 후보가 이 신청에 연결됩니다.');
  await expect(p.locator('#rq-why')).toHaveValue('후보 큐 3곳 발생 — 납기을');
  await p.locator('#wd-abbr').fill('ZQNK');
  await p.locator('#wd-eng').fill('ZQ due');
  await p.locator('#wd-desc').fill('납품을 마쳐야 하는 시기');
  await p.locator('.rq-form:not([hidden])').getByRole('button', { name: '바구니에 담기' }).click();
  await expect(toastWith(p, /바구니에 담았습니다/)).toBeVisible();
  const [res] = await Promise.all([p.waitForResponse((r) => r.url().endsWith('/api/v1/approvals') && r.request().method() === 'POST', { timeout: 30_000 }), p.locator('#rq-go').click()]);
  expect(res.status()).toBe(201);
  expect((res.request().postDataJSON() as { candLinks: Array<{ candId: string }> }).candLinks.map((x) => x.candId)).toEqual([id('납기을')]);
  expect((await getCand(id('납기을'))).state).toBe('converting');
});

test('[BH-dictionary-200] 모델러 — 용어 후보는 용어 폼으로 채워지고 연결 안내가 없음 · 이미 처리된 후보는 열지 않음', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await gotoIdle(p, `/dictionary?cand=${id('회신용어')}`);
  await expect(p.locator('#tm-name')).toHaveValue('회신용어');
  await expect(p.locator('#cand-band')).toContainText('후보 ‘회신용어’를 용어 신청으로 전환 — 발생 위치 1곳');
  await expect(p.locator('#cand-band')).not.toContainText('연결');
  await gotoIdle(p, `/dictionary?cand=${id('납기을')}`);
  await expect(toastWith(p, '이미 처리됐습니다(신청 전환)')).toBeVisible();
  await expect(p.locator('#cand-band')).toHaveCount(0);
});

test('[BH-candidates-035] 다른 탭에서 사용자가 바뀐 뒤 처리 — 처리하지 않고 안내 + [새로고침]', async ({ browser }) => {
  const p = await pageAs(browser, BASE, 'tda');
  try {
    await gotoIdle(p, `/candidates?c=${id('회신용어')}`);
    await foot(p).getByRole('button', { name: '반려' }).click();
    await p.locator('#crej-why').fill('사유');
    // 같은 브라우저의 다른 탭 로그인 — 세션 쿠키가 바뀐다
    const login = await p.context().request.post('/api/v1/auth/login', { data: { id: 'tmulti', password: testPassword() } });
    expect(login.status()).toBe(200);
    await p.locator('#crej-go').click();
    const t = toastWith(p, /다른 탭에서 사용자가 바뀌었습니다\(지금 .+\) — 새로고침한 뒤 다시 처리하세요/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    expect((await getCand(id('회신용어'))).state).toBe('open');
  } finally {
    await p.context().close();
  }
});

test('[BH-candidates-010] 대기 큐를 모두 비움 — ‘대기 중인 후보를 모두 처리했습니다’', async ({ browser }) => {
  for (const n of ['회신용어', '신청중단어']) {
    const c = await getCand(id(n));
    await ok(await (await as('tda')).post(`/api/v1/candidates/${c.id}/reject`, { headers: { 'If-Match': String(c.rev) }, data: { why: '정리' } }), '반려');
  }
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/candidates');
  await expect(p.locator('#crows')).toContainText('대기 중인 후보를 모두 처리했습니다');
  await expect(p.locator('#crows')).toContainText('새 후보가 등록되면 알림으로 알려 드립니다.');
});

test('[PN-52] 알림 센터 — 후보 등록 알림(발생 속성 ‘엔터티.속성’) · 칩 ‘후보’ · 누르면 그 후보로, 발생 위치 링크는 그 속성의 엔터티(모델)로', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await gotoIdle(p, '/');
  await register('알림속성후보', { places: [place('알림엔터티', '알림속성후보')] });
  await p.locator('#btn-bell').click();
  const bell = p.getByRole('dialog', { name: '알림', exact: true });
  await expect(bell).toBeVisible();
  await bell.locator('.nf .chip').filter({ hasText: /^후보$/ }).click();
  const n = bell.locator('.ni').filter({ hasText: `후보 '알림속성후보' 등록 — 발생 위치 1곳` });
  await expect(n).toBeVisible({ timeout: 20_000 });
  await expect(n.locator('.m')).toContainText(`${acct('tmod').name} · 알림엔터티.알림속성후보`);
  // 칩 ‘후보’ — 후보 알림만
  for (const t of await bell.locator('.ni .t').allTextContents()) expect(t).toMatch(/^후보 /);
  await n.click();
  await expect(p).toHaveURL(new RegExp(`/candidates[?](?:.*&)?(?:c|sel)=${id('알림속성후보')}`));
  await expect(bell).toBeHidden();
  await expect(p.locator('#cd-name')).toHaveText('알림속성후보');
  const at = p.locator('#cd-places tbody tr').filter({ hasText: '알림엔터티' });
  await expect(at).toContainText('알림속성후보');
  await expect(at.getByRole('link')).toHaveAttribute('href', `/model?area=${area}&focus=${encodeURIComponent('e-알림엔터티')}`);
});
