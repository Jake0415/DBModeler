// @vitest-environment jsdom
// 검수 기준 화면(SC-43 · T-P3-304) — 가짜 서버로 보기 · 고치기 · 저장 · 제안 · 주소 · 실패를 본다. 실제 서버 확인은 e2e/behaviors/rules.spec.ts(302 병합 뒤).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { IMPACT_POLL } from '../../src/pages/rules/policyPort';
import { renderApp } from '../render';
import { meOf } from '../fixtures';
import { bodyWith, impactResult, pol, prop, rulesServer } from './server';

configure({ asyncUtilTimeout: 4000 });
beforeEach(() => {
  IMPACT_POLL.ms = 5;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const $ = <E extends HTMLElement = HTMLInputElement>(s: string) => document.querySelector<E>(s)!;
const text = (s: string) => $(s)?.textContent ?? '';
const click = (s: string) => fireEvent.click($(s));
const type = (s: string, value: string) => fireEvent.change($(s), { target: { value } });
const toast = (t: string | RegExp) => waitFor(() => expect(text('#toasts')).toMatch(t));
const loc = () => screen.getByTestId('location').textContent;
async function open(o: { who?: string; q?: string; server?: Parameters<typeof rulesServer>[1] } = {}) {
  const s = rulesServer(meOf(o.who ?? 'tda'), o.server);
  const view = renderApp(`/rules${o.q ?? ''}`, s.responder);
  await waitFor(() => expect($('#pol-head')).toBeTruthy());
  return { ...s, view };
}
/** 단어 약어 최대 길이를 고친다 */
const editMax = (v: string) => {
  if (!$('#ex-word-abbr')) click('[data-tog="word-abbr"]');
  type('#mx-word-abbr', v);
};
const toDialog = async () => {
  click('#r-save');
  await waitFor(() => expect($('#rc-ok')).toBeTruthy());
};
const ready = () => waitFor(() => expect($<HTMLButtonElement>('#rc-ok').disabled).toBe(false));

describe('보기', () => {
  it('머리 · 현재 기준 · 규칙 표 — DA', async () => {
    await open({ server: { policies: [pol(3), pol(4, bodyWith((b) => (b.fields.word.abbr.max = 8)))] } });
    expect(text('#r-ver')).toBe('v4');
    expect(text('#r-who')).toMatch(/^적용 2026-12-01 \d\d:\d\d · 이데이터$/);
    expect(text('#pol-head')).toContain('공통표준 기본값 대비 1건 변경');
    expect($('#r-ro')).toBeNull();
    const row = text('#row-word-abbr');
    for (const t of ['단어 영문약어명', '필수', '8자', '영문 대문자 · 숫자', '숫자로 시작 금지', '차단']) expect(row).toContain(t);
    expect(text('#row-word-name')).toContain('제한 없음');
    expect(text('#t-model')).toContain('테이블명(물리)');
    expect($('#r-bar')).toBeNull();
  });
  it('모델러 — 조회 전용 배너 · 흐린 입력 · [제안]', async () => {
    await open({ who: 'tmod' });
    expect(text('#r-ro')).toBe('조회 전용 — 검수 기준은 DA · Admin만 수정할 수 있습니다. 변경이 필요하면 해당 규칙의 [제안]으로 요청하세요.');
    expect($('#t-def')).toBeNull();
    expect($('[data-tog]')).toBeNull();
    expect($('[data-prop="word-abbr"]')).toBeTruthy();
    for (const s of ['[data-mi="defEmpty"]', '#mi-len', '[data-nsep]', '[data-nlvl]', '#sw-0']) expect($(s).disabled, s).toBe(true);
    expect(text('#sfx-tools')).toContain('기본 → M · 내역 → D');
    expect(text('#props')).toBe('보낸 제안이 없습니다. 변경이 필요한 규칙의 [제안]을 누르세요.');
  });
  it('탭 · 기본값과 다른 항목만 · 변경 점', async () => {
    await open();
    click('[data-rk="term"]');
    expect($('#row-term-abbr')).toBeTruthy();
    expect($('#row-word-abbr')).toBeNull();
    click('#t-diff');
    expect($('#t-diff').getAttribute('aria-pressed')).toBe('true');
    expect(text('#t-dict')).toContain('변경된 항목이 없습니다.');
    click('#t-diff');
    click('[data-rk="word"]');
    editMax('8');
    expect($('[data-rk="word"] .tabdot').getAttribute('aria-label')).toBe('변경 있음');
    expect(text('#row-word-abbr')).toContain('변경');
    click('#t-diff');
    expect($('#row-word-abbr')).toBeTruthy();
    expect($('#row-word-name')).toBeNull();
  });
  it('변경 이력 — 상세 · 현재 · 이 버전 보기 · 더 보기', async () => {
    const two = bodyWith((b) => {
      b.fields.word.abbr.max = 8;
      b.naming.composeLvl = 'warn';
    });
    const { st } = await open({ server: { policies: [pol(3), pol(4, two), pol(5, bodyWith((b) => (b.fields.word.abbr.max = 8)))] } });
    st.pageSize = 2;
    await waitFor(() => expect(text('#pol-hist')).toContain('기본 검수 기준'));
    expect(text('#pol-hist')).toContain('현재');
    expect($('#pol-hist details')!.textContent).toContain('용어 약어 조합 일치: 차단 → 경고');
    expect($<HTMLAnchorElement>('#pol-hist a[href="/rules?v=4"]')).toBeTruthy();
    cleanup();
    const s2 = rulesServer(meOf('tda'), { policies: [pol(3), pol(4, two), pol(5)] });
    s2.st.pageSize = 1;
    renderApp('/rules', s2.responder);
    fireEvent.click(await screen.findByText('이전 버전 더 보기'));
    await waitFor(() => expect(text('#pol-hist')).toContain('v4'));
  });
  it('읽기 실패 — 다시 시도, 401은 로그인으로', async () => {
    const s = rulesServer(meOf('tda'));
    s.st.next.get.push({ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } });
    renderApp('/rules', s.responder);
    fireEvent.click(await screen.findByText('다시 시도'));
    await waitFor(() => expect(text('#r-ver')).toBe('v3'));
    cleanup();
    const t = rulesServer(meOf('tda'));
    t.st.next.get.push({ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } });
    renderApp('/rules', t.responder);
    await waitFor(() => expect(loc()).toMatch(/^\/login/));
  });
});

