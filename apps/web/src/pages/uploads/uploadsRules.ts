/**
 * 업로드 이력(SC-15) 순수 규칙 — 목업 docs/ux/mockups/uploads.html 45 ~ 87줄.
 * 응답 모양은 계약 조각 packages/api-client/contract/fragments/dict-batch.openapi.json(DictBatch · DictBatchPage · DictBatchDetail).
 * 생성된 클라이언트(operations.gen)에는 T-P3-103 API가 main에 들어간 뒤 실린다 — 그때까지 화면은 api.request로 같은 주소를 부르고 타입은 여기 둔다.
 */
import { DICT_BATCH_KIND_NAME, type DictBatchKind, type DictBatchStateLabel, type DictBatchStatus } from '@neodb/domain';

export type BatchStep = 'da' | 'biz' | 'final' | 'done' | 'rejected' | 'withdrawn';
export interface BatchDocSub {
  new: number;
  chg: number;
  pick: number;
  conflict: number;
  unuse: number;
  hold: number;
  ex: number;
}
export interface BatchDoc {
  id: string;
  step: BatchStep;
  title: string;
  part: number;
  n: number;
  sub: BatchDocSub;
}
export interface BatchCounts {
  new: number;
  chg: number;
  same: number;
  waitSame: number;
  waitDiff: number;
  conflict: number;
  pick: number;
  pre: number;
  err: number;
  missing: number;
}
/** 계약 DictBatch — 화면이 쓰는 칸만 좁히지 않고 그대로 둔다(가짜 서버가 계약 예시를 그대로 돌려준다) */
export interface DictBatch {
  id: string;
  no: string;
  kind: DictBatchKind;
  mode: 'roundtrip' | 'init';
  status: DictBatchStatus;
  state: DictBatchStateLabel;
  by: string;
  byName: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  submittedAt: string | null;
  rowsTotal: number;
  rowsDone: number;
  progress: number;
  counts: BatchCounts | null;
  holdLeft: number;
  errorCode: string | null;
  errorMsg: string | null;
  rev: number;
  fixRev: number;
  lastStep: number;
  fileName: string;
  fileSha256: string;
  fileBytes: number;
  fileType: string;
  encoding: string | null;
  baselineId: string | null;
  checkVer: number;
  dictRev: number;
  parentId: string | null;
  holdNext: string | null;
  basketN: number | null;
  roundTripAt: string | null;
  docs: BatchDoc[];
  /** 재검증 필요 — 목록 응답에만 실린다(상세는 DictBatchDetail.stale) */
  stale?: { what: string; msg: string } | null;
  /** 보류 행 다시 검증 응답에만 — 지금 신청할 수 있는 행 · 아직 앞선 신청을 기다리는 행 수 */
  holdResult?: { ready: number; waiting: number };
}
export interface DictBatchPage {
  items: DictBatch[];
  nextCursor: string | null;
}
export interface DictBatchDetail {
  batch: DictBatch;
  headerMap: unknown;
  stale: { what: string; msg: string } | null;
}

export const UPLOADS_LIMIT = 50;
export const STEP_NAME: Readonly<Record<BatchStep, string>> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인', done: '완료', withdrawn: '회수됨', rejected: '반려됨' };
export const kindName = (k: string): string => DICT_BATCH_KIND_NAME[k as DictBatchKind] ?? k;

/** 상태 칩(목업 22줄) — 값은 화면 상태(DictBatchState), 반려·회수 = 보완 */
export const STATE_CHIPS: ReadonlyArray<readonly [UpState, string]> = [
  ['', '전체'],
  ['임시 저장', '임시 저장'],
  ['신청됨', '신청됨'],
  ['반영됨', '반영됨'],
  ['보완', '반려·회수'],
  ['취소', '취소'],
];
export type UpState = '' | '임시 저장' | '신청됨' | '반영됨' | '보완' | '취소';
const UP_STATES: readonly string[] = STATE_CHIPS.map(([v]) => v);

