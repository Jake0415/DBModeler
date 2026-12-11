// 도메인 그룹 · 분류 E2E 보강(T-P3-305) — docs/impl/trace/behaviors/domain-groups.json 가운데 domain-groups.spec.ts가 다 단언하지 않은 부분.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드에서 다시 만든다. 자료는 API · 화면으로만 만든다(DB 직접 넣기 없음).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { apiLogin, gotoIdle, ok, pageAs, requestDict, toastWith, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
resetScenarioBeforeAll();
test.beforeEach(() => test.setTimeout(120_000));

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
interface Cls { id: string; ver: number; name: string; src: string; status: string; termCount: number }
interface Grp { id: string; rev: number; name: string; src: string; status: string; classes: Cls[] }
const api: Record<string, APIRequestContext> = {};
const as = async (id: string) => (api[id] ??= await apiLogin(BASE, id));
const pages = new Map<string, Page>();
const pg = async (browser: Browser, id: string) => {
  if (!pages.has(id)) pages.set(id, await pageAs(browser, BASE, id));
  return pages.get(id)!;
};
const all = async (): Promise<Grp[]> => (await ok<{ items: Grp[] }>(await (await as('tda')).get('/api/v1/domain-groups'), '그룹 목록')).items;
const grp = async (name: string): Promise<Grp> => {
  const g = (await all()).find((x) => x.name === name);
  if (!g) throw new Error(`그룹이 없습니다: ${name}`);
  return g;
};
const cls = async (name: string): Promise<Cls> => {
  const c = (await all()).flatMap((g) => g.classes).find((x) => x.name === name);
  if (!c) throw new Error(`분류가 없습니다: ${name}`);
  return c;
};
const mkGroup = async (name: string): Promise<Grp> => {
  await ok(await (await as('tda')).post('/api/v1/domain-groups', { headers: { 'Idempotency-Key': randomUUID() }, data: { name, description: `${name} 설명`, why: '시험 준비' } }), `그룹 ${name}`);
  return grp(name);
};
const addClass = (name: string, fw: string, groupId: string) => ({ kind: 'class', op: 'add', name, after: { name, fw, groupId, description: `${name} 설명` } }) as unknown as Item;
const row = (p: Page, id: string) => p.locator(`#rows tr[data-id="${id}"]`);
const panel = (p: Page) => p.locator('#pn-detail');
const foot = (p: Page) => panel(p).locator('.rp-foot');
const go = async (p: Page, search = '') => {
  await gotoIdle(p, `/domain-groups${search}`);
  await expect(p.locator('#rows tr[data-t="g"]').first()).toBeVisible();
};
const emptyBasket = async (p: Page) => {
  await gotoIdle(p, '/dictionary?basket=1');
  const del = p.locator('#q-body [data-del]');
  while (await del.count()) await del.first().click();
};
/** 화면을 연 뒤 역할이 빠진 상황 — 나(/auth/me) 응답에서 역할만 뺀다 */
const dropRoles = (p: Page) =>
  p.route(/\/api\/v1\/auth\/me$/, async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, json: { ...((await res.json()) as object), roles: [] } });
  });
const USE = '보강그룹';
const OFF = '보강중지그룹';

test.beforeAll('그룹 · 분류', async () => {
  test.setTimeout(240_000);
  const use = await mkGroup(USE);
  const off = await mkGroup(OFF);
  await ok(await (await as('tda')).post(`/api/v1/domain-groups/${off.id}/status`, { headers: { 'If-Match': String(off.rev) }, data: { status: 'retired', why: '시험 준비' } }), '사용 중지');
  await requestDict(BASE, '분류 준비', [addClass('보강가', '가동률', use.id), addClass('보강나', '감면율', use.id), addClass('보강다', '감소율', use.id)]);
  const c = await cls('보강다');
  await requestDict(BASE, '분류 중지', [{ kind: 'class', op: 'retire', id: c.id, ver: c.ver, name: c.name, why: '쓰지 않음' } as unknown as Item]);
});
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close().catch(() => undefined);
  for (const c of Object.values(api)) await c.dispose();
});

