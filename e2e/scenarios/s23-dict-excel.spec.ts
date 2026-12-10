// S-23 사전 엑셀 일괄 왕복(T-P3-108, 역할 시나리오 QA) — 작은 자료 한 줄기와 거부. 10만 행은 s23-dict-excel-100k.spec.ts.
// 흐름: 사전에 단어 4건(자료) → tmodin 편집용 엑셀 내려받기 → 고침 → 올리기 · 열 매핑 → 신규 / 동일 / 변경 / 충돌 / 보류 / 빠짐 / 오류 → 보정 →
//   나갔다가 업로드 이력에서 이어서 → (사전이 바뀜) 다시 검증 → 신청 → tda · town 결재 → 반영 → 사전에서 확인 → 보류 행 다시 검증.
// 기대 근거(구현에서 베끼지 않음): 01-task-list §2 S-23 · 목업 excel-import.html(466 ~ 531 · 690 ~ 790 · 934 ~ 1031) · uploads.html(45 ~ 87) ·
//   docs/ux/07 E1 ~ E4 · 15-rbac 35줄(dict.request — 조회만은 검증 결과 보기까지).
// 환경: 충돌 · 빠짐 판정은 편집용 파일의 행 서명(DICT_ROW_SIG_KEY — API · worker 같은 값)이 있어야 한다. 없으면 ‘환경:’으로 멈춘다(통과로 적지 않음).
import type { ChildProcess } from 'node:child_process';
import ExcelJS from 'exceljs';
import { expect, test, type Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { auditRows, boxIds, expectApiError, getDoc, openAs, openDoc, rejectInPanel, requestWords } from './support';
import { approveBoth, chipCount, getBatch, getRows, gridRow, idem, json, moreCount, requestByApi, searchWord, submitStep, uploadToMapping, waitReady, waitUpload, type Batch } from './s23-support';

test.use({ trace: 'off', video: 'off' });
let worker: ChildProcess | null = null;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

const P = {} as Record<'tmodin' | 'tda' | 'town' | 'tview', Page>;
const words = (xs: string[][]) => ({ name: '단어.csv', mimeType: 'text/csv', buffer: Buffer.from('﻿' + [['단어명', '영문약어명', '영문명', '설명'], ...xs].map((r) => r.join(',')).join('\r\n'), 'utf8') });

test.beforeAll('worker · 네 계정 로그인 화면', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  for (const id of ['tmodin', 'tda', 'town', 'tview'] as const) P[id] = await openAs(browser, baseURL, id);
});
test.afterAll('컨텍스트 닫기', async () => {
  for (const p of Object.values(P)) await p.context().close().catch(() => undefined);
});