describe('규칙 편집기', () => {
  it('[수정] · [닫기] · Esc — 포커스', async () => {
    await open();
    click('[data-tog="word-abbr"]');
    expect($('#ex-word-abbr')).toBeTruthy();
    await waitFor(() => expect($('#ex-word-abbr').contains(document.activeElement)).toBe(true));
    expect(text('[data-tog="word-abbr"]')).toBe('닫기');
    fireEvent.keyDown($('#mx-word-abbr'), { key: 'Escape' });
    expect($('#ex-word-abbr')).toBeNull();
    await waitFor(() => expect((document.activeElement as HTMLElement).dataset.tog).toBe('word-abbr'));
  });
  it('허용 문자 · 제한 없음', async () => {
    await open();
    click('[data-tog="word-abbr"]');
    click('[data-ch="lower"]');
    expect(text('#row-word-abbr')).toContain('영문 대문자 · 영문 소문자 · 숫자');
    click('#ex-word-abbr [data-chnull]');
    expect($('[data-ch="lower"]').disabled).toBe(true);
    expect(text('#row-word-abbr')).toContain('제한 없음');
    click('#ex-word-abbr [data-chnull]');
    expect($('[data-ch="space"]').checked).toBe(false);
    expect(text('#ex-word-abbr')).toContain('한자 등 그 밖의 문자는 ‘제한 없음’일 때만 허용됩니다.');
  });
  it('특수문자 — 모드 · 칩 · 직접 입력', async () => {
    await open();
    click('[data-tog="word-abbr"]');
    expect(text('#sp-res-word-abbr')).toBe('특수문자를 허용하지 않습니다.');
    expect($('#ex-word-abbr [data-sym="-"]').disabled).toBe(true);
    click('#ex-word-abbr [data-spm][value="pick"]');
    expect(text('#sp-res-word-abbr')).toBe('선택한 문자가 없습니다.');
    click('#ex-word-abbr [data-sym="-"]');
    expect(text('#sp-res-word-abbr')).toBe('허용: -');
    expect($('#ex-word-abbr [data-sym="-"]').getAttribute('aria-pressed')).toBe('true');
    type('#sy-word-abbr', '＃a');
    fireEvent.keyDown($('#sy-word-abbr'), { key: 'Enter' });
    await toast('특수문자 #를 추가했습니다 · 전각 문자를 반각으로 바꿨습니다 · 문자 · 숫자(a)는 제외했습니다 — 허용 문자에서 선택하세요');
    click('#ex-word-abbr [data-sym="#"]');
    expect($('#ex-word-abbr [data-sym="#"]')).toBeNull();
    click('#ex-word-abbr [data-syadd]');
    await toast('추가할 특수문자가 없습니다');
    expect(document.activeElement!.id).toBe('sy-word-abbr');
    click('#ex-word-abbr [data-spm][value="all"]');
    expect(text('#sp-res-word-abbr')).toBe('모든 특수문자를 허용합니다. 공백은 허용 문자에서 정합니다.');
  });
  it('최대 길이 — 범위 밖은 반영하지 않는다 · 제한 없음 · 기타 조건 · 위반 시', async () => {
    await open();
    editMax('0');
    expect($('#mx-word-abbr').getAttribute('aria-invalid')).toBe('true');
    expect(text('#row-word-abbr')).toContain('6자');
    editMax('9');
    expect($('#mx-word-abbr').getAttribute('aria-invalid')).toBeNull();
    expect(text('#row-word-abbr')).toContain('9자');
    click('#ex-word-abbr [data-maxnull]');
    expect($('#mx-word-abbr').disabled).toBe(true);
    click('#ex-word-abbr [data-maxnull]');
    expect(text('#row-word-abbr')).toContain('6자');
    click('#ex-word-abbr [data-x="noReserved"]');
    expect(text('#row-word-abbr')).toContain('예약어 금지');
    click('#ex-word-abbr [data-lvl="off"]');
    expect($('#ex-word-abbr fieldset').className).toContain('off');
    expect(text('#row-word-abbr')).toContain('미적용');
    expect(text('#pol-head')).toContain('미적용 규칙 1개');
  });
  it('값 검사 — 현재 기준 · 변경 후', async () => {
    await open();
    click('[data-tog="word-abbr"]');
    type('#try-word-abbr', 'QLTRVWX');
    expect(text('#tryo-word-abbr')).toMatch(/현재 기준\(v3\)차단 · .*변경 후차단/);
    editMax('8');
    expect(text('#tryo-word-abbr')).toMatch(/현재 기준\(v3\)차단 · .*변경 후통과$/);
    click('#ex-word-abbr [data-ex="CUST-NO"]');
    expect($('#try-word-abbr').value).toBe('CUST-NO');
  });
});

