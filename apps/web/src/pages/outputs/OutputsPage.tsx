/**
 * 산출물(SC-38 최소분 · ST-R08) — 목업 outputs.html. P2에서 동작하는 것: 테이블 정의서 만들기(exportsCreate table_def · Idempotency-Key F-318) ·
 * 표준 준수검사 미리보기(outputsGetCompliance — 준수율) · DDL 카드 [DDL 화면](고른 기준을 붙여) · 최근 만든 산출물(exportsList · 다시 받기 · 진행 상태 exportsGet) ·
 * 기준별 안내(#o-note). 나머지 카드(용어 · 개인정보 · ERD · 검토 · 변경 이력)는 P3 — [만들기] 흐리게 + 이유.
 * 권한: 보기 model.view(서버 403 FORBIDDEN_SCOPE → 오류 화면), 만들기 · 받기 out.export(못 하면 흐리게 + 이유 — 기준 먼저, 그다음 권한).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EXPORT_PRIVACY_HEADERS, type DdlBasisKind } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { idemOutcome, newIdemKey } from '../../lib/idempotency';
import { authRedirect } from '../../session/authRedirect';
import { isPwChangeOnly } from '../../session/authError';
import { actorRefused } from '../../session/actor';
import { identityEpochNow, ME_QUERY_KEY } from '../../session/sessionIdentity';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { AreaCrumbs, AreaFail, AreaNav, NEED_VIEW, useAreaSystem } from '../ddl/AreaHead';
import { OutputsError } from '../ddl/DdlPage';
import { confirmedVerOf, dlWhyOf, exportAccessOf, hiddenOf } from '../ddl/ddlRules';
import { ReasonDialog, isReasonRequired } from '../ddl/ReasonDialog';
import { createExport, downloadExportFile, getCompliance, getExport, listExports, piiCountOf, saveBlob, snapshotDenied, type ExportItem } from '../ddl/outputsPort';
import type { EntitySnap, RelationSnap } from '@neodb/model-doc';
import { attrPrivacy, canUser, privacyCells, privacyColumns, typeStr, type DomainSecurityLookup } from '@neodb/rules';
import { CatOutCards } from './CatOutCards';
import { useDomainSecurity } from '../model/privacy/domainSecurity';
import { getSnapshot } from '../model-confirm/modelVersionsPort';
import { meToActor, rulesCtxFor } from '../../session/access';
import { leaveTree, publishTree, setTreeHandler, type TreeEvent } from '../../shell/treeCmdBus';
import {
  OUT_CARDS,
  PICK_GONE,
  PICK_MAX_WHY,
  PICK_WHY,
  PII_ROLE_WHY,
  asksReasonFirst,
  cardKeyOf,
  confDocOf,
  ddlCardHref,
  erdCaptionOf,
  erdTitleOf,
  exportBasisOf,
  exportBodyOf,
  fileWhyOf,
  goWhyOf,
  noteOf,
  progressOf,
  reasonTitleOf,
  recentRowOf,
  verOptionsOf,
  goRefusedOf,
  snapValueOf,
  type OpenedSnap,
  NO_ROWS,
  NO_VER,
  chgDescOf,
  hiddenNoteOf,
  scopeAreaLabel,
  sheetHeadOf,
  sheetIdOf,
  snapChangedOf,
  type CardKey,
  EXPORT_STYLE_DEFAULT,
  TEMPLATE_OPTS,
  exportStyleOf,
  verLabelOf,
  type EndedStep,
  type ExportCreateBody,
  type ExportStyle,
} from './outputsRules';
import { CHANGE_HEAD, REVIEW_HEAD, TERM_HEAD, changeLogOf, modelReviewOf, prevConfirmedOf, termUsageOf, type PreviewModel, type PreviewRows } from './previewRows';
import { readWorkModel } from './workModel';
import { denySnap, forgetSnaps, goneSplit, listSnapIdsOf, type GoneSnaps } from './goneSnaps';
import { APX_NONE, apxBodyOf, apxHeadsOf, apxOnOf, apxToastOf, apxWhyLineOf, apxWhyOf, cmpHeadOf, compEntRowsOf, compPolicyOf, compSumOf, unmappedRowsOf, type ApxPick, type CompSum } from './apxRows';
import { getVersion as getPolicyVersion, unwrap as unwrapPolicy, useCheckPolicy } from '../rules/policyPort';
import { checkPolicyOf } from '@neodb/domain';
import type { ModelSnapshotMeta } from '@neodb/api-client';

export function OutputsPage() {
  const loc = useLocation();
  const areaId = new URLSearchParams(loc.search).get('area');
  const { area, system, error, retry } = useAreaSystem(areaId);
  if (!areaId) return <Navigate to="/error?code=404" replace />;
  if (error) return <AreaFail error={error} onRetry={retry} what="산출물" />;
  if (!area || !system) return <div className="caption muted u-tc u-p-24">불러오는 중…</div>;
  return <OutputsScreen key={area.id} areaId={area.id} />;
}

type ExportBody = ExportCreateBody;

const kindOfValue = (v: string): DdlBasisKind => (v === 'conf' || v.startsWith('ver:') ? 'confirmed' : v.startsWith('snap:') ? 'review' : 'work');

/** 그 사본의 준수율 조회 캐시인가(['outputs', 'compliance', 영역, JSON 기준]) */
const snapCompKey = (q: { queryKey: readonly unknown[] }, id: string) => q.queryKey[1] === 'compliance' && String(q.queryKey[3] ?? '').includes(`"snap":"${id}"`);

