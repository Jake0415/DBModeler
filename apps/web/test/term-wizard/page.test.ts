// @vitest-environment jsdom
// 용어 자동분석 마법사 화면(SC-35 · T-P3-603) — 실제 App + 가짜 서버(termServer)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { defaultTermOptions, type TermDraft } from '@neodb/domain';
import { focusSoon } from '../../src/pages/term-wizard/panes';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { area } from '../catalogServer';
import { A1 } from '../standardize/stdServer';
import { body, fakeTerm, sent, type FakeTerm } from './termServer';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const has = (t: string | RegExp) => waitFor(() => (typeof t === 'string' ? expect(document.body.textContent).toContain(t) : expect(document.body.textContent).toMatch(t)));
const click = (s: string) => fireEvent.click($(s));
const loc = () => screen.getByTestId('location').textContent!;
const trOf = (key: string) => $(`tr[data-key="${key}"]`);
const boxOf = (key: string) => trOf(key).querySelector<HTMLInputElement>('input[type=checkbox]')!;
const onStep = (n: number) => waitFor(() => expect($(`#p${n}`)).not.toBeNull());
const btn = (name: string) => $$('button').find((b) => b.textContent === name)! as HTMLButtonElement;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function open(q = '?area=a1', who = 'tmodin', setup?: (f: FakeTerm) => void, areas?: Parameters<typeof fakeTerm>[1]) {
  const f = fakeTerm(meOf(who), areas);
  setup?.(f);
  const view = renderApp(`/term-wizard${q}`, f.responder);
  await waitFor(() => expect($('#steps')).not.toBeNull());
  return { f, view };
}
async function ready() {
  await waitFor(() => expect($$('#o-ents label').length).toBeGreaterThan(0));
}
/** ②까지 */
async function analyzed(q = '?area=a1', who = 'tmodin', setup?: (f: FakeTerm) => void, areas?: Parameters<typeof fakeTerm>[1]) {
  const r = await open(q, who, setup, areas);
  await ready();
  click('#next');
  await onStep(2);
  return r;
}
/** 그 단계까지 [다음] */
async function to(n: number) {
  for (let i = Number($('#steps [aria-current="step"]').dataset.go); i < n; i++) {
    click('#next');
    await onStep(i + 1);
  }
}

it('초점 옮기기 — 아직 그려지지 않은 자리도 그려지면 간다', async () => {
  const b = Object.assign(document.createElement('button'), { id: 'late' });
  focusSoon('#late');
  await new Promise((r) => setTimeout(r, 40));
  document.body.append(b);
  await waitFor(() => expect(document.activeElement).toBe(b));
  b.remove();
});

describe('머리 · 띠', () => {
  it('[BH-term-wizard-001] 경로 · 영역 이름 · 범위 배지 · 잘못된 영역이면 기본 영역', async () => {
    await open();
    await ready();
    expect($('#crumb-sys').textContent).toBe('통합ERP');
    expect($('#crumb-area').textContent).toBe('인사관리 · v4');
    expect($('#scope').textContent).toBe('테이블 3개 · 속성 6개');
    cleanup();
    await open('?area=zzz');
    await waitFor(() => expect(loc()).toContain('area=a1'));
    cleanup();
    await open('');
    await waitFor(() => expect(loc()).toContain('area=a1'));
  });
  it('[BH-term-wizard-001] 범위 밖(403)도 없는 영역과 같이 기본 영역으로 + 안내(D-070 3)', async () => {
    await open('?area=x9', 'tmodin', (f) => {
      const inner = f.responder;
      f.responder = (url, init) => (/\/areas\/x9(\?|$)/.test(url) ? Promise.resolve({ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '범위 밖' } }) : inner(url, init));
    });
    await waitFor(() => expect(loc()).toContain('/term-wizard?area=a1'));
    await has('그 업무 영역을 열 수 없어 첫 업무 영역을 열었습니다');
  });
  it('[BH-term-wizard-002] 머리 버튼 — 표준 맞추기에서 왔으면 ‘돌아가기’, 아니면 ‘열기’', async () => {
    await open('?area=a1&from=standardize');
    expect($('#to-std').textContent).toBe('표준 맞추기로 돌아가기');
    cleanup();
    await open('?area=a1');
    expect($('#to-std').textContent).toBe('표준 맞추기 열기');
    expect($('#to-std').getAttribute('href')).toBe('/standardize?area=a1&f=todo');
  });
  it('[BH-term-wizard-003] 모델 맥락 — 배너 · [모델에서 보기] · ②에서 그 행 강조', async () => {
    await analyzed('?area=a1&e=E1&a=a3');
    expect($('#ctx').textContent).toContain('모델의 고객기본.고객수령자명에서 왔습니다 — ② 분석 결과에서 이 행을 표시합니다.');
    expect($('#ctx-back').getAttribute('href')).toBe('/model?area=a1&focus=E1');
    expect($$('#r-rows tr.thl').map((x) => x.dataset.key)).toEqual(['attr:E1:a3']);
  });
  it('[BH-term-wizard-004][BH-term-wizard-052] 모델러가 아니면 분석만 — ④ · ⑤ 단추 숨김', async () => {
    const { f } = await analyzed('?area=a1', 'tview');
    expect($('#ro-band').textContent).toContain('분석만 가능 — 용어 등록·모델 반영은 모델러 역할만 할 수 있습니다. ①~③(분석·단어 구성)은 볼 수 있고 ④ 용어 등록·⑤ 모델 반영은 막혀 있습니다.');
    await to(5);
    expect($('#m-go')).toBeNull();
    expect($$('#m-rows tr').length).toBeGreaterThan(1);
    expect(sent(f, 'wiz-preview')).toHaveLength(0);
    click('#prev');
    await onStep(4);
    expect($('#g-req')).toBeNull();
  });
  it('[BH-term-wizard-004][BH-term-wizard-052] 담당 밖 모델러 — 흐리게 + 이유, 눌러도 같은 문구 · 담당 시스템 추가 요청', async () => {
    await analyzed('?area=a2', 'tmodin');
    expect($('#ro-band').textContent).toContain('내 담당 시스템에 요구사항관리가 없어 등록·반영은 할 수 없습니다');
    expect($('#ro-band a').textContent).toBe('담당 시스템 추가 요청');
    await to(4);
    expect($('#g-req').getAttribute('aria-disabled')).toBe('true');
    click('#g-req');
    await waitFor(() => expect($('#toasts').textContent).toContain('내 담당 시스템에 요구사항관리가 없어'));
    expect($('#rq-why')).toBeNull();
  });
  it('[BH-term-wizard-005] 결재 중인 버전 — 배너 · ④ 흐리게', async () => {
    const R1 = area({ ...A1, version: { ...A1.version, state: 'review' } });
    await analyzed('?area=a1', 'tmodin', (f) => { f.versions.a1 = [{ ver: 4, state: 'review', docId: 'REQ-2026-0016', snapshot: { id: 's' } }]; }, { areas: [R1] });
    expect($('#ro-band').textContent).toContain('REQ-2026-0016 확정 결재 중이라 모델을 고칠 수 없습니다');
    await to(4);
    expect($('#g-basket').getAttribute('aria-disabled')).toBe('true');
  });
  it('[BH-term-wizard-081] 제출본을 볼 수 없으면 분석 대상 없이 띠만', async () => {
    const R1 = area({ ...A1, version: { ...A1.version, state: 'review' } });
    const { f } = await open('?area=a1&auto=1', 'tmodin', (x) => { x.versions.a1 = [{ ver: 4, state: 'review', docId: null, snapshot: null }]; }, { areas: [R1] });
    await has('v4는 결재 중이라 신청자와 결재 담당자만 볼 수 있습니다. 용어 자동분석은 작업 중인 버전을 다루므로 보여 줄 내용이 없습니다.');
    expect(sent(f, 'run')).toHaveLength(0);
    expect($('#scope').textContent).toBe('테이블 0개 · 속성 0개');
  });
  it('[BH-term-wizard-077] 확정한 적 없는 영역 — ‘처음 표준화’ 띠, 닫으면 초점이 지금 단계로', async () => {
    await open('?area=a3', 'tmodin', undefined, { areas: [area({ id: 'a3', name: '새영역', systemCode: 'ERP' })] });
    await waitFor(() => expect($('.flowband')).not.toBeNull());
    click('[data-flow-x]');
    await waitFor(() => expect($('.flowband')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe($('#steps [aria-current="step"]')));
  });
});

