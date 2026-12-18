// @vitest-environment jsdom
// F-1855 — BH-model-017(승인된 단어 후보 → 속성 ‘조합 가능’ + 토스트)이 모델 화면을 열 때 뜨지 않던 원인:
// 후보 목록이 먼저 도착해 정리 효과가 돌 때 문서가 아직 쓸 수 없으면(동기화 전 · 잠김 확인 전) 돌아서고, 효과가 doneKey에만 걸려 다시 돌지 않았다.
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import * as Y from 'yjs';
import type { ApiClient } from '@neodb/api-client';
import { addEntity, liveItems } from '@neodb/model-doc';
import { useModelCands, type ModelCandDeps } from '../src/pages/model/cand/useModelCands';
import { cand } from './candidates/server';

afterEach(() => cleanup());

const TEXT = '후보 ‘고객’ 승인 — 속성 1건을 표준 맞추기에서 다시 판정하세요';

function setup() {
  const doc = new Y.Doc();
  addEntity(doc, { id: 'e1', name: '고객', phys: 'CUST', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }] });
  const list = [cand({ id: 'c1', name: '고객', state: 'done', doc: { id: 'REQ-1', visible: true }, here: [{ ver: 1, entId: 'e1', entName: '고객', attrId: 'a1', attrName: '고객번호' }] })];
  const api = { call: vi.fn(async () => ({ ok: true, status: 200, data: { items: list, nextCursor: null, total: 1, counts: { all: 1, open: 0, converting: 0, done: 1, rejected: 0, guided: 0 } } })) } as unknown as ApiClient;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, createElement(MemoryRouter, null, children));
  const toast = vi.fn();
  let can = false;
  const deps = (): ModelCandDeps => ({
    api, uid: 'tmod', areaId: 'A1', ver: 1, doc, items: liveItems(doc), on: true, editable: true,
    writable: () => can, guard: () => can, edited: () => undefined, toast,
  });
  const h = renderHook(() => useModelCands(deps()), { wrapper });
  return { doc, toast, h, open: () => (can = true), attr: () => liveItems(doc).entities[0]!.attrs[0]! };
}

describe('[F-1855] 모델 화면 — 승인된 단어 후보 정리(BH-model-017)', () => {
  it('[F-1855] 후보 목록이 먼저 오고 문서가 나중에 쓸 수 있게 되어도 — 쓸 수 있게 되면 속성을 조합 가능으로 바꾸고 한 번 알린다', async () => {
    const s = setup();
    await waitFor(() => expect(s.h.result.current.open).toBe(0));
    expect(s.toast, '아직 쓸 수 없음 — 문서를 바꾸지도 알리지도 않는다').not.toHaveBeenCalled();
    expect(s.attr().s ?? null).toBeNull();
    s.open();
    s.h.rerender();
    await waitFor(() => expect(s.toast).toHaveBeenCalledWith(TEXT, 'success'));
    expect(s.attr().s).toBe('comb');
    s.h.rerender();
    s.h.rerender();
    expect(s.toast, '한 번만').toHaveBeenCalledTimes(1);
  });
});
