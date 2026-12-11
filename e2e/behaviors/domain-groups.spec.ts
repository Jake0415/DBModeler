// 도메인 그룹 · 분류 E2E(T-P3-303) — SC-17 · 목업 docs/ux/mockups/domain-groups.html + docs/impl/trace/behaviors/domain-groups.json · BH-dictionary-144.
// - 서버 T-P3-302(도메인 그룹 API · 분류 신청 · 반영)가 있어야 돈다.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드에서 다시 만든다. 자료는 API · 화면으로만 만든다(DB 직접 넣기 없음).
// - 단위 시험만: 026 ~ 029 · 047 ~ 051 · 061(verify unit). 017의 ‘시드 이름만 있는 흐린 도메인’은 실제 사전에는 없다.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { testPassword } from '../fixtures/dict-data';
import { APPROVER, apiLogin, gotoIdle, ok, pageAs, requestDict, toastWith, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
resetScenarioBeforeAll();

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const URL_ = '/domain-groups';
interface Cls {
  id: string;
  ver: number;
  name: string;
  src: string;
  fw: string;
  status: string;
  domainCount: number;
}
interface Grp {
  id: string;
  rev: number;
  name: string;
  src: string;
  status: string;
  classes: Cls[];
}
const api: Record<string, APIRequestContext> = {};
const as = async (id: string) => (api[id] ??= await apiLogin(BASE, id));
const pages = new Map<string, Page>();
const pg = async (browser: Browser, id: string) => {
  if (!pages.has(id)) pages.set(id, await pageAs(browser, BASE, id));
  return pages.get(id)!;
};
const key = () => ({ 'Idempotency-Key': randomUUID() });
const G: Record<string, Grp> = {};
const all = async (): Promise<Grp[]> => (await ok<{ items: Grp[] }>(await (await as('tda')).get('/api/v1/domain-groups'), '그룹 목록')).items;
const grp = async (name: string): Promise<Grp> => {
  const g = (await all()).find((x) => x.name === name);
  if (!g) throw new Error(`그룹이 없습니다: ${name}`);
  return (G[name] = g);
};
const cls = async (name: string): Promise<Cls> => {
  const c = (await all()).flatMap((g) => g.classes).find((x) => x.name === name);
  if (!c) throw new Error(`분류가 없습니다: ${name}`);
  return c;
};
const mkGroup = async (name: string) => {
  await ok(await (await as('tda')).post('/api/v1/domain-groups', { headers: key(), data: { name, description: `${name} 설명`, why: '시험 준비' } }), `그룹 ${name}`);
  return grp(name);
};
/** 분류 신청 항목 — 계약 ApprovalClassItem */
const addClass = (name: string, fw: string, groupId: string) => ({ kind: 'class', op: 'add', name, after: { name, fw, groupId, description: `${name} 설명` } }) as unknown as Item;
const auditText = async () => JSON.stringify(await ok<unknown>(await (await as('tda')).get('/api/v1/audit/events'), '감사 로그'));

const row = (p: Page, id: string) => p.locator(`#rows tr[data-id="${id}"]`);
const panel = (p: Page) => p.locator('#pn-detail');
const foot = (p: Page) => panel(p).locator('.rp-foot');
const q = (p: Page) => new URL(p.url()).searchParams;
/** 결재함에 열린 문서 번호 — 결재함은 ?doc=을 ?sel=로 바꾼다(목업 approvals.html 966줄) */
const openedDoc = (p: Page): string => {
  const id = q(p).get('doc') ?? q(p).get('sel');
  expect(id).toMatch(/^REQ-/);
  return id!;
};
const go = async (p: Page, search = '') => {
  await gotoIdle(p, URL_ + search);
  await expect(p.locator('#rows tr[data-t="g"]').first()).toBeVisible();
};
/** 바구니 비우기 — 화면의 바구니는 이 브라우저 저장소다 */
const emptyBasket = async (p: Page) => {
  await gotoIdle(p, '/dictionary?basket=1');
  const del = p.locator('#q-body [data-del]');
  while (await del.count()) await del.first().click();
};
const USE = '시험쓰는그룹';
const EMPTY = '시험빈그룹';
const OFF = '시험중지그룹';
const C_USE = '시험가동';
const C_FREE = '시험감면';
let openDoc = '';

test.beforeAll('그룹 · 분류 · 도메인', async () => {
  test.setTimeout(240_000);
  const use = await mkGroup(USE);
  await mkGroup(EMPTY);
  const off = await mkGroup(OFF);
  await ok(await (await as('tda')).post(`/api/v1/domain-groups/${off.id}/status`, { headers: { 'If-Match': String(off.rev) }, data: { status: 'retired', why: '시험 준비' } }), '사용 중지');
  await requestDict(BASE, '분류 준비', [
    addClass(C_USE, '가동률', use.id),
    addClass(C_FREE, '감면율', use.id),
    { key: 'd1', kind: 'domain', op: 'add', name: `${C_USE}C3`, abbr: '', after: { dataType: 'CHAR', length: 3, groupId: use.id } },
  ]);
  openDoc = (await requestDict(BASE, '신청 중 분류', [addClass('시험신청중', '감소율', use.id)], 'none')).id;
});
test.afterAll(async () => {
  for (const p of pages.values())
    await p
      .context()
      .close()
      .catch(() => undefined);
  for (const c of Object.values(api)) await c.dispose();
});

test('[SC-17][MS-domain-groups-1][BH-domain-groups-001][BH-domain-groups-005][BH-domain-groups-010] DA — 머리 배지 · 표 · 결과 줄', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await go(p);
  const L = await all();
  await expect(p.locator('h1')).toHaveText('도메인 그룹 · 분류');
  await expect(p.locator('#sum')).toHaveText(`공통 그룹 ${L.filter((g) => g.src === 'common').length} · 기관 그룹 ${L.filter((g) => g.src === 'org').length}`);
  await expect(p.getByRole('button', { name: '그룹 추가' })).toBeVisible();
  await expect(p.locator('#lh')).toHaveText(`그룹 ${L.length}개 · 분류 ${L.reduce((n, g) => n + g.classes.length, 0)}개 · 신청 중 · 바구니 분류 1개 · 그룹 순`);
  const g = await grp(USE);
  await expect(row(p, g.id).locator('td')).toHaveText([USE, '—', `${USE} 설명`, '기관', /^유효 \+신청 1$/, '2', '1', '0']);
  const c = await cls(C_USE);
  await expect(row(p, c.id).locator('td')).toHaveText([C_USE, '가동률', `${C_USE} 설명`, '기관', '유효', '—', '1', '0']);
  await expect(p.locator('#rows tr.pend')).toContainText(`신청 중 ${openDoc}`);
  await expect(row(p, (await grp(OFF)).id)).toHaveClass(/\boff\b/);
});

