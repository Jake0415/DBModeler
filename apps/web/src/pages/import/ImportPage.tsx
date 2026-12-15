/**
 * DDL 가져오기(SC-36 · RV-R01 · RV-R03) — 목업 docs/ux/mockups/import.html. 경로 /import?system=<코드>[&area=<들어온 영역>].
 * ① DDL 붙여넣기 · .sql 파일 · 예시 → [읽기] = @neodb/rules parseDdl(서버와 같은 함수, 방언 = 시스템 DBMS)로 바로 미리보기 · 오류 줄(누구나).
 * ② [가져오기] = 서버 올리기(modelImportsUploadDdl — 대상 · 영역과 함께) → 계획(modelImportsGetPlan). 건너뜀 · 되살림 · 제외 · 막음이 있으면 표에 덧입혀 멈추고
 *    다시 누르면 그 계획으로 반영(modelImportsCommit), 없으면 바로 반영. ③ 완료 화면 · 가져오기 이력 · 가져오기 취소는 엑셀 가져오기와 같은 조각(Done).
 * 권한 = canUser 하나(model.edit · 새 영역이면 area.create) — 모델러가 아니면 조회 전용 띠 + [가져오기] 흐리게(읽기 · 미리보기는 됨). 서버 403 · 409는 응답대로 안내.
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { Area, DdlReverseCheck, ModelImport, ModelImportCommitResult, ModelImportPlan, System } from '@neodb/api-client';
import { formatMessage, type DdlDialect } from '@neodb/domain';
import { canUser, parseDdl } from '@neodb/rules';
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
import { DoneCard, History } from '../import-excel/Done';
import { reqSysText, T as XT } from '../import-excel/importRules';
import { useImportFail } from '../import-excel/useImportFail';
import {
  DEFAULT_AREA_NAME,
  PASTE_NAME,
  REV_SHOW,
  SAMPLE,
  T,
  areaOption,
  areaReason,
  checkOf,
  fileProblem,
  footOf,
  isBinary,
  pinOf,
  planCounts,
  readOnlyText,
  revCountsText,
  revItemText,
  samePin,
  sysOffText,
  sysStateOf,
  viewOf,
  type Pin,
  type View,
} from './importDdl';

export const IMPORT_TITLE = 'DDL 가져오기 · NeoDB';
/** 가져오기 취소 끝 안내(엑셀 가져오기와 같은 문구) */
const UNDO_DONE = XT.undoDone;
const isScope403 = (e: unknown): boolean => e instanceof CatalogError && e.status === 403 && e.error.code === 'FORBIDDEN_SCOPE';

/**
 * 경로 /import — 시스템 고르기는 엑셀 가져오기(/import-excel)와 같은 규칙: 주소의 영역(?area=)이 확인되면 그 영역의 시스템(영역이 이김), 아니면 ?system=,
 * 둘 다 없으면 담당 시스템(내 시스템 중 목록에 있는 첫 시스템), 없으면 목록의 첫 시스템(R-18). 범위 밖은 공통 403, 요청 시스템과 영역의 시스템이 다르면 쓰기 막음(BH-import-028).
 */
export function ImportPage() {
  useDocTitle(IMPORT_TITLE);
  const loc = useLocation();
  const sp = new URLSearchParams(loc.search);
  const sysCode = sp.get('system');
  const areaParam = sp.get('area');
  const ar = useArea(areaParam);
  const req = useSystem(sysCode);
  const areaErr = ar.error instanceof CatalogError && ar.error.status === 404 ? null : ar.error;
  const idEpoch = useIdentityEpoch();
  const addr = JSON.stringify([sysCode, areaParam, idEpoch]);
  const [judged, setJudged] = useState<{ addr: string; done: boolean }>({ addr, done: false });
  if (judged.addr !== addr) setJudged({ addr, done: false });
  else if (!judged.done && !ar.isFetching && !req.isFetching) setJudged({ addr, done: true });
  const deciding = !(judged.addr === addr && judged.done);
  const me = useMeData();
  const code = ar.data?.systemCode ?? sysCode;
  const list = useSystems(!code && !deciding);
  const one = useSystem(code);
  const q = code ? one : list;
  const system: System | undefined = deciding ? undefined : code ? one.data : (list.data?.find((s) => me.systems.includes(s.code)) ?? list.data?.[0]);
  const reqSys = sysCode && ar.data && ar.data.systemCode !== sysCode ? reqSysText(sysCode, req.data, one.data) : '';
  if (deciding) return <div className="pad" aria-busy="true" />;
  if (isScope403(areaErr) || isScope403(req.error)) return <Navigate to={forbiddenPath(NEED_SCOPE, SCOPE_WHAT, isScope403(req.error) ? deniedSystem((req.error as CatalogError).error) : undefined)} replace />;
  if (areaErr) return <CatalogFail error={areaErr} onRetry={() => void ar.refetch()} />;
  if (req.error) return <CatalogFail error={req.error} onRetry={() => void req.refetch()} scope={{ need: NEED_SCOPE, what: SCOPE_WHAT }} />;
  if (q.error) return <CatalogFail error={q.error} onRetry={() => void q.refetch()} scope={code ? { need: NEED_SCOPE, what: SCOPE_WHAT } : undefined} />;
  if (!system) {
    if (!code && list.data && !list.data.length) return <div className="pad caption muted">등록된 시스템이 없습니다</div>;
    return <div className="pad" aria-busy="true" />;
  }
  return <ImportFlow key={system.code} system={system} reqSys={reqSys} />;
}

