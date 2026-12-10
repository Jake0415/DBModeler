// @vitest-environment jsdom
// T-P2-603 /model 화면 부품(꽂는 자리 fixture) — 머리 [확정 신청] 9계정 · 보류 · 검증 패널 틀 · PN-38 신청(201 · 409 · 422 · 403 · 네트워크 재시도) · 회수 · ?snap= 열람 판정 · ⋯ 메뉴.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ModelCheckItem } from '@neodb/domain';
import { formatMessage } from '@neodb/domain';
import { meOf } from './fixtures';
import { renderConfirm } from './modelConfirmHarness';
import { AREA, AREA2, err, fakeVersions, meta, modelDoc, sentOf, snapshot, ver, type FakeVersions } from './modelVersionsServer';
import type { ModelConfirmHost } from '../src/pages/model-confirm/types';
import type { ModelCheckPort } from '../src/pages/model-confirm/modelCheckPort';

afterEach(() => cleanup());

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const btn = () => $<HTMLButtonElement>('#confirm-btn');
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const loc = () => screen.getByTestId('location').textContent ?? '';
const waitVersions = (f: FakeVersions) => waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThan(0));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const open = async (who: string, f: FakeVersions, o: { host?: Partial<ModelConfirmHost>; path?: string; check?: ModelCheckPort } = {}) => {
  const v = renderConfirm(meOf(who, '2026-12-08'), f.responder, o);
  await waitVersions(f);
  await settle();
  return v;
};
const ITEMS: ModelCheckItem[] = [
  { grp: 'std', code: 'attrStd', lvl: 'block', e: 'e1', en: '사원', ai: 'a12', a: '사원명', msg: '표준이 아닌 속성입니다' },
  { grp: 'name', code: 'defEmpty', lvl: 'block', e: 'e2', en: '부서', ai: null, a: null, msg: '엔터티 정의가 없습니다' },
  { grp: 'struct', code: 'relNone', lvl: 'warn', e: 'e2', en: '부서', ai: null, a: null, msg: '관계 없는 엔터티입니다' },
];

describe('머리 [확정 신청] — 9계정(F-014 · R-17)', () => {
  it('[BH-model-054][BH-model-055][F-014] tmod · tmulti(담당 ERP) = 보임 · 주 버튼', async () => {
    for (const who of ['tmod', 'tmulti']) {
      const f = fakeVersions(meOf(who));
      await open(who, f);
      await waitFor(() => expect(btn()?.textContent).toBe('확정 신청'));
      expect(btn()!.className).toContain('primary');
      expect(btn()!.getAttribute('aria-disabled')).toBeNull();
      cleanup();
    }
  });
  it('[BH-model-056][F-014] tmodin(담당 밖 RQMS) = 흐리게 + aria-disabled + 툴팁, 누르면 같은 문구 토스트', async () => {
    const f = fakeVersions(meOf('tmodin'));
    await open('tmodin', f, { host: { systemCode: 'RQMS', systemName: '품질관리' } });
    await waitFor(() => expect(btn()?.getAttribute('aria-disabled')).toBe('true'));
    expect(btn()!.getAttribute('data-tip')).toBe('담당 시스템이 아니라 확정 신청할 수 없습니다');
    expect(btn()!.getAttribute('aria-label')).toBe('확정 신청 (불가: 담당 시스템이 아니라 확정 신청할 수 없습니다)');
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('담당 시스템이 아니라 확정 신청할 수 없습니다'));
    expect($('#pn-confirm')).toBeNull();
  });
  it('[BH-model-057][R-17][F-858] model.submit 역할 없음(tbiz · tda · town · taud · tview · tadm) = 머리 [확정 신청] 숨김(D-092 덧붙임 5)', async () => {
    for (const who of ['tbiz', 'tda', 'town', 'taud', 'tview', 'tadm']) {
      const f = fakeVersions(meOf(who));
      await open(who, f);
      // 버전 목록을 읽고 머리(.head)가 그려진 뒤에도 버튼이 DOM에 없다 — 흐리게 남긴 것도 아니다
      expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length, who).toBeGreaterThan(0);
      expect($('.head #open-check'), who).not.toBeNull();
      expect(btn(), who).toBeNull();
      expect(document.querySelectorAll('#confirm-btn'), who).toHaveLength(0);
      expect(screen.queryByRole('button', { name: /^확정 신청( \(|$)/ }), who).toBeNull();
      expect(toastText(), who).not.toContain('확정 신청은 모델러 역할만 할 수 있습니다');
      cleanup();
    }
  });
  it('[BH-model-509][BH-model-494][BH-model-498] 보류 · 엔터티 없음 · 띠 주 버튼 — 흐리게 + 이유 토스트 / 보조 버튼', async () => {
    let f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { host: { save: { serverSeq: 128, unsaved: null, localCopies: 0, syncPending: 0, offline: true } } });
    await waitFor(() => expect(btn()?.getAttribute('aria-disabled')).toBe('true'));
    expect(btn()!.getAttribute('aria-label')).toBe('확정 신청 (지금은 보류: 연결이 끊겨 있습니다 — 다시 연결해 서버 저장이 확인된 뒤 신청하세요)');
    fireEvent.click(btn()!);
    await waitFor(() => expect(toastText()).toContain('연결이 끊겨 있습니다'));
    cleanup();
    f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { host: { entityCount: 0 } });
    await waitFor(() => expect(btn()?.getAttribute('data-tip')).toBe('엔터티가 없어 확정 신청할 수 없습니다 — 먼저 모델을 등록하세요'));
    cleanup();
    f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { host: { flowbandPrimary: true } });
    await waitFor(() => expect(btn()?.textContent).toBe('확정 신청'));
    expect(btn()!.className).not.toContain('primary');
  });
  it('[BH-model-054] 고정 중 — ‘확정 신청 처리 중’ 흐리게', async () => {
    const f = fakeVersions(meOf('tmod'), { versions: [ver({ ver: 4, freeze: { state: 'frozen', seq: 130, at: '2026-12-08T01:00:00.000Z', by: 'tmulti', expiresAt: '2026-12-08T01:10:00.000Z' } })] });
    await open('tmod', f);
    await waitFor(() => expect(btn()?.getAttribute('data-tip')).toBe('확정 신청 처리 중 — 잠시 뒤 결재함에서 확인하세요'));
  });
});