test('[MS-domain-groups-2][BH-domain-groups-003][BH-domain-groups-004][BH-domain-groups-018][BH-domain-groups-062] 역할마다 보이는 단추 — 모델러는 그룹 추가가 없고, 기관 담당자는 둘 다 없다', async ({ browser }) => {
  const use = await grp(USE);
  for (const [who, group, request] of [['tda', 1, 1], ['tmod', 0, 1], ['town', 0, 0]] as const) {
    const p = await pg(browser, who);
    await go(p, `?sel=${use.id}`);
    await expect(p.locator('#b-gadd')).toHaveCount(group);
    await expect(p.locator('#b-cadd')).toHaveCount(request);
    await expect(p.locator('#b-basket')).toHaveCount(request);
    await expect(panel(p).locator('h2')).toHaveText(USE);
    await expect(foot(p).getByRole('button')).toHaveCount(group * 2);
    if (!group) await expect(foot(p)).toHaveText('조회 전용 — 도메인 그룹 직접 관리는 DA만 할 수 있습니다');
  }
});

test('[BH-domain-groups-006][BH-domain-groups-007] 펼침 단추 · 화살표 · 모두 펼치기 · 접기', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await go(p);
  const g = await grp(USE);
  const c = row(p, (await cls(C_USE)).id);
  const tw = p.locator(`[data-tw="${g.id}"]`);
  await tw.click();
  await expect(c).toHaveCount(0);
  await expect(tw).toBeFocused();
  await row(p, g.id).focus();
  await p.keyboard.press('ArrowRight');
  await expect(c).toBeVisible();
  await expect(row(p, g.id)).toBeFocused();
  await p.keyboard.press('ArrowLeft');
  await expect(c).toHaveCount(0);
  await expect(p.locator(`[data-tw="${(await grp(EMPTY)).id}"]`)).toBeHidden();
  await p.locator('#x-open').click();
  await expect(c).toBeVisible();
  await p.locator('#x-close').click();
  await expect(p.locator('#rows tr[data-t="c"]')).toHaveCount(0);
  await p.locator('#dg-q').fill(C_USE);
  await expect(c).toBeVisible();
  await p.locator('#dg-q').fill('');
  await p.getByRole('button', { name: '신청 중 · 바구니' }).click();
  await expect(p.locator('#rows tr.pend')).toHaveCount(1);
});

test('[BH-domain-groups-008][BH-domain-groups-009][BH-domain-groups-010][BH-domain-groups-011][BH-domain-groups-013] 검색 · 칩 · 주소 · 빈 결과', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await go(p);
  const names = p.locator('#rows tr[data-t="c"] td.nm');
  await p.locator('#dg-q').fill(USE);
  await expect(names).toHaveText([C_USE, C_FREE]);
  await p.locator('#dg-q').fill('감면율');
  await expect(names).toHaveText([C_FREE]);
  await p.locator('#dg-q').fill('ㅅㅎㄱㄷ');
  await expect(names).toHaveText([C_USE]);
  await p.locator('#dg-q').fill('시험 가동');
  await expect(names).toHaveText([C_USE]);
  await p.getByRole('group', { name: '출처' }).getByRole('button', { name: '기관' }).click();
  await p.getByRole('group', { name: '상태' }).getByRole('button', { name: '유효' }).click();
  await row(p, (await cls(C_USE)).id).click();
  await expect.poll(() => [q(p).get('q'), q(p).get('src'), q(p).get('st'), q(p).get('sel')]).toEqual(['시험 가동', '기관', '사용', (await cls(C_USE)).id]);
  await p.reload();
  await expect(names).toHaveText([C_USE]);
  await expect(panel(p).locator('h2')).toHaveText(C_USE);
  await expect(p.locator('#lh')).toContainText('그룹 1개 · 분류 1개 (전체 그룹');
  await p.getByRole('button', { name: '검색: 시험 가동 필터 지우기' }).click();
  await expect(p.getByRole('button', { name: '출처: 기관 필터 지우기' })).toBeFocused();
  await p.locator('#lh').getByRole('button', { name: '모두 지우기' }).click();
  await expect(p.locator('#dg-q')).toBeFocused();
  await p.locator('#dg-q').fill('없는그룹');
  await expect(p.locator('#rows')).toContainText('필터에 맞는 그룹 · 분류가 없습니다');
  await expect(p.locator('#list-live')).toHaveText('그룹 0개, 분류 0개');
  await p.locator('#rows').getByRole('button', { name: '모두 지우기' }).click();
  await expect(names.first()).toBeVisible();
  // 새 분류 행의 선택은 주소에 남지 않는다
  await p.locator('#rows tr.pend').click();
  await expect(panel(p)).toContainText(`${openDoc} 결재 중`);
  await expect.poll(() => q(p).get('sel')).toBeNull();
});

