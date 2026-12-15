/**
 * 사전 엑셀 일괄(SC-13) 5단계 결과 검토 · 보정 — 목업 docs/ux/mockups/excel-import.html data-step="5"(drawGrid · drawPanel · commitCell · nextErr · undo).
 * - 행은 키셋 쪽(GET rows, 1000행씩)으로 끝까지 받아 메모리에 두고, 표는 보이는 자리만 그린다(가상화 — 10만 행에서도 DOM 행 약 40).
 * - 모든 고치기 · 선택 · 되돌리기는 POST fixes 하나(서버가 결재 재검사와 같은 규칙으로 다시 판정). 미리보기(preview)는 저장 없이 판정만.
 * - 권한: 고치기 · 선택 = dict.request. 없으면 단추 흐리게(aria-disabled) + ‘조회 전용 — 사유’, 누르면 같은 토스트, 표 칸 · 패널 입력은 막는다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import { DICT_BATCH_KIND_NAME, DICT_ROW_STATE_META, dictBaselineOutNote, type CheckPolicy, type DictBatchKind, type DictRowState } from '@neodb/domain';
import { DICT_BATCH_UNDO_MAX } from '@neodb/rules';
import { Icon } from '../../shell/icons';
import { useToast, type ToastAction } from '../../shell/Toast';
import { failureSentence } from '../../session/failure';
import { saveBlob } from '../ddl/outputsPort';
import type { DictBatchPort } from './dictBatchPort';
import type { DictBatch, DictBatchEdit, DictBatchFixSource, DictBatchRow } from './types';
import { localHhmm } from './excelRules';
import {
  CHIP_LABEL,
  CHIP_MAIN,
  CHIP_MORE,
  GRID_COLS,
  NO_FILTER,
  afterVerdict,
  cellView,
  cmpFields,
  errRules,
  fieldLabel,
  filtered,
  frEdits,
  frScope,
  FR_SKIP,
  hint5,
  inverseEdit,
  laterTouches,
  leftText,
  needsLook,
  oneSyllable,
  idAction,
  idDoneToast,
  preOk,
  rowName,
  rowNo,
  rowVis,
  ruleGuide,
  ruleHref,
  ruleLabel,
  suggestFix,
  UNDO_OVERLAP,
  val,
  verdict,
  type ViewFilter,
} from './review';
import { AutoFixDialog, FindReplaceDialog, type AutoItem, type FixPreview, type FrRow, type FrState } from './ReviewDialogs';

/** 고칠 수 있는 칸(contenteditable) — jsdom은 isContentEditable이 없어 속성도 본다 */
const editable = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || t.getAttribute('contenteditable') === 'true');

/** 행 높이(--row, 밀도 기본) · 그리는 여분 — 화면 약 30행 + 위아래 5행 = 약 40행. 실제 높이는 그린 행을 재서 쓴다(밀도 32 · 36 · 44, TP3105-04) */
export const ROW_H = 36;
const HEAD_H = 40;
const OVERSCAN = 5;
/** 밀도 토큰 --row(px) — 행을 아직 재지 못했을 때 */
const cssRow = (): number => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row')) || 0;
const VIEW_ROWS = 30;
/** 쪽 크기(계약 RowLimit 최대) · 고치기 한 번의 최대 edits(계약 maxItems) */
export const PAGE = 1000;
const CHUNK = 1000;
/** 받는 중인 행을 표에 넣는 간격(ms) — 쪽마다 전체 행을 다시 훑지 않게 묶는다. 첫 쪽 · 마지막 쪽 · 실패는 바로(T-P3-113) */
const FLUSH_MS = 400;

interface UndoOp {
  id: number;
  label: string;
  at: string;
  rows: number[];
  inv: DictBatchEdit[];
}
/** 저장 결과 — 실제로 반영된 행 · 서버가 건너뛴 행(사유) */
interface SaveOut {
  rows: DictBatchRow[];
  skipped: Array<{ n: number; why: string }>;
}
/** 되돌리기 기록 이름 — 반영된 행으로 셀 수 있게 함수도 받는다 */
type Label = string | ((applied: readonly DictBatchRow[]) => string);
interface Pending {
  n: number;
  f: string;
  val: string;
  msg: string;
}

export interface ReviewStepProps {
  kind: DictBatchKind;
  batch: DictBatch;
  port: DictBatchPort;
  canWrite: boolean;
  roReason: string;
  /** 저장된 검수 기준(도메인 소수점 기호) — 읽기 전에는 없음 */
  policy?: CheckPolicy | undefined;
  /** 서버가 고친 뒤 묶음(rev · fixRev · counts · 저장 시각) */
  onBatch: (b: DictBatch) => void;
  onHint: (t: string) => void;
  /** 401 · 403(공통 화면) — 처리했으면 true */
  handleAuth: (status: number, error: { code: string; message: string }) => boolean;
  /** 저장 충돌(409 다른 탭 변경 · 행위자 거절) — 페이지가 처리했으면 true(BH-125 · 126) */
  /** part = 앞 요청에서 이미 저장된 행(n) · 부분 저장 안내(head) — 충돌 안내와 함께 보이고 저장 표시도 일부 저장으로(TP3106-R1-03) */
  onConflict?: (r: { status: number; error: { code: string; message: string; detail?: unknown } }, part?: { n: number; head: string }) => boolean;
  chipsRef: RefObject<HTMLDivElement | null>;
  /** 열 때의 보기 필터(결재 재검사 막힘 → 오류 — BH-excel-import-123). 없으면 필터 없음 */
  initFilter?: ViewFilter | undefined;
  /** 열 때 고를 행 번호(겹친 신청 → 그 행 — BH-excel-import-124). 그 행을 읽으면 한 번 고른다 */
  initRow?: number | undefined;
  /**
   * 쓰기를 멈췄나(사용자 바뀜 — 새로고침 전, BH-126) — 요청을 보내기 직전에 다시 읽는다. true면 기다리던 입력(사용 중지 사유)을 보내지 않고 버린다.
   * 페이지가 계정 바뀜으로 이 단계를 내릴 때 정리 함수가 보내지 않게(TP3106-R3-03)
   */
  stopped?: () => boolean;
}