describe('모델 검증 패널 틀(조정자 결정 ④ · F-009)', () => {
  it('[BH-model-054][BH-model-342][BH-model-330][F-009] 막음 n 배지 → 누르면 패널, 머리 ‘막음 n · 경고 n’ = 배지 수, 묶음 넷, 첫 항목 초점', async () => {
    const f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { check: () => ITEMS });
    await waitFor(() => expect(btn()?.querySelector('.cb-n')?.textContent).toBe('2'));
    fireEvent.click(btn()!);
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect($('#ck-n')!.textContent).toBe('막음 2');
    expect($('#ck-w')!.textContent).toBe('경고 1');
    expect([...document.querySelectorAll('#pn-check details.mc-g')].map((d) => d.getAttribute('data-g'))).toEqual(['std', 'name', 'struct', 'sync']);
    expect($('#pn-check details[data-g="sync"]')!.textContent).toContain('문제 없음');
    expect(document.activeElement?.textContent).toBe('사원.사원명');
    expect($('#pn-check')!.textContent).not.toContain('차단');
  });
  it('[BH-model-448] 등급 거르기 칩 — 칩마다 건수, 고른 등급만, 묶음 머리 수는 그대로', async () => {
    const f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { check: () => ITEMS });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    const chips = () => [...document.querySelectorAll('#pn-check [data-mcf]')].map((c) => [c.textContent, c.getAttribute('aria-pressed')]);
    expect(chips()).toEqual([['전체 3', 'true'], ['막음 2', 'false'], ['경고 1', 'false']]);
    fireEvent.click($('#pn-check [data-mcf="warn"]')!);
    expect([...document.querySelectorAll('#pn-check [data-ckgo]')].map((b) => b.textContent)).toEqual(['부서']);
    expect($('#pn-check details[data-g="std"] summary')!.textContent).toContain('막음 1');
  });
  it('[BH-model-343] 항목 이름 → host.onFocus(엔터티, 속성), 패널은 열린 채 · [고치기] 링크 자리', async () => {
    const onFocus = vi.fn();
    const f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { check: () => ITEMS, host: { onFocus } });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    fireEvent.click(screen.getByText('사원.사원명'));
    expect(onFocus).toHaveBeenCalledWith('e1', 'a12');
    fireEvent.click(screen.getAllByText('부서', { selector: '[data-ckgo]:not([data-ckai])' })[0]!);
    expect(onFocus).toHaveBeenLastCalledWith('e2', undefined);
    expect($('#pn-check')).not.toBeNull();
    expect(screen.getByRole('link', { name: '고치기' }).getAttribute('href')).toBe(`/standardize?area=${AREA}&f=todo&e=e1&a=a12`);
    expect(screen.getByRole('link', { name: '표준 맞추기에서 한꺼번에' }).getAttribute('href')).toBe(`/standardize?area=${AREA}&f=todo`);
  });
  it('[BH-model-346][BH-model-332] 막음이 남으면 [확정 신청 계속 (막음 n건)] 흐리게 + 이유(aria-describedby) · [다시 검사] 토스트', async () => {
    const f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { check: () => ITEMS });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#ck-go')).not.toBeNull());
    expect($('#ck-go')!.textContent).toBe('확정 신청 계속 (막음 2건)');
    expect($('#ck-go')!.getAttribute('aria-disabled')).toBe('true');
    expect($('#ck-go')!.getAttribute('aria-describedby')).toBe('ck-go-why');
    expect($('#ck-go-why')!.textContent).toBe('막음 2건이 남아 있습니다 — 모두 풀면 신청할 수 있습니다');
    fireEvent.click($('#ck-go')!);
    expect($('#pn-confirm')).toBeNull();
    fireEvent.click(screen.getByText('다시 검사'));
    await waitFor(() => expect(toastText()).toContain('모델 검증을 다시 실행했습니다 — 막음 2 · 경고 1'));
  });
  it('[BH-model-347][BH-model-349] 막음 0 — 성공 띠, [확정 신청 계속] → PN-38 · 닫기는 초점을 머리 버튼으로', async () => {
    const f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { check: () => [ITEMS[2]!] });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect($('#pn-check')!.textContent).toContain('막음이 없습니다 — 확정 신청을 이어서 할 수 있습니다.');
    expect($('#ck-go')!.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click($('#ck-go')!);
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    expect($('#pn-check')).toBeNull();
    fireEvent.click(screen.getByText('모델 검증 열기'));
    fireEvent.click($('#pn-check button[aria-label="닫기"]')!);
    expect($('#pn-check')).toBeNull();
    expect(document.activeElement).toBe(btn());
  });
  it('[BH-model-330][D-036] 검증 규칙 없음(포트 null) — ‘검증 규칙 준비 중’, [확정 신청 계속] 켬, 머리 버튼은 배지 없이 PN-38로', async () => {
    const f = fakeVersions(meOf('tmod'));
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('확정 신청'));
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect($('#pn-check')!.textContent).toContain('검증 규칙 준비 중 — 확정 신청 때 서버가 다시 검사합니다');
    expect($('#ck-n')!.textContent).toBe('막음 —');
    expect($('#ck-go')!.textContent).toBe('확정 신청 계속');
    fireEvent.click(btn()!);
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
  });
  it('[BH-model-453] 확정 신청 권한 없음 → [확정 신청 계속] 숨김, 검토 중이면 흐리게 + 이유', async () => {
    let f = fakeVersions(meOf('tda'));
    await open('tda', f, { check: () => [] });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect($('#ck-go')).toBeNull();
    cleanup();
    f = fakeVersions(meOf('tmod'), { versions: [ver({ ver: 4, state: 'review', docId: null, snapshot: null }), ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: 'AP-2026-0012' })] });
    await open('tmod', f, { check: () => [] });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#ck-go-why')?.textContent).toBe('검토 중이라 다시 신청할 수 없습니다'));
  });
});