describe('모델 · 명명 규칙', () => {
  it('분류어 — 고치기 · 추가 · 삭제, 예시', async () => {
    await open();
    type('#sa-0', 'b');
    expect($('#sa-0').value).toBe('B');
    expect(text('#sfx-tools')).toContain('DLVRBL_B');
    click('#s-add');
    await waitFor(() => expect(document.activeElement!.id).toBe('sw-5'));
    click('[data-sdel="5"]');
    expect($('#sw-5')).toBeNull();
    click('[data-sdel="0"]');
    expect(text('#n-prev')).toContain('‘기본’ 분류어가 없습니다');
  });
  it('구분자 · 수준 · 소수점 · DBMS와 미리보기', async () => {
    await open();
    expect(text('#naming')).toContain('물리명에는 사용할 수 없습니다(DB 따옴표 필요)');
    expect(text('#naming')).toContain('모델 물리명은 시스템 설정의 대상 DBMS를 우선합니다.');
    click('[data-nsep][value=""]');
    expect($('#n-prev s').textContent).toBe('RISK_RSPNS_CMPTN_YMD');
    expect(text('#n-prev')).toContain('RISKRSPNSCMPTNYMD');
    click('[data-nsc][value="_"]');
    expect(text('#n-prev')).toContain('금액N18_2');
    click('[data-nsc][value=","]'); // ‘_’는 도메인명 허용 기호와 어긋나 충돌(F-1186 — 아래 ‘설정 충돌’)
    click('[data-ndb][value="postgresql"]');
    for (const k of ['composeLvl', 'endsWithFormatWordLvl', 'splitSuspectLvl', 'entitySuffixLvl']) {
      click(`[data-nlvl="${k}"][data-v="off"]`);
      expect($(`[data-nlvl="${k}"][data-v="off"]`).getAttribute('aria-checked')).toBe('true');
    }
    expect(text('#r-bar-t')).toContain('6건 변경');
    click('[data-rk="term"]');
    click('[data-tog="term-abbr"]');
    click('#ex-term-abbr [data-ch="lower"]');
    expect(text('#n-prev')).toContain('CUSTNO');
  });
  it('모델 입력 규칙 — 예시 · 범위 밖 · 끔', async () => {
    await open();
    const mi = text('#mi');
    for (const t of ['막음 · 비어 있음', '경고 · 이름과 같음', '경고 · 5자 미만', '통과']) expect(mi).toContain(t);
    type('#mi-len', '101');
    expect($('#mi-len').getAttribute('aria-invalid')).toBe('true');
    expect($('#r-bar')).toBeNull();
    type('#mi-len', '3');
    expect(text('#mi')).not.toContain('자 미만');
    expect(text('#r-bar-t')).toBe('1건 변경 — 저장하면 검수 기준 v4로 올라갑니다');
    click('[data-mi="defEmpty"][data-v="warn"]');
    expect(text('#mi')).toContain('경고 · 비어 있음');
    click('[data-mi="defShort"][data-v="off"]');
    expect($('#mi-len').disabled).toBe(true);
  });
});

