import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AUDITOR_VIEW_SCOPE_NOTE, PERMS, PERM_IDS, PERM_UI_NOTES, permUiNote } from '../src/index.js';

/**
 * [F-1429] T-P5-001 — 권한표 화면 참고 문구(PERM_UI_NOTES)를 목업 PERMS note(assets/app.js 81 ~ 112줄)와 같게 + 감리 조회 범위 문구.
 * PERMS 자체(id · 역할 · 범위 · note)는 그대로 — 권한 검사 표 rbac-matrix.md가 PERMS.note를 싣기 때문에 화면 문구는 따로 둔다.
 */
const APP = readFileSync(fileURLToPath(new URL('../../../docs/ux/mockups/assets/app.js', import.meta.url)), 'utf8');
const mockNotes = (): Record<string, string> => {
  const at = APP.indexOf('const PERMS = [');
  const block = APP.slice(at, APP.indexOf('window.PERMS', at));
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/id: '([^']+)'[^}]*?note: '([^']*)'/g)) out[m[1]!] = m[2]!;
  return out;
};

describe('[F-1429] PERMS 참고 문구 · 감리 조회 범위', () => {
  it('[F-1429] 목업에 note가 있는 권한은 PERMS note가 목업 글자 그대로', () => {
    const notes = mockNotes();
    expect(Object.keys(notes).length).toBeGreaterThanOrEqual(25);
    for (const [id, note] of Object.entries(notes)) expect(permUiNote(PERMS.find((p) => p.id === id)!), id).toBe(note);
    expect(Object.keys(PERM_UI_NOTES).sort()).toEqual(Object.keys(notes).sort());
    // 목업에 note가 없는 권한은 PERMS.note 그대로(없으면 빈 글)
    expect(permUiNote({ id: 'dict.view', note: '짧은 글' })).toBe('짧은 글');
    expect(permUiNote({ id: 'dict.view' })).toBe('');
  });
  it('[F-1429] 감리 조회 범위(감사 로그 칸 툴팁) — rules auditScopeFilter와 같은 범위를 말한다', () => {
    expect(AUDITOR_VIEW_SCOPE_NOTE).toBe('감리는 기관 관리 기록(설정 · 계정)을 빼고 조회 범위 안의 내려받기 · 공표 · 사전 반영 · 영구 삭제 · 승인 완료된 결재 문서 기록만');
  });
  it('[F-1429] 권한 id 목록 · 역할은 바꾸지 않았다(문구만)', () => {
    expect(PERMS.map((p) => p.id)).toEqual([...PERM_IDS]);
    expect(PERMS.find((p) => p.id === 'audit.view')?.roles).toEqual(['da', 'admin', 'owner', 'auditor']);
    expect(PERMS.find((p) => p.id === 'users')?.roles).toEqual(['admin']);
  });
});