test('[BH-domain-groups-015][BH-domain-groups-017][BH-domain-groups-019][BH-domain-groups-057] 그룹 상세 — 수 · 분류 · 도메인 링크 · 막힌 이유 · 닫기', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await go(p);
  await row(p, (await grp(USE)).id).click();
  await expect(panel(p).locator('.rp-head .badge')).toHaveText(['기관', '도메인 그룹', '유효']);
  await expect(panel(p).locator('.kv dd')).toHaveText([`${USE} 설명`, '2개 (유효 2)', '1개', '0개']);
  await expect(panel(p).locator('.logl').first()).toContainText(`${C_USE} ↔ 형식단어 가동률`);
  const link = panel(p).getByRole('link', { name: `${C_USE}C3` });
  await expect(link).toHaveAttribute('href', /^\/dictionary\?sel=/);
  await expect(panel(p).locator('#g-log')).toContainText('그룹 추가');
  await expect(p.locator('#g-unuse')).toBeDisabled();
  await expect(foot(p)).toContainText(`사용 중인 분류 2개(${C_USE}, ${C_FREE})가 있어 사용 중지로 바꿀 수 없습니다 — 분류를 먼저 정리하세요`);
  await row(p, (await grp(EMPTY)).id).click();
  await expect(panel(p)).toContainText('이 그룹에 속한 도메인이 아직 없습니다.');
  await panel(p).getByRole('button', { name: '상세 닫기 — 그룹 · 분류는 그대로' }).click();
  await expect(panel(p)).toBeHidden();
  await expect.poll(() => q(p).get('sel')).toBeNull();
  // 도메인 링크는 사전의 그 항목으로
  await row(p, (await grp(USE)).id).click();
  await link.click();
  await expect(p.getByRole('complementary', { name: '항목 상세' })).toContainText(`${C_USE}C3`);
});

test('[BH-domain-groups-016][BH-domain-groups-037] 공통 그룹 · 공통 분류는 조회 전용', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  const g = (await all()).find((x) => x.src === 'common' && x.classes.length)!;
  await go(p, `?sel=${g.id}`);
  await expect(panel(p)).toContainText('공통 표준(행안부) — 그룹 자체는 조회 전용입니다. 이 그룹 아래에 기관 분류는 신청할 수 있습니다(정책).');
  await expect(p.locator('#g-edit')).toBeDisabled();
  await expect(p.locator('#g-unuse')).toBeDisabled();
  await expect(foot(p)).toContainText('공통(행안부) 표준은 조회 전용입니다');
  await row(p, g.classes[0]!.id).click();
  await expect(panel(p)).toContainText('공통표준 원문(행안부) — 기관에서 바꾸거나 사용 중지로 돌릴 수 없습니다. 바꾸려면 공통표준 관리에서 새 판으로 신청합니다.');
  await expect(foot(p)).toHaveText('공통표준 원문 — 공통표준 관리에서 새 판 신청');
});

test('[BH-domain-groups-022][BH-domain-groups-024][BH-domain-groups-025][BH-domain-groups-030][BH-domain-groups-035] 그룹 추가 — 빈 칸 · 글자 수 · Esc · 저장 · 기록 · 감사', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await go(p);
  const add = p.getByRole('button', { name: '그룹 추가' });
  await add.click();
  const d = p.getByRole('dialog', { name: '도메인 그룹 추가' });
  await expect(d).toContainText('결재 없이 바로 반영됩니다. 변경 사유는 그룹 변경 기록과 감사 로그에 남습니다.');
  await expect(d.locator('#g-name')).toBeFocused();
  await expect(d.locator('#g-name')).toHaveAttribute('maxlength', '40');
  await expect(d.locator('#g-go')).toBeDisabled();
  await expect(d).toContainText('그룹명 · 설명 · 변경 사유를 입력해야 저장할 수 있습니다');
  await d.locator('#g-desc').fill('가'.repeat(501));
  await expect(d.locator('#g-cnt')).toHaveText('501/500');
  await expect(d.locator('#g-cnt')).toHaveClass(/over/);
  await p.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await add.click();
  await d.locator('#g-name').fill('시험새그룹');
  await d.getByRole('button', { name: '취소' }).click();
  expect((await all()).some((g) => g.name === '시험새그룹')).toBe(false);
  await add.click();
  await d.locator('#g-name').fill('시험새그룹');
  await d.locator('#g-desc').fill('새 설명');
  await d.locator('#g-why').fill('기관 사전 초기 구성');
  await d.locator('#g-go').click();
  await expect(toastWith(p, '도메인 그룹 ‘시험새그룹’을 추가했습니다 — 변경 기록에 남겼습니다')).toBeVisible();
  await expect(panel(p).locator('h2')).toHaveText('시험새그룹');
  await expect(panel(p).locator('#g-log')).toContainText(/그룹 추가 · 시험새그룹.*기관 사전 초기 구성/);
  expect(await auditText()).toContain('시험새그룹');
});

