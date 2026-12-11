/**
 * 확정 신청 컨트롤러 — 꽂는 자리(host)에서 603 부품 넷이 같이 쓰는 상태 하나.
 * 버전 목록(modelVersionsList) · 사본 열람 판정(useSnapView) · 검토 중 문서(내 신청 · 회수 rev) · 권한(canUser) · 검증 항목(포트 → 서버 422가 있으면 그것) · 열린 패널.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient, ApprovalDetail, Me } from '@neodb/api-client';
import { checkPolicyOf, modelInputRulesOf, type CheckPolicy, type ModelCheckItem, type ModelInputRules } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import type { Access } from '../../session/access';
import { holdReason, submitAccess, type SnapView } from './confirmRules';
import { useRulePolicy } from '../rules/policyPort';
import { codeRefsOf, loadCodeLookup, useCodeLookup, type CodeLookupState } from '../model/code/codeLookup';
import { DEFAULT_POLICY, checkCounts, modelCheck, type ModelCheckPort } from './modelCheckPort';
import { listVersions, type ModelVersionList, type ModelVersionSummary } from './modelVersionsPort';
import type { ConfirmPanelName, ModelConfirmHost } from './types';
import { useSnapView } from './useSnapView';
import { JUDGE_IDLE_MS, JUDGE_WAIT, fetchJudge, judgeBehind, judgeMapOf, judgeStateOf, overlayDoc, type JudgeList, type JudgeState } from './stdJudgePort';
import { fixPkNn, pkNnOff } from './checkWrites';
import { listAfterHidden, reviewDocKeyPrefix, useHiddenAt, versionsKey } from './hiddenGate';

export { versionsKey };

export interface ConfirmCtl {
  host: ModelConfirmHost;
  me: Me;
  access: Access;
  versions: ModelVersionList | null;
  /** 지금(가장 높은) 버전 */
  cur: ModelVersionSummary | null;
  view: SnapView;
  /** 검토 중 문서 — 내 신청 판정 · 회수 If-Match */
  reviewDoc: ApprovalDetail | null;
  /** 시스템 설정 ‘모델 확정 최종 승인’ — 모르면 null */
  finalModel: boolean | null;
  /** 검증 항목 — 서버 422가 있으면 그것, 아니면 포트(null = 규칙 없음) */
  items: ModelCheckItem[] | null;
  /** 표준 판정이 들어간 결과인가(투영 · 서버 422) — 아니면 표준 묶음 ‘표준 판정 준비 중’(G6F02) */
  judged: boolean;
  /** 검증에 쓰는 검수 기준 — 저장된 판, 읽기 전 · 읽지 못하면 기본값(BH-model-450) */
  policy: CheckPolicy;
  /** 그 기준의 정의 · 설명 규칙 */
  checkRules: ModelInputRules;
  /** 저장된 기준을 읽지 못해 기본값을 쓰는 중 */
  policyFailed: boolean;
  /**
   * 표준 판정 상태(TPG6F02-02) — ready = 지금 저장 순번과 맞고 끝까지 읽음(신청 가부에 씀) · pending = 따라오는 중 · failed = 읽지 못함 ·
   * off = 판정을 읽지 않는 화면(작업본 없음 · 예시 · 사본). ready가 아니면 화면 표준 항목은 참고용(이전 판정)이다.
   */
  judgeState: JudgeState | 'off';
  /** 컬럼 코드 그룹 조회 — loading · failed면 items에 코드 그룹 판정이 빠져 있다(통과가 아니다) */
  codeState: CodeLookupState;
  codeRetry(): void;
  /**
   * 판정을 지금 다시 읽는다(따라올 때까지 JUDGE_WAIT만큼) — 시작할 때의 영역 · 버전 · 저장 순번을 고정하고, 그사이 달라지면 결과를 버린다(state = moved).
   * alive가 false가 되면(패널 닫힘 · 대상 바뀜) 다시 읽기 · 캐시 쓰기를 멈춘다(TPG6F02-R1-02).
   */
  judgeNow(alive?: () => boolean): Promise<JudgeNow>;
  block: number | null;
  /** 도메인 보안 값을 아직 다 읽지 못함(TP3803-01) — 화면 항목에 개인정보 검사가 빠져 있다. 다 읽었으면 null */
  privacyWait: NonNullable<ModelConfirmHost['privacyWait']> | null;
  hold: string | null;
  /** 세션 실시간 잠금 이유(TP2603w-01) — 없으면 null */
  lock: string | null;
  panel: ConfirmPanelName;
  open(name: ConfirmPanelName): void;
  /** 서버 422 항목 — rev = 제출한 문서 리비전(host.items, 기본 = 지금). 지금 리비전이 바뀌면 화면 검증으로 돌아간다(TP2603x-02) */
  setServerItems(items: ModelCheckItem[] | null, rev?: unknown): void;
  /** [다시 검사] — 포트를 다시 돌려 서버 항목을 지운다 */
  recheck(): ModelCheckItem[] | null;
  /** 신청 · 회수 뒤 다시 읽기 */
  refresh(): Promise<void>;
}

