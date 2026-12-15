// @vitest-environment jsdom
// T-P5-302 산출물 부록 화면 — 오른쪽 패널 ‘부록’(OUT-R05 · BH-outputs-034 ~ 038) · 같은 결과 옵션 중복 제거 표시(OUT-R03) ·
// 표준 준수검사 결과 미리보기 머리 · 엔터티별 행(BH-outputs-013 — 모델 화면과 같은 rules complianceOf). 가짜 서버 outputsServer.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { defaultCheckPolicy } from '@neodb/domain';
import { complianceOf } from '@neodb/rules';
import { renderApp } from './render';
import { CONF, MODEL_OK, fakeOutputs, installFetch, sentOf, type FakeOutputs } from './outputsServer';
import { meOf } from './fixtures';
import { apxBodyOf, apxHeadsOf, apxOnOf, apxToastOf, apxWhyLineOf, apxWhyOf, cmpHeadOf, compEntRowsOf, compPolicyOf, unmappedRowsOf } from '../src/pages/outputs/apxRows';
import type { PreviewModel } from '../src/pages/outputs/previewRows';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const EXPORTS = '/api/v1/areas/a1/exports';
const rowsOf = (sel: string) => [...document.querySelectorAll(`${sel} tbody tr`)].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? ''));
const box = (k: 'rate' | 'unmap') => $<HTMLInputElement>(`#o-apx-${k}`);

const WHY_IMAGE = '이미지 형식에는 부록을 붙일 수 없습니다 — PDF를 고르세요';
const WHY_RATE = '표준 준수검사 결과 본문과 같은 내용이라 넣지 않습니다(같은 결과 옵션 중복 제거)';
const WHY_UNMAP = '표준 준수검사 결과 본문에 속성별 상태가 이미 있어 넣지 않습니다(같은 결과 옵션 중복 제거)';

