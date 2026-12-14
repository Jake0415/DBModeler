/**
 * 감사 목록 항목(AuditListItem) → 화면 칸. 값은 바꾸지 않고 글자로만 넘긴다(목업 49줄 FC-07) — 그리는 쪽도 JSX 글자로만.
 * 배지 색은 목업 56 · 59 · 60 · 63 · 64줄 규칙, 종류(kind)는 서버(kinds.ts)가 매긴 그대로.
 */
import type { AuditEventPage, AuditListItem } from '@neodb/api-client';
import { DICT_PUBLISH_ACT } from '@neodb/domain';

export interface AuditRowView {
  id: string;
  at: string;
  who: string;
  badge: { text: string; cls: string };
  /** title = 링크 툴팁, code = 앞에 고정폭으로 붙일 ID(영구 삭제 ‘ID 이름’) */
  target: { text: string; href: string | null; title: string | null; code: string | null };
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
  // 사전 공표 행은 보라 ‘공표’(목업 60줄)
  if (i.act === DICT_PUBLISH_ACT) return { text: '공표', cls: 'badge b-violet' };
  if (i.kind === 'self') return { text: '자기 승인', cls: 'badge b-violet' };
  if (i.act.includes('반려') || i.kind === 'purge') return { text: i.act, cls: 'badge b-danger' };
  if (i.act.includes('공표')) return { text: i.act, cls: 'badge b-violet' };
  if (i.act.includes('역할')) return { text: i.act, cls: 'badge b-warning' };
  return { text: i.act, cls: 'badge' };
}

/** 결재 감사 대상 ‘{제목}({신청번호})’(apps/api approvals.service audit) — 끝 괄호가 REQ- 일 때만 문서 */
const DOC_TARGET = /^(.*)\((REQ-[^()]+)\)$/s;
/** 사전 공표 감사 대상 ‘제정 n차 공표’(@neodb/domain dictPublishRowName) */
const PUB_TARGET = /^제정 (\d+)차 공표$/;
/** 영구 삭제 감사 대상 ‘{이름} ({ID})’(@neodb/domain dictPurgeAudit) */
const PURGE_TARGET = /^(.*) \(([^()]+)\)$/s;

const docHref = (id: string) => `/approvals?doc=${encodeURIComponent(id)}`;

export function toRow(i: AuditListItem): AuditRowView {
  const base: AuditRowView = {
    id: i.id,
    at: fmtAt(i.at),
    who: i.actor.name || i.actor.id || '—',
    badge: badgeOf(i),
    // 결재 문서 번호만 결재함 링크(목업 50줄)
    target: { text: i.target, href: i.target.startsWith('REQ-') ? docHref(i.target) : null, title: null, code: null },
    content: i.changed.join(' · ') || '—',
    why: i.why,
    ip: i.ip || '—',
  };
  // 공표 행(목업 60 · 61줄): 대상 = 변경 내역의 그 차수 링크, 내용 = 제정차수 +1
  const pub = i.act === DICT_PUBLISH_ACT ? PUB_TARGET.exec(i.target) : null;
  if (pub) return { ...base, target: { text: i.target, href: `/dict-history?pub=${pub[1]}#pub-${pub[1]}`, title: `변경 내역에서 제정 ${pub[1]}차 보기`, code: null }, content: '기관 사전 제정차수 +1' };
  // 영구 삭제 행(목업 64줄): 대상 = ‘ID 이름’
  const purge = i.kind === 'purge' ? PURGE_TARGET.exec(i.target) : null;
  if (purge) return { ...base, target: { text: purge[1]!, href: null, title: null, code: purge[2]! } };
  // 결재 이력 행(목업 56 · 57줄): 대상 = 문서 번호 링크, 내용 = 문서 제목
  const doc = DOC_TARGET.exec(i.target);
  if (doc) return { ...base, target: { text: doc[2]!, href: docHref(doc[2]!), title: null, code: null }, content: doc[1]! };
  return base;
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
