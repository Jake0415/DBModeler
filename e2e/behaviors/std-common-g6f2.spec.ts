// T-P3-G6F2 — 공통표준 코드값 보완 창 막힘 문구(BH-std-common-019 ~ 023) · 오류 화면 ?scope= 분기(BH-error-021 · 022 행은 P4 — F-1260).
// 기대 근거(목업 = 사양): docs/ux/mockups/std-common.html 272 ~ 277줄(보완 검사 문구) · error.html 46 ~ 55줄(?scope= — F-458).
// 데이터: 시드 공통표준 8차(2025.11)의 C-S002 건물용도코드(코드값 10 : 전문하숙집 · 11 : 단독주택, 도메인 코드C2 = CHAR 2자). 창은 저장하지 않는다.
import { expect, test, type Page } from '@playwright/test';
import { gotoIdle, pageAs } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
resetScenarioBeforeAll();

const CODE = 'C-S002';
const NOW = '10 : 전문하숙집\n11 : 단독주택';

async function openSupplement(p: Page) {
  await gotoIdle(p, `/std-common?sel=${CODE}`);
  const b = p.getByRole('button', { name: /코드값 보완 담기/ });
  await expect(b).toBeVisible({ timeout: 20_000 });
  await expect(b).not.toHaveAttribute('aria-disabled', 'true');
  await b.click();
  const dlg = p.getByRole('dialog', { name: '코드값 보완 — 건물용도코드' });
  await expect(dlg).toBeVisible();
  // 지금 코드값이 채워진 채로 열린다
  await expect(dlg.locator('#sv-text')).toHaveValue(NOW);
  await expect(dlg.locator('#sv-probs'), '도메인 규격을 읽은 뒤 검사').not.toContainText('도메인 규격을 읽는 중입니다');
  return dlg;
}

test.describe('코드값 보완 창 — 막힘', () => {
  test('[BH-std-common-019][BH-std-common-020][BH-std-common-021][BH-std-common-022][BH-std-common-023] 없음 · 꼴 · 중복 · 도메인 길이 · 지금과 같음 → 막힘 문구 + [새 판 반영에 담기] 흐림, 고치면 검사 통과', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL!, 'tda');
    const dlg = await openSupplement(p);
    const text = dlg.locator('#sv-text');
    const probs = dlg.locator('#sv-probs');
    const go = dlg.getByRole('button', { name: '새 판 반영에 담기' });
    const blocked = async (why: string, msg: string) => {
      await expect(probs, why).toContainText(`막힘 · ${msg}`);
      await expect(go, `${why} — 담기 흐림`).toHaveAttribute('aria-disabled', 'true');
    };
    // 023 지금 코드값 그대로
    await blocked('023 지금과 같음', '지금 코드값과 같습니다 — 소관기관 원본의 값을 더하세요');
    // 019 코드값 없음
    await text.fill('');
    await blocked('019 없음', '코드값이 없습니다');
    // 020 ‘값 : 이름’ 꼴이 아닌 줄
    await text.fill(`${NOW}\n12 단독주택`);
    await blocked('020 꼴', '‘12 단독주택’ — ‘값 : 이름’ 꼴이 아닙니다');
    // 021 같은 값 둘
    await text.fill(`${NOW}\n10 : 하숙집`);
    await blocked('021 중복', '코드값 중복: 10');
    // 022 도메인 길이(코드C2 = 2자)와 다른 값
    await text.fill(`${NOW}\n123 : 다세대주택`);
    await blocked('022 길이', '도메인 코드C2 길이 2자와 다른 값: 123');
    // 고치면 통과
    await text.fill(`${NOW}\n12 : 다세대주택`);
    await expect(probs).toContainText('검사 통과 — 새 판 반영에 담을 수 있습니다');
    await expect(go).not.toHaveAttribute('aria-disabled', 'true');
    await expect(dlg.locator('#sv-pv')).toHaveText('지금 2개 → 3개 (새 값 1개)');
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toBeHidden();
    await p.context().close();
  });
});

test.describe('범위 밖 403', () => {
  // BH-error-021 · 022 행은 실제 화면 경로(범위 밖 화면 → 403 ?scope=)가 없어 P4로 미룸(F-1260) — 이 시험은 오류 화면의 ?scope= 분기만 확인하고 행을 덮지 않는다
  test('오류 화면 ?scope= 분기 — 범위 문구(역할 문구 · [역할 변경 요청] 없음) · [담당 시스템 추가 요청] → /mypage?req=sys&sys=<코드>', async ({ browser, baseURL }) => {
    // taud — 감리, 조회 범위 = 담당 시스템(ERP · RQMS)
    const p = await pageAs(browser, baseURL!, 'taud');
    const sys = (await (await p.request.get('/api/v1/systems')).json()) as Array<{ code: string; name: string }> | { items: Array<{ code: string; name: string }> };
    const list = Array.isArray(sys) ? sys : sys.items;
    const me = (await (await p.request.get('/api/v1/auth/me')).json()) as { systems: string[] };
    const mine = me.systems.map((c) => list.find((s) => s.code === c)?.name ?? c).join(', ');
    expect(me.systems.length, 'taud는 담당 시스템으로 제한').toBeGreaterThan(0);
    await gotoIdle(p, `/error?code=403&need=${encodeURIComponent('이 시스템 조회 범위')}&what=${encodeURIComponent('공급망 산출물')}&scope=SCM`);
    const box = p.locator('#err');
    await expect(box.locator('.code')).toHaveText('403 · 권한 없음');
    await expect(box.getByRole('heading', { level: 1 })).toHaveText('이 화면을 볼 권한이 없습니다');
    await expect(box.locator('p')).toHaveText(`공급망 산출물은 내 조회 범위 밖이라 볼 수 없습니다. 조회 범위: 내 담당 시스템(${mine}).`);
    await expect(box, '역할 문구 없음').not.toContainText('역할이 필요합니다');
    await expect(box.getByRole('link', { name: '역할 변경 요청' })).toHaveCount(0);
    const req = box.getByRole('link', { name: '담당 시스템 추가 요청' });
    await expect(req).toHaveAttribute('href', '/mypage?req=sys&sys=SCM');
    await expect(req).toHaveAttribute('title', /^담당 시스템에 .+ 추가를 요청합니다$/);
    await expect(box.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');
    await req.click();
    await expect(p).toHaveURL(/\/mypage\?req=sys&sys=SCM$/);
    await p.context().close();
  });
});
