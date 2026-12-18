// T-P5-106 — 다른 화면에서 P5로 끌려온 모델 화면 행(단위만 · 시험 없음) E2E: LG-R06 M:N · PH-R05 물리 표시(키만 · 범례).
//   BH-model-186 · 195 · 314 · 315 · 411(M:N 해소 메뉴) · 452 · 459 · 460.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json 행 문장 + docs/ux/mockups/model.html
//   2178 ~ 2180(mnPlan — 교차 엔터티 이름 = 두 이름(끝 ‘기본 · 내역 · 이력 · 정보’ 뺌) + ‘관계’, 물리명 = 두 물리명(끝 _M 등 뺌) + ‘_R’, PK = 두 부모 PK 이름,
//   식별자 없는 쪽 = wait) · 3046(관계 패널 M:N 띠 · [교차 엔터티로 해소]).
// 데이터: tadm이 API로 시스템 · 영역을 만들고, 작업본 엔터티 · M:N 관계는 공동 편집(collab — 서버 쓰기 검증을 거치는 실제 경로)으로 넣는다(DB 직접 쓰기 없음).
//   시험이 보는 편집(M:N 만들기 · 해소)은 모두 화면으로.
// collab: 모델 화면 편집은 공동 편집 서버가 필요하다 — 이 파일이 고정 포트 collab을 띄운다(03-test-plan §2 · support.ts startFixedCollab).
// 252 · 101 · 177 · 335(시스템 컬럼 4 · ‘시스템 설정’ 링크)는 시스템 컬럼 세트(T-P5-406 · PH-R05)에 기대므로 여기서 만들지 않는다(보고서).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { addEntity, addRelation, addView, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { physBasisReady } from '../fixtures/phys-basis';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { expandTreeFolders } from '../fixtures/tree';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const TAG = `P106${Math.floor(Math.random() * 900 + 100)}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let page: Page | null = null;
let areaId = '';

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    await page?.context().close();
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

/* ---------------- 데이터 ---------------- */
const A = (id: string, name: string, phys: string, pk = false): AttrInput => ({ id: `${id}-${TAG}`, name, phys, type: 'V', len: 10, scale: null, pk, nn: pk, dom: null, desc: `${name} 설명` });
const E = {
  stu: { id: `e-stu-${TAG}`, name: '학생기본', phys: `${TAG}_STU_M`, desc: '학생', attrs: [A('a-stu', '학생번호', 'STU_NO', true), A('a-stunm', '학생명', 'STU_NM')] },
  sub: { id: `e-sub-${TAG}`, name: '과목', phys: `${TAG}_SUB_M`, desc: '과목', attrs: [A('a-sub', '과목코드', 'SUB_CD', true), A('a-subnm', '과목명', 'SUB_NM')] },
  dept: { id: `e-dept-${TAG}`, name: '부서', phys: `${TAG}_DEPT_M`, desc: '부서', attrs: [A('a-dept', '부서코드', 'DEPT_CD', true)] },
  prj: { id: `e-prj-${TAG}`, name: '프로젝트', phys: `${TAG}_PRJ_M`, desc: '프로젝트', attrs: [A('a-prj', '프로젝트아이디', 'PRJ_ID', true)] },
  tch: { id: `e-tch-${TAG}`, name: '강사', phys: `${TAG}_TCH_M`, desc: '강사', attrs: [A('a-tch', '강사번호', 'TCH_NO', true)] },
  room: { id: `e-room-${TAG}`, name: '교실', phys: `${TAG}_ROOM_M`, desc: '교실', attrs: [A('a-room', '교실명', 'ROOM_NM')] }, // 식별자 없음
  // 315 키 이름 충돌 — 두 부모의 PK 이름이 같다(‘코드’ CD)
  shop: { id: `e-shop-${TAG}`, name: '가맹점', phys: `${TAG}_SHOP_M`, desc: '가맹점', attrs: [A('a-shop', '코드', 'CD', true)] },
  item: { id: `e-item-${TAG}`, name: '품목', phys: `${TAG}_ITEM_M`, desc: '품목', attrs: [A('a-item', '코드', 'CD', true)] },
  // 411 ‘비식별로 전환’ — 이 파일이 스스로 만든 식별 관계(강의기본 → 강의수강, FK 강의번호). 앞 시험(315)이 만든 관계에 기대지 않는다(F-1567)
  lec: { id: `e-lec-${TAG}`, name: '강의기본', phys: `${TAG}_LEC_M`, desc: '강의', attrs: [A('a-lec', '강의번호', 'LEC_NO', true)] },
  enr: { id: `e-enr-${TAG}`, name: '강의수강', phys: `${TAG}_ENR_D`, desc: '강의 수강', attrs: [A('a-enrlec', '강의번호', 'LEC_NO', true), A('a-enrseq', '수강순번', 'ENR_SEQ', true)] },
};
const R_LE = `r-le-${TAG}`; // 강의기본 → 강의수강 식별 관계(411 비식별로 전환 미리보기)
const R_DP = `r-dp-${TAG}`; // 부서 ↔ 프로젝트 M:N(452 · 411)
const R_TR = `r-tr-${TAG}`; // 강사 ↔ 교실 M:N(314 wait)
const R_SI = `r-si-${TAG}`; // 가맹점 ↔ 품목 M:N(315 키 이름 충돌 → 역할명)
const V_SUB = `v-sub-${TAG}`; // 강사 · 교실만 있는 보기(411 — 관계가 보기에 없으면 전체 보기로)

