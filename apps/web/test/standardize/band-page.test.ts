// @vitest-environment jsdom
// 표준 맞추기 화면 — 진단 문구 · 미등록 표시(BH-012 · 013) · ‘처음 표준화’ 진행 띠(BH-054 · 060) 화면 시험(T-P2-505w).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { area } from '../catalogServer';
import { A1, A2, ROWS, fakeStd, row, type FakeStd } from './stdServer';
// 준수율 조회(엔터티 수 — TP2505w-03)는 가짜 서버에 없으면 판정 행 기준으로 센다
import type { StdAlignRow } from '../../src/pages/standardize/port';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const trOf = (id: string) => $(`#rows tr[data-id="${id}"]`)!;
/** 확정한 적 없는 ERP 영역(tmodin이 편집할 수 있음) */
const NEW = area({ id: 'a3', name: '신규영역', systemCode: 'ERP', version: { ver: 1, state: 'edit', baseVer: null, rev: 1, work: null } });
/** 과거 판 보기용 — 지금 판 v2(확정한 적 없음으로 둬 ?ver 차이만 띠를 가르게) */
const OLD = area({ id: 'a5', name: '판영역', systemCode: 'ERP', version: { ver: 2, state: 'edit', baseVer: null, rev: 1, work: null } });
const REVIEW = area({ id: 'a4', name: '결재영역', systemCode: 'ERP', version: { ver: 1, state: 'review', baseVer: null, rev: 1, work: null } });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function open(path: string, who = 'tmodin', rows?: StdAlignRow[], setup?: (f: FakeStd) => void) {
  const f = fakeStd(meOf(who), { areas: [A1, A2, NEW, REVIEW, OLD], ...(rows ? { rows } : {}) });
  setup?.(f);
  renderApp(path, f.responder);
  await waitFor(() => expect($('#chips')).not.toBeNull());
  await waitFor(() => expect(document.querySelectorAll('#rows tr').length).toBeGreaterThan(0));
  return f;
}

describe('진단 문구 · 미등록 표시', () => {
  it('[BH-standardize-012] 판정 칸 — 코드 + 목업 진단 문구(사유 라벨 아님)', async () => {
    await open('/standardize?area=a1');
    expect(trOf('at1').querySelector('.dx')!.textContent).toBe('T-HAVE 사전에 있음 T-000123');
    expect(trOf('at7').querySelector('.dx')!.textContent).toBe('T-WAIT REQ-2026-0007 진행 중 — 기다림');
    expect(trOf('E2').querySelector('.dx')!.textContent).toBe('E-NAME 테이블명 미정 — 엔터티 용어 신청');
    expect(trOf('at1').querySelector('.dx')!.textContent).not.toContain('용어 미지정');
  });
  it('[BH-standardize-013] 미등록 행 — ‘W-UNREG 미등록 단어 ‘X’’ · 이름 칸 아랫줄 ‘‘X’ 미등록’(서버가 단어를 안 주면 이름)', async () => {
    await open('/standardize?area=a1', 'tmodin', [...ROWS, row({ itemId: 'u2', name: '빙글코드', st: 'unreg', code: 'W-UNREG', reason: 'term_missing', s: 'unreg', actions: ['cand_register', 'keep_ex'] })]);
    expect(trOf('at3').querySelector('.dx')!.textContent).toBe('W-UNREG 미등록 단어 ‘수령자’');
    expect(trOf('u2').querySelector('.dx')!.textContent).toBe('W-UNREG 미등록 단어 ‘빙글코드’');
    expect(trOf('u2').textContent).toContain('‘빙글코드’ 미등록');
  });
});

