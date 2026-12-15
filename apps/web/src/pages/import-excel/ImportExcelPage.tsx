/**
 * 엑셀 정의서 가져오기(SC-36a) — 목업 docs/ux/mockups/import-excel.html. 경로 /import-excel?system=<코드>[&area=<들어온 영역>][&name=<새 영역 이름>].
 * ① 파일 고르기(.xlsx · 10MB — 화면 검사) → ② 가져올 위치 + [다음] = 업로드(대상과 함께, 조정자 판단) → 읽는 중 폴링(약 1초 · 진행률)
 * → ③ 검사 · 미리보기(서버 계획 · 문제 목록 그대로, 선택 = UpdateChoices) → [가져오기] = commit → ④ 완료 · 이력 · 가져오기 취소.
 * 권한 = canUser 하나(model.edit · 새 영역이면 area.create). 검사 규칙은 서버가 판정하고 화면은 msg를 그대로 보인다.
 */
import { Fragment, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { Area, ImportIssue, ImportTarget, ModelImport, ModelImportCommitResult, SheetMapping, System } from '@neodb/api-client';
import { formatMessage } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { meToActor, rulesCtxFor } from '../../session/access';
import { failureSentence } from '../../session/failure';
import { Icon } from '../../shell/icons';
import { useOpenedSystem } from '../../shell/openedSystem';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { deniedSystem, forbiddenPath } from '../../session/authRedirect';
import { useIdentityEpoch } from '../../session/sessionIdentity';
import { useArea } from '../ddl/AreaHead';
import { CatalogFail, NEED_SCOPE, SCOPE_WHAT } from '../system/CatalogFail';
import { CatalogError, useAreas, useSystem, useSystems } from '../system/useCatalog';
import { DictReadinessBand } from './DictReadiness';
import { DoneCard, History } from './Done';
import { makeResult, readXlsx, resultFileName, rowValues, saveBytes, type RawSheet } from './resultFile';
import { MapSum } from './MapSum';
import { MAX_BYTES, POLL_MS, STEPS, T, areaReason, reqSysText, countsOf, createAccess, defaultAreaName, editAccess, errxText, failedText, fileProblem, fkCandLeft, footOf, relCounts, isStop, navOf, uploadFailText, type Step } from './importRules';
import { Preview, StateBadges, optimistic, type Pre, type Tab } from './Preview';
import { TemplateButton } from './Template';
import { uploadModelImport } from './uploadPort';
import { useImportFail, type Failed } from './useImportFail';

const DISCARDABLE = new Set<ModelImport['status']>(['reading', 'ready', 'failed']);
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
type Dst = { target: 'new_area'; areaName: string } | { target: 'existing_area'; areaId: string };
interface Done {
  batchId: string;
  result: ModelImportCommitResult;
  areaName: string;
  isNew: boolean;
  skipped: string[];
  excluded: string[];
  warns: number;
  /** 관계 없는 FK 후보 컬럼 수(BH-import-excel-073) */
  fkCand: number;
  /** 기존 부모 연결 · 다른 영역 참조 엔터티 수(목업 660) */
  link: number;
  refs: number;
}

/** 파일 → 바이트(FileReader — 브라우저 · 시험 환경 모두) */
const bytesOf = (f: Blob): Promise<Uint8Array> =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => no(r.error);
    r.readAsArrayBuffer(f);
  });

/** [검사 결과 표시된 엑셀 내려받기] 아이콘(목업 ICON.download — 공용 아이콘 표에 없어 같은 모양을 여기 둔다) */
const DownloadIcon = () => (
  <svg className="ic" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m7 10 5 5 5-5" />
    <path d="M12 15V3" />
  </svg>
);

/**
 * 경로 /import-excel — 주소의 영역(?area=)이 확인되면 그 영역의 시스템(app.js 984 — ?system=과 달라도 영역이 이긴다), 아니면 ?system=, 둘 다 없으면 목록의 첫 시스템(시스템 홈과 같은 규칙).
 * 조회 범위는 두 값을 각각 검사한다(app.js 990): 어느 쪽이든 403 FORBIDDEN_SCOPE면 공통 403(need NEED_SCOPE · what ‘이 시스템’). 없는 시스템은 404, 없는 영역(404)은 무시(목업 그대로),
 * 영역 조회의 그 밖의 오류(일반 403 · 401 · 5xx · 네트워크)는 CatalogFail 공통 처리.
 * 화면을 여는 것은 주소의 두 값 조회가 진행 중이 아닐 때만(TP2407f-01 — isLoading이 아니라 isFetching: 캐시된 값을 다시 묻는 중이어도 기다린다).
 * 주소(?system · ?area)마다 한 번 열면 그 뒤 백그라운드 재조회로 닫지 않는다(올리던 흐름 보존) — 그 재조회가 범위 밖 403이면 그때 공통 403.
 */
const isScope403 = (e: unknown): boolean => e instanceof CatalogError && e.status === 403 && e.error.code === 'FORBIDDEN_SCOPE';