describe('PN-38 확정 신청', () => {
  const openConfirm = async (f: FakeVersions, o: { host?: Partial<ModelConfirmHost> } = {}) => {
    await open('tmod', f, o);
    await waitFor(() => expect(btn()?.textContent).toBe('확정 신청'));
    fireEvent.click(btn()!);
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
  };
  const submit = async (why = '인사 테이블 추가에 따른 확정') => {
    fireEvent.change($('#cf-why')!, { target: { value: why } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    await settle();
  };
  it('[BH-model-350][BH-model-352][BH-model-353][PN-38] 부제 · 수치(계약 없음 ‘—’) · 결재선(시스템 설정 최종 승인) · 참조 없음 · 안내', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    expect($('#cf-sub')!.textContent).toBe('통합ERP › 인사관리 · v4');
    expect($('#cf-rate')!.textContent).toBe('—');
    expect($('#cf-exc')!.textContent).toBe('—');
    expect($('#cf-base')!.textContent).toBe('v3 확정본 대비');
    await waitFor(() => expect($('#cf-final')).not.toBeNull());
    expect($('#pn-confirm')!.textContent).toContain('DA 승인');
    expect($('#cf-ccl')!.textContent).toBe('없음');
    expect($('#pn-confirm')!.textContent).toContain('신청하면 이 업무 영역은 검토 중이 되어 접속 중인 모든 사람에게 조회 전용으로 바뀝니다');
    cleanup();
    const g = fakeVersions(meOf('tmod'), { system: { code: 'ERP', name: '통합ERP', finalModel: false } });
    await openConfirm(g, { host: { stats: { rate: 96, ex: [{ item: '사원.사원명', phys: 'EMP_NM', why: '기관 고유 용어' }], diff: '엔터티 +1 · 변경 2' } } });
    await waitFor(() => expect(sentOf(g, 'GET', '/api/v1/systems/ERP').length).toBe(1));
    await settle();
    expect($('#cf-final')).toBeNull();
    expect([$('#cf-rate')!.textContent, $('#cf-exc')!.textContent, $('#cf-diff')!.textContent]).toEqual(['96%', '1', '엔터티 +1 · 변경 2']);
    expect($('#cf-ex')!.textContent).toContain('기관 고유 용어');
  });
  it('[BH-model-356] 신청 사유가 비면 [확정 신청] 비활성', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    expect($<HTMLButtonElement>('#cf-go')!.disabled).toBe(true);
    fireEvent.change($('#cf-why')!, { target: { value: '   ' } });
    expect($<HTMLButtonElement>('#cf-go')!.disabled).toBe(true);
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    expect($<HTMLButtonElement>('#cf-go')!.disabled).toBe(false);
  });
  it('[BH-model-357][BH-model-535][PN-38] 201 — 본문(expectedRev · expectedSeq · 제목 · 사유) · 키 · 알림 · 다시 읽어 검토 중([회수])', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    await submit();
    const s = sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`);
    expect(s).toHaveLength(1);
    expect(s[0]!.body).toEqual({ expectedRev: 3, expectedSeq: 128, title: '통합ERP › 인사관리 v4 확정', why: '인사 테이블 추가에 따른 확정' });
    expect(s[0]!.headers.get('idempotency-key')).toMatch(/.{8,}/);
    await waitFor(() => expect(toastText()).toContain('확정 신청 AP-2026-0031 — 1단계 담당에게 알렸습니다. 결재가 끝날 때까지 이 업무 영역은 조회 전용입니다'));
    expect($('#pn-confirm')).toBeNull();
    await waitFor(() => expect(btn()?.textContent).toBe('회수'));
    expect($('#ban-lock')!.textContent).toContain('검토 중 · AP-2026-0031');
    expect($('#ver')!.textContent).toBe('v4 · 검토 중(DA 승인)');
  });
  it('[BH-model-359] 422 — 토스트 + [모델 검증 열기] → 서버 항목으로 패널 · 머리 배지도 서버 수', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    f.queue.submit = [err(422, 'VALIDATION_MODEL_CHECK', '확정 신청하지 않았습니다. 모델 검증에 막는 항목 1건이 있습니다. 막는 항목을 고친 뒤 다시 신청하세요', { block: 1, warn: 1, items: [ITEMS[0], ITEMS[2]] })];
    await submit();
    await waitFor(() => expect(toastText()).toContain('제출 직전 재검사: 막음 1건 — 확정 신청할 수 없습니다. 모델 검증에서 확인하세요'));
    fireEvent.click(screen.getByText('모델 검증 열기', { selector: '#pn-confirm button' }));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect($('#ck-n')!.textContent).toBe('막음 1');
    expect(btn()!.querySelector('.cb-n')?.textContent).toBe('1');
  });
  it('[BH-model-360] 409 STALE — 토스트 + [새로고침]', async () => {
    const onReload = vi.fn();
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f, { host: { onReload } });
    f.queue.submit = [err(409, 'CONFLICT_STALE_REVISION', 'x', { frozenSeq: 131, expectedSeq: 128 })];
    await submit();
    await waitFor(() => expect(toastText()).toContain('다른 탭에서 이 버전이 더 최근에 저장됐습니다'));
    fireEvent.click(screen.getAllByText('새로고침')[0]!);
    expect(onReload).toHaveBeenCalled();
  });
  it('[BH-model-358][BH-model-362] 409 DUPLICATE · FROZEN · 403 · 403 권한 바뀜 문구', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    f.queue.submit = [
      err(409, 'CONFLICT_DUPLICATE', 'x', { docId: 'AP-2026-0020' }),
      err(409, 'CONFLICT_FROZEN', '확정 신청하지 않았습니다. 이 버전의 다른 확정 신청이 처리 중입니다. 잠시 뒤 결재함에서 확인하세요'),
      err(403, 'FORBIDDEN', '모델러만 모델 확정 신청할 수 있습니다'),
      err(403, 'FORBIDDEN_STALE_PERMISSION', '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요'),
    ];
    await submit();
    await waitFor(() => expect(toastText()).toContain('이미 진행 중인 확정 신청 AP-2026-0020이 있습니다'));
    await submit('사유 2');
    await waitFor(() => expect(toastText()).toContain('이 버전의 다른 확정 신청이 처리 중입니다'));
    await submit('사유 3');
    await waitFor(() => expect(toastText()).toContain('확정 신청 권한이 없습니다 — 담당 시스템의 모델러만 신청합니다'));
    await submit('사유 4');
    await waitFor(() => expect(toastText()).toContain(formatMessage('error.permission.changed')));
  });
  it('[BH-model-358] 그사이 같은 버전이 이미 신청됨(서버 CONFLICT_STATE · not_edit · review) — 버전 목록에서 문서를 찾아 ‘이미 진행 중인 확정 신청 <문서>이 있습니다’', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    f.queue.submit = [err(409, 'CONFLICT_STATE', '확정 신청하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', { reason: 'not_edit', state: 'review' })];
    // 다른 탭의 신청으로 이 버전이 검토 중이 됨
    f.versions[0] = { ...f.versions[0]!, state: 'review', docId: 'REQ-2026-0001' };
    await submit();
    await waitFor(() => expect(toastText()).toContain('이미 진행 중인 확정 신청 REQ-2026-0001이 있습니다'));
    expect(toastText()).not.toContain('그사이 상태가 바뀌었습니다');
  });
  it('[F-318][PN-38] 네트워크 실패 → 같은 본문이면 같은 Idempotency-Key로 다시 → 201', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    f.queue.submit = ['network'];
    await submit();
    await waitFor(() => expect(toastText()).toContain('확정 신청하지 않았습니다.'));
    await submit();
    const s = sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`);
    expect(s).toHaveLength(2);
    expect(s[1]!.headers.get('idempotency-key')).toBe(s[0]!.headers.get('idempotency-key'));
    await waitFor(() => expect(toastText()).toContain('확정 신청 AP-2026-0031'));
  });
  it('[BH-model-359][PN-38] 제출 직전 검사 — 화면 검증에 막음이 있으면 보내지 않음', async () => {
    const f = fakeVersions(meOf('tmod'));
    await open('tmod', f, { check: () => ITEMS });
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    // 막음이 있어도 PN-38을 직접 연 경우(예: 다른 탭에서 막음이 생김)
    await act(async () => {
      fireEvent.click($('#ck-go')!);
    });
    expect($('#pn-confirm')).toBeNull();
    expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`)).toHaveLength(0);
  });
  it('[TP2603-01][PN-38] 영역을 바꾼 뒤 늦게 온 신청 응답은 지금 패널을 덮지 않음 — 알림 없음 · 신청한 영역 버전 목록만 다시 읽기(R1-01) · 입력은 새 대상으로 비움', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    let answer!: (r: { status: number; body?: unknown }) => void;
    f.queue.submit = [new Promise((r) => (answer = r))];
    fireEvent.change($('#cf-why')!, { target: { value: '늦은 응답' } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    fireEvent.click($('#go-area')!);
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA2}`));
    await settle();
    const listed = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length;
    await act(async () => {
      answer({ status: 201, body: { docId: 'AP-2026-0031', snapshotId: '5d4c3b2a-1f0e-4d9c-8b7a-000000000001', snapshotHash: `sha256:${'7'.repeat(64)}`, frozenSeq: 128 } });
    });
    await settle();
    expect(toastText()).not.toContain('확정 신청 AP-2026-0031');
    await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThan(listed));
    if ($('#cf-why')) expect($<HTMLTextAreaElement>('#cf-why')!.value).toBe('');
  });
  const OK201 = { status: 201, body: { docId: 'AP-2026-0031', snapshotId: '5d4c3b2a-1f0e-4d9c-8b7a-000000000001', snapshotHash: `sha256:${'7'.repeat(64)}`, frozenSeq: 128 } };
  const sendDeferred = async (f: FakeVersions) => {
    let answer!: (r: { status: number; body?: unknown }) => void;
    f.queue.submit = [new Promise((r) => (answer = r))];
    fireEvent.change($('#cf-why')!, { target: { value: '늦은 응답' } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    return (r: { status: number; body?: unknown }) => act(async () => answer(r));
  };
  it('[TP2603-R1-01] ① 신청 중 패널을 닫고 다른 영역에서 다시 연 패널을 이전 응답이 닫지 않음 — 알림 없음, 신청한 영역 버전 목록만 다시 읽기', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    const answer = await sendDeferred(f);
    fireEvent.click(screen.getByText('취소'));
    fireEvent.click($('#go-area')!);
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA2}`));
    fireEvent.click($('#open-confirm')!);
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    const listed = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length;
    await answer(OK201);
    await settle();
    expect($('#pn-confirm')).not.toBeNull();
    expect(toastText()).not.toContain('확정 신청 AP-2026-0031');
    await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThan(listed));
  });
  it('[TP2603-R1-01] ② A → B → A로 돌아와도 이전 요청의 응답은 받아들이지 않음 — 패널 그대로 · 알림 없음', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    const answer = await sendDeferred(f);
    fireEvent.click($('#go-area')!);
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA2}`));
    fireEvent.click($('#go-home')!);
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA}`));
    await settle();
    expect($('#pn-confirm')).not.toBeNull();
    await answer(OK201);
    await settle();
    expect($('#pn-confirm')).not.toBeNull();
    expect(toastText()).not.toContain('확정 신청 AP-2026-0031');
  });
  it('[TP2603-R2-01] 신청 중 패널을 닫아도 보낸 신청은 끊지 않음 — 응답 전에는 버전 목록 다시 읽기 없음, 응답 뒤 1번', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    const answer = await sendDeferred(f);
    const listed = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length;
    fireEvent.click(screen.getByText('취소'));
    expect($('#pn-confirm')).toBeNull();
    await settle();
    await settle();
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`)).toHaveLength(listed);
    await answer(OK201);
    await settle();
    await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`)).toHaveLength(listed + 1));
    await settle();
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`)).toHaveLength(listed + 1);
    expect(toastText()).not.toContain('확정 신청 AP-2026-0031');
  });
  it('[TP2603-02][PN-38] 화면 작업 버전(host.ver)과 서버 지금 버전이 다르면 보내지 않고 다시 읽기 안내', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f, { host: { ver: 5 } });
    const listed = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length;
    await submit();
    expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`)).toHaveLength(0);
    expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/5/submit`)).toHaveLength(0);
    await waitFor(() => expect(toastText()).toContain('작업 버전이 바뀌었습니다 — 최신 상태를 다시 불러온 뒤 신청하세요'));
    await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length).toBeGreaterThan(listed));
  });
  it('[TP2603-02][TP2603-05][BH-model-360] rev가 같아도 저장 순번이 뒤처지면(expectedSeq < 고정 순번) 409 STALE', async () => {
    const f = fakeVersions(meOf('tmod'), { seq: 131 });
    await openConfirm(f);
    await submit();
    expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`)[0]!.body).toMatchObject({ expectedRev: 3, expectedSeq: 128 });
    await waitFor(() => expect(toastText()).toContain('다른 탭에서 이 버전이 더 최근에 저장됐습니다'));
  });
  it('[BH-model-364] [취소] · [×] — 패널 닫기', async () => {
    const f = fakeVersions(meOf('tmod'));
    await openConfirm(f);
    fireEvent.click(screen.getByText('취소'));
    expect($('#pn-confirm')).toBeNull();
  });
});

describe('회수(MO — #mo-wd)', () => {
  const REVIEW = () =>
    fakeVersions(meOf('tmod'), {
      versions: [ver({ ver: 4, state: 'review', docId: 'AP-2026-0031', snapshot: meta({ ver: 4, id: 'aaaaaaaa-1f0e-4d9c-8b7a-000000000004' }) }), ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: 'AP-2026-0012' })],
      snapshots: [{ snap: snapshot({ meta: meta({ ver: 4, id: 'aaaaaaaa-1f0e-4d9c-8b7a-000000000004' }), kind: 'review', docId: 'AP-2026-0031' }) }],
      docs: [{ doc: modelDoc({ id: 'AP-2026-0031', req: 'tmod', rev: 2, actions: { approve: false, reject: false, rejectItems: false, withdraw: true } }), visible: true }],
    });
  it('[F-764][MS-model-4][BH-model-434] 예시 화면 — 내 신청이라도 [회수]를 눌러도 회수 창 없음 · 이유 안내 · approvalsWithdraw 요청 0건', async () => {
    const f = REVIEW();
    await open('tmod', f, { host: { demo: true } });
    await waitFor(() => expect(btn()?.textContent).toBe('회수'));
    expect(btn()!.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(btn()!);
    await settle();
    expect($('#mo-wd')).toBeNull();
    expect(toastText()).toContain('예시 화면에서는 회수할 수 없습니다');
    // Enter 키로 눌러도 같다
    fireEvent.keyDown(btn()!, { key: 'Enter' });
    fireEvent.click(btn()!);
    await settle();
    expect($('#mo-wd')).toBeNull();
    expect(sentOf(f, 'POST', '/api/v1/approvals/AP-2026-0031/withdraw')).toHaveLength(0);
  });
  it('[BH-model-058][BH-model-365][BH-model-366][BH-model-367] [회수] → 창 문구 · 사유 빔 비활성 → If-Match rev → 알림 · 다시 편집', async () => {
    const f = REVIEW();
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('회수'));
    fireEvent.click(btn()!);
    expect($('#mo-wd h3')!.textContent).toBe('확정 신청 회수 · AP-2026-0031');
    expect($('#wd-desc')!.textContent).toBe('AP-2026-0031 결재가 취소되고, 이 업무 영역의 잠금이 풀려 모든 접속자가 다시 편집할 수 있습니다.');
    expect($('#mo-wd label')!.textContent).toBe('회수 사유 *');
    expect($<HTMLButtonElement>('#wd-go')!.disabled).toBe(true);
    fireEvent.change($('#wd-why')!, { target: { value: '수정할 곳이 있음' } });
    await act(async () => {
      fireEvent.click($('#wd-go')!);
    });
    await settle();
    const s = sentOf(f, 'POST', '/api/v1/approvals/AP-2026-0031/withdraw');
    expect(s[0]!.headers.get('if-match')).toBe('2');
    expect(s[0]!.body).toEqual({ why: '수정할 곳이 있음' });
    await waitFor(() => expect(toastText()).toContain('AP-2026-0031 확정 신청을 회수했습니다 — 다시 편집할 수 있습니다'));
    expect($('#mo-wd')).toBeNull();
    await waitFor(() => expect(btn()?.textContent).toBe('확정 신청'));
  });
  it('[BH-model-368] 409 · 권한 바뀜 — 문구', async () => {
    const f = REVIEW();
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('회수'));
    f.queue.withdraw = [err(409, 'CONFLICT_STATE', 'x'), err(403, 'FORBIDDEN_STALE_PERMISSION', 'x')];
    for (const text of ['회수할 수 있는 신청이 아닙니다 — 상태가 바뀌었을 수 있습니다', formatMessage('error.permission.changed')]) {
      fireEvent.click(btn()!);
      fireEvent.change($('#wd-why')!, { target: { value: '사유' } });
      await act(async () => {
        fireEvent.click($('#wd-go')!);
      });
      await waitFor(() => expect(toastText()).toContain(text));
    }
  });
  it('[TP2603-01][BH-model-365] 회수 창은 연 시점의 대상(문서 · rev)을 쥐고, 영역을 바꾸면 닫힘', async () => {
    const f = REVIEW();
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('회수'));
    fireEvent.click(btn()!);
    expect($('#mo-wd h3')!.textContent).toBe('확정 신청 회수 · AP-2026-0031');
    fireEvent.click($('#go-area')!);
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA2}`));
    expect($('#mo-wd')).toBeNull();
    cleanup();
    // 연 뒤 문서가 다시 읽혀 rev가 바뀌어도 보낸 If-Match는 연 시점 rev(서버가 409로 막는다)
    const g = REVIEW();
    await open('tmod', g);
    await waitFor(() => expect(btn()?.textContent).toBe('회수'));
    fireEvent.click(btn()!);
    g.docs[0]!.doc.rev = 7;
    fireEvent.change($('#wd-why')!, { target: { value: '사유' } });
    await act(async () => {
      fireEvent.click($('#wd-go')!);
    });
    expect(sentOf(g, 'POST', '/api/v1/approvals/AP-2026-0031/withdraw')[0]!.headers.get('if-match')).toBe('2');
  });
  it('[TP2603-R1-01] ③ 회수 창을 닫고 다시 연 뒤 늦게 온 이전 회수 응답은 새 창을 닫지 않음 — 알림 없음', async () => {
    const f = REVIEW();
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('회수'));
    fireEvent.click(btn()!);
    let answer!: (r: { status: number; body?: unknown }) => void;
    f.queue.withdraw = [new Promise((r) => (answer = r))];
    fireEvent.change($('#wd-why')!, { target: { value: '사유' } });
    await act(async () => {
      fireEvent.click($('#wd-go')!);
    });
    fireEvent.click(screen.getByText('취소', { selector: '#mo-wd button' }));
    expect($('#mo-wd')).toBeNull();
    fireEvent.click(btn()!);
    expect($('#mo-wd')).not.toBeNull();
    await act(async () => answer({ status: 202, body: { ...f.docs[0]!.doc, step: 'withdrawn' } }));
    await settle();
    expect($('#mo-wd')).not.toBeNull();
    expect(toastText()).not.toContain('확정 신청을 회수했습니다');
  });
  it('[TP2603-R2-01] 회수 중 창을 닫아도 보낸 회수는 끊지 않음 — 응답 전에는 버전 목록 다시 읽기 없음, 응답 뒤 1번', async () => {
    const f = REVIEW();
    await open('tmod', f);
    await waitFor(() => expect(btn()?.textContent).toBe('회수'));
    fireEvent.click(btn()!);
    let answer!: (r: { status: number; body?: unknown }) => void;
    f.queue.withdraw = [new Promise((r) => (answer = r))];
    fireEvent.change($('#wd-why')!, { target: { value: '사유' } });
    await act(async () => {
      fireEvent.click($('#wd-go')!);
    });
    expect(sentOf(f, 'POST', '/api/v1/approvals/AP-2026-0031/withdraw')).toHaveLength(1);
    const listed = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`).length;
    fireEvent.click(screen.getByText('취소', { selector: '#mo-wd button' }));
    expect($('#mo-wd')).toBeNull();
    await settle();
    await settle();
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`)).toHaveLength(listed);
    await act(async () => answer({ status: 202, body: { ...f.docs[0]!.doc, step: 'withdrawn' } }));
    await settle();
    await waitFor(() => expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`)).toHaveLength(listed + 1));
    await settle();
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions`)).toHaveLength(listed + 1);
    expect(toastText()).not.toContain('확정 신청을 회수했습니다');
  });
  it('[BH-model-059] 검토 중 — 신청자가 아니면 숨김(결재선이라 사본은 봄)', async () => {
    const f = REVIEW();
    f.docs[0]!.doc.req = 'tmulti';
    await open('tmod', f);
    await waitFor(() => expect($('#ban-lock')?.textContent).toContain('검토 중 · AP-2026-0031'));
    expect(btn()).toBeNull();
  });
});

