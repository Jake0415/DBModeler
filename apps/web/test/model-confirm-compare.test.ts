// @vitest-environment jsdom
// T-P2-G6F35 — ⋯ ‘v<기준> 확정본과 비교’(BH-model-043 · 목업 model.html 2809 ~ 2813줄 · app.js docDiffCount 2186 ~ 2191줄 형식)
// 기준 사본(modelVersionsGetSnapshot ver = baseVer)과 지금 작업본을 세어 토스트 — 같으면 ‘v<n> 확정본과 같습니다 — 바뀐 곳이 없습니다’,
// 다르면 ‘v<n> 확정본 대비: 엔터티 +n · 속성 +n · 관계 0 · 변경 n’. 기준이 없으면(첫 버전) 항목 없음(BH-model-044) · 사본을 못 읽으면 이유 토스트.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelConfirmHost } from '../src/pages/model-confirm/types';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import type { EntitySnap } from '@neodb/model-doc';
import { meOf } from './fixtures';
import { renderConfirm } from './modelConfirmHarness';
import { AREA, body, fakeVersions, sentOf, ver, type FakeVersions } from './modelVersionsServer';
import type { ModelCheckItems } from '../src/pages/model-confirm/modelCheckPort';
import { baseCompare, itemsOfBody } from '../src/pages/model-confirm/baseCompare';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const item = () => [...document.querySelectorAll<HTMLElement>('#moremenu [role="menuitem"]')].find((x) => /확정본과 비교/.test(x.textContent ?? ''));
const same = (): ModelCheckItems => itemsOfBody(body());
const plus = (): ModelCheckItems => {
  const b = same();
  const e: EntitySnap = { ...(b.entities[0] as EntitySnap), id: 'e9', name: '부서', phys: 'TB_DEPT', attrs: [{ ...(b.entities[0] as EntitySnap).attrs[0]!, id: 'a91', name: '부서번호', phys: 'DEPT_NO' }] };
  return { entities: [...b.entities, e], relations: b.relations };
};

async function open(f: FakeVersions, items: ModelCheckItems | null, host: Partial<ModelConfirmHost> = {}) {
  renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items, ...host } });
  await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThan(0));
  await settle();
}

afterEach(cleanup);

describe('⋯ 확정본과 비교(BH-model-043)', () => {
  it('[BH-model-043] 바뀐 곳 없음 — ‘v3 확정본과 같습니다 — 바뀐 곳이 없습니다’ · 기준 사본(v3)을 읽는다', async () => {
    const f = fakeVersions(meOf('tmod'));
    await open(f, same());
    await waitFor(() => expect(item()).toBeTruthy());
    expect(item()!.textContent).toBe('v3 확정본과 비교');
    fireEvent.click(item()!);
    await waitFor(() => expect(toastText()).toContain('v3 확정본과 같습니다 — 바뀐 곳이 없습니다'));
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions/3/snapshot`).length).toBeGreaterThan(0);
  });

  it('[BH-model-043] 바뀐 곳이 있으면 토스트에 [시점 비교 열기] — 누르면 기준 확정본 비교를 연다, 같으면 단추 없음(F-817)', async () => {
    const onCompareBase = vi.fn();
    const btn = () => [...document.querySelectorAll<HTMLButtonElement>('#toasts button')].find((b) => b.textContent === '시점 비교 열기');
    const f = fakeVersions(meOf('tmod'));
    await open(f, same(), { onCompareBase });
    await waitFor(() => expect(item()).toBeTruthy());
    fireEvent.click(item()!);
    await waitFor(() => expect(toastText()).toContain('바뀐 곳이 없습니다'));
    expect(btn()).toBeUndefined();
    cleanup();
    await open(fakeVersions(meOf('tmod')), plus(), { onCompareBase });
    await waitFor(() => expect(item()).toBeTruthy());
    fireEvent.click(item()!);
    await waitFor(() => expect(btn()).toBeTruthy());
    fireEvent.click(btn()!);
    expect(onCompareBase).toHaveBeenCalledTimes(1);
  });

  it('[BH-model-043] 엔터티 1 · 속성 1을 더하면 ‘v3 확정본 대비: 엔터티 +1 · 속성 +1 · 관계 0 · 변경 0’', async () => {
    const f = fakeVersions(meOf('tmod'));
    await open(f, plus());
    await waitFor(() => expect(item()).toBeTruthy());
    fireEvent.click(item()!);
    await waitFor(() => expect(toastText()).toContain('v3 확정본 대비: 엔터티 +1 · 속성 +1 · 관계 0 · 변경 0'));
  });

  it('[BH-model-044] 첫 작업 버전(확정본 없음) — 비교 항목이 없다', async () => {
    const f = fakeVersions(meOf('tmod'), { versions: [ver({ ver: 1 })], latestConfirmed: null, snapshots: [] });
    await open(f, same());
    expect(item()).toBeUndefined();
  });

  it('[BH-model-043] 기준 사본을 읽지 못하면 ‘v3 확정본을 읽을 수 없습니다’', async () => {
    const f = fakeVersions(meOf('tmod'), { snapshots: [] });
    await open(f, same());
    await waitFor(() => expect(item()).toBeTruthy());
    fireEvent.click(item()!);
    await waitFor(() => expect(toastText()).toContain('v3 확정본을 읽을 수 없습니다'));
  });

  it('baseCompare — 이름 변경은 같은 id라 ‘변경 1’(삭제 + 추가로 세지 않음) · 지운 엔터티는 −1', () => {
    const b = same();
    const renamed: ModelCheckItems = { entities: [{ ...(b.entities[0] as EntitySnap), name: '직원' }], relations: [] };
    expect(baseCompare(3, b, renamed)).toEqual({ changed: true, text: 'v3 확정본 대비: 엔터티 0 · 속성 0 · 관계 0 · 변경 1' });
    expect(baseCompare(3, b, { entities: [], relations: [] }).text).toBe('v3 확정본 대비: 엔터티 −1 · 속성 −2 · 관계 0 · 변경 0');
    expect(baseCompare(3, b, b).changed).toBe(false);
    expect(itemsOfBody(null)).toEqual({ entities: [], relations: [] });
  });
});
