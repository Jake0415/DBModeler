// @vitest-environment jsdom
// T-P4-204 수정 1 — 복구 사본 상태(리뷰 1 TP4204-04, BH-mypage-066).
// 같은 버전 · 작업 중인 영역이면 지금 서버 작업본(공동 편집 문서)을 읽어 사본의 기준 서버본과 비교한다 —
// 동료가 그 사이 편집했으면 ‘서버 작업본이 바뀜 — 모델에서 비교’(목업 mypage.html 320줄 · app.js recState changed).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, waitFor } from '@testing-library/react';
import type { Snapshot } from '@neodb/model-doc';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { sampleSnapshot, useMemoryPort } from './modelFixtures';
import { createRecoverStore, installRecoverStore, memoryKv } from '../src/pages/model/recover/store';

let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
});

const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const clone = (s: Snapshot): Snapshot => JSON.parse(JSON.stringify(s)) as Snapshot;
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = (state: 'edit' | 'review' = 'edit') => area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state, baseVer: 2, rev: 1 } as never });

async function openWith(server: Snapshot, state: 'edit' | 'review' = 'edit') {
  const base = sampleSnapshot();
  const copy = clone(base);
  copy.entities[0]!.desc = '내 편집';
  const kv = memoryKv();
  await createRecoverStore(kv, { loadId: 'A' }).save({ user: 'tmod', area: 'a1', areaName: '인사관리', ver: 3, why: '연결 끊김', base, copy, update: new Uint8Array() });
  restores.push(installRecoverStore(createRecoverStore(kv, { loadId: 'T' })));
  restores.push(useMemoryPort({ seed: server }).restore);
  renderApp('/mypage#recovery', fakeCatalog(meOf('tmod'), [ERP], [A1(state)]).responder);
  await waitFor(() => expect($$('#rc-body tr')).toHaveLength(1));
}

const badge = () => $$('#rc-body .badge')[0]!;

describe('복구 사본 — 지금 서버 작업본과 비교(TP4204-04)', () => {
  it('[TP4204-04][BH-mypage-066] 같은 버전에서 동료가 편집했으면 ‘서버 작업본이 바뀜 — 모델에서 비교’(b-warning)', async () => {
    const server = sampleSnapshot();
    server.entities[1]!.name = '동료가 바꾼 이름';
    await openWith(server);
    await waitFor(() => expect(badge().textContent).toBe('서버 작업본이 바뀜 — 모델에서 비교'));
    expect(badge().className).toContain('b-warning');
  });

  it('[TP4204-04][BH-mypage-066] 서버 작업본이 사본의 기준과 같으면 ‘보관 중’', async () => {
    await openWith(sampleSnapshot());
    // 비교가 끝날 때까지 기다린 뒤에도 그대로
    await new Promise((r) => setTimeout(r, 50));
    expect(badge().textContent).toBe('보관 중');
    expect(badge().className).toContain('b-info');
  });

  it('[TP4204-04] 다른 상태(결재 중)면 작업본을 읽지 않고 ‘적용 불가’', async () => {
    const server = sampleSnapshot();
    server.entities[1]!.name = '동료가 바꾼 이름';
    await openWith(server, 'review');
    expect(badge().textContent).toBe('적용 불가 — 새 버전에서 비교');
  });
});