export function ImportExcelPage() {
  const loc = useLocation();
  const sp = new URLSearchParams(loc.search);
  const sysCode = sp.get('system');
  const areaParam = sp.get('area');
  const ar = useArea(areaParam);
  const req = useSystem(sysCode);
  const areaErr = ar.error instanceof CatalogError && ar.error.status === 404 ? null : ar.error;
  // 두 값의 판정을 모두 마친 뒤 연다 — 어느 쪽이든 범위 밖이면 공통 403이 먼저(영역 일반 오류가 시스템 범위 밖을 가리지 않음).
  // 진행 중(isFetching — 마운트 때 캐시를 다시 묻는 중 포함)이면 열지 않고, 이 주소에서 둘 다 끝난 뒤에야 연 주소로 적는다(렌더 중 맞춤)
  // 판정 키 = 주소 + 계정 정체 epoch — 같은 주소에서 계정이 바뀌어도 판정을 처음부터, 새 계정의 두 조회가 끝날 때까지 열지 않음(TP2407f-R4-02 · D-056)
  const idEpoch = useIdentityEpoch();
  const addr = JSON.stringify([sysCode, areaParam, idEpoch]);
  // 주소가 바뀌면 판정 완료를 처음부터(A 판정 → B 조회 중 → A로 돌아와도 A를 다시 묻는 동안은 열지 않음 — TP2407f-01)
  const [judged, setJudged] = useState<{ addr: string; done: boolean }>({ addr, done: false });
  if (judged.addr !== addr) setJudged({ addr, done: false });
  else if (!judged.done && !ar.isFetching && !req.isFetching) setJudged({ addr, done: true });
  const deciding = !(judged.addr === addr && judged.done);
  const me = useMeData();
  const code = ar.data?.systemCode ?? sysCode;
  const list = useSystems(!code && !deciding);
  const one = useSystem(code);
  const q = code ? one : list;
  // 주소에 시스템 · 영역이 없으면 담당 시스템(내 시스템 중 목록에 있는 첫 시스템), 없으면 목록의 첫 시스템(R-18 · MS-import-excel-1 · 2)
  const system: System | undefined = deciding ? undefined : code ? one.data : (list.data?.find((s) => me.systems.includes(s.code)) ?? list.data?.[0]);
  // 주소의 요청 시스템과 영역의 시스템이 다르면(영역이 이김) 이 주소로는 쓰지 않는다(BH-import-excel-099 · 목업 139 ~ 146 REQ_SYS)
  const reqSys = sysCode && ar.data && ar.data.systemCode !== sysCode ? reqSysText(sysCode, req.data, one.data) : '';
  const scope = { need: NEED_SCOPE, what: SCOPE_WHAT };
  // 진행 중에는 캐시에 남은 오류로도 판정하지 않는다 — 이번 답을 기다린다
  if (deciding) return <div className="pad" aria-busy="true" />;
  // 둘 다 범위 밖이면 서버가 시스템 코드를 실어 준 쪽을 쓴다 — 업무 영역 거부는 코드가 없을 수 있다(F-1448 · TP4203-R02 · D-123 ⑤: scope → [담당 시스템 추가 요청])
  // 단, scope는 주소에 사용자가 넣은 시스템(?system=)이 거부됐을 때만 — 업무 영역만 거부면 scope 없음(존재 숨김 · 역할 문구 + [역할 변경 요청], TP4FEG6-02)
  if (isScope403(areaErr) || isScope403(req.error)) return <Navigate to={forbiddenPath(NEED_SCOPE, SCOPE_WHAT, isScope403(req.error) ? deniedSystem((req.error as CatalogError).error) : undefined)} replace />;
  if (areaErr) return <CatalogFail error={areaErr} onRetry={() => void ar.refetch()} />;
  if (req.error) return <CatalogFail error={req.error} onRetry={() => void req.refetch()} scope={scope} />;
  if (q.error) return <CatalogFail error={q.error} onRetry={() => void q.refetch()} scope={code ? { need: NEED_SCOPE, what: SCOPE_WHAT } : undefined} />;
  if (!system) {
    if (!code && list.data && !list.data.length) return <div className="pad caption muted">등록된 시스템이 없습니다</div>;
    return <div className="pad" aria-busy="true" />;
  }
  return <ImportFlow key={system.code} system={system} reqSys={reqSys} />;
}