/** 주소(L-3) — q · f · sel, 예전 딥 링크 b=는 sel 별칭(목업 47줄) */
export interface UpAddr {
  q: string;
  f: UpState;
  sel: string | null;
}
export function readAddr(search: string): UpAddr {
  const p = new URLSearchParams(search);
  const f = p.get('f') ?? '';
  return { q: p.get('q') ?? '', f: (UP_STATES.includes(f) ? f : '') as UpState, sel: p.get('sel') || p.get('b') || null };
}
/** 이 화면 키만 바꾸고 나머지는 그대로 — 빈 값은 지운다. b=는 sel로 옮긴다 */
export function writeAddr(search: string, a: UpAddr): string {
  const p = new URLSearchParams(search);
  p.delete('b');
  const set = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
  set('q', a.q.trim());
  set('f', a.f);
  set('sel', a.sel ?? '');
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** 목업 listMatch(uq, [file, id, docs]) — 대소문자 · 앞뒤 공백 무시 부분 일치 */
export function matches(b: DictBatch, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return [b.fileName, b.no, b.docs.map((d) => d.id).join(' ')].some((s) => s.toLowerCase().includes(t));
}
export const visibleRows = (all: readonly DictBatch[], a: Pick<UpAddr, 'q' | 'f'>): DictBatch[] => all.filter((b) => (!a.f || b.state === a.f) && matches(b, a.q));

/** 목록 머리 건수(목업 51줄) — 걸렀으면 ‘{전체}건 중 n건’ */
export const countText = (all: number, shown: number, filtered: boolean): string => (filtered ? `${all}건 중 ${shown}건` : `${shown}건`);

/** 결과 칸(목업 55줄) — 결과가 없으면 실패 메모 또는 ‘—’ */
export function resultText(b: Pick<DictBatch, 'counts' | 'errorMsg'>): string {
  const c = b.counts;
  if (!c) return b.errorMsg || '—';
  return `신규 ${c.new} · 변경 ${c.chg} · 후보 ${c.pick || 0} · 동일 ${c.same} · 보류 ${c.waitDiff + c.pre} · 오류 ${c.err}`;
}

/** 상태 배지(목업 55줄) */
export function stateBadge(s: DictBatchStateLabel): { cls: string; text: string } {
  const cls = s === '반영됨' ? 'badge b-success' : s === '보완' ? 'badge b-danger' : s === '취소' ? 'badge' : 'badge b-info';
  return { cls, text: s === '보완' ? '반려·회수 — 보완 필요' : s };
}

/** 연결 신청 단계 배지(목업 72줄) */
export const docBadge = (step: BatchStep): string => (step === 'done' ? 'badge b-success' : step === 'rejected' || step === 'withdrawn' ? 'badge b-danger' : 'badge b-info');

/** 검증 · 비교 결과 표(목업 70줄) — 순서 · 이름 그대로 */
export function countRows(c: BatchCounts): Array<[string, number]> {
  return [
    ['신규', c.new],
    ['변경', c.chg],
    ['동일', c.same],
    ['동일 내용 대기', c.waitSame],
    ['다른 내용 대기(보류)', c.waitDiff],
    ['버전 충돌', c.conflict],
    ['후보 선택', c.pick],
    ['선행 승인(보류)', c.pre],
    ['오류', c.err],
    ['파일에서 빠짐', c.missing],
  ].map(([l, n]) => [l as string, (n as number) || 0]);
}

/** 신청한 내용(목업 71줄) — 이 묶음에서 만든 문서의 행 숫자를 더한다(한 묶음이 여러 문서로 이어질 수 있음) */
export function subText(docs: readonly BatchDoc[]): string | null {
  if (!docs.length) return null;
  const s = docs.reduce<BatchDocSub>(
    (a, d) => ({ new: a.new + d.sub.new, chg: a.chg + d.sub.chg, pick: a.pick + d.sub.pick, conflict: a.conflict + d.sub.conflict, unuse: a.unuse + d.sub.unuse, hold: a.hold + d.sub.hold, ex: a.ex + d.sub.ex }),
    { new: 0, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 },
  );
  return `신규 ${s.new} · 변경 ${s.chg + s.conflict} · 후보 ${s.pick} · 사용 중지 ${s.unuse} — 보류 ${s.hold} · 제외 ${s.ex}`;
}

/** 이어서 작업(목업 69줄) — 내가 올린 임시 저장 · 보완 묶음만 */
export const canResume = (b: Pick<DictBatch, 'by' | 'state'>, meId: string): boolean => b.by === meId && (b.state === '임시 저장' || b.state === '보완');
/** 재검증 필요(목업 50줄 expired) — 서버가 준 stale이 있고 임시 저장 · 보완일 때만 */
export const needsRecheck = (b: Pick<DictBatch, 'state'>, stale: unknown): boolean => !!stale && (b.state === '임시 저장' || b.state === '보완');
/** 보류 행 배너(목업 74줄) — 보류가 있고 임시 저장이 아니며 아직 이어지지 않은 묶음 */
export function holdRows(b: Pick<DictBatch, 'counts' | 'state' | 'holdNext'>): number {
  const c = b.counts;
  const n = c ? (c.waitDiff || 0) + (c.pre || 0) : 0;
  return n && b.state !== '임시 저장' && !b.holdNext ? n : 0;
}

/** 시각 — 목업 b.at ‘MM/DD HH:mm’(이 기기 시간대) */
const p2 = (n: number) => String(n).padStart(2, '0');
export function fmtAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/** 파일 내려받기 종류(계약 files/{variant}) */
export type FileVariant = 'original' | 'fixed' | 'applied';
export const FILE_LABEL: Readonly<Record<FileVariant, string>> = { original: '원본', fixed: '보정본', applied: '반영본' };