test('[BH-domain-groups-005][BH-domain-groups-009][BH-domain-groups-039] 사용 중지 그룹 · 분류 — 흐린 이름 · 칩 · 담을 수 없는 이유', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await go(p);
  const c = await cls('보강다');
  await expect(row(p, c.id)).toHaveClass(/\boff\b/);
  await expect(row(p, c.id)).toContainText('사용 중지');
  const st = p.getByRole('group', { name: '상태' }), src = p.getByRole('group', { name: '출처' });
  await st.getByRole('button', { name: '사용 중지' }).click();
  // 사용 중지 그룹과, 사용 중지 분류가 든 그룹만
  await expect(p.locator('#rows tr[data-t="g"]')).toHaveCount(2);
  await expect(p.locator('#rows tr[data-t="c"]')).toHaveCount(1);
  await expect(p.locator('#rows')).toContainText(OFF);
  await st.getByRole('button', { name: '유효', exact: true }).click();
  await expect(p.locator('#rows')).toContainText('보강가');
  await expect(p.locator('#rows')).not.toContainText('보강다');
  await st.getByRole('button', { name: '전체 상태' }).click();
  await src.getByRole('button', { name: '공통' }).click();
  await expect(p.locator('#rows')).not.toContainText(USE);
  await expect(p.locator('#rows tr[data-t="g"]')).toHaveCount((await all()).filter((g) => g.src === 'common').length);
  await src.getByRole('button', { name: '전체' }).click();
  await row(p, c.id).click();
  await expect(p.locator('#c-chg')).toBeDisabled();
  await expect(p.locator('#c-unuse')).toBeDisabled();
  // 목업 domain-groups.html 270줄의 글(동작 목록 039는 ‘사용 중지 분류입니다’로 적혀 있다)
  await expect(foot(p)).toContainText('사용 중지된 분류입니다 — 변경 · 사용 중지를 담을 수 없습니다');
});

test('[BH-domain-groups-015][BH-domain-groups-018] 변경 기록이 없는 그룹 · 권한 없는 사람에게는 [다시 사용]도 없다', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await go(p, `?sel=${(await all()).find((g) => g.src === 'common')!.id}`);
  await expect(panel(p)).toContainText('결재 없이 반영 · 사유 필수');
  await expect(panel(p)).toContainText('변경 기록이 없습니다.');
  await go(p, `?sel=${(await grp(OFF)).id}`);
  await expect(panel(p).locator('.rp-head .badge')).toHaveText(['기관', '도메인 그룹', '사용 중지']);
  await expect(foot(p)).toHaveText('조회 전용 — 도메인 그룹 직접 관리는 DA만 할 수 있습니다');
  await expect(foot(p).getByRole('button')).toHaveCount(0);
});

test('[BH-domain-groups-036] 공통 그룹 아래 기관 분류 · 용어 링크(20개 + 외 n개)', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  const many = (await all()).flatMap((g) => g.classes).sort((a, b) => b.termCount - a.termCount)[0]!;
  expect(many.termCount, '준비: 용어가 20개 넘는 공통 분류').toBeGreaterThan(20);
  await go(p, `?sel=${many.id}`);
  await expect(panel(p)).toContainText(`이 분류의 도메인을 쓰는 용어 ${many.termCount}`);
  const list = panel(p).locator('.dlist').last();
  await expect(list.getByRole('link')).toHaveCount(20);
  await expect(list.getByRole('link').first()).toHaveAttribute('href', /^\/dictionary\?sel=/);
  await expect(panel(p)).toContainText(`외 ${many.termCount - 20}개`);
  const common = (await all()).find((g) => g.src === 'common')!;
  await requestDict(BASE, '공통 아래 분류', [addClass('보강공통밑', '감축량', common.id)]);
  await go(p, `?sel=${(await cls('보강공통밑')).id}`);
  await expect(panel(p).locator('.kv')).toContainText(`${common.name} (공통 그룹 아래 기관 분류)`);
});

test('[BH-domain-groups-031] 수정 창을 연 사이 분류가 생긴 그룹 — 이름은 바꿀 수 없다고 알린다', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  const g = await mkGroup('보강잠김');
  await go(p, `?sel=${g.id}`);
  await p.locator('#g-edit').click();
  await p.locator('#g-name').fill('보강잠김새이름');
  await p.locator('#g-why').fill('이름 정리');
  await requestDict(BASE, '늦은 분류', [addClass('보강늦은', '가산금', g.id)]);
  await p.locator('#g-go').click();
  await expect(toastWith(p, '사용 중인 그룹은 이름을 바꿀 수 없습니다')).toBeVisible();
  expect((await all()).some((x) => x.name === '보강잠김새이름')).toBe(false);
});

test('[BH-domain-groups-032][BH-domain-groups-062] 창을 연 뒤 권한이 없어지면 저장 · 담기를 하지 않고 알린다', async ({ browser }) => {
  for (const [who, kind, text] of [['tda', 'group', '도메인 그룹 직접 관리 권한(DA)이 필요합니다'], ['tmod', 'class', '사전 신청 권한이 없습니다']] as const) {
    const p = await pageAs(browser, BASE, who);
    let posted = 0;
    p.on('request', (r) => {
      if (r.method() === 'POST' && /\/domain-groups$/.test(r.url())) posted++;
    });
    try {
      await go(p);
      if (kind === 'group') {
        await p.locator('#b-gadd').click();
        await p.locator('#g-name').fill('보강권한');
        await p.locator('#g-desc').fill('설명');
        await p.locator('#g-why').fill('사유');
      } else {
        await p.locator('#b-cadd').click();
        await p.locator('#c-name').fill('보강권한');
        await p.locator('#c-fw').selectOption('가산세');
      }
      await dropRoles(p);
      await p.locator(kind === 'group' ? '#g-go' : '#c-go').click();
      await expect(toastWith(p, text)).toBeVisible();
      await expect(p.locator('#rows')).not.toContainText('보강권한');
      expect(posted, '저장 요청을 보내지 않음').toBe(0);
    } finally {
      await p.context().close();
    }
  }
});