describe('설정 충돌 · 저장 막대', () => {
  it('충돌이 있으면 저장을 막고 [해당 규칙 수정]으로 연다', async () => {
    await open();
    click('[data-nsep][value="-"]');
    expect(text('#conf')).toContain('설정 충돌 — 해결해야 저장할 수 있습니다');
    expect(text('#r-bar-t')).toMatch(/^설정 충돌 1건 — 해결해야 저장할 수 있습니다 충돌 보기$/);
    expect($('#r-save').getAttribute('aria-disabled')).toBe('true');
    click('#r-save');
    expect($('#rc-ok')).toBeNull();
    click('[data-fix="term-abbr"]');
    await waitFor(() => expect($('#row-term-abbr').className).toContain('hl'));
    expect($('#ex-term-abbr')).toBeTruthy();
    expect(text('#row-term-abbr')).toContain('충돌');
  });
  it('소수점 기호를 _ 로 바꾸면 도메인명이 막는다고 알리고 저장을 막는다 — [해당 규칙 수정]에서 _ 를 허용하면 풀린다(F-1186)', async () => {
    await open();
    click('[data-nsc][value="_"]');
    expect(text('#conf')).toContain('도메인 소수점 구분자 ‘_’를 도메인명이 허용하지 않습니다 — 소수점이 있는 도메인이 모두 차단됩니다');
    expect($('#r-save').getAttribute('aria-disabled')).toBe('true');
    click('#r-save');
    expect($('#rc-ok')).toBeNull();
    click('[data-fix="domain-name"]');
    await waitFor(() => expect($('#ex-domain-name')).toBeTruthy());
    expect(text('#row-domain-name')).toContain('충돌');
    // 그 규칙에서 _ 를 허용하면 충돌이 사라지고 저장할 수 있다
    const under = $<HTMLButtonElement>('#ex-domain-name [data-sym="_"]');
    expect([under.disabled, under.getAttribute('aria-pressed')]).toEqual([false, 'false']);
    fireEvent.click(under);
    expect($('#ex-domain-name [data-sym="_"]').getAttribute('aria-pressed')).toBe('true');
    expect($('#conf')).toBeNull();
    expect(text('#row-domain-name')).not.toContain('충돌');
    expect($('#r-save').getAttribute('aria-disabled')).not.toBe('true');
    await toDialog();
    await ready();
  });
  it('되돌리기 · 기본값 복원', async () => {
    await open({ server: { policies: [pol(3), pol(4, bodyWith((b) => (b.fields.word.abbr.max = 8)))] } });
    editMax('9');
    click('#r-reset');
    await toast('마지막 저장값으로 되돌렸습니다');
    expect($('#ex-word-abbr')).toBeNull();
    expect(text('#row-word-abbr')).toContain('8자');
    click('#t-def');
    await toast('공통표준 기본값을 불러왔습니다 — 저장해야 적용됩니다');
    expect(text('#row-word-abbr')).toContain('6자');
    expect(text('#r-bar-t')).toContain('저장하면 검수 기준 v5로');
  });
  it('최대 길이 · 분류어가 잘못이면 저장하지 않는다', async () => {
    await open();
    editMax('8');
    editMax('5000');
    click('#r-save');
    await toast('저장하지 않았습니다. 최대 길이는 1~4000 사이의 정수입니다');
    expect(document.activeElement!.id).toBe('mx-word-abbr');
    click('#r-reset');
    click('#s-add');
    expect($('#r-bar')).toBeNull();
    type('#sw-5', '집계');
    click('#r-save');
    await toast('저장하지 않았습니다. 분류어와 테이블 접미어를 모두 입력하고 같은 분류어는 한 번만 쓰세요');
  });
  it('나가기 확인 — 고친 것이 있을 때만', async () => {
    const { view } = await open();
    editMax('8');
    const ev = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    view.go('/dict-history');
    const dlg = await screen.findByRole('dialog');
    expect(dlg.textContent).toContain('1건');
    fireEvent.click(within(dlg).getByText('취소'));
    expect(loc()).toBe('/rules');
    view.go('/dict-history');
    fireEvent.click(within(await screen.findByRole('dialog')).getByText('버리고 이동'));
    await waitFor(() => expect(loc()).toBe('/dict-history'));
  });
});

