// T-P3-G6F5 — 산출물 화면 규칙 보강(목업 outputs.html 115 · 118 · 145 · 167 · 186 · 198줄):
// 변경 이력 카드 설명(BH-outputs-007) · 범위 ‘업무 영역 · <영역> (테이블 수)’(011) · 테이블 정의서 첫 시트 · ‘테이블 없음’(012) ·
// 실을 항목이 없을 때 문구(016) · 기준 버전이 없을 때 알림(020) · 고를 기준이 없는 열람 제한 안내(009).
import { describe, expect, it } from 'vitest';
import { NO_ROWS, NO_VER, chgDescOf, confDocOf, ddlCardHref, exportBasisOf, goRefusedOf, hiddenNoteOf, scopeAreaLabel, sheetHeadOf, sheetIdOf, snapChangedOf, snapValueOf, verOptionsOf } from '../src/pages/outputs/outputsRules';

const ents = [
  { entityId: 'e1', name: '고객', phys: 'CUST_M' },
  { entityId: 'e2', name: '주문', phys: null },
];

describe('산출물 규칙 — G6F5', () => {
  it('[BH-outputs-007] 변경 이력 카드 설명 — 확정본이 있으면 (v최신 확정 → v작업 버전), 없으면 이전 확정본이 생기면', () => {
    expect(chgDescOf(1, 2)).toBe('버전 간 엔터티·속성·관계 변경 내역 (v1 → v2)');
    expect(chgDescOf(0, 1)).toBe('버전 간 엔터티·속성·관계 변경 내역 — 이전 확정본이 생기면 만듭니다');
  });
  it('[BH-outputs-011] 범위 선택지 — 테이블 수는 읽은 뒤에만', () => {
    expect(scopeAreaLabel('주문관리', 3)).toBe('업무 영역 · 주문관리 (3)');
    expect(scopeAreaLabel('주문관리', null)).toBe('업무 영역 · 주문관리');
  });
  it('[BH-outputs-012] 테이블 정의서 시트 — 고른 테이블(지금 목록에 있을 때) → 없으면 첫 테이블, 머리 ‘시트 i/N · 물리명 논리명’ · 테이블 없으면 ‘테이블 없음’', () => {
    expect(sheetIdOf(ents, null)).toBe('e1');
    expect(sheetIdOf(ents, 'e2')).toBe('e2');
    expect(sheetIdOf(ents, 'gone')).toBe('e1');
    expect(sheetIdOf([], 'e1')).toBeNull();
    expect(sheetHeadOf(ents, 'e1')).toBe('시트 1/2 · CUST_M 고객');
    expect(sheetHeadOf(ents, 'e2')).toBe('시트 2/2 · 주문');
    expect(sheetHeadOf([], null)).toBe('테이블 없음');
  });
  it('[BH-outputs-016] 실을 항목이 없을 때 문구 · [BH-outputs-020] 기준 버전이 없을 때 알림', () => {
    expect(NO_ROWS).toBe('이 산출물에 실을 항목이 없습니다');
    expect(NO_VER).toBe('기준 버전을 고르세요');
  });
  it('[BH-outputs-009] 고를 기준이 없는 열람 제한 — ‘vN 결재 중 · 열람 제한.’ + 신청자와 결재 담당자만', () => {
    expect(hiddenNoteOf(2)).toEqual({ tone: 'info', head: 'v2 결재 중 · 열람 제한.', text: '결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.' });
  });
  it('[BH-outputs-030] 제출 사본 선택지 — 서버가 결재 중이라고 한 사본만 ‘vN 제출 사본 — 검토용(결재 중)’(DDL 화면과 같은 이름)', () => {
    const v = { ver: 2, state: 'review', baseVer: 1 } as unknown as Parameters<typeof verOptionsOf>[0];
    expect(verOptionsOf(v, null, { id: 'REQ-1', kind: 'review', ver: 2 }).at(-1)).toEqual(['snap:REQ-1', 'v2 제출 사본 — 검토용(결재 중)']);
  });
  it('[G6F5-03] 선택지는 서버 기준 상태 · 문서 정보로 — 결재 문서 없는 확정본 · 여러 확정본 · 완료 문서로 연 주소 · 주소 없는 결재 중 사본', () => {
    const review = { ver: 3, state: 'review', baseVer: 2 } as unknown as Parameters<typeof verOptionsOf>[0];
    const vers = [
      { ver: 3, state: 'review' as const, docId: 'REQ-3', docVisible: true },
      { ver: 2, state: 'confirmed' as const, docId: 'REQ-2', docVisible: true },
      { ver: 1, state: 'confirmed' as const, docId: null, docVisible: false },
    ];
    // 목업 123줄 — 확정본마다(최신부터) ‘vN 확정본 (공식) · 문서 번호 | 결재 문서 기록 없음’, 결재 중이면 볼 수 있는 제출 사본(주소에 snap이 없어도)
    expect(verOptionsOf(review, vers)).toEqual([
      ['conf', 'v2 확정본 (공식) · REQ-2'],
      ['ver:1', 'v1 확정본 (공식) · 결재 문서 기록 없음'],
      ['snap:REQ-3', 'v3 제출 사본 — 검토용(결재 중)'],
    ]);
    // 결재선 밖(서버가 문서를 싣지 않음) — 제출 사본 선택지 없음 · 열람 못 하는 확정 문서는 번호 없이
    expect(verOptionsOf(review, [{ ...vers[0]!, docId: null }, { ...vers[1]!, docVisible: false }, vers[2]!])).toEqual([
      ['conf', 'v2 확정본 (공식)'],
      ['ver:1', 'v1 확정본 (공식) · 결재 문서 기록 없음'],
    ]);
    // 완료 문서(REQ-2)로 연 주소 — ‘검토용(결재 중)’이 아니라 그 확정본으로
    expect(verOptionsOf(review, null, { id: 'REQ-2', kind: 'confirmed', ver: 2 })).toEqual([['conf', 'v2 확정본 (공식) · REQ-2']]);
    expect(snapValueOf({ id: 'REQ-2', kind: 'confirmed', ver: 2 }, 2)).toBe('conf');
    expect(snapValueOf({ id: 'REQ-0', kind: 'confirmed', ver: 1 }, 2)).toBe('ver:1');
    expect(verOptionsOf(review, vers, { id: 'REQ-0', kind: 'confirmed', ver: 1 })[1]).toEqual(['ver:1', 'v1 확정본 (공식) · REQ-0']);
    // 반려 · 회수된 사본으로 연 주소 — 결재 중이라고 하지 않는다
    expect(verOptionsOf(review, null, { id: 'REQ-9', kind: 'ended', ver: 3, step: 'withdrawn' }).at(-1)).toEqual(['snap:REQ-9', 'v3 제출 사본 · REQ-9 (회수됨)']);
    // 이전 확정본 기준 · DDL 링크
    expect(exportBasisOf('ver:1', 2)).toEqual({ basis: 'confirmed', ver: 1 });
    expect(ddlCardHref('A1', 'ver:1', 2)).toBe('/ddl?area=A1&ver=1');
  });
  it('[BH-outputs-006] DDL 카드 — 결재 문서가 있는 확정본은 &snap=<문서>, 문서 기록 없음 · 열람 불가면 &ver=N(목업 outputs.html 151줄)', () => {
    const vers = [
      { ver: 3, state: 'confirmed' as const, docId: 'REQ-3', docVisible: true },
      { ver: 2, state: 'confirmed' as const, docId: 'REQ-2', docVisible: false },
      { ver: 1, state: 'confirmed' as const, docId: null, docVisible: true },
    ];
    const docOf = (n: number) => confDocOf(n, vers, null);
    expect(ddlCardHref('A1', 'conf', 3, docOf)).toBe('/ddl?area=A1&snap=REQ-3');
    expect(ddlCardHref('A1', 'ver:2', 3, docOf)).toBe('/ddl?area=A1&ver=2');
    expect(ddlCardHref('A1', 'ver:1', 3, docOf)).toBe('/ddl?area=A1&ver=1');
    expect(ddlCardHref('A1', 'work', 3, docOf)).toBe('/ddl?area=A1&src=work');
    // 주소로 연 확정본 사본 — 그 문서로(버전 목록 전)
    expect(confDocOf(2, null, { id: 'REQ-2', kind: 'confirmed', ver: 2 })).toBe('REQ-2');
    expect(confDocOf(1, null, { id: 'REQ-2', kind: 'confirmed', ver: 2 })).toBeNull();
    expect(confDocOf(2, null, { id: 'REQ-2', kind: 'review', ver: 2 })).toBeNull();
    // TP4109f-01 — 확정본은 열 수 있지만 결재 문서는 볼 수 없음(서버 docId: null · F-449 · D-146) → 주소의 문서 번호를 다시 넣지 않고 &ver=N
    const hidden = { id: 'REQ-2', kind: 'confirmed' as const, ver: 2, doc: null };
    expect(confDocOf(2, null, hidden)).toBeNull();
    expect(ddlCardHref('A1', 'ver:2', 3, (n) => confDocOf(n, null, hidden))).toBe('/ddl?area=A1&ver=2');
    expect(ddlCardHref('A1', 'ver:2', 3, (n) => confDocOf(n, null, hidden))).not.toContain('REQ-2');
    // 서버가 문서 번호를 돌려주면 그 값
    expect(confDocOf(2, null, { id: 'REQ-2', kind: 'confirmed', ver: 2, doc: 'REQ-2' })).toBe('REQ-2');
  });
  it('[G6F5-02] 만들기 403 — 사본 열람만 거절(결재선에서 빠짐)과 out.export 권한 회수를 구분, 회수면 계정 정보를 다시 읽는다', () => {
    expect(goRefusedOf(403, { code: 'FORBIDDEN', detail: { reason: 'snapshot' } }, 'REQ-1')).toEqual({ text: '결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다 — 지금 권한으로 다시 열었습니다', reMe: false });
    expect(goRefusedOf(403, { code: 'FORBIDDEN', detail: { reason: 'snapshot', step: 'rejected' } }, 'REQ-1')).toEqual({ text: 'REQ-1의 상태가 바뀌어(반려됨) 만들지 않았습니다 — 지금 상태로 다시 열었습니다', reMe: false });
    expect(goRefusedOf(403, { code: 'FORBIDDEN', detail: { perm: 'out.export' } }, 'REQ-1')).toEqual({ text: '내려받기 권한이 바뀌어 만들지 않았습니다 — 지금 권한으로 다시 열었습니다', reMe: true });
    expect(goRefusedOf(403, { code: 'FORBIDDEN', detail: { perm: 'out.export' } }, null)).toEqual({ text: '내려받기 권한이 바뀌어 만들지 않았습니다 — 지금 권한으로 다시 열었습니다', reMe: true });
    expect(goRefusedOf(403, { code: 'FORBIDDEN_SCOPE' }, null)?.reMe).toBe(true);
    expect(goRefusedOf(403, { code: 'FORBIDDEN', message: '개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다', detail: { reason: 'piiRole' } }, null)).toEqual({ text: '개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다', reMe: true });
    expect(goRefusedOf(409, { code: 'CONFLICT_STATE' }, 'REQ-1')).toBeNull();
  });
  it('[BH-outputs-031] 연 뒤 제출 사본 상태 · 권한이 바뀌면 — 바뀐 상태 이름으로 알림(만들지 않음)', () => {
    expect(snapChangedOf('REQ-1', { kind: 'ended', step: 'withdrawn' }, 409)).toBe('REQ-1의 상태가 바뀌어(회수됨) 만들지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(snapChangedOf('REQ-1', { kind: 'ended', step: 'rejected' }, 409)).toBe('REQ-1의 상태가 바뀌어(반려됨) 만들지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(snapChangedOf('REQ-1', { kind: 'confirmed' }, 409)).toBe('REQ-1의 상태가 바뀌어(완료) 만들지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(snapChangedOf('REQ-1', { kind: 'review' }, 409)).toBeNull();
  });
});