export function ReviewStep(props: ReviewStepProps) {
  const { kind, port, canWrite, roReason } = props;
  const toast = useToast();
  const batchRef = useRef(props.batch);
  batchRef.current = props.batch;
  const id = props.batch.id;

  /* ---- 행 저장소(메모리) ---- */
  const store = useRef<{ rows: DictBatchRow[]; at: Map<number, number> }>({ rows: [], at: new Map() });
  const [ver, setVer] = useState(0);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 받았지만 아직 표에 넣지 않은 행 — 표 · 오류 이동 · 자동 수정 · 남은 확인은 모두 표에 넣은 행(store)만 본다(TP3113-01) */
  const inbox = useRef<DictBatchRow[]>([]);
  /** 행이 바뀌었음을 바로 반영한다(기다리던 쪽도 함께 표에 넣는다) */
  const bump = () => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = null;
    const s = store.current;
    for (const row of inbox.current.splice(0)) {
      if (s.at.has(row.n)) continue;
      s.at.set(row.n, s.rows.length);
      s.rows.push(row);
    }
    setVer((v) => v + 1);
  };
  /** 받은 쪽을 간격을 두고 묶어 반영한다 */
  const bumpSoon = () => {
    flushTimer.current ??= setTimeout(bump, FLUSH_MS);
  };
  /** 받는 중 · 끝(end) · 실패(fail = 사유 문장, cursor = 실패한 쪽 — [다시 시도]는 그 쪽부터, TP3105-05) */
  const [load, setLoad] = useState<{ done: number; total: number; end: boolean; fail: string | null; cursor: string | null }>({ done: 0, total: 0, end: false, fail: null, cursor: null });
  const [err0, setErr0] = useState<number | null>(null);
  const live = useRef(true);
  const loadAc = useRef<AbortController | null>(null);
  const loadFrom = (start: string | null) => {
    loadAc.current?.abort();
    const ac = new AbortController();
    loadAc.current = ac;
    setLoad((l) => ({ ...l, fail: null, cursor: start }));
    void (async () => {
      let cursor = start;
      for (;;) {
        const r = await port.rowsPage(id, cursor, PAGE, ac.signal);
        if (ac.signal.aborted) return;
        if (!r.ok) {
          const msg = failureSentence('결과 행을 다 받지 못했습니다', r.error);
          if (!props.handleAuth(r.status, r.error)) toast(msg, 'danger');
          setLoad((l) => ({ ...l, end: false, fail: msg, cursor }));
          bump();
          return;
        }
        for (const row of r.data.items) inbox.current.push(row);
        const done = store.current.rows.length + inbox.current.length;
        setLoad({ done, total: Math.max(r.data.total, done), end: !r.data.nextCursor, fail: null, cursor: r.data.nextCursor });
        // 첫 쪽은 바로, 사이 쪽은 묶어서, 마지막 쪽은 완료 표시와 함께
        if (cursor === null || !r.data.nextCursor) bump();
        else bumpSoon();
        if (!r.data.nextCursor) return;
        cursor = r.data.nextCursor;
      }
    })().catch((e: unknown) => {
      // 화면이 닫히거나 다시 받으면 우리가 취소한 요청이 AbortError로 온다 — 그것만 조용히 넘긴다(T-P3-117)
      if (!(ac.signal.aborted && (e as { name?: unknown } | null)?.name === 'AbortError')) throw e;
    });
  };
  useEffect(() => {
    live.current = true;
    store.current = { rows: [], at: new Map() };
    inbox.current = [];
    setErr0(batchRef.current.counts?.err ?? null);
    loadFrom(null);
    return () => {
      live.current = false;
      loadAc.current?.abort();
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flushTimer.current = null;
    };
  }, [id, port]);
  const rows = store.current.rows;
  const rowOf = (n: number): DictBatchRow | undefined => {
    const i = store.current.at.get(n);
    return i == null ? undefined : store.current.rows[i];
  };
  const put = (list: readonly DictBatchRow[]) => {
    const s = store.current;
    for (const r of list) {
      const i = s.at.get(r.n);
      if (i == null) {
        s.at.set(r.n, s.rows.length);
        s.rows.push(r);
      } else s.rows[i] = r;
    }
    bump();
  };

  /* ---- 거르기 · 선택 · 되돌리기 ---- */
  const [vf, setVf] = useState<ViewFilter>(props.initFilter ?? NO_FILTER);
  const [lastRows, setLastRows] = useState<Set<number> | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const undoRef = useRef<UndoOp[]>([]);
  const undoSeq = useRef(0);
  const [, setUndoN] = useState(0);
  const undoStack = undoRef.current;
  const vis = useMemo(() => rows.filter((r) => rowVis(r, vf, lastRows)), [rows, ver, vf, lastRows]);
  /** 보이는 범위(vis)가 바뀔 때마다 오르는 번호 — 행 수가 같은 다른 범위도 가려낸다(F-1074) */
  const visSeq = useRef({ vis, n: 0 });
  if (visSeq.current.vis !== vis) visSeq.current = { vis, n: visSeq.current.n + 1 };
  const cur = useMemo(() => (sel == null ? undefined : vis.find((r) => r.n === sel)) ?? vis[0] ?? null, [vis, sel]);
  const counts = props.batch.counts;
  // 전체 행을 훑는 값은 행이 바뀔 때(ver)만 다시 센다 — 스크롤 · 진행 문구로 다시 그릴 때는 훑지 않는다(T-P3-113)
  const errs = useMemo(() => rows.filter((r) => r.st === 'err'), [rows, ver]);
  const rules = useMemo(() => errRules(errs), [errs]);
  const autos = useMemo(() => errs.filter((r) => rowVis(r, vf, lastRows) && suggestFix(kind, r, props.policy)?.auto), [errs, vf, lastRows, kind, props.policy]);
  const errN = counts?.err ?? errs.length;
  const left = useMemo(() => (counts ? leftText(rows, counts) : ''), [rows, ver, counts]);
  useEffect(() => {
    props.onHint(hint5(canWrite, roReason, errN, left));
  }, [canWrite, roReason, errN, left]);

  /* ---- 가상화 표 ---- */
  const scroller = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  /** 실제 행 · 머리 높이(밀도 설정 --row 32 · 36 · 44) — 그린 첫 행과 머리를 재고, 못 재면 --row 토큰, 그것도 없으면 기본 */
  const [dim, setDim] = useState({ row: ROW_H, head: HEAD_H });
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const tr = el.querySelector<HTMLElement>('#grid-body tr[data-n]');
    const th = el.querySelector<HTMLElement>('#grid-head');
    const row = Math.round(tr?.getBoundingClientRect().height ?? 0) || Math.round(cssRow()) || ROW_H;
    const head = Math.round(th?.getBoundingClientRect().height ?? 0) || HEAD_H;
    if (row !== dim.row || head !== dim.head) setDim({ row, head });
  });
  const rowH = dim.row;
  const head = dim.head;
  /** 보이는 높이 — 배치가 어긋나 상자가 전체 행 높이로 늘어나도 창 높이까지만 본다(모든 행을 그리지 않게, T-P3-113) */
  const viewH = () => {
    const h = scroller.current?.clientHeight;
    return h ? Math.min(h, window.innerHeight) : VIEW_ROWS * rowH;
  };
  // 거르기 · 검색으로 행이 줄면 앞서 내린 스크롤이 남은 행을 넘는다 — 끝 행까지로 묶는다(T-P3-117). 높이가 줄면 브라우저가 실제 스크롤도 맞춘다
  const topRow = Math.floor(Math.min(top, Math.max(0, head + vis.length * rowH - viewH())) / rowH);
  const first = Math.max(0, topRow - OVERSCAN);
  const last = Math.min(vis.length, topRow + Math.ceil(viewH() / rowH) + OVERSCAN);
  /** 고른 행이 보이게 스크롤(머리 고정 높이만큼 빼고) */
  const reveal = (i: number) => {
    const el = scroller.current;
    if (!el) return;
    const y = i * rowH;
    const h = viewH() - head;
    let t = el.scrollTop;
    if (y < t) t = y;
    else if (y + rowH > t + h) t = y + rowH - h;
    if (t !== el.scrollTop) {
      el.scrollTop = t;
      setTop(t);
    }
  };
  const focusReq = useRef<{ n: number; cell?: boolean } | null>(null);
  useEffect(() => {
    const q = focusReq.current;
    if (!q) return;
    focusReq.current = null;
    const tr = document.querySelector<HTMLElement>(`#grid-body tr[data-n="${q.n}"]`);
    const td = q.cell ? tr?.querySelector<HTMLElement>('td[contenteditable="true"]') : null;
    if (td) return td.focus();
    if (q.cell) {
      const act = document.querySelector<HTMLElement>('#pn-row #apply-fix:not([disabled])');
      if (act) return act.focus();
    }
    (tr ?? document.querySelector<HTMLElement>('#grid-body tr[data-n]'))?.focus();
  });
  const select = (n: number, focus = true, cell = false) => {
    setSel(n);
    const i = vis.findIndex((r) => r.n === n);
    if (i >= 0) reveal(i);
    if (focus) focusReq.current = { n, cell };
  };
  // 열 때 고를 행(BH-excel-import-124) — 그 행을 읽은 뒤 한 번만
  const initRowDone = useRef(false);
  useEffect(() => {
    const n = props.initRow;
    if (initRowDone.current || n == null || !rowOf(n)) return;
    initRowDone.current = true;
    select(n);
  });
  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, i: number) => {
    if (editable(e.target)) return;
    const page = Math.max(1, Math.floor((viewH() - head) / rowH) - 1);
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'PageDown' ? i + page : e.key === 'PageUp' ? i - page : e.key === 'Home' ? 0 : e.key === 'End' ? vis.length - 1 : null;
    if (e.key === 'Enter') {
      e.preventDefault();
      select(vis[i]!.n);
      return;
    }
    if (to == null) return;
    e.preventDefault();
    const j = Math.max(0, Math.min(vis.length - 1, to));
    if (vis[j]) select(vis[j].n);
  };

  /* ---- 서버 호출(고치기 · 미리보기) ---- */
  /**
   * 고치기 · 미리보기 요청은 한 줄로 차례대로 보낸다(TP3105-03) — 앞 요청이 돌려준 rev를 다음 요청의 If-Match로 쓰므로 겹쳐 충돌하지 않는다.
   * 사용 중지 사유처럼 입력이 멈추면 저장하는 것도 이 줄에 선다.
   */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = <T,>(fn: () => Promise<T>): Promise<T> => {
    const p = queue.current.then(fn, fn);
    queue.current = p.catch(() => undefined);
    return p;
  };
  const propsRef = useRef(props);
  propsRef.current = props;
  /** 서버가 고친 뒤 묶음(rev · fixRev · counts) — 화면을 떠난 뒤에도 상위 화면에는 알린다 */
  const takeBatch = (d: { rev: number; fixRev: number; counts: DictBatch['counts'] }) => {
    const b = { ...batchRef.current, rev: d.rev, fixRev: d.fixRev, counts: d.counts, updatedAt: new Date().toISOString() };
    batchRef.current = b;
    propsRef.current.onBatch(b);
  };
  const fail = (head0: string, r: { status: number; error: { code: string; message: string; detail?: unknown } }, part?: { n: number; head: string }) => {
    // 저장 충돌(다른 탭 변경 · 사용자 바뀜)은 페이지가 안내하고 하단 저장 표시를 바꾼다(BH-125 · 126 — TP3106-05).
    // 앞 요청이 저장된 부분 저장이면 저장된 행 수도 함께 넘겨 충돌 안내가 부분 저장 안내를 삼키지 않게 한다(TP3106-R1-03)
    if (propsRef.current.onConflict?.(r, part)) return;
    if (r.status !== 403 && props.handleAuth(r.status, r.error)) return;
    toast(r.status === 403 && r.error.message.trim() && r.error.message.split(/\.\s+/).length < 3 ? `${head0}. ${r.error.message}` : failureSentence(head0, r.error), 'danger');
  };
  const roToast = () => toast(`조회 전용 — ${roReason}`, 'info');
  const preview = useCallback(
    async (source: DictBatchFixSource, edits: DictBatchEdit[]): Promise<FixPreview | null> => {
      const out: FixPreview = { rows: new Map(), skipped: new Map() };
      for (let i = 0; i < edits.length; i += CHUNK) {
        const r = await enqueue(() => port.fixes(id, batchRef.current.rev, { source, preview: true, edits: edits.slice(i, i + CHUNK) }));
        if (!r.ok) {
          fail('검사하지 못했습니다', r);
          return null;
        }
        for (const s of r.data.skipped ?? []) out.skipped.set(s.n, s.why);
        for (const x of r.data.rows) if (!out.skipped.has(x.n)) out.rows.set(x.n, x);
      }
      return out;
    },
    [id, port],
  );
  /** 건너뛴 행 안내 — ‘n행은 건너뜀(첫 행 사유)’ */
  const skipNote = (sk: SaveOut['skipped']): string => {
    if (!sk.length) return '';
    const r0 = rowOf(sk[0]!.n);
    return ` · ${sk.length}행은 건너뜀(${r0 ? `${rowNo(r0)}행 ` : ''}${sk[0]!.why}${sk.length > 1 ? ' 등' : ''})`;
  };
  /** 되돌리기 기록 — 실제로 반영된 행만(TP3105-01 · 02) */
  const record = (label0: Label, before: Map<number, DictBatchRow | undefined>, applied: DictBatchRow[]) => {
    if (!applied.length) return;
    const label = typeof label0 === 'function' ? label0(applied) : label0;
    const inv = applied.map((a) => (before.get(a.n) ? inverseEdit(before.get(a.n)!, a, kind) : null)).filter((x): x is DictBatchEdit => !!x);
    undoRef.current.push({ id: ++undoSeq.current, label, at: localHhmm(new Date().toISOString()), rows: applied.map((a) => a.n), inv });
    // 최근 DICT_BATCH_UNDO_MAX개만(목업 pushUndo) — 서버의 약어 편집 전 상태 기록(@abbrPrev)도 같은 상한이라 넘친 작업은 둘 다 잊는다(TP4002b-R06)
    if (undoRef.current.length > DICT_BATCH_UNDO_MAX) undoRef.current.shift();
    setUndoN(undoRef.current.length);
    setLastRows(new Set(applied.map((a) => a.n)));
  };
  /**
   * 저장(재판정) — 차례 줄에 서서 1000행씩 보낸다. 반영된 행만 되돌리기 기록에 남기고 돌려준다.
   * - 서버가 건너뛴 행(skipped)은 반영 건수 · 되돌리기에서 빼고 사유를 돌려준다. 모두 건너뛰면 사유를 알리고 null.
   * - 뒤 요청이 실패하면 앞에서 저장된 행은 되돌리기 기록에 남기고 부분 저장을 알린 뒤 null(07 E3).
   */
  const save = (source: DictBatchFixSource, edits: DictBatchEdit[], label: Label | null): Promise<SaveOut | null> => {
    if (!canWrite) {
      roToast();
      return Promise.resolve(null);
    }
    if (!edits.length) return Promise.resolve(null);
    flushWhy();
    return enqueue(() => saveNow(source, edits, label));
  };
  /** 저장 본문 — 차례 줄 안에서만 부른다(save · undo) */
  const saveNow = async (source: DictBatchFixSource, edits: DictBatchEdit[], label: Label | null): Promise<SaveOut | null> => {
    const before = new Map(edits.map((e) => [e.n, rowOf(e.n)]));
    const applied: DictBatchRow[] = [];
    const skipped: SaveOut['skipped'] = [];
    for (let i = 0; i < edits.length; i += CHUNK) {
      // 차례(또는 앞 묶음 응답)를 기다리는 사이 사용자가 바뀌어 잠겼으면 보내지 않는다 — 저장 · 되돌리기 공통(BH-126)
      if (propsRef.current.stopped?.()) return null;
      const r = await port.fixes(id, batchRef.current.rev, { source, edits: edits.slice(i, i + CHUNK) });
      if (!r.ok) {
        if (!live.current) return null;
        put(applied);
        if (label) record(label, before, applied);
        const head = applied.length ? `${edits.length}행 중 ${applied.length}행만 저장했습니다 — 나머지 ${edits.length - applied.length}행은 저장하지 않았습니다${label ? '(저장된 행은 [되돌리기]로 되돌릴 수 있습니다)' : ''}` : '저장하지 않았습니다';
        fail(head, r, applied.length ? { n: applied.length, head } : undefined);
        return null;
      }
      const sk = r.data.skipped ?? [];
      const skipSet = new Set(sk.map((s) => s.n));
      skipped.push(...sk);
      applied.push(...r.data.rows.filter((x) => !skipSet.has(x.n)));
      takeBatch(r.data);
    }
    if (!live.current) return null;
    put(applied);
    if (label) record(label, before, applied);
    if (!applied.length && skipped.length) {
      toast(`바꾸지 않았습니다 — ${skipNote(skipped).slice(3)}`, 'info');
      return null;
    }
    return { rows: applied, skipped };
  };
  /**
   * 되돌리기 — 대상 고르기부터 기록 지우기까지를 저장과 같은 차례 줄에서 처리한다(TP3105-R1-01 · R2-01 · 07 E3 작업별 되돌리기).
   * 대상 고르기 규칙(두 경로):
   * - 도구 줄 [되돌리기] · Ctrl+Z(target 없음) = 실행 시점의 마지막 작업. 연달아 눌러도 앞 되돌리기가 끝난 뒤의 맨 위 작업을 고르므로
   *   같은 작업을 두 번 보내거나 앞 작업 기록을 지우지 않는다.
   * - 토스트 [실행 취소](target = 그 토스트의 작업 ID) = 그 작업만. 판정은 차례 줄 안 실행 직전에만, 이 차례로 한다(D-102 · TP3105-R3-01 · R4-01):
   *   1) 대상이 이미 되돌려졌거나 기록에 없음 → 아무것도 하지 않는다.
   *   2) 뒤 작업(누를 때 저장 대기 · 이미 저장 끝 모두)이 그 작업이 바꾼 칸을 다시 바꿨음 → 보내지 않고 알림만, 기록은 그대로.
   *   3) 그 밖 → 그 작업만 되돌린다(뒤에 다른 칸 작업이 있어도).
   */
  const undo = (target?: number) => {
    if (!canWrite) return roToast();
    if (target === undefined && !undoRef.current.length) return toast('되돌릴 작업이 없습니다', 'info');
    // 입력 중인 사용 중지 사유 저장을 앞당기지 않는다 — 판정에서 막힐 수 있고, 사유는 되돌리기 대상이 아니라 제 때(400ms · 칸 떠남) 저장된다(F-1086)
    void enqueue(() => undoNow(target));
  };
  const undoNow = async (target?: number) => {
    // 차례를 기다리는 사이 사용자가 바뀌어 잠겼으면 판정 · 안내도 하지 않는다(BH-126)
    if (propsRef.current.stopped?.()) return;
    const st = undoRef.current;
    const at = target === undefined ? st.length - 1 : st.findIndex((o) => o.id === target);
    const op = st[at];
    if (!op) return target === undefined ? toast('되돌릴 작업이 없습니다', 'info') : undefined;
    // 토스트 [실행 취소]: 뒤 작업(누른 뒤 끝난 저장 대기 작업 포함)이 같은 칸을 다시 바꿨으면 막고 기록은 그대로 둔다(D-102)
    if (target !== undefined && laterTouches(kind, st, at)) return toast(UNDO_OVERLAP, 'info');
    if (op.inv.length) {
      const done = await saveNow('undo', op.inv, null);
      if (!done) return;
    }
    const i = undoRef.current.findIndex((o) => o.id === op.id);
    if (i >= 0) undoRef.current.splice(i, 1);
    if (!live.current) return;
    setUndoN(undoRef.current.length);
    setPending(null);
    setLastRows(new Set(op.rows));
    if (sel != null) focusReq.current = { n: sel };
    toast(`되돌렸습니다 — ${op.label}${undoRef.current.length ? ` · 남은 작업 ${undoRef.current.length}개` : ''}`, 'info');
  };
  /**
   * 고친 뒤 토스트 + [실행 취소](목업 afterEdit — 그 작업 ID만 되돌린다, TP3105-R2-01).
   * 누를 때는 미리 판정하지 않는다 — 판정은 차례 줄 안 실행 직전 한 곳(undoNow, D-102 · TP3105-R4-01).
   */
  const afterEdit = (msg: string, canUndo = true) => {
    const my = undoSeq.current;
    if (sel != null) focusReq.current = { n: sel };
    if (!canUndo) return toast(msg, 'success');
    const act: ToastAction = { label: '실행 취소', fn: () => undo(my) };
    toast(msg, 'success', [act]);
  };

  /* ---- 칸 보정(E-08) ---- */
  const [pending, setPending] = useState<Pending | null>(null);
  const cellmsg = pending ? `${rowNo(rowOf(pending.n)!)}행 ${fieldLabel(kind, pending.f)} ‘${pending.val}’ — ${pending.msg}. 저장하지 않았습니다 · 고친 뒤 Enter, 파일 값으로 되돌리려면 Esc` : '';
  const committing = useRef(false);
  const commitCell = async (td: HTMLElement, how: 'enter' | 'blur') => {
    const n = Number(td.dataset.n);
    const f = td.dataset.f!;
    const r = rowOf(n);
    if (!r || !td.isConnected || committing.current) return;
    const v = (td.textContent ?? '').trim();
    if (v === val(r, f)) {
      if (pending?.n === n && pending.f === f) setPending(null);
      return;
    }
    // 편집 중에 처리가 막혔으면(사용자 바뀜 등 — TP3106-R1-02) 미리보기도 보내지 않고 칸을 되돌린다
    if (!canWrite) {
      td.textContent = val(r, f);
      if (pending?.n === n && pending.f === f) setPending(null);
      return roToast();
    }
    committing.current = true;
    try {
      let msg = preOk(kind, r, f, v, props.policy);
      if (!msg) {
        const sim = await preview('cell', [{ n, values: { [f]: v } }]);
        if (!sim) return;
        const c = sim.rows.get(n);
        msg = sim.skipped.get(n) ?? (c && c.st === 'err' && c.bad === f ? c.why : '');
      }
      if (msg) {
        setPending({ n, f, val: v, msg });
        if (how === 'enter') focusReq.current = { n, cell: true };
        return;
      }
      setPending(null);
      const done = await save('cell', [{ n, values: { [f]: v } }], `${rowNo(r)}행 ${fieldLabel(kind, f)} 고침`);
      const row = done?.rows[0];
      if (!row) return;
      afterEdit(`${rowNo(r)}행 다시 검증 — ${afterVerdict(row)}`);
    } finally {
      committing.current = false;
    }
  };
  const cellKey = (e: KeyboardEvent<HTMLElement>) => {
    const td = e.currentTarget;
    if (e.key === 'Enter') {
      e.preventDefault();
      void commitCell(td, 'enter');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      const r = rowOf(Number(td.dataset.n));
      if (r) td.textContent = val(r, td.dataset.f!);
      setPending(null);
    }
  };

  /* ---- 다음 오류(F8) ---- */
  const nextErr = () => {
    // 지금 그려진 표(vis)와 같은 때 센 오류 행(errs)만 — 표에 없는 행을 고르지 않는다(TP3113-01)
    if (!errs.length) return toast('남은 오류가 없습니다', 'info');
    const inView = errs.filter((r) => rowVis(r, vf, lastRows));
    const pool = inView.length ? inView : errs;
    const list = inView.length ? vis : rows;
    if (!inView.length) setVf(NO_FILTER);
    const i = pool.findIndex((r) => r.n === sel);
    const n = pool[(i + 1) % pool.length]!;
    setSel(n.n);
    const at = list.findIndex((r) => r.n === n.n);
    if (at >= 0) reveal(at);
    focusReq.current = { n: n.n, cell: true };
  };

  /* ---- 수정 제안(BH-086) ---- */
  const sug = cur ? suggestFix(kind, cur, props.policy) : null;
  const [sugSim, setSugSim] = useState<{ key: string; row: DictBatchRow } | null>(null);
  const sugKey = cur && sug ? `${cur.n}|${ver}|${JSON.stringify(sug.values)}` : '';
  useEffect(() => {
    if (!sugKey || !cur || !sug) return;
    let ok = true;
    void preview('suggest', [{ n: cur.n, values: sug.send ?? sug.values }]).then((m) => {
      const row = m?.rows.get(cur.n);
      if (ok && row) setSugSim({ key: sugKey, row });
    });
    return () => {
      ok = false;
    };
  }, [sugKey]);
  const applySug = async (r: DictBatchRow) => {
    const s = suggestFix(kind, r, props.policy);
    if (!s) return;
    // 다시 계산한 이름도 되돌리기 기록에 남는다(목업 fixRow pushUndo — F-1390): 되돌리면 서버가 기록해 둔 앞 이름 · 약어를 되살린다
    const done = await save('suggest', [{ n: r.n, values: s.send ?? s.values }], `${rowNo(r)}행 수정 제안 적용`);
    const row = done?.rows[0];
    if (row) afterEdit(`${rowNo(r)}행을 보정했습니다 — ${afterVerdict(row, '아직 오류: ')}`);
  };
  /* ---- 항목 ID 단추(BH-excel-import-087 · 088 — 목업 as-new · as-chg). 둘 다 되돌리기 기록에 남는다(지운 원래 ID는 되돌리면 다시 붙는다 — F-1390) ---- */
  const setId = async (r: DictBatchRow, a: NonNullable<ReturnType<typeof idAction>>) => {
    const done = await save('choice', [a.edit], a.id === 'as-chg' ? `${rowNo(r)}행 기존 항목 변경으로` : `${rowNo(r)}행 새 항목으로`);
    const row = done?.rows.find((x) => x.n === r.n);
    if (row) afterEdit(idDoneToast(a.id, row));
  };
  /* ---- 선택(충돌 · 후보 · 빠짐) — 되돌리기 기록에 남는다(S6) ---- */
  const choose = async (r: DictBatchRow, edit: DictBatchEdit, label: string, source: DictBatchFixSource) => {
    const done = await save(source, [edit], label);
    if (done && source === 'pick' && edit.pick != null && oneSyllable(r.cands?.[edit.pick] ?? '')) toast('1음절 분해는 의심 — 확인 후 선택했습니다', 'info');
  };
  /*
   * 사용 중지 사유(BH-090) — 입력이 멈추면(400ms) 저장. 저장도 고치기와 같은 차례 줄에 선다(TP3105-03).
   * 칸을 떠나거나(blur) 다른 고치기를 하거나 단계를 떠나면(언마운트) 기다리지 않고 바로 저장한다 — 입력을 잃지 않는다.
   */
  const whyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const whyPend = useRef<{ n: number; v: string } | null>(null);
  const [whyDraft, setWhyDraft] = useState<{ n: number; v: string } | null>(null);
  const flushWhy = () => {
    if (whyTimer.current) clearTimeout(whyTimer.current);
    whyTimer.current = null;
    const p = whyPend.current;
    if (!p) return;
    whyPend.current = null;
    // 사용자 바뀜(새로고침 전)이면 기다리던 사유는 버린다 — 이전 계정의 입력이다(TP3106-R3-03 · BH-126)
    if (propsRef.current.stopped?.()) return;
    void enqueue(async () => {
      // 차례를 기다리는 사이 바뀌었을 수 있다 — 보내기 직전에 다시 확인
      if (propsRef.current.stopped?.()) return;
      const r = await port.fixes(id, batchRef.current.rev, { source: 'choice', edits: [{ n: p.n, unuseWhy: p.v }] });
      if (!r.ok) return fail('사용 중지 사유를 저장하지 않았습니다', r);
      if (live.current) put(r.data.rows);
      takeBatch(r.data);
    });
  };
  const saveWhy = (n: number, v: string) => {
    setWhyDraft({ n, v });
    if (whyPend.current && whyPend.current.n !== n) flushWhy();
    whyPend.current = { n, v };
    if (whyTimer.current) clearTimeout(whyTimer.current);
    whyTimer.current = setTimeout(flushWhy, 400);
  };
  const flushRef = useRef(flushWhy);
  flushRef.current = flushWhy;
  useEffect(() => () => flushRef.current(), []);

  /* ---- 자동 수정 · 찾아 바꾸기 창 ---- */
  const [autoItems, setAutoItems] = useState<AutoItem[] | null>(null);
  const [frOpen, setFrOpen] = useState(false);
  const frLast = useRef<FrState>({ find: '', col: '' });
  const openAuto = async () => {
    if (!canWrite) return roToast();
    if (!autos.length) return toast('지금 보이는 행에는 자동 수정 대상이 없습니다 — 필터를 바꿔 보세요', 'info');
    const list = autos.map((r) => {
      const s = suggestFix(kind, r, props.policy)!;
      return { r, fix: s.values as Record<string, string>, ...(s.send ? { send: s.send as Record<string, string> } : {}) };
    });
    const sims = await preview('auto', list.map((i) => ({ n: i.r.n, values: i.send ?? i.fix })));
    if (!sims) return;
    // 서버가 건너뛰는 행은 고를 수 없게 뺀다 — 모두 빠지면 사유를 알린다
    const items = list.filter((i) => !sims.skipped.has(i.r.n));
    if (!items.length) return toast(`자동 수정할 수 없습니다 — ${skipNote([...sims.skipped].map(([n, why]) => ({ n, why }))).slice(3)}`, 'info');
    setAutoItems(items.map((i) => ({ ...i, sim: sims.rows.get(i.r.n) ?? i.r })));
  };
  const applyAuto = async (picked: AutoItem[]) => {
    const total = autoItems?.length ?? 0;
    setAutoItems(null);
    const done = await save('auto', picked.map((i) => ({ n: i.r.n, values: i.send ?? i.fix })), (a) => `자동 수정 ${a.length}건`);
    if (!done) return;
    const n = done.rows.length;
    const still = done.rows.filter((r) => r.st === 'err').length;
    setLastRows(new Set(done.rows.map((r) => r.n)));
    if (n > 1) setVf({ st: '', rule: '', recent: true });
    afterEdit(`자동 수정 ${n}건 적용${still ? ` · ${still}건은 아직 오류` : ''}${skipNote(done.skipped)}${total > picked.length ? ` · ${total - picked.length}건은 고르지 않아 그대로` : ''}`);
  };
  const openFr = () => {
    if (!canWrite) return roToast();
    setFrOpen(true);
  };
  const applyFr = async (ok: FrRow[]) => {
    const edits = frEdits(ok);
    /** 반영된 행의 칸 수 — 서버가 건너뛴 행의 칸은 세지 않는다(TP3105-01) */
    const cellsOf = (a: readonly DictBatchRow[]) => {
      const at = new Set(a.map((r) => r.n));
      return ok.filter((m) => at.has(m.r.n)).length;
    };
    const done = await save('replace', edits, (a) => `찾아 바꾸기 ${cellsOf(a)}칸`);
    if (!done) return;
    const still = done.rows.filter((r) => r.st === 'err').length;
    if (done.rows.length > 1) setVf({ st: '', rule: '', recent: true });
    afterEdit(`찾아 바꾸기 — ${cellsOf(done.rows)}칸(${done.rows.length}행) 바꿨습니다${still ? ` · ${still}행은 아직 오류` : ''}${skipNote(done.skipped)}`);
  };

  /* ---- 단축키: F8 · Ctrl+Z · Ctrl+H(창이 열려 있으면 하지 않음) ---- */
  const keys = useRef({ nextErr, undo, openFr });
  keys.current = { nextErr, undo, openFr };
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      if (document.querySelector('.overlay.open')) return;
      if (e.key === 'F8') {
        e.preventDefault();
        keys.current.nextErr();
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'h') {
        e.preventDefault();
        keys.current.openFr();
        return;
      }
      if (k !== 'z') return;
      const t = e.target as HTMLElement | null;
      if (t && (editable(t) || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      void keys.current.undo();
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);

  /* ---- 내려받기(오류 가이드 · 보정본 — 서버 파일) ---- */
  const download = async (variant: 'guide' | 'fixed') => {
    const look = rows.filter(needsLook).length;
    if (variant === 'guide' && !errN && !look) return toast('남은 오류도 확인할 행도 없습니다 — 내려받을 가이드가 없습니다', 'info');
    const r = await port.file(id, variant);
    if (!r.ok) return fail(variant === 'guide' ? '오류 가이드를 내려받지 못했습니다' : '보정본을 내려받지 못했습니다', r);
    const base = props.batch.fileName.replace(/\.[^.]+$/, '');
    const name = r.fileName ?? `${base}_${variant === 'guide' ? '오류가이드' : '보정본'}.xlsx`;
    saveBlob(r.data, name);
    if (variant === 'guide') toast(`${name} 내려받았습니다 — 화면 필터와 관계없이 전체 오류 ${errN}행 + 확인 필요 ${look}행`, 'success');
    else {
      const missing = rows.filter((x) => x.st === 'missing').length;
      toast(`${name} 내려받았습니다 — 파일의 모든 ${rows.length}행(빠짐 ${missing} 포함, 상태 열로 구분) · 숨김 열 · 고친 ${rows.filter((x) => x.fixed && Object.keys(x.fixed).length).length}행`, 'success');
    }
  };

  /* ---- 그리기 ---- */
  const cols = GRID_COLS[kind];
  const ro = canWrite ? {} : { 'aria-disabled': true as const, title: `조회 전용 — ${roReason}` };
  const lastOp = undoStack[undoStack.length - 1];
  const nRecent = lastRows?.size ?? 0;
  const refocus = (sel0: string) => setTimeout(() => document.querySelector<HTMLElement>(sel0)?.focus(), 0);
  const total = counts ? Object.values(counts).reduce((a, n) => a + n, 0) : rows.length;
  const cnt = (k: DictRowState | '') => (k === '' ? total : (counts?.[k] ?? 0));
  const inMore = (CHIP_MORE as readonly string[]).includes(vf.st) && !vf.recent;
  const chip = (k: DictRowState | '') => {
    const on = vf.st === k && !vf.recent && !vf.rule;
    return (
      <button
        key={k || 'all'}
        type="button"
        className={`chip${on ? ' on' : ''}${k && !cnt(k) ? ' zero' : ''}`}
        data-f={k}
        aria-pressed={on}
        onClick={() => {
          setVf({ st: k, rule: '', recent: false });
          refocus(`#chips [data-f="${k}"]`);
        }}
      >
        {CHIP_LABEL[k]} <span className="n">{cnt(k)}</span>
      </button>
    );
  };

  return (
    <>
      <div className="toolbar" id="chips" tabIndex={-1} ref={props.chipsRef}>
        <span className="flex u-gap-8" role="group" aria-label="행 상태">
          {CHIP_MAIN.map(chip)}
        </span>
        <select
          className="input"
          id="more-f"
          aria-label="다른 상태로 거르기"
          value={inMore ? vf.st : ''}
          onChange={(e) => {
            setVf({ st: e.currentTarget.value as DictRowState | '', rule: '', recent: false });
            refocus('#more-f');
          }}
        >
          <option value="">{inMore ? '다른 상태 해제' : '더보기…'}</option>
          {CHIP_MORE.map((k) => (
            <option key={k} value={k}>
              {CHIP_LABEL[k]} {cnt(k)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`chip${vf.recent ? ' on' : ''}`}
          id="recent-f"
          aria-pressed={vf.recent}
          {...(nRecent ? { title: `마지막 작업(${lastOp?.label ?? ''})이 바꾼 행만 봅니다` } : { 'aria-disabled': true, title: '아직 바꾼 행이 없습니다' })}
          onClick={() => {
            if (!nRecent) return toast('아직 바꾼 행이 없습니다', 'info');
            setVf((v) => ({ st: '', rule: '', recent: !v.recent }));
            refocus('#recent-f');
          }}
        >
          방금 바꾼 행만 <span className="n">{nRecent}</span>
        </button>
        <span className="grow" />
        <span className="caption muted undo-last" id="undo-last" title={undoStack.slice(-6).reverse().map((o) => `${o.at} ${o.label}`).join(' / ')}>
          {lastOp ? `마지막 작업: ${lastOp.label} · ${lastOp.at}` : ''}
        </span>
        <button
          type="button"
          className="btn sm"
          id="undo-btn"
          {...(!canWrite ? ro : undoStack.length ? { title: `${lastOp!.label} 되돌리기 (Ctrl+Z)` } : { 'aria-disabled': true, title: '되돌릴 작업이 없습니다' })}
          onClick={() => {
            void undo();
            refocus('#undo-btn');
          }}
        >
          되돌리기 ({undoStack.length})
        </button>
        <button type="button" className="btn sm" id="fr-open" {...(canWrite ? { title: '보이는 행에서 찾아 바꾸기 (Ctrl+H)' } : ro)} onClick={openFr}>
          <Icon name="search" />
          찾아 바꾸기
        </button>
        <button type="button" className="btn sm" id="dl-err" title={`화면 필터와 관계없이 전체 오류 ${errN}행 + 확인 필요 행`} onClick={() => void download('guide')}>
          <Icon name="down" />
          오류 가이드 (전체 {errN}행)
        </button>
        <button type="button" className="btn sm" id="dl-fix" title="파일의 모든 행 + 숨김 열(항목 ID·버전·기준본) + 변경점 열" onClick={() => void download('fixed')}>
          <Icon name="down" />
          보정본 (CSV)
        </button>
        {/* BH-excel-import-052: 좁힌 기준본 범위 밖 행은 비교·신청에서 뺐다(서버 applyScope — 보정본 파일에만 남음) */}
        {props.batch.baseline && props.batch.outOfScope ? (
          <div className="caption muted scope-note">
            <Icon name="info" size={12} /> {dictBaselineOutNote(props.batch.baseline.id, props.batch.baseline.scopeLabel, props.batch.outOfScope)}
          </div>
        ) : null}
      </div>
      <div className="errbar" id="errbar">
        {errN ? (
          <>
            {err0 != null && err0 !== errN ? <span className="caption muted">처음 오류 {err0} → </span> : null}
            <b className="u-danger">오류 {errN}</b>
            {rules.map(([k, n]) => (
              <button
                key={k}
                type="button"
                data-rule={k}
                className={vf.rule === k ? 'on' : undefined}
                aria-pressed={vf.rule === k}
                onClick={() => {
                  setVf((v) => ({ st: '', rule: v.rule === k ? '' : k, recent: false }));
                  refocus(`#errbar [data-rule="${k}"]`);
                }}
              >
                <span className="rule">{k}</span> {ruleLabel(k)} {n}
              </button>
            ))}
            <span className="grow" />
            {autos.length ? (
              <button type="button" id="auto-all" {...ro} onClick={() => void openAuto()}>
                자동 수정 제안 {autos.length}건 미리보기
              </button>
            ) : null}
            <button type="button" id="next-err" onClick={nextErr}>
              다음 오류 <kbd>F8</kbd>
            </button>
          </>
        ) : (
          <>
            <b className="u-success">오류 없음</b>
            {err0 ? <span className="caption muted"> 처음 오류 {err0} → 0</span> : null} <span className="caption muted">{left}</span>
          </>
        )}
      </div>
      <div className="cellmsg" id="cellmsg" role="alert" hidden={!cellmsg}>
        {cellmsg}
      </div>
      <div className="page-body x5body">
        <div className="main">
          <div className="scroll" ref={scroller} id="grid-scroll" onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
            <table className="tbl x5grid" aria-rowcount={vis.length + 1}>
              <thead id="grid-head">
                <tr>
                  <th>행</th>
                  <th>상태</th>
                  {cols.map((c) => (
                    <th key={c.f}>
                      {c.label}
                      {c.calc ? <span className="caption faint"> 계산</span> : null}
                    </th>
                  ))}
                  <th>사유 · 규칙</th>
                </tr>
              </thead>
              <tbody id="grid-body">
                {first > 0 ? <tr className="vpad" aria-hidden="true" style={{ height: first * rowH }} /> : null}
                {vis.slice(first, last).map((r, k) => (
                  <GridRow
                    key={r.n}
                    kind={kind}
                    r={r}
                    i={first + k}
                    sel={cur?.n === r.n}
                    canWrite={canWrite}
                    pending={pending?.n === r.n ? pending : null}
                    onSelect={() => select(r.n, false)}
                    onKey={onRowKey}
                    onCellKey={cellKey}
                    onCellBlur={(td) => void commitCell(td, 'blur')}
                  />
                ))}
                {last < vis.length ? <tr className="vpad" aria-hidden="true" style={{ height: (vis.length - last) * rowH }} /> : null}
                {!vis.length && load.end ? (
                  <tr className="er none">
                    <td colSpan={cols.length + 3} className="caption muted u-tc u-p-32">
                      이 조건의 행이 없습니다
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            {load.fail ? (
              <div className="banner danger u-mt-12" id="rows-failed" role="alert">
                <Icon name="warn" />
                <div className="grow">
                  {load.fail} — {load.done} / {load.total || '…'}행만 받았습니다. 받은 행만 보이고 있습니다.
                </div>
                <button type="button" className="btn sm" id="rows-retry" onClick={() => loadFrom(load.cursor)}>
                  다시 시도
                </button>
              </div>
            ) : !load.end ? (
              <div className="caption muted u-p-12" id="rows-loading" aria-live="polite">
                행을 불러오는 중 — {load.done} / {load.total || '…'}
              </div>
            ) : null}
            <div className="flex" style={{ padding: '10px 20px', gap: 12 }} id="legend">
              <span className="lg">
                <i style={{ background: 'var(--success)' }} />
                녹색 신청
              </span>
              <span className="lg">
                <i style={{ background: 'var(--border-strong)' }} />
                회색 제외
              </span>
              <span className="lg">
                <i style={{ background: 'var(--info)' }} />
                파랑 같은 내용 결재 중
              </span>
              <span className="lg">
                <i style={{ background: 'var(--warning)' }} />
                주황 확인·선택·보류
              </span>
              <span className="lg">
                <i style={{ background: 'var(--danger)' }} />
                붉은색 오류
              </span>
              <span className="lg">
                <Icon name="warn" size={12} /> 경고(신청 가능, 기록)
              </span>
              <span className="lg">
                <span className="old-v">전</span>후 = 바뀐 칸
              </span>
            </div>
          </div>
        </div>
        <aside className="rpanel open" id="pn-row" aria-label="행 상세">
          {cur ? (
            <RowPanel
              kind={kind}
              r={cur}
              canWrite={canWrite}
              roReason={roReason}
              checkVer={props.batch.checkVer}
              sug={sug ? { values: sug.values, sim: sugSim?.key === sugKey ? sugSim.row : null } : null}
              whyDraft={whyDraft?.n === cur.n ? whyDraft.v : null}
              onApplySug={() => void applySug(cur)}
              onIdAction={(a) => void setId(cur, a)}
              onChoose={(edit, label, source) => void choose(cur, edit, label, source)}
              onWhy={(v) => saveWhy(cur.n, v)}
              onWhyDone={flushWhy}
            />
          ) : (
            <div className="rp-body">
              <div className="caption muted u-p-24 u-tc">{load.end ? '이 조건에 맞는 행이 없습니다 — 필터를 바꾸세요' : ''}</div>
            </div>
          )}
        </aside>
      </div>
      {autoItems ? <AutoFixDialog kind={kind} items={autoItems} onApply={(p) => void applyAuto(p)} onClose={() => setAutoItems(null)} back={() => document.getElementById('auto-all')} /> : null}
      {frOpen ? (
        <FindReplaceDialog
          kind={kind}
          rows={vis}
          scope={frScope(kind, vis.filter((r) => !FR_SKIP.includes(r.st)).length, vis.filter((r) => FR_SKIP.includes(r.st)).length, filtered(vf))}
          scopeKey={`${visSeq.current.n}|${props.batch.rev}`}
          last={frLast.current}
          preview={(edits) => preview('replace', edits)}
          onApply={(ok) => void applyFr(ok)}
          onClose={(l) => {
            frLast.current = l;
            setFrOpen(false);
          }}
          back={() => document.getElementById('fr-open')}
        />
      ) : null}
    </>
  );
}

/* ---------- 표 한 줄 ---------- */

function GridRow(props: {
  kind: DictBatchKind;
  r: DictBatchRow;
  i: number;
  sel: boolean;
  canWrite: boolean;
  pending: Pending | null;
  onSelect: () => void;
  onKey: (e: KeyboardEvent<HTMLTableRowElement>, i: number) => void;
  onCellKey: (e: KeyboardEvent<HTMLElement>) => void;
  onCellBlur: (td: HTMLElement) => void;
}) {
  const { kind, r, canWrite } = props;
  const m = DICT_ROW_STATE_META[r.st];
  const badge = m.tone === 'mute' ? 'badge' : `badge b-${m.tone}`;
  return (
    <tr
      className={`click row-${m.tone}${props.sel ? ' sel' : ''}`}
      data-n={r.n}
      data-r={rowNo(r)}
      tabIndex={0}
      aria-rowindex={props.i + 2}
      aria-selected={props.sel}
      onClick={(e) => {
        if (!editable(e.target)) props.onSelect();
      }}
      onKeyDown={(e) => props.onKey(e, props.i)}
    >
      <td className="num">{rowNo(r)}</td>
      <td>
        <span className="st">
          <span className={badge}>{m.label}</span>
          {r.warn ? (
            <span title="경고 — 신청 시 확인 기록" aria-label="경고">
              <Icon name="warn" size={12} />
            </span>
          ) : null}
        </span>
      </td>
      {GRID_COLS[kind].map((c) => {
        const cv = cellView(r, c.f);
        const mono = c.mono ? ' mono' : '';
        if (cv.t === 'err') {
          const pc = props.pending?.f === c.f ? props.pending : null;
          const lb = fieldLabel(kind, c.f);
          return (
            <td
              key={`${c.f}-${cv.v}`}
              className={`${pc ? 'cell-bad' : 'cell-err'}${mono}`}
              contentEditable={canWrite}
              suppressContentEditableWarning
              data-f={c.f}
              data-n={r.n}
              title={pc ? pc.msg : `${r.rule}: ${r.why}`}
              aria-invalid={pc ? true : undefined}
              aria-label={`${rowNo(r)}행 ${lb} — ${pc ? `입력 값 확인 안 됨: ${pc.msg}` : `오류 ${r.rule}: ${r.why}`}${canWrite ? ' · Enter 다시 검증 · Esc 파일 값' : ''}`}
              onKeyDown={props.onCellKey}
              onBlur={(e) => props.onCellBlur(e.currentTarget)}
            >
              {pc ? pc.val : cv.v}
            </td>
          );
        }
        if (cv.t === 'fix')
          return (
            <td key={c.f} className={`cell-fix${mono}`} title={`파일 값: ${cv.file}`}>
              <span className="old-v" aria-hidden="true">
                {cv.file}
              </span>
              <span className="sr-only">파일 값 {cv.file}, 고친 값 </span>
              {cv.v}
            </td>
          );
        if (cv.t === 'chg')
          return (
            <td key={c.f} className={`cell-chg${mono}`}>
              <span className="old-v" aria-hidden="true">
                {cv.old}
              </span>
              <span className="sr-only">현재 사전 {cv.old}, 파일 값 </span>
              {cv.v}
            </td>
          );
        return (
          <td key={c.f} className={mono.trim() || undefined}>
            {cv.v}
          </td>
        );
      })}
      <td className="why5 caption" title={`${r.rule ? `${r.rule} ` : ''}${r.why}`}>
        {r.rule ? <span className="rule">{r.rule}</span> : null}
        {r.rule ? ' ' : null}
        {r.why}
      </td>
    </tr>
  );
}

/* ---------- 행 상세 패널(목업 drawPanel) ---------- */

function RowPanel(props: {
  kind: DictBatchKind;
  r: DictBatchRow;
  canWrite: boolean;
  roReason: string;
  checkVer: number;
  sug: { values: Record<string, string | undefined>; sim: DictBatchRow | null } | null;
  whyDraft: string | null;
  onApplySug: () => void;
  /** 항목 ID 단추(087 · 088) */
  onIdAction: (a: NonNullable<ReturnType<typeof idAction>>) => void;
  onChoose: (edit: DictBatchEdit, label: string, source: DictBatchFixSource) => void;
  onWhy: (v: string) => void;
  /** 사유 칸을 떠남 — 기다리지 않고 저장 */
  onWhyDone: () => void;
}) {
  const { kind, r, canWrite } = props;
  const m = DICT_ROW_STATE_META[r.st];
  const badge = m.tone === 'mute' ? 'badge' : `badge b-${m.tone}`;
  const off = !canWrite;
  const inDict = !!r.itemId;
  const ida = idAction(r);
  const fileV = (f: string) => (r.fixed && f in r.fixed ? ((r.fixed as Record<string, string>)[f] ?? '') : val(r, f));
  const fixV = (f: string) => (r.fixed && f in r.fixed && (r.fixed as Record<string, string>)[f] !== val(r, f) ? val(r, f) : null);
  const idLine: ReactNode =
    kind === 'code' ? (
      <>
        {r.itemId ? `${r.itemId} · ` : '새 코드 · '}
        {val(r, 'grp')} · 값 {val(r, 'v')} <span className="caption faint">(코드+코드값으로 짝짓기)</span>
      </>
    ) : (
      (r.itemId ?? `(없음 — ${kind === 'term' ? '이름+약어로' : `${DICT_BATCH_KIND_NAME[kind]}명으로`} 짝짓기)`)
    );
  const parts: ReactNode[] = [];
  // 파일 값을 고른 뒤 그 값이 규칙에 막히거나(오류) 보류여도 선택을 되돌릴 수 있게 — 3방향 값이 있으면 늘 보인다
  const three = r.three?.length ? r.three : null;
  if (three) {
    parts.push(
      <div key="three">
        {three.map((t) => (
          <Frag key={t.field}>
            <div className="section-t">칸 단위 3방향 비교 · {fieldLabel(kind, t.field)}</div>
            <table className="tbl three">
              <tbody>
                <tr>
                  <td>내려받은 값</td>
                  <td>{t.base}</td>
                </tr>
                <tr>
                  <td>현재 사전</td>
                  <td>{t.cur}</td>
                </tr>
                <tr>
                  <td>파일 값</td>
                  <td>{t.file}</td>
                </tr>
              </tbody>
            </table>
          </Frag>
        ))}
        <div className="caption muted u-mt-8 u-mb-8">같은 칸을 서로 고쳤습니다. 다른 칸끼리였다면 자동으로 합칩니다.</div>
        <label className="flex">
          <input type="radio" name="cf" value="keep" disabled={off} checked={r.choice !== 'file'} onChange={() => props.onChoose({ n: r.n, choice: 'keep' }, `${rowNo(r)}행 충돌 처리 선택`, 'choice')} /> 현재 값 유지{' '}
          <span className="caption faint">(기본 · 이 행 제외)</span>
        </label>
        <label className="flex">
          <input type="radio" name="cf" value="file" disabled={off} checked={r.choice === 'file'} onChange={() => props.onChoose({ n: r.n, choice: 'file' }, `${rowNo(r)}행 충돌 처리 선택`, 'choice')} /> 파일 값으로 변경 신청
        </label>
      </div>,
    );
  } else {
    parts.push(
      <div key="cmp">
        <div className="section-t">값 비교</div>
        <table className="tbl three" id="pn-cmp">
          <thead>
            <tr>
              <th>항목</th>
              <th>현재 사전</th>
              <th>파일 원본</th>
              <th>보정 값</th>
            </tr>
          </thead>
          <tbody>
            {cmpFields(kind, r).map((f) => {
              const fx = fixV(f);
              const old = r.old ? (r.old as Record<string, string | undefined>)[f] : undefined;
              return (
                <tr key={f}>
                  <td>{fieldLabel(kind, f)}</td>
                  <td className={inDict ? undefined : 'nov'}>{inDict ? (old ?? val(r, f)) : '—'}</td>
                  <td>{fileV(f)}</td>
                  <td className={fx != null ? 'fixv' : 'nov'}>{fx ?? '—'}</td>
                </tr>
              );
            })}
            <tr>
              <td>{kind === 'code' ? '짝' : '항목 ID'}</td>
              <td className="mono" colSpan={3}>
                {idLine}
              </td>
            </tr>
          </tbody>
        </table>
      </div>,
    );
  }
  if ((r.st === 'waitSame' || r.st === 'waitDiff') && r.doc)
    parts.push(
      <div key="wait" className={`banner ${r.st === 'waitSame' ? 'info' : 'warning'} u-mt-12`} id="pn-wait">
        <Icon name="info" />
        <div className="grow">
          <b>{r.doc}</b> 진행 중 —{' '}
          {r.st === 'waitSame' ? (
            '같은 내용이라 제외합니다.'
          ) : (
            <>
              <b>고친 값은 보류로 보존</b>됩니다. 그 신청이 끝나면 [보류 행 다시 검증]으로 이어갑니다.
            </>
          )}
        </div>
        <Link className="btn sm" to={`/approvals?doc=${encodeURIComponent(r.doc)}`}>
          결재 보기
        </Link>
      </div>,
    );
  if (r.st === 'pick' && r.cands?.length)
    parts.push(
      <div key="pick">
        <div className="section-t">분해 후보 선택 (MD-09)</div>
        {r.cands.map((c, i) => (
          <label key={c} className={`cand${r.pick === i ? ' on' : ''}`}>
            <input type="radio" name="pk" value={i} disabled={off} checked={r.pick === i} onChange={() => props.onChoose({ n: r.n, pick: i }, `${rowNo(r)}행 분해 후보 선택`, 'pick')} />
            <span className="grow">{c}</span>
          </label>
        ))}
      </div>,
    );
  if (r.st === 'pre')
    parts.push(
      <div key="pre" className="banner warning u-mt-12" id="pn-pre">
        <Icon name="warn" />
        <div className="grow">
          {r.doc ? `다른 신청(${r.doc})의 ` : ''}새 단어 ‘{r.word || '—'}’가 아직 승인 전입니다. 이 행은 <b>보류</b>되고, 단어가 승인되면 업로드 이력에서 다시 검증해 이어서 신청합니다.
        </div>
        {r.doc ? (
          <Link className="btn sm" to={`/approvals?doc=${encodeURIComponent(r.doc)}`}>
            결재 보기
          </Link>
        ) : null}
      </div>,
    );
  if (r.st === 'err') {
    const href = ruleHref(kind, r);
    parts.push(
      <div key="err" id="pn-err">
        <div className="section-t">
          무엇이 틀렸나 · <span className="rule">{r.rule}</span>
        </div>
        <div className="caption u-lh-20">
          {r.why}.
          {r.probs && r.probs.length > 1 ? (
            <ul className="prob-list">
              {r.probs.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : null}
          <br />
          {r.rule === 'X-DUPID' ? (
            '한 항목 ID가 여러 행에 있습니다. 복사한 행이면 ID를 지우고 새 항목으로 처리하세요.'
          ) : (
            <>
              <b>고치는 법</b> · {ruleGuide(r.rule) || '규칙을 확인하세요'}
              {href ? (
                <>
                  {' '}
                  <Link className="rule-ref" to={href}>
                    기준 보기 · v{props.checkVer}
                  </Link>
                </>
              ) : null}
              .<br />
              {r.bad && r.bad !== 'id' ? `표에서 붉은 칸(${fieldLabel(kind, r.bad)})을 바로 고치면 즉시 다시 검증합니다(Enter 확인 · Esc 파일 값).` : '칸 하나를 고쳐서 풀리는 문제가 아닙니다 — 아래 조치나 다른 신청의 결과를 기다리세요.'}
            </>
          )}
        </div>
        {props.sug ? (
          <div className="card u-mt-8" id="pn-sug">
            <div className="caption muted">수정 제안</div>
            <div>
              {Object.entries(props.sug.values).map(([k, v], i) => (
                <Frag key={k}>
                  {i ? ' · ' : null}
                  <span className="old-v" aria-hidden="true">
                    {val(r, k)}
                  </span>
                  <span className="sr-only">
                    {fieldLabel(kind, k)} {val(r, k)}에서{' '}
                  </span>
                  {v}
                </Frag>
              ))}
            </div>
            <div className={`chk-line ${props.sug.sim?.st === 'err' ? 'u-danger' : 'u-success'}`}>검사: {props.sug.sim ? verdict(props.sug.sim) : '확인 중…'}</div>
            <div className="flex u-mt-8">
              <span className="grow" />
              <button className="btn sm primary" type="button" id="apply-fix" disabled={off} onClick={props.onApplySug}>
                제안 적용
              </button>
            </div>
          </div>
        ) : null}
        {ida ? (
          <div className="flex u-mt-8">
            <span className="grow" />
            <button className="btn sm" type="button" id={ida.id} disabled={off} onClick={() => props.onIdAction(ida)}>
              {ida.label}
            </button>
          </div>
        ) : null}
      </div>,
    );
  }
  if (r.st === 'missing') {
    const why = props.whyDraft ?? r.unuseWhy ?? '';
    parts.push(
      <div key="miss">
        <div className="section-t">처리</div>
        <label className="flex">
          <input type="radio" name="ms" value="ignore" disabled={off} checked={r.choice !== 'unuse'} onChange={() => props.onChoose({ n: r.n, choice: null }, `${rowNo(r)}행 빠짐 처리 선택`, 'choice')} /> 무시{' '}
          <span className="caption faint">(기본 · 사전 그대로)</span>
        </label>
        <label className="flex">
          <input type="radio" name="ms" value="unuse" disabled={off} checked={r.choice === 'unuse'} onChange={() => props.onChoose({ n: r.n, choice: 'unuse' }, `${rowNo(r)}행 빠짐 처리 선택`, 'choice')} /> 사용 중지 신청
        </label>
        {r.choice === 'unuse' ? (
          <div className="field u-mt-8">
            <label htmlFor="ms-why">사용 중지 사유 *</label>
            <input className="input" id="ms-why" disabled={off} value={why} maxLength={1000} onChange={(e) => props.onWhy(e.currentTarget.value)} onBlur={props.onWhyDone} />
          </div>
        ) : null}
        <div className="caption muted">삭제(V0)는 W2 — 여기서는 하지 않습니다.</div>
      </div>,
    );
  }
  if (r.warn)
    parts.push(
      <div key="warn" className="banner warning u-mt-12" id="pn-warn">
        <span>
          <Icon name="warn" size={12} />
        </span>
        <div>
          {r.warn}
          {r.rule && ruleGuide(r.rule) && r.st !== 'err' ? (
            <>
              <br />
              {ruleGuide(r.rule)}
            </>
          ) : null}
        </div>
      </div>,
    );
  if (!canWrite)
    parts.push(
      <div key="ro" className="banner info u-mt-12" id="pn-ro">
        <Icon name="info" />
        <div>조회 전용 — {props.roReason}. 고치기·선택은 할 수 없습니다.</div>
      </div>,
    );
  return (
    <>
      <div className="rp-head">
        <div className="t">
          <h2>
            {rowNo(r)}행 · {rowName(kind, r)}
          </h2>
        </div>
        <div className="rp-sub">
          <span className={badge}>{m.label}</span> · 처리: {m.action}
        </div>
      </div>
      <div className="rp-body">{parts}</div>
    </>
  );
}

function Frag({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