/* ---------------- 도우미 ---------------- */
const toastWith = (p: Page, t: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: t });
const node = (p: Page, n: string) => p.locator(`#cv [id^="n-"][role="group"][aria-label^="${n},"]`);
const rx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mnRow = (p: Page, a: string, b: string) => p.locator('#tr-obj [role="treeitem"]').filter({ hasText: new RegExp(`${rx(a)}\\s*→\\s*${rx(b)}`) });
async function openModel(p: Page, q = ''): Promise<void> {
  await p.goto(`/model?area=${areaId}&view=all${q}`);
  const L = p.locator('#lp [data-v="L"]');
  await expect(L).toBeVisible({ timeout: 30_000 });
  await expect(node(p, '부서')).toBeVisible({ timeout: 30_000 });
  // 논리 · 물리 보기는 사용자마다 기억된다 — 논리 보기에서 시작
  await expect
    .poll(async () => {
      if ((await L.getAttribute('aria-pressed')) !== 'true') await L.click();
      return L.getAttribute('aria-pressed');
    }, { message: '논리 보기에서 시작', timeout: 15_000 })
    .toBe('true');
}
async function toPhys(p: Page): Promise<void> {
  const P = p.locator('#lp button[data-v="P"]');
  await P.click();
  // 처음 물리면 게이트 A 점검 패널을 한 번 지난다(BH-model-100 — 이 파일의 행이 아님)
  const go = p.locator('#gate-go');
  if (await go.isVisible().catch(() => false)) await go.click();
  await expect(P).toHaveAttribute('aria-pressed', 'true');
}
async function selectEdge(p: Page, relId: string): Promise<void> {
  await p.locator(`.react-flow__edge[data-id="${relId}"] path.hit`).dispatchEvent('click');
}
/** 보이는 요소 수(display:none · 숨은 조상 제외) */
const visibleCount = (p: Page, sel: string): Promise<number> => p.locator(sel).evaluateAll((els) => els.filter((e) => (e as HTMLElement).checkVisibility()).length);
/** 해소 뒤 새로 생긴 관계선 2개가 두 부모 → 교차 엔터티 ‘식별’ 관계인지(관계 패널 유형 단추 · 머리) */
async function expectIdentPair(p: Page, before: Array<string | null>, parents: string[], cross: string): Promise<void> {
  const now = await p.locator('.react-flow__edge').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')));
  const added = now.filter((id) => id && !before.includes(id)) as string[];
  expect(added, '새 관계 2개').toHaveLength(2);
  const seen: string[] = [];
  for (const id of added) {
    await selectEdge(p, id);
    const rp = p.locator('#rp');
    await expect(rp.locator('#rp-sub')).toContainText(`→ ${cross}`);
    await expect(rp.locator('[data-rk="id"]'), `${id} 식별`).toHaveAttribute('aria-pressed', 'true');
    await expect(rp.locator('[data-rk="nonid"]')).toHaveAttribute('aria-pressed', 'false');
    const sub = ((await rp.locator('#rp-sub').textContent()) ?? '').trim();
    const m = sub.match(/^(.+) → (.+)$/);
    expect(m?.[2], `${id} 자식 = 교차 엔터티`).toBe(cross);
    seen.push(m![1]!);
  }
  expect(seen.sort(), '두 부모에서 하나씩').toEqual(parents.slice().sort());
}

