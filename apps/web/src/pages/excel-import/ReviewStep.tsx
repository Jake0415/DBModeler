/**
 * 사전 엑셀 일괄(SC-13) 5단계 결과 검토 · 보정 — 목업 docs/ux/mockups/excel-import.html data-step="5"(drawGrid · drawPanel · commitCell · nextErr · undo).
 * - 행은 키셋 쪽(GET rows, 1000행씩)으로 끝까지 받아 메모리에 두고, 표는 보이는 자리만 그린다(가상화 — 10만 행에서도 DOM 행 약 40).
 * - 모든 고치기 · 선택 · 되돌리기는 POST fixes 하나(서버가 결재 재검사와 같은 규칙으로 다시 판정). 미리보기(preview)는 저장 없이 판정만.
 * - 권한: 고치기 · 선택 = dict.request. 없으면 단추 흐리게(aria-disabled) + ‘조회 전용 — 사유’, 누르면 같은 토스트, 표 칸 · 패널 입력은 막는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import { DICT_BATCH_KIND_NAME, DICT_ROW_STATE_META, type DictBatchKind, type DictRowState } from '@neodb/domain';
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
  leftText,
  needsLook,
  oneSyllable,
  preOk,
  rowName,
  rowNo,
  rowVis,
  ruleGuide,
  ruleHref,
  ruleLabel,
  suggestFix,
  val,
  verdict,
  type ViewFilter,
} from './review';
import { AutoFixDialog, FindReplaceDialog, type AutoItem, type FrRow, type FrState } from './ReviewDialogs';

/** 고칠 수 있는 칸(contenteditable) — jsdom은 isContentEditable이 없어 속성도 본다 */
const editable = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || t.getAttribute('contenteditable') === 'true');

/** 행 높이(--row) · 그리는 여분 — 화면 약 30행 + 위아래 5행 = 약 40행 */
export const ROW_H = 36;
const OVERSCAN = 5;
const VIEW_ROWS = 30;
/** 쪽 크기(계약 RowLimit 최대) · 고치기 한 번의 최대 edits(계약 maxItems) */
export const PAGE = 1000;
const CHUNK = 1000;

