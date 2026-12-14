// @vitest-environment jsdom
// T-P4-G6S1 — P4 G6 1회차 수정 ① 설정 › 시스템 컬럼 초안(F-1492 · F-1493 · F-1494, D-154).
// 409 뒤 다시 읽기가 실패(또는 오프라인 대기)해 서버 값을 확인하지 못한 마지막 입력은, 실제 다시 읽기가 성공해 서버 값과 비교할 때까지
// - 시스템을 바꿨다 돌아와도(F-1492) · 다시 저장이 500이어도(F-1493) 낡은 캐시와 비교해 지우지 않는다
// - 다시 읽기 성공은 타임스탬프가 아니라 실제 재조회 결과로 판정한다 — 같은 밀리초 · 오프라인 대기(F-1494)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sentOf, sys } from './catalogServer';
import { sysColumnsKey } from '../src/pages/settings/system/SysLife';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  onlineManager.setOnline(true);
  localStorage.clear();
});

const ERP = sys({ code: 'ERP', name: '통합ERP', description: '전사', rev: 3 });
const EMP = sys({ code: 'EMP', name: '빈시스템', rev: 4 });
const hide = () => screen.getByLabelText('논리 모델에는 표시하지 않음') as HTMLInputElement;
const msg = () => document.querySelector('#sb-msg')?.textContent ?? '';
const blocked = () => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

/**
 * 공통 준비 — 다른 관리자가 끔으로 저장(이 화면 캐시는 켬 · rev 1) → 끔으로 바꿔 저장(응답을 붙잡음) → 응답 전 켬으로 되돌림(낡은 캐시와 같음).
 * 다시 읽기는 failGet으로 실패시킬 수 있다. 붙잡은 저장 응답은 release로 409를 돌려준다.
 */