test('[BH-domain-groups-022][BH-domain-groups-023][BH-domain-groups-031] 그룹 수정 — 이름 바꾸기 · 쓰는 그룹은 설명만', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  const g = await grp('시험새그룹');
  await go(p, `?sel=${g.id}`);
  await p.locator('#g-edit').click();
  let d = p.getByRole('dialog', { name: '도메인 그룹 수정 — 시험새그룹' });
  await expect(d.locator('#g-name')).toHaveValue('시험새그룹');
  await expect(d.locator('#g-desc')).toHaveValue('새 설명');
  await d.locator('#g-name').fill('시험고친그룹');
  await d.locator('#g-desc').fill('고친 설명');
  await d.locator('#g-why').fill('이름 정리');
  await d.locator('#g-go').click();
  await expect(toastWith(p, '도메인 그룹 ‘시험고친그룹’을 수정했습니다')).toBeVisible();
  await expect(panel(p).locator('#g-log')).toContainText('그룹 수정(이름 시험새그룹 → 시험고친그룹 · 설명)');
  expect(await auditText()).toContain('시험고친그룹');
  await row(p, (await grp(USE)).id).click();
  await p.locator('#g-edit').click();
  d = p.getByRole('dialog', { name: `도메인 그룹 수정 — ${USE}` });
  await expect(d.locator('#g-name')).toBeDisabled();
  await expect(d.locator('#g-desc')).toBeFocused();
  await expect(d).toContainText('분류 2개 · 도메인 1개가 이 그룹 이름으로 묶여 있어 이름은 바꿀 수 없습니다(도메인의 도메인 그룹 값이 이름으로 저장됨) — 설명만 고칠 수 있습니다');
  await d.getByRole('button', { name: '취소' }).click();
});

test('[BH-domain-groups-031] 그사이 다른 사람이 바꾼 그룹 — 저장하지 않고 다시 읽은 뒤 저장할 수 있다', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  const g = await grp('시험고친그룹');
  await go(p, `?sel=${g.id}`);
  await p.locator('#g-edit').click();
  await p.locator('#g-desc').fill('내 설명');
  await p.locator('#g-why').fill('사유');
  await ok(await (await as('tda')).patch(`/api/v1/domain-groups/${g.id}`, { headers: { 'If-Match': String(g.rev) }, data: { name: g.name, description: '남의 설명', why: '다른 탭' } }), '남의 수정');
  await p.locator('#g-go').click();
  await expect(toastWith(p, '그사이 다른 사람이 이 그룹을 바꿨습니다')).toBeVisible();
  await expect(p.locator('#g-desc')).toHaveValue('내 설명');
  await p.locator('#g-go').click();
  await expect(toastWith(p, '도메인 그룹 ‘시험고친그룹’을 수정했습니다')).toBeVisible();
});

test('[BH-domain-groups-021][BH-domain-groups-033][BH-domain-groups-034][BH-domain-groups-035] 사용 중지 · 다시 사용', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  const g = await grp('시험고친그룹');
  await go(p, `?sel=${g.id}`);
  await p.locator('#g-unuse').click();
  let d = p.getByRole('dialog', { name: '그룹 사용 중지 — 시험고친그룹' });
  await expect(d).toContainText('사용 중지된 그룹에는 새 분류를 신청할 수 없습니다. 분류가 없는 그룹만 사용 중지할 수 있습니다.');
  await expect(d.locator('#s-why')).toBeFocused();
  await expect(d.locator('#s-go')).toBeDisabled();
  await expect(d).toContainText('변경 사유를 입력해야 저장할 수 있습니다');
  await p.keyboard.press('Escape');
  await expect(d).toBeHidden();
  expect((await grp('시험고친그룹')).status).toBe('active');
  await p.locator('#g-unuse').click();
  await d.locator('#s-why').fill('안 씀');
  await d.locator('#s-go').click();
  await expect(toastWith(p, '도메인 그룹 ‘시험고친그룹’ → 사용 중지')).toBeVisible();
  expect((await grp('시험고친그룹')).status).toBe('retired');
  await expect(p.locator('#g-unuse')).toHaveCount(0);
  await p.locator('#g-reuse').click();
  d = p.getByRole('dialog', { name: '그룹 다시 사용 — 시험고친그룹' });
  await expect(d).toContainText('다시 사용하면 이 그룹에 분류를 신청할 수 있습니다.');
  await d.locator('#s-why').fill('다시 씀');
  await d.locator('#s-go').click();
  await expect(toastWith(p, '도메인 그룹 ‘시험고친그룹’ → 유효')).toBeVisible();
  await expect(panel(p).locator('#g-log')).toContainText('그룹 사용 중지');
  expect(await auditText()).toContain('다시 씀');
});

test('[BH-domain-groups-034] 사용 중지 창이 열린 사이 분류가 신청됨 — 저장하지 않고 이유를 알리고 닫는다', async ({ browser }) => {
  test.setTimeout(60_000);
  const p = await pg(browser, 'tda');
  const g = await mkGroup('시험경합그룹');
  await go(p, `?sel=${g.id}`);
  await p.locator('#g-unuse').click();
  await p.locator('#s-why').fill('안 씀');
  await requestDict(BASE, '경합 분류', [addClass('시험경합', '감축량', g.id)], 'none');
  await p.locator('#s-go').click();
  // 앞부분은 서버 문구에 따라 다르다 — 계약 예시 ‘신청 중인 분류가 …’, rules ‘신청 중 · 바구니 분류 n개(이름)가 …’
  await expect(toastWith(p, '이 그룹을 가리킵니다')).toBeVisible();
  await expect(p.getByRole('dialog')).toBeHidden();
  expect((await grp('시험경합그룹')).status).toBe('active');
  // 신청 중 분류가 가리키면 흐려진다
  await expect(p.locator('#g-unuse')).toBeDisabled();
});

test('[BH-domain-groups-032][BH-domain-groups-063] 다른 탭에서 사용자가 바뀐 뒤 저장 · 담기 — 처리하지 않고 안내', async ({ browser }) => {
  for (const kind of ['group', 'class'] as const) {
    const p = await pageAs(browser, BASE, 'tda');
    try {
      await go(p);
      if (kind === 'group') {
        await p.getByRole('button', { name: '그룹 추가' }).click();
        await p.locator('#g-name').fill('시험안됨');
        await p.locator('#g-desc').fill('설명');
        await p.locator('#g-why').fill('사유');
      } else {
        await p.getByRole('button', { name: '분류 추가 신청' }).click();
        await p.locator('#c-name').fill('시험안됨');
        await p.locator('#c-fw').selectOption('가산금');
      }
      const login = await p.context().request.post('/api/v1/auth/login', { data: { id: 'tmulti', password: testPassword() } });
      expect(login.status()).toBe(200);
      await p.locator(kind === 'group' ? '#g-go' : '#c-go').click();
      const t = toastWith(p, /다른 탭에서 사용자가 바뀌었습니다\(지금 .+\) — 새로고침한 뒤 다시 처리하세요/);
      await expect(t).toBeVisible();
      await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
      await expect(p.locator('#rows')).not.toContainText('시험안됨');
    } finally {
      await p.context().close();
    }
  }
  expect((await all()).some((g) => g.name === '시험안됨')).toBe(false);
});

