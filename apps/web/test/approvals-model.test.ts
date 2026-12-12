// @vitest-environment jsdom
// T-P2-603 결재함 모델 확정 문서 — 머리 링크 줄 · 요약 줄 · 탭(제출 사본 항목) · 항목 탭(사본 해시) · 검사 결과 탭 · 제출 사본 항목(찾기 · 변경분만 · 더 보기 · 404) · MO-26 · 바닥 · 결과 알림.
// 사전 문서 동작은 approvals-page.test.ts가 그대로 지킨다.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { DECIDE, fakeAppr, hist, type FakeDoc } from './apprServer';
import { meOf } from './fixtures';
import { AREA, body, fakeVersions, hash, meta, modelDoc, row, sentOf, snapshot, ver, queryOf, type FakeVersions } from './modelVersionsServer';
import { resultText } from '../src/pages/approvals/ApprovalsPage';
import { footView } from '../src/pages/approvals/apprRules';
import { groupRows, reIndex, reKey, reRows } from '../src/pages/approvals/model/modelDocRules';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const panel = () => $('#pn-doc')?.textContent ?? '';
const tab = (k: string) => $<HTMLButtonElement>(`#pn-doc [data-tab="${k}"]`);
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const LIVE = modelDoc({ id: 'AP-2026-0031', step: 'da', req: 'tmod' });
const DONE = modelDoc({ id: 'AP-2026-0012', step: 'done', req: 'tmod', doneAt: '2026-12-01T03:00:00.000Z', history: [hist({ act: 'approve', step: 'da' })] });
const ROWS = [
  row({ attrId: 'a11', attr: '사원번호', column: 'EMP_NO', change: 'same' }),
  row({ attrId: 'a12', attr: '사원이름', column: 'EMP_NM', len: 100, change: 'change' }),
  row({ attrId: 'a13', attr: '퇴사일', column: 'RETIRE_DT', type: 'D', len: null, change: 'add' }),
  row({ entityId: 'e2', entity: '부서', table: 'TB_DEPT', attrId: 'a21', attr: '부서번호', column: 'DEPT_NO', change: 'del' }),
];
const S4 = meta({ ver: 4, id: 'cccccccc-1f0e-4d9c-8b7a-000000000004', hash: hash('7'), baseVer: 3, baseHash: hash('b') });

function serve(who: string, docs: FakeDoc[], o: Partial<Parameters<typeof fakeVersions>[1]> = {}) {
  const a = fakeAppr(meOf(who), docs);
  const f = fakeVersions(
    meOf(who),
    {
      versions: [ver({ ver: 4, state: 'review', docId: 'AP-2026-0031', snapshot: S4 }), ver({ ver: 3, state: 'confirmed', snapshot: meta({ ver: 3, hash: hash('b') }), docId: 'AP-2026-0012' })],
      snapshots: [
        { snap: snapshot({ meta: S4, docId: 'AP-2026-0031' }) },
        { snap: snapshot({ meta: meta({ ver: 3, hash: hash('b') }), kind: 'confirmed', docId: 'AP-2026-0012', body: body() }) },
      ],
      items: { 'AP-2026-0031': ROWS, 'AP-2026-0012': ROWS.map((r) => ({ ...r, change: 'same' as const })) },
      ...o,
    },
    a.responder,
  );
  return { a, f };
}
const openDoc = async (who: string, id: string, docs: FakeDoc[], o: Partial<Parameters<typeof fakeVersions>[1]> = {}) => {
  const { a, f } = serve(who, docs, o);
  renderApp(`/approvals?doc=${id}`, f.responder, '2026-12-08');
  await waitFor(() => expect($('#pn-doc h2')?.textContent).toBeTruthy());
  await settle();
  return { a, f };
};
const itemsReq = (f: FakeVersions, id: string) => sentOf(f, 'GET', `/api/v1/approvals/${id}/snapshot/items`);
// 화면 목록 조회만(재추가 전체 색인 조회 limit=200은 뺀다 — TP3023-02)
const viewReq = (f: FakeVersions, id: string) => itemsReq(f, id).filter((r) => queryOf(r).limit !== '200');

describe('머리 · 요약 · 탭', () => {
  it('[BH-approvals-048] 링크 줄 — ‘v4 모델 보기’ · ‘v3 대비 변경’ · ‘산출물’ · 결재 중이면 ‘DDL (검토용)’', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }]);
    await waitFor(() => expect($('#pn-doc .linkrow')?.textContent).toContain('v4 모델 보기'));
    const links = [...document.querySelectorAll('#pn-doc .linkrow a')].map((x) => [x.textContent, x.getAttribute('href')]);
    expect(links).toEqual([
      ['v4 모델 보기', `/model?area=${AREA}&snap=AP-2026-0031`],
      ['산출물', `/outputs?area=${AREA}&snap=AP-2026-0031`],
      ['DDL (검토용)', `/ddl?area=${AREA}&snap=AP-2026-0031`],
    ]);
    expect($('#pn-doc .linkrow button')!.textContent).toBe('v3 대비 변경');
  });
  it('[BH-approvals-047][BH-approvals-053] 요약 줄 ‘확인할 변경 N건’ · 탭(항목 · 제출 사본 항목 · 검사 결과 · 처리 이력)', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }]);
    await waitFor(() => expect($('#pn-doc .sumline')?.textContent).toContain('확인할 변경 3건'));
    expect([...document.querySelectorAll('#pn-doc [data-tab]')].map((t) => t.getAttribute('data-tab'))).toEqual(['items', 'snapitems', 'check', 'hist']);
  });
  it('[BH-approvals-053] 사전 문서에는 ‘제출 사본 항목’ 탭이 없다', async () => {
    const dict = modelDoc({ id: 'REQ-2026-0016', type: 'dict', area: null, myTurn: true, actions: { ...DECIDE } });
    await openDoc('tda', 'REQ-2026-0016', [{ doc: { ...dict, items: [{ abbr: 'CUST', dep: [], itemId: null, itemVer: null, kind: 'word', op: 'add', rejectWhy: null, seq: 1, status: 'pending', key: 'k1', name: '고객' }] }, boxes: ['queue'] }]);
    expect(tab('snapitems')).toBeNull();
    expect(tab('items')).not.toBeNull();
  });
});