describe('① 대상 선택 · 단계', () => {
  it('[BH-term-wizard-011][BH-term-wizard-012][BH-term-wizard-008] 테이블 목록 · 모두 해제 / 선택 · 아래 안내', async () => {
    await open();
    await ready();
    expect($$('#o-ents label').map((l) => l.textContent!.trim())).toEqual(['고객기본 CUST_BAS속성 6 · 미준수 5', '배송 —속성 0 · 미준수 1', '빈테이블 EMPTY속성 0']);
    expect($('#ents-n').textContent).toBe('3/3');
    click('#ents-none');
    expect($('#ents-n').textContent).toBe('0/3');
    expect($('#foot-note').textContent).toBe('테이블 0개 선택 · [분석]을 누르면 결과를 계산합니다');
    click('#ents-all');
    expect($('#ents-n').textContent).toBe('3/3');
    cleanup();
    await open('?area=a1&ents=E2');
    await ready();
    expect($('#ents-n').textContent).toBe('1/3');
  });
  it('[BH-term-wizard-010] 업무 영역 — 사용 중인 영역만 ‘이름 · v버전’, 고르면 그 영역으로(from 유지)', async () => {
    await open('?area=a1&from=standardize', 'tmodin', undefined, { areas: [A1, area({ id: 'a3', name: '새영역', systemCode: 'ERP' }), area({ id: 'a4', name: '중지', systemCode: 'ERP', off: true })] });
    await waitFor(() => expect($$('#o-area option').map((x) => x.textContent)).toEqual(['인사관리 · v4', '새영역 · v1']));
    fireEvent.change($('#o-area'), { target: { value: 'a3' } });
    await waitFor(() => expect(loc()).toBe('/term-wizard?area=a3&from=standardize'));
  });
  it('[BH-term-wizard-022] 테이블 없이 [분석] — 안내, 이동 없음', async () => {
    const { f } = await open();
    await ready();
    click('#ents-none');
    click('#next');
    await has('분석할 테이블을 하나 이상 고르세요');
    expect($('#p1')).not.toBeNull();
    expect(sent(f, 'run')).toHaveLength(0);
  });
  it('[BH-term-wizard-023] 결과 0건 — 미준수만 / 전체 문구', async () => {
    await open('?area=a1&ents=E9');
    await ready();
    click('#next');
    await has('선택한 테이블에 미준수 항목이 없습니다 — 대상 범위를 [전체]로 바꿔 다시 분석하세요');
    click('input[name=range][value=all]');
    click('#next');
    await has('분석할 속성이 없습니다');
    expect($('#p1')).not.toBeNull();
  });
  it('[BH-term-wizard-006][BH-term-wizard-007][BH-term-wizard-009] 단계 이동 — 흐림 · 이름 · 초점 · Ctrl+Enter', async () => {
    await open();
    await ready();
    expect($('#next').textContent).toBe('분석');
    expect(($('#prev') as HTMLButtonElement).disabled).toBe(true);
    expect($$('#steps button').map((b) => (b as HTMLButtonElement).disabled)).toEqual([false, true, true, true, true]);
    fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true });
    await onStep(2);
    await waitFor(() => expect(document.activeElement).toBe($('#h-p2')));
    expect($('#next').textContent).toBe('다음');
    await to(5);
    expect($('#next')).toBeNull();
    fireEvent.keyDown(document, { key: 'Enter', ctrlKey: true });
    expect($('#p5')).not.toBeNull();
    fireEvent.click($('#steps [data-go="2"]'));
    await onStep(2);
    expect($$('#steps button').map((b) => (b as HTMLButtonElement).disabled)).toEqual([false, false, false, false, false]);
  });
  it('[BH-term-wizard-024] 다시 분석 — 안내 · 고른 나누기는 새로 · 조건이 요청에 실린다', async () => {
    const { f } = await analyzed();
    expect(body<{ options: unknown }>(f, 'run').options).toEqual({ ...defaultTermOptions('_'), newWords: {} });
    click('#prev');
    await onStep(1);
    click('input[name=basis][value=physical]');
    click('#o-entrow');
    click('#next');
    await has('조건이 바뀌어 다시 분석했습니다 — 단어 구성 선택은 새로 계산됐습니다');
    expect(body<{ options: unknown }>(f, 'run')).toMatchObject({ options: { basis: 'physical', entityRows: false } });
    expect($('#foot-note').textContent).toMatch(/^분석 \d+건 · 포함 \d+건 · 물리명 기준$/);
  });
  it('[BH-term-wizard-076] &auto=1 — 열자마자 분석해 ②로', async () => {
    await open('?area=a1&auto=1&basis=p');
    await onStep(2);
    expect($('#foot-note').textContent).toContain('물리명 기준');
  });
  it('분석이 실패하면 ①에 머물고 알린다', async () => {
    await open('?area=a1', 'tmodin', (f) => { f.termQueue.run = ['network']; });
    await ready();
    click('#next');
    await has('용어 자동분석하지 않았습니다');
    expect($('#p1')).not.toBeNull();
  });
});