async function staleDraft() {
  const f = fakeCatalog(meOf('tadm'), [ERP, EMP], [area({ id: 'a1', name: '인사관리' })]);
  const ctl = { failGet: false, putStatus: 0, getN: 0 };
  let release: () => void = () => {};
  let hold: Promise<void> | null = null;
  const view = renderApp('/settings?sys=ERP#sys', async (url, init) => {
    const path = new URL(url, 'http://x').pathname;
    const method = init.method ?? 'GET';
    if (method === 'GET' && path === '/api/v1/system-columns') {
      ctl.getN += 1;
      if (ctl.failGet) return { status: 500, body: { error: { code: 'INTERNAL', message: '서버 오류' } } };
    }
    if (method === 'PUT' && path === '/api/v1/system-columns' && ctl.putStatus) {
      const st = ctl.putStatus;
      ctl.putStatus = 0;
      return { status: st, body: { error: { code: 'INTERNAL', message: '서버 오류' } } };
    }
    const r = await f.responder(url, init);
    if (hold && method === 'PUT' && path === '/api/v1/system-columns') {
      const h = hold;
      hold = null;
      await h;
    }
    return r;
  });
  await waitFor(() => expect(screen.getByRole('cell', { name: 'REG_DT' })).toBeTruthy());
  await waitFor(() => expect(hide().checked).toBe(true));
  f.cols = { ...f.cols, hideInLogical: false, rev: f.cols.rev + 1 };
  fireEvent.click(hide()); // 켬 → 끔
  await waitFor(() => expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템'));
  hold = new Promise<void>((r) => (release = r));
  fireEvent.click(document.querySelector('#sb-save')!);
  await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/system-columns')).toHaveLength(1));
  fireEvent.click(hide()); // 응답 전 끔 → 켬(낡은 캐시 값과 같다, 서버 값은 끔)
  await waitFor(() => expect(hide().checked).toBe(true));
  return { f, ctl, view, release: () => act(async () => release()) };
}

describe('설정 › 시스템 컬럼 — 서버 값 확인 전 초안 유지(F-1492 · F-1493 · F-1494)', () => {
  it('[F-1492][TP4FEG7-R01][BH-settings-050] 409 → 다시 읽기 실패로 남은 초안은 시스템을 바꿨다 돌아와도(폼 재진입) 낡은 캐시와 비교해 지우지 않는다', async () => {
    const t = await staleDraft();
    t.ctl.failGet = true;
    const g0 = t.ctl.getN;
    await t.release();
    await waitFor(() => expect(t.ctl.getN).toBeGreaterThan(g0));
    await settle();
    expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템');
    // 다른 시스템으로 바꿨다가 돌아온다 — 편집 폼이 새로 마운트돼도 확인 못 한 초안은 그대로
    fireEvent.change(document.querySelector('#sys-pick')!, { target: { value: 'EMP' } });
    await waitFor(() => expect((document.querySelector('#sys-pick') as HTMLSelectElement).value).toBe('EMP'));
    await settle();
    expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템');
    fireEvent.change(document.querySelector('#sys-pick')!, { target: { value: 'ERP' } });
    await waitFor(() => expect((document.querySelector('#sys-pick') as HTMLSelectElement).value).toBe('ERP'));
    await settle();
    expect(hide().checked).toBe(true);
    expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템');
    expect(blocked()).toBe(true);
  });

  it('[F-1493][TP4FEG7-R01][BH-settings-050] 409 → 다시 읽기 실패 → 같은 초안을 다시 저장했는데 500: 낡은 캐시와 비교해 초안 · 떠나기 확인을 없애지 않는다', async () => {
    const t = await staleDraft();
    t.ctl.failGet = true;
    const g0 = t.ctl.getN;
    await t.release();
    await waitFor(() => expect(t.ctl.getN).toBeGreaterThan(g0));
    await settle();
    expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템');
    t.ctl.putStatus = 500;
    fireEvent.click(document.querySelector('#sb-save')!);
    await waitFor(() => expect(t.ctl.putStatus).toBe(0));
    await settle();
    expect(hide().checked).toBe(true);
    expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템');
    expect(blocked()).toBe(true);
    // 연결이 돌아와 다시 읽기가 성공하면 그때 서버 값(끔)과 비교 — 마지막 입력(켬)과 달라 초안은 남는다
    t.ctl.failGet = false;
    await act(async () => {
      await t.view.queryClient.refetchQueries({ queryKey: sysColumnsKey() });
    });
    await settle();
    expect(hide().checked).toBe(true);
    expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템');
  });

  it('[F-1494][TP4FEG7-R01][BH-settings-050] 409 때 오프라인(다시 읽기 대기) + 같은 밀리초 캐시 — 재조회 성공으로 보지 않아 초안을 남기고, 연결 뒤 실제 재조회 값으로 정리한다', async () => {
    const t = await staleDraft();
    // 캐시가 받아진 그 밀리초로 시계를 멈춘다 — 타임스탬프 비교(dataUpdatedAt < t0)로는 ‘이 시점 뒤 받은 값’과 구별되지 않는다
    const at = t.view.queryClient.getQueryState(sysColumnsKey())!.dataUpdatedAt;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at);
    onlineManager.setOnline(false);
    await t.release();
    await settle();
    expect(hide().checked).toBe(true);
    expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템');
    expect(blocked()).toBe(true);
    // 연결 — 대기하던 다시 읽기가 실제로 끝나 서버 값(끔)과 비교: 마지막 입력(켬)과 달라 초안 유지
    vi.useRealTimers();
    const g0 = t.ctl.getN;
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(t.ctl.getN).toBeGreaterThan(g0));
    await settle();
    expect(hide().checked).toBe(true);
    expect(msg()).toBe('저장하지 않은 변경 1건 · 시스템');
    // 마지막 입력을 서버 값(끔)으로 바꾸면 확인된 서버 값과 같아 초안이 정리된다
    fireEvent.click(hide());
    await waitFor(() => expect(blocked()).toBe(false));
    expect(msg()).not.toContain('저장하지 않은 변경');
  });
});
