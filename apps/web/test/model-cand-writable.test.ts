// @vitest-environment jsdom
// F-1855 — BH-model-017(승인된 단어 후보 → 속성 ‘조합 가능’ + 토스트)이 모델 화면을 열 때 뜨지 않던 원인:
// 후보 목록이 먼저 도착해 정리 효과가 돌 때 문서가 아직 쓸 수 없으면(동기화 전 · 잠김 확인 전) 돌아서고, 효과가 doneKey에만 걸려 다시 돌지 않았다.
import { createElement, useEffect, useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import * as Y from 'yjs';
import type { ApiClient } from '@neodb/api-client';
import { addEntity, liveItems } from '@neodb/model-doc';
import { useModelCands, type ModelCandDeps } from '../src/pages/model/cand/useModelCands';
import { areaCandKey } from '../src/pages/candidates/candPort';
import { usePhysSync } from '../src/pages/model/phys/usePhysSync';
import type { SessionState } from '../src/pages/model/collabPort';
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

/**
 * TP6G6B5-01 — 모델 화면에서 usePhysSync의 기준 생성 효과가 같은 커밋에서 정리 효과보다 먼저 돌아 쓰기를 막는다(TP6R06-03).
 * 렌더 때는 쓸 수 있었어도 효과가 도는 순간 막혔으면 바꾸지 않고, 기준 생성 응답이 와서 풀리면 그때 한 번만 처리한다.
 */
function heldSetup() {
  const doc = new Y.Doc();
  addEntity(doc, { id: 'e1', name: '고객', phys: 'CUST', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }] });
  const list = [cand({ id: 'c1', name: '고객', state: 'done', doc: { id: 'REQ-1', visible: true }, here: [{ ver: 1, entId: 'e1', entName: '고객', attrId: 'a1', attrName: '고객번호' }] })];
  const api = { call: vi.fn(async () => ({ ok: true, status: 200, data: { items: list, nextCursor: null, total: 1, counts: { all: 1, open: 0, converting: 0, done: 1, rejected: 0, guided: 0 } } })) } as unknown as ApiClient;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // 후보 목록이 캐시에 있어 첫 렌더부터 정리할 것이 보인다 — 그 커밋의 효과에서 기준 생성이 먼저 쓰기를 막는다
  qc.setQueryData(areaCandKey('tmod', 'A1'), { items: list, counts: { all: 1, open: 0, converting: 0, done: 1, rejected: 0, guided: 0 } });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, createElement(MemoryRouter, null, children));
  const toast = vi.fn();
  let holding = false;
  let answer: () => void = () => undefined;
  const basis = new Promise<void>((r) => (answer = r));
  /** usePhysSync를 흉내 — 문서를 받은 커밋의 효과에서 기준 생성을 보내고 응답까지 쓰기를 보류, 응답 뒤 상태를 바꿔 다시 그린다 */
  function useFakePhysSync(): void {
    const [, setSeq] = useState(0);
    useEffect(() => {
      holding = true;
      void basis.then(() => {
        holding = false;
        setSeq((n) => n + 1);
      });
    }, []);
  }
  const h = renderHook(
    () => {
      useFakePhysSync();
      return useModelCands({
        api, uid: 'tmod', areaId: 'A1', ver: 1, doc, items: liveItems(doc), on: true, editable: true,
        writable: () => !holding, guard: () => !holding, edited: () => undefined, toast,
      });
    },
    { wrapper },
  );
  return { toast, h, answer: () => answer(), attr: () => liveItems(doc).entities[0]!.attrs[0]! };
}

describe('[TP6G6B5-01] 승인된 단어 후보 정리 — 물리 기준 생성 중에는 문서를 바꾸지 않는다(F-1855 · BH-model-017 · TP6R06-03)', () => {
  it('[TP6G6B5-01] 기준 생성 응답을 지연한 동안 속성 · 토스트 그대로 → 응답 뒤 한 번만 처리', async () => {
    const s = heldSetup();
    await waitFor(() => expect(s.h.result.current.open).toBe(0));
    s.h.rerender();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(s.toast, '기준 생성 중 — 알리지 않는다').not.toHaveBeenCalled();
    expect(s.attr().s ?? null, '기준 생성 중 — 속성을 바꾸지 않는다').toBeNull();
    await act(async () => {
      s.answer();
      await Promise.resolve();
    });
    await waitFor(() => expect(s.toast).toHaveBeenCalledWith(TEXT, 'success'));
    expect(s.attr().s).toBe('comb');
    s.h.rerender();
    s.h.rerender();
    expect(s.toast, '한 번만').toHaveBeenCalledTimes(1);
  });
});