describe('② 분석 결과', () => {
  it('[BH-term-wizard-028][BH-term-wizard-029] 요약 · 표 · 상태 칩', async () => {
    await analyzed();
    expect($('#r-sum').textContent).toBe('6분석1이미 표준2조합 가능2미등록 단어 포함01음절 의심1비대상0예외6포함');
    expect(trOf('attr:E1:a1').textContent).toContain('사전에 있음 · 모델 반영 필요');
    expect(trOf('attr:E1:a5').textContent).toContain('비대상 규칙 *_TMP 일치');
    expect(trOf('entity:E2:E2').textContent).toContain('배송 · 테이블명');
    expect(trOf('attr:E1:a2').textContent).toContain('명V100');
    click('#r-chips [data-f="unknown"]');
    expect($$('#r-rows tr').map((x) => x.dataset.key)).toEqual(['attr:E1:a3', 'attr:E1:a4']);
    click('#r-chips [data-f="ex"]');
    expect($('#r-rows').textContent).toBe('이 상태의 항목이 없습니다');
  });
  it('[BH-term-wizard-030] 포함 체크 · 머리 체크(보이는 행만)', async () => {
    await analyzed();
    click('#r-chips [data-f="unknown"]');
    fireEvent.click(boxOf('attr:E1:a3'));
    expect($('#foot-note').textContent).toBe('분석 6건 · 포함 5건 · 논리명 기준');
    expect(($('#r-all') as HTMLInputElement).indeterminate).toBe(true);
    click('#r-all');
    expect(boxOf('attr:E1:a3').checked).toBe(true);
    click('#r-all');
    expect($('#foot-note').textContent).toContain('포함 4건');
  });
  it('[BH-term-wizard-032][BH-term-wizard-031] 행 키보드 — ↑↓ · Space · Enter, 포함하지 않은 항목은 ‘전체’ 목록으로', async () => {
    await analyzed();
    const [a, b] = $$('#r-rows tr');
    a!.focus();
    fireEvent.keyDown(a!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(b);
    fireEvent.keyDown(b!, { key: ' ' });
    expect(b!.querySelector('input')!.checked).toBe(false);
    fireEvent.keyDown(b!, { key: 'Enter' });
    await onStep(3);
    expect($('#l-all').getAttribute('aria-pressed')).toBe('true');
    expect($('[data-li][aria-current="true"]').dataset.li).toBe(b!.dataset.key);
    await waitFor(() => expect(document.activeElement).toBe($('[data-li][aria-current="true"]')));
  });
  it('[BH-term-wizard-078] 표준 맞추기에서 넘긴 행만 포함 · 띠 · 다시 분석하면 일반 규칙', async () => {
    await open(`?area=a1&from=standardize&ents=E1&rows=${encodeURIComponent('A:E1.a3|A:E1.a4')}&auto=1`);
    await onStep(2);
    await has('표준 맞추기에서 넘겨받은 사전에 없는 단어 · 용어 2건(엔터티 1개) — ② 분석 결과에서 이 행들만 포함해 둡니다.');
    expect($('#foot-note').textContent).toBe('분석 5건 · 포함 2건 · 논리명 기준');
    click('#prev');
    await onStep(1);
    click('#next');
    await waitFor(() => expect($('#foot-note').textContent).toBe('분석 5건 · 포함 5건 · 논리명 기준'));
  });
});

describe('③ 단어 구성', () => {
  const openRow = async (key: string, setup?: (f: FakeTerm) => void) => {
    const r = await analyzed('?area=a1', 'tmodin', setup);
    fireEvent.click(trOf(key).querySelector('button')!);
    await onStep(3);
    return r;
  };
  const badge = (i: number) => fireEvent.click($(`#d-box [data-pi="${i}"]`));
  it('[BH-term-wizard-033][BH-term-wizard-034][BH-term-wizard-035][BH-term-wizard-036] 목록 · 상세 · 포함', async () => {
    await openRow('attr:E1:a3');
    expect($('#d-box h3').textContent).toBe('고객기본 . 고객수령자명');
    expect($('#d-box').textContent).toContain('현재 물리명 RCV_NM · 타입 V(20) · 논리명 기준 · 대안');
    expect($('.tw-legend').textContent).not.toContain('모델 표준 단어');
    expect(($('#d-inc') as HTMLInputElement).checked).toBe(true);
    click('#d-inc');
    expect($$('[data-li]').map((x) => x.dataset.li)).not.toContain('attr:E1:a3');
    click('#l-all');
    expect($('[data-li="attr:E1:a3"]').textContent).toContain('· 미포함');
    const li = $('[data-li="attr:E1:a3"]');
    fireEvent.keyDown(li, { key: 'ArrowDown' });
    await waitFor(() => expect($('[data-li][aria-current="true"]').dataset.li).toBe('attr:E1:a4'));
  });
  it('[BH-term-wizard-037] 대안을 고르면 chosen으로 다시 분석해 그 대안이 선택된다', async () => {
    const { f } = await openRow('attr:E1:a3');
    const radios = $$('#d-box input[name=alt]') as HTMLInputElement[];
    expect(radios.length).toBeGreaterThan(1);
    const label = radios[1]!.getAttribute('aria-label')!;
    fireEvent.click(radios[1]!);
    await waitFor(() => expect(sent(f, 'run')).toHaveLength(2));
    const chosen = body<{ chosen: Record<string, string[]> }>(f, 'run').chosen['attr:E1:a3']!;
    expect(label).toContain(chosen.at(-1)!);
    await waitFor(() => expect(($$('#d-box input[name=alt]')[1] as HTMLInputElement).checked).toBe(true));
  });
  it('[BH-term-wizard-038][BH-term-wizard-047][BH-term-wizard-042] 조각 편집 상자 — 열기 · 초점 · 제안 약어 · 닫기', async () => {
    await openRow('attr:E1:a3');
    badge(1);
    expect($('#d-edit').textContent).toContain('‘수령자’ — 사전에 없는 조각입니다');
    await waitFor(() => expect(document.activeElement).toBe($('#d-word')));
    expect(($('#d-abbr') as HTMLInputElement).value).toBe('RCPNT');
    fireEvent.keyDown($('#d-word'), { key: 'Escape' });
    expect($('#d-edit')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe($('#d-box [data-pi="1"]')));
    badge(1);
    badge(1);
    expect($('#d-edit')).toBeNull();
    badge(2);
    expect($('#d-edit').textContent).toContain('1음절 단어 — 앞뒤 조각과 합친 단어인지 확인');
  });
  it('[BH-term-wizard-039][BH-term-wizard-041] 다른 단어로 바꾸기', async () => {
    const { f } = await openRow('attr:E1:a3');
    badge(1);
    click('#d-swap');
    await waitFor(() => expect(document.activeElement).toBe($('#d-word')));
    expect(sent(f, 'run')).toHaveLength(1);
    fireEvent.change($('#d-word'), { target: { value: '배송' } });
    fireEvent.keyDown($('#d-word'), { key: 'Enter' });
    await has('‘수령자’ → ‘배송’로 바꿨습니다 · 고객배송명 CUST_DLVR_NM');
    expect($('#d-edit')).toBeNull();
    expect($('.tw-alt.on').textContent).toContain('직접 고침');
  });
  it('[BH-term-wizard-040] 사전에 없는 단어로는 바꾸지 않는다', async () => {
    const { f } = await openRow('attr:E1:a3');
    const before = $('.tw-alt.on').textContent;
    badge(1);
    fireEvent.change($('#d-word'), { target: { value: '빙글' } });
    click('#d-swap');
    await has('‘빙글’은 사전·공통표준에 없는 단어입니다 — 미등록 조각이면 [새 단어로 지정]을 쓰세요');
    expect($('.tw-alt.on').textContent).toBe(before);
    // 다음 고침에 그 단어가 따라가지 않는다
    click('#d-new');
    await waitFor(() => expect(sent(f, 'run')).toHaveLength(3));
    expect(JSON.stringify(body(f, 'run'))).not.toContain('빙글');
  });
  it('[BH-term-wizard-043][BH-term-wizard-044] 새 단어 약어 — 비면 막음 · 검수 기준 막음 · 대문자로', async () => {
    const { f } = await openRow('attr:E1:a3');
    badge(1);
    fireEvent.change($('#d-abbr'), { target: { value: ' ' } });
    click('#d-new');
    await has('약어를 입력하세요');
    fireEvent.change($('#d-abbr'), { target: { value: 'toolongabbr' } });
    click('#d-new');
    await has(/검수 기준 v\d/);
    expect(sent(f, 'run')).toHaveLength(1);
    fireEvent.change($('#d-abbr'), { target: { value: 'rcp' } });
    click('#d-new');
    await waitFor(() => expect(sent(f, 'run')).toHaveLength(2));
    expect(body<{ options: { newWords: unknown } }>(f, 'run').options.newWords).toEqual({ 수령자: 'RCP' });
  });
  it('[BH-term-wizard-045][BH-term-wizard-046] 새 단어 지정 — 그 조각이 있는 모든 항목에 · 약어 바꾸기 · 취소', async () => {
    const { f } = await openRow('attr:E1:a3');
    badge(1);
    click('#d-new');
    await has('‘수령자’를 새 단어(RCPNT)로 지정했습니다 — 이 조각이 있는 2개 항목에 반영 · ④에서 단어 신청 항목으로 나옵니다');
    badge(1);
    expect($('#d-new').textContent).toBe('약어 바꾸기');
    click('#d-unnew');
    await has('‘수령자’ 새 단어 지정을 취소했습니다');
    expect(body<{ options: { newWords: unknown } }>(f, 'run').options.newWords).toEqual({});
  });
  it('연달아 고치면 마지막 응답만 쓴다', async () => {
    const { f } = await openRow('attr:E1:a3');
    f.hold = [];
    const radios = () => $$('#d-box input[name=alt]');
    fireEvent.click(radios()[1]!);
    await waitFor(() => expect(f.hold).toHaveLength(1));
    fireEvent.click(radios()[2]!);
    await waitFor(() => expect(f.hold).toHaveLength(2));
    const want = radios()[2]!.getAttribute('aria-label');
    await act(async () => f.hold![1]!());
    await act(async () => f.hold![0]!());
    await waitFor(() => expect($('#d-box input[name=alt]:checked').getAttribute('aria-label')).toBe(want));
  });
  it('다시 분석이 실패하면 고르기 전으로 되돌린다', async () => {
    const { f } = await openRow('attr:E1:a3');
    const before = $('.tw-alt.on').textContent;
    f.termQueue.run = ['network'];
    fireEvent.click($$('#d-box input[name=alt]')[1]!);
    await has('단어 구성 변경하지 않았습니다');
    await waitFor(() => expect($('.tw-alt.on').textContent).toBe(before));
  });
});

describe('④ 용어 등록', () => {
  const REG = async (setup?: (f: FakeTerm) => void, who = 'tmodin') => {
    const r = await analyzed('?area=a1', who, setup);
    await to(4);
    return r;
  };
  const only = (key: string) => {
    if (($('#g-all') as HTMLInputElement).checked) click('#g-all');
    else {
      click('#g-all');
      click('#g-all');
    }
    fireEvent.click(boxOf(key));
  };
  it('[BH-term-wizard-048][BH-term-wizard-049] 요약 · 목록 · 기본 체크', async () => {
    await REG();
    expect($('#g-sum').textContent).toBe('0새 단어2새 용어1미등록 단어(후보만)1사전에 있음 — 할 일 없음2용어 신청 불가(미등록·사용 불가 단어 남음)');
    expect($$('#g-rows tr').map((x) => x.children[1]!.textContent)).toEqual(['엔터티 용어', '용어', '미등록 단어']);
    expect($('#g-n').textContent).toBe('3건 선택');
  });
  it('[BH-term-wizard-050] 등록할 것이 없을 때', async () => {
    await REG((f) => { f.targets = f.targets.filter((t) => t.itemId === 'a1'); });
    expect($('#g-rows').textContent).toBe('등록할 단어·용어가 없습니다포함한 항목의 용어 1개는 이미 사전에 있습니다. ⑤에서 모델에 반영하세요.');
  });
  it('[BH-term-wizard-051] 미등록 단어만 고르면 후보 큐만', async () => {
    await REG();
    only('unknown:attr:E1:a3:1');
    expect($('#g-why').textContent).toBe('미등록 단어는 바구니·신청 대신 후보 큐로 보냅니다');
    expect(['#g-basket', '#g-cand', '#g-req'].map((s) => ($(s) as HTMLButtonElement).disabled)).toEqual([true, false, true]);
    click('#g-all');
    click('#g-all');
    expect(['#g-basket', '#g-cand', '#g-req'].map((s) => ($(s) as HTMLButtonElement).disabled)).toEqual([true, true, true]);
  });
  it('[BH-term-wizard-053] 바구니에 담기 — 미등록 단어 빼고, 체크 해제 · 상태', async () => {
    await REG();
    click('#g-basket');
    await has('바구니에 2건 담았습니다 — 분석은 저장돼 있어 돌아오면 이어서 합니다');
    const saved = JSON.parse(localStorage.getItem('neodb-basket-tmodin')!) as { items: Array<{ kind: string; name: string; dom?: string }> };
    expect(saved.items.map((x) => [x.kind, x.name, x.dom])).toEqual([['entity-term', '배송일자', undefined], ['term', '고객명', '명V100']]);
    expect(trOf('term:attr:E1:a2').textContent).toContain('바구니에 있음');
    expect(boxOf('term:attr:E1:a2').checked).toBe(false);
    fireEvent.click(btn('바구니 보기'));
    await waitFor(() => expect(loc()).toContain('/dictionary?basket=1&ret='));
  });
  it('[BH-term-wizard-054] 후보 큐로 — 쓰는 곳마다 · 단어와 용어', async () => {
    const { f } = await REG();
    click('#g-cand');
    await has('후보 큐에 3건(발생 위치 4곳)을 등록했습니다 — DA가 검토합니다 · 분석은 저장돼 있어 돌아오면 이어서 합니다');
    const items = body<{ items: Array<{ kind: string; name: string; places: Array<{ attrId: string | null }> }> }>(f, 'cand').items;
    expect(items.map((x) => [x.kind, x.name, x.places.map((p) => p.attrId)])).toEqual([['term', '배송일자', [null]], ['term', '고객명', ['a2']], ['word', '수령자', ['a3', 'a4']]]);
    await waitFor(() => expect(trOf('unknown:attr:E1:a3:1').textContent).toContain('후보 대기'));
  });
  it('[BH-term-wizard-055][BH-term-wizard-056][BH-term-wizard-060] 바로 신청 — 창 · 사유 · 결재 문서 · 다시 판정', async () => {
    const { f } = await REG();
    click('#g-req');
    expect($('#rq-t').textContent).toBe('바로 신청 (2건)');
    expect($('#rq-list').textContent).toContain('미등록 단어는 신청에서 빠집니다(후보 큐로 보내세요).');
    expect(document.activeElement).toBe($('#rq-why'));
    expect(($('#rq-go') as HTMLButtonElement).disabled).toBe(true);
    expect($('#rq-need').textContent).toBe('사유를 입력해야 합니다');
    fireEvent.change($('#rq-why'), { target: { value: ' 새 테이블 ' } });
    f.src = { ...f.src, open: [{ doc: 'REQ-2026-0101', item: { kind: 'term', op: 'add', name: '고객명', abbr: 'CUST_NM' } }] as never };
    click('#rq-go');
    await has('결재 문서를 만들었습니다 — REQ-2026-0101 (2건) · ⑤에서 이 용어를 쓰는 항목은 ‘신청 중’으로 반영됩니다');
    expect(body(f, 'request')).toMatchObject({ type: 'dict', area: 'a1', title: '용어 자동분석 신청 2건 (인사관리)', why: '새 테이블', items: [{ kind: 'entity-term', name: '배송일자', op: 'add' }, { kind: 'term', name: '고객명', abbr: 'CUST_NM', dom: '명V100', op: 'add' }] });
    await waitFor(() => expect(trOf('term:attr:E1:a2').textContent).toContain('신청 중 · REQ-2026-0101'));
    expect(boxOf('term:attr:E1:a2').disabled).toBe(true);
  });
  it('[BH-term-wizard-080] ‘처음 표준화’ 띠 아래 한 줄 — 신청 뒤 · 반영 뒤', async () => {
    await analyzed('?area=a3', 'tmodin', undefined, { areas: [area({ id: 'a3', name: '새영역', systemCode: 'ERP' })] });
    await to(4);
    click('#g-req');
    fireEvent.change($('#rq-why'), { target: { value: '사유' } });
    click('#rq-go');
    await waitFor(() => expect($('#flow-slot .banner.success').textContent).toContain('용어 신청 REQ-2026-0101(2건)을 만들었습니다 — ⑤에서 모델에 반영하면 ‘남은 용어’가 끝납니다'));
    expect($('#flow-slot .banner.success a').getAttribute('href')).toBe('/model?area=a3');
    await to(5);
    await waitFor(() => expect($$('#m-rows tr[data-key]').length).toBeGreaterThan(0));
    click('#m-go');
    await waitFor(() => expect($('#flow-slot .banner.success').textContent).toMatch(/모델에 반영했습니다 — \d+건 · 신청 REQ-2026-0101\. 띠는 반영 뒤 기준입니다/));
  });
  it('[BH-term-wizard-058] 신청 검사에 걸리면 창을 닫고 알린다', async () => {
    const { f } = await REG((x) => { x.termQueue.check = [{ status: 200, body: { policyVer: 3, blocking: true, results: [{ key: 'w1', problems: [] }, { key: 'w2', problems: [{ f: 'abbr', lvl: 'block', msg: '약어가 이미 있습니다' }] }] } }]; });
    click('#g-req');
    fireEvent.change($('#rq-why'), { target: { value: '사유' } });
    click('#rq-go');
    await has(/검사에서 1건이 막힙니다 — .+: 약어가 이미 있습니다\. 바구니에 담아 고친 뒤 올리세요/);
    expect($('#rq-why')).toBeNull();
    expect(sent(f, 'request')).toHaveLength(0);
  });
  it.each([
    ['서버 실패', { status: 500, body: { code: 'SERVER_INTERNAL', message: '하지 않았습니다. 일시적인 문제가 생겼습니다. 잠시 뒤 다시 하세요' } }, /사전 검사를 하지 못했습니다\. 일시적인 문제가 생겼습니다/],
    ['잘못된 요청', { status: 400, body: { code: 'VALIDATION_FORMAT', message: '검사하지 않았습니다. 값이 맞지 않습니다. 확인하세요' } }, /사전 검사를 하지 못했습니다\. 값이 맞지 않습니다/],
    ['읽지 못하는 답', { status: 200, body: { results: 'x' } }, /검사 결과를 읽지 못했습니다/],
    ['항목을 알 수 없는 막힘', { status: 200, body: { policyVer: 3, blocking: true, results: [{ key: 'w1', problems: [] }] } }, /검사 결과를 읽지 못했습니다/],
  ])('[BH-term-wizard-058][F-1219-10] 사전 검사가 실패하면(%s) 신청을 보내지 않고 창 · 사유를 그대로 둔다', async (_n, reply, text) => {
    const { f } = await REG((x) => { x.termQueue.check = [reply]; });
    click('#g-req');
    fireEvent.change($('#rq-why'), { target: { value: '사유' } });
    click('#rq-go');
    await has(text);
    expect(sent(f, 'request')).toHaveLength(0);
    expect(($('#rq-why') as HTMLTextAreaElement).value).toBe('사유');
    // 다시 누르면 검사부터 다시 — 통과하면 보낸다
    click('#rq-go');
    await waitFor(() => expect(sent(f, 'request')).toHaveLength(1));
    expect(sent(f, 'check')).toHaveLength(2);
  });
  it('[F-1219-10] 사전 검사에서 로그인이 끊겼으면 신청하지 않고 로그인으로', async () => {
    const { f } = await REG((x) => { x.termQueue.check = [{ status: 401, body: { code: 'AUTH_REQUIRED', message: 'x' } }]; });
    click('#g-req');
    fireEvent.change($('#rq-why'), { target: { value: '사유' } });
    click('#rq-go');
    await waitFor(() => expect(loc()).toContain('/login'));
    expect(sent(f, 'request')).toHaveLength(0);
  });
  it('[BH-term-wizard-059] 진행 중인 신청과 겹치면 목록과 함께 알린다', async () => {
    await REG((x) => { x.stdQueue.request = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '겹침', detail: { items: ['w1'] } } }]; });
    click('#g-req');
    fireEvent.change($('#rq-why'), { target: { value: '사유' } });
    click('#rq-go');
    await has(/이미 진행 중인 신청과 겹칩니다 — .+\. 그 항목은 선택에서 빼고 다시 신청하세요/);
  });
  it('[BH-term-wizard-061] 안내 링크 — 돌아올 주소(resume=1 · from 유지)', async () => {
    await REG();
    const ret = encodeURIComponent('/term-wizard?area=a1&from=model&resume=1');
    expect($$('#p4 .u-mt-8 a').map((a) => a.getAttribute('href'))).toEqual([`/dictionary?basket=1&ret=${ret}`, `/candidates?ret=${ret}`]);
  });
});