function OutputsScreen({ areaId }: { areaId: string }) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const qp = useMemo(() => new URLSearchParams(loc.search), [loc.search]);
  const snap = qp.get('snap');
  // 계정 정보를 다시 읽는 사이(권한 회수 — G6F5-02) 영역 조회가 잠깐 비면 바깥(OutputsPage)이 다시 판정할 때까지 마지막 영역으로 그린다
  const live = useAreaSystem(areaId);
  const lastArea = useRef(live);
  if (live.area && live.system) lastArea.current = live;
  const { area, system } = lastArea.current;
  const confVer = confirmedVerOf(area!.version);
  /**
   * 주소의 사본(?snap=)은 서버가 열람을 허용한 것만 선택지 · 기준 · DDL 링크에 넣는다(TP2703-02 · R1-02). 확인과 선택은 같은 사본 id에 묶는다 —
   * 주소의 사본이 바뀌면 이전 사본 선택은 버리고 새 사본을 다시 확인한다. 거절(403 · 404)이면 그 id를 기억해 다시 묻지 않는다.
   */
  const [deniedSnap, setDeniedSnap] = useState<string | null>(null);
  const [pickedSnap, setPickedSnap] = useState<string | null>(null);
  const snapQ = useQuery({
    queryKey: ['outputs', 'snapcheck', areaId, snap ?? ''],
    enabled: !!snap && deniedSnap !== snap,
    queryFn: async ({ signal }) => {
      const r = await getCompliance(api, areaId, { snap: snap! }, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data;
    },
  });
  // 재확인이 실패하면(5xx · 네트워크) 캐시된 허용을 믿지 않는다 — 확정본으로, [다시 시도] 성공 뒤 다시 사본(F-446 ③)
  const verified = snap && deniedSnap !== snap && snapQ.data && !snapQ.isError ? snap : null;
  // 영역 버전 목록(G6F5-03 · 목업 123줄) — 확정본마다(이전 확정본 · 결재 문서 기록 없음) · 주소 없이도 볼 수 있는 결재 중 제출 사본. 못 읽으면 최신 확정본만
  const versQ = useQuery({
    queryKey: ['outputs', 'versions', areaId],
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('modelVersionsList', { path: { areaId }, signal });
      return r.ok ? r.data.items : null;
    },
  });
  const versions = versQ.data ?? null;
  const openedBasis = verified ? (snapQ.data?.basis ?? null) : null;
  /** 주소로 연 사본을 서버가 본 상태 — 완료 문서면 확정본으로, 결재 중이면 검토용, 반려 · 회수면 그 상태로(G6F5-03) */
  const opened: OpenedSnap | null = useMemo(
    () => (verified && openedBasis ? { id: verified, kind: openedBasis.kind, ver: openedBasis.ver, step: openedBasis.step ?? null, doc: openedBasis.docId } : null),
    [verified, openedBasis],
  );
  /**
   * 열람이 거절된 사본(만들기 · 준수율 조회 403 detail.reason snapshot) — 주소로 열었든 목록에서 골랐든 선택지에서 빼고 다시 묻지 않는다(G6F5-R1-02).
   * 상태 모델 하나(goneSnaps.ts — G6F5-R3-01): 값 = 403을 받은 시각. 그 시각 **뒤에** 받은 버전 목록이 그 사본을 다시 주면(권한이 돌아옴) 다시 고를 수 있다(G6F5-R2-01).
   * 거절 전에 받은 목록(만들기 요청 중 먼저 도착한 목록 포함)으로는 되살리지 않고, 거절 때 아직 오는 중인 목록 요청은 거절 전 상태일 수 있어 취소한다(denyNow)
   */
  const [goneSnaps, setGoneSnaps] = useState<GoneSnaps>(() => new Map());
  const versAt = versQ.dataUpdatedAt;
  const gone = useMemo(() => goneSplit(goneSnaps, versions ? { at: versAt, ids: listSnapIdsOf(versions) } : null), [goneSnaps, versions, versAt]);
  const goneNow = gone.hidden;
  useEffect(() => {
    // 거절 뒤 받은 목록이 다시 준 사본 — 뺀 기록을 지우고, 그 사본의 옛 403 조회 결과도 버린다(다시 고르면 새로 읽는다 — 옛 거절로 다시 빼지 않게)
    const back = gone.back;
    if (!back.length) return;
    qc.removeQueries({ queryKey: ['outputs', 'compliance', areaId], predicate: (q) => back.some(([id]) => snapCompKey(q, id)) });
    setGoneSnaps((m) => forgetSnaps(m, back));
  }, [gone, qc, areaId]);
  /** 사본 열람 거절을 기록한다 — 받은 시각으로. 오는 중인 버전 목록 요청(거절 전에 보냄)은 취소해 그 응답으로 되살리지 않는다 */
  const denyNow = useCallback(
    (id: string) => {
      void qc.cancelQueries({ queryKey: ['outputs', 'versions', areaId] });
      setGoneSnaps((m) => denySnap(m, id, Date.now()));
    },
    [qc, areaId],
  );
  const verOpts = useMemo(
    () => verOptionsOf(area!.version, versions, opened).filter((o) => !(o[0].startsWith('snap:') && goneNow.has(o[0].slice(5)))),
    [area, versions, opened, goneNow],
  );
  /** 고를 기준 버전이 없음 — 결재 중 제출본을 볼 수 없고 확정본도 없음(목업 kind hidden · BH-outputs-009 · 020) */
  const noVer = !verOpts.length;
  const [card, setCard] = useState<CardKey>(() => cardKeyOf(qp.get('k')));
  const [ver, setVer] = useState<string>(() => verOptionsOf(area!.version, null)[0]?.[0] ?? '');
  const [making, setMaking] = useState<{ id: string; label: string; card: CardKey; kind: DdlBasisKind; style: ExportStyle } | null>(null);
  /** 형식(카드를 바꾸면 그 카드의 첫 형식) · 범위(업무 영역 전체 · 선택한 테이블 — F-808) · 고른 엔터티(트리 · 목록) */
  const [fmt, setFmt] = useState<string>(() => OUT_CARDS.find((c) => c.k === cardKeyOf(qp.get('k')))!.fmts[0]!);
  const [scope, setScope] = useState<'area' | 'pick'>('area');
  /** 양식 · 표지(목업 72 ~ 73줄 o-tpl · o-cover — 기관 양식 · 표지 켬이 기본, BH-outputs-019) */
  const [style, setStyle] = useState<ExportStyle>(EXPORT_STYLE_DEFAULT);
  /** 부록(목업 o-apx — OUT-R05, 처음엔 꺼짐). 고른 값은 카드 · 형식을 바꿔도 남고, 넣지 않는 이유가 있는 칸은 흐리게(apxOnOf가 뺀다) */
  const [apx, setApx] = useState<ApxPick>(APX_NONE);
  /** 저장된 검수 기준(준수율 정책 — 모델 화면과 같은 입력). 읽기 전 · 못 읽으면 기본 판 */
  const savedPolicy = useCheckPolicy();
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  /** 트리에서 누른 테이블 — 테이블 정의서 미리보기의 시트(목업 pickEnt) */
  const [sheet, setSheet] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ piiCount: number | null } | null>(null);
  /** 결과가 불명확했던 만들기 요청 — 본문(사유 포함)과 키를 함께 보관해 다시 누르면 그대로 보낸다(F-318 · R1-04) */
  const [unclear, setUnclear] = useState<{ body: ExportBody; key: string; epoch: number } | null>(null);
  useDocTitle('산출물');
  // 확인된 사본은 한 번 고른다 · 선택된 사본이 지금 확인된 사본이 아니면(주소가 바뀜 · 아직 확인 전) 확정본으로
  useEffect(() => {
    // 주소로 연 사본은 서버가 본 상태의 선택지로 한 번 고른다(완료 문서면 그 확정본 — G6F5-03)
    if (opened && pickedSnap !== opened.id) {
      setPickedSnap(opened.id);
      setVer(snapValueOf(opened, confVer));
      return;
    }
    // 확인된 사본이 없어지면(주소가 바뀜 · 확인 실패) 고른 기록도 지운다 — 같은 사본으로 돌아오면 다시 고른다(F-446 ②)
    if (!verified && pickedSnap !== null) setPickedSnap(null);
    // 고른 값이 지금 선택지에 없으면(확인되지 않은 사본 · 버전이 바뀜) 첫 선택지로(목업 159줄)
    if (!verOpts.some((o) => o[0] === ver)) setVer(verOpts[0]?.[0] ?? '');
  }, [opened, verified, pickedSnap, ver, verOpts, confVer]);

  /** 지금 쓰는 기준 값 — 선택지에 있는 것만(확인되지 않은 사본은 쓰지 않는다 — 효과가 고치기 전 한 번의 그리기에도) */
  const verNow = verOpts.some((o) => o[0] === ver) ? ver : (verOpts[0]?.[0] ?? '');
  const isSnap = verNow.startsWith('snap:');
  /** 고른 사본 문서 — 주소로 연 사본이거나 버전 목록의 결재 중 제출 사본 */
  const selSnap = isSnap ? verNow.slice(5) : null;
  const selRow = selSnap && selSnap !== verified ? (versions?.find((x) => x.docId === selSnap) ?? null) : null;
  /** 고른 기준의 버전 — 확정본(최신 · 이전) · 사본 · 작업본 */
  const selVer = verNow === 'conf' ? confVer : verNow.startsWith('ver:') ? Number(verNow.slice(4)) : selSnap ? (selSnap === verified ? (openedBasis?.ver ?? area!.version.ver) : (selRow?.ver ?? area!.version.ver)) : area!.version.ver;
  const basisQ = exportBasisOf(verNow, confVer);
  const snapErr = snapQ.error instanceof OutputsError ? snapQ.error : null;
  /** 열람 거절(403 FORBIDDEN detail.reason 'snapshot') · 없음(404) — 다시 묻지 않는다 */
  const snapDenied = snapErr ? snapshotDenied(snapErr.status, snapErr.error) : null;
  const snapRefused = !!snapErr && (!!snapDenied || snapErr.status === 404);
  /** 복구할 수 있는 확인 실패(네트워크 · 5xx 등) — 안내 + [다시 시도], 그동안 확정본은 쓸 수 있다(R1-03) */
  const snapFailed = !!snapQ.error && !snapRefused && !(snapErr && (snapErr.status === 401 || snapErr.status === 403));
  useEffect(() => {
    if (!snapRefused || !snap || deniedSnap === snap) return;
    setDeniedSnap(snap);
    toast(snapErr!.status === 404 ? snapErr!.error.message : hiddenOf(snap, snapDenied?.step, area!.version.ver).toast, 'info');
  }, [snapRefused, snapDenied, deniedSnap, snapErr, snap, area, toast]);
  const snapPending = !!snap && deniedSnap !== snap && !snapQ.data && !snapQ.error;
  const kind: DdlBasisKind = selSnap && selSnap === verified ? (openedBasis?.kind ?? 'review') : kindOfValue(verNow);
  const access = exportAccessOf(me, today, system!.code);
  const roles = useMemo(() => meToActor(me).roles, [me]);
  const cardInfo = OUT_CARDS.find((c) => c.k === card)!;
  /** 주소로 연 사본이 반려 · 회수된 것이면 그 단계(F-1268) */
  const endedStep: EndedStep = kind === 'ended' && selSnap === verified ? (openedBasis?.step ?? null) : null;
  const verLabel = verLabelOf({ kind, ver: selVer, workVer: area!.version.ver, docId: selSnap, step: endedStep, noVer });

  const listQ = useQuery({
    queryKey: ['outputs', 'exports', areaId],
    queryFn: async ({ signal }): Promise<ExportItem[]> => {
      const r = await listExports(api, areaId, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data.items;
    },
  });
  /** 준수율(준수검사 카드 미리보기) + 고른 기준의 테이블 목록(entities — 범위 ‘선택한 테이블’ 목록 · 왼쪽 트리, F-808) */
  const compQ = useQuery({
    queryKey: ['outputs', 'compliance', areaId, JSON.stringify(basisQ)],
    // 고를 기준이 없으면(결재 중 · 열람 제한 · 확정본 없음) 읽지 않는다
    enabled: !noVer,
    queryFn: async ({ signal }) => {
      const r = await getCompliance(api, areaId, basisQ, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data;
    },
  });
  /** 고른 사본의 준수율 조회가 열람 거절(403 snapshot) — 오류 화면이 아니라 그 사본을 빼고 확정본으로(G6F5-R1-02 · 목업 liveGoBlock 135 ~ 138줄) */
  const compErr = compQ.error instanceof OutputsError ? compQ.error : null;
  const compSnapDenied = compErr && selSnap ? snapshotDenied(compErr.status, compErr.error) : null;
  useEffect(() => {
    if (!compSnapDenied || !selSnap || goneNow.has(selSnap)) return;
    denyNow(selSnap);
    if (selSnap === verified) setDeniedSnap(selSnap);
    toast(hiddenOf(selSnap, compSnapDenied.step, area!.version.ver).toast, 'info');
  }, [compSnapDenied, selSnap, goneNow, denyNow, verified, area, toast]);
  const ents = useMemo(() => compQ.data?.entities ?? [], [compQ.data]);
  /**
   * 트리에서 누른 테이블의 시트 본문(목업 P.tbl — 컬럼 6개까지) — 고른 기준의 사본(기존 조회 modelVersionsGetSnapshot · 버전 + 해시, TP3503-R1-02).
   * 작업본은 사본이 없어(공동 편집 문서) 조회하지 않고 안내만 보인다
   */
  const sheetBasis = compQ.data?.basis ?? null;
  /** 테이블 정의서 시트 — 트리에서 고른 테이블, 없으면 첫 테이블(목업 pickEnt || E[0]) */
  const tblSheet = sheetIdOf(ents, sheet);
  /** 사본 본문을 읽는 카드 — 테이블 정의서(트리에서 고른 테이블이 있을 때) · 개인정보 · 용어 사용 현황 · 모델 검토 · 변경 이력(BH-outputs-014 · F-1302) */
  /** 실제로 넣을 부록(목업 apxOn) — 준수검사 카드의 엔터티별 행과 부록 미리보기는 고른 기준의 모델로 센다(BH-outputs-013 · 035) */
  const apxOn = apxOnOf(card, fmt, apx);
  const needComp = card === 'cmp' || apxOn.length > 0;
  const wantsSnap = (card === 'tbl' && !!tblSheet) || card === 'sec' || card === 'term' || card === 'rev' || card === 'chg' || needComp;
  const sheetQ = useQuery({
    queryKey: ['outputs', 'sheet', areaId, sheetBasis?.ver ?? 0, sheetBasis?.snapshotHash ?? ''],
    enabled: wantsSnap && !!sheetBasis && sheetBasis.kind !== 'work' && !!sheetBasis.snapshotHash,
    queryFn: async () => modelOfSnap(await getSnapshot(api, areaId, sheetBasis!.ver, { hash: sheetBasis!.snapshotHash })),
  });
  /** 작업본의 용어 · 검토 · 변경 이력 미리보기 자료 — 공동 편집 문서를 한 번 읽는다(TP4005-01 · BH-outputs-014 · 목업 compute 173 ~ 178줄) */
  const wantsModel = card === 'term' || card === 'rev' || card === 'chg' || needComp;
  /** 준수 판정에 지금 사전을 견주나 — 편집 중 작업본만(apps/api complianceAt과 같은 때, TP5302-02) */
  const workDict = needComp && area!.version.state === 'edit';
  const workQ = useQuery({
    queryKey: ['outputs', 'workmodel', areaId, sheetBasis?.ver ?? 0, workDict],
    enabled: wantsModel && sheetBasis?.kind === 'work',
    retry: false,
    queryFn: ({ signal }) => readWorkModel(api, area!, signal, workDict),
  });
  /**
   * 변경 이력의 비교 기준 — 고른 기준(작업본 포함)보다 앞선 마지막 확정본(버전 목록의 사본 해시로 그 사본을 읽는다). 없으면 ‘비교할 이전 확정본 없음’.
   * 버전 목록을 못 읽어 앞선 확정본이 있는지 모르면 ‘없음’이라 하지 않는다 — 읽는 중이면 불러오는 중, 실패면 [다시 시도](TP4005-05)
   */
  const prevBasis = card === 'chg' && sheetBasis ? sheetBasis : null;
  const prev = prevBasis ? prevConfirmedOf(versions, prevBasis.ver, confVer) : null;
  const prevUnknown = !!prevBasis && !prev && !versions && prevBasis.ver > 1;
  const prevQ = useQuery({
    queryKey: ['outputs', 'prevsheet', areaId, prev?.ver ?? 0, prev?.hash ?? ''],
    enabled: !!prev,
    queryFn: async () => modelOfSnap(await getSnapshot(api, areaId, prev!.ver, { hash: prev!.hash })),
  });
  // 개인정보 열(T-P3-803) — 파일(worker)과 같은 판정. 사본과 도메인 보안 값을 다 읽은 뒤에만 그린다(모르는 값을 ‘없음’으로 보이지 않게)
  const { look, error: lookError, retry: retryLook } = useDomainSecurity(system?.code ?? '', sheetQ.data?.entities ?? null);
  /** 기준(준수율 조회)을 읽지 못함 — 사본 조회가 시작되지 않으니 불러오는 중에 머물지 않고 [다시 시도](TP4005-05) */
  const basisFailed = !sheetBasis && !!compQ.error && !compSnapDenied;
  const sheetSrc: SheetSrc = basisFailed ? 'error' : sheetBasis?.kind === 'work' ? 'work' : sheetQ.error || lookError ? 'error' : sheetQ.data && look ? { ents: sheetQ.data.entities, look } : 'loading';
  /** 용어 · 검토 · 변경 이력 미리보기의 자료 — 도메인 보안 값은 쓰지 않는다. 작업본은 공동 편집 문서, 변경 이력은 비교 기준 사본까지 읽은 뒤 */
  const curQ = sheetBasis?.kind === 'work' ? workQ : sheetQ;
  const prevFailed = prevUnknown && !versQ.isFetching;
  const modelState: SheetState | 'ready' = basisFailed || curQ.error || prevQ.error || prevFailed ? 'error' : curQ.data && !prevUnknown && (!prev || prevQ.data) ? 'ready' : 'loading';
  const curModel = curQ.data, prevModel = prev ? (prevQ.data ?? null) : null;
  /** 모델 · 비교 기준 사본이 같으면 같은 자료(아래 미리보기 계산을 다시 하지 않게 — TP4005-R2 · D-108 3만 행) */
  const modelSrc = useMemo<ModelSrc>(() => (modelState === 'ready' ? { cur: curModel!, prev: prevModel } : modelState), [modelState, curModel, prevModel]);
  const retrySheet = () => {
    if (basisFailed) void compQ.refetch();
    if (sheetQ.error) void sheetQ.refetch();
    if (workQ.error) void workQ.refetch();
    if (prevQ.error) void prevQ.refetch();
    if (polVerQ.error) void polVerQ.refetch();
    if (prevFailed) void versQ.refetch();
    if (lookError) retryLook();
  };
  /** 보낼 선택 — 지금 기준의 목록에 있는 것만, 목록 차례(기준을 바꿔 없어진 테이블은 빠진다) */
  const pickIds = useMemo(() => (scope === 'pick' ? ents.filter((e) => picked.has(e.entityId)).map((e) => e.entityId) : null), [scope, ents, picked]);
  /** 용어 · 검토 · 변경 이력 미리보기 — 자료 · 카드 · 선택 범위가 같으면 다시 계산하지 않는다(변경 이력은 전체 속성 비교 — TP4005-R2) */
  const modelCols = useMemo(() => (card === 'term' || card === 'rev' || card === 'chg' ? modelColsOf(card, modelSrc, pickIds) : null), [card, modelSrc, pickIds]);
  /** 준수율 정책 — 저장된 검수 기준 + 시스템 DBMS(apps/api compliancePolicy와 같은 변환) */
  const sysDbms = system!.dbms;
  /**
   * 검수 기준 판(TP5302-01 — apps/api basisPolicy와 같다): 확정본 · 제출 사본은 낸 때의 판(사본 meta.checkVer)을 그 판 조회(rulePolicyGetVersion)로,
   * 작업본 · 판 기록이 없는 사본은 지금 판. 사본을 읽기 전이면 판을 모른다(null — 머리에 판을 붙이지 않는다)
   */
  const snapVer = sheetBasis && sheetBasis.kind !== 'work' ? (sheetQ.data?.checkVer ?? null) : null;
  const otherVer = snapVer !== null && snapVer !== savedPolicy?.ver;
  const polVerQ = useQuery({
    queryKey: ['outputs', 'policy-ver', snapVer ?? 0],
    enabled: needComp && otherVer,
    retry: false,
    staleTime: Infinity,
    queryFn: async ({ signal }) => checkPolicyOf(unwrapPolicy(await getPolicyVersion(api, snapVer!, signal))),
  });
  const basisPol = otherVer ? (polVerQ.data ?? null) : savedPolicy;
  const polState: SheetState | 'ready' = otherVer ? (polVerQ.error ? 'error' : polVerQ.data ? 'ready' : 'loading') : 'ready';
  const polKnown = polState === 'ready' && (sheetBasis?.kind === 'work' || !!sheetQ.data);
  const compPolicy = useMemo(() => compPolicyOf(basisPol, sysDbms), [basisPol, sysDbms]);
  const wantUnmap = apxOn.includes('unmap');
  /**
   * 준수검사 요약(고른 테이블만 셀 때) · 엔터티별 행 · 미매핑 목록(rules complianceOf · complianceUnmapped — 사본 · 작업본 모델로). 자료 · 검수 기준 판이 아직이면 그 상태.
   * 판정은 전체 모델, 집계는 고른 테이블만(파일 worker complianceSheets · appendixSheets와 같다 — TP5302-03)
   */
  const compRows = useMemo<SheetState | { ent: string[][]; unmap: string[][] | null; sum: CompSum | null }>(
    () =>
      !needComp
        ? 'loading'
        : typeof modelSrc === 'string'
          ? modelSrc
          : polState !== 'ready'
            ? polState
            : {
                ent: card === 'cmp' ? compEntRowsOf(modelSrc.cur, compPolicy, pickIds) : [],
                unmap: wantUnmap ? unmappedRowsOf(modelSrc.cur, compPolicy, pickIds) : null,
                sum: pickIds ? compSumOf(modelSrc.cur, compPolicy, pickIds) : null,
              },
    [needComp, modelSrc, polState, card, compPolicy, wantUnmap, pickIds],
  );
  /** 미리보기 요약 — 영역 전체면 서버 준수율 조회 그대로, 고른 테이블이면 같은 판정으로 고른 것만 센 값(서버 조회는 영역 전체라) */
  const compShown: CompSum | undefined = pickIds ? (typeof compRows === 'string' ? undefined : (compRows.sum ?? undefined)) : compQ.data;
  /** 요약을 읽지 못함 — 영역 전체면 서버 준수율 조회, 고른 테이블이면 그 집계 자료(사본 · 검수 기준 판, TP5302-05)도 */
  const compShownError = !!compQ.error || (!!pickIds && compRows === 'error');
  const why = snapPending ? '사본 열람을 확인하는 중' : noVer ? dlWhyOf({ kind: 'hidden', ended: false }, access, '산출물') : goWhyOf(card, kind, access, { roles, pickN: pickIds ? pickIds.length : null });

  // 왼쪽 모델 트리 — 고른 기준의 테이블(물리 · 읽기 전용, 목업 treeData mode 'P' · ro). 고르면 범위 = 선택한 테이블 + 그 테이블 · 테이블 정의서 카드(목업 pickEnt)
  const areaName = area!.name;
  const sysCode = system!.code;
  // DB 카탈로그 산출물 묶음(BH-outputs-033) — 볼 권한(dbcat.view)이 있을 때만
  const showCatOut = useMemo(() => {
    const a = meToActor(me);
    return canUser(rulesCtxFor(a, today), a, 'dbcat.view', { system: sysCode });
  }, [me, today, sysCode]);
  useEffect(() => {
    // 기준을 읽는 중 · 읽지 못함 — 앞 버전이 트리에 남지 않게 비운다
    if (!compQ.data) return publishTree(null);
    const b = compQ.data.basis;
    publishTree({
      // 트리가 읽을 버전 — 고른 기준(작업본 = null). 사본인데 해시가 없으면 정하지 않는다
      basis: b.kind === 'work' ? null : b.snapshotHash ? { ver: b.ver, hash: b.snapshotHash } : undefined,
      area: areaId,
      areaName,
      entities: ents.map((e) => ({ id: e.entityId, name: e.phys || e.name, phys: e.phys ?? '', desc: '', ref: null, imp: null, attrs: [] })),
      rels: [],
      views: [],
      viewId: '',
      inView: new Set(ents.map((e) => e.entityId)),
      selected: null,
      editWhy: 'hidden',
      user: me.id,
      system: sysCode,
    });
    leaveTree();
  }, [compQ.data, ents, areaId, areaName, sysCode, me.id]);
  const show = (k: CardKey) => {
    setCard(k);
    // 형식은 그 카드의 첫 형식으로(목업 CX12-33)
    setFmt(OUT_CARDS.find((c) => c.k === k)!.fmts[0]!);
    const p = new URLSearchParams(loc.search);
    p.set('k', k);
    nav(`${loc.pathname}?${p.toString()}`, { replace: true });
  };
  const onTree = useRef<(id: string) => void>(() => {});
  onTree.current = (id: string) => {
    if (!ents.some((e) => e.entityId === id)) {
      toast(PICK_GONE, 'info');
      return;
    }
    // 목업 pickEnt — 누른 테이블 하나로 바꾼다(이전 선택을 쌓지 않음, TP3503-04). 여러 개 고르기는 #o-pick 목록에서만
    setPicked(new Set([id]));
    setSheet(id);
    setScope('pick');
    show('tbl');
  };
  useEffect(() => {
    setTreeHandler((ev: TreeEvent) => {
      if (ev.type !== 'select' || ev.area !== areaId || ev.kind !== 'entity' || !ev.id) return false;
      onTree.current(ev.id);
      return true;
    });
    return () => {
      setTreeHandler(null);
      publishTree(null);
    };
  }, [areaId]);
  /** 진행 상태 — 만든 작업이 끝날 때까지 exportsGet */
  const progQ = useQuery({
    queryKey: ['outputs', 'export', making?.id ?? ''],
    enabled: !!making,
    queryFn: async ({ signal }) => {
      const r = await getExport(api, making!.id, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data;
    },
    // 오류면 멈춘다 — 401 · 403 · 404는 끝내고, 그 밖은 [다시 시도](TP2703-05)
    refetchInterval: (q) => (q.state.error || (q.state.data && (q.state.data.status === 'done' || q.state.data.status === 'failed')) ? false : 1000),
  });
  const progErr = progQ.error instanceof OutputsError ? progQ.error : null;
  const progFatal = !!progErr && (progErr.status === 401 || progErr.status === 403 || progErr.status === 404);
  useEffect(() => {
    if (!making || !progErr || !progFatal) return;
    setMaking(null);
    if (progErr.status === 401 || isPwChangeOnly(progErr.status, progErr.error)) {
      const to = authRedirect(progErr.status, progErr.error, safeReturnTo(loc.pathname + loc.search));
      if (to) nav(to.to, { replace: true, state: to.state });
      return;
    }
    toast(progErr.error.message, 'danger');
    void qc.invalidateQueries({ queryKey: ['outputs', 'exports', areaId] });
  }, [making, progErr, progFatal, loc, nav, toast, qc, areaId]);
  useEffect(() => {
    const x = progQ.data;
    if (!making || !x || x.id !== making.id || (x.status !== 'done' && x.status !== 'failed')) return;
    setMaking(null);
    void qc.invalidateQueries({ queryKey: ['outputs', 'exports', areaId] });
    // 만든 결과에 고른 양식 · 표지(목업 209줄 · BH-outputs-019) — 만든 행의 options(서버 값)를 먼저
    toast(x.status === 'done' ? `${x.fileName}을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요${exportStyleOf(x.options, making.style)}${apxToastOf(x.appendix)}` :`${x.fileName}을(를) 만들지 못했습니다 — 다시 만들어 보세요`, x.status === 'done' ? 'success' : 'danger');
  }, [progQ.data, making, qc, areaId, toast]);

  const fail = [listQ.error, compSnapDenied ? null : compQ.error, snapRefused ? null : snapQ.error].find((e): e is OutputsError => e instanceof OutputsError && (e.status === 401 || e.status === 403));
  if (fail) {
    const to = authRedirect(fail.status, fail.error, safeReturnTo(loc.pathname + loc.search), fail.error.code === 'FORBIDDEN_SCOPE' ? { need: NEED_VIEW, what: `${system!.name} 산출물` } : undefined);
    if (to) return <Navigate to={to.to} state={to.state} replace />;
  }

  const onGo = async (reason?: string) => {
    if (busy || making) return;
    if (!verNow) {
      toast(NO_VER, 'info');
      return;
    }
    if (why) {
      toast(why === PII_ROLE_WHY || why === PICK_WHY || why === PICK_MAX_WHY || snapPending ? why : kind === 'work' || access === 'scope' ? `${why} — 미리보기는 볼 수 있습니다` : '산출물 내려받기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다 — 조회 전용 계정은 미리보기만', 'info');
      return;
    }
    // 사유 없이 다시 누른 경우: 같은 기준의 불명확했던 요청이 있으면 그 본문(사유 포함) · 그 키 그대로
    // 부록(OUT-R05) — 넣지 않는 이유가 있는 칸(이미지 형식 · 준수검사 본문과 같은 결과 — OUT-R03)은 빼고 보낸다
    const fresh: ExportBody = { ...exportBodyOf({ card, format: fmt, basis: basisQ, pick: pickIds, template: style.template, cover: style.cover, ...(reason ? { reason } : {}) }), ...apxBodyOf(apxOn) };
    const same = (a: ExportBody, b: ExportBody) => JSON.stringify({ ...a, reason: undefined }) === JSON.stringify({ ...b, reason: undefined });
    // 결과 모름 요청은 그 계정 정체에서만 이어받는다 — 정체가 바뀌었으면(D-056 epoch) 본문 · 키를 버린다(TP3003-03)
    const held = unclear && unclear.epoch === identityEpochNow() ? unclear : null;
    const body = reason === undefined && held && same(held.body, fresh) ? held.body : fresh;
    // 늘 사유가 필요한 종류(개인정보 컬럼 목록)는 요청 전에 사유 상자(목업 askReason · R-14) — 이어받는 본문에 사유가 있으면 그대로
    if (asksReasonFirst(card) && !body.reason) {
      setAsk({ piiCount: null });
      return;
    }
    const k = { key: held && JSON.stringify(held.body) === JSON.stringify(body) ? held.key : newIdemKey(), epoch: identityEpochNow() };
    setBusy(true);
    try {
      const r = await createExport(api, areaId, body, k.key);
      // 기다리는 사이 정체가 바뀌었으면 앞 계정의 키를 남기지 않는다
      setUnclear(idemOutcome(r) === 'unclear' && k.epoch === identityEpochNow() ? { body, key: k.key, epoch: k.epoch } : null);
      if (r.ok) {
        setMaking({ id: r.data.id, label: verLabel, card, kind, style: { template: body.template ?? EXPORT_STYLE_DEFAULT.template, cover: body.cover ?? EXPORT_STYLE_DEFAULT.cover } });
        return;
      }
      if (r.status === 401 || isPwChangeOnly(r.status, r.error)) {
        const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
        if (to) nav(to.to, { replace: true, state: to.state });
        return;
      }
      if (isReasonRequired(r.status, r.error)) {
        setAsk({ piiCount: piiCountOf(r.error) });
        return;
      }
      if (actorRefused(r)) return; // 행위자 거절 — 상태 충돌(409) 아님 · 셸이 안내(TP3003-02)
      const known = r.status > 0 && r.status < 500;
      // 403(G6F5-02 · 목업 liveGoBlock 135 ~ 138줄) — 사본 열람만 거절(결재선에서 빠짐)이면 그 사본을 선택지에서 빼고,
      // 권한 거절(out.export 회수 · 범위 · 역할)이면 계정 정보(권한 근거)와 영역을 다시 읽어 버튼을 다시 판정한다
      const refused = goRefusedOf(r.status, r.error, selSnap);
      if (refused) {
        toast(refused.text, 'danger');
        // 조회 범위 밖(FORBIDDEN_SCOPE) — 서버가 이미 이 영역을 볼 수 없다고 했으므로 바로 범위 오류 화면으로(TP2703b-03 · G4F3).
        // 계정 정보는 지금 다시 읽지 않고 낡음 표시만 한다(셸로 돌아오면 다시 읽음): 바로 읽으면 범위가 바뀐 계정 전환(캐시 전체 reset)이
        // 오류 화면 이동보다 먼저 끝나 영역 · 시스템 재조회 실패(404) 화면이 이동을 덮는다
        if (r.error.code === 'FORBIDDEN_SCOPE') {
          void qc.invalidateQueries({ queryKey: ME_QUERY_KEY, refetchType: 'none' });
          const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search), { need: NEED_VIEW, what: `${system!.name} 산출물` });
          if (to) nav(to.to, { replace: true, state: to.state });
          return;
        }
        if (refused.reMe) void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
        // 사본 열람이 거절됐으면 주소로 열었든 목록에서 골랐든 바로 선택지에서 빼고 확정본으로(G6F5-R1-02). 그 사본은 다시 묻지 않는다 —
        // 사본 확인 · 그 사본의 준수율 재조회가 다시 403을 받아 오류 화면으로 가거나 알림이 겹치지 않게
        const out = snapshotDenied(r.status, r.error) && selSnap ? selSnap : null;
        if (out) {
          denyNow(out);
          if (out === verified) setDeniedSnap(out);
          const conf = verOpts.find((o) => !o[0].startsWith('snap:') && o[0] !== 'work');
          setVer(conf?.[0] ?? '');
        }
        void qc.invalidateQueries({
          queryKey: ['outputs'],
          // 버전 목록도 지금은 다시 읽지 않는다 — 거절 직후 받은 목록으로 뺀 사본을 되살리지 않게(G6F5-R2-01). 다음에 목록을 새로 받으면 그때 판정한다
          predicate: (q) => !out || (q.queryKey[1] !== 'snapcheck' && q.queryKey[1] !== 'versions' && !snapCompKey(q, out)),
        });
        return;
      }
      // 제출 사본으로 만들다 막힘(409) — 사본을 다시 읽어 바뀐 상태로 알리고 그 상태로 다시 연다(BH-outputs-031)
      if (r.status === 409 && kind === 'review' && selSnap) {
        // 다시 읽은 사본 결과를 그대로 쓴다(확인 실패면 [다시 시도] 안내 — 사본 확인은 또 부르지 않는다). 버전 목록에서 고른 사본은 그 사본을 직접 읽는다
        const again =
          selSnap === verified
            ? await snapQ.refetch().then((x) => (x.isError ? null : (x.data?.basis ?? null)))
            : await getCompliance(api, areaId, { snap: selSnap }).then((x) => (x.ok ? x.data.basis : null));
        toast(snapChangedOf(selSnap, again, 409) ?? r.error.message, 'danger');
        void qc.invalidateQueries({ queryKey: ['outputs'], predicate: (q) => q.queryKey[1] !== 'snapcheck' });
        return;
      }
      toast(r.status === 409 || r.status === 403 ? r.error.message : failureSentence('산출물을 만들지 않았습니다', known ? r.error : undefined), 'danger');
      if (r.status === 409 || r.status === 403) void qc.invalidateQueries({ queryKey: ['outputs'] });
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (x: ExportItem) => {
    if (access !== 'ok') return;
    // 역할 제한 종류(개인정보)를 역할 밖에서 누름 · 파일 없는 종류(DDL) — 요청하지 않고 이유만(TP3503-05)
    const no = fileWhyOf(x, '', roles);
    if (no) {
      toast(no, 'info');
      return;
    }
    const r = await downloadExportFile(x.id, x.fileName);
    if (r.ok) {
      saveBlob(r.blob, r.fileName);
      toast(`${r.fileName}을(를) 내려받았습니다 — 감사 로그에 기록`, 'success');
      return;
    }
    toast(r.status === 409 || r.status === 403 ? r.error.message : failureSentence('내려받지 않았습니다', r.status > 0 && r.status < 500 ? r.error : undefined), 'danger');
    if (r.status === 409 || r.status === 403) void qc.invalidateQueries({ queryKey: ['outputs'] });
  };

  const note = noVer ? hiddenNoteOf(area!.version.ver) : noteOf(kind, confVer, selSnap, endedStep);
  /** 미리보기 본문(#o-prev) — 고를 기준이 없으면 빈 표(읽지 않음 — F-1270), 그 밖은 카드마다 사본에서 */
  const cols: SheetCols | null = noVer
    ? { head: HEAD_OF[card], rows: [], none: NO_ROWS }
    : card === 'sec'
      ? piiColsOf(sheetSrc, pickIds)
      : card === 'tbl'
        ? tblSheet
          ? sheetColsOf(sheetSrc, tblSheet)
          : compQ.data
            ? { head: SHEET_HEAD, rows: [], none: NO_ROWS }
            : null
        : modelCols;
  const fileWhy = access === 'scope' ? '담당 시스템의 산출물만 내려받을 수 있습니다' : access === 'role' ? '조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리' : '';

  return (
    <div id="content" className="page">
      <div className="page-header">
        <AreaCrumbs area={area!} system={system!} />
        <AreaNav area={area!} here="out" snap={snap} />
        <h1 className="sr-only">산출물</h1>
        <Link className="badge" to="/settings" title="기관 산출물 양식 · 설정에서 바꿉니다">
          양식 KDA v2
        </Link>
      </div>
      <div className="page-body">
        <div className="main">
          <div className="scroll">
            <div className="pad">
              <div className="section-t u-mt-0">표준화 산출물</div>
              <div className="ocards" id="cards">
                {OUT_CARDS.map((c) => (
                  <button key={c.k} type="button" className={`ocard${card === c.k ? ' on' : ''}`} data-k={c.k} aria-pressed={card === c.k} onClick={() => show(c.k)}>
                    <b>{c.title}</b>
                    <div className="caption muted">{c.k === 'chg' ? chgDescOf(confVer, area!.version.ver) : c.desc}</div>
                    <div className="f">
                      {c.fmts.map((f) => (
                        <span key={f} className="badge">
                          {f}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
                <div className="ocard" data-k="ddl">
                  <b>DDL 스크립트</b>
                  <div className="caption muted">출력 전 점검을 통과한 스크립트 — DDL 화면에서 .sql 파일로 내려받습니다</div>
                  <div className="f">
                    <Link className="badge" to={ddlCardHref(areaId, verNow, confVer, (n) => confDocOf(n, versions, opened))}>
                      DDL 화면
                    </Link>
                  </div>
                </div>
              </div>
              {showCatOut && <CatOutCards code={sysCode} />}
              <div className="section-t">최근 만든 산출물</div>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>일시</th>
                    <th>산출물</th>
                    <th>범위 · 기준</th>
                    <th>만든 사람</th>
                    <th />
                  </tr>
                </thead>
                <tbody id="recent">
                  {(listQ.data ?? []).map((x) => {
                    const r = recentRowOf(x, area!.name);
                    return (
                      <tr key={x.id}>
                        <td className="mono">{r.when}</td>
                        <td>{r.what}</td>
                        <td>{r.basis}</td>
                        <td>{r.by}</td>
                        <td>
                          {x.status === 'done' ? (
                            <button type="button" className="btn sm ghost" aria-disabled={!!fileWhyOf(x, fileWhy, roles) || undefined} title={fileWhyOf(x, fileWhy, roles) || undefined} onClick={() => void onFile(x)}>
                              내려받기
                            </button>
                          ) : (
                            <span className="caption muted">{x.status === 'failed' ? '만들지 못함' : '만드는 중'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {listQ.data && !listQ.data.length ? (
                    <tr className="er first">
                      <td colSpan={5} className="caption muted u-tc">
                        이 업무 영역에서 만든 산출물이 아직 없습니다 — 왼쪽 카드를 고르고 [만들기]를 누르세요
                      </td>
                    </tr>
                  ) : null}
                  {listQ.error && !fail ? (
                    <tr className="er">
                      <td colSpan={5} className="caption muted u-tc" role="alert">
                        {failureSentence('최근 만든 산출물을 불러오지 못했습니다')}{' '}
                        <button type="button" className="btn sm ghost" onClick={() => void listQ.refetch()}>
                          다시 시도
                        </button>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <aside className="rpanel open" id="pn-out">
          <div className="rp-head">
            <h2 id="o-title">{cardInfo.title}</h2>
            <div className="rp-sub">만들기 옵션 · 미리보기</div>
          </div>
          <div className="rp-body">
            <div className="field">
              <label htmlFor="o-scope">범위</label>
              <select className="input" id="o-scope" value={scope} onChange={(e) => setScope(e.target.value === 'pick' ? 'pick' : 'area')}>
                <option value="area">{scopeAreaLabel(area!.name, compQ.data ? ents.length : null)}</option>
                <option value="pick">선택한 테이블</option>
              </select>
            </div>
            {scope === 'pick' ? (
              <div className="field" id="o-pick" role="group" aria-label="범위에 넣을 테이블">
                <div className="caption muted u-mb-4" id="o-pick-n">
                  고른 테이블 {pickIds?.length ?? 0} / {ents.length}
                </div>
                <div className="prev gs-list">
                  {ents.map((e) => (
                    <label key={e.entityId} className="flex caption">
                      <input
                        type="checkbox"
                        value={e.entityId}
                        checked={picked.has(e.entityId)}
                        onChange={(ev) =>
                          setPicked((s) => {
                            const n = new Set(s);
                            if (ev.target.checked) n.add(e.entityId);
                            else n.delete(e.entityId);
                            return n;
                          })
                        }
                      />
                      {e.phys ? <span className="mono">{e.phys}</span> : null}
                      <span>{e.name}</span>
                    </label>
                  ))}
                  {(compQ.data || noVer) && !ents.length ? <div className="caption muted u-tc">이 버전에는 테이블이 없습니다</div> : null}
                  {!compQ.data && !compQ.error && !noVer ? <div className="caption muted u-tc">불러오는 중…</div> : null}
                </div>
              </div>
            ) : null}
            <div className="field-row">
              <div className="field">
                <label htmlFor="o-ver">기준 버전</label>
                <select className="input" id="o-ver" value={verNow} onChange={(e) => setVer(e.target.value)}>
                  {verOpts.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                {snapFailed ? (
                  <div className="caption muted u-mt-4" role="alert" id="o-snap-err">
                    <span>{failureSentence('사본 열람을 확인하지 못했습니다', snapErr && snapErr.status > 0 && snapErr.status < 500 ? snapErr.error : undefined)}</span>{' '}
                    <button type="button" className="btn sm ghost" onClick={() => void snapQ.refetch()}>
                      다시 시도
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="field">
                <label htmlFor="o-fmt">형식</label>
                <select className="input" id="o-fmt" value={fmt} onChange={(e) => setFmt(e.target.value)}>
                  {cardInfo.fmts.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="o-tpl">양식</label>
              <select className="input" id="o-tpl" value={style.template} onChange={(e) => setStyle((s) => ({ ...s, template: e.target.value === 'basic' ? 'basic' : 'org' }))}>
                {TEMPLATE_OPTS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex caption u-mb-12">
              <input type="checkbox" id="o-cover" checked={style.cover} onChange={(e) => setStyle((s) => ({ ...s, cover: e.target.checked }))} /> 표지에 버전·확정일·승인자 넣기
            </label>
            {/* 부록(목업 75줄 o-apx · OUT-R05) — 넣지 않는 이유가 있으면 흐리게 + 이유(칸 title · 아래 줄, OUT-R03). 미리보기는 model.view, 만들기는 기존 out.export */}
            <fieldset className="u-mb-12" id="o-apx" style={{ border: 0, padding: 0, marginLeft: 0, marginRight: 0 }}>
              <legend className="caption">
                <b>부록</b>
              </legend>
              {(
                [
                  ['rate', '표준 준수율 요약'],
                  ['unmap', '미매핑 목록(표준 미준수 엔터티 · 속성)'],
                ] as const
              ).map(([k, l]) => {
                const w = apxWhyOf(card, fmt, k);
                return (
                  <label key={k} className="flex caption" title={w || undefined}>
                    <input type="checkbox" id={`o-apx-${k}`} checked={apx[k]} disabled={!!w} aria-describedby="o-apx-why" onChange={(e) => setApx((a) => ({ ...a, [k]: e.target.checked }))} /> {l}
                  </label>
                );
              })}
              <div className="caption muted" id="o-apx-why" role="status">
                {apxWhyLineOf(card, fmt)}
              </div>
            </fieldset>
            <div className="section-t">미리보기</div>
            <div className="prev" id="o-prev">
              <Preview card={card} title={cardInfo.title} verLabel={verLabel} erd={card === 'erd' && !noVer ? { caption: erdCaptionOf(kind, selVer, endedStep), rows: erdTitleOf({ system: system!.name, area: area!.name, kind, ver: selVer, step: endedStep, docId: kind === 'confirmed' ? (compQ.data?.basis.docId ?? null) : selSnap }) } : null} comp={compShown} compPending={!noVer && compQ.isPending} compError={!!compQ.error && !fail} onRetry={() => void compQ.refetch()} polVer={polKnown ? (compPolicy.ver ?? null) : null} entRows={typeof compRows === 'string' ? compRows : compRows.ent} onEntRetry={retrySheet} sheet={card === 'tbl' && (compQ.data || noVer) ? sheetHeadOf(ents, tblSheet) : ''} cols={cols} onColsRetry={retrySheet} />
            </div>
            <div className="prev u-mt-8" id="o-apx-prev" hidden={!apxOn.length}>
              {apxOn.length ? <ApxPreview on={apxOn} comp={compShown} compError={compShownError}unmap={typeof compRows === 'string' ? compRows : (compRows.unmap ?? 'loading')} onRetry={retrySheet} /> : null}
            </div>
            <div className={`banner u-mt-12${note.tone ? ` ${note.tone}` : ''}`} id="o-note">
              <div>
                {note.head ? <b>{note.head}</b> : null}
                {note.head ? ' ' : ''}
                {note.text}
              </div>
            </div>
          </div>
          <div className="rp-foot">
            <span className="caption muted" id="o-prog">
              {making && progErr && !progFatal ? (
                <>
                  <span>진행 상태를 확인하지 못했습니다</span>{' '}
                  <button type="button" className="btn sm ghost" onClick={() => void progQ.refetch()}>
                    다시 시도
                  </button>
                </>
              ) : making ? (
                progressOf(making.card, making.kind, making.label)
              ) : (
                ''
              )}
            </span>
            <span className="grow" />
            <button
              className={`btn primary${busy || making ? ' loading' : ''}`}
              id="o-go"
              type="button"
              aria-disabled={!!why || undefined}
              aria-busy={busy || !!making || undefined}
              aria-describedby={why ? 'o-why' : undefined}
              title={why || undefined}
              onClick={() => void onGo()}
            >
              만들기
            </button>
            {ask ? (
              <ReasonDialog
                title={reasonTitleOf(card)}
                piiCount={ask.piiCount}
                onCancel={() => setAsk(null)}
                onOk={(v) => {
                  setAsk(null);
                  void onGo(v);
                }}
              />
            ) : null}
            {why ? (
              <span className="sr-only" id="o-why">
                {why}
              </span>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** 시트 본문 칸(목업 P.tbl 머리 + 개인정보 열 — T-P3-803, 파일과 같은 열) */
const SHEET_HEAD: readonly string[] = ['컬럼명', '논리명', '타입', 'PK', '필수', '기본값', '도메인', '정의', ...EXPORT_PRIVACY_HEADERS];
/** 개인정보 컬럼 목록 칸(목업 P.sec — 열은 파일과 같게) */
const PII_HEAD: readonly string[] = ['테이블.컬럼', ...EXPORT_PRIVACY_HEADERS];
type SheetState = 'work' | 'loading' | 'error';
type SheetCols = SheetState | { head: readonly string[]; rows: string[][]; none: string; caption?: string };
type SheetSrc = SheetState | { ents: readonly EntitySnap[]; look: DomainSecurityLookup };
type ModelSrc = SheetState | { cur: PreviewModel; prev: PreviewModel | null };
/** 카드별 미리보기 열 머리(목업 P — 파일과 같은 열). 준수검사 · ERD는 따로 그린다 */
const HEAD_OF: Record<CardKey, readonly string[]> = { tbl: SHEET_HEAD, cmp: SHEET_HEAD, erd: SHEET_HEAD, sec: PII_HEAD, term: TERM_HEAD, rev: REVIEW_HEAD, chg: CHANGE_HEAD };
/** 미리보기에 보일 줄 수(목업 compute — slice(0, 6)) — 머리 문구의 개수는 전부 */
const PREVIEW_ROWS = 6;

/** 사본 조회 결과 → 미리보기 모델(엔터티 · 관계) — 실패는 오류로(화면이 [다시 시도]) */
function modelOfSnap(r: Awaited<ReturnType<typeof getSnapshot>>): PreviewModel {
  if (!r.ok) throw new OutputsError(r.status, r.error);
  const b = r.data.body as { entities?: EntitySnap[]; relations?: RelationSnap[]; extra?: Record<string, unknown> };
  return { entities: b.entities ?? [], relations: b.relations ?? [], ...(b.extra ? { extra: b.extra } : {}), checkVer: (r.data.meta as ModelSnapshotMeta | undefined)?.checkVer ?? null };
}

/** 용어 사용 현황 · 모델 검토 · 변경 이력 미리보기(목업 compute — BH-outputs-014) — ids = 선택한 테이블(null = 전체) */
function modelColsOf(card: 'term' | 'rev' | 'chg', src: ModelSrc, ids: readonly string[] | null): SheetCols {
  if (typeof src === 'string') return src;
  const r: PreviewRows = card === 'term' ? termUsageOf(src.cur, ids) : card === 'rev' ? modelReviewOf(src.cur, ids) : changeLogOf(src.prev, src.cur, ids);
  return { head: r.head, rows: r.rows.slice(0, PREVIEW_ROWS), none: NO_ROWS, caption: r.caption };
}

/** 고른 테이블의 컬럼 줄(목업 P.tbl — 6개까지: 컬럼명 · 논리명 · 타입 · PK · 필수(PK면 Y) · 기본값 · 도메인 · 정의 · 개인정보 구분 · 암호화 · 출처) */
function sheetColsOf(src: SheetSrc, id: string): SheetCols {
  if (typeof src === 'string') return src;
  const e = src.ents.find((x) => x.id === id);
  const rows = (e?.attrs ?? []).slice(0, 6).map((a) => [a.phys || '—', a.name, typeStr(a) || '—', a.pk ? 'Y' : '', a.nn || a.pk ? 'Y' : '', a.defaultValue ?? '', a.dom || '—', a.desc || '', ...privacyCells(attrPrivacy(a, src.look))]);
  return { head: SHEET_HEAD, rows, none: NO_ROWS };
}

/** 개인정보 컬럼 목록(목업 P.sec — 6줄까지, 개수는 전부) — ids = 선택한 테이블(null = 전체) */
function piiColsOf(src: SheetSrc, ids: readonly string[] | null): SheetCols {
  if (typeof src === 'string') return src;
  const all = privacyColumns(ids ? src.ents.filter((e) => ids.includes(e.id)) : src.ents, src.look);
  return {
    head: PII_HEAD,
    rows: all.slice(0, 6).map((p) => [p.column, ...privacyCells(p)]),
    none: NO_ROWS,
    caption: `개인정보 ${all.length} · 암호화 ${all.filter((p) => p.security.enc !== 'none').length}`,
  };
}

function Preview(p: { card: CardKey; title: string; verLabel: string; sheet?: string; cols?: SheetCols | null; onColsRetry?: () => void; erd: { caption: string; rows: Array<[string, string]> } | null; comp?: CompSum; compPending: boolean; compError: boolean; onRetry: () => void; polVer: number | null; entRows: SheetState | string[][]; onEntRetry: () => void }) {
  if (p.erd) {
    // 공식 ERD — 머리(표기 · 배치 · 용지) + 표제란(목업 P.erd · erdTitle)
    return (
      <>
        <div className="ph">{p.erd.caption}</div>
        <table>
          <thead>
            <tr>
              <th>표제란</th>
              <th>값</th>
            </tr>
          </thead>
          <tbody>
            {p.erd.rows.map(([k, v]) => (
              <tr key={k}>
                <td>{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }
  if (p.card === 'cmp') {
    const c = p.comp;
    return (
      <>
        <div className="ph">{c ? cmpHeadOf(c, p.polVer) : p.compError ? '표준 준수검사 결과' : p.compPending ? '불러오는 중…' : `표준 준수검사 결과 · ${p.verLabel}`}</div>
        <table>
          <thead>
            <tr>
              {['엔터티', '대상', '미준수', '예외', '비대상', '준수율'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {c ? (
              // 엔터티별(목업 P.cmp — 첫 6개, 모델 화면과 같은 complianceOf). 자료를 읽는 중 · 실패면 그 상태
              p.entRows === 'error' ? (
                <tr className="er none">
                  <td colSpan={6} className="caption muted u-tc" role="alert">
                    {failureSentence('엔터티별 준수율을 불러오지 못했습니다')}{' '}
                    <button type="button" className="btn sm ghost" onClick={p.onEntRetry}>
                      다시 시도
                    </button>
                  </td>
                </tr>
              ) : typeof p.entRows === 'string' ? (
                <tr className="er none">
                  <td colSpan={6} className="caption muted u-tc">
                    불러오는 중…
                  </td>
                </tr>
              ) : p.entRows.length === 0 ? (
                <tr className="er none">
                  <td colSpan={6} className="caption muted u-tc">
                    {NO_ROWS}
                  </td>
                </tr>
              ) : (
                p.entRows.slice(0, PREVIEW_ROWS).map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                ))
              )
            ) : p.compError ? (
              <tr className="er none">
                <td colSpan={6} className="caption muted u-tc" role="alert">
                  {failureSentence('준수율을 불러오지 못했습니다')}{' '}
                  <button type="button" className="btn sm ghost" onClick={p.onRetry}>
                    다시 시도
                  </button>
                </td>
              </tr>
            ) : !p.compPending ? (
              // 고를 기준이 없어 읽지 않음(F-1270) — 불러오는 중으로 남기지 않는다
              <tr className="er none">
                <td colSpan={6} className="caption muted u-tc">
                  {NO_ROWS}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </>
    );
  }
  return (
    <>
      <div className="ph">
        {p.title} · {p.verLabel}
        {p.sheet ? ` · ${p.sheet}` : ''}
        {p.cols && typeof p.cols !== 'string' && p.cols.caption ? ` · ${p.cols.caption}` : ''}
      </div>
      {p.cols ? (
        <SheetBody cols={p.cols} head={typeof p.cols === 'string' ? HEAD_OF[p.card] : p.cols.head} onRetry={p.onColsRetry} />
      ) : (
        <table>
          <tbody>
            <tr className="er none">
              <td className="caption muted u-tc">미리보기는 만든 파일에서 확인하세요 — [만들기]로 기관 양식 파일을 만듭니다</td>
            </tr>
          </tbody>
        </table>
      )}
    </>
  );
}

/**
 * 부록 미리보기(목업 drawApx · BH-outputs-035) — 부록 A · B 머리(고른 차례) + 미매핑 표(6행까지). 준수율은 본문 미리보기와 같은 서버 준수율(모델 화면과 같은 계산),
 * 미매핑은 고른 기준 모델의 rules complianceUnmapped — 그 수가 머리의 건수
 */
const UNMAP_HEAD = ['엔터티.속성', '물리명', '상태', '비고'] as const;
function ApxPreview(p: { on: readonly ('rate' | 'unmap')[]; comp: CompSum | undefined; compError: boolean; unmap: SheetState | string[][]; onRetry: () => void }) {
  const rows = typeof p.unmap === 'string' ? null : p.unmap;
  const heads = p.comp ? apxHeadsOf(p.on, p.comp, rows?.length ?? 0) : null;
  /** 머리를 못 그림 — 오류면 안내 + [다시 시도](미매핑 표의 오류 줄과 같은 재시도, TP5302-05), 아니면 불러오는 중 */
  const wait = (failed: boolean, retry = true) =>
    failed ? (
      <span role="alert">
        {failureSentence('준수율을 불러오지 못했습니다')}
        {retry ? (
          <>
            {' '}
            <button type="button" className="btn sm ghost" onClick={p.onRetry}>
              다시 시도
            </button>
          </>
        ) : null}
      </span>
    ) : (
      '불러오는 중…'
    );
  return (
    <>
      {p.on.includes('rate') ? <div className="ph">{heads?.rate ?? wait(p.compError)}</div> : null}
      {p.on.includes('unmap') ? (
        <>
          {/* 표 오류 행이 [다시 시도]를 이미 보이면 머리는 안내만(F-1686 · TP5302-06) */}
          <div className="ph">{rows && heads ? heads.unmap : wait(p.compError, p.unmap !== 'error')}</div>
          <table>
            <thead>
              <tr>
                {UNMAP_HEAD.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.unmap === 'error' ? (
                <tr className="er none">
                  <td colSpan={4} className="caption muted u-tc" role="alert">
                    {failureSentence('미매핑 목록을 불러오지 못했습니다')}{' '}
                    <button type="button" className="btn sm ghost" onClick={p.onRetry}>
                      다시 시도
                    </button>
                  </td>
                </tr>
              ) : !rows ? (
                <tr className="er none">
                  <td colSpan={4} className="caption muted u-tc">
                    불러오는 중…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr className="er none">
                  <td colSpan={4} className="caption muted u-tc">
                    미매핑 항목이 없습니다
                  </td>
                </tr>
              ) : (
                rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                  <tr key={i}>
                    {r.map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </>
      ) : null}
    </>
  );
}

/** 트리에서 누른 테이블의 시트 본문(목업 P.tbl) — 불러오는 중 · 실패([다시 시도]) · 작업본 안내 · 컬럼 줄 */
function SheetBody(p: { cols: SheetCols; head: readonly string[]; onRetry?: (() => void) | undefined }) {
  const c = p.cols;
  return (
    <table>
      <thead>
        <tr>
          {p.head.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {c === 'loading' ? (
          <tr className="er none">
            <td colSpan={p.head.length} className="caption muted u-tc">
              불러오는 중…
            </td>
          </tr>
        ) : c === 'error' ? (
          <tr className="er none">
            <td colSpan={p.head.length} className="caption muted u-tc" role="alert">
              {failureSentence('컬럼을 불러오지 못했습니다')}{' '}
              <button type="button" className="btn sm ghost" onClick={p.onRetry}>
                다시 시도
              </button>
            </td>
          </tr>
        ) : c === 'work' ? (
          <tr className="er none">
            <td colSpan={p.head.length} className="caption muted u-tc">
              작업본은 컬럼 미리보기가 없습니다 — 컬럼은 모델 화면에서 확인하고, [만들기]로 만든 파일에서 확인하세요
            </td>
          </tr>
        ) : c.rows.length === 0 ? (
          <tr className="er none">
            <td colSpan={p.head.length} className="caption muted u-tc">
              {c.none}
            </td>
          </tr>
        ) : (
          c.rows.map((r, i) => (
            <tr key={`${r[0]}-${i}`}>
              {r.map((v, j) => (
                <td key={p.head[j]}>{v}</td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
