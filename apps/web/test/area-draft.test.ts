// 영역 창 입력 보관 · 되살림(F-1203 · D-200) — 세션 끝(401 → 로그인 · 만료 화면) 이동 직전 보관, 같은 계정 · 같은 시스템만 되살림, 24시간 · 다른 계정 로그인 · 저장 · 취소 뒤 지움
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AREA_DRAFT_PREFIX,
  AREA_DRAFT_TTL,
  DRAFT_RESTORED,
  areaDraftKey,
  dropAreaDraft,
  dropForeignAreaDrafts,
  editDraftOf,
  keepAreaDraft,
  restoreEdit,
  takeAreaDraft,
  type DraftStore,
} from '../src/pages/system/areaDraft';
import { infoPatch } from '../src/pages/system/areaRules';
import { authRedirect } from '../src/session/authRedirect';
import { clearSessionExpired, markSessionExpired, sessionExpired } from '../src/session/sessionExpiry';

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
const EDIT = { kind: 'edit', areaId: 'a-1', rev: 3, changed: { description: { value: '설명 고침', base: '설명' }, owner: { value: 'u-2', base: '' } } } as const;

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

describe('[TP6G7D-03] 세션 만료(401)로 확인된 경우에만 보관 사유 — 주소(/login)로 판정하지 않는다', () => {
  beforeEach(() => clearSessionExpired());
  it('401(만료 · 회수 · 인증 없음)의 인증 분기는 만료 표지를 세운다', () => {
    for (const code of ['SESSION_EXPIRED', 'SESSION_REVOKED', 'AUTH_REQUIRED']) {
      clearSessionExpired();
      expect(authRedirect(401, { code, message: 'x' }, '/system?system=CRM')?.to).toMatch(/^\/login\?/);
      expect(sessionExpired(), code).toBe(true);
    }
  });
  it('비밀번호 변경 전용 세션 403 · 권한 403 · 500은 /login · 오류 화면으로 가도 표지가 없다', () => {
    expect(authRedirect(403, { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: 'x' }, '/system?system=CRM')?.to).toBe('/login?from=%2Fsystem%3Fsystem%3DCRM');
    expect(sessionExpired()).toBe(false);
    authRedirect(403, { code: 'FORBIDDEN', message: 'x' }, null);
    authRedirect(500, { code: 'SERVER_INTERNAL', message: 'x' }, null);
    expect(sessionExpired()).toBe(false);
  });
  it('표지는 지울 때까지 남는다(나 확인 성공 때 지움)', () => {
    markSessionExpired();
    expect(sessionExpired()).toBe(true);
    clearSessionExpired();
    expect(sessionExpired()).toBe(false);
  });
});

describe('[TP6G7D-01] 정보 창은 바꾼 칸만(+ 그때 기준 값 · rev) 보관, 되살릴 때 나머지는 최신 서버 값', () => {
  const BASE = { name: '인사관리', description: '인사 · 급여', owner: 'tmod' as string | null, rev: 1 };
  it('이름만 고쳤으면 이름 칸만 담는다 — 설명 · 담당은 담지 않음', () => {
    expect(editDraftOf('a1', BASE, { name: '인사', description: '인사 · 급여', owner: 'tmod' })).toEqual({
      kind: 'edit',
      areaId: 'a1',
      rev: 1,
      changed: { name: { value: '인사', base: '인사관리' } },
    });
  });
  it('바꾼 칸이 없으면 null(앞뒤 빈칸만 다른 이름 · 빈 담당 = 담당 없음)', () => {
    expect(editDraftOf('a1', BASE, { name: ' 인사관리 ', description: '인사 · 급여', owner: 'tmod' })).toBeNull();
    expect(editDraftOf('a1', { ...BASE, owner: null }, { name: '인사관리', description: '인사 · 급여', owner: '' })).toBeNull();
  });
  it('담당을 비우면 담당 칸(기준 = 그때 담당)', () => {
    expect(editDraftOf('a1', BASE, { name: '인사관리', description: '인사 · 급여', owner: '' })?.changed).toEqual({ owner: { value: '', base: 'tmod' } });
  });
  it('되살림 — 그사이 남이 설명 · 담당을 바꿨으면 그 값으로 채우고 기준 = 최신(rev 포함) → 저장은 이름만', () => {
    const d = editDraftOf('a1', BASE, { name: '인사', description: '인사 · 급여', owner: 'tmod' })!;
    const latest = { ...BASE, description: '남이 쓴 설명', owner: null, rev: 2 };
    const r = restoreEdit(latest, d);
    expect(r.form).toEqual({ name: '인사', description: '남이 쓴 설명', owner: '' });
    expect(r.base).toEqual(latest);
    expect(infoPatch(r.base, r.form)).toEqual({ name: '인사' });
  });
  it('되살림 — 바꾼 칸을 그사이 남도 바꿨으면 기준 = 보관한 기준 값 · rev(저장 → 409 충돌 처리), 내 값은 그대로', () => {
    const d = editDraftOf('a1', BASE, { name: '인사', description: '인사 · 급여', owner: 'tmod' })!;
    const latest = { ...BASE, name: '인사부', description: '남이 쓴 설명', rev: 2 };
    const r = restoreEdit(latest, d);
    expect(r.form).toEqual({ name: '인사', description: '남이 쓴 설명', owner: 'tmod' });
    expect(r.base).toEqual({ ...latest, name: '인사관리', rev: 1 });
  });
  it('담당 칸 충돌(보관 기준 담당 없음 → 최신 담당 있음)', () => {
    const d = editDraftOf('a1', { ...BASE, owner: null }, { name: '인사관리', description: '인사 · 급여', owner: 'u-9' })!;
    const r = restoreEdit({ ...BASE, owner: 'u-7', rev: 4 }, d);
    expect(r.form.owner).toBe('u-9');
    expect(r.base).toMatchObject({ owner: null, rev: 1 });
  });
  it('모양이 다른 정보 창 보관 값(바꾼 칸 없음 · rev 없음 · 옛 모양)은 지운다', () => {
    const s = mem();
    const k = areaDraftKey('u-1', 'CRM', { kind: 'edit', areaId: 'a-1' });
    for (const draft of [
      { kind: 'edit', areaId: 'a-1', rev: 1, changed: {} },
      { kind: 'edit', areaId: 'a-1', changed: { name: { value: 'x', base: 'y' } } },
      { kind: 'edit', areaId: 'a-1', rev: 1, changed: { name: { value: 'x' } } },
      { kind: 'edit', areaId: 'a-1', name: '고객', description: '설명', owner: 'u-2' },
    ]) {
      s.setItem(k, JSON.stringify({ at: T0, draft }));
      expect(takeAreaDraft(s, 'u-1', 'CRM', T0)).toBeNull();
      expect(s.map.size).toBe(0);
    }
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