describe('⑤ 모델 반영', () => {
  const APPLY = async (setup?: (f: FakeTerm) => void) => {
    const r = await analyzed('?area=a1', 'tmodin', setup);
    await to(5);
    await waitFor(() => expect($$('#m-rows tr[data-key]').length).toBeGreaterThan(0));
    return r;
  };
  it('[BH-term-wizard-062][BH-term-wizard-063][BH-term-wizard-065][BH-term-wizard-066] 바뀌는 행 · 기본 체크 · 안내 · 요약', async () => {
    await APPLY();
    expect($$('#m-rows tr').map((x) => x.dataset.key)).toEqual(['entity:E2:E2', 'attr:E1:a1', 'attr:E1:a2', 'attr:E1:a5']);
    expect(boxOf('attr:E1:a1').checked).toBe(true);
    expect(boxOf('attr:E1:a2').checked).toBe(false);
    expect($('#m-sum').textContent).toBe('2반영할 행1표준0신청 중0이름만 맞춤(미등록·신청 전)1비대상2제외');
    expect(trOf('attr:E1:a1').textContent).toContain('C(10)');
    expect($('#m-note').textContent).toBe('물리명이 바뀌는 행은 다음 DDL 출력에서 변경분(ALTER)으로 나갑니다');
    click('#m-all');
    click('#m-all');
    expect(($('#m-go') as HTMLButtonElement).disabled).toBe(true);
    expect($('#m-note').textContent).toBe('');
  });
  it('[BH-term-wizard-064] 반영할 변경이 없을 때', async () => {
    await analyzed();
    click('#r-all');
    await to(5);
    expect($('#m-rows').textContent).toBe('반영할 변경이 없습니다포함한 항목이 이미 모델과 같습니다. ②에서 포함할 항목을 고르세요.');
    expect(($('#m-go') as HTMLButtonElement).disabled).toBe(true);
  });
  it('[BH-term-wizard-069] 다른 탭에서 로그인 사용자가 바뀐 뒤 ④ · ⑤ 처리 — ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>) — 새로고침한 뒤 다시 처리하세요’ + [새로고침], 처리하지 않음', async () => {
    let other = false;
    const { f } = await APPLY((x) => {
      const inner = x.responder;
      x.responder = (url, init) =>
        other && new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: { ...meOf('tda'), name: '다른사람' } } : inner(url, init);
    });
    other = true;
    click('#m-go');
    await has('다른 탭에서 사용자가 바뀌었습니다(지금 다른사람) — 새로고침한 뒤 다시 처리하세요');
    expect(btn('새로고침')).toBeTruthy();
    expect(sent(f, 'wiz-apply')).toHaveLength(0);
    // ④ 후보 큐로 · 바로 신청도 같은 확인
    cleanup();
    let other2 = false;
    const r = await analyzed('?area=a1', 'tmodin', (x) => {
      const inner = x.responder;
      x.responder = (url, init) =>
        other2 && new URL(url, 'http://x').pathname === '/api/v1/auth/me' ? { status: 200, body: { ...meOf('tda'), name: '다른사람' } } : inner(url, init);
    });
    await to(4);
    other2 = true;
    click('#g-cand');
    await has('다른 탭에서 사용자가 바뀌었습니다(지금 다른사람) — 새로고침한 뒤 다시 처리하세요');
    expect(sent(r.f, 'cand')).toHaveLength(0);
    // ④ [바구니에 담기]도 같은 확인 — 앞 계정의 바구니에 담지 않고 [새로고침] 알림만(TP4003-02 · 목업 term-wizard.html toBasket)
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    click('#g-basket');
    await has('다른 탭에서 사용자가 바뀌었습니다(지금 다른사람) — 새로고침한 뒤 다시 처리하세요');
    expect(localStorage.getItem('neodb-basket-tmodin')).toBeNull();
    expect(screen.queryByText(/바구니에 \d+건 담았습니다/)).toBeNull();
  });
  it('계정 확인을 기다리는 동안 다시 눌러도 — 처리는 한 번만 시작한다(TP4003-05)', async () => {
    let me = 0;
    let armed = false; // 셸이 처음 묻는 /auth/me는 막지 않는다
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const r = await analyzed('?area=a1', 'tmodin', (x) => {
      const inner = x.responder;
      x.responder = async (url, init) => {
        if (armed && new URL(url, 'http://x').pathname === '/api/v1/auth/me') {
          me += 1;
          await gate;
        }
        return inner(url, init);
      };
    });
    await to(4);
    armed = true;
    const before = me;
    click('#g-cand');
    click('#g-cand');
    await waitFor(() => expect(me).toBe(before + 1));
    release();
    await has(/후보 큐에 \d+건/);
    expect(me).toBe(before + 1);
    const n = sent(r.f, 'cand').length;
    expect(n).toBeGreaterThan(0);
    await new Promise((res) => setTimeout(res, 50));
    expect(sent(r.f, 'cand')).toHaveLength(n);
  });
  it('[BH-term-wizard-068][BH-term-wizard-086] 모델에 반영 — source wizard · was · 결과 · 다음 화면 · 저장한 분석 지움', async () => {
    const { f } = await APPLY();
    await waitFor(() => expect(f.draft).not.toBeNull());
    click('#m-go');
    await waitFor(() => expect($('.tw-done')).not.toBeNull());
    const b = body<{ source: string; basis: unknown; picks: Array<{ itemId: string; action: string; was: unknown }> }>(f, 'wiz-apply');
    expect(b).toMatchObject({ source: 'wizard', basis: { srcSeq: 128 }, picks: [{ itemId: 'a1', action: 'apply_term', termId: 'T-1', was: { name: '고객번호' } }, { itemId: 'a5', action: 'mark_na' }] });
    expect(sent(f, 'wiz-apply')[0]!.headers.get('idempotency-key')).toBeTruthy();
    expect($('.tw-done .mline').textContent).toBe('1반영(표준 1 · 이름만 0)0신청 중1비대상 제외2선택 안 함');
    await has('용어 자동분석 — 반영 2건 · 재검토로 남김 0건 · 반영 직전 시점을 작업본 기록에 남겼습니다');
    await waitFor(() => expect(document.activeElement).toBe($('#m-view')));
    expect($$('.tw-done a').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['모델에서 보기', '/model?area=a1'], ['모델 검증 열기', '/model?area=a1&check=1'], ['표준 맞추기로 돌아가기', '/standardize?area=a1&f=todo']]);
    await waitFor(() => expect(sent(f, 'draftDELETE')).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 900));
    expect(f.draft).toBeNull();
  });
  it('[BH-term-wizard-084] 분석한 뒤 동료가 바꾼 대상 — 재검토 배너 · 기본 해제 · 확인하고 체크하면 반영', async () => {
    const { f } = await analyzed();
    f.now.a1 = { name: '거래처번호' };
    await to(5);
    await has('분석한 뒤에 바뀐 대상 1건 — 재검토');
    expect(boxOf('attr:E1:a1').checked).toBe(false);
    expect(trOf('attr:E1:a1').textContent).toContain('그사이 바뀜 논리명 고객번호 → 거래처번호');
    expect($('#m-sum').textContent).toContain('1재검토로 남김');
    fireEvent.click(boxOf('attr:E1:a1'));
    click('#m-go');
    await waitFor(() => expect($('.tw-done')).not.toBeNull());
    expect(body<{ picks: Array<{ itemId: string; was: { name: string } }> }>(f, 'wiz-apply').picks.find((p) => p.itemId === 'a1')!.was.name).toBe('거래처번호');
  });
  it('[BH-term-wizard-085] 누르는 순간 또 바뀌면 반영하지 않고 다시 보인다 · 지워진 대상은 고를 수 없음', async () => {
    const { f } = await APPLY();
    f.now.a1 = { phys: 'X' };
    f.gone.add('a5');
    click('#m-go');
    await has('반영하기 직전에 다시 보니 분석한 뒤에 바뀐 대상 2건이 있습니다 — 빼 두었으니 ‘그사이 바뀜’ 행을 확인하고 다시 [모델에 반영]을 누르세요');
    expect(sent(f, 'wiz-apply')).toHaveLength(0);
    expect(boxOf('attr:E1:a5').disabled).toBe(true);
    expect(trOf('attr:E1:a5').textContent).toContain('대상이 지워짐 — 반영할 수 없습니다');
  });
  it('[BH-term-wizard-085] 서버가 재검토로만 답하면 반영한 것으로 보지 않는다', async () => {
    const { f } = await APPLY((x) => { x.termQueue.wizApply = [{ status: 200, body: { changeBatchId: null, seqFrom: null, seqTo: null, checkpointId: null, applied: 0, review: [{ itemId: 'a1', kind: 'attr', entityId: 'E1', why: 'changed', fields: { name: { before: '고객번호', after: '다름' } } }, { itemId: 'a5', kind: 'attr', entityId: 'E1', why: 'gone' }], counts: {} } }]; });
    click('#m-go');
    await has('반영하기 직전에 다시 보니 분석한 뒤에 바뀐 대상 2건이 있습니다');
    expect($('.tw-done')).toBeNull();
    expect(boxOf('attr:E1:a1').checked).toBe(false);
    expect(f.stdSent.length).toBeGreaterThan(0);
  });
  it('[BH-term-wizard-067] 누르는 순간 잠겼으면 반영하지 않고 알린다', async () => {
    const { f } = await APPLY();
    f.areas[0]!.version = { ...f.areas[0]!.version, state: 'review' };
    f.areas[0]!.reviewStep = 'da' as never;
    f.versions.a1 = [{ ver: 4, state: 'review', docId: 'REQ-9', snapshot: { id: 's' } }];
    click('#m-go');
    await has('지금은 반영할 수 없습니다 — REQ-9 DA 승인');
    expect(btn('새로고침')).toBeTruthy();
    expect(sent(f, 'wiz-apply')).toHaveLength(0);
  });
  it('결과를 모르면 같은 본문 · 같은 키로 다시 보낸다', async () => {
    const { f } = await APPLY((x) => { x.termQueue.wizApply = ['network']; });
    click('#m-go');
    await has('모델에 반영하지 않았습니다');
    click('#m-go');
    await waitFor(() => expect($('.tw-done')).not.toBeNull());
    const [a, b] = sent(f, 'wiz-apply');
    expect(b!.body).toEqual(a!.body);
    expect(b!.headers.get('idempotency-key')).toBe(a!.headers.get('idempotency-key'));
  });
  it('기준이 바뀌었으면(409) 다시 계산하고 다시 누르게 한다', async () => {
    await APPLY((x) => { x.termQueue.wizApply = [{ status: 409, body: { code: 'ALIGN_BASIS_CHANGED', message: 'x' } }]; });
    click('#m-go');
    await has('그사이 사전 · 검수 기준이 바뀌어 다시 계산했습니다');
    click('#m-go');
    await waitFor(() => expect($('.tw-done')).not.toBeNull());
  });
});

