// @vitest-environment jsdom
// PN-33(모델 화면 표준 판정) — 열린 엔터티 상태 점(stdAlignList?entityId=) · 이름 입력 멈춘 뒤 한 번 판정(stdAlignJudgeNames) · 조회 전용이면 판정 없음 ·
// 표준 맞추기 주소(맥락 · 돌아올 주소) · 돌아왔을 때 남은 할 일 안내(목업 model.html 2788 ~ 2795줄).
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { nextNote, stdUrl, JUDGE_DELAY_MS } from '../../src/pages/standardize/pn33';
import { dotUi, harness, nameUi, returnUi, sigUi, switchUi } from './pn33Harness';
import { row } from './stdServer';

afterEach(() => cleanup());

describe('PN-33', () => {
  it('[PN-33][BH-model-014] 열린 엔터티만 stdAlignList?entityId= — 속성 상태 점(dot-i s-<상태> · 제목 = 판정 이름)', async () => {
    const { sent } = harness(dotUi());
    await waitFor(() => expect(document.querySelectorAll('.dot-i').length).toBeGreaterThan(0));
    expect(sent.some((s) => s.path.startsWith('/api/v1/areas/a1/versions/4/std-align?entityId=E1'))).toBe(true);
    const dot = document.querySelector<HTMLElement>('.dot-i[data-st="okapply"]')!;
    expect(dot.className).toBe('dot-i s-comb');
    expect(dot.title).toBe('사전에 있음 — 용어 미지정');
  });
  it('[PN-33][LG-R03][BH-model-163] 이름 입력이 멈춘 뒤 한 번만 판정 — 제안 용어 · 약어 표시', async () => {
    const { sent } = harness(nameUi('고객번호', true));
    await waitFor(() => expect(screen.getByTestId('j').textContent).toBe('사전에 있음 고객번호 · CUST_NO'), { timeout: JUDGE_DELAY_MS + 2000 });
    const j = sent.filter((s) => s.path.endsWith('/std-align/judge'));
    expect(j).toHaveLength(1);
    expect(j[0]!.body).toEqual({ items: [{ entityId: 'E1', name: '고객번호' }] });
    expect(j[0]!.path).toBe('/api/v1/areas/a1/versions/4/std-align/judge');
  });
  it('[PN-33] 조회 전용(편집 불가) · 결재 중 버전이면 판정하지 않음', async () => {
    const a = harness(nameUi('고객번호', false));
    await act(async () => new Promise((r) => setTimeout(r, JUDGE_DELAY_MS + 150)));
    expect(a.sent.filter((s) => s.path.endsWith('/judge'))).toHaveLength(0);
    cleanup();
    const b = harness(nameUi('고객번호', true), { areaState: 'review' });
    await act(async () => new Promise((r) => setTimeout(r, JUDGE_DELAY_MS + 150)));
    expect(b.sent.filter((s) => s.path.endsWith('/judge'))).toHaveLength(0);
    expect(screen.getByTestId('j').textContent).toBe('없음');
  });
  it('[PN-33][BH-model-246] 표준 맞추기 주소 — f=todo · 맥락 e · a · 돌아올 주소(모델, 그 엔터티 초점)', () => {
    expect(stdUrl('a1', 'E1', 'at1')).toBe('/standardize?area=a1&f=todo&e=E1&a=at1&back=%2Fmodel%3Farea%3Da1%26focus%3DE1');
    expect(stdUrl('a1')).toBe('/standardize?area=a1&f=todo&back=%2Fmodel%3Farea%3Da1');
  });
  it('[PN-33][BH-model-491] 남은 할 일 안내 — 없음 · 사전에 있음 · 검수 위반만 · 사전에 없음', () => {
    expect(nextNote({ area: 'a1', todo: 0, have: 0, unreg: 0, rule: 0, req: 1 })).toEqual({ text: '표준 맞추기에 남은 할 일이 없습니다 — 모델 검증으로 넘어가세요', next: 'check' });
    expect(nextNote({ area: 'a1', todo: 3, have: 2, unreg: 1, rule: 0, req: 1 })).toEqual({ text: '남은 할 일 3건(사전에 있음 2 · 미등록 단어 1 · 신청 중 1) — 사전에 있는 용어는 표준 맞추기에서 바로 적용합니다', next: 'std' });
    expect(nextNote({ area: 'a1', todo: 1, have: 0, unreg: 0, rule: 1, req: 0 }).text).toBe('남은 할 일 1건(검수 기준 위반 1) — 검수 기준 위반 1건 — 이름을 고치거나 예외로');
    expect(nextNote({ area: 'a1', todo: 2, have: 0, unreg: 2, rule: 0, req: 0 }).next).toBe('wiz');
  });
  it('[PN-33][BH-model-491] 돌아오면 이동 상태(stdApplied)로 안내 토스트 한 번 + [표준 맞추기로 돌아가기] → f=todo', async () => {
    const { router } = harness(returnUi(), { state: { stdApplied: { area: 'a1', todo: 2, have: 2, unreg: 0, rule: 0, req: 0 } } });
    expect(await screen.findByText('남은 할 일 2건(사전에 있음 2) — 사전에 있는 용어는 표준 맞추기에서 바로 적용합니다')).toBeTruthy();
    act(() => screen.getByRole('button', { name: '표준 맞추기로 돌아가기' }).click());
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/standardize?area=a1&f=todo'));
  });
  it('[PN-33] 다른 영역의 결과 · 모양이 틀린 상태는 무시', async () => {
    harness(returnUi('probe'), { state: { stdApplied: { area: 'a9', todo: 2, have: 2, unreg: 0, rule: 0, req: 0 } } });
    await screen.findByText('probe');
    await act(async () => new Promise((r) => setTimeout(r, 30)));
    expect(screen.queryByText(/남은 할 일/)).toBeNull();
  });
});