describe('처음 표준화 진행 띠', () => {
  it('[BH-standardize-054] 확정한 적 없는 영역 — 띠 4단계 · 끝난 단계 ✓ + 건수 · ②에 목록 안내', async () => {
    await open('/standardize?area=a3');
    const band = $('#flow-slot .flowband')!;
    expect(band.getAttribute('aria-label')).toBe('처음 표준화 진행 — 지금 2단계 표준 입히기');
    const li = [...band.querySelectorAll('li')];
    expect(li.map((x) => x.className)).toEqual(['done', 'cur', 'todo', 'todo']);
    expect(li[0]!.textContent).toBe('✓모델 등록 끝남엔터티 3 · 속성 7');
    expect(li[1]!.getAttribute('aria-current')).toBe('step');
    expect(li[1]!.textContent).toContain('사전에 있음 2');
    expect(li[1]!.textContent).toContain('아래 목록에서 [사전에 있음]을 골라 [선택 적용]');
    expect(li[2]!.textContent).toContain('조합 가능 1 · 미등록 단어 · 기준 위반 2 · 신청 중 1');
    // 배너 순서 — 띠 다음에 승인 띠 · 맥락 띠(목업 35줄)
    expect(band.closest('#flow-slot')!.previousElementSibling!.className).toBe('page-header');
  });
  it('[BH-standardize-054] 확정한 적 있는 영역 — 띠 없음', async () => {
    await open('/standardize?area=a1');
    expect($('.flowband')).toBeNull();
  });
  it('[BH-standardize-054] [닫기] — 이 영역에서 다시 안 보이고 초점은 켜진 상태 칩으로', async () => {
    await open('/standardize?area=a3');
    fireEvent.click($('[data-flow-x]')!);
    await waitFor(() => expect($('.flowband')).toBeNull());
    expect(document.activeElement).toBe($('#chips .chip.on'));
    expect(document.body.textContent).toContain('‘처음 표준화’ 진행 띠를 닫았습니다');
    cleanup();
    await open('/standardize?area=a3');
    expect($('.flowband')).toBeNull();
  });
  it('[BH-standardize-054] 화면의 주 버튼([선택 적용] 켜짐)이 보이면 띠 버튼은 보조, 선택을 지우면 다시 주 버튼', async () => {
    const rows = ROWS.filter((r) => r.st !== 'okapply' && r.st !== 'req'); // 기본 체크 행 없음
    await open('/standardize?area=a3', 'tmodin', rows);
    const wiz = () => $('#flow-slot a[data-flow-act="wiz"]')!;
    expect(wiz().textContent).toBe('용어 자동분석');
    expect(wiz().getAttribute('href')).toBe('/term-wizard?area=a3&from=standardize');
    expect(wiz().classList.contains('primary')).toBe(true);
    // 예외 처리 행 고르기 → [선택 적용] 주 버튼 → 띠는 보조
    fireEvent.click(trOf('at4').querySelector('input[type=checkbox]')!);
    await waitFor(() => expect($('#sd-apply')!.classList.contains('primary')).toBe(true));
    expect(wiz().classList.contains('primary')).toBe(false);
    fireEvent.click(trOf('at4').querySelector('input[type=checkbox]')!);
    await waitFor(() => expect(wiz().classList.contains('primary')).toBe(true));
  });
  it('[BH-standardize-060] ③ 단계에서 용어 신청 · 후보 등록을 고르면 [선택 적용]은 보조', async () => {
    const rows = ROWS.filter((r) => r.st !== 'okapply' && r.st !== 'req'); // 기본 체크 행 없음
    await open('/standardize?area=a3', 'tmodin', rows);
    fireEvent.click(trOf('E2').querySelector('input[type=checkbox]')!);
    await waitFor(() => expect($('#sd-n')!.textContent).toBe('1건 선택'));
    expect($('#sd-apply')!.classList.contains('primary')).toBe(false);
    // 확정한 적 있는 영역(띠 없음)에서는 그대로 주 버튼
    cleanup();
    await open('/standardize?area=a1', 'tmodin', rows);
    fireEvent.click(trOf('E2').querySelector('input[type=checkbox]')!);
    await waitFor(() => expect($('#sd-n')!.textContent).toBe('1건 선택'));
    expect($('#sd-apply')!.classList.contains('primary')).toBe(true);
  });
  it('[BH-standardize-054] 승인 띠 [반영]이 보이면 띠 버튼은 보조 · [반영]이 주 버튼(TP2505w-05)', async () => {
    const rows = [
      ...ROWS.filter((r) => r.st !== 'okapply' && r.st !== 'req'),
      row({ itemId: 'd1', st: 'ok', code: 'T-DONE', actions: ['apply_term'], proposal: { termId: 'T-9', name: 'd1', phys: 'D1', domainId: null } }),
    ];
    await open('/standardize?area=a3', 'tmodin', rows);
    expect($('#done-band')).not.toBeNull();
    expect($('#flow-slot')!.nextElementSibling!.id).toBe('done-band');
    expect($('#flow-slot .flowband')!.getAttribute('aria-label')).toBe('처음 표준화 진행 — 지금 3단계 남은 용어');
    expect($('#done-apply')!.classList.contains('primary')).toBe(true);
    const wiz = $('#flow-slot a[data-flow-act="wiz"]')!;
    expect(wiz.classList.contains('btn')).toBe(true);
    expect(wiz.classList.contains('primary')).toBe(false);
  });
  it('[BH-standardize-054] 같은 화면 링크 [검수 기준 위반 보기] — 칩 · 표시 행이 바뀐다(TP2505w-01)', async () => {
    const rows = ROWS.filter((r) => ['rule', 'ok', 'ex'].includes(r.st));
    await open('/standardize?area=a3', 'tmodin', rows);
    expect($('#chips .chip.on')!.dataset.filter).toBe('');
    fireEvent.click($('#flow-slot a[data-flow-act="rule"]')!);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe('rule'));
    expect([...document.querySelectorAll<HTMLElement>('#rows tr[data-id]')].map((t) => t.dataset.id)).toEqual(['at4']);
  });
  it('[F-641][BH-standardize-054] 모델 맥락(e · a)으로 들어온 뒤 띠 링크 — 띠 목적지 주소로 이동해 맥락이 빠지고 칩이 맞춰진다(TP2505w-R1-01, 목업 app.js 1878)', async () => {
    const rows = ROWS.filter((r) => ['rule', 'ok', 'ex'].includes(r.st));
    await open('/standardize?area=a3&e=E1&a=at1', 'tmodin', rows);
    await waitFor(() => expect($('#ctx')).not.toBeNull());
    fireEvent.click($('#flow-slot a[data-flow-act="rule"]')!);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe('rule'));
    // 목업 띠 링크 = standardize.html?area=…&f=rule — e · a가 없어 맥락 띠(‘해당 행 n개를 표시했습니다’)가 사라진다
    await waitFor(() => expect($('#ctx')).toBeNull());
    expect([...document.querySelectorAll<HTMLElement>('#rows tr[data-id]')].map((t) => t.dataset.id)).toEqual(['at4']);
  });
  it('[TPFB1-01][F-641][BH-standardize-050] 띠 링크 → 뒤로 → 앞으로 — 주소의 필터 · 모델 맥락대로 칩과 행을 다시 맞춘다(목업 standardize.html 492 ~ 502)', async () => {
    const rows = ROWS.filter((r) => ['rule', 'ok', 'ex'].includes(r.st));
    const f = fakeStd(meOf('tmodin'), { areas: [A1, A2, NEW, REVIEW, OLD], rows });
    const view = renderApp('/standardize?area=a3&e=E1&a=at1', f.responder);
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBeGreaterThan(0));
    await waitFor(() => expect($('#ctx')).not.toBeNull());
    const ids = () => [...document.querySelectorAll<HTMLElement>('#rows tr[data-id]')].map((t) => t.dataset.id);
    const all = ids();
    expect($('#chips .chip.on')!.dataset.filter).toBe('');
    fireEvent.click($('#flow-slot a[data-flow-act="rule"]')!);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe('rule'));
    await waitFor(() => expect($('#ctx')).toBeNull());
    expect(ids()).toEqual(['at4']);
    // 뒤로 — 맥락 주소(f 없음)로 돌아오면 칩도 전체 · 맥락 띠 · 모든 행
    await view.go(-1);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe(''));
    await waitFor(() => expect($('#ctx')).not.toBeNull());
    expect(ids()).toEqual(all);
    // 앞으로 — 띠 목적지(f=rule)로 다시
    await view.go(1);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe('rule'));
    await waitFor(() => expect($('#ctx')).toBeNull());
    expect(ids()).toEqual(['at4']);
  });
  it('[TPFB1-01][BH-standardize-050] 맥락 행을 가리는 필터 주소로 뒤로 오면 전체 목록 · 칩을 직접 누른 필터는 맥락이 가려져도 그대로', async () => {
    const rows = ROWS.filter((r) => ['rule', 'ok', 'ex'].includes(r.st));
    const f = fakeStd(meOf('tmodin'), { areas: [A1, A2, NEW, REVIEW, OLD], rows });
    const view = renderApp('/standardize?area=a3', f.responder);
    await waitFor(() => expect($('#chips .chip.on')).not.toBeNull());
    await waitFor(() => expect(document.querySelectorAll('#rows tr[data-id]').length).toBeGreaterThan(0));
    // 칩을 직접 누르면 그 필터 그대로(맥락 검사로 되돌리지 않음)
    fireEvent.click($('#chips .chip[data-filter="rule"]')!);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe('rule'));
    // 맥락 행(at5 · 표준)이 rule 필터에 가려지는 맥락 주소로 이동 → 전체(목업 500줄)
    await view.go('/standardize?area=a3&f=rule&e=E1&a=at5');
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe(''));
    expect($('#rows tr[data-id="at5"]')).not.toBeNull();
    await view.go(-1);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe('rule'));
    fireEvent.click($('#chips .chip[data-filter="ok"]')!);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe('ok'));
    await new Promise((r) => setTimeout(r, 50));
    expect($('#chips .chip.on')!.dataset.filter).toBe('ok');
  });
  it('[BH-standardize-054] 같은 화면 링크를 보조 키(Ctrl · Shift · Cmd)나 가운데 버튼으로 누르면 가로채지 않는다(R1-02)', async () => {
    const rows = ROWS.filter((r) => ['rule', 'ok', 'ex'].includes(r.st));
    await open('/standardize?area=a3', 'tmodin', rows);
    const link = $('#flow-slot a[data-flow-act="rule"]')!;
    for (const o of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true, ...o });
      link.dispatchEvent(ev);
      // 브라우저 기본 동작(새 탭 · 새 창)을 막지 않고 칩도 그대로
      expect(ev.defaultPrevented).toBe(false);
      await new Promise((r) => setTimeout(r, 20));
      expect($('#chips .chip.on')!.dataset.filter).toBe('');
    }
  });
  it('[BH-standardize-054] 판정 만드는 중 · 판정 실패 · 과거 판 보기 — 진행 띠 없음(TP2505w-04)', async () => {
    // 만드는 중(head.state building — 목록이 비고 숫자가 0이라 ① 단계로 잘못 보이지 않게)
    let f = fakeStd(meOf('tmodin'), { areas: [A1, A2, NEW, REVIEW, OLD] });
    f.state = 'building';
    renderApp('/standardize?area=a3', f.responder);
    await waitFor(() => expect($('#head-stale')).not.toBeNull());
    expect($('#flow-slot')).toBeNull();
    cleanup();
    // 실패(head.state failed)
    f = fakeStd(meOf('tmodin'), { areas: [A1, A2, NEW, REVIEW, OLD] });
    f.state = 'failed';
    renderApp('/standardize?area=a3', f.responder);
    await waitFor(() => expect(document.querySelector('.banner.danger[role=alert]')).not.toBeNull());
    expect($('#flow-slot')).toBeNull();
    cleanup();
    // 과거 판(?ver= 이 지금 판과 다름) — 같은 영역 지금 판을 열면 띠가 보이는 것과 대조
    await open('/standardize?area=a5');
    expect($('#flow-slot .flowband')).not.toBeNull();
    cleanup();
    await open('/standardize?area=a5&ver=1');
    expect($('#ro-band')).not.toBeNull();
    expect($('#flow-slot')).toBeNull();
  });
  it('[BH-standardize-054] 같은 화면 링크 [표준 맞추기에서 반영] — 할 일 칩으로(TP2505w-01)', async () => {
    const rows = [...ROWS.filter((r) => r.st !== 'okapply' && r.st !== 'req'), row({ itemId: 'd1', st: 'ok', code: 'T-DONE', actions: ['apply_term'] })];
    await open('/standardize?area=a3', 'tmodin', rows);
    fireEvent.click($('#flow-slot a[data-flow-act="std"]')!);
    await waitFor(() => expect($('#chips .chip.on')!.dataset.filter).toBe('todo'));
    expect(trOf('at5' as string)).toBeNull();
    expect(trOf('E2')).not.toBeNull();
  });
  it('[BH-standardize-054] [닫기] — [전체]가 아닌 칩이 켜져 있으면 그 칩으로 초점(TP2505w-02)', async () => {
    await open('/standardize?area=a3&f=unreg');
    expect($('#chips .chip.on')!.dataset.filter).toBe('unreg');
    fireEvent.click($('[data-flow-x]')!);
    await waitFor(() => expect($('.flowband')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe($('#chips .chip.on')));
    expect((document.activeElement as HTMLElement).dataset.filter).toBe('unreg');
  });
  it('[BH-standardize-054] 판정 행이 없는 등록 엔터티도 센다 — 모델 기준 엔터티 수(TP2505w-03)', async () => {
    // 판정 행은 E1(속성 1)뿐, 모델에는 엔터티 3개(준수율 조회 entities — 작업본 기준)
    const rows = [row({ itemId: 'x1', st: 'comb', code: 'T-COMB', s: 'comb', actions: ['request_term', 'keep_ex'] })];
    const f = fakeStd(meOf('tmodin'), { areas: [A1, A2, NEW, REVIEW], rows });
    const base = f.responder;
    const asked: string[] = [];
    const ent = (id: string) => ({ entityId: id, name: id, phys: id, tot: 0, bad: 0, violations: [] });
    renderApp('/standardize?area=a3', (url, init) => {
      const u = new URL(url, 'http://x');
      if (u.pathname === '/api/v1/areas/a3/compliance') {
        asked.push(u.search);
        return { status: 200, body: { basis: {}, bad: 0, ex: 0, gone: 0, na: 0, off: 0, rate: null, req: 0, rule: 0, tot: 1, entities: [ent('E1'), ent('E8'), ent('E9')] } };
      }
      return base(url, init);
    });
    await waitFor(() => expect($('#flow-slot .flowband li')!.textContent).toBe('✓모델 등록 끝남엔터티 3 · 속성 1'));
    expect(asked[0]).toBe('?basis=work');
  });
  it('[BH-standardize-054] 판정 행이 하나도 없어도 등록 엔터티가 있으면 ①이 아님(TP2505w-03)', async () => {
    const f = fakeStd(meOf('tmodin'), { areas: [A1, A2, NEW, REVIEW], rows: [] });
    const base = f.responder;
    renderApp('/standardize?area=a3', (url, init) => {
      if (new URL(url, 'http://x').pathname === '/api/v1/areas/a3/compliance')
        return { status: 200, body: { basis: {}, bad: 0, ex: 0, gone: 0, na: 0, off: 0, rate: null, req: 0, rule: 0, tot: 0, entities: [{ entityId: 'E1', name: 'E1', phys: 'E1', tot: 0, bad: 0, violations: [] }] } };
      return base(url, init);
    });
    await waitFor(() => expect($('#flow-slot .flowband')!.getAttribute('aria-label')).toBe('처음 표준화 진행 — 지금 4단계 검증 · 신청'));
  });
  it('[BH-standardize-054] 모델러가 아닌 사용자 — 조회 전용 띠 다음에 진행 띠, 버튼 대신 ‘모델러가 처리할 단계’', async () => {
    await open('/standardize?area=a3', 'tview');
    const band = $('#flow-slot .flowband')!;
    expect($('#ro-band')!.nextElementSibling!.id).toBe('flow-slot');
    expect(band.textContent).toContain('모델러가 처리할 단계');
    expect(band.querySelector('a.btn')).toBeNull();
  });
  it('[BH-standardize-054] 결재 중 — 버튼 흐리게 + 이유, 누르면 이유 알림', async () => {
    // 결재 중 버전은 버전 목록(열람 판정)을 읽어 열람 가능이 확인된 뒤에만 목록을 읽는다(T-P2-G6F06 — BH-062 · R1-04) — 사본이 있는 버전 목록을 준다
    await open('/standardize?area=a4', 'tmodin', undefined, (f) => (f.versions = { a4: [{ ver: 1, state: 'review', docId: 'REQ-2026-0042', snapshot: { areaId: 'a4' } }] }));
    // 띠가 그려질 때까지 기다린다
    const band = await waitFor(() => {
      const b = $('#flow-slot .flowband');
      expect(b).not.toBeNull();
      return b!;
    });
    expect(band.querySelector('#fb-why')!.textContent).toBe('확정 결재 중이라 지금은 바꿀 수 없습니다');
    const dim = band.querySelector<HTMLElement>('[data-flow-no]')!;
    expect(dim.getAttribute('aria-disabled')).toBe('true');
    expect(dim.getAttribute('aria-describedby')).toBe('fb-why');
    fireEvent.click(dim);
    await waitFor(() => expect($('#toasts')!.textContent).toContain('확정 결재 중이라 지금은 바꿀 수 없습니다'));
  });
});