test.beforeAll('준비 — collab · 시스템 · 영역 · 작업본(엔터티 · M:N)', async ({ browser }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
  }
  const r = await adm.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `M:N ${TAG}` } });
  expect(r.status(), `영역 — ${await r.text()}`).toBe(201);
  areaId = ((await r.json()) as { id: string }).id;
  page = await openAs(browser, BASE, 'tmod');
  const vr = await page.request.get(`/api/v1/areas/${areaId}/versions`);
  const ver = ((await vr.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit')!.ver;
  const c = await CollabClient.open({ url: collab.url, name: `model:${areaId}:${ver}`, sid: await sidOf(page.context()) });
  try {
    transactAtomic(c.doc, (w) => {
      const ents = [E.stu, E.sub, E.dept, E.prj, E.tch, E.room];
      for (const e of [...ents, E.shop, E.item, E.lec, E.enr]) addEntity(w, e);
      addRelation(w, { id: R_LE, from: E.lec.id, to: E.enr.id, kind: 'id', fk: [{ child: E.enr.attrs[0]!.id!, parent: E.lec.attrs[0]!.id! }] });
      addRelation(w, { id: R_DP, from: E.dept.id, to: E.prj.id, kind: 'mn', fk: [] });
      addRelation(w, { id: R_TR, from: E.tch.id, to: E.room.id, kind: 'mn', fk: [] });
      addRelation(w, { id: R_SI, from: E.shop.id, to: E.item.id, kind: 'mn', fk: [] });
      addView(w, { id: 'all', name: '전체', pos: [...ents.map((e, i) => ({ entity: e.id, x: 160 + (i % 2) * 520, y: 260 + Math.floor(i / 2) * 260 })), { entity: E.shop.id, x: 1240, y: 260 }, { entity: E.item.id, x: 1240, y: 640 }, { entity: E.lec.id, x: 1760, y: 260 }, { entity: E.enr.id, x: 1760, y: 640 }] });
      addView(w, { id: V_SUB, name: `강사교실 ${TAG}`, pos: [{ entity: E.tch.id, x: 160, y: 260 }, { entity: E.room.id, x: 680, y: 260 }] });
    });
    await waitUntil(() => c.acked > 0, 20_000, '작업본 저장 ACK');
  } finally {
    c.destroy();
  }
  // 처음 물리 기준(TP6R06-03) — 기준 없는 작업본을 편집자가 처음 열면 기준 응답까지 편집을 보류한다(관계 도구가 켜지지 않음).
  // 시험 본문이 그 보류에 걸리지 않게 여기서 한 번 열어 기준 · 본문이 서버에 잡힌 것을 확인한다(T-P6-G6R2 — G6 1회차 BH-model-195 시간 초과)
  await openModel(page);
  await physBasisReady(page.request, areaId);
});

