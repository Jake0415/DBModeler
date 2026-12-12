// @vitest-environment jsdom
// 표준 맞추기 — 후보 등록을 골라 [선택 적용](BH-standardize-060): 적용 뒤 실제 등록 · 실패하면 [다시 시도]가 같은 키로(T-P3-203)
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { meOf } from '../fixtures';
import { renderApp, type Responder } from '../render';
import { fakeStd, ROWS, type FakeStd } from './stdServer';

afterEach(cleanup);
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as unknown as T;

/** 등록을 받은 서버(D-129 읽을 때 겹치기 흉내) — 성공한 등록의 단어 행을 W-CAND(candSt open)로 겹쳐 준다 */
const overlay = (f: FakeStd, names: readonly string[]) => {
  f.rows = f.rows.map((r) => (r.cand && names.includes(r.cand) ? { ...r, code: 'W-CAND' as const, candSt: 'open' } : r));
};

/** 등록 POST만 받는다. 영역 후보 목록 GET(/candidates?area=)은 화면이 부르지 않아야 한다(TP4004b-05 — lists에 센다) */
async function run(answers: Array<{ status: number; body: unknown }>, rows = ROWS) {
  const f = fakeStd(meOf('tmodin'), { rows });
  const sent: Array<{ key: string | null; body: { items: Array<{ name: string; places: unknown[] }> } }> = [];
  const lists: string[] = [];
  const responder: Responder = (url, init) => {
    if (!new URL(url, 'http://x').pathname.endsWith('/api/v1/candidates')) return f.responder(url, init);
    if (init.method !== 'POST') {
      lists.push(url);
      return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
    }
    const body = JSON.parse(String(init.body)) as { items: Array<{ name: string; places: unknown[] }> };
    sent.push({ key: new Headers(init.headers).get('Idempotency-Key'), body });
    const a = answers.shift() ?? { status: 200, body: { items: [] } };
    if (a.status < 300) overlay(f, body.items.map((i) => i.name));
    return a;
  };
  renderApp('/standardize?area=a1&back=%2Fstandardize%3Farea%3Da1%26f%3Dok', responder);
  await waitFor(() => expect($('#sd-clear')).not.toBeNull());
  await waitFor(() => expect(document.querySelector('tr select')).not.toBeNull());
  fireEvent.click($('#sd-clear'));
  if (rows !== ROWS) fireEvent.click($('thead input[type=checkbox]'));
  else fireEvent.click([...document.querySelectorAll<HTMLTableRowElement>('#rows tr')].find((r) => r.textContent!.includes('고객수령자명'))!.querySelector('input[type=checkbox]')!);
  fireEvent.click($('#sd-apply'));
  await waitFor(() => expect($('#mo-apply')).not.toBeNull());
  expect($('#ap-sum').textContent).toContain(`후보 등록 ${rows === ROWS ? 1 : rows.length}건`);
  fireEvent.click($('#ap-go'));
  return Object.assign(sent, { lists });
}

const at3 = () => [...document.querySelectorAll<HTMLTableRowElement>('#rows tr')].find((r) => r.textContent!.includes('고객수령자명'));
const showAll = () => fireEvent.click(within(screen.getByRole('group', { name: '판정 상태' })).getByRole('button', { name: /^전체/ }));

describe('후보 등록 [선택 적용]', () => {
  it('[BH-standardize-060] 적용 뒤 모르는 단어를 발생 위치와 함께 등록하고 결과 알림에 싣는다', async () => {
    const sent = await run([]);
    expect(await screen.findByText(/후보 발생 위치 1건 등록/)).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body.items).toEqual([{ kind: 'word', name: '수령자', places: [{ areaId: 'a1', ver: 4, entId: 'E1', entName: '고객기본', attrId: 'at3', attrName: '고객수령자명' }] }]);
  });
  it('[MD-42] 등록 뒤 새로고침 없이 판정을 다시 읽어 그 행이 ‘단어 ‘수령자’ 후보 대기’(W-CAND)로 바뀐다', async () => {
    // 서버(D-129): 저장 판정은 W-UNREG 그대로, 살아 있는 후보가 있으면 읽을 때 W-CAND + candSt로 겹쳐 준다
    const sent = await run([]);
    expect(await screen.findByText(/후보 발생 위치 1건 등록/)).toBeTruthy();
    expect(sent).toHaveLength(1);
    showAll();
    await waitFor(() => expect(at3()?.textContent).toContain('W-CAND 단어 ‘수령자’ 후보 대기'));
    // 상태는 판정 행의 candSt — 영역 후보 목록을 따로 읽지 않는다(TP4004b-04 · 05)
    expect(sent.lists).toEqual([]);
  });
  it('등록이 실패하면 따로 알리고 [다시 시도]가 같은 키 · 같은 본문으로 보낸다', async () => {
    const sent = await run([{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }]);
    expect(await screen.findByText(/^후보를 등록하지 않았습니다/)).toBeTruthy();
    // 적용 끝 → 돌아갈 주소(f=ok)로 옮긴 뒤 전체 칩으로 그 행을 본다 — 재시도 전에는 아직 W-UNREG
    await waitFor(() => {
      showAll();
      expect(at3()?.textContent).toContain('W-UNREG');
    });
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('후보 발생 위치 1건을 등록했습니다')).toBeTruthy();
    expect(sent[1]).toEqual(sent[0]);
    // 재시도 성공도 최초 등록과 같이 판정을 다시 읽어 그 행이 W-CAND로 바뀐다(TP4004b-03)
    await waitFor(() => expect(at3()?.textContent).toContain('W-CAND 단어 ‘수령자’ 후보 대기'));
  });
  it.each([
    [403, '후보를 등록하지 않았습니다. 권한이 없습니다. 담당자에게 문의하세요', /^후보를 등록하지 않았습니다\. 권한이 없습니다/],
    [400, '이름은 100자까지입니다', /^후보를 등록하지 않았습니다 — 이름은 100자까지입니다/],
  ])('거절(%i)도 이유를 보이고 새 키로 다시 시도할 수 있다', async (status, message, shown) => {
    const sent = await run([{ status, body: { code: status === 403 ? 'FORBIDDEN_SCOPE' : 'VALIDATION_FORMAT', message } }]);
    expect(await screen.findByText(shown)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('후보 발생 위치 1건을 등록했습니다')).toBeTruthy();
    expect(sent[1]!.body).toEqual(sent[0]!.body);
    expect(sent[1]!.key).not.toBe(sent[0]!.key);
  });
  it('나눠 보낸 묶음 중 일부만 성공 — 성공한 수는 결과 알림에, 실패한 묶음만 다시 시도', async () => {
    const many = Array.from({ length: 101 }, (_, i) => ({ ...ROWS[3]!, itemId: `m${i}`, name: `낱말${i}값`, cand: `낱말${i}` }));
    const sent = await run([{ status: 200, body: { items: [] } }, { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }], many);
    expect(await screen.findByText(/^후보 발생 위치 100건을 등록했습니다 — 나머지 1건은 등록하지 않았습니다/)).toBeTruthy();
    expect(await screen.findByText(/후보 발생 위치 100건 등록/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('후보 발생 위치 1건을 등록했습니다')).toBeTruthy();
    expect(sent.map((x) => x.body.items.flatMap((i) => i.places).length)).toEqual([100, 1, 1]);
    expect(sent[2]).toEqual(sent[1]);
  });
});