describe('항목 · 검사 결과 탭', () => {
  it('[BH-approvals-076][BH-approvals-167] 항목 탭 — ‘승인은 제출 사본(일시)으로 판정합니다.’ + 제출 사본 보기 + 해시 sha256: 그대로 · 결재 중 안내', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }]);
    await waitFor(() => expect(panel()).toContain('승인은 제출 사본('));
    expect(panel()).toContain('으로 판정합니다.');
    expect($('#pn-doc [data-hash]')!.textContent).toBe(hash('7'));
    // 내용 해시는 숨김(목업 520 hidden) · 비교 줄 이름은 ‘v<ver-1> 대비 변경’(목업 518)
    expect($('#pn-doc [data-hash]')!.closest('[hidden]')).not.toBeNull();
    expect($('#pn-doc .mline')!.textContent).toContain('v3 대비 변경');
    expect(screen.getByText('제출 사본 보기').getAttribute('href')).toBe(`/model?area=${AREA}&snap=AP-2026-0031`);
    expect(panel()).toContain('결재 중에는 이 업무 영역의 편집 · 가져오기 취소 · 작업본 되돌리기가 막힙니다. 회수 · 반려되면 다시 할 수 있습니다.');
    expect(panel()).toContain('표준 예외 목록');
  });
  it('[BH-approvals-076] 첫 판(v1) 문서 — 비교 칸은 ‘첫 판 · 비교할 직전 판 없음’(없는 판 v0을 쓰지 않음 — 목업 518 · F-677)', async () => {
    const S1 = meta({ ver: 1, id: 'dddddddd-1f0e-4d9c-8b7a-000000000001', baseVer: null, baseHash: null });
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, ver: 1 }, boxes: ['mine'] }], {
      versions: [ver({ ver: 1, state: 'review', docId: 'AP-2026-0031', snapshot: S1 })],
      latestConfirmed: null,
      snapshots: [{ snap: snapshot({ meta: S1, docId: 'AP-2026-0031' }) }],
    });
    await waitFor(() => expect($('#pn-doc .mline')?.textContent).toContain('첫 판비교할 직전 판 없음'));
    expect($('#pn-doc .mline')!.textContent).not.toMatch(/v0|대비 변경/);
  });
  it('[BH-approvals-078] 이전 판(legacy) 사본 — ‘제출 사본 없음(이전 판)’', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, snapshotLegacy: true } as never, boxes: ['mine'] }]);
    await waitFor(() => expect(panel()).toContain('제출 사본 없음(이전 판)'));
  });
  it('[BH-approvals-086] 검사 결과 탭 — 신청 시점(계약에 없으면 ‘—’) · 재검사는 승인 때 서버', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, check: { block: 0, warn: 2, rulesVer: 3 } } as never, boxes: ['mine'] }]);
    fireEvent.click(tab('check')!);
    expect(panel()).toContain('검수 기준: 신청 시점 v3');
    const cells = [...document.querySelectorAll('#pn-doc [data-pane-model="check"] tbody td')].map((t) => t.textContent);
    expect(cells.slice(0, 2)).toEqual(['모델 검증 막음', '0건']);
    expect(panel()).toContain('검증 규칙 준비 중 — 승인 때 서버가 제출 사본을 다시 검사합니다');
  });
  it('[TP3023-01][BH-approvals-086] 신청 시점 check가 없으면 기존 미준수 집계(bad) · 표준 예외(신청 시점 exList · 제출 사본 s=ex) · 제출 사본 재검사 안내', async () => {
    const exBody = body() as { entities: Array<{ attrs: Array<Record<string, unknown>> }> };
    exBody.entities[0]!.attrs[1]!.s = 'ex';
    const exList = [
      { at: '2026-12-01', item: '사원.사원명', why: '기존 명칭 유지' },
      { at: '2026-12-01', item: '사원.사원번호', why: '기관 코드 체계' },
    ];
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, check: null, bad: 3, exList } as never, boxes: ['mine'] }], {
      snapshots: [
        { snap: snapshot({ meta: S4, docId: 'AP-2026-0031', body: exBody }) },
        { snap: snapshot({ meta: meta({ ver: 3, hash: hash('b') }), kind: 'confirmed', docId: 'AP-2026-0012', body: body() }) },
      ],
    });
    fireEvent.click(tab('check')!);
    expect(panel()).toContain('검수 기준: 신청 시점 기록 없음 · 신청 시점 모델 검증 기록이 없어 기존 미준수 집계로 보입니다');
    const rowOf = (first: string) =>
      [...document.querySelectorAll('#pn-doc [data-pane-model="check"] tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((t) => t.textContent)).find((c) => c[0] === first);
    expect(rowOf('모델 검증 막음')?.slice(0, 2)).toEqual(['모델 검증 막음', '3건']);
    await waitFor(() => expect(rowOf('표준 예외 (사유 기록)')).toEqual(['표준 예외 (사유 기록)', '2건', '1건']));
    expect(panel()).toContain('승인은 제출된 모델 사본으로 다시 검사합니다(지금 작업 중인 모델이 아님).');
  });
  // T-P2-G6F34 — 서버가 실어 준 조회 재검사(recheck.model)를 요약 줄 · 검사 탭에 쓴다(목업 sumLine 640줄)
  const G0 = { block: 0, warn: 0 };
  const groups = { name: G0, std: G0, struct: G0, sync: G0 };
  it('[BH-approvals-047][BH-approvals-086] 조회 재검사 막음 0 — 요약 줄 ‘검사 통과’, 검사 탭 ‘제출 모델 재검사 (현재 vN)’ 막음 · 경고 수', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, check: { block: 0, warn: 2, rulesVer: 3 }, recheck: { rulesVer: 4, model: { block: 0, warn: 1, groups } } } as never, boxes: ['mine'] }]);
    await waitFor(() => expect(document.querySelector('.sumline')?.textContent).toContain('검사 통과'));
    fireEvent.click(tab('check')!);
    expect(panel()).toContain('제출 모델 재검사 (현재 v4)');
    // 목업 approvals.html 466: ‘검수 기준: 신청 시점 vA · 현재 vB’ + 판이 다르면 ‘신청 뒤 기준이 바뀌어 …’
    expect(panel()).toContain('검수 기준: 신청 시점 v3 · 현재 v4. 신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다');
    const cells = () => [...document.querySelectorAll('#pn-doc [data-pane-model="check"] tbody td')].map((t) => t.textContent);
    // 목업 467: 재검사 막음 0 → ‘통과’ · 경고 n → ‘n건’ · 묶음별 막음(신청 시점 묶음 기록 없으면 ‘—’, 동기화는 안내) · 연결된 용어 신청
    await waitFor(() => expect(cells()).toEqual([
      '모델 검증 막음', '0건', '통과',
      '모델 검증 경고', '2건', '1건',
      '· 구조 막음', '—', '통과',
      '· 표준 막음', '—', '통과',
      '· 정의 막음', '—', '통과',
      '· 논리 · 물리 동기화 막음', '신청 시점 동기화 기록 없음', '통과',
      '연결된 용어 신청', '—', '통과',
      '표준 예외 (사유 기록)', '0건', '0건',
    ]));
    expect(panel()).not.toContain('검증 규칙 준비 중');
  });
  it('[BH-approvals-086] 검사 결과 탭 — 같은 판 · 묶음별 신청 시점 값 · 재검사 막음 n건 · 반려 · 회수된 연결 신청', async () => {
    const at = { block: 1, warn: 1, rulesVer: 4, struct: { block: 0, warn: 0 }, std: { block: 1, warn: 0 }, name: { block: 0, warn: 1 }, sync: { block: 0, warn: 0 } };
    const now = { ...groups, std: { block: 2, warn: 0 } };
    const linkedReqs = [
      { item: '부서.부서코드', entityId: 'e1', attrId: 'a1', docId: 'REQ-2026-0101', step: 'rejected' },
      { item: '부서.부서명', entityId: 'e1', attrId: 'a2', docId: 'REQ-2026-0102', step: 'da' },
      { item: '부서.부서구분', entityId: 'e1', attrId: 'a3', docId: null, step: null },
    ];
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, check: at, linkedReqs, recheck: { rulesVer: 4, model: { block: 2, warn: 0, groups: now } } } as never, boxes: ['mine'] }]);
    await waitFor(() => expect(tab('check')).not.toBeNull());
    fireEvent.click(tab('check')!);
    expect(panel()).toContain('검수 기준: 신청 시점 v4 · 현재 v4');
    expect(panel()).not.toContain('신청 뒤 기준이 바뀌어');
    const cells = () => [...document.querySelectorAll('#pn-doc [data-pane-model="check"] tbody td')].map((t) => t.textContent);
    await waitFor(() => expect(cells()).toEqual([
      '모델 검증 막음', '1건', '2건',
      '모델 검증 경고', '1건', '없음',
      '· 구조 막음', '0건', '통과',
      '· 표준 막음', '1건', '2건',
      '· 정의 막음', '0건', '통과',
      '· 논리 · 물리 동기화 막음', '0건', '통과',
      '연결된 용어 신청', '—', '반려·회수 1건 부서.부서코드(REQ-2026-0101 반려됨)',
      '표준 예외 (사유 기록)', '0건', '0건',
    ]));
    expect(document.querySelector('#pn-doc [data-pane-model="check"] tbody tr:nth-child(2) td:nth-child(3) .badge')?.className).toContain('b-success');
    expect(document.querySelector('#pn-doc [data-pane-model="check"] tbody tr:first-child td:nth-child(3) .badge')?.className).toContain('b-danger');
  });
  it('[BH-approvals-047][BH-approvals-086] 표준 판정을 못 했으면(stdJudged false) 막음 0건이어도 ‘통과’가 아니라 ‘표준 판정 불가’', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, recheck: { rulesVer: 4, model: { block: 0, warn: 0, groups, stdJudged: false } } } as never, boxes: ['mine'] }]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('표준 판정 불가'));
    expect($('.sumline')!.textContent).not.toContain('검사 통과');
    fireEvent.click([...document.querySelectorAll<HTMLButtonElement>('.sumline button')].find((e) => e.textContent === '표준 판정 불가')!);
    const now = (label: string) => [...document.querySelectorAll('#pn-doc [data-pane-model="check"] tbody tr')].find((r) => r.firstElementChild?.textContent === label)?.children[2];
    expect(now('모델 검증 막음')?.textContent).toBe('표준 판정 불가');
    expect(now('모델 검증 막음')?.querySelector('.badge')?.className).toContain('b-danger');
    expect(now('· 표준 막음')?.textContent).toBe('표준 판정 불가');
    // 다른 묶음의 검사는 했으므로 그대로
    expect(now('· 구조 막음')?.textContent).toBe('통과');
  });
  it('[BH-approvals-047] 표준 판정을 못 했고 다른 막음이 있으면 건수를 그대로 보이고 표준 줄만 ‘표준 판정 불가’', async () => {
    const now = { ...groups, struct: { block: 2, warn: 0 } };
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, recheck: { rulesVer: 4, model: { block: 2, warn: 0, groups: now, stdJudged: false } } } as never, boxes: ['mine'] }]);
    await waitFor(() => expect($('.sumline')?.textContent).toContain('검사 실패 2건'));
    fireEvent.click(tab('check')!);
    const cells = [...document.querySelectorAll('#pn-doc [data-pane-model="check"] tbody tr')].map((r) => [r.children[0]?.textContent, r.children[2]?.textContent]);
    expect(cells).toContainEqual(['모델 검증 막음', '2건']);
    expect(cells).toContainEqual(['· 표준 막음', '표준 판정 불가']);
  });
  it('[BH-approvals-047] 조회 재검사 막음 3 —요약 줄 [검사 실패 3건] → 검사 탭', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: { ...LIVE, recheck: { rulesVer: 4, model: { block: 3, warn: 0, groups } } } as never, boxes: ['mine'] }]);
    const b = await waitFor(() => {
      const x = [...document.querySelectorAll<HTMLButtonElement>('.sumline button')].find((e) => e.textContent === '검사 실패 3건');
      expect(x).toBeTruthy();
      return x!;
    });
    fireEvent.click(b);
    expect(document.querySelector('#pn-doc [data-pane-model="check"]')).not.toBeNull();
  });
});