/* ================= LG-R06 M:N ================= */
test('[BH-model-195] 관계 도구 ‘M:N’으로 학생 → 과목 — FK 없이 M:N 관계만 만들고 토스트 ‘<부모> ↔ <자식> M:N 관계를 만들었습니다 — 관계 패널의 [M:N 해소]로 교차 엔터티를 만드세요’', async () => {
  const p = page!;
  await openModel(p);
  await p.locator('#relbtn').click();
  await p.locator('#relmenu [data-rt="mn"]').click();
  await node(p, '학생기본').dispatchEvent('click');
  await node(p, '과목').dispatchEvent('click');
  await expect(toastWith(p, '학생기본 ↔ 과목 M:N 관계를 만들었습니다 — 관계 패널의 [M:N 해소]로 교차 엔터티를 만드세요')).toBeVisible();
  // FK 없이 — 두 엔터티 모두 속성이 그대로(FK 행 없음)
  await expect(node(p, '과목').locator('.ar')).toHaveCount(2);
  await expect(node(p, '학생기본').locator('.ar')).toHaveCount(2);
  await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
});

test('[BH-model-186] 캔버스 관계선 — M:N 관계 → 선 위에 ‘M:N 해소 필요’(경고 색)', async () => {
  const p = page!;
  await openModel(p);
  const lbl = p.locator(`.react-flow__edge[data-id="${R_DP}"] text.relname.warn`);
  await expect(lbl).toHaveText('M:N 해소 필요');
  const color = await lbl.evaluate((el) => getComputedStyle(el).fill);
  const warn = await p.evaluate(() => {
    const d = document.createElement('span');
    d.style.color = 'var(--warning-deep)'; // 목업 model.html 751 style=fill:var(--warning-deep)
    document.body.appendChild(d);
    const c = getComputedStyle(d).color;
    d.remove();
    return c;
  });
  expect(color, '경고 색(--warning-deep)').toBe(warn);
  // 화면으로 만든 M:N(195)도 같은 표시
  await expect(p.locator('.react-flow__edge text.relname.warn', { hasText: 'M:N 해소 필요' })).toHaveCount(4);
});

test('[BH-model-314] 관계 패널 · M:N 선택 → 경고 ‘M:N 해소 필요 — 교차 엔터티 제안: <이름> <물리명> · 식별 관계 2개 · PK = <키>’ + [교차 엔터티로 해소], 식별자 없는 쪽이 있으면 안내 · 버튼 흐리게', async () => {
  const p = page!;
  await openModel(p);
  await selectEdge(p, R_DP);
  const rp = p.locator('#rp');
  await expect(rp.locator('#mn-ban')).toContainText('M:N 해소 필요');
  await expect(rp.locator('#mn-ban')).toContainText(`교차 엔터티 제안: 부서프로젝트관계 ${TAG}_DEPT_${TAG}_PRJ_R · 식별 관계 2개 · PK = 부서코드, 프로젝트아이디`);
  await expect(rp.locator('#mn-go')).toHaveText('교차 엔터티로 해소');
  await expect(rp.locator('#mn-go')).toBeEnabled();
  // 교실에 식별자가 없음 — 안내 + 버튼 흐리게
  await selectEdge(p, R_TR);
  await expect(rp.locator('#mn-ban')).toContainText(`교차 엔터티 제안: 강사교실관계 ${TAG}_TCH_${TAG}_ROOM_R · 식별 관계 2개 · PK = 강사번호`);
  await expect(rp.locator('#mn-ban')).toContainText('교실에 식별자가 없어 아직 해소할 수 없습니다');
  await expect(rp.locator('#mn-go')).toBeDisabled();
});

