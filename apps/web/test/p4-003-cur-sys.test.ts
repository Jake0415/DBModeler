// @vitest-environment jsdom
// T-P4-003 수정 2(TP4003-R11 · 04) — 지금 시스템(목업 curSys)은 가장 최근에 연 시스템이다.
// 같은 탭에서 시스템 홈(ERP) → 다른 시스템(MES) 모델을 열고 → 앱 안 이동으로 사전 엑셀 일괄(결재 중 묶음)에 가면
// 다음 단계 안내(BH-excel-import-139)는 MES 기준으로 판정한다 — ERP만 담당하는 모델러에게는 숨긴다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, sampleSnapshot, useMemoryPort } from './modelFixtures';
import { batchOf, fakeBatches } from './dictBatchServer';

beforeAll(() => installFlowFakes());
let restore: (() => void) | null = null;
afterEach(() => {
  cleanup();
  restore?.();
  restore = null;
  localStorage.clear();
});
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const banner = () => $('#resume-banner')?.textContent ?? '';
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const MES = sys({ code: 'MES', name: '생산MES' });
const verOf = { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } as const;

function open(meId: string, areaSys: 'ERP' | 'MES') {
  restore = useMemoryPort({ seed: sampleSnapshot({ meta: { systemCode: areaSys, area: 'a1', ver: 3 } }) }).restore;
  const cat = fakeCatalog(meOf(meId), [ERP, MES], [area({ id: 'a1', name: '생산관리', systemCode: areaSys, version: { ...verOf } })]);
  const fb = fakeBatches(meOf(meId));
  fb.state.batch = batchOf({
    id: 'b-7', status: 'submitted', state: '신청됨', progress: 100, rowsDone: 5, rowsTotal: 5, rev: 3, fixRev: 1,
    counts: { new: 1, chg: 0, same: 0, waitSame: 0, waitDiff: 0, conflict: 0, pick: 0, pre: 0, err: 0, missing: 0 },
    docs: [{ id: 'REQ-2026-0031', step: 'da', title: 't', part: 0, n: 2, sub: { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 } }],
  });
  const responder: Responder = (url, init) => {
    const p = new URL(url, 'http://x').pathname;
    if (p.startsWith('/api/v1/dict-batches')) return fb.responder(url, init);
    if (p === '/api/v1/dictionary/search') return { status: 200, body: { items: [], mode: 'contains', nextCursor: null, total: 0 } };
    return cat.responder(url, init);
  };
  return renderApp('/system?sys=ERP', responder);
}

async function walk(meId: string, areaSys: 'ERP' | 'MES') {
  const v = open(meId, areaSys);
  // 시스템 홈(ERP)을 연다 — 셸의 지금 시스템 ERP
  await waitFor(() => expect(document.title).toContain('통합ERP'));
  // 앱 안 이동으로 모델(areaSys 영역)을 연다
  await v.go('/model?area=a1');
  await waitFor(() => expect($('[id="n-e-cust"]')).toBeTruthy());
  // 앱 안 이동으로 사전 엑셀 일괄(결재 중 묶음)
  await v.go('/excel-import?resume=b-7');
  await waitFor(() => expect(banner()).toContain('REQ-2026-0031 DA 승인. 신청된 묶음은 조회 전용입니다'));
  await act(async () => new Promise((r) => setTimeout(r, 50)));
  return v;
}

describe('지금 시스템 = 가장 최근에 연 시스템(TP4003-R11)', () => {
  it('[BH-excel-import-139] ERP 시스템 홈 → MES 모델 → 사전 엑셀 일괄: ERP만 편집하는 내부 모델러에게 다음 단계 안내를 숨긴다', async () => {
    await walk('tmodin', 'MES');
    expect(banner()).not.toContain('모델을 가져오세요');
    expect($('#resume-banner a[href="/import-excel"]')).toBeNull();
  });

  it('[BH-excel-import-139] ERP 시스템 홈 → ERP 모델 → 사전 엑셀 일괄: 담당 시스템이면 안내 · 링크를 보인다', async () => {
    await walk('tmodin', 'ERP');
    expect(banner()).toContain('사전이 준비되면(승인 뒤) 모델을 가져오세요.');
    expect(screen.getByRole('link', { name: '모델 엑셀 가져오기' }).getAttribute('href')).toBe('/import-excel');
  });
});
