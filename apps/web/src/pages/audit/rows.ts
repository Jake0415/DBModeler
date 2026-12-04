/**
 * 감사 목록 항목(AuditListItem) → 화면 칸. 값은 바꾸지 않고 글자로만 넘긴다(목업 49줄 FC-07) — 그리는 쪽도 JSX 글자로만.
 * 배지 색은 목업 56 · 59 · 60 · 63 · 64줄 규칙, 종류(kind)는 서버(kinds.ts)가 매긴 그대로.
 */
import type { AuditEventPage, AuditListItem } from '@neodb/api-client';

export interface AuditRowView {
  id: string;
  at: string;
  who: string;
  badge: { text: string; cls: string };
  target: { text: string; href: string | null };
  content: string;
  why: string;
  ip: string;
}

/** 한국 표준시 — 서머타임이 없어 UTC+9 고정(서버 기간 기준과 같은 Asia/Seoul — query.ts 26줄). 브라우저 시간대와 무관 */
const KST_MS = 9 * 60 * 60 * 1000;

/** UTC 시각 → 한국 시간 ‘YYYY-MM-DD HH:mm’(목업 48줄). 읽을 수 없으면 받은 글자 그대로 */
export function fmtAt(at: string): string {
  const ms = Date.parse(at.replace(/(\.\d{3})\d+/, '$1'));
  if (Number.isNaN(ms)) return at;
  return new Date(ms + KST_MS).toISOString().slice(0, 16).replace('T', ' ');
}

function badgeOf(i: AuditListItem): AuditRowView['badge'] {
  if (i.kind === 'self') return { text: '자기 승인', cls: 'badge b-violet' };
  if (i.act.includes('반려') || i.kind === 'purge') return { text: i.act, cls: 'badge b-danger' };
  if (i.act.includes('공표')) return { text: i.act, cls: 'badge b-violet' };
  if (i.act.includes('역할')) return { text: i.act, cls: 'badge b-warning' };
  return { text: i.act, cls: 'badge' };
}

export function toRow(i: AuditListItem): AuditRowView {
  return {
    id: i.id,
    at: fmtAt(i.at),
    who: i.actor.name || i.actor.id || '—',
    badge: badgeOf(i),
    // 결재 문서 번호만 결재함 링크(목업 50줄)
    target: { text: i.target, href: i.target.startsWith('REQ-') ? `/approvals?doc=${encodeURIComponent(i.target)}` : null },
    content: i.changed.join(' · ') || '—',
    why: i.why,
    ip: i.ip || '—',
  };
}

/** 이어 받은 페이지를 한 목록으로 — 같은 id는 처음 것만 */
export function mergePages(pages: readonly AuditEventPage[]): AuditListItem[] {
  const seen = new Set<string>();
  const out: AuditListItem[] = [];
  for (const p of pages)
    for (const i of p.items) {
      if (seen.has(i.id)) continue;
      seen.add(i.id);
      out.push(i);
    }
  return out;
}
