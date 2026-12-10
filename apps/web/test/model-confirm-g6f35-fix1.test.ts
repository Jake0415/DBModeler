// @vitest-environment jsdom
// T-P2-G6F35 수정 1 — TPG6F35-03(끝난 연결 신청 안내는 막음이 모두 그 신청의 표준 막음일 때만) · TPG6F35-04(비교할 수 없는 옛 형식 확정 사본)
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { blockOnlyEnded } from '../src/pages/model-confirm/confirmRules';
import { comparableSnapshot, itemsOfBody } from '../src/pages/model-confirm/baseCompare';
import { meOf } from './fixtures';
import { renderConfirm } from './modelConfirmHarness';
import { AREA, body as snapBody, fakeVersions, meta, sentOf, snapshot } from './modelVersionsServer';

afterEach(cleanup);

const ended = [{ e: 'E1', a: 'A1' }];
const it_ = (code: string, lvl: 'block' | 'warn', e: string | null, ai: string | null) => ({ grp: code.startsWith('dup') ? 'struct' : 'std', code, lvl, e, ai });

describe('[TPG6F35-03] blockOnlyEnded — 막음 원인별 판정(D-091 덧붙임 12)', () => {
  it('끝난 신청에서 온 표준 막음(attrStd)만 있으면 반려 · 회수 안내', () => {
    expect(blockOnlyEnded([it_('attrStd', 'block', 'E1', 'A1'), it_('attrDef', 'warn', 'E1', 'A1')], ended)).toBe(true);
  });
  it('같은 속성에 끝난 신청 막음 + 중복 물리명(dupCol) → 모델 검증 안내 우선', () => {
    expect(blockOnlyEnded([it_('attrStd', 'block', 'E1', 'A1'), it_('dupCol', 'block', 'E1', 'A1')], ended)).toBe(false);
  });
  it('같은 속성에 이름 규칙 막음(attrRule)이 섞여도 모델 검증 안내 우선', () => {
    expect(blockOnlyEnded([it_('attrStd', 'block', 'E1', 'A1'), it_('attrRule', 'block', 'E1', 'A1')], ended)).toBe(false);
  });
  it('다른 속성의 막음이 섞이면 false · 막음이 없으면 false', () => {
    expect(blockOnlyEnded([it_('attrStd', 'block', 'E1', 'A1'), it_('attrStd', 'block', 'E1', 'A2')], ended)).toBe(false);
    expect(blockOnlyEnded([it_('attrDef', 'warn', 'E1', 'A1')], ended)).toBe(false);
  });
});

describe('[TPG6F35-04] comparableSnapshot — 옛 형식 확정 사본은 비교하지 않는다(0009 · 목업 model.html 2811)', () => {
  const body = { schemaVer: 1, entities: [], relations: [], views: [], memos: [] };
  it('제출 사본(origin submit · entities 배열)은 비교할 수 있다', () => {
    expect(comparableSnapshot({ meta: { origin: 'submit' }, body })).toBe(true);
  });
  it('0009 이전 판(origin legacy · body.legacy) → 비교할 수 없다', () => {
    const legacy = { ...body, legacy: { migration: '0009', reason: '0009 이전 판 — 원본 사본 없음' } };
    expect(comparableSnapshot({ meta: { origin: 'legacy' }, body: legacy })).toBe(false);
    expect(comparableSnapshot({ meta: { origin: 'submit' }, body: legacy })).toBe(false);
    expect(comparableSnapshot({ meta: { origin: 'legacy' }, body })).toBe(false);
  });
  it('본문 형식이 다르면(entities 배열 없음) 비교할 수 없다', () => {
    expect(comparableSnapshot({ meta: { origin: 'submit' }, body: { schemaVer: 1 } })).toBe(false);
    expect(comparableSnapshot({ meta: { origin: 'submit' }, body: { entities: {}, relations: [] } })).toBe(false);
  });

  it('[BH-model-043] ⋯ 비교 — 옛 형식 확정 사본(0009 legacy)이면 ‘v3 확정본을 읽을 수 없습니다’ · 비교 결과 안내 없음', async () => {
    const legacyBody = { schemaVer: 1, entities: [], relations: [], views: [], memos: [], legacy: { migration: '0009', reason: '0009 이전 판 — 원본 사본 없음' } };
    const f = fakeVersions(meOf('tmod'), { snapshots: [{ snap: snapshot({ meta: { ...meta({ ver: 3 }), origin: 'legacy' }, kind: 'confirmed', docId: 'AP-2026-0012', body: legacyBody }) }] });
    renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items: itemsOfBody(snapBody()) } });
    await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThan(0));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const item = () => [...document.querySelectorAll<HTMLElement>('#moremenu [role="menuitem"]')].find((x) => /확정본과 비교/.test(x.textContent ?? ''));
    await waitFor(() => expect(item()).toBeTruthy());
    fireEvent.click(item()!);
    const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
    await waitFor(() => expect(toastText()).toContain('v3 확정본을 읽을 수 없습니다'));
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions/3/snapshot`).length).toBeGreaterThan(0);
    expect(toastText()).not.toMatch(/확정본 대비|바뀐 곳이 없습니다/);
  });
});
