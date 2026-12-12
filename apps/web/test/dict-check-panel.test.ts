// @vitest-environment jsdom
// 바구니 패널 + rules 검사 포트(D-036) — 줄 상태(막힘 · 경고) · 약어 중복 사유 · 제출 검사(막음은 못 올림, 경고는 한 번 더) · 문맥 없을 때 칸 규칙
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import type { CheckDictEntry } from '@neodb/domain';
import { renderPanel } from './panelHarness';
import { rulesCheckPort, type DictCheckPort } from '../src/pages/dictionary/request/check';
import { EMPTY_BASKET, writeBasket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { meOf } from './fixtures';
import { fakeRequest } from './dictRequestServer';

afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

const DICT: CheckDictEntry[] = [
  { id: 'W-1', kind: 'word', name: '고객', abbr: 'CUST', ver: 1, status: 'active' },
  { id: 'W-2', kind: 'word', name: '번호', abbr: 'NO', ver: 1, status: 'active', isFormat: true },
  { id: 'D-1', kind: 'domain', name: '번호V20', abbr: '', ver: 1, status: 'active' },
];
const $ = (s: string) => document.querySelector<HTMLElement>(s);

function mount(items: BasketRow[], check: DictCheckPort) {
  writeBasket(localStorage, 'tmod', { ...EMPTY_BASKET, items, reason: '사유' }, new Date());
  const f = fakeRequest((url) => (new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: meOf('tmod') } : { status: 404, body: { code: 'NOT_FOUND', message: 'x. y. z' } }));
  // 서버 검사도 같은 판정(rules checkItem)으로 답한다 — 제출은 서버 답을 기준으로 한다(TP3054-02)
  f.check = (body) => ({ status: 200, body: { policyVer: 1, blocking: false, results: body.items.map((x) => ({ key: x.key, problems: check.check(items.find((r) => r.key === x.key)!, items) })) } });
  renderPanel('tmod', f.responder, check);
  return f;
}