interface UndoOp {
  id: number;
  label: string;
  at: string;
  rows: number[];
  inv: DictBatchEdit[];
}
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
  /** 서버가 고친 뒤 묶음(rev · fixRev · counts · 저장 시각) */
  onBatch: (b: DictBatch) => void;
  onHint: (t: string) => void;
  /** 401 · 403(공통 화면) — 처리했으면 true */
  handleAuth: (status: number, error: { code: string; message: string }) => boolean;
  chipsRef: RefObject<HTMLDivElement | null>;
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
  const bump = () => setVer((v) => v + 1);
  const [load, setLoad] = useState<{ done: number; total: number; end: boolean }>({ done: 0, total: 0, end: false });
  const [err0, setErr0] = useState<number | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    const ac = new AbortController();
    store.current = { rows: [], at: new Map() };
    setErr0(batchRef.current.counts?.err ?? null);
    void (async () => {
      let cursor: string | null = null;
      for (;;) {
        const r = await port.rowsPage(id, cursor, PAGE, ac.signal);
        if (ac.signal.aborted) return;
        if (!r.ok) {
          if (!props.handleAuth(r.status, r.error)) toast(failureSentence('결과 행을 받지 못했습니다', r.error), 'danger');
          setLoad((l) => ({ ...l, end: true }));
          return;
        }
        const s = store.current;
        for (const row of r.data.items) {
          if (s.at.has(row.n)) continue;
          s.at.set(row.n, s.rows.length);
          s.rows.push(row);
        }
        setLoad({ done: s.rows.length, total: Math.max(r.data.total, s.rows.length), end: !r.data.nextCursor });
        bump();
        if (!r.data.nextCursor) return;
        cursor = r.data.nextCursor;
      }
    })();
    return () => {
      live.current = false;
      ac.abort();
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
  const [vf, setVf] = useState<ViewFilter>(NO_FILTER);
  const [lastRows, setLastRows] = useState<Set<number> | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const undoRef = useRef<UndoOp[]>([]);
  const undoSeq = useRef(0);
  const [, setUndoN] = useState(0);
  const undoStack = undoRef.current;
  const vis = useMemo(() => rows.filter((r) => rowVis(r, vf, lastRows)), [rows, ver, vf, lastRows]);
  const cur = vis.find((r) => r.n === sel) ?? vis[0] ?? null;
  const counts = props.batch.counts;
  const errN = counts?.err ?? rows.filter((r) => r.st === 'err').length;
  const left = counts ? leftText(rows, counts) : '';
  useEffect(() => {
    props.onHint(hint5(canWrite, roReason, errN, left));
  }, [canWrite, roReason, errN, left]);

  /* ---- 가상화 표 ---- */
  const scroller = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const viewH = () => scroller.current?.clientHeight || VIEW_ROWS * ROW_H;
  const first = Math.max(0, Math.floor(top / ROW_H) - OVERSCAN);
  const last = Math.min(vis.length, Math.floor(top / ROW_H) + Math.ceil(viewH() / ROW_H) + OVERSCAN);
  const head = 40;
  /** 고른 행이 보이게 스크롤(머리 고정 높이만큼 빼고) */
  const reveal = (i: number) => {
    const el = scroller.current;
    if (!el) return;
    const y = i * ROW_H;
    const h = viewH() - head;
    let t = el.scrollTop;
    if (y < t) t = y;
    else if (y + ROW_H > t + h) t = y + ROW_H - h;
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
  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, i: number) => {
    if (editable(e.target)) return;
    const page = Math.max(1, Math.floor((viewH() - head) / ROW_H) - 1);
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
  const busy = useRef(false);
  const fail = (head0: string, r: { status: number; error: { code: string; message: string } }) => {
    if (r.status !== 403 && props.handleAuth(r.status, r.error)) return;
    toast(r.status === 403 && r.error.message.trim() && r.error.message.split(/\.\s+/).length < 3 ? `${head0}. ${r.error.message}` : failureSentence(head0, r.error), 'danger');
  };
  const roToast = () => toast(`조회 전용 — ${roReason}`, 'info');
  const preview = useCallback(
    async (source: DictBatchFixSource, edits: DictBatchEdit[]): Promise<Map<number, DictBatchRow> | null> => {
      const out = new Map<number, DictBatchRow>();
      for (let i = 0; i < edits.length; i += CHUNK) {
        const r = await port.fixes(id, batchRef.current.rev, { source, preview: true, edits: edits.slice(i, i + CHUNK) });
        if (!r.ok) {
          fail('검사하지 못했습니다', r);
          return null;
        }
        for (const x of r.data.rows) out.set(x.n, x);
      }
      return out;
    },
    [id, port],
  );
  /** 저장(재판정) — 되돌리기 기록을 남기고 고친 행을 돌려준다. 실패면 null */
  const save = async (source: DictBatchFixSource, edits: DictBatchEdit[], label: string | null): Promise<DictBatchRow[] | null> => {
    if (!canWrite) {
      roToast();
      return null;
    }
    if (busy.current || !edits.length) return null;
    busy.current = true;
    try {
      const before = new Map(edits.map((e) => [e.n, rowOf(e.n)]));
      const after: DictBatchRow[] = [];
      for (let i = 0; i < edits.length; i += CHUNK) {
        const r = await port.fixes(id, batchRef.current.rev, { source, edits: edits.slice(i, i + CHUNK) });
        if (!live.current) return null;
        if (!r.ok) {
          fail('저장하지 않았습니다', r);
          if (after.length) put(after);
          return null;
        }
        after.push(...r.data.rows);
        const b = { ...batchRef.current, rev: r.data.rev, fixRev: r.data.fixRev, counts: r.data.counts, updatedAt: new Date().toISOString() };
        batchRef.current = b;
        props.onBatch(b);
      }
      put(after);
      if (label) {
        const inv = after.map((a) => (before.get(a.n) ? inverseEdit(before.get(a.n)!, a) : null)).filter((x): x is DictBatchEdit => !!x);
        undoRef.current.push({ id: ++undoSeq.current, label, at: localHhmm(new Date().toISOString()), rows: edits.map((e) => e.n), inv });
        if (undoRef.current.length > 50) undoRef.current.shift();
        setUndoN(undoRef.current.length);
        setLastRows(new Set(edits.map((e) => e.n)));
      }
      return after;
    } finally {
      busy.current = false;
    }
  };
  const undo = async () => {
    if (!canWrite) return roToast();
    const op = undoRef.current[undoRef.current.length - 1];
    if (!op) return toast('되돌릴 작업이 없습니다', 'info');
    if (op.inv.length) {
      const done = await save('undo', op.inv, null);
      if (!done) return;
    }
    undoRef.current.pop();
    setUndoN(undoRef.current.length);
    setPending(null);
    setLastRows(new Set(op.rows));
    if (sel != null) focusReq.current = { n: sel };
    toast(`되돌렸습니다 — ${op.label}${undoRef.current.length ? ` · 남은 작업 ${undoRef.current.length}개` : ''}`, 'info');
  };
  /** 고친 뒤 토스트 + [실행 취소](목업 afterEdit — 마지막 작업만 되돌린다) */
  const afterEdit = (msg: string) => {
    const my = undoSeq.current;
    if (sel != null) focusReq.current = { n: sel };
    const act: ToastAction = {
      label: '실행 취소',
      fn: () => {
        const st = undoRef.current;
        const i = st.findIndex((o) => o.id === my);
        if (i < 0) return toast('이미 되돌린 작업입니다', 'info');
        if (i !== st.length - 1) return toast(`이 작업 뒤에 ${st.length - 1 - i}개 작업이 더 있습니다 — 도구 줄 [되돌리기]로 최근 작업부터 차례로 되돌리세요`, 'info');
        void undo();
      },
    };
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
    committing.current = true;
    try {
      let msg = preOk(kind, r, f, v);
      if (!msg) {
        const sim = await preview('cell', [{ n, values: { [f]: v } }]);
        if (!sim) return;
        const c = sim.get(n);
        if (c && c.st === 'err' && c.bad === f) msg = c.why;
      }
      if (msg) {
        setPending({ n, f, val: v, msg });
        if (how === 'enter') focusReq.current = { n, cell: true };
        return;
      }
      setPending(null);
      const done = await save('cell', [{ n, values: { [f]: v } }], `${rowNo(r)}행 ${fieldLabel(kind, f)} 고침`);
      if (!done?.[0]) return;
      afterEdit(`${rowNo(r)}행 다시 검증 — ${afterVerdict(done[0])}`);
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
    const all = rows.filter((r) => r.st === 'err');
    if (!all.length) return toast('남은 오류가 없습니다', 'info');
    const inView = all.filter((r) => rowVis(r, vf, lastRows));
    const errs = inView.length ? inView : all;
    const list = inView.length ? vis : rows;
    if (!inView.length) setVf(NO_FILTER);
    const i = errs.findIndex((r) => r.n === sel);
    const n = errs[(i + 1) % errs.length]!;
    setSel(n.n);
    const at = list.findIndex((r) => r.n === n.n);
    if (at >= 0) reveal(at);
    focusReq.current = { n: n.n, cell: true };
  };

  /* ---- 수정 제안(BH-086) ---- */
  const sug = cur ? suggestFix(kind, cur) : null;
  const [sugSim, setSugSim] = useState<{ key: string; row: DictBatchRow } | null>(null);
  const sugKey = cur && sug ? `${cur.n}|${ver}|${JSON.stringify(sug.values)}` : '';
  useEffect(() => {
    if (!sugKey || !cur || !sug) return;
    let ok = true;
    void preview('suggest', [{ n: cur.n, values: sug.values }]).then((m) => {
      const row = m?.get(cur.n);
      if (ok && row) setSugSim({ key: sugKey, row });
    });
    return () => {
      ok = false;
    };
  }, [sugKey]);
  const applySug = async (r: DictBatchRow) => {
    const s = suggestFix(kind, r);
    if (!s) return;
    const done = await save('suggest', [{ n: r.n, values: s.values }], `${rowNo(r)}행 수정 제안 적용`);
    if (done?.[0]) afterEdit(`${rowNo(r)}행을 보정했습니다 — ${afterVerdict(done[0], '아직 오류: ')}`);
  };
  /* ---- 선택(충돌 · 후보 · 빠짐) — 되돌리기 기록에 남는다(S6) ---- */
  const choose = async (r: DictBatchRow, edit: DictBatchEdit, label: string, source: DictBatchFixSource) => {
    const done = await save(source, [edit], label);
    if (done && source === 'pick' && edit.pick != null && oneSyllable(r.cands?.[edit.pick] ?? '')) toast('1음절 분해는 의심 — 확인 후 선택했습니다', 'info');
  };
  const whyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [whyDraft, setWhyDraft] = useState<{ n: number; v: string } | null>(null);
  const saveWhy = (n: number, v: string) => {
    setWhyDraft({ n, v });
    if (whyTimer.current) clearTimeout(whyTimer.current);
    whyTimer.current = setTimeout(() => {
      void port.fixes(id, batchRef.current.rev, { source: 'choice', edits: [{ n, unuseWhy: v }] }).then((r) => {
        if (!live.current) return;
        if (!r.ok) return fail('사용 중지 사유를 저장하지 않았습니다', r);
        put(r.data.rows);
        const b = { ...batchRef.current, rev: r.data.rev, fixRev: r.data.fixRev, counts: r.data.counts, updatedAt: new Date().toISOString() };
        batchRef.current = b;
        props.onBatch(b);
      });
    }, 400);
  };
  useEffect(
    () => () => {
      if (whyTimer.current) clearTimeout(whyTimer.current);
    },
    [],
  );

  /* ---- 자동 수정 · 찾아 바꾸기 창 ---- */
  const [autoItems, setAutoItems] = useState<AutoItem[] | null>(null);
  const [frOpen, setFrOpen] = useState(false);
  const frLast = useRef<FrState>({ find: '', col: '' });
  const errs = rows.filter((r) => r.st === 'err');
  const autos = errs.filter((r) => rowVis(r, vf, lastRows) && suggestFix(kind, r)?.auto);
  const openAuto = async () => {
    if (!canWrite) return roToast();
    if (!autos.length) return toast('지금 보이는 행에는 자동 수정 대상이 없습니다 — 필터를 바꿔 보세요', 'info');
    const list = autos.map((r) => ({ r, fix: suggestFix(kind, r)!.values as Record<string, string> }));
    const sims = await preview('auto', list.map((i) => ({ n: i.r.n, values: i.fix })));
    if (!sims) return;
    setAutoItems(list.map((i) => ({ ...i, sim: sims.get(i.r.n) ?? i.r })));
  };
  const applyAuto = async (picked: AutoItem[]) => {
    const total = autoItems?.length ?? 0;
    setAutoItems(null);
    const done = await save('auto', picked.map((i) => ({ n: i.r.n, values: i.fix })), `자동 수정 ${picked.length}건`);
    if (!done) return;
    const still = done.filter((r) => r.st === 'err').length;
    if (picked.length > 1) setVf({ st: '', rule: '', recent: true });
    afterEdit(`자동 수정 ${picked.length}건 적용${still ? ` · ${still}건은 아직 오류` : ''}${total > picked.length ? ` · ${total - picked.length}건은 고르지 않아 그대로` : ''}`);
  };
  const openFr = () => {
    if (!canWrite) return roToast();
    setFrOpen(true);
  };
  const applyFr = async (ok: FrRow[]) => {
    const edits = frEdits(ok);
    const done = await save('replace', edits, `찾아 바꾸기 ${ok.length}칸`);
    if (!done) return;
    const still = done.filter((r) => r.st === 'err').length;
    if (edits.length > 1) setVf({ st: '', rule: '', recent: true });
    afterEdit(`찾아 바꾸기 — ${ok.length}칸(${edits.length}행) 바꿨습니다${still ? ` · ${still}행은 아직 오류` : ''}`);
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
  const rules = errRules(rows);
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
                {first > 0 ? <tr className="vpad" aria-hidden="true" style={{ height: first * ROW_H }} /> : null}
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
                {last < vis.length ? <tr className="vpad" aria-hidden="true" style={{ height: (vis.length - last) * ROW_H }} /> : null}
                {!vis.length && load.end ? (
                  <tr className="er none">
                    <td colSpan={cols.length + 3} className="caption muted u-tc u-p-32">
                      이 조건의 행이 없습니다
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            {!load.end ? (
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
              onChoose={(edit, label, source) => void choose(cur, edit, label, source)}
              onWhy={(v) => saveWhy(cur.n, v)}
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
  onChoose: (edit: DictBatchEdit, label: string, source: DictBatchFixSource) => void;
  onWhy: (v: string) => void;
}) {
  const { kind, r, canWrite } = props;
  const m = DICT_ROW_STATE_META[r.st];
  const badge = m.tone === 'mute' ? 'badge' : `badge b-${m.tone}`;
  const off = !canWrite;
  const inDict = !!r.itemId;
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
  const three = r.st === 'conflict' && r.three?.length ? r.three : null;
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
            {cmpFields(kind).map((f) => {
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
            <input className="input" id="ms-why" disabled={off} value={why} maxLength={1000} onChange={(e) => props.onWhy(e.currentTarget.value)} />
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