test('[BH-model-315] [교차 엔터티로 해소] — M:N을 지우고 ‘두 이름 + 관계’ 교차 엔터티(PK = 두 부모 PK) · 식별 관계 2개를 만들어 선택, 토스트 + [실행 취소]', async () => {
  const p = page!;
  await openModel(p);
  // 화면으로 만든 학생기본 ↔ 과목 M:N(195) — 교차 엔터티 이름은 ‘기본’을 뺀 ‘학생과목관계’
  const ids = await p.locator('.react-flow__edge').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')));
  const before = ids.length;
  const mnIds: string[] = [];
  for (const id of ids) if (id && id !== R_DP && id !== R_TR && id !== R_SI && (await p.locator(`.react-flow__edge[data-id="${id}"] text.relname.warn`).count())) mnIds.push(id);
  expect(mnIds, '화면으로 만든 M:N 하나').toHaveLength(1);
  await selectEdge(p, mnIds[0]!);
  await expect(p.locator('#rp #mn-ban')).toContainText(`교차 엔터티 제안: 학생과목관계 ${TAG}_STU_${TAG}_SUB_R · 식별 관계 2개 · PK = 학생번호, 과목코드`);
  await p.locator('#rp #mn-go').click();
  const t = toastWith(p, '‘학생과목관계’');
  await expect(t).toHaveText(/^M:N을 해소했습니다 — 교차 엔터티 ‘학생과목관계’ · 식별 관계 2개 · PK 2개/);
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  // M:N 선은 사라지고 식별 관계 2개(관계선 수 +1), 교차 엔터티가 선택됨 · PK 2개
  await expect(p.locator(`.react-flow__edge[data-id="${mnIds[0]}"]`)).toHaveCount(0);
  await expect(p.locator('.react-flow__edge')).toHaveCount(before + 1);
  const x = node(p, '학생과목관계');
  await expect(x).toBeVisible();
  await expect(x).toHaveClass(/\bsel\b/);
  await expect(x.locator('.pk .ar')).toHaveCount(2);
  await expect(x.locator('.pk')).toContainText('학생번호');
  await expect(x.locator('.pk')).toContainText('과목코드');
  // 새 관계 2개 = 학생기본 → 교차 · 과목 → 교차, 둘 다 ‘식별’(비식별로 만들면 여기서 걸린다)
  await expectIdentPair(p, ids, ['학생기본', '과목'], '학생과목관계');
  await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
});

test('[BH-model-315] [교차 엔터티로 해소] — 두 부모의 키 이름이 겹치면(가맹점 · 품목 ‘코드’) 중복 속성 해소 창에서 역할명을 정한 뒤 만든다', async () => {
  const p = page!;
  await openModel(p);
  const ids = await p.locator('.react-flow__edge').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')));
  await selectEdge(p, R_SI);
  await expect(p.locator('#rp #mn-ban')).toContainText(`교차 엔터티 제안: 가맹점품목관계 ${TAG}_SHOP_${TAG}_ITEM_R · 식별 관계 2개`);
  await p.locator('#rp #mn-go').click();
  // 중복 속성 해소 창 — 확정 전에는 모델이 그대로(M:N 선 · 교차 엔터티 없음)
  const dw = p.locator('#dw');
  await expect(dw).toBeVisible();
  await expect(dw.locator('b').first()).toHaveText('자식 엔터티에 같은 이름의 속성이 있습니다 (1건)');
  await expect(dw).toContainText('확정하기 전에는 모델이 바뀌지 않습니다');
  const row = dw.getByRole('group', { name: '가맹점품목관계 · 부모 키 코드' });
  await expect(row).toHaveCount(1);
  await expect(node(p, '가맹점품목관계')).toHaveCount(0);
  await expect(p.locator(`.react-flow__edge[data-id="${R_SI}"]`)).toHaveCount(1);
  // 역할명 — 겹치는 이름(‘코드’)이면 확정 못 함, 새 이름이면 확정
  await row.locator('input[type="radio"][value="new"]').check();
  const nm = row.getByLabel('가맹점품목관계에 만들 새 컬럼 이름');
  await nm.fill('코드');
  await expect(dw.locator('[data-ok]')).toBeDisabled();
  await nm.fill('품목코드');
  await expect(dw.locator('[data-ok]')).toBeEnabled();
  await dw.locator('[data-ok]').click();
  await expect(dw).toBeHidden();
  const t = toastWith(p, '‘가맹점품목관계’');
  await expect(t).toHaveText(/^M:N을 해소했습니다 — 교차 엔터티 ‘가맹점품목관계’ · 식별 관계 2개 · PK 2개/);
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(p.locator(`.react-flow__edge[data-id="${R_SI}"]`)).toHaveCount(0);
  const x = node(p, '가맹점품목관계');
  await expect(x).toHaveClass(/\bsel\b/);
  // PK = 두 부모 키 FK — 코드 + 역할명 품목코드(같은 이름 둘이 아님)
  await expect(x.locator('.pk .ar')).toHaveCount(2);
  await expect(x.locator('.pk .ar .n')).toHaveText(['코드 (FK)', '품목코드 (FK)']);
  await expectIdentPair(p, ids, ['가맹점', '품목'], '가맹점품목관계');
  await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
});