describe('PN-33 열린 엔터티를 바꿀 때(F-1720 · TP5G6F4-02)', () => {
  it('[PN-33][BH-model-014] 속성 ID가 겹쳐도 앞 엔터티의 판정을 다음 엔터티에 잠깐이라도 보이지 않는다 — 다음 엔터티 응답이 오면 그 판정', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((ok) => (release = ok));
    const rows = () => [row({ itemId: 'at1', s: 'comb', st: 'comb' }), row({ itemId: 'at1', s: 'ok', entityId: 'E2' })];
    harness(switchUi(), { rows, hold: (e) => (e === 'E2' ? gate : undefined) });
    await waitFor(() => expect(screen.getByTestId('sw').textContent).toBe('E1/at1:comb'));
    fireEvent.click(screen.getByRole('button', { name: '다음 엔터티' }));
    await act(async () => new Promise((r) => setTimeout(r, 30)));
    expect(screen.getByTestId('sw').textContent).toBe('없음');
    release();
    await waitFor(() => expect(screen.getByTestId('sw').textContent).toBe('E2/at1:ok'));
  });
});

describe('PN-33 열린 엔터티 판정 — 판정 입력 지문(T-P5-G6F4 · D-086 · TPG6F36-01과 같은 규칙)', () => {
  it('[PN-33][BH-model-383] 지문이 지금 문서와 다른 행(worker가 아직 못 따라온 옛 판정)은 쓰지 않고, 재판정이 따라오면 다시 읽어 쓴다', async () => {
    // 문서: at1을 방금 ‘비대상’으로 바꿈(지문 new) — 서버는 아직 옛 입력(old)으로 판정한 행을 준다
    let sig = 'old';
    const rows = () => [row({ itemId: 'at1', s: 'comb', st: 'comb', sig } as Parameters<typeof row>[0]), row({ itemId: 'at2', s: 'ok' })];
    const { sent } = harness(sigUi(new Map([['at1', 'new'], ['at2', 'x']])), { rows });
    // 옛 판정은 빠지고(문서 표시로), 지문 없는 행은 그대로
    await waitFor(() => expect(screen.getByTestId('sig').textContent).toBe('at2:ok'));
    const calls = () => sent.filter((s) => s.path.includes('std-align?entityId=E1')).length;
    const n0 = calls();
    // 재판정이 끝남 — 같은 지문의 행을 다시 읽어 쓴다(정해진 간격 · 횟수 안에서)
    sig = 'new';
    await waitFor(() => expect(screen.getByTestId('sig').textContent).toBe('at1:comb,at2:ok'), { timeout: 8_000 });
    expect(calls()).toBeGreaterThan(n0);
  }, 15_000);
  it('[PN-33][BH-model-383] 판정 행이 아직 없는 속성(신규 직후 · 빈 목록)도 대기로 보고 다시 읽어, 판정이 들어오면 보여 준다(TP5G6F4-01)', async () => {
    // 첫 응답: at1 행이 아직 없다(worker가 신규 속성을 판정하기 전) — 다음 응답에 들어온다
    let ready = false;
    const rows = () => (ready ? [row({ itemId: 'at1', s: 'comb', st: 'comb', sig: 'n1' } as Parameters<typeof row>[0]), row({ itemId: 'at2', s: 'ok', sig: 'n2' } as Parameters<typeof row>[0])] : [row({ itemId: 'at2', s: 'ok', sig: 'n2' } as Parameters<typeof row>[0])]);
    const attrs = [{ id: 'at1', name: 'at1' }, { id: 'at2', name: 'at2' }];
    const { sent } = harness(sigUi(new Map([['at1', 'n1'], ['at2', 'n2']]), attrs), { rows });
    await waitFor(() => expect(screen.getByTestId('sig').textContent).toBe('at2:ok'));
    const calls = () => sent.filter((s) => s.path.includes('std-align?entityId=E1')).length;
    const n0 = calls();
    ready = true;
    await waitFor(() => expect(screen.getByTestId('sig').textContent).toBe('at1:comb,at2:ok'), { timeout: 8_000 });
    expect(calls()).toBeGreaterThan(n0);
  }, 15_000);
  it('[PN-33][BH-model-383] 빈 목록으로 시작해도 다시 읽는다(TP5G6F4-01)', async () => {
    let ready = false;
    const rows = () => (ready ? [row({ itemId: 'at1', s: 'comb', st: 'comb' })] : []);
    const { sent } = harness(sigUi(new Map([['at1', 'n1']]), [{ id: 'at1', name: 'at1' }]), { rows });
    await waitFor(() => expect(sent.filter((s) => s.path.includes('std-align?entityId=E1')).length).toBe(1));
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByTestId('sig').textContent).toBe('없음');
    ready = true;
    await waitFor(() => expect(screen.getByTestId('sig').textContent).toBe('at1:comb'), { timeout: 8_000 });
  }, 15_000);
  it('[PN-33][BH-model-383] 지문 없는 행은 이름으로 — 옛 이름의 판정은 쓰지 않고 새 이름 판정이 오면 쓴다(트리와 같은 규칙 · TP5G6F4-03)', async () => {
    let name = '옛이름';
    const rows = () => [row({ itemId: 'at1', s: 'comb', st: 'comb', name })];
    const { sent } = harness(sigUi(new Map(), [{ id: 'at1', name: '새이름' }]), { rows });
    // 첫 응답을 받은 뒤에도 옛 이름의 판정은 쓰지 않는다
    await waitFor(() => expect(sent.filter((s) => s.path.includes('std-align?entityId=E1')).length).toBe(1));
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByTestId('sig').textContent).toBe('없음');
    name = '새이름';
    await waitFor(() => expect(screen.getByTestId('sig').textContent).toBe('at1:comb'), { timeout: 8_000 });
  }, 15_000);
  it('[PN-33] 재조회 상한 — 판정이 끝내 오지 않아도 정해진 횟수에서 멈춘다', async () => {
    const { sent } = harness(sigUi(new Map([['at1', 'n1']]), [{ id: 'at1', name: 'at1' }]), { rows: () => [] });
    const calls = () => sent.filter((s) => s.path.includes('std-align?entityId=E1')).length;
    await waitFor(() => expect(calls()).toBe(5), { timeout: 16_000 });
    await act(async () => new Promise((r) => setTimeout(r, 3_500)));
    expect(calls()).toBe(5);
  }, 25_000);
});

it('[PN-33] 시험 행 검산', () => {
  expect(row({ itemId: 'z' }).st).toBe('ok');
});
