// 표준 맞추기 순수 규칙 보강(T-P2-G6F06) — 사전 기준 문구(제정 차수) · 버전 조사 · 기록 반영 칩 수 · 검토 모드 주소 유지 · 잠김 문구 · 열람 제한.
import { describe, expect, it } from 'vitest';
import { STD_JUDGE_TODO } from '@neodb/domain';
import { analyzedText, chipCountsWith, keepAudit, lockText, verTopic } from '../../src/pages/standardize/rules';
import { countsOf, row } from './stdServer';
import { rowKey } from '../../src/pages/standardize/port';

describe('사전 기준 문구 · 버전 조사', () => {
  it('[BH-standardize-019] ‘분석 <시각> · 사전 기준 현재(제정 N차 + 승인 반영분)’ — 판을 못 읽으면 차수 없이', () => {
    expect(analyzedText('2026.12.08 18:12', 8)).toBe('분석 2026.12.08 18:12 · 사전 기준 현재(제정 8차 + 승인 반영분)');
    expect(analyzedText('2026.12.08 18:12', null)).toBe('분석 2026.12.08 18:12 · 사전 기준 현재(승인 반영분)');
  });
  it('[BH-standardize-062] 버전 조사 — 숫자를 읽은 소리 받침(v1은 · v2는 · v10은 · v4는)', () => {
    expect(verTopic(1)).toBe('v1은');
    expect(verTopic(2)).toBe('v2는');
    expect(verTopic(10)).toBe('v10은');
    expect(verTopic(4)).toBe('v4는');
    expect(verTopic(3)).toBe('v3은');
    expect(verTopic(9)).toBe('v9는');
  });
});

describe('기록 반영 칩 수', () => {
  it('[BH-standardize-053] 화면에서 기록한 예외 · 비대상만큼 원래 상태 칩에서 빼고 새 상태 칩 · 할 일 수를 다시 센다', () => {
    const rows = [row({ itemId: 'a', st: 'unreg' }), row({ itemId: 'b', st: 'unreg' }), row({ itemId: 'c', st: 'ok' }), row({ itemId: 'd', st: 'ex' })];
    const c0 = countsOf(rows);
    // F-1212 — 기록 열쇠는 rowKey(종류, 엔터티, 항목)
    const c = chipCountsWith(c0, rows, new Map([[rowKey(rows[0]!), { st: 'ex' as const }], [rowKey(rows[1]!), { st: 'na' as const }]]));
    expect(c.unreg).toBe(c0.unreg - 2);
    expect(c.ex).toBe(c0.ex + 1);
    expect(c.na).toBe(c0.na + 1);
    expect(c.todo).toBe(c0.todo - (STD_JUDGE_TODO.includes('unreg') ? 2 : 0));
    expect(c.total).toBe(c0.total);
    // 기록 없음 = 그대로(같은 객체 값)
    expect(chipCountsWith(c0, rows, new Map())).toEqual(c0);
    // 목록에 없는 행의 기록은 세지 않는다
    expect(chipCountsWith(c0, rows, new Map([['zz', { st: 'ex' as const }]]))).toEqual(c0);
  });
});

describe('검토 모드 주소 유지', () => {
  it('[BH-standardize-051] 지금 주소에 audit=1&as=가 있으면 같은 출처 링크에 붙인다(이미 as가 있으면 그대로)', () => {
    expect(keepAudit('/model?area=a1&focus=E1', '?area=a1&audit=1&as=tmod')).toBe('/model?area=a1&focus=E1&audit=1&as=tmod');
    expect(keepAudit('/model', '?audit=1&as=tmod')).toBe('/model?audit=1&as=tmod');
    expect(keepAudit('/model?area=a1&as=x', '?audit=1&as=tmod')).toBe('/model?area=a1&as=x');
    expect(keepAudit('/model?area=a1', '?area=a1')).toBe('/model?area=a1');
    expect(keepAudit('/model?area=a1', '?audit=1')).toBe('/model?area=a1');
    expect(keepAudit('/model?area=a1', '?audit=1&as=a%26b')).toBe('/model?area=a1&audit=1&as=a%26b');
  });
});

describe('적용 순간 잠김 문구', () => {
  it('[BH-standardize-043] ‘지금은 적용할 수 없습니다 — <문서> <단계>. 선택은 그대로 두었습니다’ — 문서를 모르면 버전 바뀜 · 기본 문구', () => {
    expect(lockText({ docId: 'REQ-2026-0007', step: 'da', state: 'review', ver: 1 }, 1)).toBe('지금은 적용할 수 없습니다 — REQ-2026-0007 DA 승인. 선택은 그대로 두었습니다');
    expect(lockText({ docId: 'REQ-2026-0007', step: 'biz', state: 'review', ver: 1 }, 1)).toBe('지금은 적용할 수 없습니다 — REQ-2026-0007 업무 검토. 선택은 그대로 두었습니다');
    expect(lockText({ docId: 'REQ-2026-0007', step: null, state: 'confirmed', ver: 1 }, 1)).toBe('지금은 적용할 수 없습니다 — REQ-2026-0007 완료. 선택은 그대로 두었습니다');
    expect(lockText({ docId: null, step: null, state: 'edit', ver: 2 }, 1)).toBe('지금은 적용할 수 없습니다 — 작업 버전이 v2로 바뀜. 선택은 그대로 두었습니다');
    expect(lockText(null, 1)).toBeNull();
    expect(lockText({ docId: null, step: null, state: 'review', ver: 1 }, 1)).toBe('지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다');
    expect(lockText({ docId: null, step: null, state: 'confirmed', ver: 1 }, 1)).toBe('지금은 적용할 수 없습니다 — 확정본이라 고칠 수 없습니다. 선택은 그대로 두었습니다');
  });
});
