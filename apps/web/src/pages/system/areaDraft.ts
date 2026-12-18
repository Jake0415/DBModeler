/**
 * 영역 창 입력 보관 · 되살림(F-1203 · D-200) — 새 업무 영역 창 · 영역 정보 수정 창이 열린 채 세션이 끝나면(401 → 로그인 · 만료 안내 화면)
 * 이동 직전 글 칸 값을 이 탭의 sessionStorage에 보관한다. 키 = 계정 id + 시스템 코드 + 창 종류(+ 정보 창은 영역 id).
 * - 같은 계정 · 같은 시스템 화면으로 돌아오면 되살린다(정보 창은 그 영역이 있고 편집할 수 있을 때만 — SystemPage가 판정).
 * - 정보 창은 사용자가 바꾼 칸만(+ 창을 연 때의 기준 값 · rev) 보관하고, 되살릴 때 나머지 칸은 최신 서버 값(TP6G7D-01 — restoreEdit).
 * - 지움: 창을 닫음(저장 · 취소 · 다른 화면 이동) · 다른 계정 로그인(나 확인 성공 지점 — 비밀번호 · SSO 공통, TP6G7D-04) · 24시간 지남 · 깨진 값.
 * - 보관은 세션 만료(401)로 확인된 경우에만 — 이동한 주소가 아니라 session/sessionExpiry 표지로 판정(TP6G7D-02 · 03).
 *   비밀번호 변경 전용 세션 403 · 일반 로그인 이동 · 직접 로그아웃(/error?code=logout)은 보관하지 않는다.
 * 서버 · 계약 · 권한 변경 없음.
 */
export const AREA_DRAFT_PREFIX = 'neodb.areaDraft:';
export const AREA_DRAFT_TTL = 24 * 60 * 60 * 1000;
export const DRAFT_RESTORED = '세션이 끝나기 전에 입력하던 내용을 되살렸습니다';

/** 정보 창 칸 — 담당은 칸 값 그대로(빈 문자열 = 담당 없음) */
export type InfoField = 'name' | 'description' | 'owner';
const INFO_FIELDS: readonly InfoField[] = ['name', 'description', 'owner'];
/** 정보 창 보관 값(TP6G7D-01) — 사용자가 바꾼 칸만: 칸 값 + 창을 연 때의 기준 값, 그때의 rev */
export type EditDraft = { kind: 'edit'; areaId: string; rev: number; changed: Partial<Record<InfoField, { value: string; base: string }>> };
export type AreaDraft = { kind: 'new'; name: string } | EditDraft;
export type DraftStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
type InfoBase = { name: string; description: string; owner: string | null; rev: number };
type InfoForm = { name: string; description: string; owner: string };

/** 칸의 기준 값(담당 없음 = 빈 문자열) */
const baseOf = (a: InfoBase, k: InfoField): string => (k === 'owner' ? (a.owner ?? '') : a[k]);
/** 칸 값이 기준과 다른가 — 저장 차이(areaRules infoPatch)와 같은 비교: 이름은 앞뒤 빈칸 무시, 빈 담당 = 담당 없음 */
const differs = (a: InfoBase, f: InfoForm, k: InfoField): boolean => (k === 'name' ? f.name.trim() !== a.name : f[k] !== baseOf(a, k));

/** 정보 창 보관 값 — 바꾼 칸만(창을 연 때 값과 다른 칸 + 그때의 기준 값 · rev). 바꾼 칸이 없으면 null */
export function editDraftOf(areaId: string, base: InfoBase, form: InfoForm): EditDraft | null {
  const changed: EditDraft['changed'] = {};
  for (const k of INFO_FIELDS) if (differs(base, form, k)) changed[k] = { value: form[k], base: baseOf(base, k) };
  return Object.keys(changed).length ? { kind: 'edit', areaId, rev: base.rev, changed } : null;
}

/**
 * 정보 창 되살림 — 바꾼 칸은 보관 값, 나머지 칸은 최신 서버 값. 비교 기준(base)은 보통 최신 영역(rev 포함)이라 저장은 바꾼 칸만 보낸다.
 * 바꾼 칸을 그사이 서버에서도 바꿨으면(보관한 기준 값 ≠ 최신 값) 기준 = 그 칸의 보관 기준 값 + 보관한 rev → 저장이 409를 받아
 * 기존 충돌 처리(TP2405-01 — 최신 값 다시 읽기 · 내가 고친 칸만 남김 · 같은 문구)로 간다.
 */
export function restoreEdit<T extends InfoBase>(latest: T, d: EditDraft): { base: T; form: InfoForm } {
  const pick = (k: InfoField) => d.changed[k]?.value ?? baseOf(latest, k);
  const form = { name: pick('name'), description: pick('description'), owner: pick('owner') };
  const clash = INFO_FIELDS.filter((k) => d.changed[k] && d.changed[k].base !== baseOf(latest, k));
  if (!clash.length) return { base: latest, form };
  const base: T = { ...latest, rev: d.rev };
  for (const k of clash) {
    const b = d.changed[k]!.base;
    if (k === 'owner') base.owner = b || null;
    else base[k] = b;
  }
  return { base, form };
}

const enc = encodeURIComponent;
const userPart = (userId: string) => `${AREA_DRAFT_PREFIX}${enc(userId)}:`;

export function areaDraftKey(userId: string, systemCode: string, d: { kind: 'new' } | { kind: 'edit'; areaId: string }): string {
  const base = `${userPart(userId)}${enc(systemCode)}:`;
  return d.kind === 'new' ? `${base}new` : `${base}edit:${enc(d.areaId)}`;
}

const str = (v: unknown): v is string => typeof v === 'string';
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
/** 바꾼 칸 — 아는 칸 하나 이상, 칸마다 값 · 기준 값이 문자열 */
function parseChanged(v: unknown): EditDraft['changed'] | null {
  if (!obj(v)) return null;
  const out: EditDraft['changed'] = {};
  for (const [k, c] of Object.entries(v)) {
    if (!(INFO_FIELDS as readonly string[]).includes(k) || !obj(c) || !str(c.value) || !str(c.base)) return null;
    out[k as InfoField] = { value: c.value, base: c.base };
  }
  return Object.keys(out).length ? out : null;
}
function parse(raw: string | null): { at: number; draft: AreaDraft } | null {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw) as { at?: unknown; draft?: Record<string, unknown> };
    const d = v.draft;
    if (typeof v.at !== 'number' || !d) return null;
    if (d.kind === 'new') return str(d.name) ? { at: v.at, draft: { kind: 'new', name: d.name } } : null;
    const changed = d.kind === 'edit' ? parseChanged(d.changed) : null;
    if (changed && str(d.areaId) && typeof d.rev === 'number') return { at: v.at, draft: { kind: 'edit', areaId: d.areaId, rev: d.rev, changed } };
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

/** 보관 값이 하나라도 있나 — 없으면 앱 시작의 나 확인을 보내지 않는다(인쇄 렌더러 · 일회 토큰 화면) */
export function hasAreaDrafts(s: DraftStore): boolean {
  try {
    return draftKeys(s).length > 0;
  } catch {
    return false;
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
