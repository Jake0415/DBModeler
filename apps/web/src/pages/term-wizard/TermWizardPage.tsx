/**
 * 용어 자동분석 마법사(SC-35 · MD-56 — 목업 term-wizard.html). ① 대상 → ② 분석 결과 → ③ 단어 구성 → ④ 용어 등록 → ⑤ 모델 반영.
 * - 분석은 서버(termAnalysisRun)가 한다 — 나누기를 고치면 chosen · newWords로 다시 부르고 마지막 응답만 쓴다.
 * - ④ 신청 approvalsCreate · candidatesRegister · 바구니, ⑤ 반영 stdAlignPreview → Apply(source wizard). 쓰기 권한 model.edit(담당 · 작업 중 버전) — 아니면 분석만.
 * - 이어서 하기 = termDraft(자동 저장 · If-Match · 이름 없음).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useBlocker, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { canUser, josa as josaR, ruleProblems, termPicks } from '@neodb/rules';
import { CAND_STATE_NAME, defaultCheckPolicy, type StdAlignResult, type StdAlignWizardChange, type TermAlt, type TermDraft, type TermOptions, type TermRow, type TermState } from '@neodb/domain';
import type { Area, CandRegisterItem, ClientError, Me } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { idemOutcome, newIdemKey, useIdempotency } from '../../lib/idempotency';
import { meToActor, rulesCtxFor } from '../../session/access';
import { actorRefused } from '../../session/actor';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence, failureText } from '../../session/failure';
import { identityEpochNow, ME_QUERY_KEY, useIdentityEpoch } from '../../session/sessionIdentity';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { readTree } from '../../shell/treeStore';
import { useDocTitle } from '../useDocTitle';
import { AreaFail, useAreaSystem } from '../ddl/AreaHead';
import { getCompliance } from '../ddl/outputsPort';
import { areaCandKey, areaCands, CAND_KEY, candRegistration, registerFailText } from '../candidates/candPort';
import { addRows, newRowKey, orderRows, type BasketRow } from '../dictionary/request/basket';
import { useBasket } from '../dictionary/request/basketStore';
import { CHECK_FAIL_HEAD, CHECK_READ_FAIL, checkBody, readCheckResult } from '../dictionary/request/check';
import { bodySig, requestBody, submitFailure } from '../dictionary/request/submit';
import { checkpointPort } from '../model/history/checkpointPort';
import { useCheckPolicy } from '../rules/policyPort';
import { bandClosed, bandShown, bandSteps, closeBand } from '../standardize/band';
import { FlowBand } from '../standardize/FlowBand';
import { listStdAll, type StdAlignList } from '../standardize/port';
import { keepAudit, lockText, stateFailure, verTopic } from '../standardize/rules';
import { STD_KEY } from '../standardize/StandardizePage';
import { UNDO_LABEL, undoStdApply } from '../standardize/undo';
import { curSystemOf } from '../system/curSystem';
import { josa } from '../system/areaRules';
import { CATALOG_KEY, CatalogError, useAreas, useSystems } from '../system/useCatalog';
import { ApplyPane, focusSoon, RegisterPane, RequestDialog, ResultPane, TargetPane, WordsPane, type Deny, type Ent } from './panes';
import { DraftSync, type DraftNotice } from './draftSync';
import { applyWizard, itemKey, MAX_PICKS, previewWizard, runAnalysis, type TermAnalysis, type TermDraftSaved, type WizardApply, type WizardPreview } from './port';
import { altList, applyRows, baseOf, draftOf, editWords, formFrom, formOf, handoffKeys, included, learnBase, modelSum, optionsOf, parseWizSearch, regList, staleOf, STEPS, wizBandSteps, wordsOf, type ApplyRow, type Base, type ItemType, type RegItem, type Stale, type Step, type WizForm } from './rules';
import './term-wizard.css';

const POLL = { ms: 3000, max: 10 };
const SAVE_MS = 600;
/** 다른 화면으로 갈 때 저장을 기다리는 한도 */
const LEAVE_MS = 5000;
const isTodo = (st: string) => ['okapply', 'comb', 'unreg', 'rule'].includes(st);

export function TermWizardPage() {
  const loc = useLocation();
  const { area: id } = useMemo(() => parseWizSearch(loc.search), [loc.search]);
  const { area, system, error, retry } = useAreaSystem(id);
  const epoch = useIdentityEpoch();
  // 주소의 영역이 없거나 잘못되면 기본 영역(BH-term-wizard-001) — 없는 것과 범위 밖(403)을 구분해 보이지 않는다(D-070 3)
  const wrong = error instanceof CatalogError && (error.status === 404 || error.status === 400 || (error.status === 403 && error.error.code === 'FORBIDDEN_SCOPE'));
  if (!id || wrong) return <DefaultArea moved={!!id} />;
  if (error) return <AreaFail error={error} onRetry={retry} what="용어 자동분석" />;
  if (!area || !system) return <div className="caption muted u-tc u-p-24">불러오는 중…</div>;
  // 영역 · 작업 버전 · 계정이 바뀌면 새로 시작한다(저장한 분석은 이어서 하기로)
  return <Wizard key={`${area.id}:${area.version.ver}:${epoch}`} area={area} system={system} />;
}

function MovedNote() {
  const toast = useToast();
  useEffect(() => {
    toast('그 업무 영역을 열 수 없어 첫 업무 영역을 열었습니다', 'info');
  }, []);
  return null;
}
/** 지금 보는 시스템의 첫 영역 — 편집할 수 있는 영역 먼저(목업 defArea) */
function DefaultArea({ moved }: { moved: boolean }) {
  const me = useMeData();
  const today = useToday();
  const loc = useLocation();
  const sys = useSystems();
  const code = sys.data ? (curSystemOf(sys.data, readTree(me.id).sys, me)?.code ?? null) : null;
  const areas = useAreas(code);
  const err = sys.error ?? areas.error;
  if (err) return <AreaFail error={err} onRetry={() => void (sys.error ? sys.refetch() : areas.refetch())} what="용어 자동분석" retry404 />;
  if (!sys.data || (code && !areas.data)) return <div className="caption muted u-tc u-p-24">불러오는 중…</div>;
  const actor = meToActor(me);
  const live = (areas.data ?? []).filter((a) => !a.off);
  const can = (a: Area) => canUser({ ...rulesCtxFor(actor, today), systemOfArea: () => a.systemCode }, actor, 'model.edit', { system: a.systemCode, area: a.id });
  const to = live.find(can) ?? live[0];
  if (!to) return <Navigate to="/error?code=404" replace />;
  const q = new URLSearchParams(loc.search);
  q.set('area', to.id);
  return (
    <>
      {moved && <MovedNote />}
      <Navigate to={`/term-wizard?${q.toString()}`} replace />
    </>
  );
}

/** 분석 한 번의 결과 */
interface Analyzed {
  options: TermOptions;
  entities: string[];
  /** 모든 테이블 — 요청에 entities를 싣지 않는다 */
  all: boolean;
  data: TermAnalysis;
  types: ReadonlyMap<string, ItemType>;
}
/** 사용자가 고친 나누기 */
interface Edit {
  newWords: Record<string, string>;
  chosen: Record<string, string[]>;
}
interface Done {
  rows: ApplyRow[];
  on: ReadonlySet<string>;
  /** 서버가 실제로 적용한 수 */
  applied: number;
  std: number;
  name: number;
  req: number;
  na: number;
  skip: number;
  kept: number;
  conf: number;
}
/** 목록의 타입이 그 작업본 순번의 값인가 — 사전 · 기준이 바뀌어 다시 판정할 차례(stale)여도 모델 값은 같다 */
const sameModel = (l: StdAlignList | undefined, seq: number | null): boolean => (l?.head.state === 'fresh' || l?.head.state === 'stale') && l.head.basis?.srcSeq === seq;
type Flags = Record<string, boolean>;
const omit = <T,>(o: Record<string, T>, k: string): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0, 7).toString(36);