/** 판정한 대상 — 신청할 대상(submitTarget)과 같아야 보낸다 */
export interface JudgeTarget { areaId: string; ver: number; seq: number }
export interface JudgeNow {
  /**
   * moved = 읽는 사이 대상이 바뀌어 버림 · stopped = alive가 꺼져 멈춤 · policy = 저장된 검수 기준을 읽지 못함 ·
   * privacy = 도메인 보안 값을 다 읽지 못함(TP3803-01) · codes = 컬럼 코드 그룹을 읽지 못함(T-P3-903)
   */
  state: JudgeState | 'off' | 'moved' | 'stopped' | 'policy' | 'privacy' | 'codes';
  /** 그 판정으로 계산한 검증 항목 — ready · off가 아니면 null */
  items: ModelCheckItem[] | null;
  /** 판정을 시작할 때 고정한 대상 */
  target: JudgeTarget;
}

/** 버전 목록 조회(결재함 모델 문서도 같은 캐시를 쓴다) */
export async function fetchVersions(api: ApiClient, areaId: string, o: { fresh?: boolean } = {}): Promise<ModelVersionList> {
  const r = await listVersions(api, areaId, o);
  if (!r.ok) throw new Error(r.error.message);
  return r.data;
}

export function useConfirmCtl(host: ModelConfirmHost, o: { check?: ModelCheckPort } = {}): ConfirmCtl {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const qc = useQueryClient();
  // 컬럼 코드 그룹(T-P3-903 · MD-32) — 사전에서 읽은 코드 · 용어 도메인을 검증에 넘겨 서버와 같은 판정(codeDom · codeGone)을 낸다
  const { look: codes, state: codeState, retry: codeRetry } = useCodeLookup(api, host.items, host.systemCode, !host.demo && host.snap === null);
  const base = o.check ?? modelCheck;
  const check = useMemo<ModelCheckPort>(() => (codes ? (i) => base({ ...i, codes }) : base), [base, codes]);
  const vq = useQuery({
    queryKey: versionsKey(host.areaId),
    queryFn: () => fetchVersions(api, host.areaId),
  });
  const versions = vq.data ?? null;
  const cur = versions?.items[0] ?? null;
  const view = useSnapView(host.areaId, host.snap, versions, vq.dataUpdatedAt);
  const reviewId = host.snap === null && cur?.state === 'review' ? cur.docId : null;
  const hiddenAt = useHiddenAt(host.areaId);
  const dq = useQuery({
    // TP2604f-03: 영역별 키(열람 거부 때 이 영역 것만 지움) · 거부 뒤에 받은 목록으로만
    queryKey: [...reviewDocKeyPrefix(host.areaId), reviewId, vq.dataUpdatedAt],
    queryFn: async () => {
      const r = await api.call('approvalsGet', { path: { id: reviewId! } });
      return r.ok ? r.data : null;
    },
    enabled: !!reviewId && listAfterHidden(vq.dataUpdatedAt, hiddenAt),
    // 다시 읽는 동안 이전 문서를 유지 — 열린 회수 창 · [회수] 버튼이 깜박여 사라지지 않게(R1-01)
    placeholderData: (prev) => prev,
  });
  const sq = useQuery({
    queryKey: ['model-confirm-system', host.systemCode],
    queryFn: async () => {
      const r = await api.call('catalogGetSystem', { path: { code: host.systemCode } });
      return r.ok ? r.data.finalModel : null;
    },
    enabled: !!host.systemCode,
  });
  // G6F02: 표준 판정 = 서버 판정 투영(std-align 목록) — 저장 순번이 오를 때마다 다시 읽고, 투영이 따라오지 못했으면 잠시 뒤 다시(최대 40번)
  const [panel, setPanel] = useState<ConfirmPanelName>(null);
  const liveSeq = host.save.serverSeq;
  /*
   * F-688 ②: 패널이 닫혀 있으면 저장 순번마다 투영 전체를 읽지 않는다 — 저장이 JUDGE_IDLE_MS 동안 멎으면 한 번(머리 버튼 · 띠의 막음 수용).
   * 패널이 열리면 지금 순번으로 바로 읽는다. 순번이 바뀌어 버린 조회 · 화면을 떠난 조회는 취소 신호로 끊는다.
   */
  const [idleSeq, setIdleSeq] = useState(liveSeq);
  useEffect(() => {
    if (panel || idleSeq === liveSeq) return;
    const t = setTimeout(() => setIdleSeq(liveSeq), JUDGE_IDLE_MS);
    return () => clearTimeout(t);
  }, [panel, liveSeq, idleSeq]);
  const seq = panel ? liveSeq : idleSeq;
  const judgeOn = !!host.items && !host.demo && host.snap === null;
  const judgeKey = useMemo(() => ['model-confirm-judge', host.areaId, host.ver, seq] as const, [host.areaId, host.ver, seq]);
  const jq = useQuery({
    queryKey: judgeKey,
    queryFn: ({ signal }) => fetchJudge(api, host.areaId, host.ver, signal),
    enabled: judgeOn,
    placeholderData: (prev) => prev,
    refetchInterval: (q) => (panel && judgeBehind(q.state.data, seq) && q.state.dataUpdateCount < 40 ? 1500 : false),
  });
  const judgeList = jq.data ?? null;
  // TPG6F02-02: 신청 가부에는 ready 판정만. 화면 표시는 끝까지 읽은 마지막 판정(만드는 중이 아니면)을 참고로 보여 준다 — 판정이 오면 행이 다시 그려진다(BH-model-453)
  const judgeState: JudgeState | 'off' = !judgeOn ? 'off' : jq.isPending && !judgeList ? 'pending' : judgeStateOf(judgeList, seq);
  const judge = useMemo(
    () => (judgeList && judgeList.head.state !== 'building' && judgeList.complete !== false && host.items ? overlayDoc(judgeMapOf(judgeList.items), host.items, host.gone) : null),
    [judgeList, host.items, host.gone],
  );
  const { data: saved, isError: policyError, refetch: readPolicy } = useRulePolicy();
  const policy = useMemo(() => (saved ? checkPolicyOf(saved) : DEFAULT_POLICY), [saved]);
  const [server, setServer] = useState<{ items: ModelCheckItem[]; rev: unknown } | null>(null);
  const [nonce, setNonce] = useState(0);
  // 603x: 문서가 바뀔 때만(host.items 객체가 바뀔 때) 다시 계산 — 같은 문서면 결과 재사용
  const portItems = useMemo(
    () => (nonce >= 0 ? check({ areaId: host.areaId, ver: host.ver, items: host.items, judge, dbms: host.dbms ?? null, phys: host.sync?.base ?? null, policy, privacy: host.privacy ?? null }) : null),
    [check, host.areaId, host.ver, host.items, nonce, judge, host.dbms, host.sync?.base, policy, host.privacy],
  );
  // TP2603x-02: 422 항목은 제출한 리비전(host.items 객체)일 때만 — 편집으로 리비전이 바뀌면 최신 화면 검증
  const serverItems = server && server.rev === host.items ? server.items : null;
  const items = serverItems ?? portItems;
  // 서버 422 항목에는 개인정보 항목이 이미 들어 있다
  const privacyWait = serverItems ? null : (host.privacyWait ?? null);
  const setServerItems = (list: ModelCheckItem[] | null, rev: unknown = host.items) => setServer(list ? { items: list, rev } : null);
  const access = useMemo(() => submitAccess(me, host.systemCode, today), [me, host.systemCode, today]);
  const { onOpenPanel } = host;
  const open = useCallback(
    (name: ConfirmPanelName) => {
      setPanel(name);
      onOpenPanel(name);
      // 패널을 여는 사이 바뀐 검수 기준을 따른다
      if (name) void readPolicy();
    },
    [onOpenPanel, readPolicy],
  );
  // TP2603w-01: 실시간 잠금이 바뀌면 버전 목록을 다시 읽는다 — 감지는 원본 사유 + 버전(lockKey), 문구(lock)는 표시용
  const lock = host.lock ?? null;
  const lockKey = host.lockKey ?? lock;
  const lockSeen = useRef(lockKey);
  useEffect(() => {
    if (lockSeen.current === lockKey) return;
    lockSeen.current = lockKey;
    void qc.invalidateQueries({ queryKey: versionsKey(host.areaId) });
  }, [lockKey, qc, host.areaId]);
  // TP2603w-02: 같은 영역에서 사본 주소로 옮기면 열린 신청 · 검증 패널을 닫는다
  useEffect(() => {
    if (host.snap !== null) setPanel(null);
  }, [host.snap]);
  // BH-model-466: 편집할 수 있는 작업본이면 PK인데 필수가 꺼진 속성을 켜서 저장(목업 R2-08 — 조회 전용은 검증 막음으로만 보임)
  const edit = host.edit ?? null;
  const workView = view.kind === 'work';
  useEffect(() => {
    if (!edit || !workView || host.demo) return;
    const list = pkNnOff(host.items);
    if (list.length && edit.writable()) fixPkNn(edit.doc, list);
  }, [edit, workView, host.items, host.demo]);
  const recheck = () => {
    setServerItems(null);
    setNonce((n) => n + 1);
    void readPolicy();
    return check({ areaId: host.areaId, ver: host.ver, items: host.items, judge, dbms: host.dbms ?? null, phys: host.sync?.base ?? null, policy, privacy: host.privacy ?? null });
  };
  // 신청 직전 판정(TPG6F02-02 — 목업 1511: 패널과 제출 직전 판정이 같아야 한다): 지금 화면 값(영역 · 버전 · 순번 · 작업본)으로 다시 읽고,
  // 따라오지 못했으면 잠깐 기다리며 다시(JUDGE_WAIT). 읽은 판정은 화면 캐시에도 넣어 패널이 같은 결과를 그린다.
  const now = useRef({ host, judgeOn, judgeKey, base });
  now.current = { host, judgeOn, judgeKey, base };
  const judgeNow = useCallback(
    async (alive: () => boolean = () => true): Promise<JudgeNow> => {
      // 대상 고정 — 이 값으로 읽고, 이 값의 캐시 키에만 쓴다(순번 N의 결과를 N+1 키에 쓰지 않는다)
      const h0 = now.current.host;
      const target: JudgeTarget = { areaId: h0.areaId, ver: h0.ver, seq: h0.save.serverSeq };
      const key0 = now.current.judgeKey;
      const same = () => {
        const h = now.current.host;
        return h.areaId === target.areaId && h.ver === target.ver && h.save.serverSeq === target.seq;
      };
      // 검수 기준을 지금 다시 읽는다 — 기본값 · 읽어 둔 값으로 신청을 판단하지 않는다
      const read = await readPolicy();
      if (!alive()) return { state: 'stopped', items: null, target };
      if (read.isError || !read.data) return { state: 'policy', items: null, target };
      if (!same()) return { state: 'moved', items: null, target };
      const pol = checkPolicyOf(read.data);
      // TP3803-01: 도메인 보안 값을 다 읽을 때까지 잠깐 기다린다 — 끝나지 않거나 실패면 개인정보 검사 없이 판정하지 않는다(null = 다 읽음)
      const privacyStop = async (): Promise<JudgeNow | null> => {
        for (let i = 0; i < Math.max(1, JUDGE_WAIT.tries); i++) {
          if (i > 0) await new Promise((r) => setTimeout(r, JUDGE_WAIT.ms));
          if (!alive()) return { state: 'stopped', items: null, target };
          if (!same()) return { state: 'moved', items: null, target };
          const w = now.current.host.privacyWait;
          if (!w) return null;
          if (w.state === 'failed') break;
        }
        return { state: 'privacy', items: null, target };
      };
      if (!now.current.judgeOn) {
        const stop = await privacyStop();
        if (stop) return stop;
      }
      if (!now.current.judgeOn) return { state: 'off', items: now.current.base({ areaId: h0.areaId, ver: h0.ver, items: now.current.host.items, judge: null, dbms: h0.dbms ?? null, phys: now.current.host.sync?.base ?? null, policy: pol, privacy: now.current.host.privacy ?? null }), target };
      let l: JudgeList | null = null;
      let state: JudgeState = 'failed';
      for (let i = 0; i < Math.max(1, JUDGE_WAIT.tries); i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, JUDGE_WAIT.ms));
        if (!alive()) return { state: 'stopped', items: null, target };
        if (!same()) return { state: 'moved', items: null, target };
        l = await fetchJudge(api, target.areaId, target.ver).catch(() => null);
        if (!alive()) return { state: 'stopped', items: null, target };
        if (!same()) return { state: 'moved', items: null, target };
        state = judgeStateOf(l, target.seq);
        if (l) qc.setQueryData(key0, l);
        if (state !== 'pending') break;
      }
      if (state === 'ready') {
        const stop = await privacyStop();
        if (stop) return stop;
      }
      // 컬럼 코드 그룹도 지금 문서로 다시 읽고 기다린다 — 읽지 못하면 판정하지 않는다(T-P3-903 수정 1)
      const refs = codeRefsOf(now.current.host.items, now.current.host.systemCode);
      const look = await loadCodeLookup(api, refs).catch(() => undefined);
      if (!alive()) return { state: 'stopped', items: null, target };
      // 읽는 사이 연결이 바뀌었으면(저장 순번이 오르기 전 편집 포함) 그 결과로 판정하지 않는다
      if (!same() || JSON.stringify(codeRefsOf(now.current.host.items, now.current.host.systemCode)) !== JSON.stringify(refs)) return { state: 'moved', items: null, target };
      if (look === undefined && state === 'ready') return { state: 'codes', items: null, target };
      const h = now.current.host;
      // 코드 그룹을 읽는 사이 도메인이 바뀌어 보안 값을 다시 읽기 시작했으면 개인정보 검사가 빠진다 — 판정하지 않는다
      if (state === 'ready' && h.privacyWait) return { state: 'privacy', items: null, target };
      const map = state === 'ready' && l && h.items ? overlayDoc(judgeMapOf(l.items), h.items, h.gone) : null;
      return { state, items: state === 'ready' ? now.current.base({ ...(look ? { codes: look } : {}), areaId: h.areaId, ver: h.ver, items: h.items, judge: map, dbms: h.dbms ?? null, phys: h.sync?.base ?? null, policy: pol, privacy: h.privacy ?? null }) : null, target };
    },
    [api, qc, readPolicy],
  );
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: versionsKey(host.areaId) });
  };
  return {
    host,
    me,
    access,
    versions,
    cur,
    view,
    reviewDoc: dq.data ?? null,
    finalModel: sq.data ?? null,
    items,
    judged: !!judge || !!serverItems,
    policy,
    checkRules: modelInputRulesOf(policy),
    policyFailed: policyError && !saved,
    judgeState,
    codeState,
    codeRetry,
    judgeNow,
    // 개인정보 검사가 끝나지 않았으면 0건이라고 말하지 않는다(TP3803-01)
    block: items ? checkCounts(items).block || (privacyWait ? null : 0) : null,
    privacyWait,
    hold: holdReason(host.save),
    lock,
    panel,
    open,
    setServerItems,
    recheck,
    refresh,
  };
}