describe('저장', () => {
  it('영향 확인 → 저장 — 같은 본문 · 영향 id · If-Match', async () => {
    const { st } = await open();
    st.polls = 2;
    st.result = impactResult({
      dict: { block: 4, warn: 2, pass: 1, exempt: 3, examples: [{ kind: 'word', id: 'W1', name: '고객', abbr: 'CSTMER' }] },
      separator: { terms: 9, clashes: 2, examples: [{ abbr: 'AB', a: '가', b: '나' }] },
      openItems: 5, attrs: { block: 6, examples: ['T.C'] }, batches: 7, modelInput: { block: 8, warn: 1, ease: 2, examples: ['고객.이름'] },
    });
    editMax('8');
    click('[data-mi="defEmpty"][data-v="warn"]');
    await toDialog();
    const dlg = screen.getByRole('dialog');
    expect(dlg.textContent).toContain('검수 기준 v4 저장');
    expect(dlg.textContent).toContain('① 확인 필요');
    expect(dlg.textContent).toContain('② 변경 규칙 2건');
    expect(dlg.textContent).toContain('모델 입력 · 정의 비어 있음: 막음 → 경고');
    expect($<HTMLButtonElement>('#rc-ok').disabled).toBe(true);
    await ready();
    const t = dlg.textContent!;
    for (const x of ['사전 항목 신규 차단 4건 (예: 고객 CSTMER) · 신규 경고 2건 · 신규 통과 1건', '기존 용어 약어 9건이 재검사 대상', '이름이 중복되는 용어 2쌍 (예: AB = 가 · 나)', '진행 중 신청 항목 신규 차단 5건', '모델 속성 신규 미준수 6개 (예: T.C)', '재검증 대상 엑셀 묶음 7개', '신규 막음 8개 (예: 고객.이름) · 신규 경고 1개 · 완화(막음 → 경고 · 통과) 2개', '공통표준 항목 3건은 기관 기준 예외', '④ 적용 방식'])
      expect(t).toContain(x);
    click('#rc-ok');
    await toast('검수 기준 v4로 저장했습니다 — 다음 신청 · 검사부터 적용합니다 · 감사 로그에 남았습니다');
    expect(st.saves).toHaveLength(1);
    expect(st.saves[0]!.ifMatch).toBe('3');
    expect(st.saves[0]!.body).toMatchObject({ impactId: '11111111-1111-4111-8111-111111111111', ack: false });
    expect(st.saves[0]!.body.body).toEqual(st.impacts[0]!.body);
    expect(st.impacts[0]!.key).toBeTruthy();
    await waitFor(() => expect(text('#r-ver')).toBe('v4'));
    expect($('#r-bar')).toBeNull();
    await waitFor(() => expect(text('#pol-hist')).toContain('외 1곳'));
  });
  it('확인 표시가 필요하면 켜야 저장할 수 있다 · 취소하면 포커스가 돌아온다', async () => {
    const { st } = await open();
    st.needsAck = true;
    editMax('8');
    $('#r-save').focus();
    await toDialog();
    await waitFor(() => expect($('#rc-ack')).toBeTruthy());
    expect($<HTMLButtonElement>('#rc-ok').disabled).toBe(true);
    click('#rc-ack');
    expect($<HTMLButtonElement>('#rc-ok').disabled).toBe(false);
    click('#rc-no');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement!.id).toBe('r-save');
    await toDialog();
    await waitFor(() => expect($('#rc-ack')).toBeTruthy());
    click('#rc-ack');
    click('#rc-ok');
    await waitFor(() => expect(st.saves[0]?.body.ack).toBe(true));
  });
  it('영향 확인 실패 — 작업 실패 · 네트워크, 다시 시도', async () => {
    const { st } = await open();
    editMax('8');
    st.next.read.push({ status: 404, body: { code: 'NOT_FOUND', message: 'x' } });
    await toDialog();
    const again = await screen.findByText('다시 시도');
    expect($<HTMLButtonElement>('#rc-ok').disabled).toBe(true);
    st.next.impact.push('network');
    fireEvent.click(again);
    await waitFor(() => expect(st.impacts).toHaveLength(2));
    fireEvent.click(await screen.findByText('다시 시도'));
    await ready();
    expect(st.impacts).toHaveLength(3);
    // 결과를 모르는 요청은 같은 멱등 키로
    expect(st.impacts[2]!.key).toBe(st.impacts[1]!.key);
  });
  it('[F-1165] 영향 확인 [다시 시도] 사이에 다른 사람이 기준을 저장하면 — 영향 결과의 기준 판(baseVer)으로 알아채 저장 창을 닫고 바뀐 기준을 알린다', async () => {
    const { st } = await open();
    editMax('8');
    st.next.impact.push('network');
    await toDialog();
    const again = await screen.findByText('다시 시도');
    st.policies.push(pol(4, bodyWith((x) => {
      x.naming.composeLvl = 'warn';
    }), '김관리'));
    fireEvent.click(again);
    await waitFor(() => expect($('#r-stale')).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(text('#r-stale')).toContain('v4');
    expect(st.saves).toHaveLength(0);
    expect($('#mx-word-abbr').value).toBe('8');
  });
  it('[F-1165 · TP6G6B4-01] v3 영향 작업의 202 응답만 잃고 다른 사람이 v4를 저장 — [다시 시도]에 서버가 같은 키의 v3 응답을 재생해도 저장 버튼을 켜지 않고 바뀐 기준을 알린다', async () => {
    const { st } = await open();
    editMax('8');
    st.next.impact.push('network');
    await toDialog();
    const again = await screen.findByText('다시 시도');
    st.policies.push(pol(4, bodyWith((x) => {
      x.naming.composeLvl = 'warn';
    }), '김관리'));
    // 같은 키 — 서버는 처음 만든 v3 작업의 응답(끝난 결과)을 그대로 돌려준다
    const replay = { id: 'imp-1', baseVer: 3, state: 'done', createdAt: '2026-12-01T00:00:00Z', doneAt: '2026-12-01T00:00:01Z', changes: [], conflicts: [], needsAck: false, result: impactResult(), errorCode: null };
    st.next.impact.push({ status: 202, body: replay });
    let enabled = false;
    const seen = new MutationObserver(() => {
      const ok = document.querySelector<HTMLButtonElement>('#rc-ok');
      if (ok && !ok.disabled) enabled = true;
    });
    seen.observe(document.body, { subtree: true, attributes: true, childList: true });
    fireEvent.click(again);
    await waitFor(() => expect($('#r-stale')).toBeTruthy());
    seen.disconnect();
    expect(enabled).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(text('#r-stale')).toContain('v4');
    expect(st.saves).toHaveLength(0);
    expect($('#mx-word-abbr').value).toBe('8');
  });
  it('[F-1165 · TP6G6B4-01] [다시 시도] 때 기준이 그대로면 — 같은 멱등 키로 이어 간다', async () => {
    const { st } = await open();
    editMax('8');
    st.next.impact.push('network');
    await toDialog();
    fireEvent.click(await screen.findByText('다시 시도'));
    await ready();
    expect(st.impacts).toHaveLength(2);
    expect(st.impacts[1]!.key).toBe(st.impacts[0]!.key);
  });
  it('영향 확인 — 앞 요청을 처리 중(409)이면 거절로 보지 않고 같은 키로 이어 간다', async () => {
    const { st } = await open();
    editMax('8');
    st.next.impact.push({ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '처리 중', detail: { reason: 'idempotency_in_progress' } } }, { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '처리 중', detail: { reason: 'idempotency_in_progress' } } });
    await toDialog();
    await ready();
    expect(st.impacts).toHaveLength(3);
    expect(new Set(st.impacts.map((x) => x.key)).size).toBe(1);
    expect(st.impacts[2]!.body).toEqual(st.impacts[0]!.body);
  });
  it('영향 확인 — 결과를 모른 채 창을 닫았다 다시 열어도 같은 본문이면 같은 키', async () => {
    const { st } = await open();
    editMax('8');
    st.next.impact.push('network');
    await toDialog();
    await screen.findByText('다시 시도');
    click('#rc-no');
    await toDialog();
    await ready();
    expect(st.impacts[1]!.key).toBe(st.impacts[0]!.key);
  });
  it('그사이 다른 사람이 저장(409) — 고치던 값을 지우지 않고 알린 뒤 이어 간다', async () => {
    const b = await open();
    editMax('8');
    await toDialog();
    await ready();
    b.st.next.save.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요', detail: { ver: 4 } } });
    b.st.policies.push(pol(4, bodyWith((x) => {
      x.fields.word.abbr.max = 7;
      x.naming.composeLvl = 'warn';
    }), '김관리'));
    click('#rc-ok');
    await waitFor(() => expect($('#r-stale')).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(text('#r-stale')).toContain('v4');
    expect(text('#r-stale')).toContain('김관리');
    expect(text('#r-stale')).toContain('용어 약어 조합 일치: 차단 → 경고');
    expect(text('#r-stale')).toContain('둘 다 바꾼 규칙: 단어 · 단어 영문약어명');
    expect($('#mx-word-abbr').value).toBe('8');
    click('#r-save');
    expect(screen.queryByRole('dialog')).toBeNull();
    click('#r-rebase');
    await waitFor(() => expect($('#r-stale')).toBeNull());
    expect(text('#r-ver')).toBe('v4');
    expect(text('#row-word-abbr')).toContain('8자');
    expect($('[data-nlvl="composeLvl"][data-v="warn"]').getAttribute('aria-checked')).toBe('true');
    await toast('둘 다 바꾼 규칙은 내 값으로 남겼습니다 — 단어 · 단어 영문약어명');
    await toDialog();
    await ready();
    click('#rc-ok');
    await waitFor(() => expect(b.st.saves.at(-1)!.ifMatch).toBe('4'));
  });
  it('바뀐 기준 보기 — 내 변경을 버린다', async () => {
    const { st } = await open();
    editMax('8');
    await toDialog();
    await ready();
    st.next.save.push({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: 'm', detail: { ver: 4 } } });
    st.policies.push(pol(4, bodyWith((x) => (x.fields.word.abbr.max = 7))));
    click('#rc-ok');
    await waitFor(() => expect($('#r-drop')).toBeTruthy());
    click('#r-drop');
    await waitFor(() => expect(text('#row-word-abbr')).toContain('7자'));
    expect($('#r-bar')).toBeNull();
  });
  it('저장 거절 — 충돌 · 영향 다시 · 확인 필요 · 권한', async () => {
    const conflict = (reason: string, extra = {}) => ({ status: 409, body: { code: 'CONFLICT_STATE', message: `사유 ${reason}`, detail: { reason, ...extra } } });
    const { st } = await open();
    editMax('8');
    await toDialog();
    await ready();
    st.next.save.push(conflict('impact'));
    click('#rc-ok');
    await waitFor(() => expect(st.impacts).toHaveLength(2));
    await ready();
    st.next.save.push(conflict('ack'));
    click('#rc-ok');
    await waitFor(() => expect($('#rc-ack')).toBeTruthy());
    click('#rc-ack');
    st.next.save.push(conflict('conflicts', { conflicts: [{ lvl: 'block', msg: '서버가 찾은 충돌', k: 'term', f: 'abbr' }] }));
    click('#rc-ok');
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('서버가 찾은 충돌'));
    expect($<HTMLButtonElement>('#rc-ok').disabled).toBe(true);
    click('[data-mfix="term-abbr"]');
    await waitFor(() => expect($('#ex-term-abbr')).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
    await toDialog();
    await ready();
    st.next.save.push({ status: 403, body: { code: 'FORBIDDEN', message: 'x' } });
    click('#rc-ok');
    await toast('저장하지 않았습니다. 검수 기준은 DA · Admin만 고칠 수 있습니다');
    expect(text('#row-term-abbr')).toBeTruthy();
    click('#rc-no');
    expect(text('#r-bar-t')).toContain('1건 변경');
  });
  it('응답을 잃었지만 저장된 경우 — 다시 읽어 저장됨으로', async () => {
    const { st } = await open();
    editMax('8');
    await toDialog();
    await ready();
    st.loseSave = true;
    click('#rc-ok');
    await toast('검수 기준 v4로 저장했습니다');
    expect(st.saves).toHaveLength(1);
    expect($('#r-stale')).toBeNull();
  });
  it('응답을 잃고 저장도 안 됨 — 창을 남기고 알린다', async () => {
    const { st } = await open();
    editMax('8');
    await toDialog();
    await ready();
    st.next.save.push('network');
    click('#rc-ok');
    await waitFor(() => expect($('#rc-err')).toBeTruthy());
    expect($<HTMLButtonElement>('#rc-ok').disabled).toBe(false);
  });
});

