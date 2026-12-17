// @vitest-environment jsdom
// T-P5-302 산출물 부록 화면 — 오른쪽 패널 ‘부록’(OUT-R05 · BH-outputs-034 ~ 038) · 같은 결과 옵션 중복 제거 표시(OUT-R03) ·
// 표준 준수검사 결과 미리보기 머리 · 엔터티별 행(BH-outputs-013 — 모델 화면과 같은 rules complianceOf). 가짜 서버 outputsServer.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { recentRowOf } from '../src/pages/outputs/outputsRules';
import { defaultCheckPolicy } from '@neodb/domain';
import { complianceOf } from '@neodb/rules';
import { renderApp } from './render';
import { CONF, MODEL_OK, fakeOutputs, installFetch, sentOf, type FakeOutputs } from './outputsServer';
import { meOf } from './fixtures';
import { apxBodyOf, apxHeadsOf, apxOnOf, apxToastOf, apxWhyLineOf, apxWhyOf, cmpHeadOf, compEntRowsOf, compPolicyOf, compSumOf, pagesOf, unmappedRowsOf } from '../src/pages/outputs/apxRows';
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
  snapFails = 0;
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

/** 사본 조회를 이만큼 먼저 실패시킨다(TP5302-05 — 시험마다 0으로) */
let snapFails = 0;
async function open(path: string, who = 'tmodin', setup?: (f: FakeOutputs) => void, meta: Record<string, unknown> = {}) {
  const f = fakeOutputs(meOf(who));
  setup?.(f);
  const base = f.responder;
  f.responder = async (url, init) => {
    const u = new URL(url, 'http://x');
    if (/^\/api\/v1\/areas\/a1\/versions\/3\/snapshot$/.test(u.pathname)) {
      if (snapFails > 0) {
        snapFails--;
        return { status: 500, body: { code: 'INTERNAL', message: 'x' } };
      }
      f.sent.push({ url, method: 'GET', body: undefined, headers: new Headers() });
      return { status: 200, body: { body: { schemaVer: 1, views: [], memos: [], ...SNAP_BODY }, docId: CONF.docId, kind: 'confirmed', meta: { areaId: 'a1', at: '2026-12-01T00:00:00.000Z', baseHash: null, hash: CONF.snapshotHash, ver: 3, by: 'u1', ...meta } } };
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

describe('리뷰 1 수정(TP5302-02 · 03 · 04) — 요약 · 상세 · 파일이 같은 판정 입력', () => {
  const pol = compPolicyOf(null, 'Oracle');
  /** 작업본 모델 — 사원 속성 a11(사원번호)이 표준(ok) · 엔터티 사원 · 부서가 엔터티 용어(et1 · et2)에 연결 */
  const WORK: PreviewModel = {
    entities: [
      { ...SNAP_BODY.entities[0]!, attrs: [A({ id: 'a11', name: '사원번호', phys: 'EMP_NO', s: 'ok', term: 't-a11' }), A({ id: 'a12', name: '사원명', phys: 'EMP_NM', s: 'ex', exReason: '이유' })], term: 'et1' },
      { ...SNAP_BODY.entities[1]!, attrs: [A({ id: 'a21', name: '부서번호', phys: 'DEPT_NO', s: 'ok', term: 't-a21' })], term: 'et2' },
    ],
    relations: [],
  } as unknown as PreviewModel;
  /** 서버(apps/api complianceInput)와 같은 입력으로 센 미준수 — 삭제된 용어 = 연결 끊김, 엔터티 용어 물리명(대소문자 무시)이 다르거나 없으면 미준수 */
  it('[BH-outputs-035][TP5302-02] 작업본 — 사전에서 삭제된 용어 · 없어진 엔터티 용어를 미매핑 · 요약에 같이 넣는다(표 건수 = 요약 미준수 수)', () => {
    const base = compSumOf(WORK, pol);
    const dict = { gone: ['사원번호'], entityTerms: [{ id: 'et1', phys: 'emp', active: true }] };
    const m: PreviewModel = { ...WORK, dict };
    const rows = unmappedRowsOf(m, pol);
    expect(rows).toEqual([
      ['사원.사원번호', 'EMP_NO', '삭제된 용어', ''],
      ['부서 (엔터티)', 'DEPT', '삭제된 용어', ''],
    ]);
    const s = compSumOf(m, pol);
    expect(rows.length).toBe(s.bad);
    expect(s.bad).toBe(base.bad + 2);
    // 엔터티 용어 물리명이 테이블명과 다르면 미준수(사라짐이 아니라 미준수)
    expect(unmappedRowsOf({ ...WORK, dict: { gone: [], entityTerms: [{ id: 'et1', phys: 'EMP', active: true }, { id: 'et2', phys: 'DEPT_X', active: true }] } }, pol)).toEqual([['부서 (엔터티)', 'DEPT', '미준수', '']]);
    // 엔터티별 행도 같은 입력
    expect(compEntRowsOf(m, pol).map((r) => r[2])).toEqual(['1', '1']);
  });
  it('[OUT-R05][TP5302-03] 선택한 테이블 — 판정은 전체 사본, 요약 · 미매핑 · 엔터티별 행은 고른 테이블만(파일과 같다)', () => {
    const all = unmappedRowsOf(PREVIEW, pol);
    expect(unmappedRowsOf(PREVIEW, pol, ['e2'])).toEqual(all.filter((r) => r[0] === '부서 (엔터티)'));
    const one = complianceOf({ entities: MODEL_OK.entities.filter((e) => e.id === 'e2'), relations: [] }, JUDGE);
    expect(compSumOf(PREVIEW, pol, ['e2'])).toMatchObject({ rate: one.rate, bad: one.bad, ex: one.ex, req: one.req, na: one.na });
    expect(compSumOf(PREVIEW, pol, null)).toMatchObject({ rate: C.rate, bad: C.bad, ex: C.ex, na: C.na });
    expect(compEntRowsOf(PREVIEW, pol, ['e2']).map((r) => r[0])).toEqual(['부서']);
  });
  it('[BH-outputs-037][TP5302-04] 쪽 수 — 서버 renderMeta.pages 그대로(렌더 결과가 없으면 붙이지 않는다)', () => {
    expect(pagesOf({ renderMeta: { pages: 5 } } as never)).toBe(' · 5쪽');
    expect(pagesOf({ renderMeta: null } as never)).toBe('');
    expect(pagesOf(undefined)).toBe('');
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
  it('[BH-outputs-013][TP5302-01] 확정본 · 제출 사본 — 검수 기준은 사본의 판(meta.checkVer)을 읽어 머리 · 엔터티별 행에 쓴다(지금 판 아님)', async () => {
    const { ver: _v, ...body } = defaultCheckPolicy();
    const f = await open('/outputs?area=a1&k=cmp', 'tmodin', (g) => {
      const base = g.responder;
      g.responder = async (url, init) => {
        const p = new URL(url, 'http://x').pathname;
        if (p === '/api/v1/rule-policy') return { status: 200, body: { at: null, body, by: null, ver: 7 } };
        if (p === '/api/v1/rule-policy/versions/2') {
          g.sent.push({ url, method: 'GET', body: undefined, headers: new Headers() });
          return { status: 200, body: { at: null, body, by: null, ver: 2 } };
        }
        return base(url, init);
      };
    }, { checkVer: 2 });
    await waitFor(() => expect($('#o-prev .ph').textContent).toBe(`요약 · 준수율 ${C.rate}% (미준수 ${C.bad}, 예외 ${C.ex}, 신청 중 ${C.req}, 비대상 ${C.na}) — 모델 화면과 같은 계산 · 검수 기준 v2`));
    expect(sentOf(f, 'GET', '/api/v1/rule-policy/versions/2').length).toBeGreaterThan(0);
    await waitFor(() => expect(rowsOf('#o-prev')).toEqual(compEntRowsOf(PREVIEW, compPolicyOf({ ...defaultCheckPolicy(), ver: 2 }, 'Oracle'))));
  });
  it('[OUT-R05][TP5302-03] 선택한 테이블 — 부록 미리보기 요약 · 미매핑은 고른 테이블만(판정은 전체 사본)', async () => {
    await open('/outputs?area=a1');
    fireEvent.change($('#o-scope'), { target: { value: 'pick' } });
    await waitFor(() => expect(document.querySelectorAll('#o-pick input[type="checkbox"]')).toHaveLength(2));
    fireEvent.click(within($('#o-pick')).getByText('DEPT', { exact: true }));
    fireEvent.click(box('rate'));
    fireEvent.click(box('unmap'));
    const one = complianceOf({ entities: MODEL_OK.entities.filter((e) => e.id === 'e2'), relations: [] }, JUDGE);
    await waitFor(() => expect([...document.querySelectorAll('#o-apx-prev .ph')].map((x) => x.textContent)).toEqual([
      `부록 A · 표준 준수율 — ${one.rate}% (미준수 ${one.bad} · 예외 ${one.ex} · 신청 중 ${one.req} · 비대상 ${one.na}) · 모델 화면과 같은 계산`,
      `부록 B · 미매핑 목록 — ${one.bad}건`,
    ]));
    expect(rowsOf('#o-apx-prev')).toEqual([['부서 (엔터티)', 'DEPT', '미준수', '']]);
  });
  it('[BH-outputs-037][TP5302-04] 최근 만든 산출물 — ERD PDF는 서버 쪽 수(renderMeta.pages) 그대로', () => {
    const x = { at: '2026-12-08T09:05:00Z', basisKind: 'confirmed', ver: 3, kind: 'erd', format: 'pdf', by: 'u1', byName: '김모델', renderMeta: { pages: 4 } } as never;
    expect(recentRowOf(x, '인사관리').what).toMatch(/ · 4쪽$/);
  });
});

describe('재리뷰 1 수정(TP5302-05) — 선택 테이블 부록 요약의 오류 · 재시도', () => {
  const FAIL = { status: 500, body: { code: 'INTERNAL', message: 'x' } };
  /** 선택 범위(DEPT) + 준수율 부록만 — 고른 테이블 요약은 사본 · 검수 기준 판을 읽어야 센다 */
  async function pickRateOnly() {
    fireEvent.change($('#o-scope'), { target: { value: 'pick' } });
    await waitFor(() => expect(document.querySelectorAll('#o-pick input[type="checkbox"]')).toHaveLength(2));
    fireEvent.click(within($('#o-pick')).getByText('DEPT', { exact: true }));
    fireEvent.click(box('rate'));
  }
  const one = complianceOf({ entities: MODEL_OK.entities.filter((e) => e.id === 'e2'), relations: [] }, JUDGE);
  const RATE_HEAD = `부록 A · 표준 준수율 — ${one.rate}% (미준수 ${one.bad} · 예외 ${one.ex} · 신청 중 ${one.req} · 비대상 ${one.na}) · 모델 화면과 같은 계산`;
  /** 오류 안내 + [다시 시도] → 누르면 다시 읽어 요약 */
  async function failThenRetry() {
    const head = () => $('#o-apx-prev .ph');
    await waitFor(() => expect(head().textContent).toMatch(/^준수율을 불러오지 못했습니다/));
    expect(within(head()).getByRole('alert').textContent).toMatch(/^준수율을 불러오지 못했습니다/);
    fireEvent.click(within(head()).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(head().textContent).toBe(RATE_HEAD));
  }
  it('[OUT-R05][TP5302-05] 사본 조회 실패 — 불러오는 중에 머물지 않고 오류 안내 + [다시 시도], 다시 읽으면 고른 테이블 요약', async () => {
    snapFails = 1;
    await open('/outputs?area=a1');
    await pickRateOnly();
    await failThenRetry();
  });
  it('[OUT-R05] F-1686(TP5302-06) 사본 조회 실패 · 미매핑 부록 — [다시 시도]는 표 오류 행에 한 번만(머리는 안내만)', async () => {
    snapFails = 1;
    await open('/outputs?area=a1');
    fireEvent.change($('#o-scope'), { target: { value: 'pick' } });
    await waitFor(() => expect(document.querySelectorAll('#o-pick input[type="checkbox"]')).toHaveLength(2));
    fireEvent.click(within($('#o-pick')).getByText('DEPT', { exact: true }));
    fireEvent.click(box('unmap'));
    const prev = () => $('#o-apx-prev');
    await waitFor(() => expect(prev().querySelector('tr.er')?.textContent).toMatch(/^미매핑 목록을 불러오지 못했습니다/));
    expect(within(prev()).getAllByRole('button', { name: '다시 시도' })).toHaveLength(1);
    expect(within(prev().querySelector('tr.er') as HTMLElement).getByRole('button', { name: '다시 시도' })).toBeTruthy();
    expect(prev().querySelector('.ph')!.textContent).toMatch(/^준수율을 불러오지 못했습니다/);
  });
  it('[OUT-R05][TP5302-05] 검수 기준(사본의 판) 조회 실패 — 오류 안내 + [다시 시도], 다시 읽으면 고른 테이블 요약', async () => {
    const { ver: _v, ...body } = defaultCheckPolicy();
    let fails = 1;
    await open('/outputs?area=a1', 'tmodin', (g) => {
      const base = g.responder;
      g.responder = async (url, init) => {
        const p = new URL(url, 'http://x').pathname;
        if (p === '/api/v1/rule-policy') return { status: 200, body: { at: null, body, by: null, ver: 7 } };
        if (p === '/api/v1/rule-policy/versions/2') return fails-- > 0 ? FAIL : { status: 200, body: { at: null, body, by: null, ver: 2 } };
        return base(url, init);
      };
    }, { checkVer: 2 });
    await pickRateOnly();
    await failThenRetry();
  });
});