test('[BH-model-452] 모델 검증 패널 · M:N 미해소 행의 [관계 열기] → 그 관계를 선택하고 관계 패널을 엶', async () => {
  const p = page!;
  await openModel(p, '&check=1');
  const pn = p.locator('#pn-check');
  await expect(pn).toBeVisible({ timeout: 20_000 });
  const tbl = pn.getByRole('table', { name: 'M:N 미해소', exact: true });
  await expect(tbl).toHaveCount(1);
  const row = tbl.locator('tr').filter({ hasText: '부서' }).filter({ hasText: '프로젝트' });
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: '관계 열기' }).click();
  await expect(p.locator('#rp #mn-ban')).toContainText('교차 엔터티 제안: 부서프로젝트관계');
  // 선택된 관계 = 관계 패널이 그 관계(부서 ↔ 프로젝트)를 보인다(관계선에는 선택 표시 클래스가 없다)
  await expect(p.locator('#rp')).toContainText('부서');
  await expect(p.locator('#rp')).toContainText('프로젝트');
  await expect(p.locator('#pn-check')).toBeHidden();
});

test('[BH-model-411] 트리 관계 메뉴 ‘M:N 해소’ → 그 관계의 패널을 열고 [교차 엔터티로 해소]에 초점(실행은 하지 않음)', async () => {
  const p = page!;
  await openModel(p);
  const lt = p.locator('#lt-m');
  if ((await lt.getAttribute('aria-selected')) !== 'true') await lt.click();
  await expect(p.locator('#tr-obj')).toBeVisible();
  await expandTreeFolders(p);
  const row = mnRow(p, '부서', '프로젝트');
  await expect(row).toHaveCount(1);
  await row.click({ button: 'right' });
  await expect(p.locator('#tr-ctx')).toBeVisible();
  await p.locator('#tr-ctx').getByRole('menuitem', { name: /^M:N 해소/ }).click();
  await expect(p.locator('#rp #mn-ban')).toContainText('교차 엔터티 제안: 부서프로젝트관계');
  await expect(p.locator('#rp #mn-go')).toBeFocused();
  // 초점만 — 해소하지 않았다
  await expect(p.locator(`.react-flow__edge[data-id="${R_DP}"]`)).toHaveCount(1);
});