describe('[BH-approvals-173] 신청 뒤 삭제된 표준 경고(FB-4)', () => {
  const G0 = { block: 0, warn: 0 };
  const gone = (a: string, o: Record<string, unknown> = {}) => ({ grp: 'std', code: 'attrGone', lvl: 'block', e: 'e1', en: '사원', ai: `i-${a}`, a, msg: '표준 연결 끊김', ...o });
  const recheck = (rows: unknown[]) => ({ rulesVer: 4, model: { block: rows.length, warn: 0, groups: { name: G0, std: { block: rows.length, warn: 0 }, struct: G0, sync: G0 }, rows } });
  const band = () => $('#pn-doc [data-gone-std]');
  const show = async (o: Record<string, unknown>) => {
    const d = modelDoc({ id: 'AP-2026-0031', step: 'da', req: 'tmod', ...o } as never);
    await openDoc('tmod', 'AP-2026-0031', [{ doc: d, boxes: ['mine'] }]);
    await waitFor(() => expect($('#pn-doc .mline')?.textContent).toContain('준수율(신청 시점)'));
  };

  it('[BH-approvals-173] 항목 탭 맨 위 · 검사 결과 탭 맨 위 — 건수 · 엔터티.속성 5개까지 · 그 밖은 ‘외 n건’', async () => {
    await show({ recheck: recheck([...['가', '나', '다', '라', '마', '바', '사'].map((x) => gone(x)), gone('규칙', { code: 'attrRule' })]) });
    const text = '신청 뒤 삭제된 표준 7건 — 사원.가, 사원.나, 사원.다, 사원.라, 사원.마 외 2건. 지금 기준으로 표준 연결 끊김(미준수)입니다 — 반려해 다시 맞추게 하거나, 승인하면 확정본에 그대로 남습니다.';
    expect(band()?.textContent).toBe(text);
    // 준수율 줄보다 위
    expect(band()!.compareDocumentPosition($('#pn-doc .mline')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(tab('check')!);
    expect($('#pn-doc [data-pane-model="check"]')!.firstElementChild!.textContent).toBe(text);
  });

  it('[BH-approvals-173] 끊긴 속성이 없거나 재검사가 없으면(끝난 문서) 경고도 없다', async () => {
    await show({ recheck: recheck([gone('규칙', { code: 'attrRule' })]) });
    expect(band()).toBeNull();
    cleanup();
    await show({});
    expect(band()).toBeNull();
  });
});

describe('[BH-approvals-166] 지우고 다시 만듦 — groupRows', () => {
  // 목업 approvals.html 566 ~ 591: id가 다른데 물리명이 같은 항목은 삭제 + 추가로 두고 추가 쪽에 경고(테이블 — 묶음 줄 문구, 컬럼 — ‘재추가’ 배지)
  it('[BH-approvals-166] 같은 테이블명 — 추가 묶음에 re, 같은 엔터티의 같은 컬럼명 추가 줄에 re', () => {
    const rows = [
      row({ entityId: 'e1', attrId: 'a1', attr: '부서코드', column: 'DEPT_CD', change: 'del' }),
      row({ entityId: 'e1', attrId: 'a9', attr: '부서코드', column: 'dept_cd', change: 'add' }),
      row({ entityId: 'e1', attrId: 'a2', attr: '부서명', column: 'DEPT_NM', change: 'add' }),
      row({ entityId: 'e2', entity: '코드', table: 'TB_CODE', attrId: 'b1', attr: '코드명', column: 'CD_NM', change: 'del' }),
      row({ entityId: 'e3', entity: '코드', table: 'tb_code', attrId: 'c1', attr: '코드명', column: 'CD_NM', change: 'add' }),
      row({ entityId: 'e4', entity: '새것', table: 'TB_NEW', attrId: 'd1', attr: '값', column: 'VL', change: 'add' }),
    ];
    const g = groupRows(rows);
    expect(g.map((x) => [x.entityId, x.re])).toEqual([['e1', false], ['e2', false], ['e3', true], ['e4', false]]);
    expect(reRows(g[0]!)).toEqual(new Set(['a9']));
    // 다른 엔터티 · 통째 추가 묶음의 줄은 재추가가 아니다(테이블 경고로 충분 — 목업 re는 짝 엔터티 o가 있을 때만)
    expect(reRows(g[2]!).size).toBe(0);
  });
  it('[BH-approvals-166] 재추가 색인 키 = (엔터티, 속성) — 다른 엔터티의 같은 attrId 줄에는 배지가 붙지 않는다(TP3023-R1-01)', () => {
    // 속성 id는 엔터티별(validate.ts:125) — 목업 approvals.html 572 ~ 575도 같은 엔터티 안에서만 판정
    const rows = [
      row({ entityId: 'e1', attrId: 'a1', attr: '부서코드', column: 'DEPT_CD', change: 'del' }),
      row({ entityId: 'e1', attrId: 'a9', attr: '부서코드', column: 'DEPT_CD', change: 'add' }),
      row({ entityId: 'e2', entity: '사원', table: 'TB_EMP', attrId: 'a9', attr: '사원명', column: 'EMP_NM', change: 'add' }),
    ];
    const ix = reIndex(rows);
    expect([...ix.attrs]).toEqual([reKey('e1', 'a9')]);
    expect(ix.attrs.has(reKey('e2', 'a9'))).toBe(false);
    expect(reKey('e1', 'a9')).not.toBe(reKey('e2', 'a9'));
  });
});

describe('제출 사본 항목 탭(159 ~ 161)', () => {
  it('[BH-approvals-159][BH-approvals-160] 처음 열 때 한 번 읽기 · 엔터티 묶음 줄 + 속성 줄 · 배지(서버 change 그대로) · 바뀐 칸 앞 값 · 개수 줄', async () => {
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }]);
    const before = itemsReq(f, 'AP-2026-0031').length;
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(4));
    expect(itemsReq(f, 'AP-2026-0031').length).toBe(before + 1);
    expect(panel()).toContain('제출 사본(');
    expect(panel()).toContain('의 항목입니다 — 조회 전용. 바뀐 칸은 강조하고 아래에 v3 확정본 값을 보입니다.');
    expect([...document.querySelectorAll('#pn-doc .si-tbl tr.si-e')].map((t) => t.textContent)).toEqual(['사원 TB_EMP', '삭제 부서 TB_DEPT']);
    expect([...document.querySelectorAll('#pn-doc .si-tbl tr[data-st]')].map((t) => [t.getAttribute('data-st'), t.querySelector('.badge')?.textContent ?? ''])).toEqual([
      ['same', ''],
      ['change', '변경'],
      ['add', '추가'],
      ['del', '삭제'],
    ]);
    await waitFor(() => expect($('#pn-doc .si-chg')).not.toBeNull());
    expect([...document.querySelectorAll('#pn-doc .si-chg')].map((c) => c.textContent)).toEqual(['변경 사원이름사원명 — v3 값', '10050 — v3 값']);
    expect($('#si-m')!.textContent).toBe('엔터티 2 · 속성 4 · 변경 3');
    expect($('.si-wrap .si-tbl')).not.toBeNull();
    fireEvent.click(tab('items')!);
    fireEvent.click(tab('snapitems')!);
    await settle();
    expect(itemsReq(f, 'AP-2026-0031').length).toBe(before + 1);
  });
  it('[BH-approvals-161] 찾기(입력 중 초점 유지 · Esc 지움) · ‘변경분만 k’(aria-pressed, changed=true) · 없으면 문구', async () => {
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }]);
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(4));
    const q = $<HTMLInputElement>('#si-q')!;
    q.focus();
    fireEvent.change(q, { target: { value: 'dept' } });
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(1));
    await waitFor(() => expect(document.activeElement).toBe($('#si-q')));
    expect(queryOf(viewReq(f, 'AP-2026-0031').at(-1)!)).toMatchObject({ q: 'dept' });
    expect($('#si-m')!.textContent).toContain('· 보이는 행 1 · 검색: dept');
    fireEvent.keyDown(q, { key: 'Escape' });
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(4));
    expect($<HTMLInputElement>('#si-q')!.value).toBe('');
    const only = $('#si-only')!;
    expect(only.textContent).toBe('변경분만 3');
    fireEvent.click(only);
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(3));
    expect($('#si-only')!.getAttribute('aria-pressed')).toBe('true');
    expect(queryOf(viewReq(f, 'AP-2026-0031').at(-1)!)).toMatchObject({ changed: 'true' });
    fireEvent.change($('#si-q')!, { target: { value: '없는이름' } });
    await waitFor(() => expect(panel()).toContain('조건에 맞는 항목이 없습니다'));
  });
  it('[BH-approvals-161] 더 보기(cursor) · 직전 확정본이 없으면 ‘변경분만’ 흐리게', async () => {
    const many = Array.from({ length: 60 }, (_, i) => row({ attrId: `x${i}`, attr: `속성${i}` }));
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': many } });
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(50));
    fireEvent.click(screen.getByText('더 보기'));
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(60));
    expect(queryOf(viewReq(f, 'AP-2026-0031').at(-1)!)).toMatchObject({ cursor: '50' });
    cleanup();
    const S1 = meta({ ver: 1, id: 'dddddddd-1f0e-4d9c-8b7a-000000000001', baseVer: null, baseHash: null });
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], {
      versions: [ver({ ver: 1, state: 'review', docId: 'AP-2026-0031', snapshot: S1 })],
      latestConfirmed: null,
      snapshots: [{ snap: snapshot({ meta: S1, docId: 'AP-2026-0031' }) }],
      items: { 'AP-2026-0031': [row({ attrId: 'a11', attr: '사원번호', change: 'add' })] },
    });
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect($('#si-only')).not.toBeNull());
    expect($<HTMLButtonElement>('#si-only')!.disabled).toBe(true);
    expect($('#si-only')!.getAttribute('title')).toBe('직전 확정본 사본이 없어 비교할 수 없습니다');
    expect(panel()).toContain('직전 확정본 사본이 없어 변경 표시는 하지 않습니다.');
  });
  it('[TP3023-02][BH-approvals-166] 재추가 판정은 찾기 · 페이지 나누기 전 전체 비교 — 삭제 쪽이 검색으로 빠지거나 다음 페이지에 있어도 경고 유지', async () => {
    const reDel = row({ entityId: 'e1', attrId: 'a1', attr: '부서코드', column: 'DEPT_CD', change: 'del' });
    const reAdd = row({ entityId: 'e1', attrId: 'a9', attr: '새부서코드', column: 'dept_cd', change: 'add' });
    const tDel = row({ entityId: 'e2', entity: '코드', table: 'TB_CODE', attrId: 'b1', attr: '코드명', column: 'CD_NM', change: 'del' });
    const tAdd = row({ entityId: 'e3', entity: '새코드', table: 'tb_code', attrId: 'c1', attr: '코드이름', column: 'CD_NM', change: 'add' });
    const fill = Array.from({ length: 55 }, (_, i) => row({ entityId: 'e1', attrId: `x${i}`, attr: `속성${i}` }));
    // 재추가 줄은 첫 쪽, 삭제 줄은 둘째 쪽(51번째 뒤)
    const items = [reAdd, ...fill, reDel, tDel, tAdd];
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': items } });
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(50));
    const badge = () => [...document.querySelectorAll('#pn-doc .si-tbl tr[data-st]')].filter((t) => t.textContent?.includes('재추가')).map((t) => t.textContent);
    await waitFor(() => expect(badge()).toEqual([expect.stringContaining('새부서코드')]));
    // 찾기로 삭제 쪽(부서코드 · TB_CODE 묶음)이 빠짐 — 추가 쪽 경고는 그대로
    fireEvent.change($('#si-q')!, { target: { value: '새' } });
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-tbl tr[data-st]').length).toBe(2));
    await waitFor(() => expect(badge()).toEqual([expect.stringContaining('새부서코드')]));
    expect(panel()).toContain('같은 테이블명을 지우고 다시 만듦 — 운영 데이터 확인 필요');
    expect(document.querySelectorAll('#pn-doc .si-tbl tr.si-e').length).toBe(2);
  });
  it('[BH-approvals-159] 못 보는 문서(404) — ‘볼 수 없는 문서’', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: {} });
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect(panel()).toContain('볼 수 없는 문서입니다'));
  });
});

