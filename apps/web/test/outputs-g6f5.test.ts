// T-P3-G6F5 — 산출물 화면 규칙 보강(목업 outputs.html 115 · 118 · 145 · 167 · 186 · 198줄):
// 변경 이력 카드 설명(BH-outputs-007) · 범위 ‘업무 영역 · <영역> (테이블 수)’(011) · 테이블 정의서 첫 시트 · ‘테이블 없음’(012) ·
// 실을 항목이 없을 때 문구(016) · 기준 버전이 없을 때 알림(020) · 고를 기준이 없는 열람 제한 안내(009).
import { describe, expect, it } from 'vitest';
import { NO_ROWS, NO_VER, chgDescOf, hiddenNoteOf, scopeAreaLabel, sheetHeadOf, sheetIdOf, snapChangedOf, verOptionsOf } from '../src/pages/outputs/outputsRules';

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
  it('[BH-outputs-008][BH-outputs-030] 제출 사본 선택지 — 버전을 알면 ‘vN 제출 사본 — 검토용(결재 중)’(DDL 화면과 같은 이름)', () => {
    const v = { ver: 2, state: 'review', confirmedVer: 1 } as unknown as Parameters<typeof verOptionsOf>[0];
    expect(verOptionsOf(v, 'REQ-1', 2).at(-1)).toEqual(['snap:REQ-1', 'v2 제출 사본 — 검토용(결재 중)']);
    expect(verOptionsOf(v, 'REQ-1').at(-1)).toEqual(['snap:REQ-1', '제출 사본 · REQ-1']);
  });
  it('[BH-outputs-031] 연 뒤 제출 사본 상태 · 권한이 바뀌면 — 바뀐 상태 이름으로 알림(만들지 않음)', () => {
    expect(snapChangedOf('REQ-1', { kind: 'ended', step: 'withdrawn' }, 409)).toBe('REQ-1의 상태가 바뀌어(회수됨) 만들지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(snapChangedOf('REQ-1', { kind: 'ended', step: 'rejected' }, 409)).toBe('REQ-1의 상태가 바뀌어(반려됨) 만들지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(snapChangedOf('REQ-1', { kind: 'confirmed' }, 409)).toBe('REQ-1의 상태가 바뀌어(완료) 만들지 않았습니다 — 지금 상태로 다시 열었습니다');
    expect(snapChangedOf('REQ-1', null, 403)).toBe('내려받기 권한이 바뀌어 만들지 않았습니다 — 지금 권한으로 다시 열었습니다');
    expect(snapChangedOf('REQ-1', { kind: 'review' }, 409)).toBeNull();
  });
});