function Wizard({ area, system }: { area: Area; system: { code: string; name: string } }) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  useDocTitle('용어 자동분석');
  const areaId = area.id;
  const v = area.version;
  const ver = v.ver;
  const search = useMemo(() => parseWizSearch(loc.search), [loc.search]);
  const enc = encodeURIComponent;
  const link = (h: string) => keepAudit(h, loc.search);

  /* ---------- 권한 · 버전 ---------- */
  const actor = meToActor(me);
  const ctx = { ...rulesCtxFor(actor, today), systemOfArea: (x: string) => (x === areaId ? system.code : null) };
  const target = { system: system.code, area: areaId };
  const canEdit = canUser(ctx, actor, 'model.edit', target);
  const hasRole = canUser(ctx, actor, 'model.edit');
  const canRequest = canUser(ctx, actor, 'dict.request', target);
  const readOnly = !canEdit || v.state !== 'edit';
  const versQ = useQuery({
    queryKey: ['std-versions', areaId, ver, v.state],
    enabled: v.state !== 'edit',
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('modelVersionsList', { path: { areaId }, signal });
      if (!r.ok) throw new CatalogError(r.status, r.error);
      return r.data.items;
    },
  });
  const verRow = versQ.data?.find((x) => x.ver === ver) ?? null;
  /** 결재 중인 제출본을 볼 수 없는 사람(F-01) */
  const hidden = v.state === 'review' && !!verRow && verRow.snapshot === null;
  const verKnown = v.state === 'edit' || versQ.isSuccess;
  const docNo = verRow?.docId ?? area.reviewDocId ?? null;
  const roWhy = !readOnly
    ? null
    : !canEdit
      ? hasRole
        ? `내 담당 시스템에 ${josa(system.name, '이/가')} 없어 등록·반영은 할 수 없습니다`
        : '용어 등록·모델 반영은 모델러 역할만 할 수 있습니다'
      : `${docNo ? `${docNo} ` : ''}${v.state === 'review' ? '확정 결재 중' : '확정본'}이라 모델을 고칠 수 없습니다`;
  /** 분석 상태 — 다시 분석하는 중 · 실패면 ④ · ⑤를 막는다(화면이 최신 결과가 아님) */
  const [anState, setAnState] = useState<'ok' | 'run' | 'fail'>('ok');
  const holdWhy = anState === 'run' ? '다시 분석하는 중입니다 — 끝나면 할 수 있습니다' : anState === 'fail' ? '다시 분석하지 못했습니다 — [다시 분석]을 누르세요' : null;
  const denyWhy = roWhy ?? holdWhy;
  const deny: Deny = { hidden: !canEdit && !hasRole, why: denyWhy };

  /* ---------- 테이블 목록(표준 맞추기와 같은 판정) ---------- */
  const polls = useRef<number | null>(null);
  const listQ = useQuery({
    queryKey: [...STD_KEY, areaId, ver, ''],
    enabled: verKnown && !hidden,
    retry: false,
    queryFn: async ({ signal }): Promise<StdAlignList> => {
      const r = await listStdAll(api, areaId, ver, {}, signal);
      if (!r.ok) throw new CatalogError(r.status, r.error);
      return r.data;
    },
    refetchInterval: (q) => {
      const h = q.state.data?.head;
      if (!h || (h.state !== 'building' && !h.stale) || h.state === 'failed') {
        polls.current = null;
        return false;
      }
      polls.current ??= q.state.dataUpdateCount;
      return q.state.dataUpdateCount - polls.current >= POLL.max ? false : POLL.ms;
    },
  });
  const entQ = useQuery({
    queryKey: ['wiz-ents', areaId, ver, v.state],
    enabled: verKnown && !hidden,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await getCompliance(api, areaId, v.state === 'edit' ? { basis: 'work' } : {}, signal);
      return r.ok ? (r.data.entities ?? []) : [];
    },
  });
  const ents = useMemo((): Ent[] => {
    if (hidden) return [];
    const m = new Map<string, Ent>();
    const at = (id: string, name: string) => m.get(id) ?? m.set(id, { id, name, phys: '', attrs: 0, todo: 0 }).get(id)!;
    for (const e of entQ.data ?? []) at(e.entityId, e.name).phys = e.phys ?? '';
    for (const r of listQ.data?.items ?? []) {
      const e = at(r.entityId, r.entityName);
      if (r.kind === 'entity') e.phys ||= r.phys;
      else e.attrs++;
      if (isTodo(r.st)) e.todo++;
    }
    return [...m.values()];
  }, [hidden, entQ.data, listQ.data]);
  const entsReady = hidden || (!listQ.isPending && !entQ.isPending);

  /* ---------- 상태 ---------- */
  const policy = useCheckPolicy();
  const [formSet, setFormSet] = useState<Partial<WizForm>>({ basis: search.basis, range: search.range });
  const form: WizForm = { ...formOf(policy?.naming.sep ?? '_'), ...formSet };
  const [entSet, setEntSet] = useState<string[] | null>(null);
  const sel = useMemo(() => {
    const want = entSet ?? (search.ents.length ? search.ents : null);
    return ents.map((e) => e.id).filter((id) => !want || want.includes(id));
  }, [ents, entSet, search.ents]);
  const [step, setStep] = useState<Step>(1);
  const [maxStep, setMaxStep] = useState<Step>(1);
  const [an, setAn] = useState<Analyzed | null>(null);
  const [edit, setEditState] = useState<Edit>({ newWords: {}, chosen: {} });
  const [inc, setInc] = useState<Flags>({});
  const [apply, setApply] = useState<Flags>({});
  const [requests, setRequests] = useState<Flags>({});
  const [filter, setFilter] = useState<TermState | null>(null);
  const [listAll, setListAll] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const [partAt, setPartAt] = useState<number | null>(null);
  const [docIds, setDocIds] = useState<string[]>([]);
  const [docOf, setDocOf] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  /** ④ · ⑤ 처리 한 번에 하나(TP4003-05) — 계정 확인 전부터 잠근다 */
  const acting = useRef(false);
  const [reqOpen, setReqOpen] = useState(false);
  const [preview, setPreview] = useState<ReadonlyMap<string, StdAlignWizardChange> | null>(null);
  const [stale, setStale] = useState<Record<string, Stale>>({});
  const [done, setDone] = useState<Done | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** 저장한 분석 — undefined 읽는 중 · null 없음 */
  const [saved, setSaved] = useState<TermDraftSaved | null | undefined>(undefined);
  const [resume, setResume] = useState<TermDraftSaved | null>(null);

  const rows = useMemo(() => an?.data.rows ?? [], [an]);
  const incOf = (r: TermRow) => included(r, inc);
  const incRows = useMemo(() => rows.filter((r) => included(r, inc)), [rows, inc]);
  const pre = useMemo(() => handoffKeys(search.rows, areaId), [search.rows, areaId]);
  const preUsed = useRef(false);
  /** 늦게 온 응답이 지금 값을 보게 */
  const now = useRef({ an, apply, stale });
  now.current = { an, apply, stale };
  const editRef = useRef<Edit>(edit);
  const setEdit = (e: Edit) => {
    editRef.current = e;
    setEditState(e);
  };
  /** 서버가 마지막으로 받아들인 고침 — 실패하면 여기로 */
  const okEdit = useRef<Edit>(edit);
  /** 분석 때 본 값(WC-02) */
  const base = useRef<Map<string, Base>>(new Map());
  /** base를 읽은 작업본 순번 */
  const baseSeq = useRef<number | null>(null);

  const refresh = () => void Promise.all([qc.invalidateQueries({ queryKey: CATALOG_KEY }), qc.invalidateQueries({ queryKey: ME_QUERY_KEY })]);
  /** write = ⑤ 반영 길 — 잠김 · 권한 바뀜을 ‘지금은 반영할 수 없습니다’로 알린다 */
  const failed = (status: number, e: ClientError, what: string, write = false) => {
    if (status === 401) {
      const to = authRedirect(status, e, loc.pathname + loc.search);
      if (to) void nav(to.to, to.state ? { state: to.state } : {});
      return;
    }
    if (actorRefused({ status, error: e })) return; // 셸이 안내
    const sf = write ? stateFailure(status, e) : null;
    toast(sf ? sf.text.replace('적용할', '반영할').replace('. 선택은 그대로 두었습니다', '') : failureText(what, e), 'danger', sf ? [{ label: '새로고침', fn: refresh }] : undefined);
  };

  /* ---------- 단계 이동 ---------- */
  const focusHead = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const ctxShown = useRef(false);
  const go = (n: Step, focus = true) => {
    focusHead.current = focus;
    setPartAt(null);
    setStep(n);
    setMaxStep((m) => Math.max(m, n) as Step);
  };
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
    if (focusHead.current) document.getElementById(`h-p${step}`)?.focus({ preventScroll: true });
    focusHead.current = false;
    const tr = step === 2 && !ctxShown.current ? document.querySelector('#r-rows tr.thl') : null;
    if (tr) {
      ctxShown.current = true;
      tr.scrollIntoView?.({ block: 'center' });
    }
  }, [step]);

  /* ---------- 분석 ---------- */
  const seq = useRef(0);
  /** 서버가 준 마지막 결과(고른 것을 먼저 그린 화면을 되돌릴 때) */
  const lastData = useRef<TermAnalysis | null>(null);
  /** 마지막 요청의 응답만 준다(아니면 null) */
  const call = async (o: Pick<Analyzed, 'options' | 'entities' | 'all'>, chosen: Edit['chosen']) => {
    const n = ++seq.current;
    setAnState('run');
    const r = await runAnalysis(api, areaId, ver, { options: o.options, ...(o.all ? {} : { entities: o.entities }), ...(Object.keys(chosen).length ? { chosen } : {}) });
    if (n !== seq.current) return null;
    // 성공은 부른 쪽이 결과와 선택을 화면에 넣은 뒤 ‘ok’로 — 먼저 풀면 이전 선택으로 ⑤ 미리보기가 나간다
    if (!r.ok) setAnState('fail');
    return r;
  };
  /** 실패한 분석을 다시(BH — ‘다시 분석하지 못했습니다’ 띠) */
  const again = useRef<() => unknown>(() => {});
  /** 새로 분석 — 처음 · 조건을 바꿔 · 이어서. 행을 받았으면 부른 쪽이 선택을 넣고 setAnState('ok') */
  const analyze = async (f: WizForm, entities: string[], e: Edit): Promise<TermRow[] | null> => {
    if (!entities.length) {
      setAn(null);
      return [];
    }
    const o = { options: optionsOf(f, e.newWords), entities, all: entities.length === ents.length };
    setBusy(true);
    const run = call(o, e.chosen);
    const n = seq.current;
    const [r, l] = await Promise.all([run, listQ.refetch()]);
    setBusy(false);
    if (!r || n !== seq.current) return null; // 판정 목록을 기다리는 사이 다시 분석함
    if (!r.ok) {
      failed(r.status, r.error, '용어 자동분석');
      return null;
    }
    const L = l.data;
    const types = new Map((L?.items ?? []).map((x) => [itemKey(x), { t: x.t, len: x.len, scale: x.scale }]));
    baseSeq.current = r.data.srcSeq;
    base.current = baseOf(r.data.rows, sameModel(L, r.data.srcSeq) ? types : null);
    okEdit.current = e;
    lastData.current = r.data;
    setEdit(e);
    setPreview(null);
    setStale({});
    setDone(null);
    sync.renew();
    setAn(r.data.rows.length ? { ...o, data: r.data, types } : null);
    return r.data.rows;
  };
  /** 나누기 · 새 단어를 고쳐 다시 — check가 글을 주면 받아들이지 않는다. 받아들였으면 새 행 */
  const refine = async (e: Edit, check?: (rows: readonly TermRow[]) => string | null): Promise<readonly TermRow[] | null> => {
    const a = now.current.an;
    if (!a) return null;
    setEdit(e);
    again.current = () => refine(e, check);
    const options = { ...a.options, newWords: e.newWords };
    const r = await call({ ...a, options }, e.chosen);
    if (!r) return null;
    const no = r.ok ? check?.(r.data.rows) : null;
    if (!r.ok || no) {
      if (no) setAnState('ok');
      setEdit(okEdit.current);
      setAn((x) => (x ? { ...x, data: lastData.current ?? x.data } : x));
      if (no) toast(no, 'danger');
      else if (!r.ok) failed(r.status, r.error, '단어 구성 변경');
      return null;
    }
    okEdit.current = e;
    lastData.current = r.data;
    setPreview(null);
    setAn((x) => (x ? { ...x, options, data: r.data } : x));
    setAnState('ok');
    return r.data.rows;
  };
  const next = async () => {
    if (busy) return;
    if (step > 1) {
      if (step < 5) go((step + 1) as Step);
      return;
    }
    if (!entsReady || hidden) return;
    await start();
  };
  /** ① [분석] */
  const start = async () => {
    if (!sel.length) return toast('분석할 테이블을 하나 이상 고르세요', 'danger');
    setResume(null);
    again.current = start;
    const had = !!an;
    const got = await analyze(form, sel, { newWords: editRef.current.newWords, chosen: {} });
    if (!got) return;
    setAnState('ok');
    if (!got.length) return toast(form.range === 'todo' ? '선택한 테이블에 미준수 항목이 없습니다 — 대상 범위를 [전체]로 바꿔 다시 분석하세요' : '분석할 속성이 없습니다', 'info');
    // 표준 맞추기에서 넘긴 행만 포함 — 처음 한 번(A-3)
    const only = pre && !preUsed.current ? new Set(pre) : null;
    preUsed.current = true;
    setInc(only ? Object.fromEntries(got.filter((r) => !only.has(r.key)).map((r) => [r.key, false])) : {});
    setApply({});
    setFilter(null);
    setCurrent(null);
    if (had) toast('조건이 바뀌어 다시 분석했습니다 — 단어 구성 선택은 새로 계산됐습니다', 'info');
    go(2);
    setMaxStep(2);
  };
  const nextRef = useRef(next);
  nextRef.current = next;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || document.querySelector('.overlay.open')) return;
      e.preventDefault();
      void nextRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  /* ---------- 이어서 하기 ---------- */
  const [conflict, setConflict] = useState<Exclude<DraftNotice, 'gone'> | null>(null);
  const onNotice = useRef<(n: DraftNotice) => void>(() => {});
  onNotice.current = (n) => {
    setConflict(n === 'gone' ? null : n);
    if (n === 'gone') toast('다른 탭에서 저장한 분석을 지웠습니다 — 여기서 더 고쳐도 저장하지 않습니다. 이어 쓰려면 ① 대상 선택에서 다시 [분석]을 누르세요', 'info');
  };
  const syncRef = useRef<DraftSync | null>(null);
  if (!syncRef.current) {
    const epoch = identityEpochNow();
    const uid = me.id;
    syncRef.current = new DraftSync(api, areaId, uid, () => identityEpochNow() === epoch && qc.getQueryData<Me>(ME_QUERY_KEY)?.id === uid, (n) => onNotice.current(n));
  }
  const sync = syncRef.current;
  const lastSig = useRef('');
  useEffect(() => {
    if (hidden) return;
    let on = true;
    void sync.open().catch(() => null).then((s) => {
      if (on) setSaved(s);
    });
    return () => {
      on = false;
    };
  }, [sync, hidden]);
  const choose = async (mine: boolean) => {
    const rec = sync.recovering;
    const s = await (mine ? sync.keepMine() : sync.takeLatest()).catch(() => null);
    if (!s) {
      // 지워진 것 · 또 겹친 것은 따로 알린다
      if (sync.dirty()) toast(failureText(mine ? '분석 저장' : '저장한 분석 조회'), 'danger');
      else setConflict(null);
      return;
    }
    setConflict(null);
    // 지난번 임시 초안을 저장했으면 화면(서버본)도 그것으로 — 아니면 자동 저장이 되돌려 덮는다
    if (!mine || (rec && now.current.an)) void restore(s);
    else if (now.current.an) toast('이 탭의 분석으로 저장했습니다', 'success');
    else setResume(s);
  };
  // 다른 화면 · 다른 영역으로 갈 때 저장을 먼저 끝낸다
  const blocker = useBlocker(
    ({ currentLocation: a, nextLocation: b }) => sync.dirty() && !/^\/(login|error)/.test(b.pathname) && (a.pathname !== b.pathname || parseWizSearch(a.search).area !== parseWizSearch(b.search).area),
  );
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void Promise.race([sync.finish().catch(() => {}), new Promise((r) => setTimeout(r, LEAVE_MS))]).then(() => {
      sync.stash();
      if (blockerRef.current.state === 'blocked') blockerRef.current.proceed();
    });
  }, [blocker.state, sync]);
  const draft = useMemo(
    () => (an && !done && !busy ? draftOf({ step, maxStep, ver, options: an.options, entities: an.entities, rows, inc, chosen: edit.chosen, apply, requests, filter, listAll, current, docIds }) : null),
    [an, done, busy, step, maxStep, ver, rows, inc, edit.chosen, apply, requests, filter, listAll, current, docIds],
  );
  useEffect(() => {
    if (!draft) return;
    const sig = JSON.stringify(draft);
    if (sig !== lastSig.current) sync.set(draft);
    lastSig.current = sig;
    // 같은 내용으로 다시 그려져도 앞 타이머는 지워졌으니 다시 건다(보낼 것이 없으면 아무 일도 없다)
    const t = setTimeout(() => sync.flush(), SAVE_MS);
    return () => clearTimeout(t);
  }, [draft, sync]);
  useEffect(() => {
    const onHide = () => sync.leave();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      sync.stash();
      sync.flush();
    };
  }, [sync]);

  const at = (s: TermDraftSaved) => new Date(s.savedAt).toLocaleString('ko-KR');
  const restore = async (s: TermDraftSaved) => {
    const d = s.draft;
    setResume(null);
    again.current = () => restore(s);
    preUsed.current = true;
    const f = formFrom(d.options);
    setFormSet(f);
    const ids = ents.map((e) => e.id).filter((id) => d.entities.includes(id));
    setEntSet(ids);
    const newWords = d.options.newWords;
    if (d.ver !== ver) {
      setEdit({ newWords, chosen: {} });
      okEdit.current = editRef.current;
      go(1, false);
      toast(`작업 버전이 v${d.ver}에서 v${ver}로 바뀌어 입력 옵션과 새 단어만 되살렸습니다 — [분석]을 눌러 다시 분석하세요`, 'info');
      return;
    }
    const pickRows = <T,>(get: (x: TermDraft['rows'][string]) => T | undefined) => Object.fromEntries(Object.entries(d.rows).flatMap(([k, x]) => { const y = get(x); return y === undefined ? [] : [[k, y] as const]; })) as Record<string, T>;
    const got = await analyze(f, ids, { newWords, chosen: pickRows((x) => x.words) });
    if (!got) return;
    setAnState('ok'); // 아래 선택들과 한 번에 그려진다
    if (!got.length) {
      void sync.drop();
      go(1, false);
      toast('저장한 분석의 항목이 모두 정리돼 이어서 할 것이 없습니다 — 옵션은 되살렸습니다', 'info');
      return;
    }
    setInc(pickRows((x) => x.inc));
    setApply(pickRows((x) => x.apply));
    setRequests(d.requests);
    setFilter(d.filter);
    setListAll(d.listAll);
    setCurrent(d.current);
    setDocIds(d.docIds);
    const n = Math.max(2, d.step) as Step;
    setMaxStep(Math.max(n, d.maxStep) as Step);
    go(n, false);
    toast(`${at(s)}에 저장한 분석을 이어서 엽니다 — ${STEPS[n - 1]} 단계`, 'info');
  };
  // 처음 한 번 — 이어서 · 자동 분석(저장한 분석과 테이블 목록을 다 읽은 뒤)
  const started = useRef(false);
  useEffect(() => {
    if (started.current || saved === undefined || !entsReady || hidden) return;
    started.current = true;
    if (saved && search.resume && !pre) void restore(saved);
    else if (saved) setResume(saved);
    else if (search.auto) void nextRef.current();
  });

  /* ---------- ③ 단어 구성 ---------- */
  const cur = rows.find((r) => r.key === current) ?? null;
  const curRow = () => (listAll ? rows : incRows).find((r) => r.key === current) ?? (listAll ? rows : incRows)[0] ?? cur ?? rows[0] ?? null;
  const open3 = (key: string) => {
    setCurrent(key);
    const r = rows.find((x) => x.key === key)!;
    if (!incOf(r)) setListAll(true);
    go(3, false);
    focusSoon(`#l-items [data-li="${CSS.escape(key)}"]`);
  };
  const pickAlt = (r: TermRow, a: TermAlt) => {
    setPartAt(null);
    // 고른 것을 먼저 그리고, 상태는 서버 응답으로
    setAn((x) => (x ? { ...x, data: { ...x.data, rows: x.data.rows.map((y) => (y.key === r.key ? { ...y, alts: [a, ...altList(y).filter((z) => z !== a)] } : y)) } } : x));
    void refine({ ...editRef.current, chosen: { ...editRef.current.chosen, [r.key]: wordsOf(a) } });
  };
  const wordEdit = {
    at: partAt,
    setAt: setPartAt,
    swap: (i: number, w: string) => {
      const r = curRow();
      const a = r?.alts[0];
      if (!r || !a) return;
      const from = a.parts[i]!.w;
      void refine({ ...editRef.current, chosen: { ...editRef.current.chosen, [r.key]: editWords(a, i, w) } }, (got) => {
        const p = got.find((x) => x.key === r.key)?.alts[0]?.parts[i];
        return p?.w === w && p.kind !== 'unknown' ? null : `‘${w}’${josaR(w, '은/는').slice(w.length)} 사전·공통표준에 없는 단어입니다 — 미등록 조각이면 [새 단어로 지정]을 쓰세요`;
      }).then((got) => {
        const b = got?.find((x) => x.key === r.key)?.alts[0];
        if (!b) return;
        setPartAt(null);
        toast(`‘${from}’ → ‘${w}’로 바꿨습니다 · ${b.term} ${b.phys}`);
      });
    },
    setNew: (w: string, raw: string): boolean => {
      const pol = policy ?? defaultCheckPolicy();
      const chars = pol.fields.word.abbr.chars;
      const abbr = chars && !chars.includes('lower') ? raw.trim().toUpperCase() : raw.trim();
      const bad = !abbr
        ? '약어를 입력하세요'
        : (ruleProblems('word', 'abbr', abbr, pol).find((x) => x.lvl === 'block')?.msg ?? (/^[A-Za-z][A-Za-z0-9]{0,29}$/.test(abbr) ? null : '약어는 영문으로 시작하는 영문 · 숫자 30자까지입니다'));
      if (bad) {
        toast(bad, 'danger');
        return false;
      }
      const r = curRow();
      const a = r?.alts[0];
      const e = editRef.current;
      // 보고 있는 항목은 지금 나누기 그대로 — 새 단어가 생겨도 다른 대안으로 바뀌지 않게
      const chosen = r && a ? { ...e.chosen, [r.key]: wordsOf(a) } : e.chosen;
      void refine({ newWords: { ...e.newWords, [w]: abbr }, chosen }).then((got) => {
        if (!got) return;
        const n = got.filter((x) => x.alts[0]?.parts.some((p) => p.w === w && p.kind === 'new')).length;
        setPartAt(null);
        toast(`‘${w}’${josaR(w, '을/를').slice(w.length)} 새 단어(${abbr})로 지정했습니다 — 이 조각이 있는 ${n}개 항목에 반영 · ④에서 단어 신청 항목으로 나옵니다`);
      });
      return true;
    },
    unsetNew: (w: string) => {
      const e = editRef.current;
      void refine({ ...e, newWords: omit(e.newWords, w) }).then((got) => {
        if (!got) return;
        setPartAt(null);
        toast(`‘${w}’ 새 단어 지정을 취소했습니다`, 'info');
      });
    },
    suggest: (w: string) => an?.data.suggest[w] ?? '',
    search: async (q: string) => {
      const r = await api.call('dictionarySearchItems', { query: { q, kind: 'word', limit: 20 } });
      const mine = Object.entries(editRef.current.newWords).filter(([w]) => w.includes(q)).map(([name, abbr]) => ({ name, tip: `${abbr} · 새 단어` }));
      return [...mine, ...(r.ok ? r.data.items.filter((x) => x.status === 'active').map((x) => ({ name: x.name, tip: `${x.abbr} · ${x.src === 'common' ? '공통' : '기관'}` })) : [])];
    },
  };

  /* ---------- ④ 용어 등록 ---------- */
  const [basket, , updateBasket] = useBasket(me.id);
  const candQ = useQuery({
    queryKey: areaCandKey(me.id, areaId),
    enabled: step === 4,
    queryFn: ({ signal }) => areaCands(api, areaId, signal),
  });
  const items = useMemo((): RegItem[] => {
    if (!an || step !== 4) return [];
    return regList(incRows, {
      domains: an.data.domains,
      suggest: an.data.suggest,
      inBasket: (k, n) => basket.items.some((x) => x.kind === k && x.name === n && x.op === 'add'),
      cands: new Map((candQ.data?.items ?? []).map((c) => [c.name, CAND_STATE_NAME[c.state] ?? c.state])),
    });
  }, [an, step, incRows, basket, candQ.data]);
  const onReg = (x: RegItem) => !x.open && (requests[x.key] ?? x.on);
  const checkReg = (keys: string[], on: boolean) => setRequests((m) => ({ ...m, ...Object.fromEntries(keys.map((k) => [k, on])) }));
  const picked = items.filter(onReg);
  const reqable = picked.filter((x) => !x.unknown);
  const guard = () => {
    if (denyWhy) toast(denyWhy, roWhy ? 'danger' : 'info');
    return !denyWhy;
  };
  // BH-term-wizard-069: ④ · ⑤ 처리 전에 다른 탭에서 로그인 사용자가 바뀌었는지(같은 세션 쿠키) 묻는다 — 바뀌었으면 처리하지 않고 [새로고침]
  const sameUser = async (): Promise<boolean> => {
    const who = await api.call('authGetMe', {});
    if (who.ok && who.data.id !== me.id) {
      toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
      return false;
    }
    return true;
  };
  const ctxQ = search.e ? `&e=${enc(search.e)}${search.a ? `&a=${enc(search.a)}` : ''}` : '';
  const ret = enc(`/term-wizard?area=${enc(areaId)}&from=${search.from}&resume=1${ctxQ}`);
  const dictHref = link(`/dictionary?basket=1&ret=${ret}`);
  const candHref = link(`/candidates?ret=${ret}`);
  const toRow = (x: RegItem, key: string): BasketRow => ({
    key, kind: x.kind, op: 'add', name: x.name, abbr: x.abbr, from: `자동분석 · ${area.name}`,
    ...(x.kind === 'term' && x.dom !== '—' ? { dom: x.dom } : {}),
    ...(x.parts.length ? { parts: x.parts.map((p) => p.w) } : {}),
  });
  // TP4003-05: 계정 확인을 기다리는 사이 다시 누르면 처리가 두 번 시작되지 않게 — 확인 전에 잠그고, 확인이 실패하거나 계정이 바뀌어도 푼다
  const once = async (go: () => Promise<unknown>) => {
    if (acting.current) return;
    acting.current = true;
    try {
      if (await sameUser()) await go();
    } finally {
      acting.current = false;
    }
  };
  // TP4003-02: [바구니에 담기]도 다른 처리 버튼과 같은 계정 변경 확인 — 바뀌었으면 앞 계정의 바구니에 담지 않고 [새로고침] 알림만(목업 term-wizard.html toBasket)
  const toBasket = () => {
    if (!guard() || !reqable.length || busy) return;
    void once(async () => putBasket());
  };
  const putBasket = () => {
    let n = { added: 0, skipped: 0 };
    updateBasket((b) => {
      const r = addRows({ ...b, id: b.id ?? newRowKey() }, reqable.map((x) => toRow(x, newRowKey())));
      n = r;
      return r.basket;
    });
    checkReg(reqable.map((x) => x.key), false);
    toast(`바구니에 ${n.added}건 담았습니다${n.skipped ? ` · 이미 있던 ${n.skipped}건 제외` : ''} — 분석은 저장돼 있어 돌아오면 이어서 합니다`, 'success', [{ label: '바구니 보기', fn: () => void nav(dictHref) }]);
  };
  const toCands = async () => {
    if (!guard() || !picked.length || busy) return;
    await once(() => regCands());
  };
  const regCands = async () => {
    const list = picked.map((x): CandRegisterItem => ({
      kind: x.kind === 'word' ? 'word' : 'term', name: x.name, ...(x.abbr ? { abbr: x.abbr } : {}),
      places: x.at.map((r) => ({ areaId, ver, entId: r.entityId, entName: r.entityName, attrId: r.kind === 'attr' ? r.itemId : null, attrName: r.kind === 'attr' ? r.name : null })),
    }));
    setBusy(true);
    const job = candRegistration(api, list);
    const run = async () => {
      const r = await job.run();
      setBusy(false);
      void qc.invalidateQueries({ queryKey: CAND_KEY });
      if (r.failed) {
        if (r.failed.status === 401) failed(401, r.failed.error, '후보를 등록');
        else if (!actorRefused(r.failed)) toast(registerFailText(r), 'danger', [{ label: '다시 시도', fn: () => void run() }]);
        return;
      }
      checkReg(picked.map((x) => x.key), false);
      toast(`후보 큐에 ${list.length}건(발생 위치 ${list.reduce((n, x) => n + x.places!.length, 0)}곳)을 등록했습니다 — DA가 검토합니다 · 분석은 저장돼 있어 돌아오면 이어서 합니다`, 'success', [{ label: '후보 큐 보기', fn: () => void nav(candHref) }]);
    };
    await run();
  };
  const idem = useIdempotency();
  const reqRows = orderRows(reqable.map((x, i) => toRow(x, `w${i + 1}`)));
  const submit = async (why: string) => {
    if (!guard() || busy) return;
    if (!canRequest) return toast('사전 신청 권한이 없습니다 — [후보 큐로]를 쓰세요', 'danger');
    await once(() => submitNow(why));
  };
  const submitNow = async (why: string) => {
    const s0 = seq.current;
    const R = reqRows;
    const keys = reqable.map((x) => x.key);
    const nameOf = (k: string) => R.find((x) => x.key === k)?.name;
    setBusy(true);
    const stop = (text: string, withBasket = false) => {
      setBusy(false);
      setReqOpen(false);
      toast(text, 'danger', withBasket ? [{ label: '바구니에 담기', fn: toBasket }] : undefined);
    };
    const chk = await api.call('dictionaryCheckItems', { body: checkBody(R) });
    const res = chk.ok ? readCheckResult(chk.data) : null;
    const bad = (res?.results ?? []).flatMap((x) => { const p = x.problems.find((y) => y.lvl === 'block'); const n = x.key && nameOf(x.key); return p && n ? [`${n}: ${p.msg}`] : []; });
    // 검사하지 못했으면 신청하지 않는다(F-1219) — 창과 사유는 그대로 두어 다시 누를 수 있게
    if (!chk.ok || !res || (res.blocking && !bad.length)) {
      setBusy(false);
      if (chk.ok) return toast(CHECK_READ_FAIL, 'danger');
      if (chk.status === 401 || actorRefused(chk)) return failed(chk.status, chk.error, '신청');
      return toast(failureSentence(CHECK_FAIL_HEAD, chk.error), 'danger');
    }
    if (bad.length) return stop(`검사에서 ${bad.length}건이 막힙니다 — ${bad.join(' · ')}. 바구니에 담아 고친 뒤 올리세요`, true);
    if (s0 !== seq.current) return stop('그사이 다시 분석해 신청을 멈췄습니다 — 목록을 확인하고 다시 신청하세요');
    const body = { ...requestBody(R, why, '', `auto:${areaId}:v${ver}:${hash(R.map((x) => `${x.kind}:${x.name}`).join(','))}`), title: `용어 자동분석 신청 ${R.length}건 (${area.name})`, area: areaId };
    const r = await api.call('approvalsCreate', { body, headers: { 'Idempotency-Key': idem.key(bodySig(body)) } });
    idem.settle(r);
    if (!r.ok) {
      const f = submitFailure(r.status, r.error, R);
      if (r.status === 409 && r.error.code === 'CONFLICT_DUPLICATE' && !f.quiet) {
        const names = Object.keys(f.marks).flatMap((k) => nameOf(k) ?? []);
        return stop(`이미 진행 중인 신청과 겹칩니다 — ${(names.length ? names : R.map((x) => x.name)).join(', ')}. 그 항목은 선택에서 빼고 다시 신청하세요`);
      }
      if (f.retry) {
        // 결과를 모름 — 창을 두고 같은 본문 · 같은 키로 다시
        setBusy(false);
        return toast(f.text, 'danger');
      }
      if (f.auth) return failed(r.status, r.error, '신청');
      if (f.quiet) return setBusy(false);
      return stop(f.text);
    }
    const id = r.data.id;
    setBusy(false);
    setReqOpen(false);
    setDocIds((x) => [...x.filter((y) => y !== id), id]);
    setDocOf((m) => ({ ...m, ...Object.fromEntries(R.filter((x) => x.kind !== 'word').map((x) => [x.name, id])) }));
    checkReg(keys, false);
    setNote(`용어 신청 ${id}(${R.length}건)을 만들었습니다 — ⑤에서 모델에 반영하면 ‘남은 용어’가 끝납니다`);
    toast(`결재 문서를 만들었습니다 — ${id} (${R.length}건) · ⑤에서 이 용어를 쓰는 항목은 ‘신청 중’으로 반영됩니다`, 'success', [{ label: '결재함에서 보기', fn: () => void nav(link(`/approvals?doc=${enc(id)}`)) }]);
    void qc.invalidateQueries({ queryKey: STD_KEY });
    await refine(editRef.current);
  };

  /* ---------- ⑤ 모델 반영 ---------- */
  const picks = useMemo(() => termPicks(incRows, docOf), [incRows, docOf]);
  const live = useMemo(() => (an && step === 5 ? applyRows(incRows, picks, preview, an.types) : []), [an, step, incRows, picks, preview]);
  const rowsOf = (c: ReadonlyMap<string, StdAlignWizardChange>) => (an ? applyRows(incRows, picks, c, an.types) : []);
  const onApply = (x: ApplyRow) => (done ? done.on.has(x.key) : !x.skip && !stale[x.key]?.gone && (apply[x.key] ?? x.on));
  const pvSeq = useRef(0);
  const [pvBusy, setPvBusy] = useState(false);
  /** 지금 작업본으로 다시 계산 — 분석한 뒤 바뀐 대상은 빼 둔다(fresh = 새로 찾은 수). 실패 · 늦은 응답이면 null */
  const check = async (): Promise<{ basis: WizardPreview['basis'] | null; changes: ReadonlyMap<string, StdAlignWizardChange>; fresh: number; apply: Flags; stale: Record<string, Stale> } | null> => {
    const n = ++pvSeq.current;
    const s0 = seq.current;
    setPvBusy(true);
    // 분석할 때 목록이 아직 만드는 중이어서 타입을 모르면 한 번 더 읽는다
    const blind = picks.some((p) => base.current.get(p.key)?.typed === false);
    const [r, l] = await Promise.all([picks.length ? previewWizard(api, areaId, ver, picks.map((p) => p.pick)) : null, blind ? listQ.refetch() : null]);
    if (n !== pvSeq.current) return null;
    setPvBusy(false);
    if (s0 !== seq.current) return null; // 그사이 다시 분석함 — 끝나면 새 결과로
    if (r && !r.ok) {
      failed(r.status, r.error, '모델 반영 미리보기', true);
      return null;
    }
    if (l && sameModel(l.data, baseSeq.current)) {
      const types = new Map(l.data!.items.map((x) => [itemKey(x), x]));
      for (const row of rows) {
        const b = base.current.get(row.key);
        const x = types.get(itemKey(row));
        if (b && !b.typed && x) base.current.set(row.key, { ...b, typed: true, values: { ...b.values, t: x.t, len: x.len, scale: x.scale } });
      }
    }
    const changes = new Map((r?.ok ? r.data.changes : []).map((c) => [itemKey(c), c]));
    const ap = { ...now.current.apply };
    const st: Record<string, Stale> = {};
    let fresh = 0;
    for (const p of picks) {
      const c = changes.get(itemKey(p.pick));
      const b = base.current.get(p.key);
      if (!c) continue;
      // 분석 때 값이 없는 행은 비교할 수 없으니 확인하게 한다
      const s: Stale | null = b ? staleOf(b, c) : { gone: c.skip === 'gone', fields: [], sig: 'nobase' };
      const old = now.current.stale[p.key];
      if (!s) {
        base.current.set(p.key, learnBase(b!, c));
        continue;
      }
      if (!old && !(ap[p.key] ?? p.on)) continue;
      st[p.key] = s;
      if (old?.sig === s.sig) continue;
      ap[p.key] = false;
      fresh++;
    }
    setPreview(changes);
    setStale(st);
    if (fresh) setApply(ap);
    return { basis: r?.ok ? r.data.basis : null, changes, fresh, apply: ap, stale: st };
  };
  const checkRef = useRef(check);
  checkRef.current = check;
  useEffect(() => {
    if (step === 5 && anState === 'ok' && !readOnly && !done) void checkRef.current();
    // ⑤에 들어갈 때 · 다시 분석이 끝났을 때 — 포함 · 나누기는 앞 단계에서만 바뀐다
  }, [step, anState, an]);

  const freshText = (n: number) => `반영하기 직전에 다시 보니 분석한 뒤에 바뀐 대상 ${n}건이 있습니다 — 빼 두었으니 ‘그사이 바뀜’ 행을 확인하고 다시 [모델에 반영]을 누르세요`;
  /** 결과를 모르는 반영 — 다음에 같은 본문 · 같은 키로 */
  const unclear = useRef<{ body: WizardApply; rows: ApplyRow[]; key: string; epoch: number; all: ApplyRow[]; conf: number } | null>(null);
  const applyNow = async () => {
    if (!guard() || busy) return;
    await once(() => applyLocked());
  };
  const applyLocked = async () => {
    setBusy(true);
    try {
      await applyOnce();
    } finally {
      setBusy(false);
    }
  };
  const applyOnce = async () => {
    const s0 = seq.current;
    let job = unclear.current?.epoch === identityEpochNow() ? unclear.current : null;
    if (!job) {
      // 누르는 순간의 잠금 · 작업 버전
      const a = await api.call('areasGet', { path: { areaId } });
      if (a.ok && (a.data.version.state !== 'edit' || a.data.version.ver !== ver)) {
        const w = a.data.version;
        const vs = await api.call('modelVersionsList', { path: { areaId } });
        const docId = (vs.ok && vs.data.items.find((x) => x.ver === w.ver)?.docId) || a.data.reviewDocId || null;
        const t = lockText({ docId, step: a.data.reviewStep, state: w.state, ver: w.ver }, ver) ?? '';
        toast(t.replace('적용할', '반영할').replace('. 선택은 그대로 두었습니다', ''), 'danger', [{ label: '새로고침', fn: refresh }]);
        return;
      }
      if (s0 !== seq.current) return;
      const k = await check();
      if (!k || s0 !== seq.current) return;
      if (k.fresh) {
        toast(freshText(k.fresh), 'info');
        focusSoon('#m-rev');
        return;
      }
      const all = rowsOf(k.changes);
      const on = all.filter((x) => x.change && !x.skip && !k.stale[x.key]?.gone && (k.apply[x.key] ?? x.on));
      if (!on.length || !k.basis) {
        toast('반영할 행이 없습니다 — 확인한 행을 체크하거나 ① 대상 선택에서 다시 분석하세요', 'info');
        return;
      }
      if (on.length > MAX_PICKS) {
        toast(`한 번에 반영할 수 있는 행은 ${MAX_PICKS.toLocaleString('ko-KR')}건까지입니다 — 지금 ${on.length.toLocaleString('ko-KR')}건을 골랐습니다. 나눠서 반영하세요`, 'danger');
        return;
      }
      job = { body: { basis: k.basis, picks: on.map((x) => ({ ...x.pick, was: x.change!.was })) }, rows: on, all, key: newIdemKey(), epoch: identityEpochNow(), conf: on.filter((x) => k.stale[x.key]).length };
    }
    unclear.current = job;
    const r = await applyWizard(api, areaId, ver, job.body, job.key);
    if (idemOutcome(r) === 'done') unclear.current = null;
    if (!r.ok) {
      if (r.status === 409 && r.error.code === 'ALIGN_BASIS_CHANGED') {
        await check();
        toast('그사이 사전 · 검수 기준이 바뀌어 다시 계산했습니다 — 확인하고 다시 [모델에 반영]을 누르세요', 'info');
        return;
      }
      failed(r.status, r.error, '모델에 반영', true);
      return;
    }
    finish(r.data, job);
  };
  const finish = (res: StdAlignResult, job: NonNullable<typeof unclear.current>) => {
    const back = new Map(res.review.map((x) => [itemKey(x), x]));
    const st = { ...now.current.stale };
    for (const x of job.rows) {
      const b = back.get(itemKey(x.pick));
      if (!b) continue;
      const fields = Object.entries(b.fields ?? {});
      const was = Object.fromEntries(fields.map(([f, c]) => [f, c!.before]));
      const nowV = Object.fromEntries(fields.map(([f, c]) => [f, c!.after]));
      st[x.key] = staleOf({ values: was, st: x.row.st, typed: true }, { ...x.change!, was: nowV, ...(b.why === 'gone' ? { skip: 'gone' } : {}) }) ?? { gone: b.why === 'gone', fields: [], sig: 'server' };
    }
    const keys = new Set(job.rows.filter((x) => back.has(itemKey(x.pick))).map((x) => x.key));
    setStale(st);
    setApply((m) => ({ ...m, ...Object.fromEntries([...keys].map((k) => [k, false])) }));
    if (!res.applied) {
      if (keys.size) {
        toast(freshText(keys.size), 'info');
        focusSoon('#m-rev');
      } else {
        toast('모델에 반영된 것이 없습니다 — 지금 모델로 다시 계산했습니다. 확인하고 다시 [모델에 반영]을 누르세요', 'info');
        void checkRef.current();
      }
      return;
    }
    const on = job.rows.filter((x) => !keys.has(x.key));
    const n = (k: ApplyRow['res']) => on.filter((x) => x.res === k).length;
    const ids = new Set(on.map((x) => x.key));
    const kept = job.all.filter((x) => st[x.key] && !ids.has(x.key)).length;
    setDone({ rows: job.all, on: ids, applied: res.applied, std: n('ok'), name: n('name'), req: n('req'), na: n('na'), skip: job.all.length - on.length - kept, kept, conf: job.conf });
    void sync.drop();
    void qc.invalidateQueries({ queryKey: STD_KEY });
    counts.current = res.counts;
    const cp = res.checkpointId;
    const cps = checkpointPort();
    const seqTo = res.seqTo;
    const undo =
      cp && cps && seqTo !== null
        ? [{ label: UNDO_LABEL, fn: () => void undoStdApply(cps, { area: areaId, ver, checkpointId: cp, baseSeq: seqTo, me: me.id }).then((u) => u.text && toast(u.text.replace('표준 맞추기', '용어 자동분석'), u.ok ? 'success' : u.type)) }]
        : undefined;
    toast(`용어 자동분석 — 반영 ${res.applied}건 · 재검토로 남김 ${kept}건${job.conf ? `(바뀐 대상 중 확인해 반영 ${job.conf}건)` : ''}${cp ? ' · 반영 직전 시점을 작업본 기록에 남겼습니다' : ''}`, kept ? 'info' : 'success', undo);
    const doc = docIds.at(-1);
    setNote(`모델에 반영했습니다 — ${res.applied}건${doc ? ` · 신청 ${doc}` : ''}. 띠는 반영 뒤 기준입니다`);
    focusSoon('#m-view');
  };
  /** 반영한 뒤의 판정 수 — 모델 화면의 ‘남은 할 일’ 안내로 넘긴다 */
  const counts = useRef<StdAlignResult['counts'] | null>(null);

  /* ---------- 그리기 ---------- */
  const focusE = search.e || (search.ents.length === 1 ? search.ents[0]! : '');
  const backUrl = link(`/model?area=${enc(areaId)}${focusE ? `&focus=${enc(focusE)}` : ''}`);
  // 반영은 서버가 바로 하므로 모델을 거치지 않고 표준 맞추기(할 일)로
  const stdUrl = link(`/standardize?area=${enc(areaId)}&f=todo${ctxQ}`);
  const ctxEnt = search.e ? ents.find((e) => e.id === search.e) : undefined;
  const ctxAttr = search.a ? (listQ.data?.items.find((r) => r.entityId === search.e && r.kind === 'attr' && (r.itemId === search.a || r.name === search.a))?.name ?? '') : '';
  const isCtx = (r: TermRow) => !!ctxEnt && r.entityId === search.e && (search.a ? r.kind === 'attr' && (r.itemId === search.a || r.name === search.a) : r.kind === 'entity');
  const [bandOff, setBandOff] = useState(false);
  const head = listQ.data?.head;
  const band =
    head && head.state !== 'building' && head.state !== 'failed' && !hidden && bandShown(v, area.off, bandOff || bandClosed(me.id, areaId))
      ? bandSteps({ area: areaId, state: v.state, counts: head.counts, ents: ents.length, attrs: ents.reduce((n, e) => n + e.attrs, 0), noRole: !canEdit, noSubmit: !canEdit || !canUser(ctx, actor, 'model.submit', target), noPrimary: true })
      : null;
  const areasQ = useAreas(system.code);
  const areas = (areasQ.data ?? [area]).filter((a) => !a.off || a.id === areaId);
  const shown = done?.rows ?? live;
  const sum = done ? { on: done.on.size, ok: done.std, req: done.req, name: done.name, na: done.na, skip: done.skip, kept: done.kept } : modelSum(live, onApply, (x) => !!stale[x.key]);
  const nInc = incRows.length;
  const rs = resume?.draft;
  const c = counts.current;

  return (
    <div className="page tw-page" id="content">
      <div className="page-header">
        <nav className="crumbs" aria-label="경로">
          <Link id="crumb-sys" to={link(`/system?system=${enc(system.code)}`)}>
            {system.name}
          </Link>
          <span className="sl" aria-hidden="true">
            /
          </span>
          <Link id="back" to={backUrl}>
            <span id="crumb-area">{`${area.name} · v${ver}`}</span>
          </Link>
          <span className="sl" aria-hidden="true">
            /
          </span>
        </nav>
        <h1>용어 자동분석</h1>
        <span className="badge" id="scope">
          {`테이블 ${ents.length}개 · 속성 ${ents.reduce((n, e) => n + e.attrs, 0)}개`}
        </span>
        <div className="actions">
          <span className="caption muted" title="모델 → 용어 → 모델">
            미등록 단어 · 용어를 한 번에 만드는 마법사
          </span>
          <Link className="btn sm" id="to-std" to={stdUrl}>
            {search.from === 'standardize' ? '표준 맞추기로 돌아가기' : '표준 맞추기 열기'}
          </Link>
        </div>
      </div>
      {band && (
        <div id="flow-slot">
          <FlowBand
            steps={wizBandSteps(band, areaId)}
            cur={band.cur}
            why={band.why}
            noRole={!canEdit}
            onClose={() => {
              closeBand(me.id, areaId);
              setBandOff(true);
              focusSoon('#steps [aria-current]');
            }}
            onDim={(w) => toast(w, 'info')}
            onSame={(_f, href) => void nav(link(href))}
          />
          {note && (
            <div className="pad u-pb-0">
              <div className="banner success" role="status">
                <Icon name="check" />
                <div className="grow">{note}</div>
                <Link className="btn sm" to={backUrl}>
                  모델에서 보기
                </Link>
              </div>
            </div>
          )}
        </div>
      )}
      {hidden ? (
        <div className="pad u-pb-0" id="ro-band">
          <div className="banner warning">
            <Icon name="info" />
            <div className="grow">
              <b>{verTopic(ver)} 결재 중</b>이라 신청자와 결재 담당자만 볼 수 있습니다. 용어 자동분석은 작업 중인 버전을 다루므로 보여 줄 내용이 없습니다.
            </div>
            <Link className="btn sm" to={link(`/model?area=${enc(areaId)}`)}>
              모델로
            </Link>
          </div>
        </div>
      ) : (
        roWhy && (
          <div className="pad u-pb-0" id="ro-band">
            <div className="banner info">
              <Icon name="info" />
              <div className="grow">
                <b>분석만 가능</b> — {roWhy}. ①~③(분석·단어 구성)은 볼 수 있고 ④ 용어 등록·⑤ 모델 반영은 막혀 있습니다.
                {!canEdit && hasRole && (
                  <>
                    {' '}
                    <Link to={link(`/mypage?req=sys&sys=${enc(system.name)}`)}>담당 시스템 추가 요청</Link>
                  </>
                )}
              </div>
              <Link className="btn sm" to={backUrl}>
                모델로
              </Link>
            </div>
          </div>
        )
      )}
      {(listQ.isError || versQ.isError) && (
        <div className="pad u-pb-0">
          <div className="banner danger" role="alert">
            <div className="grow">{failureText('테이블 목록 조회')}</div>
            <button type="button" className="btn sm" onClick={() => void (versQ.isError ? versQ.refetch() : listQ.refetch())}>
              다시 시도
            </button>
          </div>
        </div>
      )}
      {conflict && !done && (
        <div className="pad u-pb-0" id="draft-conflict">
          <div className="banner warning" role="alert">
            <Icon name="info" />
            <div className="grow">
              <b>{conflict === 'unsaved' ? '저장하지 못한 분석이 이 탭에 남아 있습니다' : '다른 탭에서 이 분석을 먼저 저장했습니다'}</b> — 고르기 전까지 여기서 고친 것은 저장하지 않습니다.
            </div>
            <button type="button" className="btn sm" disabled={busy || !entsReady} onClick={() => void choose(false)}>
              최신 분석 불러오기
            </button>
            <button type="button" className="btn sm ghost" disabled={busy || !entsReady} onClick={() => void choose(true)}>
              이 탭 것으로 저장
            </button>
          </div>
        </div>
      )}
      {anState === 'fail' && an && (
        <div className="pad u-pb-0" id="re-failed">
          <div className="banner danger" role="alert">
            <div className="grow">다시 분석하지 못했습니다 — 최신 결과가 아니어서 ④ 용어 등록 · ⑤ 모델 반영을 막아 두었습니다.</div>
            <button type="button" className="btn sm" disabled={busy} onClick={() => void again.current()}>
              다시 분석
            </button>
          </div>
        </div>
      )}
      {resume && rs && (
        <div className="pad u-pb-0" id="resume">
          <div className="banner info" role="status">
            <Icon name="info" />
            <div className="grow" id="resume-t">
              {pre ? (
                <>
                  <b>표준 맞추기에서 새로 넘긴 {pre.length}건이 있습니다.</b> {at(resume)}에 저장한 분석도 있습니다 — 어느 쪽으로 할까요?
                </>
              ) : (
                <>
                  <b>분석을 이어서 할까요?</b>{' '}
                  {`${at(resume)}에 저장한 분석이 있습니다 — ${STEPS[rs.step - 1]} 단계 · 포함 ${Object.values(rs.rows).filter((x) => x.inc).length}건${Object.keys(rs.options.newWords).length ? ` · 새 단어 ${Object.keys(rs.options.newWords).length}개` : ''}`}
                  {rs.ver !== ver && <span className="faint">{` (v${rs.ver} 기준 — 지금은 v${ver}이라 옵션만 되살립니다)`}</span>}
                </>
              )}
            </div>
            <button type="button" className="btn sm" id="resume-go" onClick={() => void restore(resume)}>
              {pre ? '하던 분석 이어서' : '이어서'}
            </button>
            <button
              type="button"
              className="btn sm ghost"
              id="resume-new"
              onClick={() => {
                setResume(null);
                setConflict(null);
                void sync.drop(true).then((r) => {
                  if (r === 'kept') toast('다른 탭에서 저장한 분석이 있어 지우지 않았습니다 — 여기서 새로 분석하면 어느 것을 남길지 고를 수 있습니다', 'info');
                  else if (r === 'failed') toast(failureText('저장한 분석 삭제'), 'danger');
                  else if (!pre) toast('저장한 분석을 지웠습니다 — 대상을 고르고 [분석]을 누르세요', 'info');
                });
                if (pre) return void next();
                focusSoon('#h-p1');
              }}
            >
              {pre ? `새로 넘긴 ${pre.length}건으로 다시 분석` : '새로 분석'}
            </button>
          </div>
        </div>
      )}
      {(ctxEnt || (pre && !search.e)) && (
        <div className="pad u-pb-0" id="ctx">
          <div className="banner info">
            <Icon name="info" />
            <div className="grow" id="ctx-t">
              {ctxEnt ? (
                <>
                  모델의 <b>{`${ctxEnt.name}${ctxAttr ? `.${ctxAttr}` : ''}`}</b>에서 왔습니다 — ② 분석 결과에서 이 행을 표시합니다.
                </>
              ) : (
                <>
                  <b>표준 맞추기에서 넘겨받은 사전에 없는 단어 · 용어 {pre!.length}건</b>(엔터티 {search.ents.length}개) — ② 분석 결과에서 이 행들만 포함해 둡니다.
                </>
              )}
            </div>
            {ctxEnt && (
              <Link className="btn sm ghost" id="ctx-back" to={backUrl}>
                모델에서 보기
              </Link>
            )}
          </div>
        </div>
      )}
      <div className="toolbar">
        <ol className="steps tw-steps" id="steps" aria-label="자동분석 단계">
          {STEPS.map((s, i) => {
            const n = (i + 1) as Step;
            return (
              <li key={s}>
                {i > 0 && <span className="step-sep" aria-hidden="true" />}
                <button type="button" className={`step${n === step ? ' cur' : n <= maxStep ? ' done' : ''}`} data-go={n} disabled={n > maxStep || (n > 1 && !an)} aria-current={n === step ? 'step' : undefined} onClick={() => n !== step && go(n)}>
                  <span className="n">{n}</span>
                  {s}
                </button>
              </li>
            );
          })}
        </ol>
        <span className="grow" />
        <span className="caption muted">
          <span className="mono">Ctrl+Enter</span> 다음 단계 · 표에서 <span className="mono">↑↓</span> 이동 · <span className="mono">Enter</span> 단어 구성
        </span>
      </div>
      <div className="page-body">
        <div className="main">
          <div className="scroll" id="sc" ref={scroller}>
            {step === 1 && (
              <TargetPane
                areas={areas}
                areaId={areaId}
                onArea={(id) => void nav(link(`/term-wizard?area=${enc(id)}${new URLSearchParams(loc.search).has('from') ? `&from=${search.from}` : ''}`))}
                ents={ents}
                loading={!entsReady || head?.state === 'building'}
                sel={new Set(sel)}
                onSel={setEntSet}
                form={form}
                onForm={(f) => setFormSet((x) => ({ ...x, ...f }))}
              />
            )}
            {step === 2 && an && (
              <ResultPane rows={rows} basis={an.options.basis} domains={an.data.domains} filter={filter} onFilter={setFilter} inc={incOf} onInc={(keys, on) => setInc((m) => ({ ...m, ...Object.fromEntries(keys.map((k) => [k, on])) }))} onOpen={open3} isCtx={isCtx} />
            )}
            {step === 3 && an && (
              <WordsPane
                rows={rows}
                inc={incOf}
                onInc={(keys, on) => setInc((m) => ({ ...m, ...Object.fromEntries(keys.map((k) => [k, on])) }))}
                listAll={listAll}
                onListAll={setListAll}
                current={current}
                onCurrent={(k) => {
                  setCurrent(k);
                  setPartAt(null);
                }}
                options={an.options}
                domains={an.data.domains}
                types={an.types}
                onPick={pickAlt}
                edit={wordEdit}
              />
            )}
            {step === 4 && an && (
              <RegisterPane rows={incRows} items={items} on={onReg} onCheck={checkReg} deny={deny} busy={busy} onBasket={toBasket} onCand={() => void toCands()} onReq={() => guard() && reqable.length > 0 && setReqOpen(true)} dictHref={dictHref} candHref={candHref} />
            )}
            {step === 5 && an && (
              <ApplyPane rows={shown} sum={sum} stale={stale} on={onApply} onCheck={(keys, on) => setApply((m) => ({ ...m, ...Object.fromEntries(keys.map((k) => [k, on])) }))} deny={deny} loading={pvBusy && !preview} busy={busy} done={!!done} onGo={() => void applyNow()}>
                {done && (
                  <div className="tw-done" role="status">
                    <div className="flex u-mb-8">
                      <Icon name="check" />
                      <b>모델에 반영했습니다</b>
                    </div>
                    <div className="mline">
                      {done.applied === done.on.size ? (
                        <>
                          <span>
                            <b>{done.std + done.name}</b>
                            {`반영(표준 ${done.std} · 이름만 ${done.name})`}
                          </span>
                          <span>
                            <b>{done.req}</b>신청 중
                          </span>
                          <span>
                            <b>{done.na}</b>비대상 제외
                          </span>
                        </>
                      ) : (
                        // 서버가 요청과 다르게 적용함 — 어느 행인지는 오지 않으니 수만
                        <span>
                          <b>{done.applied}</b>
                          {`반영(요청 ${done.on.size}건)`}
                        </span>
                      )}
                      <span>
                        <b>{done.skip}</b>선택 안 함
                      </span>
                      {(done.kept > 0 || done.conf > 0) && (
                        <span>
                          <b>{done.kept}</b>재검토로 남김(그사이 바뀜)
                        </span>
                      )}
                    </div>
                    <div className="caption muted u-mb-12">
                      {`작업 버전 v${ver}에 한 번에 반영했습니다. 토스트의 [실행 취소]나 작업본 기록에서 되돌릴 수 있습니다.${docIds.length ? ` 용어 신청 ${docIds.at(-1)}는 되돌려도 남습니다(결재함에서 회수).` : ''}`}
                    </div>
                    <div className="u-flex u-gap-8 u-wrap">
                      <Link className="btn primary" id="m-view" to={backUrl} state={c ? { stdApplied: { area: areaId, todo: c.todo, have: c.okapply, unreg: c.unreg, rule: c.rule, req: c.req } } : undefined}>
                        모델에서 보기
                      </Link>
                      <Link className="btn" id="m-check" to={link(`/model?area=${enc(areaId)}&check=1`)}>
                        모델 검증 열기
                      </Link>
                      <Link className="btn ghost" id="m-std" to={link(`/standardize?area=${enc(areaId)}&f=todo`)}>
                        표준 맞추기로 돌아가기
                      </Link>
                    </div>
                  </div>
                )}
              </ApplyPane>
            )}
          </div>
          <div className="rp-foot u-bg">
            <span className="caption muted" id="foot-note">
              {step === 1 || !an ? `테이블 ${sel.length}개 선택 · [분석]을 누르면 결과를 계산합니다` : `분석 ${rows.length}건 · 포함 ${nInc}건 · ${an.options.basis === 'physical' ? '물리명' : '논리명'} 기준`}
            </span>
            <span className="grow" />
            <button type="button" className="btn" id="prev" disabled={step === 1} onClick={() => go((step - 1) as Step)}>
              이전
            </button>
            {step < 5 && (
              <button type="button" className={`btn primary${busy && step === 1 ? ' loading' : ''}`} id="next" disabled={step === 1 && (!entsReady || hidden || busy)} onClick={() => void next()}>
                {step === 1 ? '분석' : '다음'}
              </button>
            )}
          </div>
        </div>
      </div>
      {reqOpen && (
        <RequestDialog
          items={reqRows.map((x) => ({ kind: x.kind === 'word' ? '단어' : x.kind === 'term' ? '용어' : '엔터티 용어', name: x.name }))}
          hasUnknown={picked.some((x) => x.unknown)}
          busy={busy}
          onClose={() => setReqOpen(false)}
          onGo={(why) => void submit(why)}
        />
      )}
    </div>
  );
}
