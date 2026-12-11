/**
 * 후보 큐(SC-14) 순수 규칙 — 목업 docs/ux/mockups/candidates.html의 문구 · 주소 · 실패 안내.
 * 상태는 서버가 준 것(rules candState)을 그대로 쓴다 — 화면에서 다시 계산하지 않는다.
 */
import type { CandKind, CandPlace, CandState, CandStandard, Candidate, CandidateDetail, CandidatePage } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { failureText } from '../../session/failure';

export type StateFilter = 'all' | CandState;
export const STATE_LABEL: Readonly<Record<StateFilter, string>> = { all: '전체', open: '대기', converting: '신청 전환', done: '등록 완료', rejected: '반려', guided: '기존 표준어 안내' };
/** 칩 순서(목업 FS) */
export const FILTERS: readonly StateFilter[] = ['all', 'open', 'converting', 'done', 'rejected', 'guided'];
export const STATE_BADGE: Readonly<Record<CandState, string>> = { open: '', converting: 'b-info', done: 'b-success', rejected: 'b-danger', guided: '' };
export const KIND_LABEL: Readonly<Record<CandKind, string>> = { word: '단어', term: '용어' };
export const SRC_LABEL: Readonly<Record<CandStandard['src'], string>> = { common: '공통', org: '기관' };
export const badgeCls = (s: CandState): string => (STATE_BADGE[s] ? `badge ${STATE_BADGE[s]}` : 'badge');

/* ---------- 주소 ---------- */
export interface CandUrl {
  f: StateFilter;
  sel: string | null;
  /** ?c= — 알림 링크. 그 후보의 상태 필터로 연다 */
  c: string | null;
}
/** 주소의 f는 상태 이름(한글)으로 — 모르는 값 · 없음 = 대기 */
export function readUrl(search: string): CandUrl {
  const p = new URLSearchParams(search);
  const f = FILTERS.find((k) => STATE_LABEL[k] === p.get('f')) ?? 'open';
  return { f, sel: p.get('sel') || null, c: p.get('c') || null };
}
/** 이 화면 키만 맞춘다 — 대기는 생략, c는 옛 키라 지운다 */
export function writeUrl(search: string, f: StateFilter, sel: string | null): string {
  const p = new URLSearchParams(search);
  p.delete('c');
  if (f === 'open') p.delete('f');
  else p.set('f', STATE_LABEL[f]);
  if (sel) p.set('sel', sel);
  else p.delete('sel');
  const s = p.toString();
  return s ? `?${s}` : '';
}
export const inFilter = (f: StateFilter, s: CandState): boolean => f === 'all' || f === s;

/* ---------- 목록 ---------- */
export const countText = (f: StateFilter, total: number, all: number): string => (f === 'open' ? `${total}건` : `${all}건 중 ${total}건`);
export type Empty = 'done' | 'first' | 'none';
export const emptyKind = (f: StateFilter, counts: CandidatePage['counts']): Empty => (counts.all === 0 ? 'first' : f === 'open' ? 'done' : 'none');
/** 열 수 있는 신청번호 — 볼 수 없는 신청은 번호 없이(null) */
export const docIdOf = (c: Pick<Candidate, 'doc'>): string | null => (c.doc?.visible && c.doc.id ? c.doc.id : null);
export const docHref = (id: string): string => `/approvals?doc=${encodeURIComponent(id)}`;

/* ---------- 상세 ---------- */
export const abbrText = (abbr: string): string => (abbr ? `제안 약어 ${abbr}` : '제안 약어 없음 — 전환할 때 정합니다');
/** 위치 칸 — href가 null이면 열 수 없는 위치(조회 범위 밖) */
export function placeView(p: CandPlace): { text: string; href: string | null } {
  if (!p.areaId) return { text: `${p.systemName ?? '다른 시스템'} › ${p.entName}`, href: null };
  return { text: `${p.areaName ?? ''} › ${p.entName}`, href: `/model?area=${encodeURIComponent(p.areaId)}${p.entId ? `&focus=${encodeURIComponent(p.entId)}` : ''}` };
}
export const personName = (p: { id: string; name: string | null }): string => p.name ?? p.id;
export const requesterText = (c: Pick<CandidateDetail, 'requesters'>): string => c.requesters.map(personName).join(' · ');

/* ---------- 반려 · 안내 창 ---------- */
export const WHY_NEED = '사유를 입력해야 합니다';
export const stdOption = (s: CandStandard, kind: CandKind): string => `${s.name} ${s.abbr} (${SRC_LABEL[s.src]} ${KIND_LABEL[kind]})`;
export const guideMsg = (name: string, s: CandStandard): string => `‘${name}’ 대신 같은 뜻의 ${SRC_LABEL[s.src]} 표준 ‘${s.name}(${s.abbr})’를 쓰세요. 표준 맞추기에서 바로 바꿀 수 있습니다.`;
/** 조사 ‘으로/로’(목업 josa — 받침이 있고 ㄹ이 아니면 ‘으로’, 한글이 아니면 ‘로’) */
export function ro(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return '로';
  const b = (c - 0xac00) % 28;
  return b && b !== 8 ? '으로' : '로';
}
export const guideNote = (c: Pick<CandidateDetail, 'requesters' | 'placeCount'>, s: CandStandard): string => `요청자 ${c.requesters.length}명 · 발생 위치 ${c.placeCount}곳에 ‘${s.name}${ro(s.name)} 바꾸기’ 제안이 붙습니다.`;

/* ---------- 처리 결과 ---------- */
export const decidedText = (name: string, what: 'rejected' | 'guided', n: number): string => `${name}: ${STATE_LABEL[what]} — 요청자 ${n}명에게 알림`;
export const linkedText = (name: string, doc: string): string => `${name} 후보를 ${doc}에 연결했습니다`;
export const STALE_TEXT = '그사이 후보가 바뀌어 처리하지 않았습니다';
/** 409 뒤 — 새 내용을 실제로 읽은 다음에만 쓰는 안내 · 읽는 중 · 읽기 실패 */
export const REREAD_TEXT = '최신 내용을 다시 읽었습니다 — 확인하고 다시 처리하세요';
export const REREADING_TEXT = '최신 내용을 읽는 중입니다';
export const REREAD_FAILED_TEXT = '최신 내용을 읽지 못했습니다 — 다시 읽은 뒤 처리할 수 있습니다';

/** 처리 실패 — text 안내, reload = 다시 읽기, close = 열린 창 닫기(더는 처리할 수 없음) */
export function decideFailure(status: number, e: ApiError): { text: string; reload: boolean; close: boolean } {
  if (status === 409 && e.code === 'CONFLICT_STALE_REVISION') return { text: STALE_TEXT, reload: true, close: false };
  if (status === 409 && e.code === 'CONFLICT_STATE') {
    const reason = (e.detail as { reason?: unknown } | undefined)?.reason;
    if (reason === 'doc') return { text: '이 신청에는 연결할 수 없습니다 — 그사이 신청이 끝났거나 항목이 바뀌었습니다', reload: true, close: true };
    if (reason === 'standard') return { text: '안내할 표준이 더는 사용 중이 아닙니다 — 다시 확인하세요', reload: true, close: true };
    return { text: '그사이 다른 사람이 이 후보를 처리했습니다', reload: true, close: true };
  }
  if (status === 404) return { text: '후보를 찾을 수 없습니다', reload: true, close: true };
  if (status === 403) return { text: e.message, reload: true, close: true };
  return { text: failureText('처리', e), reload: false, close: false };
}