type Dst = { target: 'new_area'; areaName: string } | { target: 'existing_area'; areaId: string };
/** 서버에 올린 묶음(TP5104-02 — 올린 직후부터 들고 있다) */
interface Held {
  /** 이 묶음을 만든 입력(DDL · 파일 · 대상) — 바뀌면 묶음은 버린다(서버 Discard) */
  sig: string;
  batch: ModelImport;
  /** null = 올렸지만 계획을 아직 받지 못함 — 같은 입력이면 계획부터 다시(새 묶음 없음) */
  plan: ModelImportPlan | null;
  /** 기존 영역 — 미리보기 때 본 작업 버전 · 저장본(WR-09) */
  pin: Pin | null;
  /** RV-R03 서버 리버스 점검(201 응답) */
  reverse: DdlReverseCheck;
  /** 서버가 읽지 못한 묶음(failed)의 안내 — 같은 입력으로 다시 누르면 이 안내만(TP5104-02 재리뷰) */
  err?: string;
}
type Planned = Held & { plan: ModelImportPlan };
interface Done {
  batchId: string;
  result: ModelImportCommitResult;
  areaName: string;
  isNew: boolean;
  skipped: string[];
  excluded: string[];
  warns: number;
  reverse: DdlReverseCheck;
}
type Api = ReturnType<typeof useApi>;
const DISCARDABLE: ReadonlySet<ModelImport['status']> = new Set(['reading', 'ready', 'failed']);

/**
 * 묶음 버리기(TP5104-02) — 서버 응답까지 본다. 낡은 rev(409 CONFLICT_STALE_REVISION)면 묶음을 다시 읽어 최신 rev로 한 번 더,
 * 이미 버릴 수 없는 상태(반영 · 버림 — 409 CONFLICT_STATE · 404)면 버릴 것이 없다. true = 끝(버림 · 버릴 것 없음), false = 실패.
 */
async function discardBatch(api: Api, b: ModelImport, handled: ReturnType<typeof useImportFail>): Promise<boolean> {
  let rev = b.rev;
  for (let i = 0; i < 3; i++) {
    const r = await api.call('modelImportsDiscard', { path: { id: b.id }, headers: { 'If-Match': String(rev) } });
    if (r.ok) return true;
    if (handled(r)) return true;
    if (r.error.code === 'CONFLICT_STALE_REVISION') {
      const g = await api.call('modelImportsGet', { path: { id: b.id } });
      if (!g.ok) return false;
      if (!DISCARDABLE.has(g.data.batch.status)) return true;
      rev = g.data.batch.rev;
      continue;
    }
    return r.error.code === 'CONFLICT_STATE' || r.status === 404;
  }
  return false;
}

