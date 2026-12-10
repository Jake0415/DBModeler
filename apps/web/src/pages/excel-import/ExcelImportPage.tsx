/**
 * 사전 엑셀 일괄(SC-13) 1 ~ 4단계 — 목업 docs/ux/mockups/excel-import.html. 경로 /excel-import[?kind=단어|도메인|용어|코드][&mode=init].
 * ① 방식 · 종류 → ② 올리기(형식 · 20MB는 화면, 10만 행은 서버) → [열 매핑 확인] = 올리기(202) · 머리글 읽기 → ③ 열 매핑(공용 mapHeaders 미리보기)
 * → [검증 시작] = (바꾼 매핑이면 PUT mapping) + 묶음 폴링(DICT_BATCH_POLL_MS) → ④ 진행률 → ready면 ⑤ 자리(분류 건수 · 첫 쪽 표). ⑤ 보정 · ⑥ 신청은 다음 작업(T-P3-105 · 106).
 * 권한: 화면 · 올리기 dict.view(경로 가드), 고치기 · 신청 dict.request(canNow — 없으면 조회 전용 배너, 신청 쪽 단추 숨김).
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { DICT_BATCH_CMP, DICT_BATCH_CALC, DICT_BATCH_HEADER_SPECS, DICT_BATCH_POLL_MS, DICT_ROW_LABELS, DICT_ROW_STATE_META, type DictBatchKind, type DictBatchMode, type DictRowValues } from '@neodb/domain';
import { mapHeaders, type HeaderSpec } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { useIdempotency } from '../../lib/idempotency';
import { useDocTitle } from '../useDocTitle';
import { DICT_NEED } from '../dictionary/DictionaryPage';
import { saveBlob } from '../ddl/outputsPort';
import { dictBatchPort } from './dictBatchPort';
import {
  CANCELLED,
  CHIP_ORDER,
  DROP_LATE,
  KINDS,
  MISSING_HINT,
  MODE_LOCKED,
  RO_REASON,
  STAGES,
  TITLE,
  batchFail,
  blText,
  blankFormName,
  crumbText,
  doneToast,
  dropManyToast,
  fileProblem,
  fmtSize,
  hintText,
  kindChangedToast,
  kindDef,
  kindFromParam,
  kindLockedToast,
  mapNote,
  mapOk,
  mapRows,
  mappingOverrides,
  missingText,
  modeFromParam,
  newBatchToast,
  nextDisabled,
  nextLabel,
  overridesBody,
  prevDisabled,
  progressText,
  recentRow,
  roBanner,
  sampleCsv,
  sampleName,
  savedText,
  stageOf,
  stepItems,
  type FileProblem,
  type XStep,
} from './excelRules';
import type { DictBatch, DictBatchRow, HeaderMapLite } from './types';
import './excel-import.css';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 문구 안 <b>…</b>만 굵게(HTML로 넣지 않음) */
function Rich({ text }: { text: string }) {
  const parts = text.split(/<b>(.*?)<\/b>/g);
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}
const hasFiles = (e: { dataTransfer: DataTransfer | null }) => !!e.dataTransfer && [...(e.dataTransfer.types ?? [])].includes('Files');