test('[BH-domain-groups-032] 그룹 관리 권한이 없는 계정의 저장 요청은 서버가 거절한다', async () => {
  const r = await (await as('tmod')).post('/api/v1/domain-groups', { headers: key(), data: { name: '시험거절', description: 'd', why: 'w' } });
  expect(r.status()).toBe(403);
  expect((await all()).some((g) => g.name === '시험거절')).toBe(false);
});

test('[BH-domain-groups-036][BH-domain-groups-039][BH-domain-groups-041] 분류 상세 — 칸 · 하단 단추 · 막힌 이유', async ({ browser }) => {
  const c = await cls(C_USE);
  const p = await pg(browser, 'tmod');
  await go(p);
  await row(p, c.id).click();
  await expect(panel(p).locator('.rp-head .badge')).toHaveText(['기관', '도메인분류', '유효']);
  await expect(panel(p).locator('.rp-head')).toContainText(`${USE} 그룹 · ${c.id} · V1`);
  await expect(panel(p).locator('.kv')).toContainText(`예: ${C_USE}C8 · ${C_USE}V100`);
  await expect(panel(p).locator('.kv').getByRole('link')).toHaveAttribute('href', /^\/approvals\?doc=REQ-/);
  await expect(panel(p)).toContainText(`용어의 끝 단어가 가동률이면 이 분류의 도메인(${C_USE}…)을 써야 합니다.`);
  await expect(panel(p).getByRole('link', { name: `${C_USE}C3` })).toBeVisible();
  await expect(panel(p)).toContainText('이 분류의 도메인을 쓰는 용어 0없음');
  await expect(panel(p).locator('#c-hist')).toContainText(/신규 · REQ-/);
  await expect(p.locator('#c-chg')).toBeEnabled();
  await expect(p.locator('#c-unuse')).toBeDisabled();
  await expect(foot(p)).toContainText(`사용 중지: 도메인 1개(${C_USE}C3)가 이 분류를 써서 사용 중지로 바꿀 수 없습니다`);
  const o = await pg(browser, 'town');
  await go(o, `?sel=${c.id}`);
  await expect(foot(o)).toHaveText('조회 전용 — 분류 변경 · 사용 중지 신청은 모델러 · 업무 담당자 · DA만 할 수 있습니다');
});

test('[BH-domain-groups-043][BH-domain-groups-044][BH-domain-groups-045][BH-domain-groups-053] 변경 폼 — 잠긴 이름 · 형식단어 목록 · 취소', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await go(p, `?sel=${(await cls(C_USE)).id}`);
  await p.locator('#c-chg').click();
  await expect(panel(p).locator('#cf')).toContainText('바뀐 칸만 담깁니다(초록 칸). 도메인 신청과 같은 결재(DA → 최종 승인)로 반영됩니다.');
  await expect(panel(p).locator('#cf')).toContainText('공통 그룹으로도 옮길 수 있습니다(정책)');
  await expect(p.locator('#b-cadd')).not.toHaveClass(/primary/);
  await expect(p.locator('#cf-name')).toBeDisabled();
  await expect(p.locator('#cf-name-h')).toHaveText(`도메인 1개(${C_USE}C3)의 이름이 분류명으로 시작해 분류명은 바꿀 수 없습니다(연결 형식단어 · 도메인 그룹 · 설명만)`);
  await expect(p.locator('#cf-fw')).toBeFocused();
  const opt = (w: string) => p.locator(`#cf-fw option[value="${w}"]`);
  await expect(opt('가동률')).toHaveText('가동률 — 이 분류(현재)');
  await expect(opt('감면율')).toHaveText(`감면율 — 분류 ‘${C_FREE}’에 연결됨`);
  await expect(opt('가산금')).toHaveText('가산금 — 연결 안 됨');
  await expect(p.locator('#cf-fw-h')).toContainText('연결 안 된 형식단어:');
  await expect(p.locator('#cf-fw-h')).toContainText('목록에 없으면 단어를 형식단어 Y로 먼저 신청하세요.');
  const groups = await p.locator('#cf-group option').allTextContents();
  expect(groups).not.toContain(OFF);
  expect(groups.some((x) => x.endsWith(' (공통)'))).toBe(true);
  await p.locator('#cf-x').click();
  await expect(panel(p).locator('#cf')).toHaveCount(0);
  await expect(p.locator('#c-chg')).toBeFocused();
});