describe('이어서 하기', () => {
  const draft = (o: Partial<TermDraft> = {}): TermDraft => ({
    v: 2, step: 3, maxStep: 4, ver: 4, options: { ...defaultTermOptions('_'), max: 3, newWords: { 수령자: 'RCPNT' } }, entities: ['E1'],
    rows: { 'attr:E1:a1': { inc: false }, 'attr:E1:a2': { inc: true, apply: true }, 'attr:E1:a3': { inc: true, words: ['고객', '수령자', '명'] } },
    requests: { 'term:attr:E1:a2': false }, filter: 'comb', listAll: true, current: 'attr:E1:a3', docIds: ['REQ-1'], ...o,
  });
  const saved = (o: Partial<TermDraft> = {}) => (f: FakeTerm) => { f.draft = { rev: 7, savedAt: '2026-12-11T01:00:00.000Z', draft: draft(o) }; };

  it('[BH-term-wizard-070] 분석 뒤 자동 저장 — If-Match 처음 0 · 이름 없음, 고치면 다음 판으로', async () => {
    const { f } = await analyzed();
    await waitFor(() => expect(f.draft).not.toBeNull());
    expect(sent(f, 'draftPUT')[0]!.headers.get('if-match')).toBe('0');
    expect(JSON.stringify(f.draft)).not.toMatch(/고객기본|인사관리|고객번호/);
    fireEvent.click(boxOf('attr:E1:a3'));
    await waitFor(() => expect(f.draft!.rev).toBe(2));
    expect(sent(f, 'draftPUT').at(-1)!.headers.get('if-match')).toBe('1');
    expect(f.draft!.draft.rows['attr:E1:a3']).toEqual({ inc: false });
  });
  it('[BH-term-wizard-070] 화면을 떠나도 마지막 고침을 저장한다', async () => {
    const { f, view } = await analyzed();
    await waitFor(() => expect(f.draft).not.toBeNull());
    fireEvent.click(boxOf('attr:E1:a3'));
    view.go('/');
    await waitFor(() => expect(f.draft!.draft.rows['attr:E1:a3']).toEqual({ inc: false }));
  });
  it('[BH-term-wizard-071][BH-term-wizard-072] 배너 → [이어서] — 조건 · 단계 · 고름을 되살린다', async () => {
    const { f } = await open('?area=a1', 'tmodin', saved());
    await has(/분석을 이어서 할까요\? .+에 저장한 분석이 있습니다 — 단어 구성 단계 · 포함 2건 · 새 단어 1개/);
    await ready();
    click('#resume-go');
    await onStep(3);
    await has(/에 저장한 분석을 이어서 엽니다 — 단어 구성 단계/);
    expect(body(f, 'run')).toMatchObject({ options: { max: 3, newWords: { 수령자: 'RCPNT' } }, entities: ['E1'], chosen: { 'attr:E1:a3': ['고객', '수령자', '명'] } });
    expect($('#l-all').getAttribute('aria-pressed')).toBe('true');
    expect($('[data-li][aria-current="true"]').dataset.li).toBe('attr:E1:a3');
    expect($('[data-li="attr:E1:a1"]').textContent).toContain('· 미포함');
    fireEvent.click($('#steps [data-go="4"]'));
    await onStep(4);
    expect(boxOf('term:attr:E1:a2').checked).toBe(false);
    await waitFor(() => expect(sent(f, 'draftPUT').length).toBeGreaterThan(0));
    expect(sent(f, 'draftPUT')[0]!.headers.get('if-match')).toBe('7');
  });
  it('[BH-term-wizard-072] &resume=1이면 바로', async () => {
    await open('?area=a1&resume=1', 'tmodin', saved({ step: 2, filter: null }));
    await onStep(2);
    expect($('#resume')).toBeNull();
  });
  it('[BH-term-wizard-071][BH-term-wizard-073] 작업 버전이 바뀌었으면 옵션 · 새 단어만', async () => {
    const { f } = await open('?area=a1', 'tmodin', saved({ ver: 3 }));
    await has('(v3 기준 — 지금은 v4이라 옵션만 되살립니다)');
    await ready();
    click('#resume-go');
    await has('작업 버전이 v3에서 v4로 바뀌어 입력 옵션과 새 단어만 되살렸습니다 — [분석]을 눌러 다시 분석하세요');
    expect($('#p1')).not.toBeNull();
    expect(($('#o-max') as HTMLSelectElement).value).toBe('3');
    expect($('#ents-n').textContent).toBe('1/3');
    click('#next');
    await onStep(2);
    expect(body(f, 'run')).toMatchObject({ options: { newWords: { 수령자: 'RCPNT' } } });
  });
  it('[BH-term-wizard-074] 다시 분석한 것이 0건이면 저장한 분석을 지우고 ①로', async () => {
    const { f } = await open('?area=a1&resume=1', 'tmodin', (x) => { saved()(x); x.targets = []; });
    await has('저장한 분석의 항목이 모두 정리돼 이어서 할 것이 없습니다 — 옵션은 되살렸습니다');
    expect($('#p1')).not.toBeNull();
    await waitFor(() => expect(f.draft).toBeNull());
  });
  it('[BH-term-wizard-075] [새로 분석] — 지우고 ① 제목으로 초점', async () => {
    const { f } = await open('?area=a1', 'tmodin', saved());
    await has('분석을 이어서 할까요?');
    click('#resume-new');
    await has('저장한 분석을 지웠습니다 — 대상을 고르고 [분석]을 누르세요');
    expect($('#resume')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe($('#h-p1')));
    await waitFor(() => expect(f.draft).toBeNull());
  });
  it('[BH-term-wizard-079] 넘겨받은 행도 있으면 어느 쪽으로 할지 묻는다', async () => {
    const q = `?area=a1&from=standardize&ents=E1&rows=${encodeURIComponent('A:E1.a3')}&auto=1`;
    const { f } = await open(q, 'tmodin', saved());
    await has(/표준 맞추기에서 새로 넘긴 1건이 있습니다\. .+에 저장한 분석도 있습니다 — 어느 쪽으로 할까요\?/);
    expect([$('#resume-go').textContent, $('#resume-new').textContent]).toEqual(['하던 분석 이어서', '새로 넘긴 1건으로 다시 분석']);
    await ready();
    click('#resume-new');
    await onStep(2);
    expect($('#foot-note').textContent).toContain('포함 1건');
    await waitFor(() => expect(sent(f, 'draftDELETE')).toHaveLength(1));
  });
  it('다른 탭이 먼저 저장했으면(409) 다시 읽고 알린다', async () => {
    const { f } = await analyzed();
    await waitFor(() => expect(f.draft).not.toBeNull());
    f.draft = { rev: 5, savedAt: '2026-12-11T02:00:00.000Z', draft: draft() };
    fireEvent.click(boxOf('attr:E1:a3'));
    await waitFor(() => expect($('#draft-conflict').textContent).toContain('다른 탭에서 이 분석을 먼저 저장했습니다'));
    fireEvent.click(boxOf('attr:E1:a4'));
    await new Promise((r) => setTimeout(r, 900));
    expect(f.draft!.rev).toBe(5);
    fireEvent.click(btn('최신 분석 불러오기'));
    await onStep(3);
    expect($('#draft-conflict')).toBeNull();
  });
  it('다른 탭이 먼저 저장했으면 [이 탭 것으로 저장]도 고를 수 있다', async () => {
    const { f } = await analyzed();
    await waitFor(() => expect(f.draft).not.toBeNull());
    f.draft = { rev: 5, savedAt: '2026-12-11T02:00:00.000Z', draft: draft() };
    fireEvent.click(boxOf('attr:E1:a3'));
    await waitFor(() => expect($('#draft-conflict')).not.toBeNull());
    fireEvent.click(btn('이 탭 것으로 저장'));
    await waitFor(() => expect(f.draft!.rev).toBe(6));
    expect(f.draft!.draft.rows['attr:E1:a3']).toEqual({ inc: false });
    expect($('#draft-conflict')).toBeNull();
  });
  const stash = () => sessionStorage.setItem(`neodb-wiz-draft:${meOf('tmodin').id}:a1`, JSON.stringify({ rev: 7, draft: draft({ step: 4, rows: { 'attr:E1:a4': { inc: false } } }) }));
  const failPut = (f: FakeTerm) => {
    saved()(f);
    f.termQueue.draftPut = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
  };
  it('지난번에 저장하지 못한 것을 다시 저장하지 못했으면 — 서버본을 이어 열어도 덮지 않고, [이 탭 것으로 저장]이면 그 내용으로 연다', async () => {
    stash();
    const { f } = await open('?area=a1&resume=1', 'tmodin', failPut);
    await waitFor(() => expect($('#draft-conflict').textContent).toContain('저장하지 못한 분석이 이 탭에 남아 있습니다'));
    await onStep(3);
    await new Promise((r) => setTimeout(r, 900));
    expect([f.draft!.rev, sent(f, 'draftPUT').length]).toEqual([7, 1]);
    fireEvent.click(btn('이 탭 것으로 저장'));
    await onStep(4);
    expect(f.draft!.draft.rows['attr:E1:a4']).toEqual({ inc: false });
    expect($('#draft-conflict')).toBeNull();
  });
  it('지난번에 저장하지 못한 것을 두고 [최신 분석 불러오기]', async () => {
    stash();
    const { f } = await open('?area=a1', 'tmodin', failPut);
    await waitFor(() => expect($('#draft-conflict')).not.toBeNull());
    await ready();
    fireEvent.click(btn('최신 분석 불러오기'));
    await onStep(3);
    expect($('#draft-conflict')).toBeNull();
    expect(f.draft!.draft.rows['attr:E1:a1']).toEqual({ inc: false });
    expect(sessionStorage.length).toBe(0);
  });
  it('다른 탭이 지웠으면 되살리지 않고 알린다', async () => {
    const { f } = await analyzed();
    await waitFor(() => expect(f.draft).not.toBeNull());
    f.draft = null;
    fireEvent.click(boxOf('attr:E1:a3'));
    await has('다른 탭에서 저장한 분석을 지웠습니다');
    fireEvent.click(boxOf('attr:E1:a4'));
    await new Promise((r) => setTimeout(r, 900));
    expect(f.draft).toBeNull();
  });
  it('[새로 분석] — 그사이 다른 탭이 저장했으면 지우지 않고 알린다', async () => {
    const { f } = await open('?area=a1', 'tmodin', saved());
    await has('분석을 이어서 할까요?');
    f.draft = { ...f.draft!, rev: 8 };
    click('#resume-new');
    await has('다른 탭에서 저장한 분석이 있어 지우지 않았습니다');
    expect(sent(f, 'draftDELETE')).toHaveLength(0);
  });
  it.each(['정상', '실패'])('⑤에서 최신 분석을 불러올 때 — 판정 목록이 늦어도(%s) 이전 선택으로 미리보기하지 않는다', async (how) => {
    const gate = { on: false, free: [] as Array<() => void> };
    const { f } = await analyzed('?area=a1', 'tmodin', (x) => {
      const inner = x.responder;
      x.responder = async (url, init) => {
        if (gate.on && /\/std-align(\?|$)/.test(url)) {
          await new Promise<void>((r) => gate.free.push(r));
          if (how === '실패') return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
        }
        return inner(url, init);
      };
    });
    await to(5);
    await waitFor(() => expect(sent(f, 'wiz-preview')).toHaveLength(1));
    await waitFor(() => expect(f.draft).not.toBeNull());
    await new Promise((r) => setTimeout(r, 700));
    f.draft = { rev: 50, savedAt: '2026-12-11T02:00:00.000Z', draft: draft({ step: 5, maxStep: 5 }) };
    fireEvent.click(boxOf('attr:E1:a1'));
    await waitFor(() => expect($('#draft-conflict')).not.toBeNull());
    gate.on = true;
    f.hold = [];
    fireEvent.click(btn('최신 분석 불러오기'));
    await waitFor(() => expect(f.hold).toHaveLength(1));
    await waitFor(() => expect(gate.free.length).toBeGreaterThan(0));
    // 분석이 먼저 끝난다
    const free = f.hold!;
    f.hold = null;
    await act(async () => free.forEach((x) => x()));
    await new Promise((r) => setTimeout(r, 100));
    expect(sent(f, 'wiz-preview')).toHaveLength(1);
    expect($('#m-go').getAttribute('aria-disabled')).toBe('true');
    gate.on = false;
    await act(async () => gate.free.splice(0).forEach((x) => x()));
    await waitFor(() => expect(sent(f, 'wiz-preview')).toHaveLength(2));
    expect(body<{ picks: Array<{ itemId: string }> }>(f, 'wiz-preview').picks.map((p) => p.itemId)).not.toContain('a1');
    await waitFor(() => expect($('#m-go').getAttribute('aria-disabled')).toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(sent(f, 'wiz-preview')).toHaveLength(2);
  });
  it('다른 화면으로 갈 때 저장이 끝난 뒤 옮긴다', async () => {
    const { f, view } = await analyzed();
    await waitFor(() => expect(f.draft).not.toBeNull());
    fireEvent.click(boxOf('attr:E1:a3'));
    f.holdPut = [];
    view.go('/dictionary?basket=1');
    await waitFor(() => expect(f.holdPut).toHaveLength(1));
    expect(loc()).toContain('/term-wizard');
    await act(async () => f.holdPut!.splice(0).forEach((x) => x()));
    await waitFor(() => expect(loc()).toContain('/dictionary'));
    expect(f.draft!.draft.rows['attr:E1:a3']).toEqual({ inc: false });
  });
});

describe('다시 분석하는 동안 · 실패한 뒤', () => {
  /** ③에서 대안을 바꿔 다시 분석을 시작한 뒤 [다음] */
  async function editThen(prep: (f: FakeTerm) => void) {
    const r = await analyzed();
    fireEvent.click(trOf('attr:E1:a3').querySelector('button')!);
    await onStep(3);
    prep(r.f);
    fireEvent.click($$('#d-box input[name=alt]')[1]!);
    return r;
  }
  it('하는 동안 ④ · ⑤를 막고(이유) 미리보기도 하지 않는다 — 끝나면 최신 결과로', async () => {
    const { f } = await editThen((x) => { x.hold = []; });
    await to(4);
    expect($('#g-req').getAttribute('aria-disabled')).toBe('true');
    expect($('#g-why').textContent).toBe('다시 분석하는 중입니다 — 끝나면 할 수 있습니다');
    click('#g-req');
    expect($('#rq-why')).toBeNull();
    await to(5);
    expect($('#m-go').getAttribute('aria-disabled')).toBe('true');
    await new Promise((r) => setTimeout(r, 50));
    expect(sent(f, 'wiz-preview')).toHaveLength(0);
    const free = f.hold!;
    f.hold = null;
    await act(async () => free.forEach((x) => x()));
    await waitFor(() => expect(sent(f, 'wiz-preview')).toHaveLength(1));
    await waitFor(() => expect($('#m-go').getAttribute('aria-disabled')).toBeNull());
  });
  it('실패하면 막고 [다시 분석]으로 푼다', async () => {
    const { f } = await editThen((x) => { x.termQueue.run = ['network']; });
    await waitFor(() => expect($('#re-failed')).not.toBeNull());
    await to(4);
    expect($('#g-cand').getAttribute('aria-disabled')).toBe('true');
    expect($('#g-why').textContent).toBe('다시 분석하지 못했습니다 — [다시 분석]을 누르세요');
    fireEvent.click(btn('다시 분석'));
    await waitFor(() => expect($('#re-failed')).toBeNull());
    expect($('#g-cand').getAttribute('aria-disabled')).toBeNull();
    expect(sent(f, 'run').length).toBeGreaterThan(2);
  });
});

describe('반영 기준', () => {
  it('판정 목록이 다시 계산 전이어도(사전만 바뀜) 작업본 순번이 같으면 바뀐 것으로 보지 않는다', async () => {
    const { f } = await analyzed('?area=a1', 'tmodin', (x) => { x.state = 'stale'; });
    await to(5);
    await waitFor(() => expect(sent(f, 'wiz-preview')).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 100));
    expect(document.body.textContent).not.toContain('재검토 ·');
    expect(boxOf('attr:E1:a1').checked).toBe(true);
  });
  it('분석할 때 판정 목록을 만드는 중이었으면 ⑤에서 다시 읽어 견준다', async () => {
    const { f } = await analyzed('?area=a1', 'tmodin', (x) => { x.state = 'building'; });
    f.state = 'fresh';
    await to(5);
    await waitFor(() => expect(sent(f, 'wiz-preview')).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 100));
    expect(document.body.textContent).not.toContain('재검토 ·');
    expect(boxOf('attr:E1:a1').checked).toBe(true);
  });
  it('판정 목록 순번이 분석과 다르면 타입 기준이 없으니 재검토로 보낸다', async () => {
    const { f } = await analyzed('?area=a1', 'tmodin', (x) => { x.srcSeq = 129; });
    await to(5);
    await has('분석한 뒤에 바뀐 대상 1건 — 재검토');
    expect(boxOf('attr:E1:a1').checked).toBe(false);
    expect(trOf('attr:E1:a1').textContent).toContain('타입 분석 때 값 모름 → V(20)');
    // 타입을 쓰지 않는 처리(비대상)는 그대로
    expect(boxOf('attr:E1:a5').checked).toBe(true);
    fireEvent.click(boxOf('attr:E1:a1'));
    click('#m-go');
    await waitFor(() => expect($('.tw-done')).not.toBeNull());
    expect(body<{ picks: unknown[] }>(f, 'wiz-apply').picks).toHaveLength(2);
  });
  it('적용 0건(재검토도 없음)이면 반영한 것으로 적지 않고 저장한 분석을 남긴다', async () => {
    const { f } = await analyzed('?area=a1', 'tmodin', (x) => { x.termQueue.wizApply = [{ status: 200, body: { changeBatchId: null, seqFrom: null, seqTo: null, checkpointId: null, applied: 0, review: [], counts: {} } }]; });
    await to(5);
    await waitFor(() => expect(($('#m-go') as HTMLButtonElement).disabled).toBe(false));
    click('#m-go');
    await has('모델에 반영된 것이 없습니다');
    expect($('.tw-done')).toBeNull();
    await new Promise((r) => setTimeout(r, 800));
    expect(f.draft).not.toBeNull();
    expect(sent(f, 'draftDELETE')).toHaveLength(0);
  });
  it('건수는 서버가 실제로 적용한 수', async () => {
    await analyzed('?area=a1', 'tmodin', (x) => { x.termQueue.wizApply = [{ status: 200, body: { changeBatchId: 'cb', seqFrom: 1, seqTo: 2, checkpointId: null, applied: 1, review: [], counts: {} } }]; });
    await to(5);
    await waitFor(() => expect(($('#m-go') as HTMLButtonElement).disabled).toBe(false));
    click('#m-go');
    await has('용어 자동분석 — 반영 1건 · 재검토로 남김 0건');
    expect($('.tw-done .mline').textContent).toContain('1반영(요청 2건)');
  });
});
