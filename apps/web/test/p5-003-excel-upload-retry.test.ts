// @vitest-environment jsdom
// T-P5-003(F-1534) — 올리기 결과가 불명확한 실패(네트워크 · 5xx · 같은 키 처리 중 409)는 같은 Idempotency-Key로 잠시 뒤 다시 보낸다.
// P4 G6 2회차: excel-import-p3.spec.ts:284에서 올리기 한 번이 일시 오류로 끝나 ‘올리지 못했습니다’ 알림만 남고 3단계(#map-ok)로 가지 않았다.
// 서버는 올리기에 Idempotency-Key를 받는다(dict-batch.controller IdempotencyScope) — 같은 키 재전송은 묶음을 두 번 만들지 않는다.
// 확정된 실패(4xx)는 다시 보내지 않고, 다시 보내도 계속 불명확하면 지금처럼 알림.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { fakeBatches, sentTo, type FakeBatches } from './dictBatchServer';

function setup(prep?: (f: FakeBatches) => void) {
  const f = fakeBatches(meOf('tmod'));
  f.readSteps = 1;
  prep?.(f);
  renderApp('/excel-import', f.responder);
  return f;
}
const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
const onStep = () => $('.stepview.on')?.getAttribute('data-step');
const next = () => fireEvent.click($('#next')!);
const toasts = () => $('#toasts')?.textContent ?? '';
const xlsx = () => new File(['x'], '자동.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
async function upload() {
  await findEl('#next');
  next();
  const input = await findEl<HTMLInputElement>('#file-in');
  Object.defineProperty(input, 'files', { value: [xlsx()], configurable: true });
  fireEvent.change(input);
  await waitFor(() => expect($<HTMLButtonElement>('#next')!.disabled).toBe(false));
  next();
}
const posts = (f: FakeBatches) => sentTo(f, 'POST', /^\/api\/v1\/dict-batches$/);
const keys = (f: FakeBatches) => posts(f).map((s) => s.headers['idempotency-key']);
const E503 = { status: 503, body: { code: 'SERVICE_UNAVAILABLE', message: '일시적인 오류입니다' } };

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// 자동 수정 미리보기(BH-057 · 095)를 열지 않는 시험이라 행 태그를 달지 않는다(TP5003-02 · D-094 §6)
describe('올리기 일시 오류 — 같은 키로 다시 보냄(F-1534)', () => {
  it('다시 보내기를 기다리는 중 [이전]으로 1단계에 가면 — 파일이 그대로여도 더 보내지 않는다(TP5003-01)', async () => {
    const f = setup((x) => x.upload.push(E503));
    await upload();
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    fireEvent.click($('#prev')!);
    await waitFor(() => expect(onStep()).toBe('1'));
    await new Promise((r) => setTimeout(r, 3500));
    expect(posts(f)).toHaveLength(1);
    expect(onStep()).toBe('1');
  }, 20_000);

  it('5xx 한 번 뒤 성공 — 알림 없이 3단계(열 매핑), 두 요청은 같은 Idempotency-Key', async () => {
    const f = setup((x) => x.upload.push(E503));
    await upload();
    await waitFor(() => expect(onStep()).toBe('3'), { timeout: 8000 });
    await findEl('#map-ok');
    expect(posts(f)).toHaveLength(2);
    const k = keys(f);
    expect(k[0]).toBeTruthy();
    expect(k[1]).toBe(k[0]);
    expect(toasts()).not.toContain('올리지 못했습니다');
  }, 20_000);

  it('네트워크 실패(status 0) · 처리 중 409 뒤 성공 — 세 요청 모두 같은 키', async () => {
    const f = setup((x) => {
      x.upload.push({ status: 0, body: null } as never);
      x.upload.push({ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '처리 중', detail: { reason: 'idempotency_in_progress' } } });
    });
    await upload();
    await waitFor(() => expect(onStep()).toBe('3'), { timeout: 8000 });
    expect(posts(f)).toHaveLength(3);
    expect(new Set(keys(f)).size).toBe(1);
  }, 20_000);

  it('계속 불명확하면(5xx 3번) 다시 보내기를 멈추고 ‘올리지 못했습니다’ 알림 · 2단계에 머묾', async () => {
    const f = setup((x) => x.upload.push(E503, E503, E503, E503));
    await upload();
    await waitFor(() => expect(toasts()).toContain('올리지 못했습니다'), { timeout: 8000 });
    expect(posts(f)).toHaveLength(3);
    expect(onStep()).toBe('2');
  }, 20_000);

  it('확정된 실패(400)는 다시 보내지 않는다', async () => {
    const f = setup((x) => x.upload.push({ status: 400, body: { code: 'VALIDATION_FORMAT', message: '형식이 맞지 않습니다' } }));
    await upload();
    await waitFor(() => expect(toasts()).toContain('올리지 못했습니다'));
    await new Promise((r) => setTimeout(r, 1500));
    expect(posts(f)).toHaveLength(1);
    expect(onStep()).toBe('2');
  }, 20_000);
});