test('[BH-model-411] 트리 관계 메뉴 — 관계가 지금 보기에 없으면 전체 보기로 바꾼 뒤 ‘M:N 해소’ 초점 · ‘비식별로 전환’ 미리보기', async () => {
  const p = page!;
  await openModel(p);
  // 강사 · 교실만 있는 보기에서 시작 — 부서 ↔ 프로젝트 M:N은 이 보기에 없다
  await p.locator('#viewsel').selectOption(V_SUB);
  await expect(p.locator('#viewsel')).toHaveValue(V_SUB);
  await expect(node(p, '강사')).toBeVisible();
  await expect(node(p, '부서')).toHaveCount(0);
  const lt = p.locator('#lt-m');
  if ((await lt.getAttribute('aria-selected')) !== 'true') await lt.click();
  await expandTreeFolders(p);
  const row = mnRow(p, '부서', '프로젝트');
  await row.click({ button: 'right' });
  await p.locator('#tr-ctx').getByRole('menuitem', { name: /^M:N 해소/ }).click();
  // 전체 보기로 바뀌고 그 관계의 패널 · [교차 엔터티로 해소]에 초점
  await expect(p.locator('#viewsel')).toHaveValue('all');
  await expect(node(p, '부서')).toBeVisible();
  await expect(p.locator(`.react-flow__edge[data-id="${R_DP}"]`)).toHaveCount(1);
  await expect(p.locator('#rp #rp-sub')).toHaveText('부서 → 프로젝트');
  await expect(p.locator('#rp #mn-go')).toBeFocused();
  // 이 파일이 준비 단계에서 만든 식별 관계(강의기본 → 강의수강 — 315에 기대지 않음, F-1567) ‘비식별로 전환’ — 다시 다른 보기에서 시작해 전체 보기로 + 유형 변경 미리보기(바꾸지는 않음)
  await p.locator('#viewsel').selectOption(V_SUB);
  await expect(node(p, '강의수강')).toHaveCount(0);
  await expandTreeFolders(p);
  const idRow = mnRow(p, '강의기본', '강의수강');
  await idRow.first().click({ button: 'right' });
  const mi = p.locator('#tr-ctx').getByRole('menuitem', { name: /^비식별로 전환/ });
  await expect(mi).toBeVisible();
  await expect(p.locator('#tr-ctx').getByRole('menuitem', { name: /^식별로 전환/ })).toHaveCount(0);
  await mi.click();
  await expect(p.locator('#viewsel')).toHaveValue('all');
  await expect(p.locator('#rp #rp-sub')).toHaveText('강의기본 → 강의수강');
  const pend = p.locator('#rel-kind-pend');
  await expect(pend).toBeVisible();
  await expect(pend.locator('b').first()).toHaveText('비식별 관계로 바꾸면');
  await expect(pend).toContainText('강의수강 · FK 1개 (강의번호)가 식별자에서 빠집니다');
  await p.locator('#rel-kind-pend [data-rk-no]').click();
  await expect(pend).toBeHidden();
  // 미리보기만 — 여전히 식별
  await expect(p.locator('#rp [data-rk="id"]')).toHaveAttribute('aria-pressed', 'true');
});

/* ================= PH-R05 물리 표시 ================= */
test('[BH-model-460] 범례 · 물리 보기 → 맨 위 ‘테이블 ERD 한 줄 = PK/FK │ 컬럼명 │ 타입 │ 길이 │ 소수점 │ 속성명 · 표시 ‘키만’에서는 타입 ~ 속성명을 숨깁니다’', async () => {
  const p = page!;
  await openModel(p);
  await toPhys(p);
  const btn = p.locator('#lg-open');
  if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click();
  const lg = p.locator('#cv-legend');
  await expect(lg).toBeVisible();
  const first = lg.locator('.lg-row').first();
  await expect(first).toHaveText(/^테이블 ERD 한 줄 = PK\/FK │ 컬럼명 │ 타입 │ 길이 │ 소수점 │ 속성명\s*·?\s*표시 ‘키만’에서는 타입 ~ 속성명을 숨깁니다$/);
  // 논리 보기에서는 그 줄이 없다
  await p.locator('#lp button[data-v="L"]').click();
  await expect(lg.locator('.lg-row').first()).not.toContainText('테이블 ERD 한 줄');
});

