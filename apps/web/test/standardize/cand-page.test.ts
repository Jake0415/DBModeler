// @vitest-environment jsdom
// 표준 맞추기 — 후보 등록을 골라 [선택 적용](BH-standardize-060): 적용 뒤 실제 등록 · 실패하면 [다시 시도]가 같은 키로(T-P3-203)
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { meOf } from '../fixtures';
import { renderApp, type Responder } from '../render';
import type { Candidate } from '@neodb/api-client';
import { fakeStd, ROWS, type FakeStd } from './stdServer';
import { cand } from '../candidates/server';

afterEach(cleanup);
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as unknown as T;

/** 영역 후보 목록(GET /candidates?area=) — 등록(POST)과 따로 */
const list = (items: Candidate[]) => {
  const n = (s: string) => items.filter((x) => x.state === s).length;
  return { status: 200, body: { items, nextCursor: null, total: items.length, counts: { all: items.length, open: n('open'), converting: n('converting'), done: n('done'), rejected: n('rejected'), guided: n('guided') } } };
};

/** onPost = 등록을 받은 서버가 바꾸는 것(D-129 읽을 때 겹치기 흉내) · cands = 그때그때 영역 후보 목록 */
async function run(answers: Array<{ status: number; body: unknown }>, rows = ROWS, o: { onPost?: (f: FakeStd) => void; cands?: () => Candidate[] } = {}) {
  const f = fakeStd(meOf('tmodin'), { rows });
  const sent: Array<{ key: string | null; body: { items: Array<{ name: string; places: unknown[] }> } }> = [];
  const responder: Responder = (url, init) => {
    if (!new URL(url, 'http://x').pathname.endsWith('/api/v1/candidates')) return f.responder(url, init);
    if (init.method !== 'POST') return list(o.cands?.() ?? []);
    o.onPost?.(f);
    sent.push({ key: new Headers(init.headers).get('Idempotency-Key'), body: JSON.parse(String(init.body)) as never });
    return answers.shift() ?? { status: 200, body: { items: [] } };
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
  return sent;
}

describe('후보 등록 [선택 적용]', () => {
  it('[BH-standardize-060] 적용 뒤 모르는 단어를 발생 위치와 함께 등록하고 결과 알림에 싣는다', async () => {
    const sent = await run([]);
    expect(await screen.findByText(/후보 발생 위치 1건 등록/)).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body.items).toEqual([{ kind: 'word', name: '수령자', places: [{ areaId: 'a1', ver: 4, entId: 'E1', entName: '고객기본', attrId: 'at3', attrName: '고객수령자명' }] }]);
  });
  it('[MD-42] 등록 뒤 새로고침 없이 판정을 다시 읽어 그 행이 ‘단어 ‘수령자’ 후보 대기’(W-CAND)로 바뀐다', async () => {
    let cands: Candidate[] = [];
    const sent = await run([], ROWS, {
      cands: () => cands,
      onPost: (f) => {
        // 서버(D-129): 저장 판정은 W-UNREG 그대로, 살아 있는 후보가 있으면 읽을 때 W-CAND로 겹쳐 준다
        f.rows = f.rows.map((r) => (r.itemId === 'at3' ? { ...r, code: 'W-CAND' as const } : r));
        cands = [cand({ id: 'c9', name: '수령자', state: 'open', here: [{ ver: 4, entId: 'E1', entName: '고객기본', attrId: 'at3', attrName: '고객수령자명' }] })];
      },
    });
    expect(await screen.findByText(/후보 발생 위치 1건 등록/)).toBeTruthy();
    expect(sent).toHaveLength(1);
    fireEvent.click(within(screen.getByRole('group', { name: '판정 상태' })).getByRole('button', { name: /^전체/ }));
    const at3 = () => [...document.querySelectorAll<HTMLTableRowElement>('#rows tr')].find((r) => r.textContent!.includes('고객수령자명'));
    await waitFor(() => expect(at3()?.textContent).toContain('W-CAND 단어 ‘수령자’ 후보 대기'));
  });
  it('등록이 실패하면 따로 알리고 [다시 시도]가 같은 키 · 같은 본문으로 보낸다', async () => {
    const sent = await run([{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }]);
    expect(await screen.findByText(/^후보를 등록하지 않았습니다/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('후보 발생 위치 1건을 등록했습니다')).toBeTruthy();
    expect(sent[1]).toEqual(sent[0]);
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