test('[BH-domain-groups-038][BH-domain-groups-042][BH-domain-groups-043][BH-domain-groups-046][BH-domain-groups-052] 변경 담기 — 바뀐 칸 표시 · 검사 · 담기 · 고쳐 담기', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await emptyBasket(p);
  await go(p, `?sel=${(await cls(C_FREE)).id}`);
  await p.locator('#c-chg').click();
  await expect(p.locator('#cf-name')).toBeFocused();
  await expect(p.locator('#cf-probs')).toHaveText('막힘 · 바뀐 칸이 없습니다');
  await expect(p.locator('#cf-go')).toBeDisabled();
  await p.locator('#cf-name').fill('시험할인');
  await expect(p.locator('#cf .field.chg')).toContainText('바뀜');
  await expect(p.locator('#cf-name-h')).toHaveText('도메인명 = 분류명 + 타입 + 길이 — 예: 시험할인C8');
  await expect(p.locator('#cf-probs')).toHaveText('검사 통과 — 바구니에 담을 수 있습니다');
  await p.locator('#cf-fw').selectOption('가동률');
  await expect(p.locator('#cf-probs')).toContainText(`주의 · ‘가동률’은 이미 분류 ‘${C_USE}’에 연결됨`);
  await p.locator('#cf-fw').selectOption('감면율');
  await p.locator('#cf-go').click();
  await expect(toastWith(p, `분류 ‘${C_FREE}’의 변경(분류명)을 바구니에 담았습니다`)).toBeVisible();
  await expect(panel(p)).toContainText('바구니에 변경으로 담김 — 아직 신청 전');
  await expect(panel(p)).toContainText('[변경 담기]로 다시 고치면 바구니의 변경 내용이 바뀝니다.');
  // 변경 이력(#c-hist)의 .diff는 뺀다 — 바구니에 담긴 변경만
  await expect(panel(p).locator(':not(#c-hist *).diff')).toHaveText(`분류명: ${C_FREE} → 시험할인`);
  await expect(foot(p)).toContainText('바구니에 변경으로 담겨 있습니다 — 바구니에서 빼야 사용 중지를 담을 수 있습니다');
  // 오른쪽 아래 알림이 패널 하단 단추를 가린다(목업과 같은 자리) — 닫고 누른다
  await p.locator('#toasts .tclose').first().click();
  await expect(p.locator('#toasts .toast')).toHaveCount(0);
  await p.locator('#c-chg').click();
  await expect(p.locator('#cf-name')).toHaveValue('시험할인');
  await p.locator('#cf-name').fill(C_FREE);
  await p.locator('#cf-desc').fill('고친 설명');
  await p.locator('#cf-go').click();
  await expect(toastWith(p, `바구니의 분류 ‘${C_FREE}’의 변경 내용을 고쳤습니다 — 설명`)).toBeVisible();
  await expect(p.locator('#bk-n')).toHaveText('1');
  await expect(p.locator('#lh')).toContainText('변경 · 사용 중지 신청 중 · 바구니 1개');
});

test('[BH-domain-groups-040][BH-domain-groups-054][BH-domain-groups-055] 사용 중지 담기 — 사유 · 담긴 뒤', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await emptyBasket(p);
  await go(p, `?sel=${(await cls(C_FREE)).id}`);
  await p.locator('#c-unuse').click();
  await expect(p.locator('#cu-why')).toBeFocused();
  await expect(p.locator('#cf')).toContainText('반영되면 이 분류로 새 도메인을 만들 수 없고, 형식단어 감면율는 연결 안 된 상태가 됩니다. 결재(DA → 최종 승인)를 거쳐 반영됩니다.');
  await expect(p.locator('#cu-probs')).toHaveText('검사 통과 — 바구니에 담을 수 있습니다');
  await expect(p.locator('#cu-go')).toBeDisabled();
  await expect(foot(p)).toContainText('사용 중지 사유를 입력해야 담을 수 있습니다');
  await p.locator('#cu-why').fill('쓰지 않음');
  await p.locator('#cu-go').click();
  const t = toastWith(p, `분류 ‘${C_FREE}’의 사용 중지를 바구니에 담았습니다 — 결재가 끝나면 반영됩니다`);
  await expect(t).toBeVisible();
  await expect(panel(p)).toContainText('바구니에 사용 중지로 담김 — 아직 신청 전 · 사유: 쓰지 않음');
  await expect(p.locator('#c-chg')).toBeDisabled();
  await expect(p.locator('#c-unuse')).toBeDisabled();
  await expect(foot(p)).toContainText('바구니에 사용 중지로 담겨 있습니다 — 바구니에서 빼야 변경을 담을 수 있습니다');
  await t.getByRole('button', { name: '바구니 열기' }).click();
  await expect(p.locator('#q-body tr[data-key]')).toContainText(C_FREE);
});