describe('MO-26 비교 창 · 바닥 · 결과 문구', () => {
  it('[BH-approvals-133][BH-approvals-136] ‘v3 대비 변경’ — 제목 · 구분 · 대상 · 앞 값(직전 확정본 사본) · [ERD로 보기]', async () => {
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }]);
    await waitFor(() => expect($('#pn-doc .linkrow button')?.textContent).toBe('v3 대비 변경'));
    fireEvent.click($('#pn-doc .linkrow button')!);
    await waitFor(() => expect($('#mo-diff')).not.toBeNull());
    expect($('#mo-diff h3')!.textContent).toBe('v3 확정본 대비 변경 · v4 (AP-2026-0031)');
    await waitFor(() => expect(document.querySelectorAll('#diff-body tbody tr').length).toBe(4));
    expect([...document.querySelectorAll('#diff-body thead th')].map((t) => t.textContent)).toEqual(['구분', '대상', 'v3', 'v4']);
    expect([...document.querySelectorAll('#diff-body tbody tr')].map((t) => [...t.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['변경', '사원.사원이름 (논리명)', '사원명', '사원이름'],
      ['변경', '사원.사원이름', 'EMP_NM V(50)', 'EMP_NM V(100)'],
      ['추가', '사원.퇴사일', '—', '퇴사일 · RETIRE_DT · D'],
      ['삭제', '부서.부서번호', '부서번호 · DEPT_NO · V(10)', '—'],
    ]);
    const s = sentOf(f, 'GET', `/api/v1/areas/${AREA}/versions/3/snapshot`).at(-1)!;
    expect(queryOf(s)).toMatchObject({ hash: hash('b') });
    expect($('#diff-erd')!.getAttribute('href')).toBe(`/model?area=${AREA}&snap=AP-2026-0031`);
    fireEvent.click(screen.getAllByText('닫기', { selector: '#mo-diff button' })[0]!);
    expect($('#mo-diff')).toBeNull();
  });
  it('[BH-approvals-134][BH-approvals-135] 직전 확정본 사본 없음 · 사본 없음(404)', async () => {
    const S1 = meta({ ver: 1, id: 'dddddddd-1f0e-4d9c-8b7a-000000000001', baseVer: null, baseHash: null });
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], {
      versions: [ver({ ver: 1, state: 'review', docId: 'AP-2026-0031', snapshot: S1 })],
      latestConfirmed: null,
      snapshots: [{ snap: snapshot({ meta: S1, docId: 'AP-2026-0031' }) }],
      items: { 'AP-2026-0031': [row({ attrId: 'a11', attr: '사원번호', change: 'add' })] },
    });
    await waitFor(() => expect($('#pn-doc .linkrow button')?.textContent).toBe('직전 확정본 대비 변경'));
    fireEvent.click($('#pn-doc .linkrow button')!);
    await waitFor(() => expect($('#diff-body')?.textContent).toContain('직전 확정본 사본이 없어 비교할 수 없습니다. 제출 사본은 [ERD로 보기]에서 확인하세요.'));
    cleanup();
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: {} });
    fireEvent.click($('#pn-doc .linkrow button')!);
    await waitFor(() => expect($('#diff-body')?.textContent).toContain('이 문서에는 볼 수 있는 제출 모델 사본이 없습니다'));
  });
  it('[TP2603-04][BH-approvals-133] 기준 사본 조회 실패 — 정상 비교처럼 보이지 않고 ‘비교할 수 없음’ + 이유', async () => {
    for (const [canned, reason] of [
      [{ status: 404, body: { code: 'NOT_FOUND', message: 'x' } }, '사본이 없거나 볼 수 없습니다'],
      [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' } }, '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요'],
    ] as const) {
      const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }]);
      f.queue.snapshot = [canned];
      await waitFor(() => expect($('#pn-doc .linkrow button')?.textContent).toBe('v3 대비 변경'));
      fireEvent.click($('#pn-doc .linkrow button')!);
      await waitFor(() => expect($('#diff-body')?.textContent).toContain('v3 확정본 사본을 읽지 못해 비교할 수 없습니다'));
      expect($('#diff-body')!.textContent).toContain(reason);
      expect(document.querySelectorAll('#diff-body tbody tr').length).toBe(0);
      cleanup();
    }
  });
  it('[TP2603-04][BH-approvals-133] 변경분이 한 쪽을 넘으면 잘림을 보이고 [더 보기]로 이어서 조회', async () => {
    const many = Array.from({ length: 60 }, (_, i) => row({ attrId: `x${i}`, attr: `속성${i}`, change: 'add' as const }));
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': many } });
    await waitFor(() => expect($('#pn-doc .linkrow button')?.textContent).toBe('v3 대비 변경'));
    fireEvent.click($('#pn-doc .linkrow button')!);
    await waitFor(() => expect(document.querySelectorAll('#diff-body tbody tr').length).toBe(50));
    expect($('#diff-body')!.textContent).toContain('변경 60건 중 50건을 보였습니다');
    fireEvent.click(screen.getByText('더 보기', { selector: '#diff-body button' }));
    await waitFor(() => expect(document.querySelectorAll('#diff-body tbody tr').length).toBe(60));
    expect(queryOf(viewReq(f, 'AP-2026-0031').at(-1)!)).toMatchObject({ changed: 'true', cursor: '50' });
    expect($('#diff-body')!.textContent).not.toContain('건을 보였습니다');
  });
  it('[BH-approvals-097] 완료 문서 — ‘이 확정본으로 DDL’ · ‘v3 확정본 보기’, DDL 링크는 머리에서 빠짐', async () => {
    await openDoc('tmod', 'AP-2026-0012', [{ doc: DONE, boxes: ['mine'] }]);
    await waitFor(() => expect($('#pn-doc .rp-foot a')).not.toBeNull());
    expect([...document.querySelectorAll('#pn-doc .rp-foot a')].map((x) => [x.textContent, x.getAttribute('href')])).toEqual([
      ['이 확정본으로 DDL', `/ddl?area=${AREA}&snap=AP-2026-0012`],
      ['v3 확정본 보기', `/model?area=${AREA}&snap=AP-2026-0012`],
    ]);
    expect([...document.querySelectorAll('#pn-doc .linkrow a')].map((x) => x.textContent)).not.toContain('DDL');
  });
  it('[BH-approvals-100] 내 반려 · 회수 모델 문서 — ‘보완해서 다시 신청’ = /model?area=', () => {
    const d = modelDoc({ id: 'AP-2026-0031', step: 'withdrawn' });
    expect(footView(d, meOf('tmod'), '2026-12-08', {}).left).toEqual({ kind: 'redo', href: `/model?area=${AREA}` });
  });
  it('[BH-approvals-119][BH-approvals-129] 모델 최종 승인 · 회수 알림 문구', () => {
    const before = modelDoc({ id: 'AP-2026-0031', step: 'final' });
    expect(resultText('approve', before, { ...before, step: 'done', ver: 4 } as never, 0)).toEqual({ text: '최종 승인. 확정본(v4)이 만들어졌습니다. 모델 화면에서 다음 작업 버전을 시작할 수 있습니다', type: 'success' });
    expect(resultText('approve', before, { ...before, step: 'done' }, 0).text).toBe('최종 승인. 확정본이 만들어졌습니다. 모델 화면에서 다음 작업 버전을 시작할 수 있습니다');
    expect(resultText('withdraw', before, { ...before, step: 'withdrawn' }, 0)).toEqual({ text: '회수했습니다. 업무 영역 잠금이 풀려 다시 편집할 수 있습니다', type: 'info' });
  });
  it('[BH-approvals-113][BH-approvals-114] 모델 승인 실패 — 서버 문구 그대로', async () => {
    const mine = modelDoc({ id: 'AP-2026-0031', step: 'da', req: 'tmod', myTurn: true, actions: { ...DECIDE, rejectItems: false } });
    const { a } = await openDoc('tda', 'AP-2026-0031', [{ doc: mine, boxes: ['queue'] }]);
    const msg = '승인하지 않았습니다. 재검사 실패. 제출된 모델에 미준수 2건이 있어 승인하지 않았습니다. 이력에 남겼습니다';
    a.queue.approve = [{ status: 409, body: { code: 'CONFLICT_STATE', message: msg, detail: { recheck: 'model' } } }];
    fireEvent.click($('#btn-apr')!);
    await waitFor(() => expect($('#mo-apr, [role="dialog"]')).not.toBeNull());
    const ok = [...document.querySelectorAll('[role="dialog"] .m-foot button')].at(-1) as HTMLButtonElement;
    await act(async () => {
      fireEvent.click(ok);
    });
    await waitFor(() => expect(toastText()).toContain(msg));
  });
});

