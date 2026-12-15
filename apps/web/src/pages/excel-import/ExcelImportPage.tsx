/**
 * 사전 엑셀 일괄(SC-13) 1 ~ 4단계 — 목업 docs/ux/mockups/excel-import.html. 경로 /excel-import[?kind=단어|도메인|용어|코드][&mode=init].
 * ① 방식 · 종류 → ② 올리기(형식 · 20MB는 화면, 10만 행은 서버) → [열 매핑 확인] = 올리기(202) · 머리글 읽기 → ③ 열 매핑(공용 mapHeaders 미리보기)
 * → [검증 시작] = (바꾼 매핑이면 PUT mapping) + 묶음 폴링(DICT_BATCH_POLL_MS) → ④ 진행률 → ready면 ⑤ 결과 검토 · 보정(ReviewStep — T-P3-105) → ⑥ 신청(SubmitView · 바구니로 보내기 — T-P3-106).
 * 주소: ?resume={묶음 ID · UP-번호}(이어서 작업 · 신청된 묶음 열람) · ?verify=(반영본 확인) · ?step=(예시) — 배너 · 조회 전용은 submitRules entryBanner · roReasonOf.
 * 권한: 화면 · 올리기 dict.view(경로 가드), 고치기 · 신청 dict.request(canNow — 없으면 조회 전용 배너, 신청 쪽 단추 숨김).
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { checkPolicyOf, DICT_BATCH_DESC_APPEND, DICT_BATCH_HEADER_SPECS, DICT_BATCH_NO_RE, DICT_BATCH_POLL_MS, dictBatchRecheckToast, type DictBaseline, type DictBatchRecheckBlocked, type DictBatchKind, type DictBatchMode, type DictRowValues } from '@neodb/domain';
import { canUser, mapHeaders, type HeaderSpec } from '@neodb/rules';
import type { Me } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { canNow, meToActor, rulesCtxFor } from '../../session/access';
import { useCurrentSystem } from '../../shell/openedSystem';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { idemOutcome, useIdempotency } from '../../lib/idempotency';
import { useDocTitle } from '../useDocTitle';
import { DICT_NEED } from '../dictionary/DictionaryPage';
import { saveBlob } from '../ddl/outputsPort';
import { useRulePolicy } from '../rules/policyPort';
import { dictBatchPort } from './dictBatchPort';
import {
  CANCELLED,
  DROP_LATE,
  KINDS,
  MISSING_HINT,
  MODE_LOCKED,
  RO_REASON,
  STAGES,
  VERIFY_POLL_MS,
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
  appendable,
  DESC_APPEND_LABEL,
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
import type { DictBatch, DictBatchDetail, HeaderMapLite } from './types';
import { ReviewStep } from './ReviewStep';
import { Rich, SubmitView, useSubmitData } from './SubmitStep';
import {
  BASKET_EMPTY,
  REREADING,
  REVALIDATED,
  SAVED_ACTOR,
  SAVED_POLICY,
  SAVED_TAB,
  actorChangedToast,
  basketRows,
  basketToast,
  changedToast,
  entryBanner,
  policyMovedToast,
  roReasonOf,
  staleBanner,
  submitBlock,
  submitLabel,
  summary,
  tabChangedToast,
  tabChangedPartToast,
  savedPart,
  ACTOR_GONE,
  isRecheckBlocked,
  overlapOf,
  type Entry,
} from './submitRules';
import type { ViewFilter } from './review';
import { useDictCtx } from '../dictionary/request/ctx';
import { addRows } from '../dictionary/request/basket';
import { updateBasketNow } from '../dictionary/request/basketStore';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { actorRefused, holdActorChange } from '../../session/actor';
import { identityOf, ME_QUERY_KEY } from '../../session/sessionIdentity';
import { pageReload } from '../../shell/reload';
import './excel-import.css';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 올리기 결과가 불명확할 때(네트워크 · 5xx · 같은 키 처리 중) 같은 Idempotency-Key로 다시 보내는 횟수 — 기다림은 DICT_BATCH_POLL_MS × 회차(F-1534) */
const UPLOAD_RETRIES = 2;
const RELOAD = { label: '새로고침', fn: () => pageReload.run() };
/** 주소의 들어온 길(목업 466 ~ 508줄) — 빈 ?resume= · ?verify=는 ‘(빈 값)’(없는 ID), ?step=은 예시. 묶음을 읽기 전이면 null */
function entryOfUrl(sp: URLSearchParams): Entry | null {
  const id = sp.has('resume') ? sp.get('resume') : sp.has('verify') ? sp.get('verify') : null;
  if (id === '') return { kind: 'missing', id: '(빈 값)' };
  if (id !== null) return null;
  return sp.has('step') ? { kind: 'demo' } : { kind: 'new' };
}
/** ?step=n → 1 ~ 6(그 밖이면 1) */
function demoStep(sp: URLSearchParams): XStep {
  const n = parseInt(sp.get('step') ?? '1', 10);
  return (n >= 1 && n <= 6 ? n : 1) as XStep;
}
const hasFiles = (e: { dataTransfer: DataTransfer | null }) => !!e.dataTransfer && [...(e.dataTransfer.types ?? [])].includes('Files');