test('[BH-domain-groups-002][BH-domain-groups-056][BH-domain-groups-058][BH-domain-groups-059][BH-domain-groups-060][BH-domain-groups-063][BH-domain-groups-064] 분류 추가 신청 — 창 · 검사 · 담기 · 바구니', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  await emptyBasket(p);
  const g = await grp(EMPTY);
  await go(p, `?sel=${g.id}`);
  await expect(p.locator('#bk-n')).toHaveCount(0);
  const add = p.getByRole('button', { name: '분류 추가 신청' });
  await add.click();
  const d = p.getByRole('dialog', { name: '도메인분류 추가 신청' });
  await expect(d).toContainText('분류는 도메인과 같은 결재로 등록됩니다. 바구니에 담아 도메인 신청과 함께 올리면 분류 → 도메인 순서로 반영됩니다.');
  await expect(d.locator('#c-name')).toBeFocused();
  await expect(d.locator('#c-name')).toHaveAttribute('maxlength', '20');
  await expect(d.locator('#c-group')).toHaveValue(g.id);
  await expect(d.locator('#c-group')).not.toContainText(OFF);
  await expect(d.locator('#c-fw-h')).toContainText(/연결 안 된 형식단어 \d+개:/);
  await expect(d.getByRole('link', { name: '단어 신청 열기' })).toHaveAttribute('href', '/dictionary?basket=1');
  await expect(d.locator('#c-go')).toBeDisabled();
  await expect(d).toContainText('분류명을 입력하세요');
  await d.locator('#c-name').fill('시험가산');
  await expect(d.locator('#c-name-h')).toHaveText('도메인명 = 분류명 + 타입 + 길이 — 예: 시험가산C8, 시험가산V100');
  await expect(d.locator('#c-probs')).toContainText('막힘 · 연결 형식단어가 비어 있음');
  await expect(d.locator('#c-go')).toBeDisabled();
  await d.locator('#c-fw').selectOption('가동률');
  await expect(d.locator('#c-probs')).toContainText('주의 · ‘가동률’은 이미 분류');
  await d.locator('#c-fw').selectOption('가산금');
  await expect(d.locator('#c-probs')).toHaveText('검사 통과 — 바구니에 담을 수 있습니다');
  await p.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await expect(p.locator('#bk-n')).toHaveCount(0);
  await add.click();
  await d.locator('#c-name').fill('시험가산');
  await d.locator('#c-fw').selectOption('가산금');
  await d.locator('#c-go').click();
  await expect(toastWith(p, '분류 ‘시험가산’을 바구니에 담았습니다 — 도메인 신청과 함께 결재하면 순서대로 반영됩니다')).toBeVisible();
  await expect(d).toBeHidden();
  await expect(panel(p)).toBeHidden();
  const mine = p.locator('#rows tr.pend').filter({ hasText: '시험가산' });
  await expect(mine).toContainText('바구니');
  await mine.click();
  await expect(panel(p)).toContainText('내 바구니에 담김 — 아직 신청 전');
  await expect(panel(p)).toContainText('도메인 신청과 함께 결재하면 분류 → 도메인 순서대로 반영됩니다. 같은 이름의 분류는 다시 담을 수 없습니다.');
  await p.locator('#rows tr.pend').filter({ hasText: openDoc }).click();
  await expect(panel(p)).toContainText(`${openDoc} 결재 중`);
  await expect(panel(p).getByRole('link', { name: '신청 내용 보기' })).toHaveAttribute('href', `/approvals?doc=${openDoc}`);
  await expect(p.locator('#b-basket')).toContainText('1');
  await p.locator('#b-basket').click();
  await expect(p).toHaveURL(/\/dictionary\?basket=1/);
  await expect(p.locator('#q-body tr[data-key]')).toContainText('시험가산');
});

test('[BH-domain-groups-014][BH-domain-groups-020] 다른 탭에서 바구니가 바뀌면 다시 그린다 · 바구니 분류가 가리키는 그룹은 사용 중지할 수 없다', async ({ browser }) => {
  const p = await pg(browser, 'tda');
  await emptyBasket(p);
  const g = await grp(EMPTY);
  await go(p, `?sel=${g.id}`);
  await expect(p.locator('#g-unuse')).toBeEnabled();
  const p2 = await p.context().newPage();
  await go(p2, `?sel=${g.id}`);
  await p2.getByRole('button', { name: '분류 추가 신청' }).click();
  await p2.locator('#c-name').fill('시험두탭');
  await p2.locator('#c-fw').selectOption('가산금');
  await p2.locator('#c-go').click();
  await expect(p.locator('#bk-n')).toHaveText('1');
  await expect(p.locator('#rows tr.pend').filter({ hasText: '시험두탭' })).toBeVisible();
  await expect(p.locator('#g-unuse')).toBeDisabled();
  await expect(foot(p)).toContainText('신청 중 · 바구니 분류 1개(시험두탭)가 이 그룹을 가리킵니다');
  await p2.close();
});

test('[BH-domain-groups-012] 바구니의 분류가 가리키는 그룹이 없을 때', async ({ browser }) => {
  // 그룹은 지울 수 없다 — 앞선 시험이 담은 바구니 행(이 브라우저 저장소)의 그룹만 없는 것으로 바꾼다
  const p = await pg(browser, 'tda');
  await p.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('neodb-basket-'))!;
    const b = JSON.parse(localStorage.getItem(k)!) as { items: Array<{ vals: { gid: string } }> };
    b.items[0]!.vals.gid = '없는그룹';
    localStorage.setItem(k, JSON.stringify(b));
  });
  await go(p);
  await expect(p.locator('#rows')).toContainText('그룹을 찾을 수 없음');
  await expect(p.locator('#rows')).toContainText('이 분류가 가리키는 그룹(없는그룹)이 없습니다 — 바구니에서 빼거나 다른 그룹으로 다시 신청하세요');
  await expect(p.locator('#rows tr').last()).toContainText('시험두탭');
  await emptyBasket(p);
});

test('[BH-dictionary-144] 사전 도메인 폼 — 그룹을 고르면 그 그룹의 사용 분류 + 바구니의 새 분류', async ({ browser }) => {
  const p = await pg(browser, 'tmod');
  // 앞 시험에서 담은 시험가산(시험빈그룹)이 바구니에 있다
  await gotoIdle(p, '/dictionary?req=domain');
  await expect(p.locator('#dm-grp')).toHaveValue('코드');
  await expect(p.locator('#dm-grp option', { hasText: OFF })).toHaveCount(0);
  await p.locator('#dm-grp').selectOption(USE);
  await expect(p.locator('#dm-fw option')).toHaveText([`${C_USE} · 형식단어 가동률`, `${C_FREE} · 형식단어 감면율`]);
  await p.locator('#dm-grp').selectOption(EMPTY);
  await expect(p.locator('#dm-fw option')).toHaveText(['시험가산 · 형식단어 가산금 (바구니)']);
  await p.locator('#dm-grp').selectOption('시험고친그룹');
  await expect(p.locator('#dm-fw option')).toHaveText(['(이 그룹에 분류 없음)']);
  await p.locator('.field', { has: p.locator('#dm-fw') }).getByRole('link', { name: '도메인 그룹 · 분류' }).click();
  await expect(p).toHaveURL(/\/domain-groups/);
});