test('[BH-domain-groups-005][BH-domain-groups-042][BH-domain-groups-058][BH-domain-groups-064] 사용 중지를 담은 뒤의 행 · 단추 이유, 추가 창의 기본 그룹 · [취소]', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await emptyBasket(p);
  const c = await cls('보강나');
  await go(p, `?sel=${c.id}`);
  // 고른 분류의 그룹이 기본
  await p.locator('#b-cadd').click();
  const d = p.getByRole('dialog', { name: '도메인분류 추가 신청' });
  await expect(d.locator('#c-group')).toHaveValue((await grp(USE)).id);
  await d.locator('#c-name').fill('보강취소');
  await d.locator('#c-fw').selectOption('가산금');
  await d.getByRole('button', { name: '취소' }).click();
  await expect(d).toBeHidden();
  await expect(p.locator('#bk-n')).toHaveCount(0);
  await p.locator('#c-unuse').click();
  await p.locator('#cu-why').fill('쓰지 않음');
  await p.locator('#cu-go').click();
  await expect(toastWith(p, '분류 ‘보강나’의 사용 중지를 바구니에 담았습니다')).toBeVisible();
  await expect(row(p, c.id)).toContainText('바구니 사용 중지');
  await expect(p.locator('#c-unuse')).toBeDisabled();
  await expect(p.locator('#c-unuse').locator('xpath=..')).toHaveAttribute('title', '이미 바구니에 사용 중지로 담겨 있습니다');
  await emptyBasket(p);
});

test('[BH-domain-groups-043] 다른 탭에서 바구니가 바뀌어 다시 그려져도 변경 폼에 입력한 값은 남는다', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await emptyBasket(p);
  await go(p, `?sel=${(await cls('보강나')).id}`);
  await p.locator('#c-chg').click();
  await p.locator('#cf-desc').fill('고치던 설명');
  const p2 = await p.context().newPage();
  await go(p2);
  await p2.locator('#b-cadd').click();
  await p2.locator('#c-name').fill('보강두탭');
  await p2.locator('#c-fw').selectOption('가산세');
  await p2.locator('#c-go').click();
  await expect(p.locator('#bk-n')).toHaveText('1');
  await expect(p.locator('#cf-desc')).toHaveValue('고치던 설명');
  await p2.close();
});

test('[BH-domain-groups-056] 흐린 새 분류 행의 상세 — 바구니 · 신청 중의 배지 · 안내 · 단추', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  // 앞 시험이 담은 ‘보강두탭’
  await go(p);
  await p.locator('#rows tr.pend').filter({ hasText: '보강두탭' }).click();
  await expect(panel(p).locator('.rp-head .badge')).toHaveText(['기관', '도메인분류', '바구니']);
  await expect(panel(p).locator('.kv')).toContainText('가산세');
  await expect(panel(p).getByRole('link', { name: '바구니 열기' })).toHaveAttribute('href', '/dictionary?basket=1');
  await emptyBasket(p);
  const doc = await requestDict(BASE, '신청 중 분류', [addClass('보강신청중', '가산세', (await grp(USE)).id)], 'none');
  await go(p);
  await p.locator('#rows tr.pend').filter({ hasText: '보강신청중' }).click();
  await expect(panel(p).locator('.rp-head .badge')).toHaveText(['기관', '도메인분류', /신청 중/]);
  await expect(panel(p)).toContainText('최종 승인되면 분류가 등록되고 이 그룹 아래 ‘유효’로 바뀝니다.');
  await panel(p).getByRole('link', { name: '신청 내용 보기' }).click();
  await expect(p).toHaveURL(new RegExp(`/approvals\\?.*${doc.id}`));
});

test('[BH-domain-groups-052][BH-domain-groups-055] 폼을 연 사이 다른 사람이 신청하면 담지 않고 이유를 알린 뒤 폼을 닫는다', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await emptyBasket(p);
  for (const [name, kind] of [['보강가', 'chg'], ['보강나', 'unuse']] as const) {
    const c = await cls(name);
    await go(p, `?sel=${c.id}`);
    await p.locator(kind === 'chg' ? '#c-chg' : '#c-unuse').click();
    await p.locator(kind === 'chg' ? '#cf-desc' : '#cu-why').fill('내 입력');
    const doc = await requestDict(BASE, `${name} 남의 신청`, [{ kind: 'class', op: 'change', id: c.id, ver: c.ver, name, after: { description: '남의 설명' } } as unknown as Item], 'none');
    await p.locator(kind === 'chg' ? '#cf-go' : '#cu-go').click();
    await expect(toastWith(p, `${doc.id}에서 이 분류를 신청 중(변경) — 결재가 끝난 뒤 다시 담으세요`)).toBeVisible();
    await expect(panel(p).locator('#cf')).toHaveCount(0);
    await expect(p.locator('#bk-n')).toHaveCount(0);
  }
});
