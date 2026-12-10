// @vitest-environment jsdom
// BH-model-016(D-094 덧붙임 1 · T-P3-018): 모델을 열 때 연결된 용어 신청이 끝났으면(승인 / 반려 · 회수) 결과 알림 — 목업 model.html 2770 ~ 2778.
// 결과 자체(승인 → 표준 · 반려 · 회수 → 조합 가능)는 서버 판정(std-align T-DONE · T-ENDED)이 이미 반영한다(D-070). 화면은 처음 본 결과만 한 번 알린다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ApiClient } from '@neodb/api-client';
import { settleNotice, useStdSettleToast } from '../src/pages/model/stdSettle';

const r = (itemId: string, code: string, kind: 'attr' | 'entity' = 'attr') => ({ itemId, kind, code });

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('settleNotice — 알림 문구 · 한 번만', () => {
  it('[BH-model-016] 승인 · 반려 회수가 섞이면 두 문장을 ‘ · ’로 잇고 info, 승인만이면 success', () => {
    const a = settleNotice([r('a1', 'T-DONE'), r('a2', 'T-DONE'), r('a3', 'T-ENDED'), r('a4', 'S-OK')], []);
    expect(a.text).toBe('용어 신청 승인 — 속성 2건이 표준이 됐습니다 · 용어 신청 반려·회수 — 속성 1건을 다시 맞춰야 합니다');
    expect(a.type).toBe('info');
    expect(a.seen).toEqual(['attr:a1:T-DONE', 'attr:a2:T-DONE', 'attr:a3:T-ENDED']);
    const b = settleNotice([r('a1', 'T-DONE'), r('e1', 'T-DONE', 'entity')], []);
    expect(b.text).toBe('용어 신청 승인 — 속성 2건이 표준이 됐습니다');
    expect(b.type).toBe('success');
  });
  it('[BH-model-016] 이미 알린 결과는 다시 알리지 않는다 — 새로 끝난 것만 · 반영해 사라진 결과는 기억에서 뺀다', () => {
    const seen = ['attr:a1:T-DONE', 'attr:gone:T-DONE'];
    const n = settleNotice([r('a1', 'T-DONE'), r('a3', 'T-ENDED')], seen);
    expect(n.text).toBe('용어 신청 반려·회수 — 속성 1건을 다시 맞춰야 합니다');
    expect(n.type).toBe('info');
    expect(n.seen).toEqual(['attr:a1:T-DONE', 'attr:a3:T-ENDED']);
    expect(settleNotice([r('a1', 'T-DONE')], ['attr:a1:T-DONE']).text).toBe('');
    expect(settleNotice([r('x', 'T-WAIT'), r('y', 'T-HAVE')], []).text).toBe('');
  });
});

describe('useStdSettleToast — 열 때 서버 판정을 한 번 읽어 알림', () => {
  const apiOf = (items: unknown[], state = 'fresh') => {
    const request = vi.fn(async () => ({ ok: true, status: 200, data: { head: { state }, items, nextCursor: null } }));
    return { api: { request } as unknown as ApiClient, request };
  };
  it('[BH-model-016] 편집 가능한 작업 버전을 열면 판정 목록을 읽어 알리고, 같은 결과로 다시 열면 알리지 않는다', async () => {
    const { api, request } = apiOf([r('a1', 'T-DONE'), r('a3', 'T-ENDED')]);
    const toast = vi.fn();
    const h = renderHook(() => useStdSettleToast({ api, areaId: 'a1', ver: 4, on: true, me: 'u1', toast }));
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith('용어 신청 승인 — 속성 1건이 표준이 됐습니다 · 용어 신청 반려·회수 — 속성 1건을 다시 맞춰야 합니다', 'info');
    expect((request.mock.calls[0] as unknown[])[1]).toBe('/api/v1/areas/{areaId}/versions/{ver}/std-align');
    h.unmount();
    const t2 = vi.fn();
    renderHook(() => useStdSettleToast({ api, areaId: 'a1', ver: 4, on: true, me: 'u1', toast: t2 }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await new Promise((x) => setTimeout(x, 20));
    expect(t2).not.toHaveBeenCalled();
    // 다른 사용자는 따로 기억한다
    const t3 = vi.fn();
    renderHook(() => useStdSettleToast({ api, areaId: 'a1', ver: 4, on: true, me: 'u2', toast: t3 }));
    await waitFor(() => expect(t3).toHaveBeenCalledTimes(1));
  });
  it('[BH-model-016] 편집할 수 없으면(조회 전용 · 결재 중 · 권한 없음) 읽지도 알리지도 않는다 · 판정을 짓는 중이면 알리지 않는다', async () => {
    const off = apiOf([r('a1', 'T-DONE')]);
    const toast = vi.fn();
    renderHook(() => useStdSettleToast({ api: off.api, areaId: 'a1', ver: 4, on: false, me: 'u1', toast }));
    await new Promise((x) => setTimeout(x, 20));
    expect(off.request).not.toHaveBeenCalled();
    const building = apiOf([], 'building');
    renderHook(() => useStdSettleToast({ api: building.api, areaId: 'a1', ver: 4, on: true, me: 'u1', toast }));
    await waitFor(() => expect(building.request).toHaveBeenCalled());
    await new Promise((x) => setTimeout(x, 20));
    expect(toast).not.toHaveBeenCalled();
    expect(localStorage.getItem('neodb-std-settle-u1')).toBeNull();
  });
});