test('[BH-model-459] 표시 단계 · 물리 보기 ‘키만’(직접 선택) → PK 줄만 남고 PK/FK · 컬럼명 칸만 보임(타입 · 길이 · 소수점 · 속성명 숨김)', async () => {
  const p = page!;
  await openModel(p);
  await toPhys(p);
  const n = node(p, '학생기본');
  // 전체 속성 — PK 줄 · 일반 줄 모두, 6칸
  await p.locator('#lodsel').selectOption({ label: '전체 속성' });
  const pkRow = n.locator('.ar.pkr').first();
  await expect(pkRow.locator('.c3')).toBeVisible();
  await expect(n.locator('.ar:not(.pkr)').first()).toBeVisible();
  // 키만
  await p.locator('#lodsel').selectOption({ label: '키만' });
  await expect(p.locator('#world')).toHaveClass(/\blod-mid\b/);
  await expect(n.locator('.ar:not(.pkr)').first(), '일반 줄 숨김').toBeHidden();
  await expect(pkRow, 'PK 줄은 남음').toBeVisible();
  await expect(pkRow.locator('.kc')).toBeVisible();
  await expect(pkRow.locator('.n')).toHaveText(/STU_NO/);
  await expect(pkRow.locator('.n')).toBeVisible();
  for (const c of ['.c3', '.c4', '.c5', '.c6']) await expect(pkRow.locator(c), `${c} 숨김`).toBeHidden();
  // 모든 엔터티의 일반 줄이 숨는다(첫 줄만이 아니라)
  await expect.poll(() => visibleCount(p, '#cv .ar:not(.pkr)'), '일반 줄 모두 숨김').toBe(0);
  expect(await visibleCount(p, '#cv .ar.pkr'), 'PK 줄은 남음').toBeGreaterThan(1);
  await p.locator('#lodsel').selectOption({ label: '표시: 자동' });
  await p.locator('#lp button[data-v="L"]').click();
});

test('[BH-model-459] 표시 단계 · 물리 보기 ‘키만’(자동) — 100%에서는 전체 속성, 축소하면 ‘키만’ 단계로 들어가 모든 일반 줄이 숨고 PK 줄은 PK/FK · 컬럼명 칸만', async () => {
  const p = page!;
  await openModel(p);
  await toPhys(p);
  await p.locator('#lodsel').selectOption({ label: '표시: 자동' });
  await expect(p.locator('#lodsel')).toHaveValue('auto');
  await p.locator('#zl').click(); // 100%
  await expect(p.locator('#zl')).toHaveText('100%');
  const world = p.locator('#world');
  await expect(world).not.toHaveClass(/\blod-(mid|low)\b/);
  expect(await visibleCount(p, '#cv .ar:not(.pkr)'), '100% — 일반 줄 보임').toBeGreaterThan(0);
  // 한 번씩 축소 — ‘키만’(lod-mid)에 닿을 때까지(요약 단계로 건너뛰면 실패)
  for (let i = 0; i < 12; i++) {
    const cls = (await world.getAttribute('class')) ?? '';
    if (/\blod-mid\b/.test(cls)) break;
    expect(cls, '요약 단계보다 먼저 키만').not.toMatch(/\blod-low\b/);
    await p.locator('#zo').click();
    await p.waitForTimeout(300); // 확대가 멈춘 뒤 0.15초에 단계가 바뀐다
  }
  await expect(world).toHaveClass(/\blod-mid\b/);
  await expect(p.locator('#lodsel'), '직접 고른 것이 아니라 자동').toHaveValue('auto');
  await expect.poll(() => visibleCount(p, '#cv .ar:not(.pkr)'), '일반 줄 모두 숨김').toBe(0);
  expect(await visibleCount(p, '#cv .ar.pkr'), 'PK 줄은 남음').toBeGreaterThan(1);
  const pkRow = node(p, '학생기본').locator('.ar.pkr').first();
  await expect(pkRow.locator('.kc')).toBeVisible();
  await expect(pkRow.locator('.n')).toHaveText(/STU_NO/);
  for (const c of ['.c3', '.c4', '.c5', '.c6']) await expect(pkRow.locator(c), `${c} 숨김`).toBeHidden();
  await p.locator('#zl').click();
  await expect(world).not.toHaveClass(/\blod-mid\b/);
  await p.locator('#lp button[data-v="L"]').click();
});