beforeEach(() => {
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * 사본 본문 — 문서 표시(s)를 속성에 싣는다(실제 사본과 같게 — 가짜 준수율 조회는 MODEL_OK.extra로 같은 판정).
 * 표준(ok) 표시는 연결 용어(term)가 있어야 인정된다(rules complianceMarkOf) — 실제 사본처럼 term을 함께 싣는다
 */
const A = (o: Record<string, unknown>) => ({ type: null, len: null, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const markOf = (id: string) => {
  const x = (MODEL_OK.extra?.attrs?.[id] ?? {}) as Record<string, unknown>;
  return x.s === 'ok' ? { ...x, term: `t-${id}` } : x;
};
const SNAP_BODY = {
  entities: MODEL_OK.entities.map((e) => ({ ...e, ref: null, imp: null, attrs: e.attrs.map((a) => A({ ...a, ...markOf(a.id) })) })),
  relations: [],
};
const PREVIEW: PreviewModel = SNAP_BODY as unknown as PreviewModel;

async function open(path: string, who = 'tmodin', setup?: (f: FakeOutputs) => void) {
  const f = fakeOutputs(meOf(who));
  setup?.(f);
  const base = f.responder;
  f.responder = async (url, init) => {
    const u = new URL(url, 'http://x');
    if (/^\/api\/v1\/areas\/a1\/versions\/3\/snapshot$/.test(u.pathname)) {
      f.sent.push({ url, method: 'GET', body: undefined, headers: new Headers() });
      return { status: 200, body: { body: { schemaVer: 1, views: [], memos: [], ...SNAP_BODY }, docId: CONF.docId, kind: 'confirmed', meta: { areaId: 'a1', at: '2026-12-01T00:00:00.000Z', baseHash: null, hash: CONF.snapshotHash, ver: 3, by: 'u1' } } };
    }
    return base(url, init);
  };
  installFetch(f);
  renderApp(path, f.responder);
  await waitFor(() => expect(document.querySelector('#o-ver option')).not.toBeNull());
  return f;
}

/** 가짜 준수율 조회와 같은 판정(MODEL_OK.extra · 기본 기준) — 화면 머리의 기대값 */
const JUDGE = { a11: { s: 'ok' as const }, a12: { s: 'ex' as const }, a13: { s: 'ok' as const }, a21: { s: 'ok' as const } };
const C = complianceOf(MODEL_OK, JUDGE);

describe('부록 규칙(apxRows — rules exportAppendixWhy · complianceOf · complianceUnmapped 그대로)', () => {
  it('[OUT-R03][BH-outputs-036][BH-outputs-037] 넣지 않는 이유 — 이미지 형식 · 준수검사 본문과 같은 결과, 그 밖은 없음', () => {
    expect(apxWhyOf('erd', 'png', 'rate')).toBe(WHY_IMAGE);
    expect(apxWhyOf('erd', 'svg', 'unmap')).toBe(WHY_IMAGE);
    expect(apxWhyOf('erd', 'pdf', 'rate')).toBe('');
    expect(apxWhyOf('cmp', 'xlsx', 'rate')).toBe(WHY_RATE);
    expect(apxWhyOf('cmp', 'xlsx', 'unmap')).toBe(WHY_UNMAP);
    expect(apxWhyOf('tbl', 'xlsx', 'unmap')).toBe('');
    expect(apxWhyLineOf('cmp', 'xlsx')).toBe(`${WHY_RATE} · ${WHY_UNMAP}`);
    expect(apxWhyLineOf('erd', 'png')).toBe(WHY_IMAGE);
    expect(apxWhyLineOf('tbl', 'pdf')).toBe('');
  });
  it('[OUT-R05][OUT-R03] 고른 부록 — 이유가 있는 칸은 빼고 보낸다 · 아무것도 없으면 요청에 칸 없음', () => {
    expect(apxOnOf('tbl', 'xlsx', { rate: true, unmap: true })).toEqual(['rate', 'unmap']);
    expect(apxOnOf('cmp', 'xlsx', { rate: true, unmap: true })).toEqual([]);
    expect(apxOnOf('erd', 'png', { rate: true, unmap: false })).toEqual([]);
    expect(apxBodyOf(['unmap'])).toEqual({ appendix: { unmap: true } });
    expect(apxBodyOf([])).toEqual({});
  });
  it('[BH-outputs-038] 결과 토스트 끝 — 서버가 넣은 부록만(뺀 것은 없음)', () => {
    expect(apxToastOf({ rate: true, unmap: true, dropped: {} })).toBe(' · 부록: 표준 준수율 · 미매핑 목록');
    expect(apxToastOf({ rate: false, unmap: true, dropped: { rate: 'dupRate' } })).toBe(' · 부록: 미매핑 목록');
    expect(apxToastOf({ rate: false, unmap: false, dropped: { rate: 'image', unmap: 'image' } })).toBe('');
    expect(apxToastOf(undefined)).toBe('');
  });
  it('[BH-outputs-035] 부록 머리 — 하나만 고르면 그것이 부록 A, 미매핑 수는 목록 전체 수', () => {
    expect(apxHeadsOf(['rate', 'unmap'], C, 7)).toEqual({ rate: `부록 A · 표준 준수율 — ${C.rate}% (미준수 ${C.bad} · 예외 ${C.ex} · 신청 중 ${C.req} · 비대상 ${C.na}) · 모델 화면과 같은 계산`, unmap: '부록 B · 미매핑 목록 — 7건' });
    expect(apxHeadsOf(['unmap'], C, 0).unmap).toBe('부록 A · 미매핑 목록 — 0건');
    expect(apxHeadsOf(['rate'], { ...C, rate: null }, 0).rate).toBe(`부록 A · 표준 준수율 — 미산정 (미준수 ${C.bad} · 예외 ${C.ex} · 신청 중 ${C.req} · 비대상 ${C.na}) · 모델 화면과 같은 계산`);
  });
  it('[BH-outputs-035][OUT-R05] 미매핑 목록 — 엔터티(‘<이름> (엔터티)’) · 속성 행, 상태 이름 · 후보 비고, 수는 준수율의 미준수 수와 같다', () => {
    const pol = compPolicyOf(null, 'Oracle');
    const rows = unmappedRowsOf(PREVIEW, pol);
    expect(rows).toEqual([
      ['사원 (엔터티)', 'EMP', '미준수', ''],
      ['부서 (엔터티)', 'DEPT', '미준수', ''],
    ]);
    expect(rows.length).toBe(C.bad);
    const unreg: PreviewModel = { entities: [{ ...SNAP_BODY.entities[0]!, attrs: [A({ id: 'x1', name: '비고', phys: 'RMK', s: 'unreg' }), A({ id: 'x2', name: '메모', phys: '' })] }], relations: [], extra: { attrs: { x1: { cand: true } } } } as unknown as PreviewModel;
    expect(unmappedRowsOf(unreg, pol)).toEqual([
      ['사원 (엔터티)', 'EMP', '미준수', ''],
      ['사원.비고', 'RMK', '미등록', '후보 있음'],
      ['사원.메모', '—', '미준수', ''],
    ]);
  });
  it('[BH-outputs-013] 엔터티별 행 — 이름 순 · 대상 · 미준수 · 예외 · 비대상 · 준수율(엔터티 하나만 든 모델로 같은 complianceOf)', () => {
    const pol = compPolicyOf(null, 'Oracle');
    const one = (id: string) => complianceOf({ entities: MODEL_OK.entities.filter((e) => e.id === id), relations: [] }, JUDGE);
    const d = one('e2'), s = one('e1');
    expect(compEntRowsOf(PREVIEW, pol)).toEqual([
      ['부서', String(d.tot), String(d.bad), String(d.ex), String(d.na), `${d.rate}%`],
      ['사원', String(s.tot), String(s.bad), String(s.ex), String(s.na), `${s.rate}%`],
    ]);
    expect(cmpHeadOf(C, 9)).toBe(`요약 · 준수율 ${C.rate}% (미준수 ${C.bad}, 예외 ${C.ex}, 신청 중 ${C.req}, 비대상 ${C.na}) — 모델 화면과 같은 계산 · 검수 기준 v9`);
    expect(cmpHeadOf({ ...C, off: 2 }, null)).toBe(`요약 · 준수율 ${C.rate}% (미준수 ${C.bad}, 예외 ${C.ex}, 신청 중 ${C.req}, 비대상 ${C.na}, 미적용 규칙 2개) — 모델 화면과 같은 계산`);
    expect(compPolicyOf({ ...defaultCheckPolicy(), ver: 4 }, 'MySQL')).toMatchObject({ ver: 4, dbms: 'MySQL' });
  });
});

describe('[OUT-R05] 오른쪽 패널 ‘부록’ — 화면', () => {
  it('[BH-outputs-034] 부록 칸 — 표준 준수율 요약 · 미매핑 목록 체크(처음엔 꺼짐) · 부록 미리보기 없음', async () => {
    await open('/outputs?area=a1');
    expect($('#o-apx legend').textContent).toBe('부록');
    expect([...document.querySelectorAll('#o-apx label')].map((l) => l.textContent?.trim())).toEqual(['표준 준수율 요약', '미매핑 목록(표준 미준수 엔터티 · 속성)']);
    expect(box('rate').checked).toBe(false);
    expect(box('unmap').checked).toBe(false);
    expect(box('rate').disabled).toBe(false);
    expect($('#o-apx-why').textContent).toBe('');
    expect($('#o-apx-prev').hidden).toBe(true);
  });
  it('[BH-outputs-035] 부록 체크 — 미리보기 아래 부록 A 준수율 · 부록 B 미매핑 표(6행까지), 하나만이면 그것이 부록 A', async () => {
    await open('/outputs?area=a1');
    fireEvent.click(box('rate'));
    await waitFor(() => expect($('#o-apx-prev').hidden).toBe(false));
    await waitFor(() => expect($('#o-apx-prev .ph').textContent).toBe(`부록 A · 표준 준수율 — ${C.rate}% (미준수 ${C.bad} · 예외 ${C.ex} · 신청 중 ${C.req} · 비대상 ${C.na}) · 모델 화면과 같은 계산`));
    fireEvent.click(box('unmap'));
    await waitFor(() => expect([...document.querySelectorAll('#o-apx-prev .ph')].map((x) => x.textContent)[1]).toBe(`부록 B · 미매핑 목록 — ${C.bad}건`));
    expect([...document.querySelectorAll('#o-apx-prev th')].map((x) => x.textContent)).toEqual(['엔터티.속성', '물리명', '상태', '비고']);
    expect(rowsOf('#o-apx-prev')).toEqual([
      ['사원 (엔터티)', 'EMP', '미준수', ''],
      ['부서 (엔터티)', 'DEPT', '미준수', ''],
    ]);
    fireEvent.click(box('rate'));
    expect([...document.querySelectorAll('#o-apx-prev .ph')].map((x) => x.textContent)).toEqual([`부록 A · 미매핑 목록 — ${C.bad}건`]);
    fireEvent.click(box('unmap'));
    expect($('#o-apx-prev').hidden).toBe(true);
  });
  it('[BH-outputs-036][OUT-R03] 표준 준수검사 결과 카드 — 두 칸 흐리게 + 이유(중복 제거), 부록 미리보기 없음 · 만들기 요청에 부록 없음', async () => {
    const f = await open('/outputs?area=a1');
    fireEvent.click(box('rate'));
    fireEvent.click(box('unmap'));
    fireEvent.click($('#cards .ocard[data-k="cmp"]'));
    await waitFor(() => expect(box('rate').disabled).toBe(true));
    expect(box('unmap').disabled).toBe(true);
    expect(box('rate').closest('label')!.title).toBe(WHY_RATE);
    expect(box('unmap').closest('label')!.title).toBe(WHY_UNMAP);
    expect($('#o-apx-why').textContent).toBe(`${WHY_RATE} · ${WHY_UNMAP}`);
    expect($('#o-apx-prev').hidden).toBe(true);
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).not.toBe('true'));
    fireEvent.click($('#o-go'));
    await waitFor(() => expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(1));
    expect(sentOf(f, 'POST', EXPORTS)[0]!.body).not.toHaveProperty('appendix');
  });
  it('[BH-outputs-037][OUT-R03] ERD png · svg — 두 칸 흐리게 + 이미지 이유, PDF로 바꾸면 다시 고를 수 있다', async () => {
    await open('/outputs?area=a1&k=erd');
    fireEvent.change($('#o-fmt'), { target: { value: 'png' } });
    expect(box('rate').disabled).toBe(true);
    expect(box('unmap').disabled).toBe(true);
    expect($('#o-apx-why').textContent).toBe(WHY_IMAGE);
    fireEvent.change($('#o-fmt'), { target: { value: 'svg' } });
    expect($('#o-apx-why').textContent).toBe(WHY_IMAGE);
    fireEvent.change($('#o-fmt'), { target: { value: 'pdf' } });
    expect(box('rate').disabled).toBe(false);
    expect(box('unmap').disabled).toBe(false);
    expect($('#o-apx-why').textContent).toBe('');
    fireEvent.click(box('unmap'));
    expect(box('unmap').checked).toBe(true);
  });
  it('[BH-outputs-038][OUT-R05] 부록을 고른 채 만들기 — 요청 appendix { rate, unmap } · 결과 토스트 끝 ‘ · 부록: 표준 준수율 · 미매핑 목록’', async () => {
    const f = await open('/outputs?area=a1', 'tmodin', (g) => {
      g.autoDone = true;
    });
    fireEvent.click(box('rate'));
    fireEvent.click(box('unmap'));
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).not.toBe('true'));
    fireEvent.click($('#o-go'));
    expect(await screen.findByText('인사관리_테이블 정의서_v3.xlsx을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요 · 기관 양식 · 표지 포함 · 부록: 표준 준수율 · 미매핑 목록')).toBeTruthy();
    expect((sentOf(f, 'POST', EXPORTS)[0]!.body as Record<string, unknown>).appendix).toEqual({ rate: true, unmap: true });
  });
  it('[BH-outputs-038] 만들기 권한 · 흐리게 규칙은 그대로(out.export) — 조회 전용은 부록을 골라도 만들기 흐리게, 부록 칸은 미리보기용으로 고를 수 있다', async () => {
    const f = await open('/outputs?area=a1', 'tview');
    fireEvent.click(box('rate'));
    expect(box('rate').checked).toBe(true);
    await waitFor(() => expect($('#o-go').getAttribute('aria-disabled')).toBe('true'));
    fireEvent.click($('#o-go'));
    expect(sentOf(f, 'POST', EXPORTS)).toHaveLength(0);
  });
});

describe('[BH-outputs-013] 표준 준수검사 결과 미리보기 머리 — 모델 화면과 같은 계산', () => {
  it('[BH-outputs-013][ST-R08] 머리 ‘… — 모델 화면과 같은 계산 · 검수 기준 vN’ · 엔터티별 행(대상 · 미준수 · 예외 · 비대상 · 준수율)', async () => {
    await open('/outputs?area=a1&k=cmp');
    await waitFor(() => expect($('#o-prev .ph').textContent).toBe(`요약 · 준수율 ${C.rate}% (미준수 ${C.bad}, 예외 ${C.ex}, 신청 중 ${C.req}, 비대상 ${C.na}) — 모델 화면과 같은 계산 · 검수 기준 v${defaultCheckPolicy().ver}`));
    const pol = compPolicyOf(null, 'Oracle');
    await waitFor(() => expect(rowsOf('#o-prev')).toEqual(compEntRowsOf(PREVIEW, pol)));
    expect(rowsOf('#o-prev').map((r) => r[0])).toEqual(['부서', '사원']);
    expect([...document.querySelectorAll('#o-prev th')].map((x) => x.textContent)).toEqual(['엔터티', '대상', '미준수', '예외', '비대상', '준수율']);
  });
});