/**
 * TP6G6B5-RR1-01 — 실제 usePhysSync와 useModelCands를 모델 화면처럼 한 컴포넌트에서 함께 쓴다(가짜 훅으로 렌더를 강제하지 않음).
 * 기준 생성 응답(성공 · 409)이 쓰기 보류를 풀 때 그 자체로 다시 그려져 정리 효과가 돌아야 한다 — 별도 렌더(rerender)를 기다리지 않는다.
 */
const SESSION = { conn: 'online', save: { kind: 'ok' }, readOnly: null, lock: null, kept: false, unsaved: 0, others: [], pending: 0, ackSeq: 0, appliedSeq: 0 } as unknown as SessionState;
const BASIS_OK = { ok: true, status: 200, data: { seq: 1, basis: null, same: true } };
const BASIS_409 = { ok: false, status: 409, error: { code: 'CONFLICT_STALE_REVISION', message: '기준이 바뀌었습니다' } };

function realSetup(reply: unknown) {
  const doc = new Y.Doc();
  addEntity(doc, { id: 'e1', name: '고객', phys: 'CUST', attrs: [{ id: 'a1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }] });
  const list = [cand({ id: 'c1', name: '고객', state: 'done', doc: { id: 'REQ-1', visible: true }, here: [{ ver: 1, entId: 'e1', entName: '고객', attrId: 'a1', attrName: '고객번호' }] })];
  const counts = { all: 1, open: 0, converting: 0, done: 1, rejected: 0, guided: 0 };
  let answer: () => void = () => undefined;
  const basis = new Promise<void>((r) => (answer = r));
  const ops: string[] = [];
  const api = {
    call: vi.fn(async (op: string) => {
      ops.push(op);
      if (op === 'modelVersionsReflectPhys') return basis.then(() => reply);
      return { ok: true, status: 200, data: { items: list, nextCursor: null, total: 1, counts } };
    }),
  } as unknown as ApiClient;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // 후보 목록이 캐시에 있어 첫 렌더부터 정리할 것이 보인다 — 같은 커밋에서 기준 생성 효과가 먼저 돌아 쓰기를 막는다
  qc.setQueryData(areaCandKey('tmod', 'A1'), { items: list, counts });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, createElement(MemoryRouter, null, children));
  const toast = vi.fn();
  const h = renderHook(
    () => {
      const items = liveItems(doc);
      const sync = usePhysSync({
        api, doc, items, state: SESSION, areaId: 'A1', ver: 1, layout: 'L', on: true, editable: true, work: 'doing',
        guard: () => true, closed: () => false, toast: () => undefined,
      });
      return useModelCands({
        api, uid: 'tmod', areaId: 'A1', ver: 1, doc, items, on: true, editable: true,
        writable: () => !sync.holding(), guard: () => !sync.holding(), edited: () => undefined, toast,
      });
    },
    { wrapper },
  );
  return { toast, h, ops, answer: () => answer(), attr: () => liveItems(doc).entities[0]!.attrs[0]! };
}

describe('[TP6G6B5-RR1-01] 승인된 단어 후보 정리 — 실제 물리 기준 훅의 보류가 풀리면 다시 렌더 없이 한 번 처리(BH-model-017 · TP6R06-03)', () => {
  for (const [name, reply] of [['성공', BASIS_OK], ['409 CONFLICT_STALE_REVISION', BASIS_409]] as const) {
    it(`[TP6G6B5-RR1-01] 기준 생성 응답(${name})을 지연한 동안 속성 · 토스트 그대로 → 응답 뒤 별도 렌더 없이 한 번만 갱신`, async () => {
      const s = realSetup(reply);
      await waitFor(() => expect(s.ops).toContain('modelVersionsReflectPhys'));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(s.toast, '기준 생성 중 — 알리지 않는다').not.toHaveBeenCalled();
      expect(s.attr().s ?? null, '기준 생성 중 — 속성을 바꾸지 않는다').toBeNull();
      await act(async () => {
        s.answer();
        await new Promise((r) => setTimeout(r, 20));
      });
      // rerender를 부르지 않는다 — 보류 해제 자체가 다시 그려 정리 효과를 돌려야 한다
      expect(s.toast, '응답 뒤 — 따로 그리지 않아도 알린다').toHaveBeenCalledWith(TEXT, 'success');
      expect(s.attr().s).toBe('comb');
      s.h.rerender();
      s.h.rerender();
      expect(s.toast, '한 번만').toHaveBeenCalledTimes(1);
    });
  }
});