describe('사본 비교 전 값 — 서버 change.was(T-P2-G6F25 · F-748 · BH-model-468)', () => {
  // a12: 직전 확정본(body) 값은 사원명 · V(50) — was는 서버가 준 ‘보이는 칸 중 다른 칸만’(시험에서는 body와 다르게 두어 was를 쓰는지 가른다)
  const WAS_ROWS = ROWS.map((r) => (r.attrId === 'a12' ? { ...r, was: { attr: '성명', len: 30 } } : r));
  const SNAP3 = `/api/v1/areas/${AREA}/versions/3/snapshot`;
  it('[F-748][BH-model-468] 제출 사본 항목 — change 행에 was가 있으면 그 칸만 새 값 + 취소선 전 값(목업 approvals.html 588), 기준 사본은 읽지 않음', async () => {
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': WAS_ROWS } });
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect($('#pn-doc .si-chg')).not.toBeNull());
    const chg = [...document.querySelectorAll('#pn-doc .si-chg')];
    expect(chg.map((c) => c.textContent)).toEqual(['변경 사원이름성명 — v3 값', '10030 — v3 값']);
    expect(chg.map((c) => c.querySelector('.diff-old')?.textContent)).toEqual(['성명', '30']);
    expect(chg.map((c) => c.getAttribute('title'))).toEqual(['v3: 성명', 'v3: 30']);
    // 다른 칸(컬럼 · 타입 · 설명)은 그대로
    expect(document.querySelectorAll('#pn-doc tr[data-st="change"] .si-chg')).toHaveLength(2);
    await settle();
    expect(sentOf(f, 'GET', SNAP3)).toHaveLength(0);
  });
  it('[F-748] 제출 사본 항목 — was가 없는 change 행은 지금 표시 그대로(직전 확정본 사본과 견줌)', async () => {
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }]);
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect($('#pn-doc .si-chg')).not.toBeNull());
    expect([...document.querySelectorAll('#pn-doc .si-chg')].map((c) => c.textContent)).toEqual(['변경 사원이름사원명 — v3 값', '10050 — v3 값']);
    expect(sentOf(f, 'GET', SNAP3).length).toBeGreaterThan(0);
  });
  it('[F-748][BH-approvals-133] MO-26 비교 창 — change 행에 was가 있으면 앞 값 = 새 값에 was 칸만 되돌린 값, 기준 사본은 읽지 않음', async () => {
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': WAS_ROWS } });
    await waitFor(() => expect($('#pn-doc .linkrow button')?.textContent).toBe('v3 대비 변경'));
    fireEvent.click($('#pn-doc .linkrow button')!);
    await waitFor(() => expect(document.querySelectorAll('#diff-body tbody tr').length).toBe(4));
    expect([...document.querySelectorAll('#diff-body tbody tr')].map((t) => [...t.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['변경', '사원.사원이름 (논리명)', '성명', '사원이름'],
      ['변경', '사원.사원이름', 'EMP_NM V(30)', 'EMP_NM V(100)'],
      ['추가', '사원.퇴사일', '—', '퇴사일 · RETIRE_DT · D'],
      ['삭제', '부서.부서번호', '부서번호 · DEPT_NO · V(10)', '—'],
    ]);
    expect($('#diff-body tbody tr td.diff-old')!.textContent).toBe('성명');
    await settle();
    expect(sentOf(f, 'GET', SNAP3)).toHaveLength(0);
  });
  it('[F-773][BH-model-468] was 행과 기준 사본 행이 섞인 응답 — was 행은 was로, was 없는 change 행은 직전 확정본 사본 값으로 앞 값', async () => {
    const MIX = WAS_ROWS.map((r) => (r.attrId === 'a11' ? { ...r, attr: '사번', change: 'change' as const } : r));
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': MIX } });
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect(document.querySelectorAll('#pn-doc .si-chg').length).toBe(3));
    const rowOf = (n: string) => [...document.querySelectorAll('#pn-doc tr[data-st="change"]')].find((t) => t.textContent!.includes(n))!;
    expect([...rowOf('사번').querySelectorAll('.si-chg .diff-old')].map((c) => c.textContent)).toEqual(['사원번호']);
    expect([...rowOf('사원이름').querySelectorAll('.si-chg .diff-old')].map((c) => c.textContent)).toEqual(['성명', '30']);
    expect(sentOf(f, 'GET', SNAP3).length).toBeGreaterThan(0);
  });
  it('[F-772][BH-model-468] 기준 사본 조회 실패는 기준 사본이 필요한 행에만 — 찾기로 was만 있는 행만 보이면 실패 안내를 숨기고 was 비교는 그대로', async () => {
    // a11: was 없는 change(기준 사본 필요) · a12: was 있는 change
    const MIX = WAS_ROWS.map((r) => (r.attrId === 'a11' ? { ...r, change: 'change' as const } : r));
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': MIX } });
    f.queue.snapshot = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다' } }];
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect($('#pn-doc')!.textContent).toContain('v3 확정본 사본을 읽지 못해 앞 값을 보이지 않습니다'));
    fireEvent.change($('#si-q')!, { target: { value: '사원이름' } });
    await waitFor(() => expect(document.querySelectorAll('#pn-doc tr[data-st="change"]')).toHaveLength(1));
    expect($('#pn-doc')!.textContent).not.toContain('확정본 사본을 읽지 못해');
    expect([...document.querySelectorAll('#pn-doc .si-chg .diff-old')].map((c) => c.textContent)).toEqual(['성명', '30']);
  });
  // TPG6F25-01: 엔터티명 · 테이블명만(a11) · 설명만(a12) 바뀐 change 행
  const NAME_ROWS = ROWS.map((r) =>
    r.attrId === 'a11' ? { ...r, change: 'change' as const, was: { entity: '직원', table: 'TB_STAFF' } } : r.attrId === 'a12' ? { ...r, len: 10, desc: '새 설명', was: { desc: '옛 설명' } } : r,
  );
  it('[TPG6F25-01] 제출 사본 항목 — 엔터티명 · 테이블명 전 값은 묶음 머리에(목업 approvals.html 589), 설명만 바뀐 행은 설명 칸만', async () => {
    const { f } = await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': NAME_ROWS } });
    fireEvent.click(tab('snapitems')!);
    await waitFor(() => expect($('#pn-doc .si-chg')).not.toBeNull());
    const head = $('#pn-doc tbody[data-si-g] .si-e')!;
    expect(head.querySelector('.u-warning')?.textContent).toBe('엔터티명 · 테이블명 바뀜 (v3: 직원 · TB_STAFF)');
    expect(document.querySelectorAll('#pn-doc tr[data-st="change"]')[0]!.querySelector('.si-chg')).toBeNull();
    expect([...document.querySelectorAll('#pn-doc .si-chg')].map((c) => c.querySelector('.diff-old')?.textContent)).toEqual(['옛 설명']);
    // 부서 묶음(이름 안 바뀜)에는 안내가 없다
    expect(document.querySelectorAll('#pn-doc .si-e .u-warning')).toHaveLength(1);
    await settle();
    expect(sentOf(f, 'GET', SNAP3)).toHaveLength(0);
  });
  it('[F-774][BH-approvals-133] MO-26 비교 창 — 속성 논리명만 바뀌면 ‘(논리명)’ 한 줄만, 컬럼명 · 타입을 반복하지 않음(목업 app.js 1780)', async () => {
    const LOGI = ROWS.map((r) => (r.attrId === 'a12' ? { ...r, was: { attr: '성명' } } : r));
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': LOGI } });
    await waitFor(() => expect($('#pn-doc .linkrow button')?.textContent).toBe('v3 대비 변경'));
    fireEvent.click($('#pn-doc .linkrow button')!);
    await waitFor(() => expect(document.querySelectorAll('#diff-body tbody tr').length).toBe(3));
    expect([...document.querySelectorAll('#diff-body tbody tr')].map((t) => [...t.querySelectorAll('td')].map((c) => c.textContent))[0]).toEqual(['변경', '사원.사원이름 (논리명)', '성명', '사원이름']);
    expect($('#diff-body')!.textContent).not.toContain('EMP_NM');
  });
  it('[TPG6F25-01] MO-26 비교 창 — 엔터티명 · 테이블명 · 설명만 바뀐 행은 바뀐 칸의 실제 전 · 후(목업 app.js 1772 ~ 1773)', async () => {
    await openDoc('tmod', 'AP-2026-0031', [{ doc: LIVE, boxes: ['mine'] }], { items: { 'AP-2026-0031': NAME_ROWS } });
    await waitFor(() => expect($('#pn-doc .linkrow button')?.textContent).toBe('v3 대비 변경'));
    fireEvent.click($('#pn-doc .linkrow button')!);
    await waitFor(() => expect(document.querySelectorAll('#diff-body tbody tr').length).toBe(5));
    expect([...document.querySelectorAll('#diff-body tbody tr')].map((t) => [...t.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['변경', '사원 (엔터티명)', '직원', '사원'],
      ['변경', '사원 (물리명)', 'TB_STAFF', 'TB_EMP'],
      ['변경', '사원.사원이름 (설명)', '옛 설명', '새 설명'],
      ['추가', '사원.퇴사일', '—', '퇴사일 · RETIRE_DT · D'],
      ['삭제', '부서.부서번호', '부서번호 · DEPT_NO · V(10)', '—'],
    ]);
  });
});