function ImportFlow({ system, reqSys }: { system: System; reqSys: string }) {
  useOpenedSystem(system.code);
  useDocTitle(`${T.title} · NeoDB`);
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const handled = useImportFail();
  const commitIdem = useIdempotency();
  const uploadIdem = useIdempotency();
  const sp = new URLSearchParams(loc.search);
  const qName = sp.get('name');
  const fromId = sp.get('area');

  /* ---- 권한 · 영역 ---- */
  const edit = editAccess(me, system.code, today);
  const create = createAccess(me, system.code, today);
  const canEdit = edit.state === 'show';
  const canCreate = create.state === 'show';
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const areasQ = useAreas(system.code);
  const allAreas = areasQ.data ?? [];
  const areas = allAreas.filter((a) => !a.off);
  const areaWhy = (a: Area) => areaReason(a, canUser(ctx, actor, 'model.edit', { system: a.systemCode }));
  const from = areas.find((a) => a.id === fromId) ?? null;
  const firstOk = areas.find((a) => !areaWhy(a) && (!from || a.id === from.id)) ?? areas.find((a) => !areaWhy(a)) ?? null;
  const areaName = (id: string | null) => (id ? (allAreas.find((a) => a.id === id)?.name ?? id) : '');

  /* ---- 상태 ---- */
  const [step, setStep] = useState<Step>(1);
  /** 지금 단계(폴링이 끝났을 때 ①로 돌아가 있으면 ③으로 넘기지 않으려고) */
  const stepNow = useRef<Step>(1);
  stepNow.current = step;
  const [file, setFile] = useState<File | null>(null);
  // 고른 파일 원본(행 보기 · 결과 파일 — 목업 Z-10). 읽지 못하면 null(버튼 없음 · 내려받기는 이유 토스트)
  const [raw, setRaw] = useState<RawSheet[] | null>(null);
  useEffect(() => {
    setRaw(null);
    // 서버가 거부할 크기(10MB 넘음)는 읽지 않는다. 다른 파일을 고르면 읽던 것은 취소(TP5010-01 — 상한은 readXlsx가 청크마다)
    if (!file || file.size > MAX_BYTES) return;
    const ac = new AbortController();
    bytesOf(file)
      .then((b) => readXlsx(b, { signal: ac.signal }))
      .then(
        (r) => !ac.signal.aborted && setRaw(r),
        () => undefined,
      );
    return () => ac.abort();
  }, [file]);
  const [ferr, setFerr] = useState('');
  const [over, setOver] = useState(false);
  const [kindSel, setKindSel] = useState<'new' | 'cur' | null>(null);
  const kind: 'new' | 'cur' = kindSel ?? (!canCreate ? 'cur' : from && !areaWhy(from) && !qName ? 'cur' : 'new');
  const [name, setName] = useState(qName ?? '');
  const [nameAuto, setNameAuto] = useState(!qName);
  const [areaSel, setAreaSel] = useState<string | null>(null);
  // 고를 수 있는 영역이 없어도 목록의 영역(들어온 영역 먼저)을 보인다 — 빈 값으로 두지 않는다(R-18 · MS-import-excel-1 · 2). 올릴 수 있는지는 [다음]이 다시 본다
  const areaId = areaSel ?? firstOk?.id ?? from?.id ?? areas[0]?.id ?? '';
  const [nameErr, setNameErr] = useState('');
  const [areaErr, setAreaErr] = useState('');
  const [batch, setBatch] = useState<ModelImport | null>(null);
  const [reading, setReading] = useState<{ name: string; pct: number } | null>(null);
  const [pre, setPre] = useState<Pre | null>(null);
  /** 시트별 머리글 매핑(서버 읽기 결과 — rules mapHeaders). 지금 묶음의 것만 */
  const [sheets, setSheets] = useState<SheetMapping[]>([]);
  const [tab, setTabState] = useState<Tab>('iss');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [focus, setFocus] = useState<{ sel: string; n: number } | null>(null);
  const run = useRef(0);
  const discarding = useRef(false);
  /** 다른 영역 참조 기본 선택을 이미 맞춘 묶음 id */
  const autoRef = useRef(new Set<string>());
  /** ③을 한 번이라도 연(③ 진입 판정 · 기본값 적용을 거친) 묶음 id — 읽는 중 ①로 돌아가 미리보기만 받은 묶음은 없다(TPG6F06-07) */
  const shown3 = useRef(new Set<string>());
  /** 미리보기가 지금 묶음(id · rev)의 것인가 — 아니면 [가져오기]를 막고 [다시 시도](TP2303-02) */
  const fresh = !!pre && !!batch && pre.batch.id === batch.id && pre.batch.rev === batch.rev;
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focus) return;
    // ‘a || b’ = a가 없으면 b(목업 501 — 다시 검사 뒤 띠가 사라졌으면 제목 #xi-h3, BH-085)
    const t = setTimeout(() => {
      const el = focus.sel
        .split('||')
        .map((s) => document.querySelector<HTMLElement>(s.trim()))
        .find((x) => x && !x.closest('[hidden]'));
      el?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [focus]);
  // 화면을 떠나면 폴링을 멈춘다
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );
  const focusOn = (sel: string) => setFocus({ sel, n: Math.random() });
  const go = (n: Step, sel?: string) => {
    setStep(n);
    document.querySelector('.xi-scroll')?.scrollTo?.(0, 0);
    focusOn(sel ?? `section[data-step="${n}"] .xi-h`);
  };
  const setTab = (t: Tab, f = false) => {
    setTabState(t);
    if (f) focusOn(`#xt-${t}`);
  };

  /* ---- 서버 호출 도우미 ---- */
  /** 묶음 버리기 — 409(rev · 상태가 바뀜)면 최신 상태를 읽어 아직 버릴 수 있는 묶음만 한 번 더. 못 버렸으면 false(화면은 그 묶음을 그대로 둔다) */
  const discard = async (b: ModelImport): Promise<boolean> => {
    let cur = b;
    for (let i = 0; i < 2; i++) {
      if (!DISCARDABLE.has(cur.status)) return true;
      const r = await api.call('modelImportsDiscard', { path: { id: cur.id }, headers: { 'If-Match': String(cur.rev) } });
      if (r.ok) return true;
      if (handled(r)) return false;
      if (r.status !== 409) break;
      const g = await api.call('modelImportsGet', { path: { id: cur.id } });
      if (!g.ok) break;
      cur = g.data.batch;
    }
    toast(T.discardFail, 'danger');
    return false;
  };
  const allIssues = async (id: string, lv?: 'err'): Promise<{ ok: true; items: ImportIssue[] } | { ok: false; r: Failed }> => {
    const items: ImportIssue[] = [];
    let cursor: string | null = null;
    for (;;) {
      const query: { limit: number; cursor?: string; lv?: 'err' } = { limit: 200 };
      if (cursor) query.cursor = cursor;
      if (lv) query.lv = lv;
      const r = await api.call('modelImportsListIssues', { path: { id }, query });
      if (!r.ok) return { ok: false, r };
      items.push(...r.data.items);
      if (!r.data.nextCursor) return { ok: true, items };
      cursor = r.data.nextCursor;
    }
  };
  const readFail = (r: Failed) => {
    if (!handled(r, true)) toast(failureSentence('검사 결과를 받지 못했습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
  };
  /** 계획 + 문제 목록을 받아 미리보기로. tok = 폴링 차례(그사이 다른 파일을 골랐으면 버림) */
  const loadPreview = async (b: ModelImport, toStep3: boolean, tok = run.current): Promise<Pre | null> => {
    const [p, is] = await Promise.all([api.call('modelImportsGetPlan', { path: { id: b.id } }), allIssues(b.id)]);
    // 그사이 다른 파일 · 다른 요청으로 넘어갔으면 버린다(TP2303-01)
    if (tok !== run.current) return null;
    if (!p.ok) return readFail(p), null;
    if (!is.ok) return readFail(is.r), null;
    // 목업 393: 부모를 찾은(par.ok — 쓸 수 없는 부모는 parentEntityId null · Z-06) 다른 영역 참조는 기본 ‘참조로 가져오기’(BH-import-excel-056) — 묶음마다 처음 ③에 올 때 한 번만 서버 선택으로 맞춘다.
    // 사용자가 끈 뒤(asReference를 직접 바꿈)에는 다시 켜지 않는다
    const want = [...new Set(p.data.plan.relations.filter((r) => r.parentKind === 'other' && r.parentEntityId !== null && r.status === 'new' && !r.take).map((r) => r.parentPhys))];
    if (toStep3 && want.length && !b.choices.asReference.length && !autoRef.current.has(b.id)) {
      autoRef.current.add(b.id);
      const u = await api.call('modelImportsUpdateChoices', { path: { id: b.id }, body: { choices: { ...b.choices, asReference: want } }, headers: { 'If-Match': String(b.rev) } });
      if (tok !== run.current) return null;
      if (u.ok) {
        setBatch(u.data.batch);
        return loadPreview(u.data.batch, true, tok);
      }
      // 맞추지 못하면 서버 계획 그대로 보인다(사용자가 체크할 수 있음)
    }
    const next: Pre = { batch: b, plan: p.data, issues: is.items };
    setPre(next);
    if (toStep3) {
      shown3.current.add(b.id);
      const c = countsOf(p.data, is.items);
      const others = p.data.plan.relations.some((r) => r.parentKind === 'other' && r.status === 'new');
      const stop = isStop(p.data.commitGate);
      setTabState(!stop && others ? 'rel' : !stop && (c.skip || c.out || c.rev) ? 'tbl' : 'iss');
      go(3, '#xi-h3');
    }
    return next;
  };
  /** 읽는 중 묶음을 약 1초마다 다시 묻는다 — 늦게 끝난 앞 묶음(차례가 바뀜)은 버린다(BH-011) */
  const poll = async (b0: ModelImport, fname: string, tok: number) => {
    setReading({ name: fname, pct: b0.progress });
    for (;;) {
      const r = await api.call('modelImportsGet', { path: { id: b0.id } });
      if (tok !== run.current) return;
      if (!r.ok) {
        setReading(null);
        readFail(r);
        return;
      }
      const b = r.data.batch;
      setBatch(b);
      setSheets(r.data.sheets);
      if (b.status === 'reading') {
        setReading({ name: fname, pct: b.progress });
        await sleep(POLL_MS);
        if (tok !== run.current) return;
        continue;
      }
      setReading(null);
      if (b.status === 'ready') {
        await loadPreview(b, stepNow.current !== 1, tok);
        return;
      }
      if (b.status === 'failed') {
        // F-026: 이력은 applied · undone만 — 실패한 묶음은 이번 세션 ①의 오류 배너로만 보인다
        const is = await allIssues(b.id, 'err');
        if (tok !== run.current) return;
        setFerr(failedText(fname, b.errorCode, is.ok ? (is.items[0]?.msg ?? null) : null));
        go(1);
      }
      return;
    }
  };

  /* ---- ① 파일 ---- */
  const pickFile = async (f: File | undefined) => {
    // 요청 시스템과 다른 시스템으로 열렸으면 읽지 않고 이유만(목업 772 loadSheets → toast(SYS_OFF))
    if (f && reqSys) return void toast(reqSys, 'danger');
    if (!f || !canEdit || discarding.current) return;
    const p = fileProblem(f);
    if (p) {
      setFerr(p);
      return;
    }
    setFerr('');
    // 진행 중인 업로드 응답 · 폴링 · 미리보기는 이 차례로 무효(TP2303-01)
    run.current += 1;
    setReading(null);
    if (batch) {
      discarding.current = true;
      const ok = await discard(batch).finally(() => (discarding.current = false));
      // 못 버렸으면 앞 묶음 · 파일을 그대로 둔다(TP2303-03)
      if (!ok) return;
    }
    setBatch(null);
    setPre(null);
    setFile(f);
    if (!name || nameAuto) {
      setName(defaultAreaName(f.name, qName));
      setNameAuto(!qName);
    }
    setNameErr('');
    setAreaErr('');
    go(2);
  };
  const openPicker = () => {
    if (reqSys) return void toast(reqSys, 'danger');
    if (canEdit) fileRef.current?.click();
  };
  const onDropKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  };
  const onDrag = (e: DragEvent, on: boolean) => {
    e.preventDefault();
    if (canEdit && !reqSys) setOver(on);
  };

  /* ---- ② 가져올 위치 → 업로드 · 대상 바꾸기 ---- */
  const dstFail = (r: Failed, isNew: boolean) => {
    if (handled(r)) return;
    const c = r.error.code;
    const ft = file ? uploadFailText(file.name, c) : '';
    if (ft) {
      setFerr(ft);
      go(1);
      return;
    }
    if (c === 'CONFLICT_DUPLICATE') {
      setNameErr(T.nameDup);
      focusOn('#xi-new');
      return;
    }
    if (r.status === 403) {
      if (isNew) {
        setNameErr(T.nameOrPerm);
        focusOn('#xi-new');
      } else {
        setAreaErr(T.areaLocked);
        focusOn('#xi-area');
      }
      return;
    }
    if ((c === 'LOCK_HELD' || c === 'CONFLICT_STATE') && !isNew) {
      setAreaErr(T.areaLocked);
      focusOn('#xi-area');
      return;
    }
    if (r.status === 400 && isNew && (r.error.field === 'areaName' || c === 'VALIDATION_REQUIRED_INPUT')) {
      setNameErr(c === 'VALIDATION_REQUIRED_INPUT' ? T.nameRequired : r.error.message);
      focusOn('#xi-new');
      return;
    }
    if (c === 'CONFLICT_STALE_REVISION') toast(formatMessage('error.conflict.staleRevision'), 'danger');
    else toast(failureSentence('올리지 않았습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
  };
  const sameDst = (b: ModelImport, d: Dst) => b.target === d.target && (d.target === 'new_area' ? b.areaName === d.areaName : b.areaId === d.areaId);
  const nextFrom2 = async () => {
    if (!file || busy || reading || !canEdit || reqSys) return;
    let d: Dst;
    if (kind === 'new') {
      const nm = name.trim();
      const err = !nm ? T.nameRequired : allAreas.some((a) => a.name === nm) ? T.nameDup : '';
      setNameErr(err);
      if (err) return focusOn('#xi-new');
      d = { target: 'new_area', areaName: nm };
    } else {
      const a = areas.find((x) => x.id === areaId);
      if (!a || areaWhy(a)) {
        setAreaErr(T.areaLocked);
        return focusOn('#xi-area');
      }
      d = { target: 'existing_area', areaId: a.id };
    }
    setAreaErr('');
    setBusy(true);
    try {
      if (batch && batch.status === 'ready') {
        // 미리보기는 같은 묶음 · 같은 rev일 때만 다시 쓴다(TP2303-02)
        // 미리보기를 ③ 밖(읽는 중 ①로 돌아감)에서만 받았으면 처음 ③ — 기본값(참조로 가져오기)을 이 묶음에 한 번 맞춘다(TPG6F06-07)
        if (sameDst(batch, d)) return fresh && shown3.current.has(batch.id) ? go(3, '#xi-h3') : void (await loadPreview(batch, true, ++run.current));
        const tok = ++run.current;
        const r = await api.call('modelImportsUpdateChoices', { path: { id: batch.id }, body: { ...d, choices: batch.choices }, headers: { 'If-Match': String(batch.rev) } });
        if (tok !== run.current) return;
        if (!r.ok) return dstFail(r, d.target === 'new_area');
        setBatch(r.data.batch);
        await loadPreview(r.data.batch, true, tok);
        return;
      }
      if (batch && batch.status === 'reading' && sameDst(batch, d)) {
        void poll(batch, file.name, ++run.current);
        return;
      }
      if (batch && !(await discard(batch))) return;
      setBatch(null);
      const target: ImportTarget = d.target;
      const key = uploadIdem.key(`${file.name}:${file.size}:${file.lastModified}:${JSON.stringify(d)}`);
      const tok = ++run.current;
      const r = await uploadModelImport({ system: system.code, file, target, idempotencyKey: key, ...(d.target === 'new_area' ? { areaName: d.areaName } : { areaId: d.areaId }) });
      uploadIdem.settle(r);
      // 응답이 오기 전에 파일을 바꾸거나 ①로 돌아갔으면 이 묶음은 버리고 화면을 덮지 않는다(TP2303-01)
      if (tok !== run.current) {
        if (r.ok) void discard(r.data);
        return;
      }
      if (!r.ok) return dstFail(r, d.target === 'new_area');
      setBatch(r.data);
      void poll(r.data, file.name, tok);
    } finally {
      setBusy(false);
    }
  };

  /* ---- ③ 선택 · 다시 검사 ---- */
  const onChoices = async (choices: ModelImport['choices'], sel: string, after?: () => void) => {
    if (!pre || busy) return;
    setBusy(true);
    // 고른 값을 바로 보인다(서버 답이 오면 그 계획으로 바뀌고, 실패하면 되돌린다)
    const before = pre;
    setPre(optimistic(pre, choices));
    try {
      const tok = ++run.current;
      const r = await api.call('modelImportsUpdateChoices', { path: { id: pre.batch.id }, body: { choices }, headers: { 'If-Match': String(pre.batch.rev) } });
      if (tok !== run.current) return;
      if (!r.ok) {
        setPre(before);
        if (handled(r)) return;
        if (r.error.code === 'CONFLICT_STALE_REVISION') {
          toast(formatMessage('error.conflict.staleRevision'), 'danger');
          await reload();
        } else toast(failureSentence('다시 검사하지 않았습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
        return;
      }
      setBatch(r.data.batch);
      if (await loadPreview(r.data.batch, false, tok)) after?.();
    } finally {
      setBusy(false);
      focusOn(sel);
    }
  };
  const reload = async (): Promise<Pre | null> => {
    const id = batch?.id ?? pre?.batch.id;
    if (!id) return null;
    const tok = ++run.current;
    const g = await api.call('modelImportsGet', { path: { id } });
    if (tok !== run.current) return null;
    if (!g.ok) return readFail(g), null;
    setBatch(g.data.batch);
    setSheets(g.data.sheets);
    return loadPreview(g.data.batch, false, tok);
  };
  /** 최신 계획 · 문제 목록을 못 받았을 때 [다시 시도] */
  const retryPreview = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (await reload()) focusOn('#xi-h3');
    } finally {
      setBusy(false);
    }
  };

  /* ---- 반영 ---- */
  const c = pre ? countsOf(pre.plan, pre.issues) : null;
  const isNewTarget = pre ? pre.plan.plan.target === 'new_area' : kind === 'new';
  const foot = pre && c ? footOf({ target: pre.plan.plan.target, gate: pre.plan.commitGate, c, canEdit, canCreate, sysOff: reqSys }) : { why: '', text: '' };
  const commit = async () => {
    if (!pre || !fresh || busy || foot.why) return;
    setBusy(true);
    try {
      // BH-071: 다른 탭에서 사용자가 바뀌었으면(같은 세션 쿠키) 가져오지 않는다
      const who = await api.call('authGetMe', {});
      if (who.ok && who.data.id !== me.id) {
        toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
        return;
      }
      const b = pre.batch;
      const r = await api.call('modelImportsCommit', { path: { id: b.id }, body: { planSeq: pre.plan.planSeq }, headers: { 'If-Match': String(b.rev), 'Idempotency-Key': commitIdem.key(`${b.id}:${b.rev}:${pre.plan.planSeq}`) } });
      commitIdem.settle(r);
      if (r.ok) {
        const ts = pre.plan.plan.tables;
        const isNew = pre.plan.plan.target === 'new_area';
        setDone({
          batchId: b.id,
          result: r.data,
          areaName: isNew ? (b.areaName ?? name.trim()) : areaName(r.data.areaId),
          isNew,
          skipped: ts.filter((t) => t.action === 'skip').map((t) => t.phys),
          excluded: ts.filter((t) => t.action === 'exclude').map((t) => t.phys),
          warns: pre.plan.plan.summary.warns,
          fkCand: fkCandLeft(pre.plan),
          ...relCounts(pre.plan),
        });
        void qc.invalidateQueries({ queryKey: ['catalog'] });
        go(4, '#xi-done-t');
        return;
      }
      if (handled(r)) return;
      const code = r.error.code;
      if (code === 'IMPORT_PLAN_CHANGED' || code === 'IMPORT_BLOCKED' || code === 'CONFLICT_STALE_REVISION') {
        const np = await reload();
        const cur = (np ?? pre).plan.plan.target === 'existing_area';
        const stop = np ? isStop(np.plan.commitGate) : true;
        if (code === 'IMPORT_PLAN_CHANGED' && cur) {
          setTab('plan', true);
          toast(T.planChangedToast, 'info');
        } else if (code === 'CONFLICT_STALE_REVISION') {
          toast(formatMessage('error.conflict.staleRevision'), 'danger');
        } else {
          setTab('iss', true);
          toast(stop || code === 'IMPORT_BLOCKED' ? T.blockedToast : T.planChangedToast, stop || code === 'IMPORT_BLOCKED' ? 'danger' : 'info');
        }
        return;
      }
      if (isNewTarget && (r.status === 403 || code === 'CONFLICT_DUPLICATE')) {
        setNameErr(T.nameOrPerm);
        go(2, '#xi-new');
        return;
      }
      if (!isNewTarget && (r.status === 403 || code === 'LOCK_HELD' || code === 'CONFLICT_STATE')) {
        setAreaErr(T.areaLocked);
        go(2, '#xi-area');
        return;
      }
      toast(failureSentence('가져오지 않았습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
    } finally {
      setBusy(false);
    }
  };

  /* ---- 아래 줄 · 이동 ---- */
  const reset = () => {
    run.current += 1;
    setReading(null);
    setBatch(null);
    setPre(null);
    setFile(null);
    setDone(null);
  };
  const again = async () => {
    if (busy) return;
    if (batch) {
      setBusy(true);
      const ok = await discard(batch);
      setBusy(false);
      if (!ok) return;
    }
    reset();
    go(1, '#xi-drop');
  };
  const back = () => {
    if (step === 3) return go(2);
    // ②→①: 읽는 중이면 그대로 두고 올리기 영역에 ‘‘<파일>’ 읽는 중…’을 보인다(BH-import-excel-011 · 목업 779). 다른 파일을 고르면 그 차례로 무효,
    // 끝까지 읽어도 ①에 있으면 ③으로 넘기지 않는다(poll — stepNow)
    if (step === 2) go(1);
  };
  const onNext = () => void (step === 2 ? nextFrom2() : step === 3 ? commit() : undefined);
  const nb = navOf(step);
  const nextDisabled = busy || (step === 2 && (!!reading || !canEdit)) || (step === 3 && (!pre || !fresh || !!foot.why));
  const readingText = reading ? `‘${reading.name}’ 읽는 중… ${reading.pct}%` : '';
  const footText = step === 2 ? readingText : step === 3 ? foot.why || foot.text : '';
  const fileName = batch?.fileName || file?.name || '';
  /** 목업 799 ~ 808 — 원본 시트 + ‘검사 결과’ 열 + ‘검사 요약’ 시트를 ‘<원본>_검사결과.xlsx’로 */
  // 압축(deflate)해 만들고, 압축 후 10MB · 압축 해제 100MB(다시 올릴 수 없는 크기)를 넘거나 만들다 실패하면 파일 없이 이유(TP5010-03)
  const downloadResult = async () => {
    if (!pre) return;
    if (!raw) return void toast(T.errxNoRaw, 'danger');
    const r = await makeResult(raw, new Set(sheets.filter((x) => x.data).map((x) => x.sheet)), pre.issues);
    if (!r.ok) return void toast(errxText(r.why), 'danger');
    saveBytes(resultFileName(fileName), r.bytes);
    toast(T.errxDone, 'success');
  };
  const curArea = areas.find((a) => a.id === (pre?.plan.plan.areaId ?? areaId)) ?? null;
  const editableN = areas.filter((a) => !areaWhy(a)).length;

  return (
    <>
      <div className="page-header">
        <nav className="crumbs" aria-label="경로">
          <Link to={`/system?system=${encodeURIComponent(system.code)}`} id="xi-crumb">
            {system.name}
          </Link>
          <span className="sl" aria-hidden="true">
            /
          </span>
        </nav>
        <h1>{T.title}</h1>
        <div className="actions">
          <span className="seg" role="group" aria-label="가져올 형식">
            <button type="button" className="on" aria-pressed="true">
              모델 엑셀(정의서)
            </button>
            <button type="button" id="to-ddl" aria-pressed="false" onClick={() => void nav(`/import${fromId ? `?area=${encodeURIComponent(fromId)}` : ''}`)}>
              DDL
            </button>
          </span>
        </div>
      </div>
      {reqSys ? (
        <div className="pad u-pb-0">
          <div className="banner danger" id="sys-req" role="alert">
            <Icon name="warn" />
            <div className="grow">
              <b>{reqSys}</b> — 이 주소로는 아무 곳에도 쓰지 않습니다.
            </div>
            <button
              type="button"
              className="btn sm"
              id="sys-req-go"
              onClick={() => {
                const q = new URLSearchParams(loc.search);
                q.set('system', system.code);
                void nav(`/import-excel?${q.toString()}`);
              }}
            >
              지금 시스템({system.name || system.code})으로 가져오기
            </button>
          </div>
        </div>
      ) : null}
      <nav className="stepbar" aria-label="가져오기 단계">
        <div className="steps" id="steps">
          {STEPS.map((s, i) => {
            const n = i + 1;
            return (
              <Fragment key={s}>
                {i ? <span className="step-sep" aria-hidden="true" /> : null}
                <span className={`step ${n < step ? 'done' : n === step ? 'cur' : ''}`.trim()} aria-current={n === step ? 'step' : undefined}>
                  <span className="n">{n < step ? <Icon name="check" size={12} /> : n}</span>
                  {s}
                </span>
              </Fragment>
            );
          })}
        </div>
      </nav>
      <div className="scroll xi-scroll">
        <div className="pad xi-wrap">
          {/* ① 파일 */}
          <section data-step="1" hidden={step !== 1}>
            <h2 className="xi-h u-fs-16 u-mt-0" tabIndex={-1}>
              엑셀 파일을 올립니다
            </h2>
            <div className="banner danger u-mb-12" id="xi-ferr" role="alert" hidden={!ferr}>
              <Icon name="err" />
              <div id="xi-ferr-t">{ferr}</div>
            </div>
            {edit.state === 'hidden' ? (
              <div className="banner u-mb-12" id="xi-norole">
                <Icon name="info" />
                <div>{T.noRole}</div>
              </div>
            ) : null}
            <div className="xi-grid">
              <div className="xi-card">
                <h3 className="card-t">1. 양식 내려받기</h3>
                <p className="caption muted u-lh-20">
                  시트 <b>‘테이블 설계’</b> 한 장에 <b>한 행 = 한 컬럼</b>으로 씁니다. 테이블 물리명 · 논리명 · 설명은 모든 행에 반복합니다. 필수 열: 테이블 물리명 · 컬럼 물리명 · 컬럼 논리명 · 컬럼 타입.
                </p>
                <p className="caption muted u-lh-20">
                  관계는 <b>참조 테이블 · 참조 컬럼</b>으로 적습니다(부모 PK 전체). 관계명은 가져온 뒤 ERD에서 입력합니다. 인덱스는 엑셀로 받지 않습니다.
                </p>
                <TemplateButton key={system.code} system={system} />
              </div>
              {edit.state === 'hidden' ? (
                // BH-import-excel-100 · R-17: model.edit 역할이 아예 없는 계정 — 올리기 영역 대신 조회 전용 안내(양식은 내려받을 수 있다)
                <div className="xi-card" id="xi-ro">
                  <h3 className="card-t">2. 파일 올리기</h3>
                  <div className="banner">
                    <Icon name="info" />
                    <div>{T.readOnly}</div>
                  </div>
                </div>
              ) : (
                <div className="xi-card">
                  <h3 className="card-t">2. 파일 올리기</h3>
                  <div
                    className={`drop${over ? ' over' : ''}${canEdit && !reqSys ? '' : ' dim'}`}
                    id="xi-drop"
                    tabIndex={0}
                    role="button"
                    aria-label="엑셀 파일 끌어 놓기 또는 고르기"
                    aria-describedby={canEdit && !reqSys ? 'xi-reading' : 'xi-drop-why'}
                    aria-disabled={canEdit && !reqSys ? undefined : 'true'}
                    onClick={openPicker}
                    onKeyDown={onDropKey}
                    onDragEnter={(e) => onDrag(e, true)}
                    onDragOver={(e) => onDrag(e, true)}
                    onDragLeave={(e) => onDrag(e, false)}
                    onDrop={(e) => {
                      onDrag(e, false);
                      void pickFile(e.dataTransfer.files[0]);
                    }}
                  >
                    <Icon name="upload" size={24} />
                    <b>.xlsx 파일을 끌어 놓거나 눌러서 고르세요</b>
                    <span className="caption">SWS 테이블 설계 양식 · 예전 18열 양식도 읽습니다 · 10MB까지</span>
                    <span className="caption" id="xi-reading" role="status">
                      {reading ? `‘${reading.name}’ 읽는 중…` : ''}
                    </span>
                    {reqSys || edit.state === 'dim' ? (
                      <span className="caption u-danger" id="xi-drop-why">
                        {reqSys || (edit.state === 'dim' ? edit.reason : '')}
                      </span>
                    ) : null}
                  </div>
                  <input
                    type="file"
                    id="xi-file"
                    ref={fileRef}
                    accept=".xlsx"
                    hidden
                    onChange={(e) => {
                      void pickFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </div>
              )}
            </div>
            <DictReadinessBand />
            <div className="banner u-mt-16">
              <Icon name="info" />
              <div>
                순서: <b>파일 → 가져올 위치 → 검사 · 미리보기 → 완료</b>. 검사는 고른 위치를 기준으로 합니다. 업로드 때는 <b>빈 칸 · 이름 중복</b>만 막고, 참조 오류 · 타입 같은 나머지는 경고로 알린 뒤 가져옵니다. 원본 이름 · 타입은 고치지 않습니다. 표준 맞추기 · 모델 검증은 가져온 뒤 모델에서 합니다.
              </div>
            </div>
            {from ? (
              <div className="xi-card u-mt-16" id="xi-hist">
                <History areaId={from.id} canRole={canEdit} sysWhy={reqSys} />
              </div>
            ) : null}
          </section>

          {/* ② 가져올 위치 */}
          <section data-step="2" hidden={step !== 2}>
            <h2 className="xi-h u-fs-16 u-mt-0" tabIndex={-1}>
              어디로 가져올까요?{' '}
              <span className="caption muted" id="xi-file-nm2">
                {file ? `— ${file.name}` : ''}
              </span>
            </h2>
            {from && areaWhy(from) ? (
              <div className="banner warning u-mb-12" id="xi-from-lock">
                <Icon name="warn" />
                <div id="xi-from-lock-t">{`들어온 영역 ‘${from.name}’은(는) ${areaWhy(from)}이라 올릴 수 없습니다 — 새 업무 영역이나 다른 영역을 고르세요`}</div>
              </div>
            ) : null}
            <div className="xi-dst" role="radiogroup" aria-label="가져올 위치">
              <div className="xi-opt">
                <input type="radio" name="xi-dst" value="new" id="xi-dst-new" checked={kind === 'new'} disabled={!canCreate || busy || !!reading} aria-describedby={canCreate ? undefined : 'xi-new-why'} onChange={() => setKindSel('new')} />
                <div className="grow">
                  <label htmlFor="xi-dst-new">
                    <b>새 업무 영역</b>
                  </label>
                  <div className="caption muted">이 엑셀로 업무 영역(v1 작업 버전)을 만듭니다</div>
                  {canCreate ? null : (
                    <div className="caption u-danger" id="xi-new-why">
                      {T.noCreate}
                    </div>
                  )}
                  <div className="xi-sub" id="xi-new-f" hidden={kind !== 'new'}>
                    <label className="caption" htmlFor="xi-new">
                      업무 영역 이름 *
                    </label>
                    <input
                      className="input xi-in"
                      id="xi-new"
                      value={name}
                      disabled={busy || !!reading}
                      aria-describedby="xi-new-e"
                      aria-invalid={nameErr ? 'true' : undefined}
                      onChange={(e) => {
                        setName(e.target.value);
                        setNameAuto(false);
                        setNameErr('');
                      }}
                    />
                    <div className="caption u-danger" id="xi-new-e">
                      {nameErr}
                    </div>
                  </div>
                </div>
              </div>
              <div className="xi-opt">
                <input type="radio" name="xi-dst" value="cur" id="xi-dst-cur" checked={kind === 'cur'} disabled={!editableN || busy || !!reading} aria-describedby={editableN ? undefined : 'xi-area-e'} onChange={() => setKindSel('cur')} />
                <div className="grow">
                  <label htmlFor="xi-dst-cur">
                    <b>기존 업무 영역</b>
                  </label>
                  <div className="caption muted">작업 중이고 편집 권한이 있는 영역에만 올릴 수 있습니다</div>
                  <div className="xi-sub" id="xi-cur-f" hidden={kind !== 'cur'}>
                    <label className="caption" htmlFor="xi-area">
                      업무 영역
                    </label>
                    <select
                      className="input xi-in"
                      id="xi-area"
                      value={areaId}
                      disabled={busy || !!reading}
                      aria-describedby="xi-area-e"
                      onChange={(e) => {
                        setAreaSel(e.target.value);
                        setAreaErr('');
                      }}
                    >
                      {areas.map((a) => {
                        const w = areaWhy(a);
                        return (
                          <option key={a.id} value={a.id} disabled={!!w}>
                            {`${a.name} · v${a.version.ver}${w ? ` (${w})` : ''}`}
                          </option>
                        );
                      })}
                    </select>
                    <div className="caption" id="xi-mode-add">
                      <b>추가만</b> — {T.addOnly}
                    </div>
                  </div>
                  <div className="caption u-danger" id="xi-area-e">
                    {areaErr || (editableN ? '' : T.noEditable)}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ③ 검사 · 미리보기 */}
          <section data-step="3" hidden={step !== 3}>
            <div className="flex u-gap-8 u-mb-12">
              <h2 className="xi-h u-fs-16 u-m-0" tabIndex={-1} id="xi-h3">
                검사 · 미리보기
              </h2>
              {pre ? <StateBadges pre={pre} /> : null}
              <span className="grow" />
              <button className="btn sm" id="xi-errx" type="button" onClick={() => void downloadResult()}>
                <DownloadIcon />
                검사 결과 표시된 엑셀 내려받기
              </button>
              <button className="btn sm" id="xi-again" type="button" disabled={busy} onClick={() => void again()}>
                다른 파일 올리기
              </button>
            </div>
            <div className="caption muted u-mb-8" id="xi-dst-line">
              {pre ? `${fileName} → ${pre.plan.plan.target === 'new_area' ? `새 업무 영역 ‘${pre.batch.areaName ?? ''}’` : `${areaName(pre.plan.plan.areaId)} · 추가만`}` : ''}
            </div>
            {pre ? <MapSum sheets={sheets} /> : null}
            {pre && !fresh && batch ? (
              <div className="banner danger u-mb-12" id="xi-stale" role="alert">
                <Icon name="err" />
                <div className="grow">{T.staleText}</div>
                <button className="btn sm" type="button" id="xi-retry" disabled={busy} onClick={() => void retryPreview()}>
                  다시 시도
                </button>
              </div>
            ) : null}
            {pre ? (
              <Preview
                pre={pre}
                areaName={areaName}
                targetName={curArea ? `${curArea.name} v${curArea.version.ver}` : ''}
                tab={tab}
                setTab={setTab}
                busy={busy}
                onChoices={(ch, sel) => void onChoices(ch, sel)}
                rowView={raw ? (sh, row) => rowValues(raw, sheets, sh, row) : undefined}
                onRecheck={() => void onChoices(pre.batch.choices, '#xi-recheck || #xi-h3', () => toast(T.recheckToast, 'info'))}
              />
            ) : null}
          </section>

          {/* ④ 완료 */}
          <section data-step="4" hidden={step !== 4}>
            <div id="xi-done">
              {done ? (
                <DoneCard
                  batchId={done.batchId}
                  areaName={done.areaName}
                  isNew={done.isNew}
                  result={done.result}
                  skipped={done.skipped}
                  excluded={done.excluded}
                  warns={done.warns}
                  fkCand={done.fkCand}
                  link={done.link}
                  refs={done.refs}
                  canRole={canEdit}
                  onItemsUndone={() => {
                    toast(T.undoDone, 'info');
                    reset();
                    go(1);
                  }}
                />
              ) : null}
            </div>
          </section>
        </div>
      </div>
      <div className="rp-foot u-bg xi-foot">
        <span className={`caption${step === 3 && foot.why ? ' u-danger' : ''}`} id="xi-foot" role="status">
          {footText}
        </span>
        {step === 2 && reading ? <progress id="xi-prog" className="xi-prog" max={100} value={reading.pct} aria-label="읽기 진행률" /> : null}
        <span className="grow" />
        <Link className="btn" id="xi-cancel" to={from ? `/model?area=${encodeURIComponent(from.id)}` : fromId ? `/model?area=${encodeURIComponent(fromId)}` : '/model'} hidden={!nb.cancel}>
          취소
        </Link>
        <button className="btn" id="xi-back" type="button" hidden={!nb.back} onClick={back}>
          이전
        </button>
        <button className="btn primary" id="xi-next" type="button" hidden={!nb.next || (edit.state === 'hidden' && step === 2)} disabled={nextDisabled} aria-describedby={step === 3 && foot.why ? 'xi-foot' : undefined} onClick={onNext}>
          {nb.nextText}
        </button>
      </div>
    </>
  );
}