export function ExcelImportPage() {
  useDocTitle(`${TITLE} · NeoDB`);
  const api = useApi();
  const port = useMemo(() => dictBatchPort(api), [api]);
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const uploadIdem = useIdempotency();
  const sp = new URLSearchParams(loc.search);

  /* ---- 권한 ---- */
  const canWrite = canNow(me, 'dict.request', today);
  const viewAll = canNow(me, 'excel.viewall', today);

  /* ---- 상태 ---- */
  const [cur, setCurState] = useState<XStep>(1);
  const curRef = useRef<XStep>(1);
  const setCur = (s: XStep) => {
    curRef.current = s;
    setCurState(s);
  };
  const [mode, setMode] = useState<DictBatchMode>(() => modeFromParam(sp.get('mode')));
  const [kind, setKind] = useState<DictBatchKind>(() => kindFromParam(sp.get('kind')));
  const [file, setFile] = useState<File | null>(null);
  const [ferr, setFerr] = useState<FileProblem | null>(null);
  const [batch, setBatch] = useState<DictBatch | null>(null);
  const [hm, setHm] = useState<HeaderMapLite | null>(null);
  const [ov, setOv] = useState<Record<number, string | null>>({});
  const [example, setExample] = useState<DictRowValues>({});
  const [rows, setRows] = useState<DictBatchRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [redirect, setRedirect] = useState<string | null>(null);
  const [recent, setRecent] = useState<DictBatch[] | null>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const pollGen = useRef(0);
  const mounted = useRef(true);
  // StrictMode는 effect를 정리 → 다시 설정한다 — 설정 때 true로 되돌려야 응답을 버리지 않는다(TP3104-01)
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pollGen.current++;
    };
  }, []);
  /** 지금 고른 파일 · 종류 · 방식 — 늦게 온 올리기 응답을 가려낸다(TP3104-04) */
  const nowRef = useRef({ file, kind, mode });
  nowRef.current = { file, kind, mode };
  const [cancelling, setCancelling] = useState(false);
  /** 저장된 묶음(검증을 마친 임시 저장) — 방식 · 종류를 바꾸지 않는다 */
  const saved = batch && batch.status === 'ready' ? batch : null;

  /* ---- 최근 업로드 ---- */
  useEffect(() => {
    let live = true;
    void port.list(viewAll ? 'all' : 'me', 4).then((r) => {
      if (!live) return;
      setRecent(r.ok ? r.data.items.slice(0, 4) : []);
    });
    return () => {
      live = false;
    };
  }, [port, viewAll]);

  /* ---- 응답 공통: 401 · 403은 공통 화면으로 ---- */
  const here = loc.pathname + loc.search;
  const handleAuth = (status: number, error: { code: string; message: string }): boolean => {
    const r = authRedirect(status, error, here, { need: DICT_NEED, what: TITLE });
    if (!r) return false;
    setRedirect(r.to);
    return true;
  };

  /* ---- 파일 ---- */
  const takeFile = (f: File | undefined) => {
    if (!f) return;
    setFerr(null);
    if (curRef.current === 1) setCur(2);
    const p = fileProblem(f);
    setBatch(null);
    setHm(null);
    setOv({});
    if (p) {
      setFile(null);
      setFerr(p);
      return;
    }
    setFile(f);
    toast(`‘${f.name}’ 올림 — ${fmtSize(f.size)}`, 'success');
  };
  const openPicker = () => {
    const i = fileIn.current;
    if (!i) return;
    i.value = '';
    i.click();
  };
  const dropKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault();
      openPicker();
    }
  };
  const dropClick = (e: { target: EventTarget }) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    openPicker();
  };
  // 페이지 어디로 끌어도 1 · 2단계면 상자가 강조되고, 그 밖에서는 놓기 커서 ‘없음’(목업 dragenter · dragover · drop)
  useEffect(() => {
    let n = 0;
    const enter = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      n++;
      document.body.classList.toggle('dragging', curRef.current <= 2);
    };
    const leave = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      n = Math.max(0, n - 1);
      if (!n) document.body.classList.remove('dragging');
    };
    const overDoc = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = curRef.current <= 2 ? 'copy' : 'none';
    };
    const drop = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      n = 0;
      document.body.classList.remove('dragging');
      setOver(null);
      if (curRef.current > 2) {
        toast(DROP_LATE, 'info');
        return;
      }
      const fs = e.dataTransfer?.files;
      if (!fs?.length) return;
      if (fs.length > 1) toast(dropManyToast(fs.length), 'info');
      takeFileRef.current(fs[0]);
    };
    document.addEventListener('dragenter', enter);
    document.addEventListener('dragleave', leave);
    document.addEventListener('dragover', overDoc);
    document.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('dragenter', enter);
      document.removeEventListener('dragleave', leave);
      document.removeEventListener('dragover', overDoc);
      document.removeEventListener('drop', drop);
      document.body.classList.remove('dragging');
    };
  }, [toast]);
  const takeFileRef = useRef(takeFile);
  takeFileRef.current = takeFile;
  const zoneOver = (id: string) => (e: DragEvent<HTMLDivElement>) => {
    if (hasFiles(e)) setOver(id);
  };

  /* ---- 방식 · 종류 ---- */
  const chooseMode = (m: DictBatchMode) => {
    if (m === mode) return;
    // 저장된 묶음의 방식은 권한과 상관없이 잠근다(그 묶음을 다시 쓰므로 — TP3104-07)
    if (saved) {
      toast(MODE_LOCKED, 'info');
      return;
    }
    setMode(m);
  };
  const chooseKind = (k: DictBatchKind) => {
    if (k === kind) return;
    if (saved) {
      toast(kindLockedToast(saved.no, saved.kind), 'info');
      return;
    }
    setKind(k);
    setBatch(null);
    setHm(null);
    setOv({});
    setRows([]);
    if (file) {
      setFile(null);
      toast(kindChangedToast(k), 'info');
    }
  };
  const repick = () => {
    if (batch && canWrite && batch.fixRev > 0) toast(newBatchToast(batch.no), 'info');
    setBatch(null);
    setHm(null);
    setOv({});
    setRows([]);
    setFile(null);
  };
  const trySample = () => {
    takeFile(new File([sampleCsv(kind)], sampleName(kind), { type: 'text/csv' }));
  };

  /* ---- 서버 ---- */
  const fail = (b: DictBatch) => {
    setFerr(batchFail(b));
    setFile(null);
    setBatch(null);
    setHm(null);
    setCur(2);
  };
  /** failed 처리 — 필수 열 빠짐(HEADER_MISSING)은 매핑으로 고칠 수 있어 파일을 두고 3단계에서 고친다(계약 PUT mapping은 failed에서도 받음) */
  const failed = (b: DictBatch, h: HeaderMapLite | null) => {
    if (b.errorCode === 'HEADER_MISSING' && h) {
      setBatch(b);
      setHm(h);
      setCur(3);
      return;
    }
    fail(b);
  };
  /** 올리기(202) — 실패면 배너 · 공통 화면, 성공이면 묶음 */
  const upload = async (): Promise<DictBatch | null> => {
    if (!file) return null;
    const key = uploadIdem.key(JSON.stringify([file.name, file.size, file.lastModified, kind, mode]));
    const r = await port.upload({ file, kind, mode, idempotencyKey: key });
    uploadIdem.settle(r);
    if (!mounted.current) return null;
    // 기다리는 사이 파일 · 종류 · 방식을 바꿨으면 그 응답은 버린다
    const now = nowRef.current;
    if (now.file !== file || now.kind !== kind || now.mode !== mode) return null;
    if (r.ok) {
      setBatch(r.data);
      return r.data;
    }
    if (handleAuth(r.status, r.error)) return null;
    if (r.error.code === 'VALIDATION_FILE_TOO_LARGE' || r.error.code === 'VALIDATION_FILE_TYPE') {
      setFerr({ ...batchFail({ errorCode: r.error.code === 'VALIDATION_FILE_TYPE' ? 'FILE_UNREADABLE' : 'FILE_TOO_MANY_ROWS', errorMsg: r.error.message }), kind: r.error.code === 'VALIDATION_FILE_TYPE' ? 'type' : 'limit' });
      setFile(null);
      return null;
    }
    toast(failureSentence('올리지 못했습니다', r.error), 'danger');
    return null;
  };
  /** 묶음 조회 폴링 — 끝(until)이 맞거나 실패 · 화면 이동이면 멈춘다 */
  const poll = useCallback(
    async (id: string, until: (b: DictBatch, h: HeaderMapLite | null) => boolean, onTick: (b: DictBatch, h: HeaderMapLite | null) => void): Promise<{ b: DictBatch; h: HeaderMapLite | null } | null> => {
      const gen = ++pollGen.current;
      for (;;) {
        const r = await port.get(id);
        if (gen !== pollGen.current || !mounted.current) return null;
        if (!r.ok) {
          if (!handleAuthRef.current(r.status, r.error)) toast(failureSentence('검증 상태를 받지 못했습니다', r.error), 'danger');
          return null;
        }
        onTick(r.data.batch, r.data.headerMap);
        if (r.data.batch.status === 'failed' || until(r.data.batch, r.data.headerMap)) return { b: r.data.batch, h: r.data.headerMap };
        await sleep(DICT_BATCH_POLL_MS);
        if (gen !== pollGen.current || !mounted.current) return null;
      }
    },
    [port, toast],
  );
  /** 열 매핑 PUT에 보낼 전체 overrides — 미리보기와 같은 함수(mappingOverrides). 머리글을 못 읽었으면 고른 값만 */
  const fullOv = (picked: Record<number, string | null>): Record<number, string | null> => {
    if (!hm) return picked;
    try {
      return mappingOverrides(kind, hm, picked);
    } catch {
      return picked;
    }
  };
  const handleAuthRef = useRef(handleAuth);
  handleAuthRef.current = handleAuth;

  /** ③ 머리글이 올 때까지 */
  const readHeaders = async (b: DictBatch) => {
    const res = await poll(
      b.id,
      (_x, h) => !!h,
      (x, h) => {
        setBatch(x);
        if (h) setHm(h);
      },
    );
    if (res?.b.status === 'failed') failed(res.b, res.h);
  };
  /** ④ 검증이 끝날 때까지 → ⑤. 서버가 확정한 머리글 매핑(고른 열 포함)도 받아 둔다 — 3단계로 돌아와도 그대로(TP3104-R1-01) */
  const validate = async (b: DictBatch) => {
    const res = await poll(
      b.id,
      (x) => x.status !== 'reading',
      (x, h) => {
        setBatch(x);
        if (h) setHm(h);
      },
    );
    if (!res || curRef.current !== 4) return;
    if (res.b.status === 'failed') {
      failed(res.b, res.h);
      return;
    }
    // 완료(5단계 · 임시 저장 안내)는 ready에서만 — 신청됨 · 취소 등은 묶음을 놓고 열 매핑으로(TP3104-R1-02)
    if (res.b.status !== 'ready') {
      setBatch(null);
      setCur(3);
      toast(`검증을 마치지 않았습니다 — ${res.b.no}은(는) ‘${res.b.state}’ 상태입니다. 열 매핑으로 돌아왔습니다`, 'info');
      return;
    }
    setCur(5);
    toast(doneToast(res.b.no), 'info');
    const rr = await port.rows(res.b.id, 200);
    if (mounted.current && rr.ok) setRows(rr.data.items);
  };
  // 예시 값 — 행이 저장된 뒤(읽기를 마친 묶음)의 첫 행
  useEffect(() => {
    if (!batch || batch.status !== 'ready' || Object.keys(example).length) return;
    let live = true;
    void port.rows(batch.id, 1).then((r) => {
      if (live && r.ok && r.data.items[0]) setExample(r.data.items[0].values);
    });
    return () => {
      live = false;
    };
  }, [batch, example, port]);
  // ⑤로 오면 상태 칩에 포커스(목업 — 검증 완료 뒤)
  const chipsRef = useRef<HTMLDivElement>(null);
  const focusChips = useRef(false);
  useEffect(() => {
    if (cur === 5 && focusChips.current) {
      focusChips.current = false;
      chipsRef.current?.focus();
    }
  }, [cur]);

  /* ---- 단계 이동 ---- */
  const [focusHead, setFocusHead] = useState(0);
  const headRef = useRef<HTMLHeadingElement | null>(null);
  const curStepRef = useRef<HTMLSpanElement | null>(null);
  // 제목이 없는 단계(2단계 등)면 단계 막대의 현재 단계 표시로(TP3104-06)
  useEffect(() => {
    if (focusHead) (headRef.current ?? curStepRef.current)?.focus();
  }, [focusHead]);
  const goto = (k: XStep) => {
    pollGen.current++;
    setCur(k);
    setFocusHead((n) => n + 1);
  };
  const onPrev = () => {
    if (cur === 1 || cur === 4) return;
    pollGen.current++;
    setCur(cur === 5 ? 3 : ((cur - 1) as XStep));
  };
  const onNext = async () => {
    if (busy || nextDisabled(cur, !!file)) return;
    if (cur === 1) return setCur(2);
    if (cur === 2) {
      setBusy(true);
      try {
        const b = batch ?? (await upload());
        // 기다리는 사이 [이전] 등으로 단계를 떠났으면 넘기지 않는다
        if (!b || curRef.current !== 2) return;
        setCur(3);
        if (!hm) await readHeaders(b);
      } finally {
        if (mounted.current) setBusy(false);
      }
      return;
    }
    if (cur === 3) {
      setBusy(true);
      try {
        let b = batch && batch.status !== 'discarded' ? batch : await upload();
        if (!b || curRef.current !== 3) return;
        if (Object.keys(ov).length) {
          // 계약: 열 매핑은 ready · failed에서만(읽는 중이면 409) — 읽기가 끝날 때까지 기다린 뒤 보낸다
          if (b.status === 'reading') {
            const res = await poll(b.id, (x) => x.status !== 'reading', (x) => setBatch(x));
            if (!res || curRef.current !== 3) return;
            b = res.b;
            if (b.status === 'failed' && b.errorCode !== 'HEADER_MISSING') {
              fail(b);
              return;
            }
          }
          if (b.status !== 'ready' && b.status !== 'failed') return;
          // 미리보기와 같은 전체 매핑(서버 확정 + 지금 고친 열) — 서버는 요청 overrides만 적용하므로 새 선택만 보내면 앞서 고른 필수 열이 빠진다(TP3104-R2-01)
          const r = await port.mapping(b.id, b.rev, overridesBody(fullOv(ov)));
          if (!mounted.current) return;
          if (!r.ok) {
            if (!handleAuth(r.status, r.error)) toast(failureSentence('열 매핑을 저장하지 못했습니다', r.error), 'danger');
            return;
          }
          b = r.data;
          setBatch(b);
          setOv({});
        } else if (b.status === 'failed') return; // 필수 열을 고르기 전에는 검증하지 않는다(단추도 흐리게)
        setCur(4);
        focusChips.current = true;
        setBusy(false);
        await validate(b);
      } finally {
        if (mounted.current) setBusy(false);
      }
      return;
    }
    if (cur === 5 && canWrite) setCur(6);
  };
  /** [취소] — 서버가 이미 끝냈어도 취소를 보내고, 응답을 받은 뒤에만 알리고 돌아간다. 거절(409 · 403)이면 이유를 보이고 검증을 계속 지켜본다(TP3104-03) */
  const cancelValidate = async () => {
    if (cancelling) return;
    const b = batch;
    const back = () => {
      setCur(3);
      setBatch(null);
      toast(CANCELLED, 'info');
    };
    pollGen.current++;
    if (!b || b.status === 'discarded') return back();
    setCancelling(true);
    const r = await port.discard(b.id, b.rev);
    if (!mounted.current) return;
    setCancelling(false);
    if (r.ok) return back();
    if (r.status !== 403 && handleAuth(r.status, r.error)) return;
    // 403 사유는 계약상 한 문장(‘…만 …할 수 있습니다’) — 일반 오류로 바꾸지 않고 그대로(TP3104-R1-03)
    const head = '검증을 취소하지 못했습니다';
    toast(r.status === 403 && r.error.message.trim() && r.error.message.split(/\.\s+/).length < 3 ? `${head}. ${r.error.message}` : failureSentence(head, r.error), 'danger');
    if (curRef.current === 4) void validate(b);
  };
  /** [빈 양식] — 고른 종류의 빈 양식 XLSX(계약 dict-exports scope blank) */
  const downloadBlank = async () => {
    const r = await port.blank(kind);
    if (!mounted.current) return;
    if (!r.ok) {
      if (!handleAuth(r.status, r.error)) toast(failureSentence('빈 양식을 내려받지 못했습니다', r.error), 'danger');
      return;
    }
    const name = r.fileName ?? blankFormName(kind);
    saveBlob(r.data, name);
    toast(`${name} 내려받음 — 안내·목록 시트 포함`, 'success');
  };

  if (redirect) return <Navigate to={redirect} replace />;

  /* ---- 그리기 값 ---- */
  const K = kindDef(kind);
  const headers = hm?.columns.map((c) => c.header) ?? [];
  // 열 매핑 미리보기 — 공용 mapHeaders(서버와 같은 함수)로 고른 값까지 반영
  // 서버가 확정한 매핑(고른 열 = 머리글만으로 정해지는 연결과 다른 열)을 바탕으로, 그 위에 지금 고른 값(TP3104-R1-01)
  const preview: HeaderMapLite | null = hm
    ? (() => {
        try {
          const m = mapHeaders(headers, DICT_BATCH_HEADER_SPECS[kind] as unknown as HeaderSpec, mappingOverrides(kind, hm, ov));
          return { columns: m.columns, missing: m.missing, req: m.req, legacy: m.legacy };
        } catch {
          return hm;
        }
      })()
    : null;
  const mrows = preview ? mapRows(kind, hm!, example).map((r) => ({ ...r, picked: ov[r.index] ?? null })) : [];
  const note = mapNote(kind, mrows);
  const hasHidden = !!hm?.columns.some((c) => c.key === '_id');
  const fileName = batch?.fileName ?? file?.name ?? '';
  const ext = (/\.([a-z0-9]+)$/i.exec(fileName)?.[1] ?? 'xlsx').toUpperCase();
  const pct = batch?.progress ?? 0;
  const counts = saved?.counts ?? null;
  const total = counts ? Object.values(counts).reduce((a, n) => a + n, 0) : 0;
  const pickKeys = (DICT_BATCH_HEADER_SPECS[kind].keys as readonly string[]).filter((k) => !k.startsWith('_'));
  const labels = DICT_BATCH_HEADER_SPECS[kind].labels as Record<string, string>;
  const cols = DICT_BATCH_CMP[kind].filter((k) => !(kind === 'domain' && k === 'scale'));
  const gridCols = kind === 'term' ? (['name', 'abbr', 'dom', 'desc'] as const) : cols;
  const calc = DICT_BATCH_CALC[kind] as readonly string[];
  const showNext = !(cur >= 5 && !canWrite) && cur !== 6;
  // 3단계 — 필수 열이 연결되지 않으면 [검증 시작] 흐리게 + 이유(TP3104-02)
  const mapBlocked = cur === 3 && !!preview && preview.missing.length > 0;

  const step = (k: XStep, body: ReactNode, cls = 'pad') => (
    <section className={`stepview${cur === k ? ' on' : ''}`} data-step={k}>
      {cur === k ? <div className={cls}>{body}</div> : null}
    </section>
  );
  const h2 = (text: string, mb = 'u-mb-12') => (
    <h2 className={`u-fs-16 ${mb}`} tabIndex={-1} ref={headRef}>
      {text}
    </h2>
  );
  const errBanner = (id: string, p: FileProblem) => (
    <div className="banner danger u-mt-12" id={id}>
      <Icon name="warn" />
      <div>
        <b>{p.head}</b>
        {p.tail ? ` · ${p.tail}` : ''}
      </div>
    </div>
  );

  return (
    <div className="xi2" id="xi2">
      <div className="page-header">
        <h1>{TITLE}</h1>
        <span className="badge" id="crumb">
          {crumbText(kind, saved?.no)}
        </span>
      </div>
      <nav className="stepbar" aria-label="가져오기 단계">
        <div className="steps" id="steps">
          {stepItems(cur).map((s, i) => {
            const inner = (
              <>
                <span className="n">{s.state === 'done' ? <Icon name="check" size={12} /> : s.k}</span>
                {s.name}
              </>
            );
            return (
              <Fragment key={s.k}>
                {i ? <span className="step-sep" aria-hidden="true" /> : null}
                {s.back ? (
                  <button type="button" className={`step ${s.state}`} data-goto={s.k} title={`${s.name} 단계로 돌아가기`} onClick={() => goto(s.k)}>
                    {inner}
                  </button>
                ) : (
                  <span
                    className={`step ${s.state}`.trim()}
                    aria-current={s.state === 'cur' ? 'step' : undefined}
                    {...(s.state === 'cur' ? { ref: curStepRef, tabIndex: -1 } : {})}
                  >
                    {inner}
                  </span>
                )}
              </Fragment>
            );
          })}
        </div>
      </nav>

      <div className="page-body">
        <div className="main">
          {!canWrite ? (
            <div className="pad u-pb-0">
              <div className="banner info" id="ro-banner">
                <Icon name="info" />
                <div className="grow">
                  <Rich text={roBanner(me.name, RO_REASON)} />
                </div>
                <a className="btn sm" href="/uploads">
                  업로드 이력
                </a>
              </div>
            </div>
          ) : null}
          <input type="file" id="file-in" accept=".xlsx,.xls,.csv" hidden ref={fileIn} onChange={(e) => takeFile(e.currentTarget.files?.[0])} />

          {step(
            1,
            <>
              {h2('가져오는 방식 · 종류 고르기')}
              <div className="modes" role="radiogroup" aria-label="가져오는 방식">
                {(
                  [
                    ['roundtrip', '편집용 파일 다시 올리기', <>사전에서 [내려받기 › 편집용 엑셀]로 받아 고친 파일. 숨김 열(항목 ID·버전·기준본)로 <b>바뀐 것만</b> 찾아 신규·변경으로 나눕니다.</>],
                    ['init', '새 항목 등록 (빈 양식)', <>처음 적재하거나 새 항목만 올릴 때. 기관 사전이 비어 있으면 <b>초기 적재</b>로 기록됩니다.</>],
                  ] as const
                ).map(([m, t, d]) => (
                  <div
                    key={m}
                    className={`modecard${mode === m ? ' on' : ''}`}
                    data-mode={m === 'init' ? 'new' : 'round'}
                    tabIndex={0}
                    role="button"
                    onClick={() => chooseMode(m)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        chooseMode(m);
                      }
                    }}
                  >
                    <input type="radio" name="mode" checked={mode === m} readOnly aria-label={m === 'init' ? '새 항목 등록' : t} tabIndex={-1} />
                    <div>
                      <b>{t}</b>
                      <div className="caption muted">{d}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="section-t">종류</div>
              <div className="kindrow">
                <div id="kinds" role="group" aria-label="종류">
                  {KINDS.map((k) => (
                    <button key={k.kind} type="button" className={`kindcard${k.kind === kind ? ' on' : ''}`} data-k={k.ko} title={k.desc} aria-pressed={k.kind === kind} onClick={() => chooseKind(k.kind)}>
                      {k.label}
                    </button>
                  ))}
                </div>
                <span className="caption muted" id="kind-desc">
                  {K.desc}
                </span>
              </div>
              {K.note ? (
                <div className="banner u-mt-8" id="kind-note">
                  <Icon name="info" />
                  <div id="kind-note-t">
                    <Rich text={K.note} />
                  </div>
                </div>
              ) : null}
              <div
                className={`drop drop-mini u-mt-16${over === 'drop1' ? ' over' : ''}`}
                id="drop1"
                data-drop=""
                tabIndex={0}
                role="button"
                aria-label="엑셀 · CSV 파일 끌어 놓기 또는 선택 — 위에서 고른 방식 · 종류로 올립니다"
                onClick={dropClick}
                onKeyDown={dropKey}
                onDragOver={zoneOver('drop1')}
                onDragLeave={() => setOver(null)}
              >
                <span className="drop-ic" aria-hidden="true">
                  <Icon name="upload" />
                </span>
                <div className="grow">
                  <b className="u-fg">엑셀 파일을 여기로 끌어 놓으세요</b>
                  <div className="caption">위에서 고른 방식 · 종류로 바로 올립니다 · XLSX · XLS · CSV · 최대 20MB</div>
                </div>
                <button className="btn" type="button" data-pickfile="" onClick={openPicker}>
                  <Icon name="upload" />
                  파일 선택
                </button>
              </div>
              <div className="flex u-mt-12 u-gap-16">
                <a className="btn sm ghost" href="/dictionary#download">
                  <Icon name="down" />
                  편집용 엑셀 (사전에서)
                </a>
                <button className="btn sm ghost" type="button" id="dl-blank" onClick={() => void downloadBlank()}>
                  <Icon name="down" />빈 양식
                </button>
              </div>
              <div className="recent-grid">
                <div>
                  <div className="flex">
                    <div className="section-t u-m-0">최근 업로드</div>
                    <span className="grow" />
                    <a className="caption" href="/uploads">
                      업로드 이력 전체
                    </a>
                  </div>
                  <table className="tbl box u-mt-8">
                    <thead>
                      <tr>
                        <th>업로드</th>
                        <th>파일</th>
                        <th>상태</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody id="recent">
                      {recent === null ? null : recent.length ? (
                        recent.map((b) => {
                          const x = recentRow(b, me.id);
                          return (
                            <tr key={b.id}>
                              <td className="mono">
                                {x.no}
                                <div className="caption faint">{x.at}</div>
                              </td>
                              <td>
                                {b.fileName}
                                <div className="caption faint">{x.file}</div>
                              </td>
                              <td>
                                <span className={`badge ${x.badge.cls}`.trim()}>{x.badge.text}</span>
                                {x.hold ? (
                                  <>
                                    {' '}
                                    <span className="badge b-warning" title="앞선 신청이 끝나면 업로드 이력에서 [보류 행 다시 검증]으로 이어서 신청">
                                      {x.hold}
                                    </span>
                                  </>
                                ) : null}
                                {x.doc ? (
                                  <>
                                    {' '}
                                    <a href={`/approvals?doc=${encodeURIComponent(x.doc)}`} className="caption">
                                      {x.doc}
                                    </a>
                                  </>
                                ) : null}
                              </td>
                              <td>
                                <a className={x.action.label === '이어서 작업' ? 'btn sm' : 'caption'} href={x.action.href}>
                                  {x.action.label}
                                </a>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr className="er none">
                          <td colSpan={4} className="caption muted u-tc u-p-16">
                            최근 업로드가 없습니다
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="card">
                  <div className="section-t u-mt-0">왕복 편집 규칙</div>
                  <div className="caption u-lh-22">
                    · <b>빈 칸 = 그대로 둠.</b> 값을 지우려면 <span className="mono">#지움</span>
                    <br />· 모든 칸을 글자로 읽습니다(앞자리 0·날짜 자동 변환 경고)
                    <br />· 용어 영문약어명·도메인명은 계산 값이라 고쳐도 반영되지 않습니다
                    <br />· 파일에서 지운 행은 <b>자동 삭제하지 않습니다</b>
                    <br />· 결재 중인 항목에 고친 값은 <b>보류</b>로 보존됩니다
                  </div>
                </div>
              </div>
            </>,
          )}

          {step(
            2,
            <>
              <div
                className={`drop${over === 'drop2' ? ' over' : ''}`}
                id="drop2"
                data-drop=""
                tabIndex={0}
                role="button"
                aria-label="엑셀 · CSV 파일 끌어 놓기 또는 선택"
                onClick={dropClick}
                onKeyDown={dropKey}
                onDragOver={zoneOver('drop2')}
                onDragLeave={() => setOver(null)}
              >
                <span className="drop-ic drop-ic-lg" aria-hidden="true">
                  <Icon name="upload" />
                </span>
                <b className="u-fg drop-t">엑셀 파일을 여기로 끌어 놓으세요</b>
                <div className="caption">
                  또는 [파일 선택] · XLSX · XLS · CSV(UTF-8/CP949 자동 판별) · <b>최대 20MB · 10만 행</b> 중 먼저 걸리는 쪽
                </div>
                <div className="u-mt-12 flex u-gap-8 drop-btns">
                  <button className="btn" type="button" data-pickfile="" onClick={openPicker}>
                    <Icon name="upload" />
                    파일 선택
                  </button>
                  <button className="btn ghost" type="button" id="pick" onClick={trySample}>
                    예시 파일로 해 보기
                  </button>
                </div>
              </div>
              {ferr?.kind === 'type' ? errBanner('type-err', ferr) : null}
              {ferr && ferr.kind !== 'type' ? errBanner(ferr.kind === 'limit' ? 'big-err' : 'file-err', ferr) : null}
              {file ? (
                <div id="filecard">
                  <div className="card u-mt-16 u-flex u-gap-12 u-ai-c">
                    <span className="badge">{ext}</span>
                    <div className="grow">
                      <b id="fc-name">{file.name}</b>
                      <div className="caption muted" id="fc-meta">
                        {fmtSize(file.size)} · {K.sheet} 양식
                      </div>
                    </div>
                    <button className="btn ghost sm" type="button" id="repick" onClick={repick}>
                      바꾸기
                    </button>
                  </div>
                  <div className="banner success u-mt-8" id="bl-ok">
                    <Icon name="check" />
                    <div id="bl-t">
                      <Rich text={blText(mode, batch?.baselineId ?? null)} />
                    </div>
                  </div>
                </div>
              ) : null}
            </>,
          )}

          {step(
            3,
            <>
              {h2('열 매핑 확인', 'u-mb-4')}
              <div className="mapsum">
                <b id="map-file">{fileName}</b>
                <span className="sep" aria-hidden="true" />
                필수 항목 <b id="map-req">{preview?.req ?? '—'}</b> 연결
                <span className="sep" aria-hidden="true" />
                <span id="map-note">
                  {note ? (
                    <>
                      <span className={`badge ${note.badge.startsWith('확인') ? 'b-warning' : 'b-info'}`}>{note.badge}</span> {note.text}
                    </>
                  ) : null}
                </span>{' '}
                <button className="btn ghost sm" type="button" id="map-repick" onClick={() => goto(2)}>
                  파일 바꾸기
                </button>
              </div>
              <div className="caption muted u-mb-12">머리글 이름으로 자동 연결했습니다(위치로 연결하지 않음).</div>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>파일 머리글</th>
                    <th>예시 값</th>
                    <th>NeoDB 항목</th>
                    <th>상태</th>
                  </tr>
                </thead>
                <tbody id="map-body" aria-busy={!hm}>
                  {mrows.map((r) => (
                    <tr key={r.index}>
                      <td className={r.badge === '왕복 식별' ? 'mono caption' : undefined}>{r.header}</td>
                      <td className="mono">{r.example}</td>
                      <td>
                        {r.pick ? (
                          <select className="input u-w-200" aria-label={`${r.header} 열 매핑`} value={r.picked ?? ''} onChange={(e) => setOv((o) => ({ ...o, [r.index]: e.target.value || null }))}>
                            <option value="">(가져오지 않음)</option>
                            {pickKeys.map((k) => (
                              <option key={k} value={k}>
                                {labels[k] ?? k}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <>
                            {r.to}
                            {r.alias ? (
                              <>
                                {' '}
                                <span className="caption faint">(구 양식 별칭)</span>
                              </>
                            ) : null}
                            {r.calc ? (
                              <>
                                {' '}
                                <span className="caption faint">계산 값 — 참고만</span>
                              </>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td>
                        <span className={`badge${r.tone ? ` b-${r.tone}` : ''}`}>{r.badge}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {hm && mapBlocked ? (
                <div className="banner warning u-mt-12" role="alert">
                  <Icon name="warn" />
                  <div id="map-warn">{missingText(labels, preview!.missing)}</div>
                </div>
              ) : hm ? (
                <div className="banner success u-mt-12">
                  <Icon name="check" />
                  <div id="map-ok">
                    <Rich text={mapOk(kind, mode, hasHidden)} />
                  </div>
                </div>
              ) : (
                <div className="caption muted u-mt-12" aria-live="polite">
                  머리글을 읽는 중…
                </div>
              )}
            </>,
          )}

          {step(
            4,
            <>
              {h2('검증·비교 중…')}
              <div className="u-flex u-ai-c u-gap-12">
                <div className="progress grow" id="prog-bar" role="progressbar" aria-label="검증 진행률" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                  <i id="prog" style={{ width: `${pct}%` }} />
                </div>
                <button className="btn sm" type="button" id="cancel-val" title="검증을 멈추고 열 매핑 단계로 돌아갑니다" disabled={cancelling} onClick={() => void cancelValidate()}>
                  취소
                </button>
              </div>
              <div className="caption muted u-mt-8" id="prog-t" aria-live="polite">
                {batch ? progressText(batch.rowsDone, batch.rowsTotal, pct) : ''}
              </div>
              <div className="stages" id="stages">
                {STAGES.map((s, i) => (
                  <span key={s} className={pct >= 100 || i < stageOf(pct) ? 'done' : i === stageOf(pct) ? 'on' : ''}>
                    {s}
                  </span>
                ))}
              </div>
              <div className="banner u-mt-16" id="val-note">
                <Icon name="info" />
                <div className="grow">
                  검증은 서버에서 계속됩니다. 다른 화면으로 가도 끝나면 알림을 보내고, 업로드 이력에서 이어서 볼 수 있습니다. [취소]하면 검증을 멈추고 <b>열 매핑</b>으로 돌아갑니다(아무것도 저장하지 않음).
                </div>
              </div>
            </>,
          )}

          {step(
            5,
            <>
              <div className="toolbar" id="chips" tabIndex={-1} ref={chipsRef}>
                {counts ? (
                  <span className="flex u-gap-8" role="group" aria-label="행 상태">
                    <span className="chip">
                      전체 <span className="n">{total}</span>
                    </span>
                    {CHIP_ORDER.map(([k, l]) => (
                      <span key={k} className={`chip${counts[k] ? '' : ' zero'}`} title={DICT_ROW_STATE_META[k].action}>
                        {l} <span className="n">{counts[k]}</span>
                      </span>
                    ))}
                  </span>
                ) : null}
              </div>
              <div className="scroll">
                <table className="tbl">
                  <thead id="grid-head">
                    <tr>
                      <th>행</th>
                      <th>상태</th>
                      {gridCols.map((c) => (
                        <th key={c}>
                          {(DICT_ROW_LABELS[kind] as Record<string, string>)[c] ?? c}
                          {calc.includes(c) ? <span className="caption faint"> 계산</span> : null}
                        </th>
                      ))}
                      <th>사유 · 규칙</th>
                    </tr>
                  </thead>
                  <tbody id="grid-body">
                    {rows.map((r) => {
                      const m = DICT_ROW_STATE_META[r.st];
                      return (
                        <tr key={r.n} className={`row-${m.tone}`}>
                          <td>{r.r ?? '—'}</td>
                          <td>
                            <span className={`badge${m.tone === 'mute' ? '' : ` b-${m.tone}`}`}>{m.label}</span>
                          </td>
                          {gridCols.map((c) => (
                            <td key={c}>{(r.values as Record<string, string | undefined>)[c] ?? ''}</td>
                          ))}
                          <td>{r.rule ? `${r.rule} · ${r.why}` : r.why}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>,
            'u-flex-col',
          )}

          {step(6, h2('신청'))}

          <div className="rp-foot xfoot u-bg">
            <button className="btn" type="button" id="prev" disabled={prevDisabled(cur)} onClick={onPrev}>
              이전
            </button>
            <span className="savest" id="saved" aria-live="polite">
              {savedText(saved, canWrite)}
            </span>
            <span className="grow" />
            <span className="caption muted" id="hint" aria-live="polite">
              {mapBlocked ? MISSING_HINT : hintText(cur, !!file)}
            </span>
            {showNext ? (
              <button className="btn primary" type="button" id="next" disabled={nextDisabled(cur, !!file) || busy || mapBlocked} title={mapBlocked ? MISSING_HINT : undefined} onClick={() => void onNext()}>
                {nextLabel(cur)}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