export function ExcelImportPage() {
  useDocTitle(`${TITLE} · NeoDB`);
  const api = useApi();
  const port = useMemo(() => dictBatchPort(api), [api]);
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const curSys = useCurrentSystem();
  const toast = useToast();
  const loc = useLocation();
  const uploadIdem = useIdempotency();
  const { data: rulePolicy } = useRulePolicy();
  const checkPolicy = useMemo(() => (rulePolicy ? checkPolicyOf(rulePolicy) : undefined), [rulePolicy]);
  const sp = new URLSearchParams(loc.search);

  const navigate = useNavigate();
  const submitIdem = useIdempotency();
  const revalIdem = useIdempotency();
  const verifyIdem = useIdempotency();

  /* ---- 들어온 길(새 업로드 · 예시 · 이어서 작업 · 반영본 확인) ---- */
  const [entry, setEntry] = useState<Entry | null>(() => entryOfUrl(sp));

  /* ---- 권한 ---- */
  /** 역할 권한(사전 신청) — 조회 전용 배너(BH-135)는 이것으로 */
  const canReq = canNow(me, 'dict.request', today);
  /** 이 화면에서 고치기 · 신청을 할 수 있나 — 예시 · 반영본 확인 · 신청된 묶음 · 다른 사람 것 · 없는 ID면 조회 전용(목업 canWrite 511줄) */
  /**
   * 사용자 바뀜 — 새로고침 전(BH-126 · TP3106-R2-01 ~ 03). 이 화면의 사용자 바뀜 처리는 모두 이 한 상태로 모은다:
   * 알게 되면(셸 제자리 처리 · 신청 전 확인 · 나 계정 id 바뀜) 즉시 묶음 · 행 · 편집 상태 · 미리보기 · 고른 파일 · 최근 업로드를 비우고
   * 안내 + [새로고침]만 남긴다. 새로고침할 때까지 업로드를 포함한 모든 쓰기를 막는다(goneRef — 그리기 전 클릭 · 늦은 응답도).
   * note = 하단 저장 표시(‘저장 안 함 · 사용자 바뀜’ · ‘일부 저장(n행) · 사용자 바뀜’)
   */
  const [gone, setGone] = useState<{ name: string; note: string } | null>(null);
  const goneRef = useRef(false);
  /**
   * 이 화면(묶음)을 연 계정 id — 새로고침할 때까지 바뀌지 않는다. 판정은 **렌더 중 동기 계산 한 곳**(TP3106-R3-01):
   * 지금 나 계정 id가 이것과 다르면 그 렌더부터 묶음 · 행 · 미리보기를 그리지 않고(안내 + [새로고침]만) 쓰기를 막는다 — 효과(비우기)를 기다리지 않는다
   */
  const [openedBy] = useState(me.id);
  const idMoved = me.id !== openedBy;
  // 쓰기 막음도 같은 렌더에서 — 이 렌더가 내리는 하위 화면의 정리 함수 · 늦은 응답이 보지 않게(goneRef는 되돌리지 않는다)
  if (idMoved) goneRef.current = true;
  const isGone = !!gone || idMoved;
  const roWhy = isGone ? ACTOR_GONE : entry ? roReasonOf(entry, canReq) : RO_REASON;
  const canWrite = !!entry && !roWhy;
  /**
   * 전체 보기 회수를 앎(F-1090 · D-104 · TP3110-01) — 셸의 나(me)가 무엇이든 전체 보기를 끈다.
   * 그보다 먼저 시작한 /auth/me가 늦게 와 나를 옛 권한으로 되돌려도 그대로이고, 안 뒤에 시작한 확인이 excel.viewall을 다시 알릴 때만 푼다.
   */
  const [allOff, setAllOff] = useState(false);
  /** 회수를 안 횟수 — 신청 전 확인이 시작할 때와 같아야(그 사이 새로 안 회수가 없어야) 푼다 */
  const lossSeq = useRef(0);
  /** 회수를 안 때 이미 진행 중이던 공용 조회가 있나 — 그 답으로는 풀지 않는다 */
  const oldFetch = useRef(false);
  const loseAll = () => {
    lossSeq.current++;
    oldFetch.current = qc.getQueryState(ME_QUERY_KEY)?.fetchStatus !== 'idle';
    setAllOff(true);
  };
  const loseAllRef = useRef(loseAll);
  loseAllRef.current = loseAll;
  useEffect(
    () =>
      qc.getQueryCache().subscribe((e) => {
        if (e.type !== 'updated' || e.action.type !== 'success' || e.query !== qc.getQueryCache().find({ queryKey: ME_QUERY_KEY })) return;
        const has = canNow(e.query.state.data as Me, 'excel.viewall', today);
        // 직접 쓴 값(setQueryData — 행위자 거절 다시 확인)은 언제 시작한 확인인지 모른다 — 좁히는 쪽으로만 쓴다
        if (e.action.manual) {
          if (!has) loseAllRef.current();
          return;
        }
        const old = oldFetch.current;
        oldFetch.current = false;
        if (!has) loseAllRef.current();
        else if (!old) setAllOff(false);
      }),
    [qc, today],
  );
  const viewAll = canNow(me, 'excel.viewall', today) && !allOff;

  /* ---- 상태 ---- */
  // 예시(?step=n)는 요청한 단계로 연다(목업 cur = parseInt(step) — BH-134, TP3106-01)
  const [cur, setCurState] = useState<XStep>(() => (entry?.kind === 'demo' ? demoStep(sp) : 1));
  const curRef = useRef<XStep>(cur);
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
  /** 5단계 하단 안내(BH-093) — 결과 검토가 정한다 */
  const [hint5, setHint5] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [redirect, setRedirect] = useState<string | null>(null);
  /** 최근 업로드 + 받은 범위(전체 보기였나) — 지금 권한(viewAll)과 다른 범위로 받은 목록은 그리지 않는다(권한 회수 때 남의 묶음이 남지 않게, TP3106-R4-02). 전체 보기가 꺼졌으면 새 목록이 올 때까지 받아 둔 것 중 내 것만(F-1090) */
  const [recentOf, setRecent] = useState<{ all: boolean; items: DictBatch[] } | null>(null);
  const recentMine = recentOf?.all && !viewAll ? recentOf.items.filter((b) => b.by === me.id) : null;
  const recent = recentOf?.all === viewAll ? recentOf.items : recentMine?.length ? recentMine : null;
  const fileIn = useRef<HTMLInputElement>(null);
  const pollGen = useRef(0);
  /** 올리기 세대 — 새 올리기 · [이전] · 단계 이동이면 올림. 기다리던 다시 보내기는 세대가 바뀌면 보내지 않는다(TP5003-01) */
  const uploadGen = useRef(0);
  const mounted = useRef(true);
  // StrictMode는 effect를 정리 → 다시 설정한다 — 설정 때 true로 되돌려야 응답을 버리지 않는다(TP3104-01)
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pollGen.current++;
      // 진행 중인 신청 전 계정 확인 — 떠난 뒤 늦은 응답이 아무것도 바꾸지 않게 끊는다(TP3106-R3-02)
      meCheck.current?.abort();
      meCheck.current = null;
    };
  }, []);
  /** 응답을 받아 이어 갈 수 있나 — 화면을 떠났거나 사용자가 바뀌었으면(새로고침 전) 버린다 */
  const live = () => mounted.current && !goneRef.current;
  /** 지금 고른 파일 · 종류 · 방식 — 늦게 온 올리기 응답을 가려낸다(TP3104-04) */
  const nowRef = useRef({ file, kind, mode });
  nowRef.current = { file, kind, mode };
  // 올리기 전 기준본 배너(BH-excel-import-003 · F-1272) — 내가 내려받은 이 종류의 가장 최근 편집용 파일 기록(204 = 없음). 읽지 못하면 숨김 열 기준 안내로 둔다.
  // 계약 operation(dictBaselinesGetLatest)이 생성 타입에 아직 없어 request로 부른다(서버는 T-P4-002)
  const latestBl = useQuery({
    queryKey: ['dict-baselines', 'latest', kind],
    enabled: mode === 'roundtrip' && !batch,
    retry: false,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const r = await api.request<DictBaseline | undefined>('GET', '/api/v1/dict-baselines/latest', { query: { kind }, signal });
      // 204 = 내가 내려받은 이 종류의 기준본 기록 없음(계약 — ‘편집용 파일을 먼저 내려받으세요’) · 읽지 못하면 null(숨김 열 기준 안내)
      if (r.ok && r.status === 204) return 'none' as const;
      return r.ok && r.data && typeof r.data === 'object' && r.data.kind === kind ? r.data : null;
    },
  });
  const [cancelling, setCancelling] = useState(false);
  /** 저장된 묶음(검증을 마친 임시 저장 · 신청된 묶음 열람) — 방식 · 종류를 바꾸지 않는다 */
  const saved = batch && (batch.status === 'ready' || batch.status === 'submitted') ? batch : null;
  /** 검증 뒤 기준이 바뀜(GET 묶음 stale — 다시 검증 배너 BH-136) · 신청 409 DICT_BATCH_CHANGED(BH-122) */
  const [stale, setStale] = useState<DictBatchDetail['stale']>(null);
  const [staleHit, setStaleHit] = useState(false);
  /** 저장 표시 덮어쓰기 — ‘저장 안 함 · 다른 탭 변경’ · ‘저장 안 함 · 사용자 바뀜’(BH-125 · 126) */
  const [savedNote, setSavedNote] = useState<string | null>(null);
  /** 다시 검증 뒤 5단계 행 · 6단계 계획을 새로 읽는다 */
  const [reload, setReload] = useState(0);
  /** 5단계를 열 때의 보기 필터(결재 재검사 막힘 → 오류 필터 — BH-excel-import-123) */
  const [filter5, setFilter5] = useState<ViewFilter | undefined>(undefined);
  /** 5단계를 열 때 고를 행(겹친 신청 → 그 행 — BH-excel-import-124) */
  const [row5, setRow5] = useState<number | undefined>(undefined);
  const [why6, setWhy6] = useState('');
  const [ack6, setAck6] = useState(false);
  const [revalidating, setRevalidating] = useState(false);

  /* ---- 최근 업로드 ---- */
  useEffect(() => {
    let live = true;
    void port.list(viewAll ? 'all' : 'me', 4).then((r) => {
      if (!live) return;
      setRecent({ all: viewAll, items: r.ok ? r.data.items.slice(0, 4) : [] });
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
    if (file) {
      setFile(null);
      toast(kindChangedToast(k), 'info');
    }
  };
  /**
   * 5단계가 돌려준 묶음(고친 뒤 rev · counts) — 지금 묶음과 같은 묶음일 때만 받는다(TP3105-R1-02).
   * 5단계를 떠난 뒤 늦게 온 응답이 [파일 바꾸기]로 비운 묶음이나 새 묶음을 덮어쓰지 않게 한다.
   */
  const takeReviewBatch = useCallback((b: DictBatch) => setBatch((cur0) => (cur0 && cur0.id === b.id ? b : cur0)), []);
  const repick = () => {
    if (batch && canWrite && batch.fixRev > 0) toast(newBatchToast(batch.no), 'info');
    setBatch(null);
    setHm(null);
    setOv({});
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
    // 사용자 바뀜 — 새로고침 전에는 남은 파일을 새 계정으로 올리지 않는다(TP3106-R2-03)
    if (!file || goneRef.current) return null;
    // 예시 화면은 아무것도 저장하지 않는다 — 올리기(묶음 만들기)도 보내지 않는다(TP3106-01)
    if (entry?.kind === 'demo') {
      toast(`조회 전용 — ${roWhy}`, 'info');
      return null;
    }
    const sig = JSON.stringify([file.name, file.size, file.lastModified, kind, mode]);
    const send = () => port.upload({ file, kind, mode, idempotencyKey: uploadIdem.key(sig) });
    const gen = ++uploadGen.current;
    let r = await send();
    uploadIdem.settle(r);
    // 결과가 불명확한 실패(네트워크 · 5xx · 같은 키 처리 중)는 같은 키로 잠시 뒤 다시 보낸다 — 서버가 키로 중복을 막는다(F-1534)
    // 기다리는 사이 단계를 떠났거나([이전] · 이동) 새 올리기가 시작됐거나 파일 · 종류 · 방식이 바뀌었거나 화면을 떠났으면 보내지 않는다(TP5003-01)
    for (let i = 1; i <= UPLOAD_RETRIES && idemOutcome(r) === 'unclear'; i++) {
      await sleep(DICT_BATCH_POLL_MS * i);
      const now = nowRef.current;
      if (!live() || goneRef.current || gen !== uploadGen.current || now.file !== file || now.kind !== kind || now.mode !== mode) return null;
      r = await send();
      uploadIdem.settle(r);
    }
    if (!live()) return null;
    // 행위자 거절(사용자 불일치) — 고른 파일을 비워 [다음]으로 다시 올리지 못하게 한다. 안내 · 계정 다시 확인은 셸(제자리 처리 → 사용자 바뀜 상태)이 한다(TP3106-R2-03)
    // 응답을 기다리는 사이 다른 파일로 바꿨으면 그 파일은 그대로 둔다(F-1084)
    if (actorRefused(r)) {
      setFile((f) => (f === file ? null : f));
      return null;
    }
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
  /**
   * 묶음 조회 폴링 — 끝(until)이 맞거나 실패 · 화면 이동이면 멈춘다.
   * retries = 잇따른 일시 오류(네트워크 · 5xx)를 다시 물을 횟수(기본 0), signal = 진행 중인 요청까지 끊는다
   */
  const poll = useCallback(
    async (
      id: string,
      until: (b: DictBatch, h: HeaderMapLite | null) => boolean,
      onTick: (b: DictBatch, h: HeaderMapLite | null) => void,
      o: { retries?: number; signal?: AbortSignal; every?: number } = {},
    ): Promise<{ b: DictBatch; h: HeaderMapLite | null } | null> => {
      const gen = ++pollGen.current;
      const stop = () => !!o.signal?.aborted || gen !== pollGen.current || !live();
      let fails = 0;
      for (;;) {
        let r: Awaited<ReturnType<typeof port.get>>;
        try {
          r = await port.get(id, o.signal);
        } catch (e) {
          if (o.signal?.aborted && (e as { name?: unknown } | null)?.name === 'AbortError') return null;
          throw e;
        }
        if (stop()) return null;
        if (!r.ok && (r.status === 0 || r.status >= 500) && fails < (o.retries ?? 0)) {
          fails++;
          await sleep(DICT_BATCH_POLL_MS);
          if (stop()) return null;
          continue;
        }
        if (!r.ok) {
          if (!handleAuthRef.current(r.status, r.error)) toast(failureSentence('검증 상태를 받지 못했습니다', r.error), 'danger');
          return null;
        }
        fails = 0;
        onTick(r.data.batch, r.data.headerMap);
        if (r.data.batch.status === 'failed' || until(r.data.batch, r.data.headerMap)) return { b: r.data.batch, h: r.data.headerMap };
        await sleep(o.every ?? DICT_BATCH_POLL_MS);
        if (stop()) return null;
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
  /**
   * ③ 머리글을 받은 뒤에도 읽기가 끝날 때까지 지켜본다(T-P3-117) — 행 수 상한 · 파일 오류는 머리글 저장 뒤에 드러나므로 [검증 시작]을 누르지 않아도 바로 알린다.
   * 일시 오류는 3번까지 다시 묻고 그래도 안 되면 알린다. 단계를 옮기면 진행 중인 요청을 끊고, 다른 폴링이 시작되면 그쪽이 이어받는다(pollGen).
   */
  const watching = cur === 3 && !busy && !!hm && batch?.status === 'reading' ? batch.id : null;
  useEffect(() => {
    if (!watching) return;
    const ac = new AbortController();
    // 머리글 조회가 방금 끝났으니 다음 조회는 한 간격 뒤에
    const t = setTimeout(() => {
      void poll(
        watching,
        (x) => x.status !== 'reading',
        (x, h) => {
          if (curRef.current !== 3) return;
          setBatch(x);
          if (h) setHm(h);
        },
        { retries: 3, signal: ac.signal },
      ).then((res) => {
        if (res?.b.status === 'failed' && curRef.current === 3) failed(res.b, res.h);
      });
    }, DICT_BATCH_POLL_MS);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [watching]);
  /** ④ 검증이 끝날 때까지 → ⑤. 서버가 확정한 머리글 매핑(고른 열 포함)도 받아 둔다 — 3단계로 돌아와도 그대로(TP3104-R1-01) */
  const validate = async (b: DictBatch) => {
    const res = await poll(
      b.id,
      (x) => x.status !== 'reading',
      (x, h) => {
        setBatch(x);
        if (h) setHm(h);
      },
      // F-1279: 3만 행 검증이 몇 초로 짧아 1초 간격이면 진행 막대가 0 → 한 값으로 건너뛴다 — 검증 단계만 촘촘히 묻는다
      { every: VERIFY_POLL_MS },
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
    // 새 업로드도 이 묶음을 주소에 둔다 — [새로고침] · 다시 열기가 같은 묶음(이어서 작업)으로 온다(TP3106-03)
    if (entry?.kind === 'new') navigate(`${loc.pathname}?resume=${encodeURIComponent(res.b.id)}`, { replace: true });
    toast(doneToast(res.b.no), 'info');
  };
  /* ---- 이어서 작업 · 반영본 확인(?resume= · ?verify=) — 묶음을 한 번 읽어 단계 · 배너를 정한다(목업 466 ~ 528줄) ---- */
  /** 업로드 번호(UP-…)면 업로드 이력 쪽을 넘겨 찾는다(계약에 번호로 여는 길이 없음) — 없거나 볼 수 없으면 null */
  const findBatch = async (id: string): Promise<DictBatchDetail | null> => {
    let uid = id;
    if (DICT_BATCH_NO_RE.test(id)) {
      let cursor: string | null = null;
      let hit: string | null = null;
      for (let i = 0; i < 50 && !hit; i++) {
        const l = await port.listPage(viewAll ? 'all' : 'me', cursor, 200);
        if (!l.ok) {
          handleAuthRef.current(l.status, l.error);
          return null;
        }
        hit = l.data.items.find((x) => x.no === id)?.id ?? null;
        cursor = l.data.nextCursor;
        if (!cursor) break;
      }
      if (!hit) return null;
      uid = hit;
    }
    const g = await port.get(uid);
    if (g.ok) return g.data;
    if (g.status !== 404 && !handleAuthRef.current(g.status, g.error)) toast(failureSentence('업로드를 열지 못했습니다', g.error), 'danger');
    return null;
  };
  const openedRef = useRef(false);
  useEffect(() => {
    if (openedRef.current || entry) return;
    openedRef.current = true;
    const verify = !sp.has('resume');
    const id = (verify ? sp.get('verify') : sp.get('resume')) ?? '';
    void (async () => {
      const d = await findBatch(id);
      if (!live()) return;
      const b = d?.batch;
      // 취소 · 실패한 묶음은 이어서 할 것이 없다 — 없는 ID와 같게(아무것도 저장하지 않음)
      if (!d || !b || b.status === 'discarded' || b.status === 'failed') return setEntry({ kind: 'missing', id });
      setBatch(b);
      setKind(b.kind);
      setMode(b.mode);
      if (d.headerMap) setHm(d.headerMap);
      if (verify) {
        // 반영 완료된 내 묶음 — 서버가 반영본을 지금 사전과 견준다(T-P3-903). 남의 묶음은 서버가 404라 묻지 않는다
        const ask = b.docs[b.docs.length - 1]?.step === 'done' && b.by === me.id && canReq;
        setEntry(ask ? { kind: 'verify', b, v: { st: 'wait' } } : { kind: 'verify', b });
        setCur(5);
        if (!ask) return;
        const r = await port.verify(b.id, verifyIdem.key(b.id));
        verifyIdem.settle(r);
        if (!live()) return;
        if (r.ok) return setEntry({ kind: 'verify', b, v: { st: 'ok', r: r.data } });
        if (r.status === 409 && r.error.code === 'CONFLICT_STATE') {
          const dt = r.error.detail as { reason?: string; partial?: boolean } | undefined;
          return setEntry({ kind: 'verify', b, v: dt?.reason === 'noRows' ? { st: 'none', partial: dt.partial === true } : { st: 'notDone' } });
        }
        if (!actorRefused(r)) handleAuthRef.current(r.status, r.error);
        setEntry({ kind: 'verify', b, v: { st: 'fail', text: failureSentence('반영본을 확인하지 못했습니다', r.error) } });
        return;
      }
      setEntry({ kind: 'resume', b, mine: b.by === me.id });
      setStale(d.stale);
      if (b.status === 'reading') {
        setCur(4);
        await validate(b);
        return;
      }
      setCur(5);
    })();
    // 처음 한 번만(주소로 들어온 길)
  }, []);

  /* ---- 다시 검증(BH-136 · 137) — 고친 값은 두고 현재 기준으로 다시 판정 ---- */
  const revalidate = async () => {
    const b = saved;
    if (!b || revalidating || !canWrite || goneRef.current) return;
    setRevalidating(true);
    try {
      const r = await port.revalidate(b.id, b.rev, revalIdem.key(`${b.id}:${b.rev}`));
      revalIdem.settle(r);
      if (!live()) return;
      if (!r.ok) {
        if (!actorRefused(r) && !handleAuth(r.status, r.error)) toast(failureSentence('다시 검증하지 못했습니다', r.error), 'danger');
        return;
      }
      setBatch(r.data);
      await untilRead(r.data.id);
    } finally {
      if (mounted.current) setRevalidating(false);
    }
  };
  /** 다시 읽기가 끝날 때까지 기다려 새 결과(5단계 행 · 6단계 계획)를 보인다 */
  const untilRead = async (id: string) => {
    const res = await poll(id, (x) => x.status !== 'reading', (x) => setBatch(x));
    if (!res || res.b.status !== 'ready') return;
    setStale(null);
    setStaleHit(false);
    setSavedNote(null);
    setFilter5(undefined);
    setRow5(undefined);
    setReload((n) => n + 1);
    toast(REVALIDATED, 'success');
  };
  /** 보류가 풀리며 서버가 묶음을 스스로 다시 읽는 중(T-P3-302 — worker dict-batch-holds) */
  const followReading = async (id: string) => {
    if (revalidating) return;
    setRevalidating(true);
    toast(REREADING, 'info');
    try {
      await untilRead(id);
    } finally {
      if (mounted.current) setRevalidating(false);
    }
  };

  /* ---- 6단계 신청 · 바구니로 보내기 ---- */
  const sub6 = useSubmitData(port, saved, cur === 6 && canWrite, reload, (f) => {
    if (!handleAuth(f.status, f.error)) toast(failureSentence('신청 계획을 받지 못했습니다', f.error), 'danger');
  });
  const sum6 = useMemo(() => (sub6 ? summary(kind, sub6.rows) : null), [sub6, kind]);
  const staleNow = (!!stale && canWrite) || staleHit;
  const block6 = sub6 && sum6 ? submitBlock({ stale: staleNow, unuseNoWhy: sum6.unuseNoWhy, n: sum6.sub + sum6.unuse, warnN: sum6.warn.length, acked: ack6, server: sub6.plan.blocks, why: why6 }) : '';
  const isDa = canNow(me, 'appr.da', today);
  const canSettings = canNow(me, 'settings', today);
  const dctx = useDictCtx(!(cur === 6 && canWrite));
  const final6 = dctx?.linePreview ? dctx.linePreview.final : null;
  const [selfAppr, setSelfAppr] = useState<boolean | null>(null);
  // 자기 승인 허용 여부 — 결재 정책은 설정 권한만 읽는다(못 읽으면 기본값 허용 문구)
  useEffect(() => {
    if (cur !== 6 || !isDa || !canSettings) return;
    let live = true;
    void api.call('approvalsGetPolicy', {}).then((r) => {
      if (live && r.ok) setSelfAppr(r.data.selfAppr);
    });
    return () => {
      live = false;
    };
  }, [cur, isDa, canSettings, api]);
  /** 사용자 바뀜 전에 이미 저장된 행 수(부분 저장) — 셸이 계정을 다시 확인해 넘겨 주면 저장 표시에 쓴다 */
  const actorPart = useRef(0);
  /** 사용자 바뀜 안내 토스트는 한 번만(셸 제자리 처리 · 신청 전 확인이 겹쳐도) */
  const goneSaid = useRef(false);
  /** 이전 계정의 상태를 비웠나(한 번만) — 쓰기 막음(goneRef)은 렌더 중에도 켜지므로 따로 센다 */
  const goneCleared = useRef(false);
  /**
   * 사용자 바뀜 — 새로고침 전 상태로(BH-126 · TP3106-R2-01). 즉시 쓰기를 막고(goneRef) 폴링을 멈춘 뒤 이전 계정의 묶음 · 행 · 편집 상태 ·
   * 열 매핑 미리보기 · 예시 값 · 고른 파일 · 최근 업로드를 비운다 — 그리기는 안내 + [새로고침]만(excel.viewall이 없는 새 계정에 남의 묶음이 드러나지 않게).
   * say = 토스트 안내(셸 제자리 처리 · 신청 전 확인). 나 계정 id가 바뀐 것만 본 경우(셸이 첫 화면으로 옮기는 중일 수 있음)는 토스트 없이 화면만.
   */
  const enterGone = (who: { name: string }, say: boolean) => {
    if (say && !goneSaid.current) {
      goneSaid.current = true;
      toast(actorChangedToast(who.name), 'danger', [RELOAD]);
    }
    goneRef.current = true;
    if (goneCleared.current) return;
    goneCleared.current = true;
    pollGen.current++;
    setGone({ name: who.name, note: actorPart.current ? savedPart(actorPart.current, '사용자 바뀜') : SAVED_ACTOR });
    actorPart.current = 0;
    setBatch(null);
    setHm(null);
    setOv({});
    setExample({});
    setFile(null);
    setFerr(null);
    setRecent(null);
    setStale(null);
    setStaleHit(false);
    setWhy6('');
    setAck6(false);
    setHint5('');
    setSavedNote(null);
  };
  const enterGoneRef = useRef(enterGone);
  enterGoneRef.current = enterGone;
  /**
   * 신청 · 바구니로 보내기 전 — 다른 탭에서 계정이 바뀌었으면 사용자 바뀜 상태로(BH-126 — 목업 liveRoleChanged). true면 보내지 않는다.
   * 이 확인은 공용 나 캐시를 직접 바꾸지 않는다(TP3106-R3-02): 바뀜을 알면 이 화면을 잠그고 나 조회를 무효화해, 계정 전환(D-056 — 나 밖 캐시 비움 ·
   * epoch)은 세션 확인 한 곳(useMe → applyIdentity)이 한다. 같은 id의 역할 · 범위 변경도 같은 길로 맞춘다(TP3106-R4-02).
   * 화면을 떠나면 진행 중인 확인을 취소하고(meCheck) 늦은 응답은 버린다.
   */
  const meCheck = useRef<AbortController | null>(null);
  const actorMoved = async (): Promise<boolean> => {
    if (goneRef.current) return true;
    meCheck.current?.abort();
    const ac = new AbortController();
    meCheck.current = ac;
    const seq = lossSeq.current;
    // 끊기면(화면을 떠남) 던진다 — 보내지 않는다
    const r =await api.call('authGetMe', { signal: ac.signal }).catch(() => null);
    if (!r || ac.signal.aborted || !mounted.current || goneRef.current) return true;
    if (meCheck.current === ac) meCheck.current = null;
    if (!r.ok) {
      // 확인 실패(401 등) — 세션 확인 갈래(로그인 · 오류 화면)로 넘긴다. 보낼 요청은 그대로 진행해 제 실패 처리를 한다
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      return false;
    }
    if (r.data.id !== openedBy) {
      enterGone(r.data, true);
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      return true;
    }
    // 회수를 알면 공용 재확인을 기다리지 않고 바로 전체 보기를 끈다(F-1090). 회수를 안 뒤에 시작한 확인이면 푼다(TP3110-01)
    if (!canNow(r.data, 'excel.viewall', today)) loseAll();
    else if (seq === lossSeq.current) setAllOff(false);
    // 정체 서명(id · 역할 · 담당 시스템 · 구분 — 공용 처리와 같은 비교)까지 같으면 그대로 보낸다
    if (identityOf(r.data) === identityOf(qc.getQueryData<Me>(ME_QUERY_KEY) ?? me)) return false;
    // 같은 계정인데 역할 · 범위가 바뀜 — 공용 세션 재확인(useMe → applyIdentity)을 마친 뒤 새 역할로 다시 판정한다(TP3106-R4-02)
    // 무효화는 진행 중이던 조회를 그 자리에서 끊고 새로 시작한다 — 다음 공용 조회의 답은 지금보다 뒤에 시작한 것
    oldFetch.current = false;
    await qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    if (!mounted.current || goneRef.current) return true;
    const st = qc.getQueryState<Me>(ME_QUERY_KEY);
    // 재확인 실패 — 세션 확인 갈래(로그인 · 오류 화면)로 간다
    if (!st?.data || st.status === 'error') return true;
    if (st.data.id !== openedBy) {
      enterGone(st.data, true);
      return true;
    }
    if (canNow(st.data, 'dict.request', today)) return false;
    toast(`조회 전용 — ${RO_REASON}`, 'info');
    return true;
  };
  /** 다른 탭에서 이 묶음이 바뀜(BH-125) — 지금 상태를 읽어 알린다 */
  const tabChanged = async (b: DictBatch, part?: { n: number; head: string }) => {
    const g = await port.get(b.id);
    if (!live()) return;
    const st = g.ok ? g.data.batch.state : b.state;
    // 앞 요청이 저장된 부분 저장이면 저장된 행 안내와 충돌 안내를 함께, 저장 표시도 실제대로(TP3106-R1-03)
    toast(part ? tabChangedPartToast(part.head, b.no, st) : tabChangedToast(b.no, st), 'danger', [RELOAD]);
    setSavedNote(part ? savedPart(part.n, '다른 탭 변경') : SAVED_TAB);
  };
  /** 5단계 저장 충돌(행 저장 · 사용 중지 사유) — 사용자 바뀜 · 다른 탭 변경 안내와 하단 저장 표시(BH-125 · 126, TP3106-05) */
  const saveConflict = (r: { status: number; error: { code: string; message: string; detail?: unknown } }, part?: { n: number; head: string }): boolean => {
    if (actorRefused(r)) {
      // 사용자 바뀜 안내 · [새로고침]은 셸이 계정을 다시 확인한 뒤 이 화면이 낸다(holdActorChange). 여기서는 저장된 행만 알린다
      actorPart.current = part?.n ?? 0;
      if (part) toast(part.head, 'danger');
      setSavedNote(part ? savedPart(part.n, '사용자 바뀜') : SAVED_ACTOR);
      return true;
    }
    const code = String(r.error.code);
    const det = (r.error.detail ?? {}) as { reason?: string; status?: string; from?: number; to?: number };
    if (r.status === 409 && saved && code === 'CONFLICT_STATE' && det.reason === 'policy') {
      // 검증한 뒤 검수 기준이 바뀜 — 몇 행만 고칠 수 없다. [다시 검증] 배너로(다른 탭 탓이 아니다)
      const msg = policyMovedToast(det);
      setStale({ what: 'policy', msg });
      toast(part ? `${part.head}. ${msg}` : msg, 'danger');
      setSavedNote(part ? savedPart(part.n, '검수 기준 바뀜') : SAVED_POLICY);
      return true;
    }
    if (r.status === 409 && saved && code === 'CONFLICT_STATE' && det.status === 'reading') {
      if (part) toast(part.head, 'danger');
      void followReading(saved.id);
      return true;
    }
    if (r.status === 409 && saved && (code === 'CONFLICT_STALE_REVISION' || code === 'CONFLICT_STATE' || code === 'DICT_BATCH_CHANGED')) {
      void tabChanged(saved, part);
      return true;
    }
    return false;
  };
  /**
   * 이 화면이 보낸 쓰기가 행위자 거절이고 셸이 다시 확인해 계정이 바뀌었으면(BH-126 — 목업 staleRoleToast):
   * 첫 화면으로 옮기지 않고 사용자 바뀜 상태로(안내 + [새로고침]만). 셸은 시작 화면 = 지금 화면(이 등록)일 때만 넘긴다(TP3106-R2-02).
   * 화면을 떠나면 등록을 끊는다(effect 정리). 세션 전환(나 밖 캐시 비움 · epoch 올림)은 셸이 그대로 한다(TP3106-R1-02)
   */
  useEffect(
    () =>
      holdActorChange((who) => {
        if (mounted.current) enterGoneRef.current(who, true);
      }),
    [],
  );
  /**
   * 나 계정 id가 이 화면을 연 계정과 달라지면 이전 계정의 상태(묶음 · 행 · 편집 · 미리보기 · 폴링)를 비운다(TP3106-R2-01).
   * 그리기 · 쓰기 막음은 이 효과를 기다리지 않는다 — 렌더 중 판정(idMoved)이 그 렌더부터 한다(TP3106-R3-01). 여기서는 남은 상태 정리만
   */
  useEffect(() => {
    if (idMoved) enterGoneRef.current(me, false);
  }, [idMoved, me]);
  /** [반영본 내려받기] — 반영 완료 묶음의 편집용 엑셀(계약 files/applied — TP3106-02) */
  const downloadApplied = async () => {
    const b = saved;
    if (!b) return;
    const r = await port.file(b.id, 'applied');
    if (!live()) return;
    if (!r.ok) {
      if (!handleAuth(r.status, r.error)) toast(failureSentence('반영본을 내려받지 못했습니다', r.error), 'danger');
      return;
    }
    const name = r.fileName ?? `${b.fileName.replace(/\.[^.]+$/, '')}_반영본.xlsx`;
    saveBlob(r.data, name);
    toast(`${name} 내려받았습니다 — 반영된 새 버전 · ID가 들어간 편집용 엑셀`, 'success');
  };
  const submit6 = async () => {
    const b = saved;
    if (!b || !sub6 || !sum6 || block6 || busy || !canWrite) return;
    setBusy(true);
    try {
      if (await actorMoved()) return;
      const body = { token: sub6.plan.token, why: why6.trim(), ackWarn: sum6.warn.length > 0 && ack6 };
      const r = await port.submit(b.id, b.rev, body, submitIdem.key(JSON.stringify([b.id, b.rev, body])));
      submitIdem.settle(r);
      if (!live()) return;
      if (r.ok) {
        const d = r.data.docs[r.data.docs.length - 1];
        navigate(d ? `/approvals?new=1&doc=${encodeURIComponent(d.id)}` : '/approvals');
        return;
      }
      if (actorRefused(r)) {
        setSavedNote(SAVED_ACTOR);
        return;
      }
      if (handleAuth(r.status, r.error)) return;
      const code = String(r.error.code);
      const det = (r.error.detail ?? {}) as { what?: string; from?: number; to?: number };
      // 진행 중인 다른 신청과 겹침(BH-excel-import-124 · F-1600) — overlap이 있으면 기준 바뀜 문구보다 먼저(domain dictBatchOverlapRows 설명).
      // 서버가 그 행을 결재 대기로 다시 판정해 저장했다: 묶음을 다시 읽고 결과 검토에서 그 행을 열어 토스트(목업 1027줄)
      const ov = overlapOf(code, r.error.detail);
      if (ov) {
        const g = await port.get(b.id);
        if (!live()) return;
        if (g.ok) setBatch(g.data.batch);
        setFilter5(undefined);
        setRow5(ov.row);
        setReload((n) => n + 1);
        goto(5);
        toast(ov.toast, 'danger');
        return;
      }
      if (code === 'DICT_BATCH_CHANGED' && (det.what === 'policy' || det.what === 'dict')) {
        const msg = changedToast({ what: det.what, ...(det.from != null ? { from: det.from } : {}), ...(det.to != null ? { to: det.to } : {}) });
        setStaleHit(true);
        // 다시 검증 배너(BH-136)로 바로 이어지게 — 새로고침하지 않아도 [다시 검증](TP3106-03)
        setStale({ what: det.what, msg });
        toast(msg, 'danger', [RELOAD]);
        return;
      }
      // 결재 재검사에서 막힐 항목(BH-excel-import-123) — 서버가 그 행을 오류로 저장했다: 묶음을 다시 읽고 5단계 오류 필터로 열어 토스트(목업 1025줄)
      if (isRecheckBlocked(code, r.error.detail)) {
        const g = await port.get(b.id);
        if (!live()) return;
        if (g.ok) setBatch(g.data.batch);
        setFilter5({ st: 'err', rule: '', recent: false });
        setRow5(undefined);
        setReload((n) => n + 1);
        goto(5);
        toast(dictBatchRecheckToast(r.error.detail as DictBatchRecheckBlocked), 'danger');
        return;
      }
      if (code === 'DICT_BATCH_CHANGED' || code === 'CONFLICT_STALE_REVISION' || code === 'CONFLICT_STATE') return void (await tabChanged(b));
      toast(failureSentence('신청하지 않았습니다', r.error), 'danger');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const toBasket = async () => {
    const b = saved;
    if (!b || !sub6 || !canWrite || busy) return;
    setBusy(true);
    try {
      if (await actorMoved()) return;
      const byRow = new Map(sub6.rows.filter((r) => r.r != null).map((r) => [r.r!, r] as const));
      const rows = basketRows(b.kind, sub6.plan.items, byRow, b.fileName, b.no);
      if (!rows.length) {
        toast(BASKET_EMPTY, 'info');
        return;
      }
      let a = 0;
      let s = 0;
      updateBasketNow(me.id, (now) => {
        const x = addRows(now, rows);
        a = x.added;
        s = x.skipped + x.merged;
        return x.basket;
      });
      if (a) {
        const r = await port.basket(b.id, b.rev, a);
        if (!live()) return;
        if (r.ok) setBatch(r.data);
        else if (!actorRefused(r) && !handleAuth(r.status, r.error)) toast(failureSentence('바구니로 보낸 건수를 기록하지 못했습니다', r.error), 'danger');
      }
      toast(basketToast(a, s), a ? 'success' : 'info', [{ label: '바구니 열기', fn: () => void navigate('/dictionary?basket=1') }]);
    } finally {
      if (mounted.current) setBusy(false);
    }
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
    uploadGen.current++;
    setCur(k);
    setFocusHead((n) => n + 1);
  };
  const onPrev = () => {
    if (cur === 1 || cur === 4) return;
    pollGen.current++;
    uploadGen.current++;
    setCur(cur === 5 ? 3 : ((cur - 1) as XStep));
  };
  const onNext = async () => {
    if (cur === 6) return void (await submit6());
    if (busy || goneRef.current || nextDisabled(cur, !!file)) return;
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
          if (!live()) return;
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
    if (cancelling || goneRef.current) return;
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
    if (!live()) return;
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
    if (!live()) return;
    if (!r.ok) {
      if (!handleAuth(r.status, r.error)) toast(failureSentence('빈 양식을 내려받지 못했습니다', r.error), 'danger');
      return;
    }
    const name = r.fileName ?? blankFormName(kind);
    saveBlob(r.data, name);
    toast(`${name} 내려받음 — 안내·목록 시트 포함`, 'success');
  };

  if (redirect) return <Navigate to={redirect} replace />;
  // 사용자 바뀜 — 새로고침 전(BH-126 · TP3106-R2-01): 이전 계정의 묶음 ID · 파일 · 행 · 단계를 그리지 않는다. 안내 + [새로고침]과 저장 표시만
  // 렌더 중 판정(idMoved)이 먼저 — 비우기 효과 전의 첫 렌더부터 안내만(TP3106-R3-01)
  const goneView = gone ?? (idMoved ? { name: me.name, note: actorPart.current ? savedPart(actorPart.current, '사용자 바뀜') : SAVED_ACTOR } : null);
  if (goneView)
    return (
      <div className="xi2" id="xi2">
        <div className="page-header">
          <h1>{TITLE}</h1>
        </div>
        <div className="page-body">
          <div className="main">
            <div className="pad">
              <div className="banner danger" id="actor-gone" role="alert">
                <Icon name="warn" />
                <div className="grow">
                  {actorChangedToast(goneView.name)}
                  <div className="u-mt-8">
                    <button type="button" className="btn sm" onClick={RELOAD.fn}>
                      {RELOAD.label}
                    </button>
                  </div>
                </div>
              </div>
              <div className="caption muted u-mt-8">
                <span className="savest" id="saved" aria-live="polite">
                  {goneView.note}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );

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
  // 고른 값 — 지금 고른 것, 없으면 서버가 확정한 설명에 덧붙이기(append — F-1315)
  const mrows = preview
    ? mapRows(kind, hm!, example).map((r) => ({ ...r, picked: r.index in ov ? (ov[r.index] ?? null) : hm!.columns[r.index]?.status === 'append' ? DICT_BATCH_DESC_APPEND : null }))
    : [];
  const note = mapNote(kind, mrows);
  const hasHidden = !!hm?.columns.some((c) => c.key === '_id');
  const fileName = batch?.fileName ?? file?.name ?? '';
  const ext = (/\.([a-z0-9]+)$/i.exec(fileName)?.[1] ?? 'xlsx').toUpperCase();
  const pct = batch?.progress ?? 0;
  const pickKeys = (DICT_BATCH_HEADER_SPECS[kind].keys as readonly string[]).filter((k) => !k.startsWith('_'));
  const labels = DICT_BATCH_HEADER_SPECS[kind].labels as Record<string, string>;
  const showNext = !(cur >= 5 && !canWrite);
  // BH-excel-import-139 · TP4003-04: 다음 단계 줄은 지금 시스템(목업 curSys())의 model.edit — 역할만이 아니라 담당 시스템까지 본다
  const eb = entry ? entryBanner(entry, !!curSys && canUser(rulesCtxFor(meToActor(me), today), meToActor(me), 'model.edit', { system: curSys })) : null;
  const staleOn = !!stale && canWrite && !!saved;
  // 반영 완료(연결 문서 done) 묶음 — 반영본 내려받기(계약: done이 아니면 409라 단추를 내지 않는다)
  const appliedOk = !!saved && saved.docs[saved.docs.length - 1]?.step === 'done' && (entry?.kind === 'verify' || entry?.kind === 'resume');
  const demoEmpty = (
    <div className="caption muted" id="demo-empty">
      예시 화면이라 결과 표 · 신청 계획이 없습니다 — 파일을 올려 검증한 묶음에서 보입니다.
    </div>
  );
  // 6단계 [신청] — 막는 이유가 있거나 계획을 읽는 중이면 흐리게(목업 setBlock · updateNeeds)
  const nextOff6 = cur === 6 && (!!block6 || !sub6 || busy);
  const label6 = sum6 ? submitLabel(kind, sum6) : '신청';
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
          {eb || staleOn ? (
            <div className="pad u-pb-0" id="resume-banner">
              {eb ? (
                <div className={`banner ${eb.tone}`}>
                  <Icon name={eb.tone === 'danger' ? 'warn' : 'info'} />
                  <div className="grow">
                    <Rich text={eb.html} />
                    {eb.rows?.length ? (
                      <ul className="caption" id="verify-rows">
                        {eb.rows.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    ) : null}
                    {eb.model ? (
                      <div className="u-mt-8">
                        {eb.model}{' '}
                        <a className="btn sm" href="/import-excel">
                          모델 엑셀 가져오기
                        </a>
                      </div>
                    ) : null}
                  </div>
                  {eb.links.includes('uploads') ? (
                    <a className="btn sm" href="/uploads">
                      업로드 이력
                    </a>
                  ) : null}
                  {eb.links.includes('new') ? (
                    <a className="btn sm" href="/excel-import">
                      새 업로드
                    </a>
                  ) : null}
                  {appliedOk ? (
                    <button className="btn sm" type="button" id="dl-applied" onClick={() => void downloadApplied()}>
                      <Icon name="down" />
                      반영본 내려받기
                    </button>
                  ) : null}
                </div>
              ) : null}
              {staleOn ? (
                <div className={`banner warning${eb ? ' u-mt-8' : ''}`} id="stale-banner">
                  <Icon name="warn" />
                  <div className="grow">
                    <Rich text={staleBanner(stale!)} />
                  </div>
                  <button className="btn sm primary" type="button" id="revalidate" disabled={revalidating} onClick={() => void revalidate()}>
                    다시 검증
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {!canReq && entry?.kind === 'new' ? (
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
                      <Rich text={blText(mode, batch, latestBl.data ?? null)} />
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
                            {appendable(kind) ? <option value={DICT_BATCH_DESC_APPEND}>{DESC_APPEND_LABEL}</option> : null}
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

          <section className={`stepview${cur === 5 ? ' on' : ''}`} data-step={5}>
            {cur === 5 && saved && entry?.kind !== 'verify' ? (
              <ReviewStep
                key={reload}
                kind={saved.kind}
                batch={saved}
                port={port}
                canWrite={canWrite}
                roReason={roWhy || RO_REASON}
                policy={checkPolicy}
                onBatch={takeReviewBatch}
                onHint={setHint5}
                handleAuth={handleAuth}
                onConflict={saveConflict}
                stopped={() => goneRef.current}
                chipsRef={chipsRef}
                initFilter={filter5}
                initRow={row5}
              />
            ) : null}
            {cur === 5 && entry?.kind === 'demo' ? <div className="pad">{demoEmpty}</div> : null}
          </section>

          {step(
            6,
            <>
              {h2('신청')}
              {sum6 ? (
                <SubmitView
                  kind={kind}
                  sum={sum6}
                  isDa={isDa}
                  selfAppr={selfAppr}
                  final={final6}
                  why={why6}
                  onWhy={setWhy6}
                  ack={ack6}
                  onAck={setAck6}
                  whyBad={!why6.trim()}
                />
              ) : entry?.kind === 'demo' ? (
                demoEmpty
              ) : (
                <div className="caption muted" aria-live="polite">
                  신청 계획을 읽는 중…
                </div>
              )}
            </>,
          )}

          <div className="rp-foot xfoot u-bg">
            {cur === 6 && block6 ? (
              <span className="needs-msg" data-btn="next" role="status">
                {block6}
              </span>
            ) : null}
            <button className="btn" type="button" id="prev" disabled={prevDisabled(cur)} onClick={onPrev}>
              이전
            </button>
            <span className="savest" id="saved" aria-live="polite">
              {savedNote ?? (entry?.kind === 'demo' || entry?.kind === 'verify' ? '예시 · 저장 안 함' : savedText(saved, canWrite))}
            </span>
            <span className="grow" />
            <span className="caption muted" id="hint" aria-live="polite">
              {mapBlocked ? MISSING_HINT : cur === 5 ? hint5 : hintText(cur, !!file)}
            </span>
            {cur === 6 && canWrite ? (
              <button className="btn" type="button" id="to-basket" disabled={busy || !sub6} onClick={() => void toBasket()}>
                <Icon name="basket" />
                바구니로 보내기
              </button>
            ) : null}
            {showNext ? (
              <button
                className="btn primary"
                type="button"
                id="next"
                disabled={nextDisabled(cur, !!file) || busy || mapBlocked || nextOff6}
                aria-disabled={cur === 6 ? (nextOff6 ? 'true' : 'false') : undefined}
                title={mapBlocked ? MISSING_HINT : cur === 6 && block6 ? block6 : undefined}
                onClick={() => void onNext()}
              >
                {cur === 6 ? label6 : nextLabel(cur)}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
