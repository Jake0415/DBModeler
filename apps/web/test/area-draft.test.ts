// 영역 창 입력 보관 · 되살림(F-1203 · D-200) — 세션 끝(401 → 로그인 · 만료 화면) 이동 직전 보관, 같은 계정 · 같은 시스템만 되살림, 24시간 · 다른 계정 로그인 · 저장 · 취소 뒤 지움
import { describe, expect, it } from 'vitest';
import {
  AREA_DRAFT_PREFIX,
  AREA_DRAFT_TTL,
  DRAFT_RESTORED,
  areaDraftKey,
  dropAreaDraft,
  dropForeignAreaDrafts,
  isSessionEndLeave,
  keepAreaDraft,
  takeAreaDraft,
  type DraftStore,
} from '../src/pages/system/areaDraft';

function mem(): DraftStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const T0 = Date.UTC(2026, 11, 19, 9, 0, 0);
const NEW = { kind: 'new', name: '산출물 관리' } as const;
const EDIT = { kind: 'edit', areaId: 'a-1', name: '고객', description: '설명 고침', owner: 'u-2' } as const;

describe('F-1203 · D-200 보관 키', () => {
  it('계정 id + 시스템 + 창 종류(+ 정보 창은 영역 id) — 구분자가 든 값도 섞이지 않는다', () => {
    expect(areaDraftKey('u-1', 'CRM', { kind: 'new' })).toBe(`${AREA_DRAFT_PREFIX}u-1:CRM:new`);
    expect(areaDraftKey('u-1', 'CRM', { kind: 'edit', areaId: 'a-1' })).toBe(`${AREA_DRAFT_PREFIX}u-1:CRM:edit:a-1`);
    expect(areaDraftKey('u:1', 'C', { kind: 'new' })).not.toBe(areaDraftKey('u', '1:C', { kind: 'new' }));
  });
  it('되살림 문구', () => {
    expect(DRAFT_RESTORED).toBe('세션이 끝나기 전에 입력하던 내용을 되살렸습니다');
  });
});

describe('F-1203 · D-200 세션 끝 이동만 보관(직접 로그아웃은 아님)', () => {
  it('로그인 화면(401 · 만료 · 회수) · 만료 안내 화면이면 보관', () => {
    expect(isSessionEndLeave({ pathname: '/login', search: '?from=%2Fsystems%2FCRM&expired=1' })).toBe(true);
    expect(isSessionEndLeave({ pathname: '/login', search: '?from=%2Fsystems%2FCRM&revoked=1' })).toBe(true);
    expect(isSessionEndLeave({ pathname: '/error', search: '?code=expired&from=%2Fsystems%2FCRM' })).toBe(true);
  });
  it('직접 로그아웃(/error?code=logout) · 다른 화면 이동 · 같은 화면은 보관하지 않는다', () => {
    expect(isSessionEndLeave({ pathname: '/error', search: '?code=logout' })).toBe(false);
    expect(isSessionEndLeave({ pathname: '/error', search: '?code=403' })).toBe(false);
    expect(isSessionEndLeave({ pathname: '/model', search: '?area=a-1' })).toBe(false);
    expect(isSessionEndLeave({ pathname: '/systems/CRM', search: '' })).toBe(false);
  });
});

describe('F-1203 · D-200 보관 · 되살림', () => {
  it('같은 계정 · 같은 시스템이면 되살린다(정보 창은 영역 id 포함)', () => {
    const s = mem();
    keepAreaDraft(s, 'u-1', 'CRM', NEW, T0);
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0 + 1000)).toEqual(NEW);
    const s2 = mem();
    keepAreaDraft(s2, 'u-1', 'CRM', EDIT, T0);
    expect(takeAreaDraft(s2, 'u-1', 'CRM', T0 + 1000)).toEqual(EDIT);
  });
  it('되살린 값은 창을 닫을 때(저장 · 취소)까지 남는다 — 지우기는 dropAreaDraft', () => {
    const s = mem();
    keepAreaDraft(s, 'u-1', 'CRM', NEW, T0);
    takeAreaDraft(s, 'u-1', 'CRM', T0);
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0)).toEqual(NEW);
    dropAreaDraft(s, areaDraftKey('u-1', 'CRM', NEW));
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0)).toBeNull();
    expect(s.map.size).toBe(0);
  });
  it('다른 계정이면 되살리지 않고 지운다', () => {
    const s = mem();
    keepAreaDraft(s, 'u-1', 'CRM', NEW, T0);
    expect(takeAreaDraft(s, 'u-2', 'CRM', T0)).toBeNull();
    expect(s.map.size).toBe(0);
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0)).toBeNull();
  });
  it('다른 시스템이면 되살리지 않는다(그 시스템 것은 남김)', () => {
    const s = mem();
    keepAreaDraft(s, 'u-1', 'CRM', NEW, T0);
    expect(takeAreaDraft(s, 'u-1', 'ERP', T0)).toBeNull();
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0)).toEqual(NEW);
  });
  it('24시간이 지나면 되살리지 않고 지운다(24시간 직전은 되살림)', () => {
    const s = mem();
    keepAreaDraft(s, 'u-1', 'CRM', NEW, T0);
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0 + AREA_DRAFT_TTL - 1)).toEqual(NEW);
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0 + AREA_DRAFT_TTL)).toBeNull();
    expect(s.map.size).toBe(0);
    expect(AREA_DRAFT_TTL).toBe(24 * 60 * 60 * 1000);
  });
  it('여러 개면 가장 늦게 보관한 것', () => {
    const s = mem();
    keepAreaDraft(s, 'u-1', 'CRM', EDIT, T0);
    keepAreaDraft(s, 'u-1', 'CRM', NEW, T0 + 5);
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0 + 10)).toEqual(NEW);
  });
  it('깨진 값 · 모양이 다른 값은 지우고 무시한다 · 보관소 밖 키는 건드리지 않는다', () => {
    const s = mem();
    s.setItem(areaDraftKey('u-1', 'CRM', NEW), '{not json');
    s.setItem(areaDraftKey('u-1', 'CRM', { kind: 'edit', areaId: 'a-9' }), JSON.stringify({ at: T0, draft: { kind: 'edit', areaId: 'a-9', name: 1 } }));
    s.setItem('other.key', 'x');
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0)).toBeNull();
    expect([...s.map.keys()]).toEqual(['other.key']);
  });
  it('다른 계정 로그인 — 그 계정 것만 남기고 지운다(만료된 것도)', () => {
    const s = mem();
    keepAreaDraft(s, 'u-1', 'CRM', NEW, T0);
    keepAreaDraft(s, 'u-2', 'CRM', NEW, T0);
    keepAreaDraft(s, 'u-2', 'ERP', NEW, T0 - AREA_DRAFT_TTL);
    s.setItem('other.key', 'x');
    dropForeignAreaDrafts(s, 'u-2', T0);
    expect([...s.map.keys()].sort()).toEqual([areaDraftKey('u-2', 'CRM', NEW), 'other.key'].sort());
  });
  it('보관소를 쓸 수 없으면(가득 참 · 막힘) 조용히 넘어간다', () => {
    const s = mem();
    s.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    expect(() => keepAreaDraft(s, 'u-1', 'CRM', NEW, T0)).not.toThrow();
    expect(takeAreaDraft(s, 'u-1', 'CRM', T0)).toBeNull();
  });
});