describe('변경 제안', () => {
  it('모델러 — 빈 칸 · 보내기 · Esc', async () => {
    const { st } = await open({ who: 'tmod' });
    $('[data-prop="word-abbr"]').focus();
    click('[data-prop="word-abbr"]');
    const dlg = screen.getByRole('dialog');
    expect(dlg.textContent).toContain('기준 변경 제안 — 단어 · 단어 영문약어명');
    expect(dlg.textContent).toContain('현재: 6자 · 영문 대문자 · 숫자 · 차단');
    expect(document.activeElement!.id).toBe('pp-w');
    click('#pp-ok');
    await toast('요청 내용과 사유를 입력하세요');
    type('#pp-w', '최대 8자');
    click('#pp-ok');
    expect(document.activeElement!.id).toBe('pp-y');
    expect(st.posts).toHaveLength(0);
    type('#pp-y', ' 연계 ');
    click('#pp-ok');
    await toast('PP-001 제안을 보냈습니다 — 변경 제안에서 상태를 확인하세요');
    expect(st.posts[0]!.body).toEqual({ k: 'word', f: 'abbr', want: '최대 8자', why: '연계' });
    expect(st.posts[0]!.headers.get('idempotency-key')).toBeTruthy();
    await waitFor(() => expect(text('#props')).toContain('검토 대기'));
    expect($('[data-pdone]')).toBeNull();
    click('[data-prop="word-abbr"]');
    fireEvent.keyDown($('#pp-w'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((document.activeElement as HTMLElement).dataset.prop).toBe('word-abbr');
  });
  it('보내기 실패 — 창과 입력을 남긴다', async () => {
    const { st } = await open({ who: 'tmod' });
    click('[data-prop="word-abbr"]');
    type('#pp-w', 'a');
    type('#pp-y', 'b');
    st.next.propose.push('network');
    click('#pp-ok');
    await toast('제안 결과를 확인하지 못했습니다');
    expect($('#pp-w').value).toBe('a');
    // 결과를 모르는 동안 입력을 잠그고, 다시 누르면 같은 본문 · 같은 키로
    expect($('#pp-w').readOnly).toBe(true);
    expect($('#pp-y').readOnly).toBe(true);
    st.next.propose.push({ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '처리 중', detail: { reason: 'idempotency_in_progress' } } });
    click('#pp-ok');
    await toast('처리하는 중입니다');
    expect($('#pp-w').readOnly).toBe(true);
    // 닫았다 다시 열어도 이어진다
    click('#pp-no');
    click('[data-prop="word-abbr"]');
    expect($('#pp-w').value).toBe('a');
    expect($('#pp-w').readOnly).toBe(true);
    click('#pp-ok');
    await toast('PP-001 제안을 보냈습니다');
    expect(st.posts).toHaveLength(3);
    expect(new Set(st.posts.map((x) => x.headers.get('idempotency-key'))).size).toBe(1);
    expect(st.posts[2]!.body).toEqual(st.posts[0]!.body);
  });
  it('보내는 동안 입력을 잠그고, 거절이 확정되면 풀어 새 키로', async () => {
    const { st } = await open({ who: 'tmod' });
    click('[data-prop="word-abbr"]');
    type('#pp-w', 'a');
    type('#pp-y', 'b');
    st.next.propose.push({ status: 400, body: { code: 'VALIDATION_FORMAT', message: '형식이 맞지 않습니다' } });
    click('#pp-ok');
    expect($('#pp-w').readOnly).toBe(true);
    await toast('형식이 맞지 않습니다');
    await waitFor(() => expect($('#pp-w').readOnly).toBe(false));
    click('#pp-ok');
    await toast('PP-001 제안을 보냈습니다');
    expect(st.posts[1]!.headers.get('idempotency-key')).not.toBe(st.posts[0]!.headers.get('idempotency-key'));
  });
  it('DA — 규칙 열기 · 반영 완료 · 거절 · 이미 처리됨', async () => {
    const { st } = await open({ server: { props: [prop(), prop({ id: 2, no: 'PP-002', k: 'term', label: '용어 · 용어 영문약어명' })] } });
    await waitFor(() => expect(text('#props')).toContain('박설계'));
    click('[data-popen="2"]');
    await toast('PP-002 — 요청 내용: 최대 8자');
    expect($('#ex-term-abbr')).toBeTruthy();
    click('[data-pdone="1"]');
    await toast('PP-001를 ‘반영’로 표시했습니다');
    expect(st.posts[0]).toMatchObject({ url: '/proposals/1/decide', body: { state: 'applied' } });
    expect(st.posts[0]!.headers.get('if-match')).toBe('1');
    st.next.decide.push({ status: 409, body: { code: 'CONFLICT_STATE', message: '제안을 처리하지 않았습니다. 이미 처리한 제안입니다. 목록을 새로고침하세요', detail: { reason: 'decided' } } });
    click('[data-prej="2"]');
    await toast('이미 처리한 제안입니다');
    click('[data-prej="2"]');
    await toast('PP-002를 ‘거절’로 표시했습니다');
  });
  it('제안이 없을 때 — DA', async () => {
    await open();
    await waitFor(() => expect(text('#props')).toBe('검토할 제안이 없습니다.'));
  });
});

describe('주소', () => {
  const ps = () => [pol(3), pol(4, bodyWith((b) => (b.fields.word.abbr.max = 8)))];
  it('?v= 옛 버전 — 조회 전용 · 제안 없음 · 현재 기준 보기', async () => {
    await open({ q: '?v=3', server: { policies: ps() } });
    await waitFor(() => expect(text('#r-ver')).toBe('v3'));
    expect(text('#r-ban')).toContain('검수 기준 v3 · 조회 전용 — 그때 검사한 신청 · 엑셀 묶음은 이 기준으로 판정했습니다.');
    expect($('[data-tog]')).toBeNull();
    expect($('[data-prop]')).toBeNull();
    fireEvent.click(screen.getByText('현재 기준(v4) 보기'));
    await waitFor(() => expect(text('#r-ver')).toBe('v4'));
    expect($('[data-tog]')).toBeTruthy();
  });
  it('?v= 없는 버전', async () => {
    await open({ q: '?v=1', server: { policies: ps() } });
    await waitFor(() => expect(text('#r-ban')).toContain('검수 기준 v1을 찾을 수 없습니다'));
  });
  it('?from= · ?f=off', async () => {
    await open({ q: '?from=3', server: { policies: ps() } });
    await waitFor(() => expect(text('#r-ban')).toContain('v3 → v4 변경 1건'));
    cleanup();
    await open({ q: '?f=off', server: { policies: [pol(3), pol(4, bodyWith((b) => (b.fields.word.desc.lvl = 'off')))] } });
    expect(text('#r-ban')).toContain('미적용 규칙 1개 — 이 규칙들은 판정에 사용하지 않습니다. 준수율 대상 수는 유지됩니다.');
    expect(text('#r-ban')).toContain('단어 설명');
  });
  it('?k=&f= · ?sec= · #model-input', async () => {
    await open({ q: '?k=term&f=abbr' });
    await waitFor(() => expect($('#row-term-abbr').className).toContain('hl'));
    expect($('#ex-term-abbr')).toBeTruthy();
    cleanup();
    await open({ q: '?k=attr&f=phys', who: 'tmod' });
    await waitFor(() => expect($('#row-attr-phys').className).toContain('hl'));
    expect($('#ex-attr-phys')).toBeNull();
    cleanup();
    await open({ q: '?sec=input' });
    await waitFor(() => expect($('#sec-input').className).toContain('hl'));
    cleanup();
    await open({ q: '#model-input' });
    await waitFor(() => expect($('#sec-input').className).toContain('hl'));
  });
});
