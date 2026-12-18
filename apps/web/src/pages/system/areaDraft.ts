/**
 * 영역 창 입력 보관 · 되살림(F-1203 · D-200) — 새 업무 영역 창 · 영역 정보 수정 창이 열린 채 세션이 끝나면(401 → 로그인 · 만료 안내 화면)
 * 이동 직전 글 칸 값을 이 탭의 sessionStorage에 보관한다. 키 = 계정 id + 시스템 코드 + 창 종류(+ 정보 창은 영역 id).
 * - 같은 계정 · 같은 시스템 화면으로 돌아오면 되살린다(정보 창은 그 영역이 있고 편집할 수 있을 때만 — SystemPage가 판정).
 * - 지움: 창을 닫음(저장 · 취소 · 다른 화면 이동) · 다른 계정 로그인 · 24시간 지남 · 깨진 값.
 * - 사용자가 직접 로그아웃하면(/error?code=logout) 보관하지 않는다 — 세션 끝 이동인지는 이동한 주소로 판정(isSessionEndLeave).
 * 서버 · 계약 · 권한 변경 없음.
 */
export const AREA_DRAFT_PREFIX = 'neodb.areaDraft:';
export const AREA_DRAFT_TTL = 24 * 60 * 60 * 1000;
export const DRAFT_RESTORED = '세션이 끝나기 전에 입력하던 내용을 되살렸습니다';

export type AreaDraft = { kind: 'new'; name: string } | { kind: 'edit'; areaId: string; name: string; description: string; owner: string };
export type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const enc = encodeURIComponent;
const userPart = (userId: string) => `${AREA_DRAFT_PREFIX}${enc(userId)}:`;

export function areaDraftKey(userId: string, systemCode: string, d: { kind: 'new' } | { kind: 'edit'; areaId: string }): string {
  const base = `${userPart(userId)}${enc(systemCode)}:`;
  return d.kind === 'new' ? `${base}new` : `${base}edit:${enc(d.areaId)}`;
}

/** 창이 닫힌 뒤의 주소가 세션 끝 이동인가 — 로그인 화면(401 만료 · 회수 · 변경 전용) · 만료 안내. 직접 로그아웃(code=logout)은 아니다 */
export function isSessionEndLeave(loc: { pathname: string; search: string }): boolean {
  if (loc.pathname === '/login') return true;
  return loc.pathname === '/error' && new URLSearchParams(loc.search).get('code') === 'expired';
}

const str = (v: unknown): v is string => typeof v === 'string';
function parse(raw: string | null): { at: number; draft: AreaDraft } | null {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw) as { at?: unknown; draft?: Record<string, unknown> };
    const d = v.draft;
    if (typeof v.at !== 'number' || !d || !str(d.name)) return null;
    if (d.kind === 'new') return { at: v.at, draft: { kind: 'new', name: d.name } };
    if (d.kind === 'edit' && str(d.areaId) && str(d.description) && str(d.owner))
      return { at: v.at, draft: { kind: 'edit', areaId: d.areaId, name: d.name, description: d.description, owner: d.owner } };
    return null;
  } catch {
    return null;
  }
}

export function keepAreaDraft(s: DraftStore, userId: string, systemCode: string, draft: AreaDraft, now: number): void {
  try {
    s.setItem(areaDraftKey(userId, systemCode, draft), JSON.stringify({ at: now, draft }));
  } catch {
    // 보관소가 가득 차거나 막힘 — 되살림 없이 넘어간다
  }
}

export function dropAreaDraft(s: DraftStore, key: string): void {
  try {
    s.removeItem(key);
  } catch {
    // 막힘 — 24시간 뒤 · 다음 읽기에서 지운다
  }
}

function draftKeys(s: DraftStore): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i += 1) {
    const k = s.key(i);
    if (k?.startsWith(AREA_DRAFT_PREFIX)) out.push(k);
  }
  return out;
}

/** 다른 계정 것 · 24시간 지난 것 · 깨진 것을 지운다(로그인 성공 · 되살리기 전) */
export function dropForeignAreaDrafts(s: DraftStore, userId: string, now: number): void {
  try {
    const mine = userPart(userId);
    for (const k of draftKeys(s)) {
      const v = parse(s.getItem(k));
      if (!k.startsWith(mine) || !v || now - v.at >= AREA_DRAFT_TTL) s.removeItem(k);
    }
  } catch {
    // 막힘 — 넘어간다
  }
}

/** 이 계정 · 이 시스템의 보관 값 중 가장 늦은 것 — 값은 지우지 않는다(창이 닫힐 때 지움) */
export function takeAreaDraft(s: DraftStore, userId: string, systemCode: string, now: number): AreaDraft | null {
  dropForeignAreaDrafts(s, userId, now);
  const pre = `${userPart(userId)}${enc(systemCode)}:`;
  let best: { at: number; draft: AreaDraft } | null = null;
  try {
    for (const k of draftKeys(s)) {
      if (!k.startsWith(pre)) continue;
      const v = parse(s.getItem(k));
      if (v && (!best || v.at > best.at)) best = v;
    }
  } catch {
    return null;
  }
  return best?.draft ?? null;
}

/** 이 탭의 sessionStorage — 쓸 수 없으면 null */
export function draftStore(): DraftStore | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
