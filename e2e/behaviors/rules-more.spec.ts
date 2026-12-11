// 검수 기준 E2E 보강(T-P3-305) — docs/impl/trace/behaviors/rules.json 가운데 rules.spec.ts가 다 단언하지 않은 부분(014 · 032 · 033 · 047).
// - 실제 API · worker(영향 작업) · 실제 DB. 자료는 API · 화면으로만 만든다(DB 직접 넣기 없음). 파일 시작 · 끝에 DB를 시드에서 다시 만든다.
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { gotoIdle, pageAs, requestDict, search, toastWith, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
let worker: ChildProcess | null = null;
let p: Page;
// afterAll은 등록 순서대로 — worker 끄기가 DB 되돌리기보다 먼저
test.afterAll('worker 끄기', async () => {
  await p?.context().close().catch(() => undefined);
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const dlg = () => p.getByRole('dialog');
const open = async (q = '') => {
  await gotoIdle(p, `/rules${q}`);
  await expect(p.locator('#pol-head')).toBeVisible();
};

test.beforeAll('worker · 기관 단어 21개 · 기관 용어', async ({ browser }) => {
  test.setTimeout(300_000);
  worker = await startImportWorker();
  // 앞 4자가 서로 · 공통표준과 겹치지 않는 여섯 자 약어
  const words: Item[] = Array.from({ length: 21 }, (_, i) => {
    const c = String.fromCharCode(65 + i);
    return { key: `w${i}`, kind: 'word', op: 'add', name: `보강낱말${'가나다라마바사아자차카타파하거너더러머버서'[i]}`, abbr: `${c}QZ${c}XJ`, after: { eng: `${c} more word`, description: `보강 시험 단어 ${c}` } };
  });
  await requestDict(BASE, '여섯 자 단어', words);
  // 구분자를 빼면 약어가 같아지는 기관 용어 둘 — ZQ_XWJ · ZQX_WJ
  const pair = [['보강짝가', 'ZQ'], ['보강짝나', 'XWJ'], ['보강짝다', 'ZQX'], ['보강짝라', 'WJ']] as const;
  await requestDict(BASE, '겹칠 용어의 단어', pair.map(([name, abbr], i) => ({ key: `p${i}`, kind: 'word', op: 'add', name, abbr, after: { eng: `${abbr} pair word`, description: `${name} 시험 단어` } })));
  const dom = (await search(BASE, '', '&kind=domain&src=common'))[0]!.name;
  await requestDict(BASE, '겹칠 용어', [
    { key: 't0', kind: 'term', op: 'add', name: '보강짝가보강짝나', abbr: 'ZQ_XWJ', dom, parts: ['보강짝가', '보강짝나'] },
    { key: 't1', kind: 'term', op: 'add', name: '보강짝다보강짝라', abbr: 'ZQX_WJ', dom, parts: ['보강짝다', '보강짝라'] },
  ]);
  p = await pageAs(browser, BASE, 'tda');
  p.on('dialog', (d) => void d.accept());
});
test.beforeEach(() => test.setTimeout(120_000));

test('[BH-rules-033] 신규 차단이 20건을 넘으면 확인 표시를 켜야 저장할 수 있다', async () => {
  expect((await search(BASE, '보강낱말', '&kind=word')).length, '준비: 기관 단어').toBe(21);
  await open();
  await p.locator('[data-tog="word-abbr"]').click();
  await p.locator('#mx-word-abbr').fill('5');
  await p.locator('#r-save').click();
  await expect(dlg()).toContainText(/사전 항목 신규 차단 21건/, { timeout: 60_000 });
  // 공통표준 항목은 기관 기준의 예외
  await expect(dlg()).toContainText(/공통표준 항목 \d+건은 기관 기준 예외로 판정하지 않습니다/);
  await expect(p.locator('#rc-ok')).toBeDisabled();
  await p.locator('#rc-ack').check();
  await expect(p.locator('#rc-ok')).toBeEnabled();
  await p.locator('#rc-no').click();
});

test('[BH-rules-032] 단어 구분자를 바꾸면 재검사할 용어 수 · 이름이 겹치는 쌍을 보인다', async () => {
  await open();
  await p.locator('[data-nsep][value=""]').check();
  await p.locator('#r-save').click();
  await expect(dlg()).toContainText('단어 구분자: _ → 없음');
  await expect(dlg()).toContainText('단어 구분자 변경으로 기존 용어 약어 2건이 재검사 대상 — 이름은 변경하지 않습니다', { timeout: 60_000 });
  // 공통표준 용어는 세지 않는다(목업 rules.html 337줄) — 기관 용어 한 쌍
  await expect(dlg()).toContainText(/이름이 중복되는 용어 1쌍 \(예: ZQXWJ = 보강짝[가다].+ · 보강짝[가다].+\)/);
  await p.locator('#rc-no').click();
});

test('[BH-rules-047] 바꿨다가 되돌린 판은 ‘규칙 차이 없음’', async () => {
  await open();
  for (const [len, ver] of [['6', 4], ['5', 5]] as const) {
    await p.locator('#mi-len').fill(len);
    await p.locator('#r-save').click();
    await expect(p.locator('#rc-ok')).toBeEnabled({ timeout: 60_000 });
    await p.locator('#rc-ok').click();
    await expect(p.locator('#r-ver')).toHaveText(`v${ver}`);
    await expect(dlg()).toBeHidden();
  }
  await open('?from=3');
  await expect(p.locator('#r-ban')).toContainText('v3 → v5 변경 0건');
  await expect(p.locator('#r-ban')).toContainText('규칙 차이 없음');
});

test('[BH-rules-014] 문자 · 숫자만 넣으면 제외했다고 알리고 입력 칸에 머문다', async () => {
  await open();
  await p.locator('[data-tog="word-abbr"]').click();
  await p.locator('#ex-word-abbr [data-spm][value="pick"]').check();
  const sy = p.locator('#sy-word-abbr');
  await sy.fill('ab1');
  await sy.press('Enter');
  await expect(toastWith(p, '문자 · 숫자(a b 1)는 제외했습니다 — 허용 문자에서 선택하세요')).toBeVisible();
  await expect(sy).toBeFocused();
  await expect(p.locator('#sp-res-word-abbr')).toHaveText('선택한 문자가 없습니다.');
  // 빈 값
  await sy.fill('');
  await sy.press('Enter');
  await expect(toastWith(p, '추가할 특수문자가 없습니다')).toBeVisible();
});