describe('확정본 · 제출 사본 보기(?snap=)', () => {
  it('[BH-model-006] 빈 값 · 없는 문서 · 모델 문서 아님 — ‘열 수 없음’ + 위험 띠 + [결재함], [확정 신청] 숨김', async () => {
    for (const [path, value] of [[`/model?area=${AREA}&snap=`, '(빈 값)'], [`/model?area=${AREA}&snap=REQ-0000`, 'REQ-0000']] as const) {
      const f = fakeVersions(meOf('tmod'));
      await open('tmod', f, { path });
      await waitFor(() => expect($('#ver')!.textContent).toBe('열 수 없음'));
      expect($('#ban-lock')!.className).toContain('danger');
      expect($('#ban-lock')!.textContent).toBe(`${value} — 이 업무 영역의 모델 확정 문서가 아니거나, 없거나 볼 수 없는 문서입니다. 작업본을 대신 보여 주지 않습니다.결재함`);
      expect($('#ban-lock a')!.getAttribute('href')).toBe('/approvals');
      expect(btn()).toBeNull();
      cleanup();
    }
    const f = fakeVersions(meOf('tmod'), {}, (url) => (url.includes('/approvals/REQ-2026-0016') ? { status: 200, body: modelDoc({ id: 'REQ-2026-0016', type: 'dict' }) } : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } }));
    await open('tmod', f, { path: `/model?area=${AREA}&snap=REQ-2026-0016` });
    await waitFor(() => expect($('#ver')!.textContent).toBe('열 수 없음'));
  });
  it('[BH-model-005] 다른 영역 문서 — 그 영역 주소로 바뀜', async () => {
    const f = fakeVersions(meOf('tmod'), { docs: [{ doc: modelDoc({ id: 'AP-2026-0040', area: AREA2 }), visible: true }] });
    await open('tmod', f, { path: `/model?area=${AREA}&snap=AP-2026-0040` });
    await waitFor(() => expect(loc()).toBe(`/model?area=${AREA2}&snap=AP-2026-0040`));
  });
  it('[BH-model-007][F-449][TP2603-03] 숨겨진 문서(결재 중 · 회수 — 404)와 없는 문서(404)는 같은 화면 — 존재를 드러내지 않음', async () => {
    const seen: Array<[string, string, string | null]> = [];
    for (const [id, step, visible] of [['AP-2026-0031', 'da', false], ['AP-2026-0032', 'withdrawn', false], ['AP-2026-0099', 'da', null]] as const) {
      const f = fakeVersions(meOf('tmod'), {
        docs: visible === null ? [] : [{ doc: modelDoc({ id, step }), visible }],
        snapshots: [{ snap: snapshot({ meta: meta({ ver: 4, id: 'bbbbbbbb-1f0e-4d9c-8b7a-000000000004' }), docId: id }) }],
      });
      await open('tmod', f, { path: `/model?area=${AREA}&snap=${id}` });
      await waitFor(() => expect($('#ver')!.textContent).toBe('열 수 없음'));
      seen.push([$('#ver')!.textContent!, $('#ban-lock')!.textContent!.replace(id, '<문서>'), $('#ban-lock a')?.getAttribute('href') ?? null]);
      expect($('#ban-lock')!.textContent).not.toContain('결재 중');
      expect(btn()).toBeNull();
      cleanup();
    }
    expect(new Set(seen.map((x) => JSON.stringify(x))).size).toBe(1);
    expect(seen[0]).toEqual(['열 수 없음', '<문서> — 이 업무 영역의 모델 확정 문서가 아니거나, 없거나 볼 수 없는 문서입니다. 작업본을 대신 보여 주지 않습니다.결재함', '/approvals']);
  });
  it('[TP2603-R1-03][F-449] 문서는 200인데 사본이 404여도 같은 ‘열 수 없음’', async () => {
    const f = fakeVersions(meOf('tmod'), { docs: [{ doc: modelDoc({ id: 'AP-2026-0012', step: 'done' }), visible: true }] });
    f.queue.snapshot = [err(404, 'NOT_FOUND', 'x')];
    await open('tmod', f, { path: `/model?area=${AREA}&snap=AP-2026-0012` });
    await waitFor(() => expect($('#ver')!.textContent).toBe('열 수 없음'));
    expect($('#ban-lock')!.textContent).toBe('AP-2026-0012 — 이 업무 영역의 모델 확정 문서가 아니거나, 없거나 볼 수 없는 문서입니다. 작업본을 대신 보여 주지 않습니다.결재함');
    expect(btn()).toBeNull();
  });
  it('[F-449][BH-model-124][TP2603-03] 문서 링크(docId)가 없는 확정본도 model.view면 열람 — 사본을 읽고 문서 링크만 숨김', async () => {
    const f = fakeVersions(meOf('taud'), {
      versions: [ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: null })],
      snapshots: [{ snap: snapshot({ meta: meta({ ver: 3 }), kind: 'confirmed', docId: null }) }],
    });
    await open('taud', f);
    await waitFor(() => expect($('#ver')!.textContent).toBe('확정 v3'));
    expect($('#ban-lock')!.textContent).toBe('v3 확정본 — 확정된 모델은 고칠 수 없습니다. 이어서 작업하려면 다음 작업 버전을 여세요.');
    expect($('#ban-lock a')).toBeNull();
    const s = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions/3/snapshot`);
    expect(s).toHaveLength(1);
    // 검토 중 영역을 남이 열 때 마지막 확정본(문서 링크 없음)도 같은 규칙으로 열린다
    cleanup();
    const g = fakeVersions(meOf('taud'), {
      versions: [ver({ ver: 4, state: 'review', docId: null, snapshot: null }), ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: null })],
      snapshots: [{ snap: snapshot({ meta: meta({ ver: 3 }), kind: 'confirmed', docId: null }) }],
    });
    await open('taud', g);
    await waitFor(() => expect($('#ver')!.textContent).toBe('v3 확정본'));
  });
  it('[BH-model-004][BH-model-063] 이전 확정본 사본 — 배지 · 띠(작업 버전 다름) · [v4 작업 버전 열기] · 본문은 사본', async () => {
    const f = fakeVersions(meOf('tmod'), { docs: [{ doc: modelDoc({ id: 'AP-2026-0012', step: 'done' }), visible: true }] });
    await open('tmod', f, { path: `/model?area=${AREA}&snap=AP-2026-0012` });
    await waitFor(() => expect($('#ver')!.textContent).toBe('v3 확정본'));
    expect($('#ban-lock')!.textContent).toBe('AP-2026-0012 · v3 확정본 — 신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다. 지금 작업 버전은 v4입니다.결재 보기');
    expect($('#ban-lock a')!.getAttribute('href')).toBe('/approvals?doc=AP-2026-0012');
    expect(btn()!.textContent).toBe('v4 작업 버전 열기');
    expect(btn()!.getAttribute('href')).toBe(`/model?area=${AREA}`);
    const q = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions/3/snapshot`);
    expect(new URL(q[0]!.url, 'http://x').searchParams.get('snapshotId')).toBe(meta({ ver: 3 }).id);
  });
  it('[BH-model-007][D-063][T-P2-604f] 승인된 확정본 — 결재 문서를 못 봐도(approvalsGet 404) 모델 조회 범위로 사본을 열고 결재 링크만 숨김', async () => {
    const f = fakeVersions(meOf('taud'), { docs: [{ doc: modelDoc({ id: 'AP-2026-0012', step: 'done' }), visible: false }] });
    await open('taud', f, { path: `/model?area=${AREA}&snap=AP-2026-0012` });
    await waitFor(() => expect($('#ver')!.textContent).toBe('v3 확정본'));
    expect($('#ban-lock')!.textContent).toBe('AP-2026-0012 · v3 확정본 — 신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다. 지금 작업 버전은 v4입니다.');
    expect($('#ban-lock a')).toBeNull();
    const q = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions/3/snapshot`);
    expect(new URL(q[0]!.url, 'http://x').searchParams.get('snapshotId')).toBe(meta({ ver: 3 }).id);
    // 지금 버전이 확정본(snap 없음)이어도 결재 문서를 못 보면 ‘결재 이력’ 링크를 숨긴다
    cleanup();
    const g = fakeVersions(meOf('taud'), { versions: [ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: 'AP-2026-0012' })], docs: [{ doc: modelDoc({ id: 'AP-2026-0012', step: 'done' }), visible: false }] });
    await open('taud', g);
    await waitFor(() => expect($('#ver')!.textContent).toBe('확정 v3'));
    await waitFor(() => expect($('#ban-lock')!.textContent).toBe('v3 확정본 · AP-2026-0012 — 확정된 모델은 고칠 수 없습니다. 이어서 작업하려면 다음 작업 버전을 여세요.'));
    expect($('#ban-lock a')).toBeNull();
  });
  it('[BH-model-007][D-061][T-P2-604f] 결재 중 문서(목록에 확정 버전으로 이어지지 않음)는 approvalsGet 404면 그대로 ‘열 수 없음’ — 사본을 읽지 않음', async () => {
    const f = fakeVersions(meOf('taud'), {
      versions: [ver({ ver: 4, state: 'review', docId: null, snapshot: null }), ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: 'AP-2026-0012' })],
      docs: [{ doc: modelDoc({ id: 'AP-2026-0031', step: 'da' }), visible: false }],
    });
    await open('taud', f, { path: `/model?area=${AREA}&snap=AP-2026-0031` });
    await waitFor(() => expect($('#ver')!.textContent).toBe('열 수 없음'));
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions/4/snapshot`)).toHaveLength(0);
  });
  it('[BH-model-008][BH-model-499] 검토 중 영역을 신청자 · 결재선이 아닌 사람이 열기 — 마지막 확정본 / 없으면 열람 제한', async () => {
    let f = fakeVersions(meOf('tmulti'), { versions: [ver({ ver: 4, state: 'review', docId: null, snapshot: null }), ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: 'AP-2026-0012' })] });
    await open('tmulti', f);
    await waitFor(() => expect($('#ver')!.textContent).toBe('v3 확정본'));
    expect($('#ban-lock')!.textContent).toBe('v4는 결재 중이라 신청자와 결재 담당자만 볼 수 있습니다. 마지막 확정본 v3을 조회 전용으로 보여 줍니다.');
    expect(sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions/3/snapshot`)).toHaveLength(1);
    expect(btn()).toBeNull();
    cleanup();
    f = fakeVersions(meOf('tmulti'), { versions: [ver({ ver: 1, state: 'review', docId: null, snapshot: null })], latestConfirmed: null, snapshots: [] });
    await open('tmulti', f);
    await waitFor(() => expect($('#ver')!.textContent).toBe('열람 제한'));
  });
  it('[BH-model-124][BH-model-060][BH-model-045][F-449] 확정본 — 띠 · [v4 작업 시작](흐리지 않음 — 누르기는 model-confirm-next) · ⋯ ‘v3 확정본 보기’', async () => {
    const f = fakeVersions(meOf('tmod'), { versions: [ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: 'AP-2026-0012' })], docs: [{ doc: modelDoc({ id: 'AP-2026-0012', step: 'done' }), visible: true }] });
    await open('tmod', f);
    await waitFor(() => expect($('#ver')!.textContent).toBe('확정 v3'));
    expect($('#ban-lock')!.textContent).toBe('v3 확정본 · AP-2026-0012 — 확정된 모델은 고칠 수 없습니다. 이어서 작업하려면 다음 작업 버전을 여세요.결재 이력');
    expect(btn()!.textContent).toBe('v4 작업 시작');
    expect(btn()!.getAttribute('aria-disabled')).toBeNull();
    cleanup();
    const g = fakeVersions(meOf('tmod'));
    await open('tmod', g);
    await waitFor(() => expect($('#moremenu a')).not.toBeNull());
    expect($('#moremenu a')!.textContent).toBe('v3 확정본 보기');
    expect($('#moremenu a')!.getAttribute('href')).toBe(`/model?area=${AREA}&snap=AP-2026-0012`);
    cleanup();
    const h = fakeVersions(meOf('tmod'), { versions: [ver({ ver: 4 }), ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3 }), docId: null })] });
    await open('tmod', h);
    expect($('#moremenu a')).toBeNull();
  });
});