test('[BH-domain-groups-038][BH-domain-groups-039][BH-domain-groups-063] 바구니의 분류를 신청하면 ‘신청 중’이 되고, 진행 중인 분류는 새로 담을 수 없다', async ({ browser }) => {
  test.setTimeout(60_000);
  const p = await pg(browser, 'tmod');
  const c = await cls(C_FREE);
  await go(p, `?sel=${c.id}`);
  await p.locator('#c-chg').click();
  await p.locator('#cf-desc').fill('신청할 설명');
  await p.locator('#cf-go').click();
  await expect(toastWith(p, `분류 ‘${C_FREE}’의 변경(설명)을 바구니에 담았습니다`)).toBeVisible();
  await gotoIdle(p, '/dictionary?basket=1');
  await p.locator('#rq-why').fill('분류 정비');
  await p.locator('#rq-go').click();
  await expect(p).toHaveURL(/\/approvals\?/, { timeout: 30_000 });
  const doc = openedDoc(p);
  await go(p, `?sel=${c.id}`);
  await expect(p.locator('#bk-n')).toHaveCount(0);
  await expect(row(p, c.id)).toContainText(`신청 중 ${doc} · 변경`);
  await expect(panel(p)).toContainText(`신청 중 — ${doc}에서 변경 결재 중입니다. 결재가 끝날 때까지 새로 담을 수 없습니다.`);
  await expect(foot(p)).toContainText(`${doc}에서 이 분류를 신청 중(변경) — 결재가 끝난 뒤 다시 담으세요`);
  await expect(p.locator('#c-chg')).toBeDisabled();
  await expect(p.locator('#rows tr.pend').filter({ hasText: '시험가산' })).toContainText(doc);
});

test('분류 항목 — 결재함 · 다시 신청 · 변경 내역에 이름과 사유가 보인다', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await pg(browser, 'tmod');
  await emptyBasket(p);
  await requestDict(BASE, '중지할 분류', [addClass('시험되돌림', '가산금', (await grp(USE)).id)]);
  const [use, off, to] = [await cls(C_USE), await cls('시험되돌림'), await grp(EMPTY)];
  const doc = await requestDict(
    BASE,
    '분류 세 가지',
    [
      addClass('시험새분류', '가산금', to.id),
      { kind: 'class', op: 'change', id: use.id, ver: use.ver, name: C_USE, after: { groupId: to.id } },
      { kind: 'class', op: 'retire', id: off.id, ver: off.ver, name: off.name, why: '쓰지 않는 분류' },
    ] as unknown as Item[],
    'none',
  );
  const card = (name: string) => p.locator('.it-row').filter({ has: p.locator('.it-nm', { hasText: name }) });
  await gotoIdle(p, `/approvals?doc=${doc.id}`);
  await p.getByRole('tab', { name: /^항목/ }).click();
  await expect(card('시험새분류')).toContainText('도메인분류 추가');
  await expect(card('시험새분류')).toContainText(`가산금 · ${EMPTY} · 시험새분류 설명`);
  await expect(card(C_USE)).toContainText('도메인분류 변경');
  await expect(card(C_USE)).toContainText(`도메인그룹 ${USE} → ${EMPTY}`);
  await expect(card('시험되돌림')).toContainText('도메인분류 사용 중지');
  await expect(card('시험되돌림')).toContainText('사유 쓰지 않는 분류');
  await expect(card('시험되돌림').getByRole('link')).toHaveAttribute('href', `/domain-groups?sel=${off.id}`);

  await ok(await (await as('tmod')).post(`/api/v1/approvals/${doc.id}/withdraw`, { headers: { 'If-Match': String(doc.rev) }, data: { why: '다시 낼 신청' } }), '회수');
  await gotoIdle(p, `/dictionary?redo=${doc.id}`);
  const line = (name: string) => p.locator('#q-body tr[data-key]').filter({ hasText: name });
  await expect(p.locator('#q-body tr[data-key]')).toHaveCount(3);
  await expect(line('시험새분류')).toContainText(`가산금 · ${EMPTY}`);
  await expect(line(C_USE)).toContainText(`도메인그룹 ${USE} → ${EMPTY}`);
  await expect(line('시험되돌림').locator('input[data-why]')).toHaveValue('쓰지 않는 분류');
  await p.locator('#rq-why').fill('다시 신청');
  await p.locator('#rq-go').click();
  // 경고(이미 연결된 형식단어)가 있으면 한 번 더 확인한다
  const confirm = p.getByRole('button', { name: '경고 확인 후 신청하기' });
  await expect(confirm.or(p.locator('#pn-detail, .it-row').first())).toBeVisible({ timeout: 30_000 });
  if (await confirm.isVisible()) await confirm.click();
  await expect(p).toHaveURL(/\/approvals\?/, { timeout: 30_000 });
  const again = openedDoc(p);
  expect(again).not.toBe(doc.id);
  await p.getByRole('tab', { name: /^항목/ }).click();
  await expect(card('시험되돌림')).toContainText('사유 쓰지 않는 분류');

  // 반영까지 승인하면 변경 내역에 남는다
  for (let i = 0; i < 4; i++) {
    const d = await ok<{ step: string; rev: number }>(await (await as('tda')).get(`/api/v1/approvals/${again}`), '문서');
    if (d.step === 'done') break;
    const who = APPROVER[d.step as keyof typeof APPROVER];
    await ok(await (await as(who)).post(`/api/v1/approvals/${again}/approve`, { headers: { 'If-Match': String(d.rev) }, data: {} }), `${d.step} 승인`);
  }
  await gotoIdle(p, '/dict-history');
  const tr = p.locator('tr').filter({ hasText: again });
  await expect(tr).toHaveCount(3);
  await expect(tr.filter({ hasText: C_USE })).toContainText(`도메인 그룹: ${USE}${EMPTY}`);
  await expect(tr.filter({ hasText: '시험되돌림' })).toContainText('도메인분류');
  await expect(tr.filter({ hasText: '시험되돌림' })).toContainText('사용 중지');
});