function ImportFlow({ system, reqSys }: { system: System; reqSys: string }) {
  useOpenedSystem(system.code);
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const handled = useImportFail();
  const uploadIdem = useIdempotency();
  const commitIdem = useIdempotency();
  const fromId = new URLSearchParams(loc.search).get('area');

  /* ---- 권한 · 영역 ---- */
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const canImport = canUser(ctx, actor, 'model.edit', { system: system.code });
  const canCreate = canImport && canUser(ctx, actor, 'area.create', { system: system.code });
  const isModeler = me.roles.includes('modeler');
  const areasQ = useAreas(system.code);
  const areas = areasQ.data ?? [];
  const areaWhy = (a: Area | undefined) => (a ? areaReason(a, canUser(ctx, actor, 'model.edit', { system: a.systemCode })) : '업무 영역 없음');
  const from = areas.find((a) => a.id === fromId) ?? null;
  const firstOk = (from && !areaWhy(from) ? from : null) ?? areas.find((a) => !areaWhy(a)) ?? null;
  /* ---- 대상 시스템 상태(BH-import-028 · 목업 113 SYS_OFF) — 시스템 목록(사용 중 · 삭제 안 됨만)에 없으면 사용 중지, 서버 409(system_*)가 오면 그 상태 ---- */
  const sysList = useSystems(true);
  const [srvOff, setSrvOff] = useState<'off' | 'deleted' | null>(null);
  const offSt = srvOff ?? (sysList.data && !sysList.data.some((s) => s.code === system.code) ? 'off' : null);
  const sysOff = offSt ? sysOffText(system.name, offSt) : '';
  /** 이 화면에서 쓰지 않는 이유(요청 시스템 다름 · 시스템 사용 중지 · 삭제) — [가져오기] · 이력의 [가져오기 취소] 막음 */
  const sysWhy = reqSys || sysOff;
  /** BH-import-028 — 가져오기와 이력 취소 모두 실행 직전에 사용 중인 시스템인지 확인한다. */
  const checkSystem = async () => {
    const sl = await sysList.refetch();
    if (sl.isSuccess && sl.data.some((s) => s.code === system.code)) return true;
    toast(sl.isSuccess ? sysOffText(system.name, 'off') : '시스템 상태를 확인하지 못했습니다 — 잠시 뒤 다시 누르세요', 'danger');
    return false;
  };
  const canManage = canUser(ctx, actor, 'area.manage', { system: system.code });

  /* ---- 상태 ---- */
  const [text, setText] = useState('');
  const [file, setFile] = useState(PASTE_NAME);
  const [view, setView] = useState<View | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [kindSel, setKindSel] = useState<'new' | 'cur' | null>(null);
  const kind: 'new' | 'cur' = kindSel ?? (from && !areaWhy(from) ? 'cur' : 'new');
  const [name, setName] = useState(DEFAULT_AREA_NAME);
  const [areaSel, setAreaSel] = useState<string | null>(null);
  const areaId = areaSel ?? firstOk?.id ?? from?.id ?? areas[0]?.id ?? '';
  const area = areas.find((a) => a.id === areaId);
  const [held, setHeld] = useState<Held | null>(null);
  const [busy, setBusy] = useState(false);
  const [revPend, setRevPend] = useState<{ phys: string; v: 'revive' | 'new' } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  /** 미리보기를 만든 DDL(TP5104-01) — 칸의 글이 이것과 다르면 미리보기는 낡았다 */
  const [viewSrc, setViewSrc] = useState('');
  /** 펼친 [파일과 다른 점](BH-import-025) — 물리명 */
  const [openDiff, setOpenDiff] = useState<ReadonlySet<string>>(() => new Set());
  /** 새 파일을 고른 횟수(TP5104-01 재리뷰) — 고르는 즉시 입력이 바뀐 것으로 본다(읽기 끝 · 실패와 상관없이) */
  const [pickN, setPickN] = useState(0);
  /** WR-09(TP5104-05 재리뷰) — 미리보기를 만들 때 고정한 대상 영역의 작업 버전 · 저장본. 쓰기 직전 다시 조회해 다르면 재확인 */
  const [viewPin, setViewPin] = useState<Pin | null>(null);
  const readTok = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const dst = (): Dst => (kind === 'new' ? { target: 'new_area', areaName: name.trim() } : { target: 'existing_area', areaId });
  const sigNow = JSON.stringify([text, file, dst(), pickN]);
  // 기다리던 응답이 돌아왔을 때 지금 입력 · 대상과 비교한다(TP5104-01)
  const sigRef = useRef(sigNow);
  useEffect(() => {
    sigRef.current = sigNow;
  });
  // 대상 영역을 바꾸거나 미리보기 뒤에 영역 목록이 오면 그 영역으로 고정(목업 — 대상이 바뀌면 미리보기를 다시 만든다)
  if (view && kind === 'cur' && area && viewPin?.areaId !== area.id) setViewPin(pinOf(area));
  const cur = held && held.sig === sigNow ? held : null;
  const plan = cur?.plan ?? null;
  const stale = !!view && !fileErr && viewSrc !== text;
  const drop = (b: ModelImport) => {
    void discardBatch(api, b, handled).then((ok) => {
      if (!ok) toast(T.discardFail, 'danger', [{ label: '다시 시도', fn: () => drop(b) }]);
    });
  };
  // 입력이 바뀌어 묶음이 낡으면 서버 묶음을 버린다(TP5104-02 — 서버 응답까지 · 실패하면 안내 + 다시 시도)
  useEffect(() => {
    if (!held || held.sig === sigNow) return;
    setHeld(null);
    if (DISCARDABLE.has(held.batch.status)) drop(held.batch);
  });

  /* ---- 읽기 ---- */
  const parseNow = (src: string) => {
    setFileErr(null);
    setViewSrc(src);
    setViewPin(kind === 'cur' ? pinOf(area) : null);
    setView(viewOf(parseDdl(src, system.dbms as DdlDialect)));
  };
  const cancelRead = () => {
    readTok.current += 1;
    setReading(false);
  };
  const fill = (src: string, fname: string) => {
    cancelRead();
    setText(src);
    setFile(fname);
    parseNow(src);
  };
  const onRead = () => {
    cancelRead();
    setParsing(true);
    setTimeout(() => {
      parseNow(text);
      setParsing(false);
    }, 0);
  };
  const onFile = (f: File) => {
    const tok = ++readTok.current;
    // 고르는 즉시 기다리던 계획 응답 · 들고 있던 묶음을 무효로(이전 DDL을 자동 반영하지 않는다)
    sigRef.current = `pick:${pickN + 1}`;
    setPickN((n) => n + 1);
    setReading(true);
    const fail = (why: string) => {
      if (tok !== readTok.current) return;
      setReading(false);
      setView(null);
      setFileErr(`${f.name} — ${why}`);
      toast(`‘${f.name}’을(를) 읽지 못했습니다 — ${why}`, 'danger');
    };
    const big = fileProblem(f);
    if (big) return fail(big);
    const rd = new FileReader();
    rd.onerror = () => fail('파일을 읽는 중 오류가 났습니다');
    rd.onload = () => {
      if (tok !== readTok.current) return;
      setReading(false);
      const t = String(rd.result ?? '');
      if (isBinary(t)) return fail('텍스트(.sql) 파일이 아닙니다');
      setText(t);
      setFile(f.name);
      parseNow(t);
      toast(`‘${f.name}’을(를) 읽었습니다 — 미리보기를 확인하세요`, 'info');
    };
    rd.readAsText(f, 'utf-8');
  };

  /* ---- 가져오기 ---- */
  const isNew = kind === 'new';
  const needPlan = cur && !plan && Object.keys(cur.batch.choices.revive).length > 0;
  const foot = needPlan && !sysWhy
    ? { why: busy ? '선택을 반영한 검사 결과를 받는 중입니다' : '선택을 반영한 검사 결과를 받지 못했습니다 — [다시 시도]를 누르세요', text: '', n: 0 }
    : footOf({ view: fileErr ? null : view, plan, sysOff: sysWhy, canImport, isNew, canCreate, areaWhy: isNew ? '' : areaWhy(area), stale });
  const goOff = !view || !view.rows.length || !!fileErr || reading || parsing || busy || !canImport || !!foot.why || !foot.n;
  const moved = (sig: string) => sigRef.current !== sig;
  /** 서버가 시스템 사용 중지 · 삭제로 거절(409 CONFLICT_STATE system_*) — 그때부터 막는 띠 · 쓰기 막음 */
  const sysRefused = (err: { code: string; detail?: unknown }): boolean => {
    const st = sysStateOf(err);
    if (!st) return false;
    setSrvOff(st);
    toast(sysOffText(system.name, st), 'danger');
    return true;
  };
  const finish = (h: Planned, r: ModelImportCommitResult) => {
    const { batch: b, plan: p } = h;
    const ts = p.plan.tables;
    const nw = b.target === 'new_area';
    setDone({
      batchId: b.id,
      result: r,
      areaName: nw ? (b.areaName ?? name.trim()) : (areas.find((a) => a.id === r.areaId)?.name ?? r.areaId),
      isNew: nw,
      skipped: ts.filter((t) => t.action === 'skip').map((t) => t.phys),
      excluded: ts.filter((t) => t.action === 'exclude').map((t) => t.phys),
      warns: p.plan.summary.warns,
      reverse: h.reverse,
    });
    setHeld(null);
    void qc.invalidateQueries({ queryKey: ['catalog'] });
    setTimeout(() => document.getElementById('xi-done-t')?.focus(), 0);
  };
  /** 계획 받기 — 기다리는 동안 입력 · 대상이 바뀌었으면 그 응답은 버린다(null) */
  const fetchPlan = async (h: Held): Promise<Planned | null> => {
    const p = await api.call('modelImportsGetPlan', { path: { id: h.batch.id } });
    if (!p.ok) {
      if (!handled(p, true)) toast(failureSentence('검사 결과를 받지 못했습니다', p.status >= 500 || p.status === 0 ? undefined : p.error), 'danger');
      return null;
    }
    if (moved(h.sig)) return null;
    const next = { ...h, plan: p.data };
    setHeld(next);
    return next;
  };
  /** WR-09 — 기존 영역은 고정한 작업 버전 · 저장본 그대로일 때만 쓴다. 바뀌었으면 그 묶음은 버리고 다시 검사하게 한다 */
  const pinHolds = async (h: Held): Promise<boolean> => {
    if (!h.pin) return true;
    const fresh = (await areasQ.refetch()).data?.find((a) => a.id === h.pin!.areaId);
    const w = areaWhy(fresh);
    if (w) {
      toast(`${T.locked}(${w}) — 가져오지 않았습니다`, 'danger');
      return false;
    }
    if (samePin(h.pin, pinOf(fresh))) return true;
    setViewPin(pinOf(fresh));
    setHeld(null);
    drop(h.batch);
    toast(T.pinMoved, 'info');
    return false;
  };
  const commit = async (pl: Planned) => {
    // Commit 직전 — 지금 입력 · 대상이 이 계획을 만든 것과 같고, 기존 영역이면 작업 버전 · 저장본도 그대로일 때만
    if (moved(pl.sig)) return void toast(T.moved, 'info');
    if (!(await pinHolds(pl))) return;
    if (moved(pl.sig)) return void toast(T.moved, 'info');
    const b = pl.batch;
    const r = await api.call('modelImportsCommit', { path: { id: b.id }, body: { planSeq: pl.plan.planSeq }, headers: { 'If-Match': String(b.rev), 'Idempotency-Key': commitIdem.key(`${b.id}:${b.rev}:${pl.plan.planSeq}`) } });
    commitIdem.settle(r);
    if (r.ok) return finish(pl, r.data);
    if (handled(r)) return;
    if (sysRefused(r.error)) return;
    const c = r.error.code;
    if (c === 'IMPORT_PLAN_CHANGED' || c === 'IMPORT_BLOCKED' || c === 'CONFLICT_STALE_REVISION') {
      const g = await api.call('modelImportsGet', { path: { id: b.id } });
      if (g.ok) await fetchPlan({ ...pl, batch: g.data.batch });
      toast(c === 'CONFLICT_STALE_REVISION' ? formatMessage('error.conflict.staleRevision') : '그사이 모델이 바뀌어 추가 · 건너뜀 · 되살릴 대상이 달라졌습니다 — 미리보기를 확인한 뒤 다시 누르세요', 'info');
      return;
    }
    if (!isNew && (r.status === 403 || c === 'LOCK_HELD' || c === 'CONFLICT_STATE')) return void toast(failureSentence(`${T.locked} — 가져오지 않았습니다`, r.error), 'danger');
    toast(failureSentence('가져오지 않았습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
  };
  /** TP5104-03: 새 영역에 막힌 테이블(needChoice) — ‘빼고 가져오기’(skipBlocked)를 저장하고 새 계획이 ok면 그 계획으로 반영 */
  const skipBlocked = async (pl: Planned) => {
    const b = pl.batch;
    const u = await api.call('modelImportsUpdateChoices', { path: { id: b.id }, body: { choices: { ...b.choices, skipBlocked: true } }, headers: { 'If-Match': String(b.rev) } });
    if (!u.ok) {
      if (!handled(u)) toast(failureSentence('오류 테이블을 빼는 선택을 저장하지 못했습니다 — 가져오지 않았습니다', u.status >= 500 || u.status === 0 ? undefined : u.error), 'danger');
      return;
    }
    // 저장 직후 새 묶음 · rev를 들고 있는다 — 계획 받기가 실패하면 다시 누를 때 계획부터(낡은 rev로 선택을 다시 저장하지 않음)
    const saved: Held = { ...pl, batch: u.data.batch, plan: null };
    setHeld(saved);
    const nx = await fetchPlan(saved);
    if (!nx) return void (moved(pl.sig) ? toast(T.moved, 'info') : undefined);
    if (nx.plan.commitGate !== 'ok') return void toast(T.recheck, 'info');
    await commit(nx);
  };
  const onGo = async () => {
    if (sysWhy) return void toast(sysWhy, 'danger');
    if (goOff && !(foot.why && !busy)) return;
    if (isNew && !name.trim()) {
      toast(T.noName, 'danger');
      nameRef.current?.focus();
      return;
    }
    if (foot.why) return void toast(foot.why, 'danger');
    const sig0 = sigNow;
    const had = cur;
    // 같은 입력으로 서버가 읽지 못한 묶음이 있으면 다시 올리지 않고 그 안내만
    if (had?.err) return void toast(had.err, 'danger');
    // WR-09: 미리보기를 만들 때 고정한 작업 버전 · 저장본(이미 올린 묶음이 있으면 그때 고정한 것)
    const seen = isNew ? null : (had?.pin ?? viewPin);
    setBusy(true);
    try {
      // BH-import-018: 같은 사용자임이 확인될 때만 쓴다 — 다른 탭에서 바뀌었거나(같은 세션 쿠키) 확인하지 못했으면 가져오지 않는다
      const who = await api.call('authGetMe', {});
      if (!who.ok) {
        if (!handled(who)) toast(T.meFail, 'danger');
        return;
      }
      if (who.data.id !== me.id) {
        toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
        return;
      }
      if (!(await checkSystem())) return;
      let pin: Pin | null = null;
      if (!isNew) {
        // BH-import-017: 실행 순간의 영역 상태로 다시 판정(결재 · 확정 · 보관), WR-09: 본 작업 버전 · 저장본 그대로인지
        const fresh = (await areasQ.refetch()).data?.find((a) => a.id === areaId);
        const w = areaWhy(fresh);
        if (w) return void toast(`${T.locked}(${w}) — 가져오지 않았습니다`, 'danger');
        pin = pinOf(fresh);
        if (!samePin(seen, pin)) {
          setViewPin(pin);
          if (had) {
            setHeld(null);
            drop(had.batch);
          }
          return void toast(T.pinMoved, 'info');
        }
      }
      if (moved(sig0)) return void toast(T.moved, 'info');
      if (had?.plan) {
        const pl = { ...had, plan: had.plan };
        return void (await (pl.plan.commitGate === 'needChoice' ? skipBlocked(pl) : commit(pl)));
      }
      // TP5104-02: 올렸지만 계획을 못 받은 묶음이 있으면(같은 입력) 새로 올리지 않고 계획부터
      let h = had;
      if (!h) {
        const d = dst();
        const body = { sql: text, dialect: system.dbms as DdlDialect, ...(file !== PASTE_NAME ? { fileName: file.endsWith('.sql') ? file : `${file}.sql` } : {}), ...d };
        const up = await api.call('modelImportsUploadDdl', { path: { code: system.code }, body, headers: { 'Idempotency-Key': uploadIdem.key(sig0) } });
        uploadIdem.settle(up);
        if (!up.ok) {
          if (handled(up)) return;
          if (sysRefused(up.error)) return;
          if (isNew && up.error.code === 'CONFLICT_DUPLICATE') {
            toast(failureSentence('이 시스템에 같은 이름의 업무 영역이 있습니다 — 가져오지 않았습니다', up.error), 'danger');
            nameRef.current?.focus();
            return;
          }
          toast(failureSentence('가져오지 않았습니다', up.status >= 500 || up.status === 0 ? undefined : up.error), 'danger');
          return;
        }
        const b = up.data.batch;
        // TP5104-02(재리뷰): 응답 직후 묶음을 들고 있는다(failed여도) — 그사이 입력이 바뀌었으면 바로 버린다
        if (moved(sig0)) {
          if (DISCARDABLE.has(b.status)) drop(b);
          return void toast(T.moved, 'info');
        }
        // 서버가 읽지 못한 묶음(failed — DDL_NO_TABLE 등): 서버 오류 줄 첫 문장을 그대로
        const e = b.status === 'ready' ? undefined : up.data.ddl.notes.find((x) => x.lv === 'err');
        const err = b.status === 'ready' ? undefined : `가져오지 않았습니다 — ${e ? `${e.line}줄: ${e.msg}` : (b.errorCode ?? '서버가 DDL을 읽지 못했습니다')}`;
        h = { sig: sig0, batch: b, plan: null, pin, reverse: up.data.ddl.reverse, ...(err ? { err } : {}) };
        setHeld(h);
        if (err) return void toast(err, 'danger');
      }
      const pl = await fetchPlan(h);
      if (!pl) return void (moved(sig0) ? toast(T.moved, 'info') : undefined);
      const c = planCounts(pl.plan);
      // 건너뜀 · 되살림 · 제외 · 막음이 없으면 바로 반영, 있으면 표에 덧입혀 멈춘다(사용자가 보고 다시 누름)
      // 이미 ‘빼고 가져오기’를 저장한 묶음(TP5104-03 재리뷰 — 저장 뒤 계획 받기 실패 → 다시 누름)이면 제외는 확인한 것
      const outOk = !c.out || pl.batch.choices.skipBlocked;
      if (pl.plan.commitGate === 'ok' && !c.skip && !c.rev && outOk && !pl.plan.plan.tables.some((t) => t.revive)) return void (await commit(pl));
      toast(T.recheck, 'info');
    } finally {
      setBusy(false);
    }
  };
  const pickRevive = async (phys: string, v: 'revive' | 'new') => {
    if (!cur || busy) return;
    setBusy(true);
    // 고른 값을 바로 보인다 — 서버가 다시 만든 계획이 오면 그 값으로(실패하면 원래대로)
    setRevPend({ phys, v });
    try {
      const b = cur.batch;
      const u = await api.call('modelImportsUpdateChoices', { path: { id: b.id }, body: { choices: { ...b.choices, revive: { ...b.choices.revive, [phys]: v } } }, headers: { 'If-Match': String(b.rev) } });
      if (!u.ok) {
        if (!handled(u)) toast(failureSentence('선택을 바꾸지 못했습니다', u.status >= 500 ? undefined : u.error), 'danger');
        return;
      }
      // TP5104-12 — 저장된 선택과 다른 이전 계획으로는 반영할 수 없다.
      const saved: Held = { ...cur, batch: u.data.batch, plan: null };
      setHeld(saved);
      await fetchPlan(saved);
    } finally {
      setRevPend(null);
      setBusy(false);
    }
  };
  const retryPlan = async () => {
    if (!needPlan || busy) return;
    setBusy(true);
    try {
      await fetchPlan(cur);
    } finally {
      setBusy(false);
    }
  };

  /* ---- 그리기 ---- */
  const cancelHref = from ? `/model?area=${encodeURIComponent(from.id)}` : '/model';
  const byPhys = new Map((plan?.plan.tables ?? []).map((t) => [t.phys.toLowerCase(), t]));
  const blocked = plan?.commitGate === 'blocked';
  const revs = (plan?.plan.tables ?? []).filter((t) => t.revive && (t.action === 'revive' || t.action === 'add'));
  const skips = (plan?.plan.tables ?? []).filter((t) => t.action === 'skip');
  const outs = plan?.commitGate === 'needChoice' ? plan.plan.tables.filter((t) => t.action === 'exclude') : [];
  const flipDiff = (phys: string) =>
    setOpenDiff((s) => {
      const n = new Set(s);
      if (!n.delete(phys)) n.add(phys);
      return n;
    });
  const badge = reading ? { t: '읽는 중', cls: 'badge' } : fileErr ? { t: '파일 읽기 실패', cls: 'badge b-danger' } : view ? view.badge : null;

  const header = (
    <div className="page-header">
      <nav className="crumbs" aria-label="경로">
        <Link to={`/system?system=${encodeURIComponent(system.code)}`}>{system.name}</Link>
        <span className="sl" aria-hidden="true">
          /
        </span>
      </nav>
      <h1>가져오기</h1>
      <div className="actions">
        <span className="seg">
          <button id="src-xls" type="button" aria-pressed="false" onClick={() => void nav(`/import-excel${from ? `?area=${encodeURIComponent(from.id)}` : ''}`)}>
            엑셀 정의서
          </button>
          <button className="on" type="button" aria-pressed="true">
            DDL
          </button>
        </span>
      </div>
    </div>
  );
  const banners = (
    <>
      {reqSys ? (
        <div className="pad u-pb-0">
          <div className="banner danger" id="sys-req" role="alert">
            <Icon name="warn" />
            <div className="grow">
              <b>{reqSys}</b> — 이 주소로는 아무 곳에도 쓰지 않습니다.
            </div>
          </div>
        </div>
      ) : sysOff ? (
        <div className="pad u-pb-0">
          <div className="banner danger" id="sys-off" role="alert">
            <Icon name="warn" />
            <div className="grow">
              <b>{sysOff}</b>
              {canManage ? '' : ' — 되살리기는 Admin이 시스템 설정에서 합니다'}
            </div>
            {canManage ? (
              <Link className="btn sm" to="/settings?tab=sys">
                시스템 설정에서 되살리기
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
      {!canImport ? (
        <div className="pad u-pb-0">
          <div className="banner info" id="dd-ro">
            <Icon name="info" />
            <div className="grow">
              <b>조회 전용</b> — {readOnlyText(isModeler, system.name)}
              {isModeler ? (
                <>
                  {' '}
                  <Link to={`/mypage?req=sys&sys=${encodeURIComponent(system.name)}`}>담당 시스템 추가 요청</Link>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );

  if (done) {
    return (
      <>
        {header}
        {banners}
        <div className="scroll" id="dd-done-wrap">
          <div className="pad dd-done">
            <DoneCard batchId={done.batchId} areaName={done.areaName} isNew={done.isNew} result={done.result} skipped={done.skipped} excluded={done.excluded} warns={done.warns} 
              canRole={canImport}
              onItemsUndone={() => {
                // 기존 영역 가져오기 취소 — 만든 항목만 지운 항목으로(엑셀과 같은 안내), 같은 DDL로 다시 가져올 수 있게 입력 화면으로(칸 · 미리보기 그대로)
                toast(UNDO_DONE, 'info');
                setDone(null);
              }}
            />
            <RevCheck rv={done.reverse} />
            <div className="flex u-gap-8 u-mt-16">
              <button className="btn" id="dd-again" type="button" onClick={() => window.location.assign(`/import?area=${encodeURIComponent(done.result.areaId)}`)}>
                다른 DDL 가져오기
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {header}
      {banners}
      <div className="page-body" id="dd-body">
        <div className="main" style={{ flex: '0 0 46%', borderRight: '1px solid var(--border)' }}>
          <div className="toolbar">
            <b className="u-fs-14">DDL 붙여넣기 또는 파일</b>
            <span className="grow" />
            <button className="btn sm" id="pick-file" type="button" onClick={() => fileRef.current?.click()}>
              .sql 파일 선택
            </button>
            <input
              type="file"
              id="sql-file"
              ref={fileRef}
              accept=".sql,.ddl,.txt,text/plain"
              hidden
              aria-label="DDL 파일 선택"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onFile(f);
              }}
            />
            <button className="btn sm ghost" id="ex-file" type="button" onClick={() => fill(SAMPLE, '예시 DDL')}>
              예시 불러오기
            </button>
            <button className="btn sm" id="ex-bad" type="button" onClick={() => fill(T.bad, PASTE_NAME)}>
              잘못된 예시
            </button>
            <button className={`btn sm${goOff ? ' primary' : ''}`} id="parse" type="button" data-busy aria-busy={parsing || undefined} onClick={onRead}>
              읽기
            </button>
          </div>
          <div className="pad u-flex-1 u-flex u-col">
            <textarea
              className="input mono"
              id="ddl"
              style={{ flex: 1, minHeight: 420, fontSize: 12, lineHeight: '18px' }}
              placeholder="CREATE TABLE … 를 붙여넣으세요. 컬럼 뒤 주석(-- 한글명)을 논리명으로 씁니다."
              aria-label="DDL"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setFile(PASTE_NAME);
              }}
            />
            <div className="caption muted u-mt-8">
              컬럼 뒤 <span className="mono">-- 한글명</span> 주석을 논리명으로 읽습니다(없으면 물리명 그대로). PK·FK 제약을 함께 읽습니다.
            </div>
          </div>
        </div>
        <div className="main">
          <div className="toolbar">
            <b className="u-fs-14">읽기 미리보기</b>
            <span id="pstate">{badge ? <span className={badge.cls}>{badge.t}</span> : null}</span>
            <span className="grow" />
            <span className="caption muted" id="psum">
              {!fileErr && !reading && view ? view.sum : ''}
            </span>
          </div>
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>테이블</th>
                  <th>논리명</th>
                  <th className="num">컬럼</th>
                  <th>PK</th>
                  <th className="num">FK</th>
                  <th>점검</th>
                </tr>
              </thead>
              <tbody id="prev">
                {fileErr ? (
                  <tr className="row-danger">
                    <td colSpan={6} className="caption">
                      {fileErr}
                    </td>
                  </tr>
                ) : !view ? (
                  <tr className="er first">
                    <td colSpan={6} className="caption muted u-tc u-p-32">
                      {T.empty}
                    </td>
                  </tr>
                ) : !view.rows.length && !view.errs.length ? (
                  <tr className="er first">
                    <td colSpan={6} className="caption muted u-tc u-p-32">
                      {T.none}
                    </td>
                  </tr>
                ) : (
                  <>
                    {view.rows.map((r, i) => {
                      const t = byPhys.get(r.phys.toLowerCase());
                      const ck = checkOf(r, t, blocked);
                      const diff = t?.fileDiff?.items ?? [];
                      const dOpen = openDiff.has(r.phys);
                      return (
                        <tr key={`${r.phys}:${r.line}`} className={!r.pk && (!t || t.action === 'add' || t.action === 'revive') ? 'row-warning' : ''} data-phys={r.phys}>
                          <td className="mono">{r.phys}</td>
                          <td>{r.logical}</td>
                          <td className="num">{r.cols}</td>
                          <td>
                            {r.pk ? (
                              <>
                                <Icon name="check" />
                                <span className="sr-only">있음</span>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="num">{r.fk}</td>
                          <td>
                            <span className={ck.cls}>{ck.t}</span>
                            {/* BH-import-025 · 목업 217: [파일과 다른 점 n]을 누르면 서버 fileDiff 내용을 펼친다, 다른 점이 없으면 ‘파일과 같음’ */}
                            {diff.length ? (
                              <>
                                {' '}
                                <button className="btn sm ghost" type="button" aria-expanded={dOpen} aria-controls={`dd-df-${i}`} onClick={() => flipDiff(r.phys)}>
                                  파일과 다른 점 {diff.length}
                                </button>
                                <ul className="xi-diff" id={`dd-df-${i}`} hidden={!dOpen}>
                                  {diff.map((x, k) => (
                                    <li key={k}>{x}</li>
                                  ))}
                                </ul>
                              </>
                            ) : t?.action === 'skip' ? (
                              <span className="caption muted"> 파일과 같음</span>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                    {view.errs.map((e, i) => (
                      <tr className="row-danger" key={`e${i}`}>
                        <td colSpan={6} className="caption">
                          {e}
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
            <div className="pad">
              <div className="field">
                <label>가져올 위치</label>
                <div className="flex">
                  <label className="flex caption">
                    <input type="radio" name="dst" value="new" checked={kind === 'new'} onChange={() => setKindSel('new')} /> 새 업무 영역
                  </label>
                  <label className="flex caption">
                    <input type="radio" name="dst" value="cur" checked={kind === 'cur'} onChange={() => setKindSel('cur')} /> 기존 업무 영역에 추가
                  </label>
                  <select className="input" id="dst-area" aria-label="기존 업무 영역" style={{ width: 220 }} value={areaId} disabled={kind !== 'cur'} onChange={(e) => setAreaSel(e.target.value)}>
                    {areas.map((a) => {
                      const w = areaWhy(a);
                      return (
                        <option key={a.id} value={a.id} disabled={!!w}>
                          {areaOption(a, w)}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
              {kind === 'new' ? (
                <div className="field" id="newname-f" style={{ maxWidth: 360 }}>
                  <label htmlFor="newname">새 업무 영역 이름 *</label>
                  <input className="input" id="newname" ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} />
                </div>
              ) : null}
              <div className="banner" id="dd-mode">
                <Icon name="info" />
                <div id="dd-mode-t">
                  {kind === 'new' ? (
                    T.modeNew
                  ) : (
                    <>
                      <b>추가만</b> — {T.modeCur}
                    </>
                  )}
                </div>
              </div>
              {needPlan && !sysWhy && !revPend ? (
                <div className="banner danger u-mt-12" role="alert">
                  <Icon name="err" />
                  <div className="grow">{XT.staleText}</div>
                  <button className="btn sm" type="button" disabled={busy} onClick={() => void retryPlan()}>
                    다시 시도
                  </button>
                </div>
              ) : null}
              {revs.length ? (
                <div className="banner u-mt-12" id="dd-rev">
                  <Icon name="info" />
                  <div className="grow">
                    <b>지운 테이블은 원래 엔터티로 되살립니다</b> — 같은 엔터티 id로 되살려 DDL 값으로 채우므로 관계 · DDL이 이어집니다(ALTER). 속성은 물리명으로 짝지어 원래 id를 쓰고, DDL에 없는 옛 속성은 지운 상태로 남습니다.
                    {revs.map((t, i) => {
                      const rev = revPend && revPend.phys === t.phys ? revPend.v === 'revive' : t.action === 'revive';
                      return (
                        <fieldset className="xi-rv" key={t.phys}>
                          <legend>
                            <span className="mono">{t.phys}</span> — {t.revive!.source === 'deleted' ? '지운 테이블' : `v${t.revive!.ver ?? ''} 확정본에 있음(작업본에서 빠짐)`}
                          </legend>
                          <label className="flex caption">
                            <input type="radio" name={`dd-rv-${i}`} value="revive" checked={rev} disabled={busy} onChange={() => void pickRevive(t.phys, 'revive')} /> 원래 엔터티로 되살려 DDL 값으로 채우기 <span className="badge b-info">권장</span>
                          </label>
                          <label className="flex caption">
                            <input type="radio" name={`dd-rv-${i}`} value="new" checked={!rev} disabled={busy} aria-describedby={`dd-rv-w-${i}`} onChange={() => void pickRevive(t.phys, 'new')} /> 새로 추가(새 id)
                          </label>
                          <div className={`caption ${rev ? 'muted' : 'u-danger'}`} id={`dd-rv-w-${i}`}>
                            {rev ? (
                              '새로 추가하면 운영 DB에는 DROP/CREATE로 나갈 수 있습니다'
                            ) : (
                              <>
                                <b>주의</b> — 운영 DB에는 DROP/CREATE로 나갈 수 있습니다(데이터 이관이 필요할 수 있음). 지운 엔터티는 지운 항목에 그대로 남습니다
                              </>
                            )}
                          </div>
                        </fieldset>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              {skips.length ? (
                <div className="banner u-mt-12" id="dd-exist">
                  <Icon name="info" />
                  <div className="grow">
                    <b>이미 있는 테이블 {skips.length}개는 건너뜁니다</b> — 기존 테이블 · 컬럼 · 관계는 바꾸지 않습니다.
                    {skips.some((t) => t.fileDiff?.items.length) ? ` 그중 ${skips.filter((t) => t.fileDiff?.items.length).length}개는 DDL과 다른 점이 있습니다.` : ''} 바꾸려면 모델에서 고치세요.
                  </div>
                </div>
              ) : null}
              {outs.length ? (
                <div className="banner warning u-mt-12" id="dd-skip">
                  <Icon name="warn" />
                  <div className="grow">
                    <b>오류로 등록할 수 없는 테이블 {outs.length}개는 빼고 가져옵니다</b> — {outs.map((t) => t.phys).join(', ')}. [가져오기]를 누르면 이 테이블을 뺀다는 선택을 저장한 뒤 나머지만 새 업무 영역으로 가져옵니다. 고친 DDL을 이 영역에
                    다시 가져오면 남은 것만 더합니다.
                  </div>
                </div>
              ) : null}
              {kind === 'cur' && area ? (
                <div className="xi-card u-mt-16" id="dd-hist">
                  <History areaId={area.id} canRole={canImport} sysWhy={sysWhy} checkSystem={checkSystem} />
                </div>
              ) : null}
            </div>
          </div>
          <div className="rp-foot u-bg">
            <span className={`caption ${foot.why ? 'u-danger' : 'muted'}`} id="foot-note" role="status">
              {foot.why || foot.text}
            </span>
            <span className="grow" />
            <Link className="btn" id="cancel" to={cancelHref}>
              취소
            </Link>
            <button
              className={`btn${goOff ? ' disabled' : ' primary'}`}
              id="go"
              type="button"
              data-busy
              aria-busy={busy || undefined}
              aria-disabled={goOff ? 'true' : undefined}
              aria-describedby={foot.why ? 'foot-note' : undefined}
              onClick={() => void onGo()}
            >
              {!goOff && foot.n ? `${foot.n}개 테이블 가져오기` : '가져오기'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * RV-R03 리버스 결과 점검(서버 201 응답 ddl.reverse — domain ddlReverseCheck) — 완료 화면. 종류별 수(PK 없음 · 타입 없음 · 타입 매핑 없음 · 표준용어 미매핑)와
 * 점검 줄(테이블[.컬럼] — 종류), 이름 · 타입은 위 [표준 맞추기]에서 맞춘다(requirements.json RV-R03 — 표준 맞추기 연결).
 */
function RevCheck({ rv }: { rv: DdlReverseCheck }) {
  const shown = rv.items.slice(0, REV_SHOW);
  return (
    <div className="xi-card u-mt-16" id="dd-rcheck">
      <h3 className="xi-h u-fs-14 u-mt-0">리버스 결과 점검</h3>
      <div className="caption">{revCountsText(rv.counts)}</div>
      {shown.length ? (
        <ul className="caption u-m-0 u-lh-22 xi-ul u-mt-8">
          {shown.map((x, k) => (
            <li key={k}>{revItemText(x)}</li>
          ))}
          {rv.items.length > shown.length ? <li className="muted">외 {rv.items.length - shown.length}건</li> : null}
        </ul>
      ) : (
        <div className="caption muted u-mt-8">점검에 걸린 항목이 없습니다</div>
      )}
      <div className="caption muted u-mt-8">
        이름 · 타입은 [표준 맞추기]에서 확인한 뒤에만 바뀝니다{rv.stdAlign.columns ? ` — 표준 맞추기 대상 컬럼 ${rv.stdAlign.columns}개(테이블 ${rv.stdAlign.tables.length}개)` : ''}.
      </div>
    </div>
  );
}
