// S-23 회귀(T-P3-G6F1) — 코드값명이 검수 기준 글자 규칙(차단)에 걸리면 엑셀 검증(미리보기)에서 ‘오류’로 보인다.
// 결함: 엑셀 검증(rules judgeCode)이 코드값 규격만 보고 글자 규칙을 보지 않아 ‘신규’로 분류된 뒤 신청에서야 400(VALIDATION_FORMAT)이 났다.
// 기대 근거: docs/ux/07 E3(판정 = 결재 재검사와 같은 checkItem) · 목업 excel-import.html 5단계(오류 칩 · 오류 칸) · 검수 기준 기본값(코드값명: 한글 · 영문 · 숫자 · 공백 · 괄호, 차단).
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { openAs } from './support';
import { approveBoth, chipCount, getBatch, getRows, gridRow, requestByApi, uploadToMapping, writeBig } from './s23-support';

test.use({ trace: 'off', video: 'off' });
let worker: ChildProcess | null = null;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

const P = {} as Record<'tmodin' | 'tda' | 'town', Page>;
test.beforeAll('worker · 세 계정 로그인 화면', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  for (const id of ['tmodin', 'tda', 'town'] as const) P[id] = await openAs(browser, baseURL, id);
});
test.afterAll('컨텍스트 닫기', async () => {
  for (const p of Object.values(P)) await p.context().close().catch(() => undefined);
});

test('[S-23][ST-R04][T-P3-G6F1] 코드값명 글자 규칙(차단) 위반 — 검증 미리보기에서 오류 행 · 오류 칸 · 신청 검사와 같은 문구', async () => {
  test.setTimeout(240_000);
  const GRP = '에스이삼글자코드';
  await approveBoth(
    P.tda,
    P.town,
    await requestByApi(P.tmodin, 'S-23 글자 규칙 코드', [
      { key: 'g', kind: 'code', op: 'add', name: GRP, abbr: 'ZQCHR_CD', after: { ownType: 'VARCHAR', ownLength: 10, values: [{ value: '0000', meaning: '처음 값', sort: 1 }] } },
    ]),
  );
  const BAD = '값 1-1';
  const file = await writeBig('s23-코드-글자.xlsx', ['코드', '코드값', '코드값명', '순서'], 3, (i) =>
    [[GRP, '0000', '처음 값', '1'], [GRP, '0001', BAD, '2'], [GRP, '0002', '값 둘(가)', '3']][i]!,
  );
  const p = P.tmodin;
  const b = await uploadToMapping(p, '코드', '', file);
  await p.locator('#next').click();
  await expect(p.locator('#chips')).toBeVisible({ timeout: 60_000 });
  const { batch } = await getBatch(p, b.id);
  expect(batch.counts).toMatchObject({ same: 1, new: 1, err: 1 });
  expect([await chipCount(p, 'err'), await chipCount(p, 'new')]).toEqual([1, 1]);
  // 어느 행 · 어느 규칙인지 — 행 판정(P-CHARS) · 화면 오류 칸 · 문구(신청 검사 문구 그대로)
  const row = (await getRows(p, b.id)).find((r) => r.values.nm === BAD)!;
  expect(row).toMatchObject({ st: 'err', rule: 'P-CHARS' });
  await p.locator('#chips [data-f="err"]').click();
  await expect(p.locator('#grid-body tr[data-n]')).toHaveCount(1);
  await expect(gridRow(p, BAD)).toContainText(/코드값명에 허용되지 않은 문자 - — 허용: .*\(검수 기준 v\d+\)/);
  await expect(gridRow(p, BAD).locator('td.cell-err')).toHaveCount(1);
  await expect(gridRow(p, BAD).locator('td.cell-err')).toContainText(BAD);
});