describe('바구니 패널 · rules 검사', () => {
  const port = rulesCheckPort({ dict: DICT });
  it('[D-036][MD-06][PN-12][BH-dictionary-180][BH-dictionary-194] 줄 상태 — 막힘 문구 · 제출하면 ‘고쳐야 올릴 수 있습니다’ 배너, 요청하지 않음', async () => {
    const f = mount([{ key: 't', kind: 'term', op: 'add', name: '모름번호', abbr: 'X_NO', dom: '번호V20' }], port);
    expect($('[data-key="t"] .qst')!.textContent).toBe('막힘');
    expect($('[data-key="t"]')!.textContent).toContain('미등록 단어: 모름 — 단어를 같이 작성하세요');
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect($('#rq-warn')!.textContent).toContain('고쳐야 올릴 수 있습니다 — 1건'));
    expect($('#rq-warn')!.className).toContain('danger');
    expect(f.sent).toHaveLength(0);
  });
  it('[D-036][MD-01][BH-dictionary-182][BH-dictionary-185] 비슷한 약어 — 중복 허용 사유 칸이 생기고, 비면 신청 비활성 · 쓰면 경고가 답한 것으로 보고 제출', async () => {
    const f = mount([{ key: 'w', kind: 'word', op: 'add', name: '고객사', abbr: 'CUSTM' }], port);
    expect($('[data-key="w"] .qst')!.textContent).toBe('약어 중복 사유');
    expect($('#dup-why')).not.toBeNull();
    expect(($('#rq-go') as HTMLButtonElement).disabled).toBe(true);
    expect($('.needs-msg')!.textContent).toBe('신청 사유·중복 사유를 입력해야 올릴 수 있습니다');
    fireEvent.change($('#dup-why')!, { target: { value: '다른 뜻' } });
    await waitFor(() => expect(($('#rq-go') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    expect(f.sent[0]!.body.items[0]!.dupReason).toBe('약어 중복 허용 — 다른 뜻');
  });
  it('[D-036][PN-12][BH-dictionary-187][BH-dictionary-195] 경고만 있으면 — 첫 누름은 경고 배너, 한 번 더 누르면 신청', async () => {
    const f = mount([{ key: 'x', kind: 'term', op: 'add', name: '번호고객', abbr: 'NO_CUST', dom: '번호V20' }], port);
    expect($('[data-key="x"] .qst')!.textContent).toBe('경고');
    expect($('[data-key="x"]')!.textContent).toContain('형식단어로 끝나지 않음');
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect($('#rq-warn')!.textContent).toContain('경고 1건 — 확인했으면 한 번 더 누르세요'));
    expect(f.sent).toHaveLength(0);
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
  });
  it('[D-036][ST-R06][BH-dictionary-121] 문맥이 있으면 용어 폼이 분해해 약어를 채운다(읽기 전용)', async () => {
    mount([], port);
    fireEvent.click($('[data-rq="term"].chip')!);
    fireEvent.change($('#tm-name')!, { target: { value: '고객번호' } });
    await waitFor(() => expect(($('#tm-abbr') as HTMLInputElement).value).toBe('CUST_NO'));
    expect(($('#tm-abbr') as HTMLInputElement).readOnly).toBe(true);
    expect($('#tm-n')!.textContent).toBe('후보 1');
  });
  it('[D-036][PN-12] 문맥이 없으면(202b 전) 칸 규칙만 — 약어 규칙 위반은 담지 않는다', async () => {
    mount([], rulesCheckPort(null));
    fireEvent.change($('#wd-name')!, { target: { value: '제출' } });
    fireEvent.change($('#wd-abbr')!, { target: { value: 'submits' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(document.querySelectorAll('#q-body tr[data-key]').length).toBe(0));
    expect($('#tm-abbr-h')!.textContent).toContain('자동 분석 준비 중');
  });
});

describe('서버 미리 검사(dictionaryCheckItems — 202b)', () => {
  const local = rulesCheckPort(null);
  const answer = (pick: (key: string, name: string) => Array<{ f: string; msg: string; lvl: 'block' | 'warn' }>) => (body: { items: Array<{ key: string; name: string }> }) => {
    const results = body.items.map((x) => ({ key: x.key, problems: pick(x.key, x.name) }));
    return { status: 200, body: { policyVer: 3, blocking: results.some((r) => r.problems.some((p) => p.lvl === 'block')), results } };
  };
  it('[D-036][MD-01][BH-dictionary-180] 서버 결과가 오면 줄 상태를 그것으로 바꾼다(화면 결과는 즉시 표시용)', async () => {
    const f = mount([{ key: 'w', kind: 'word', op: 'add', name: '고객', abbr: 'CUST' }], local);
    expect($('[data-key="w"] .qst')!.textContent).toBe('통과');
    f.check = answer(() => [{ f: 'name', msg: '같은 이름이 사전에 있음(W-1) — 변경으로', lvl: 'block' }]);
    fireEvent.change($('#rq-why')!, { target: { value: '사유 바꿈' } });
    // 처음 물음은 501(답 없음) — 제출하면 지금 바구니로 서버에 새로 묻고, 그 결과가 줄 상태가 된다
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect($('[data-key="w"] .qst')!.textContent).toBe('막힘'));
    expect($('[data-key="w"]')!.textContent).toContain('같은 이름이 사전에 있음(W-1) — 변경으로');
    expect(f.checks.at(-1)!.items[0]).toMatchObject({ key: 'w', kind: 'word', name: '고객', abbr: 'CUST' });
  });
  it('[D-036][PN-12][BH-dictionary-187] 제출 전 서버 결과가 기준 — 막음이면 신청하지 않는다', async () => {
    const f = mount([{ key: 'w', kind: 'word', op: 'add', name: '고객', abbr: 'CUST' }], local);
    f.check = answer(() => [{ f: 'name', msg: 'REQ-2026-0007에서 같은 이름을 신청 중', lvl: 'block' }]);
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect($('#rq-warn')!.textContent).toContain('REQ-2026-0007에서 같은 이름을 신청 중'));
    expect(f.sent).toHaveLength(0);
  });
  it('[D-036][PN-12] 서버가 답하지 못하면(501 껍데기) 화면 결과로 진행 — 신청은 서버 재검사가 막는다', async () => {
    const f = mount([{ key: 'w', kind: 'word', op: 'add', name: '고객', abbr: 'CUST' }], local);
    fireEvent.click($('#rq-go')!);
    await waitFor(() => expect(f.sent).toHaveLength(1));
    expect(f.checks.length).toBeGreaterThan(0);
  });
  it('[D-036][MD-13][BH-dictionary-137] 담을 때 서버가 막으면 담지 않고 그 문구', async () => {
    const f = mount([], local);
    f.check = answer((_k, name) => (name === '금지' ? [{ f: 'name', msg: "금칙어 — '허용'을(를) 쓰세요", lvl: 'block' }] : []));
    fireEvent.change($('#wd-name')!, { target: { value: '금지' } });
    fireEvent.change($('#wd-abbr')!, { target: { value: 'BAN' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(f.checks).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelectorAll('#q-body tr[data-key]').length).toBe(0);
    fireEvent.change($('#wd-name')!, { target: { value: '허용' } });
    fireEvent.click($('#add-word')!);
    await waitFor(() => expect(document.querySelectorAll('#q-body tr[data-key]').length).toBe(1));
  });
});