test.describe.serial('S-23 사전 엑셀 일괄 왕복', () => {
  test.setTimeout(240_000);
  // 약어는 첫 4자를 서로 다르게(비슷한 약어 경고 W-SIMABBR이 섞이지 않게)
  const W = { same: '에스이삼동일', conf: '에스이삼충돌', chg: '에스이삼변경', miss: '에스이삼빠짐' };
  const N = { n1: '에스이삼신규하나', n2: '에스이삼신규둘', e1: '에스이삼오류', hold: '에스이삼보류' };
  let file: Buffer, batchId = '', docId = '', waitDoc = '', holdBatch = '';

  test('[S-23] 1. 자료 — 단어 4건 사전 반영(tmodin 신청 → tda → town)', async () => {
    const id = await requestWords(P.tmodin, [{ name: W.same, abbr: 'ZQXA' }, { name: W.conf, abbr: 'ZQXB' }, { name: W.chg, abbr: 'ZQXC' }, { name: W.miss, abbr: 'ZQXD' }], 'S-23 자료');
    await approveBoth(P.tda, P.town, id);
  });

  test('[S-23] 2. tmodin 사전 [내려받기 › 편집용 엑셀] → 파일 고치기(동일 · 충돌 · 변경 · 빠짐 · 신규 · 오류 · 보류 · 낯선 머리글)', async () => {
    expect(process.env.DICT_ROW_SIG_KEY, '환경: DICT_ROW_SIG_KEY가 없어 편집용 파일의 항목 ID를 믿을 수 없습니다(F-991) — 충돌 · 빠짐 판정 불가').toBeTruthy();
    const p = P.tmodin;
    await p.goto('/dictionary?kind=word');
    await p.locator('#b-dl').click();
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#dl-menu [data-dl="all"]').click()]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(await dl.path());
    const ws = wb.worksheets.find((s) => s.name !== '안내')!;
    const head = (ws.getRow(1).values as unknown[]).slice(1).map(String);
    expect(head).toEqual(expect.arrayContaining(['단어명', '영문약어명', '영문명', '설명', '항목 ID', '버전', '기준본', '행 서명']));
    const c = (h: string) => head.indexOf(h) + 1;
    const find = (name: string) => {
      for (let r = 2; r <= ws.rowCount; r++) if (String(ws.getRow(r).getCell(1).value) === name) return r;
      throw new Error(`편집용 파일에 ${name} 행이 없습니다`);
    };
    for (const n of Object.values(W)) for (const h of ['항목 ID', '기준본', '행 서명']) expect(String(ws.getRow(find(n)).getCell(c(h)).value ?? ''), `${n} ${h}`).not.toBe('');
    const confId = String(ws.getRow(find(W.conf)).getCell(c('항목 ID')).value);

    // 내려받은 뒤 사전이 바뀐다 — 충돌 단어의 영문명을 다른 신청이 먼저 고쳐 반영
    const ch = await requestByApi(p, 'S-23 먼저 고침', [{ key: 'k1', kind: 'word', op: 'change', itemId: confId, itemVer: 1, name: W.conf, abbr: 'ZQXB', after: { eng: 'Changed First' } }]);
    await approveBoth(P.tda, P.town, ch);
    // 같은 이름을 다른 약어로 신청 중(보류가 될 앞선 신청)
    waitDoc = await requestWords(p, [{ name: N.hold, abbr: 'ZQXP' }], 'S-23 앞선 신청');

    ws.getRow(find(W.conf)).getCell(c('영문명')).value = 'File Value';
    ws.getRow(find(W.chg)).getCell(c('설명')).value = '파일에서 고친 설명';
    ws.spliceRows(find(W.miss), 1);
    for (const [n, a] of [[N.n1, 'ZQXE'], [N.n2, 'ZQXF'], [N.e1, 'ZQXA'], [N.hold, 'ZQXR']] as const) ws.addRow([n, a, `${a} Word`, `${n} 설명`]);
    ws.getRow(1).getCell(c('설명')).value = '낯선 뜻풀이'; // 자동으로 이어지지 않는 머리글
    file = Buffer.from(await wb.xlsx.writeBuffer());
  });

  test('[S-23] 3. 올리기 → 열 매핑 미리보기(자동 연결 + 고른 열) → 검증 진행 → 신규 · 동일 · 변경 · 충돌 · 보류 · 빠짐 · 오류 분류', async () => {
    const p = P.tmodin;
    const b = await uploadToMapping(p, '단어', '', { name: 's23-왕복.xlsx', mimeType: XLSX_MIME, buffer: file });
    batchId = b.id;
    const row = (h: string) => p.locator('#map-body tr').filter({ has: p.locator('td:first-child', { hasText: h }) });
    await expect(row('단어명')).toContainText('자동');
    await expect(row('행 서명')).toContainText('왕복 식별');
    await expect(row('낯선 뜻풀이')).toContainText('확인 필요');
    await p.getByLabel('낯선 뜻풀이 열 매핑').selectOption('desc');
    await p.locator('#next').click();
    await expect(p.locator('#chips')).toBeVisible({ timeout: 60_000 });
    const { batch } = await getBatch(p, batchId);
    expect(batch.counts).toMatchObject({ new: 2, chg: 1, same: 1, conflict: 1, waitDiff: 1, err: 1, missing: 1 });
    expect([await chipCount(p, 'new'), await chipCount(p, 'chg'), await chipCount(p, 'conflict'), await chipCount(p, 'err')]).toEqual([2, 1, 1, 1]);
    expect([await moreCount(p, 'same'), await moreCount(p, 'waitDiff'), await moreCount(p, 'missing')]).toEqual([1, 1, 1]);
    const st = Object.fromEntries((await getRows(p, batchId)).map((r) => [r.values.name, r.st]));
    expect(st).toEqual({ [W.same]: 'same', [W.conf]: 'conflict', [W.chg]: 'chg', [W.miss]: 'missing', [N.n1]: 'new', [N.n2]: 'new', [N.e1]: 'err', [N.hold]: 'waitDiff' });
    await expect(gridRow(p, N.hold)).toContainText('다른 내용 결재 중');
    await expect(gridRow(p, N.hold)).toContainText(waitDoc);
  });

  test('[S-23] 4. 보정 — 오류 칸 고침(즉시 다시 판정) · 충돌에서 파일 값 고름', async () => {
    const p = P.tmodin;
    const cell = gridRow(p, N.e1).locator('td.cell-err');
    await expect(cell).toHaveText('ZQXA');
    await cell.fill('ZQXG');
    await cell.press('Enter');
    await expect(gridRow(p, N.e1)).toContainText('신규');
    await gridRow(p, W.conf).click();
    const pn = p.locator('#pn-row');
    await expect(pn).toContainText('Changed First'); // 현재 사전
    await expect(pn).toContainText('File Value'); // 파일 값
    await pn.locator('input[name="cf"][value="file"]').click(); // 서버가 저장한 뒤에 켜진다
    await expect.poll(async () => (await getRows(p, batchId)).find((r) => r.values.name === W.conf)?.choice).toBe('file');
    const c = (await getBatch(p, batchId)).batch.counts!;
    expect(c).toMatchObject({ new: 3, err: 0 });
    expect(c.chg! + c.conflict!, '변경 1 + 고른 충돌 1(고른 뒤의 상태는 아래 fixme)').toBe(2);
    expect(await chipCount(p, 'err')).toBe(0);
  });

  // 결함(중간): 충돌 행에서 [파일 값으로 변경 신청]을 고르면 다시 판정(rules classifyDictRow — packages/rules/src/dict-batch.ts 293줄 choice !== 'file')이
  // 행을 ‘변경’으로 바꿔 선택 칸이 사라진다. 나갔다 오면 되돌리기도 없고, API도 ‘이 행에는 그 선택이 없습니다’(skipWhy)라 ‘현재 값 유지’로 돌아갈 길이 없다.
  // 사양: 목업 excel-import.html 670 · 698 · 945줄 — 상태는 충돌 그대로, 라디오에 고른 값, 신청 대상에는 들어감.
  test.fixme('[S-23] 4-1. 충돌에서 파일 값을 고른 뒤에도 충돌 선택이 보이고 현재 값 유지로 되돌릴 수 있다', async () => {
    const p = P.tmodin;
    await p.goto(`/excel-import?resume=${batchId}`);
    await gridRow(p, W.conf).click();
    await expect(p.locator('#pn-row input[name="cf"][value="file"]')).toBeChecked();
    await p.locator('#pn-row input[name="cf"][value="keep"]').click();
    await expect.poll(async () => (await getRows(p, batchId)).find((r) => r.values.name === W.conf)?.choice).not.toBe('file');
    await p.locator('#pn-row input[name="cf"][value="file"]').click();
    await expect(p.locator('#pn-row input[name="cf"][value="file"]')).toBeChecked();
  });

  test('[S-23] 5. 나갔다가 업로드 이력 → [이어서 작업]: 보정 · 선택 그대로, 다른 사람(town)에게는 안 보임', async () => {
    const p = P.tmodin;
    await p.goto('/');
    await p.goto('/uploads');
    const tr = p.locator(`#ub tr[data-b="${batchId}"]`);
    await expect(tr).toContainText('임시 저장');
    await tr.click();
    await p.locator('#pn-up').getByRole('link', { name: '이어서 작업' }).click();
    await expect(p).toHaveURL(/\/excel-import\?resume=/);
    await expect(p.locator('#resume-banner')).toContainText('이어서 작업');
    await expect(gridRow(p, N.e1).locator('td.cell-fix')).toContainText('ZQXG');
    expect((await getRows(p, batchId)).find((r) => r.values.name === W.conf)?.choice).toBe('file');
    expect((await P.town.request.get(`/api/v1/dict-batches/${batchId}`)).status(), 'excel.viewall 없는 계정 — 없는 것처럼 404').toBe(404);
  });

  test('[S-23] 6. 검증한 뒤 사전이 바뀜 → 신청 409 · 다시 검증 배너 → [다시 검증] — 고친 값 · 선택 유지', async () => {
    const p = P.tmodin;
    const before = (await getBatch(p, batchId)).batch;
    const token = (await json<{ token: string }>(await p.request.get(`/api/v1/dict-batches/${batchId}/plan`))).token;
    await approveBoth(P.tda, P.town, await requestWords(p, [{ name: '에스이삼딴것', abbr: 'ZQXK' }], 'S-23 사전 바뀜'));

    const r = await p.request.post(`/api/v1/dict-batches/${batchId}/submit`, { headers: { ...idem(), 'if-match': String(before.rev) }, data: { token, why: '바뀐 줄 모르고 신청', ackWarn: false } });
    await expectApiError(r, 409, 'DICT_BATCH_CHANGED');
    await p.goto(`/excel-import?resume=${batchId}`);
    await expect(p.locator('#stale-banner')).toContainText('다시 검증하세요');
    await p.locator('#next').click();
    await expect(p.locator('.needs-msg')).toContainText('다시 검증');
    await p.locator('#revalidate').click();
    await expect(p.locator('#stale-banner')).toBeHidden({ timeout: 60_000 });
    const b = await waitReady(p, batchId);
    expect(b.dictRev).toBeGreaterThan(before.dictRev);
    expect(b.counts).toMatchObject({ new: 3, same: 1, waitDiff: 1, err: 0, missing: 1 });
    expect(b.counts!.chg! + b.counts!.conflict!).toBe(2);
    const rows = await getRows(p, batchId);
    expect(rows.find((x) => x.values.name === N.e1)).toMatchObject({ st: 'new', values: { abbr: 'ZQXG' }, fixed: { abbr: 'ZQXA' } });
    expect(rows.find((x) => x.values.name === W.conf)?.choice).toBe('file');
  });

  test('[S-23] 7. 신청 — 요약(대상 5 · 보류 1) → 사유 → 201 · 결재함, 묶음은 조회 전용', async () => {
    const p = P.tmodin;
    await p.goto(`/excel-import?resume=${batchId}`);
    await expect(p.locator('#chips')).toBeVisible();
    docId = await submitStep(p, 'S-23 왕복 신청', '5건 신청');
    const { doc } = await getDoc(p, docId);
    expect(doc).toMatchObject({ step: 'da', req: 'tmodin' });
    expect(doc!.items.map((x) => x.name).sort()).toEqual([W.conf, W.chg, N.n1, N.n2, N.e1].sort());
    const b = (await getBatch(p, batchId)).batch;
    expect(b).toMatchObject({ status: 'submitted', state: '신청됨', holdLeft: 1 });
    await p.goto(`/excel-import?resume=${batchId}`);
    await expect(p.locator('#resume-banner')).toContainText('신청된 묶음은 조회 전용');
    await expect(p.locator('#next')).toHaveCount(0);
    await p.goto('/uploads');
    await expect(p.locator(`#ub tr[data-b="${batchId}"]`)).toContainText('보류 1 남음');
  });

  test('[S-23] 8. tda → town 결재: 엑셀 일괄 문서 숫자 · 반영 · 사전 목록 · 감사', async () => {
    expect(await boxIds(P.tda, 'queue')).toContain(docId);
    await openDoc(P.tda, docId);
    await expect(P.tda.locator('#batch-sum')).toContainText('3신규');
    await expect(P.tda.locator('#batch-sum')).toContainText('2변경');
    await expect(P.tda.locator('#batch-sum')).toContainText('1보류');
    await approveBoth(P.tda, P.town, docId);
    const p = P.tmodin;
    for (const n of [N.n1, N.n2, N.e1]) expect(await searchWord(p, n), n).toContain(n);
    await p.goto(`/dictionary?kind=word&q=${encodeURIComponent(N.e1)}`);
    await p.locator('main').getByText(N.e1, { exact: true }).first().click();
    await expect(p.getByRole('complementary', { name: '항목 상세' })).toContainText('ZQXG'); // 보정한 값으로 반영
    await p.goto(`/dictionary?kind=word&q=${encodeURIComponent(W.conf)}`);
    await p.locator('main').getByText(W.conf, { exact: true }).first().click();
    await expect(p.getByRole('complementary', { name: '항목 상세' })).toContainText('File Value'); // 고른 파일 값
    const miss = await searchWord(p, W.miss);
    expect(miss, '빠진 행은 자동으로 지우지 않는다').toContain(W.miss);
    expect(await searchWord(p, N.hold), '보류 행은 반영되지 않음').not.toContain(N.hold);
    expect((await getBatch(p, batchId)).batch.state).toBe('반영됨');
    const acts = (await auditRows(P.town, docId)).map((e) => e.act);
    expect(acts).toEqual(expect.arrayContaining(['신청', 'DA 승인', '최종 승인', '사전 반영']));
  });

  // 결함 두 가지(높음 · 2026-12-11 실행으로 확인) — 보류 행을 다시 신청할 길이 없다:
  //  ① 앞선 신청이 끝난 알림을 worker가 처리하면(최대 약 1분 — outbox 전달 주기) 이미 신청 · 반영된 묶음의 보류 행을 ‘신규’로 바꾸고 released_at을 채운다
  //    (apps/worker/src/jobs/dict-batch-holds.ts releaseBatch 91줄 근처). 묶음의 보류 수가 0이 되어 [보류 행 다시 검증] 단추가 사라지고
  //    API도 409 CONFLICT_STATE(noHolds — dict-batch.service.ts revalidate가 released_at is null만 찾음). 묶음은 ‘반영됨’이라 이어서 작업도 안 된다.
  //  ② 알림 처리 전에 누르면 202이지만, 새 묶음이 원본 파일을 처음부터 다시 읽어(apps/worker/src/jobs/dict-batch.ts runDictBatch가 parentId를 보지 않음)
  //    보류 1행이 아니라 파일의 모든 행이 들어온다(보정한 값도 빠져 고쳤던 오류가 다시 남).
  // 사양: 목업 uploads.html 74줄 · 07-dict-excel-roundtrip.md 71줄 · 계약 DictBatchRevalidate.holds ‘보류 행만 새 묶음으로’.
  test.fixme('[S-23] 9. 보류 행 — 앞선 신청이 반려로 끝남 → 업로드 이력 [보류 행 다시 검증] → 새 묶음에 그 행만 → 신청 → 반영', async () => {
    const p = P.tmodin;
    await openDoc(P.tda, waitDoc);
    expect((await rejectInPanel(P.tda, waitDoc, 'S-23 앞선 신청 반려')).res.status()).toBe(200);
    await p.waitForTimeout(75_000); // 결재 종료 알림을 worker가 처리하는 시간(1분 주기) — 처리된 뒤에도 단추가 있어야 한다(결함 ①)
    await p.goto(`/uploads?sel=${batchId}`);
    const [res] = await Promise.all([
      p.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/dict-batches/${batchId}/revalidate`),
      p.locator('#hold-re').click(),
    ]);
    expect(res.status(), await res.text()).toBe(202);
    holdBatch = ((await res.json()) as Batch).id;
    const nb = await waitReady(p, holdBatch);
    expect(nb.parentId).toBe(batchId);
    expect((await getRows(p, holdBatch)).map((r) => [r.values.name, r.st])).toEqual([[N.hold, 'new']]);
    await p.goto(`/excel-import?resume=${holdBatch}`);
    await approveBoth(P.tda, P.town, await submitStep(p, 'S-23 보류 행 신청', '1건 신청'));
    expect(await searchWord(p, N.hold)).toContain('ZQXR');
  });
});

test.describe('S-23 거부', () => {
  test.setTimeout(180_000);

  test('[S-23] 20MB 초과 — 화면은 올리지 않고 이유, API는 413', async () => {
    const p = P.tmodin;
    const big = { name: '큰파일.csv', mimeType: 'text/csv', buffer: Buffer.alloc(20 * 1024 * 1024 + 1, 'a') };
    let posts = 0;
    const on = (q: { method(): string; url(): string }) => void (q.method() === 'POST' && new URL(q.url()).pathname === '/api/v1/dict-batches' && posts++);
    p.on('request', on);
    await p.goto(`/excel-import?kind=${encodeURIComponent('단어')}`);
    await p.locator('#file-in').setInputFiles(big);
    await expect(p.locator('#big-err')).toContainText('상한 20MB를 넘었습니다');
    await expect(p.locator('#next')).toBeDisabled();
    p.off('request', on);
    expect(posts).toBe(0);
    await expectApiError(await p.request.post('/api/v1/dict-batches', { headers: idem(), multipart: { kind: 'word', mode: 'init', file: big } }), 413, 'VALIDATION_FILE_TOO_LARGE');
  });

  test('[S-23] 10만 행 초과(100,001행) — 검증이 멈추고 2단계에 이유, 묶음은 실패 · 이어서 할 수 없음', async () => {
    const p = P.tmodin;
    const rows = Array.from({ length: 100_001 }, (_, i) => [`초과${i}`, `ZY${i}`, `Over ${i}`, '']);
    await p.goto(`/excel-import?kind=${encodeURIComponent('단어')}&mode=init`);
    await p.locator('#file-in').setInputFiles(words(rows));
    const [res] = await Promise.all([waitUpload(p), p.locator('#next').click()]);
    expect(res.status()).toBe(202);
    const id = ((await res.json()) as Batch).id;
    await expect(p.locator('#big-err')).toContainText('100,001행', { timeout: 120_000 });
    await expect(p.locator('#big-err')).toContainText('상한 10만 행을 넘었습니다');
    const { batch } = await getBatch(p, id);
    expect(batch).toMatchObject({ status: 'failed', errorCode: 'FILE_TOO_MANY_ROWS', counts: null });
    const s = await p.request.post(`/api/v1/dict-batches/${id}/submit`, { headers: { ...idem(), 'if-match': String(batch.rev) }, data: { token: '0'.repeat(64), why: '초과', ackWarn: true } });
    await expectApiError(s, 409, 'CONFLICT_STATE');
  });

  test('[S-23] tview(조회만) — 올려서 결과까지는 보지만 고치기 · 신청은 화면에서 막히고(이유) API는 403', async () => {
    const p = P.tview;
    const b = await uploadToMapping(p, '단어', '&mode=init', words([['조회만단어', 'ZQWA', 'View Only', ''], ['조회만오류', '가나', 'Bad', '']]));
    await expect(p.locator('#ro-banner')).toContainText('사전 신청 권한이 없어');
    await p.locator('#next').click();
    await expect(p.locator('#chips')).toBeVisible({ timeout: 60_000 });
    await expect(p.locator('#hint')).toContainText('조회 전용');
    await expect(p.locator('#next'), '[신청 준비] 없음').toHaveCount(0);
    await expect(p.locator('#fr-open')).toHaveAttribute('aria-disabled', 'true');
    await expect(gridRow(p, '조회만오류').locator('td[contenteditable="true"]')).toHaveCount(0);
    const { batch } = await getBatch(p, b.id);
    const h = { ...idem(), 'if-match': String(batch.rev) };
    const token = (await json<{ token: string }>(await p.request.get(`/api/v1/dict-batches/${b.id}/plan`))).token;
    for (const [path, data] of [
      ['submit', { token, why: '권한 없이 신청', ackWarn: true }],
      ['fixes', { source: 'cell', edits: [{ n: 2, values: { abbr: 'ZQWB' } }] }],
      ['revalidate', {}],
      ['basket', { n: 1 }],
    ] as const) {
      const r = await p.request.post(`/api/v1/dict-batches/${b.id}/${path}`, { headers: { ...h, ...idem() }, data });
      expect(r.status(), `tview ${path}`).toBe(403);
    }
    expect((await getBatch(p, b.id)).batch).toMatchObject({ status: 'ready', rev: batch.rev, docs: [] });
    // 다른 사람(tmodin)의 묶음이 아니라 조회만 계정의 묶음 — tmodin도 볼 수 없다
    expect((await P.tmodin.request.get(`/api/v1/dict-batches/${b.id}`)).status()).toBe(404);
  });
});
