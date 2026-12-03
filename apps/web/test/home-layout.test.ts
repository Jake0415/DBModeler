// 홈 배치(SC-55) — 목업 home.html 75줄 lead · 76줄 showStats · 211 ~ 222줄 ‘내 결재 · 기한 넘김’ · 231 ~ 235줄 역할별 배치
import { describe, expect, it } from 'vitest';
import { homeDate, homeLayout, leadOf } from '../src/pages/home/layout';

describe('대표 역할 lead — 목업 75줄(admin > da > owner > modeler)', () => {
  it('[SC-55] 겹친 역할은 앞 순위로, 역할이 없거나 그 밖이면 modeler', () => {
    expect(leadOf(['modeler', 'da'])).toBe('da');
    expect(leadOf(['owner', 'da'])).toBe('da');
    expect(leadOf(['admin', 'da'])).toBe('admin');
    expect(leadOf(['owner'])).toBe('owner');
    expect(leadOf(['modeler'])).toBe('modeler');
    expect(leadOf([])).toBe('modeler');
    expect(leadOf(['auditor'])).toBe('modeler');
    expect(leadOf(['biz'])).toBe('modeler');
  });
});

const base = { canEditModel: true, isDa: false, isModeler: false, guideClosed: false };

describe('[BH-home-051] 대표 역할별 배치 — 목업 231 ~ 235줄', () => {
  it('[BH-home-051] 모델러 8:4 — 왼쪽 오늘 할 일 · 업무 영역, 오른쪽 내 신청 · 내 후보', () => {
    expect(homeLayout({ ...base, lead: 'modeler', isModeler: true })).toEqual({ lf: false, cols: [['todo', 'areas'], ['mine', 'cand']] });
  });

  it('[BH-home-051] DA 8:4 — 왼쪽 오늘 할 일 · 구축 순서 · 업무 영역 · 결재 흐름 · 막힘 사유, 오른쪽 현황 · 내 신청 · 오래 머무는 결재 · 사전 변경', () => {
    expect(homeLayout({ ...base, lead: 'da', isDa: true, canEditModel: false })).toEqual({
      lf: false,
      cols: [
        ['appr', 'todo', 'guide', 'areas', 'flow', 'block'],
        ['ledger', 'mine', 'stale', 'weeks'],
      ],
    });
  });

  it('[BH-home-051] DA + 모델러(겸임)는 오른쪽 끝에 내 후보, 모델 편집이 되므로 ‘내 결재 · 기한 넘김’ 없음', () => {
    expect(homeLayout({ ...base, lead: 'da', isDa: true, isModeler: true })).toEqual({
      lf: false,
      cols: [
        ['todo', 'guide', 'areas', 'flow', 'block'],
        ['ledger', 'mine', 'stale', 'weeks', 'cand'],
      ],
    });
  });

  it('[BH-home-049] 사전 구축 순서를 닫았으면 카드 자리가 없다', () => {
    expect(homeLayout({ ...base, lead: 'da', isDa: true, guideClosed: true }).cols[0]).toEqual(['todo', 'areas', 'flow', 'block']);
  });

  it('[BH-home-051] Admin · 기관 담당자 4:8(.hl.lf) — 왼쪽 내 결재 · 현황 · 오래 머무는 결재 · 사전 변경, 오른쪽 오늘 할 일 · 업무 영역 · 통계', () => {
    const want = {
      lf: true,
      cols: [
        ['appr', 'ledger', 'stale', 'weeks'],
        ['todo', 'areas', 'flow', 'block'],
      ],
    };
    expect(homeLayout({ ...base, lead: 'admin', canEditModel: false })).toEqual(want);
    expect(homeLayout({ ...base, lead: 'owner', canEditModel: false })).toEqual(want);
  });

  it('[BH-home-051] Admin이 모델러를 겸하면 왼쪽 끝에 내 신청', () => {
    expect(homeLayout({ ...base, lead: 'admin', isModeler: true }).cols[0]).toEqual(['ledger', 'stale', 'weeks', 'mine']);
  });

  it('[BH-home-045] 모델 편집을 못 하면 첫 칸 맨 위에 ‘내 결재 · 기한 넘김’(조회만 = 모델러 배치)', () => {
    expect(homeLayout({ ...base, lead: 'modeler', canEditModel: false })).toEqual({ lf: false, cols: [['appr', 'todo', 'areas'], ['mine']] });
  });
});

describe('[BH-home-001] 머리 날짜 M/D(요일) — 목업 70줄', () => {
  it('[BH-home-001] 오늘(YYYY-MM-DD)을 월/일(요일)로', () => {
    expect(homeDate('2026-12-04')).toBe('12/4(금)');
    expect(homeDate('2026-01-04')).toBe('1/4(일)');
    expect(homeDate('2026-11-28')).toBe('11/28(토)');
  });
});
