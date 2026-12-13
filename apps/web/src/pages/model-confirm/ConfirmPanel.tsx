/**
 * PN-38 모델 확정 신청(목업 model.html #pn-confirm 162 ~ 184 · fillConfirm 511 ~ 526 · cf-go 1504 ~ 1525줄 — BH-model-350 ~ 364 · 467 · 502 · 535).
 * - 부제 ‘<시스템> › <영역> · v<n>’ · 준수율 · 예외 · 확정본 대비(계약에 없음 — host.stats가 있으면, 없으면 ‘—’, 확정본이 없으면 엔터티 수)
 * - 결재선 ‘DA 승인(필수)’ + 시스템 설정(catalogGetSystem finalModel)이면 ‘최종 승인 (기관 담당자)’ · 참조자 = 후보 조회(modelVersionsListCcCandidates) 기본값 칩 · [+ 참조자] 고르기 · 칩 누르면 빠짐(353 ~ 355)
 * - 연결된 용어 신청(351): 문서의 s = req + reqDoc 속성 · 그 문서 단계(approvalsGet) — 신청 때 다시 읽어 반려 · 회수면 신청하지 않음(361)
 * - [확정 신청]은 사유가 비면 비활성, 권한 · 잠금으로 지금 못 하면 흐리게(aria-disabled) + 누르면 이유 토스트(D-070 2 · BH-model-362)
 * - [확정 신청] = 제출 직전 검사(보류 → 차단 → 권한, 그사이 저장은 서버 expectedSeq) → modelVersionsSubmit(Idempotency-Key — 결과 모르면 같은 키, F-318)
 *   작업 완료 표시를 묻지 않는다(535). 서버가 고정 · 재검사 · 사본 · 해시를 문서에 남긴다(467 · 502).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { STEP_NAME } from '../approvals/apprRules';
import { useApi } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { T, dupText, blockOnlyEnded, preSubmit, reqEndedLinks, reqEndedText, reqLinks, reviewDupOf, submitOkText, submitOutcome, submitTarget, type ReqDoc } from './confirmRules';
import { checkCounts } from './modelCheckPort';
import { submitVersion } from './modelVersionsPort';
import { identityEpochNow } from '../../session/sessionIdentity';
import { useRequestToken } from './requestToken';
import { fetchVersions, versionsKey, type ConfirmCtl } from './useConfirmCtl';

/** retry = 같은 신청을 다시 누른 것과 같다(컬럼 코드 그룹을 읽지 못했을 때) */
type Problem = { text: string; action: 'check' | 'reload' | 'retry' } | null;

/**
 * TPG6F02-R3-01 ①(D-056): 패널의 계정별 상태(사유 · 참조자 고름 · 간직한 신청 · 멱등 키 · 진행 표시 · 안내 띠)는 계정 하나의 것이다.
 * 계정(사용자 id)이 바뀌면 안쪽을 새로 만들어 통째로 버린다 — 앞 계정의 값이 다음 계정의 본문 · 키로 넘어갈 길이 없다(길마다 막지 않는다).
 * 같은 계정으로 /auth/me만 다시 확인했거나 같은 사람의 역할 · 담당 범위만 바뀐 경우에는 자기 입력이라 남긴다(앞의 것은 아무것도 안 바뀌고, 뒤의 것은 go()의 epoch 확인이 맡는다).
 * 진행 중이던 요청은 안쪽이 사라질 때 요청 토큰이 무효가 되어 화면을 건드리지 않고, 아직 보내지 않았으면 보내지 않는다.
 */
export function ConfirmPanel({ ctl }: { ctl: ConfirmCtl }) {
  return <ConfirmPanelBody key={ctl.me.id} ctl={ctl} />;
}

function ConfirmPanelBody({ ctl }: { ctl: ConfirmCtl }) {
  const api = useApi();
  const toast = useToast();
  const idem = useIdempotency();
  const qc = useQueryClient();
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const h = ctl.host;
  const base = ctl.cur?.baseVer ?? ctl.versions?.latestConfirmed ?? null;
  const ex = h.stats?.ex;
  // 353 ~ 355: 참조자 후보 · 기본값(나를 뺀 기관 담당자 한 명) — 고른 목록은 이 패널 안에서만
  const ccq = useQuery({
    queryKey: ['model-confirm-cc', h.areaId],
    queryFn: async () => {
      const r = await api.call('modelVersionsListCcCandidates', { path: { areaId: h.areaId } });
      return r.ok ? r.data : null;
    },
    enabled: !h.demo,
  });
  const cands = ccq.data?.items ?? [];
  const [ccPick, setCcPick] = useState<string[] | null>(null);
  const cc = ccPick ?? ccq.data?.defaultIds ?? [];
  const [ccOpen, setCcOpen] = useState(false);
  const ccLeft = cands.filter((u) => u.id !== ctl.me.id && !cc.includes(u.id));
  const nameOfCc = (id: string) => cands.find((u) => u.id === id)?.name ?? id;
  // 351: 연결된 용어 신청 — 문서 단계
  const links = reqLinks(h.items);
  const docIds = [...new Set(links.map((l) => l.docId))];
  const docQs = useQueries({
    queries: docIds.map((id) => ({
      queryKey: ['model-confirm-reqdoc', id],
      queryFn: async () => {
        const r = await api.call('approvalsGet', { path: { id } });
        // 열람 범위 밖(404 · 403)이면 null — 번호 · 링크를 보이지 않는다(F-688 ①). 단계가 없는 성공도 ‘볼 수 있음’으로 구분
        if (r.ok) return { step: r.data.step ?? null };
        if (r.status === 404 || r.status === 403) return null;
        // 그 밖의 실패(5xx · 네트워크)는 ‘없음’이 아니라 ‘확인 못 함’(TP3017-R1-01)
        throw new Error(`approvalsGet ${r.status}`);
      },
      retry: false,
    })),
  });
  // 지금 조회가 성공 상태일 때만 그 결과를 쓴다 — 재조회가 실패(오류 상태)하면 TanStack Query가 남겨 둔 이전 data를 집계 · 표시하지 않는다(TP3017-R2-01)
  const docOf = (id: string) => {
    const q = docQs[docIds.indexOf(id)];
    return q?.status === 'success' ? (q.data ?? null) : null;
  };
  // 상세 조회에 성공한 신청만 건수 · 행에 넣는다 — 404 · 403(열람 범위 밖)은 빼서 신청 존재를 드러내지 않음(F-688 ① · TP3017-01)
  const seen = links.filter((l) => docOf(l.docId) !== null);
  // 조회 중 · 실패(404 · 403 제외)인 신청 — 신청 정보 없이 상태만, ‘0 · 없음’으로 보이지 않게(목업 513 ~ 517 · BH-model-351, TP3017-R1-01)
  const reqPending = docQs.some((q) => q.isPending);
  const reqFailed = docQs.some((q) => q.isError);
  const reqUnknown = reqPending || reqFailed;
  const reqState = reqPending ? '연결된 용어 신청을 조회 중입니다…' : '연결된 용어 신청을 확인하지 못했습니다 — 결재함에서 확인하세요';
  // 362: 지금 못 하는 이유(권한 · 잠금) — 흐리게 + 누르면 토스트. 권한이 빠졌으면(역할 회수 잠금 포함) 목업 문구 ‘확정 신청 권한이 없습니다 …’
  // 사용 기한 만료 잠금(expired)은 권한 회수와 나눈다 — 기한 연장 안내(host.ts lockReasonOf)를 그대로 쓴다(TP4305-02 · F-1239)
  const expired = /^expired:/.test(h.lockKey ?? '');
  const revoked = /^revoked:/.test(h.lockKey ?? '');
  const dimWhy = expired && ctl.lock ? ctl.lock : ctl.access.state !== 'show' || revoked ? T.noPerm : ctl.lock;
  // TP2603-01 · R1-01: 요청마다 토큰 — 대상(영역 · 작업 버전)이 바뀌거나 패널을 닫거나 사라지면 무효화(보낸 신청은 끊지 않는다 — R2-01)
  const token = useRequestToken();
  const targetKey = `${h.areaId}|${h.ver}`;
  const { cancel } = token;
  useEffect(() => {
    cancel();
    unsettled.current = null;
    setWhy('');
    setProblem(null);
    setBusy(false);
  }, [targetKey, cancel]);
  /** 무효화된 신청 — 응답을 받은 뒤 그 영역 버전 목록만 다시 읽는다(화면 효과 없음, R2-01) */
  const settleStale = (areaId: string) => void qc.invalidateQueries({ queryKey: versionsKey(areaId), refetchType: 'all' });
  const close = () => {
    token.cancel();
    ctl.open(null);
    document.getElementById('confirm-btn')?.focus();
  };
  // TPG6F02-04: 실행 잠금은 첫 조회 전에(렌더를 기다리지 않는 ref) · 요청 토큰도 그때 — 패널 닫힘 · 대상 바뀜이면 뒤 단계가 화면을 건드리지 않는다
  const running = useRef(false);
  // POST 직전 · 후속 조회 뒤에 보는 최신 화면 값(누른 순간의 값이 아니라)
  const live = useRef({ ctl, dimWhy, links });
  live.current = { ctl, dimWhy, links };
  // R1-05: 결과를 모르는 신청 — 실제로 보낸 본문 · 키 · 그때의 사용자 입력(사유 · 직접 고른 참조자 · 대상). 결과가 확정되면 비운다
  // R2-01 · R2-04: epoch = 간직할 때의 계정 정체(D-056) — 다시 보낼 때 대상 · 계정이 그대로인지 견준다
  type Sent = { areaId: string; ver: number; body: Parameters<typeof submitVersion>[3]; key: string; input: string; rev: unknown; epoch: number };
  const unsettled = useRef<Sent | null>(null);
  // 사용자가 실제로 바꾼 값만 — 참조자를 손대지 않았으면(ccPick = null) 기본값이 늦게 와도 같은 입력
  const inputSig = JSON.stringify([h.areaId, h.ver, why.trim(), ccPick]);
  const go = async () => {
    if (running.current || busy || !why.trim()) return;
    /** 보류 · 권한 · 잠금(+ 판정의 막음) — 지금 화면 값으로 본다. 걸리면 안내하고 true(맨 앞 · 판정 뒤 · POST 바로 앞이 같은 안내 — R2-03) */
    const refused = (block: number | null = null): boolean => {
      const { ctl: c, dimWhy: dim } = live.current;
      if (dim) {
        toast(dim, 'danger');
        return true;
      }
      const pre = preSubmit({ hold: c.hold, block, access: c.access, lock: c.lock });
      if (pre.ok) return false;
      toast(pre.text, 'danger', pre.open ? [{ label: '모델 검증 열기', fn: () => live.current.ctl.open('check') }] : undefined);
      if (pre.open) setProblem({ text: pre.text, action: 'check' });
      return true;
    };
    // TPG6F02-R3-01 ②(D-056): 요청을 시작한 계정 정체 — 판정 · 연결 문서를 읽는 사이 바뀌었으면 이 요청은 앞 계정이 시작한 것이라 보내지 않는다
    const startEpoch = identityEpochNow();
    /**
     * POST 바로 앞(새 신청 길 · 간직본 재전송 길 공통): 최신 보류 · 권한 · 잠금(R2-03 · 목업 1509) → 시작한 계정 정체 그대로인가.
     * 지금 화면 값으로 못 하는 이유가 있으면 그 안내가 먼저다(같은 사람의 권한이 빠진 경우 — 이유 없이 끝내지 않는다). 이유가 없는데 정체만 바뀌었으면 조용히 끝낸다.
     */
    const halted = (): boolean => refused() || startEpoch !== identityEpochNow();
    // 보류 · 권한 · 잠금(판정을 기다리지 않는 것) 먼저
    if (refused()) return;
    running.current = true;
    const ticket = token.start();
    setBusy(true);
    setProblem(null);
    try {
      // TPG6F02-R1-05(F-318 · API 계약 §31): 결과를 모르는 신청(처리 중 409 · 응답 유실)이 있고 사용자 입력이 그대로면
      // 실제로 보낸 본문 · 키를 그대로 다시 보낸다 — 화면 값(늦게 온 참조자 기본값 등)으로 본문을 다시 만들지 않는다
      let held = unsettled.current;
      // R2-01 · R2-04(D-056): 간직본을 쓰기 전에 지금 제출 대상(영역 · 버전 · 저장 순번 · rev) · 계정 정체와 견준다 —
      // 다르면(지금 신청할 수 없는 상태 포함) 버리고 새 신청 흐름(판정 → 새 본문 · 새 키)으로. 옛 expectedSeq · 앞 계정의 본문 · 키를 다시 보내지 않는다
      if (held) {
        const now = submitTarget(live.current.ctl.host, live.current.ctl.cur);
        const same = now.ok && now.areaId === held.areaId && now.ver === held.ver && now.expectedSeq === held.body.expectedSeq && now.expectedRev === held.body.expectedRev;
        if (!same || held.epoch !== identityEpochNow()) {
          unsettled.current = null;
          idem.settle({ ok: true, status: 200 });
          held = null;
        }
      }
      let send: Sent;
      if (held && held.input === inputSig) {
        // 간직한 신청을 다시 보내는 길도 POST 바로 앞 확인을 거친다(R2-03 · R3-01 ②)
        if (halted()) return;
        send = held;
      } else {
        // 359 · TPG6F02-02 · R1-02: 지금 순번의 끝까지 읽은 표준 판정으로만 — 없거나 읽는 사이 대상이 바뀌었으면 신청하지 않는다
        const j = await ctl.judgeNow(ticket.current);
        if (!ticket.current()) return;
        if (j.state === 'policy') {
          toast(T.policyFail, 'danger');
          setProblem({ text: T.policyFail, action: 'check' });
          return;
        }
        if (j.state === 'codes') {
          toast(T.codesFail, 'danger');
          setProblem({ text: T.codesFail, action: 'retry' });
          return;
        }
        if (j.state !== 'ready' && j.state !== 'off') {
          const text = j.state === 'moved' ? T.judgeMoved : j.state === 'privacy' ? T.privacyWait : T.judgeWait;
          toast(text, 'danger', [{ label: '모델 검증 열기', fn: () => live.current.ctl.open('check') }]);
          setProblem({ text, action: 'check' });
          return;
        }
        // 361 · R1-01: 연결된 용어 신청을 다시 읽는다 — 그 문서에 이 속성과 이름이 같은 용어 항목이 있고 끝났을 때만 막는다(목업 1516)
        const linksNow = live.current.links;
        const ids = [...new Set(linksNow.map((l) => l.docId))];
        let ended: ReturnType<typeof reqEndedLinks> = [];
        if (ids.length) {
          const fresh = new Map<string, ReqDoc>();
          await Promise.all(
            ids.map(async (id) => {
              const r = await api.call('approvalsGet', { path: { id } }).catch(() => null);
              fresh.set(id, r?.ok ? { step: r.data.step, items: r.data.items } : null);
            }),
          );
          if (!ticket.current()) return;
          ended = reqEndedLinks(linksNow, (id) => fresh.get(id));
        }
        const endedToast = () => toast(reqEndedText(ended.map((x) => x.text)), 'danger');
        // D-091 덧붙임 12: 막음이 모두 끝난 연결 신청의 그 속성뿐이면(판정이 회수 · 반려를 따라와 막음) 반려·회수 안내가 먼저 — 원인이 더 구체적(목업 1510 ~ 1517 화면 결과)
        if (ended.length && j.items && blockOnlyEnded(j.items, ended)) return void (refused() || endedToast());
        // POST 직전: 최신 권한 · 잠금 · 저장 상태 + 그 판정의 막음(목업 1508 ~ 1511 — 다른 막음이 섞이면 막음 안내 + [모델 검증 열기]가 먼저, R1-07)
        if (refused(j.items ? checkCounts(j.items).block : 0)) return;
        if (ended.length) return endedToast();
        // TP2603-02: 경로 · expectedRev · expectedSeq가 같은 작업 버전에서 온 값일 때만 보낸다
        const c2 = live.current.ctl;
        const t = submitTarget(c2.host, c2.cur);
        if (!t.ok) {
          toast(t.text, 'danger');
          await c2.refresh();
          return;
        }
        // R1-02 ③: 판정한 대상(영역 · 버전 · 저장 순번) = 제출할 대상 — 다르면 보내지 않는다(연결 문서를 읽는 사이 저장된 경우 포함)
        if (j.state === 'ready' && (j.target.areaId !== t.areaId || j.target.ver !== t.ver || j.target.seq !== t.expectedSeq)) {
          toast(T.judgeMoved, 'danger');
          return;
        }
        // R2-03(목업 1509) · R3-01 ②: POST 바로 앞 — 연결 문서를 읽는 사이 미저장 편집 · 권한 · 잠금이 바뀌었거나(저장 순번은 그대로여도)
        // 계정 정체가 바뀌었으면 보내지 않는다. 본문 · 키를 만들기 전에 본다 — 앞 계정의 사유 · 참조자로 본문을 만들지 않고 멱등 키도 남기지 않는다
        if (halted()) return;
        const body = { expectedRev: t.expectedRev, expectedSeq: t.expectedSeq, title: `${h.systemName} › ${h.areaName} v${t.ver} 확정`, why: why.trim(), ...(cc.length ? { cc: [...cc] } : {}) };
        // TP2603x-02: 422 항목을 묶을 제출 시점 문서 리비전
        send = { areaId: t.areaId, ver: t.ver, body, key: idem.key(JSON.stringify(body)), input: inputSig, rev: c2.host.items, epoch: identityEpochNow() };
      }
      // 여기부터 POST까지 기다림(await)이 없다 — 위 두 길의 확인이 곧 POST 바로 앞 확인이다
      const t = send;
      const rev = send.rev;
      // R2-01: 보낸 신청은 끊지 않는다 — 응답(성공 · 실패 · 예외)을 받은 뒤에만 다시 읽는다
      let r: Awaited<ReturnType<typeof submitVersion>>;
      unsettled.current = send;
      try {
        r = await submitVersion(api, send.areaId, send.ver, send.body, send.key);
      } catch (e) {
        if (!ticket.current()) return settleStale(t.areaId);
        throw e;
      }
      const out = submitOutcome(r, { systemName: h.systemName });
      // 행위자 거절 — 서버가 처리하지 않았다: 키를 버리고(다음은 새 키) 화면 안내는 내지 않는다 — 셸이 계정을 다시 확인 · 안내(TP3003-02)
      if (out.kind === 'actor') {
        idem.settle({ ok: true, status: 200 });
        unsettled.current = null;
        if (!ticket.current()) return settleStale(t.areaId);
        return;
      }
      // 키는 결과가 확정됐을 때만 버린다 — 응답을 받았으면 화면이 무효화됐어도(닫음 · 대상 바뀜) 같다. 결과 모름(네트워크 · 5xx · 처리 중 409)은 같은 키 유지
      if (out.kind === 'ok') idem.settle(r);
      else if (out.settled) idem.settle({ ok: true, status: 200 });
      if (out.kind === 'ok' || out.settled) unsettled.current = null;
      // 무효화된 요청(닫음 · 대상 바뀜 · A → B → A 포함)은 화면에 반영하지 않는다
      if (!ticket.current()) return settleStale(t.areaId);
      if (out.kind === 'ok') {
        // 357: ‘1단계 담당 n명에게’ — 새 문서의 지금 단계 담당 수(stepApprovers)
        const d = await api.call('approvalsGet', { path: { id: out.docId } }).catch(() => null);
        if (!ticket.current()) return settleStale(t.areaId);
        const n = d?.ok ? (d.data.stepApprovers ?? null) : null;
        toast(submitOkText(out.docId, n), 'info');
        ctl.setServerItems(null);
        ctl.open(null);
        await ctl.refresh();
        return;
      }
      // 358: 그사이 같은 버전이 이미 신청됨(다른 탭) — 서버 응답에 문서 번호가 없어 버전 목록에서 찾아 알린다
      if (reviewDupOf(r)) {
        const list = await fetchVersions(api, t.areaId, { fresh: true }).catch(() => null);
        if (!ticket.current()) return settleStale(t.areaId);
        const now = list?.items.find((v) => v.ver === t.ver);
        toast(dupText(now?.state === 'review' ? now.docId : null), 'danger');
        await ctl.refresh();
        return;
      }
      const act = out.action === 'check' ? { label: '모델 검증 열기', fn: () => live.current.ctl.open('check') } : out.action === 'reload' ? { label: '새로고침', fn: () => (h.onReload ? h.onReload() : window.location.reload()) } : null;
      toast(out.text, 'danger', act ? [act] : undefined);
      if (out.items) ctl.setServerItems(out.items, rev);
      if (out.action) setProblem({ text: out.text, action: out.action });
      if (out.refetch) await ctl.refresh();
    } finally {
      running.current = false;
      if (ticket.current()) setBusy(false);
    }
  };
  const onProblem = () => {
    if (problem?.action === 'check') ctl.open('check');
    else if (problem?.action === 'retry') void go();
    else if (h.onReload) h.onReload();
    else window.location.reload();
  };
  return (
    <aside className="rpanel wide open" id="pn-confirm" aria-labelledby="cf-t">
      <div className="rp-head">
        <div className="t">
          <h2 id="cf-t">모델 확정 신청</h2>
          <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="닫기" onClick={close}>
            <Icon name="x" />
          </button>
        </div>
        <div className="rp-sub" id="cf-sub">
          {h.systemName} › {h.areaName} · v{h.ver}
        </div>
      </div>
      <div className="rp-body">
        <div className="mline">
          <span>
            <b id="cf-rate">{h.stats?.rate != null ? `${h.stats.rate}%` : '—'}</b>준수율
          </span>
          <span>
            <b id="cf-exc">{ex ? ex.length : '—'}</b>예외
          </span>
          <span>
            <b id="cf-diff">{h.stats?.diff ?? (base ? '—' : `엔터티 ${h.entityCount}`)}</b>
            <span id="cf-base">{base ? `v${base} 확정본 대비` : '확정본 대비'}</span>
          </span>
        </div>
        <div className="section-t">
          표준 예외 <span className="badge b-violet">{ex ? ex.length : '—'}</span>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>항목</th>
              <th>사유</th>
            </tr>
          </thead>
          <tbody id="cf-ex">
            {ex?.length ? (
              ex.map((x) => (
                <tr key={x.item}>
                  <td>
                    {x.item} <span className="mono faint">{x.phys}</span>
                  </td>
                  <td className="wrap">{x.why || '—'}</td>
                </tr>
              ))
            ) : (
              <tr className="er">
                <td colSpan={2} className="caption muted">
                  {ex ? '예외 없음' : '—'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="section-t">
          연결된 용어 신청 <span className="badge b-info" id="cf-reqn">{reqUnknown && !seen.length ? '—' : seen.length}</span> <span className="caption muted">신청 중 용어로 준수에 들어간 속성 — 결재자가 확인합니다</span>
        </div>
        <div id="cf-req">
          {seen.length ? (
            <>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>속성</th>
                    <th>용어 신청</th>
                    <th>단계</th>
                  </tr>
                </thead>
                <tbody>
                  {seen.map((l) => {
                    // seen = 상세 조회에 성공한 신청뿐(F-688 ①)
                    const st = docOf(l.docId)?.step ?? null;
                    return (
                      <tr key={`${l.key}-${l.docId}`}>
                        <td>{l.key}</td>
                        <td>
                          <Link className="mono" to={`/approvals?doc=${encodeURIComponent(l.docId)}`}>
                            {l.docId}
                          </Link>
                        </td>
                        <td>{st ? (STEP_NAME[st] ?? st) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="caption muted u-mt-4">진행 중인 용어 신청은 결재 상세에 함께 표시되고, 승인자가 확인해야 승인됩니다. 반려·회수된 신청이 있으면 확정할 수 없습니다.</div>
              {reqUnknown && (
                <div className="caption muted u-mt-4" role="status" id="cf-req-state">
                  {reqState}
                </div>
              )}
            </>
          ) : reqUnknown ? (
            // ‘없음’은 신청이 정말 없을 때만(목업 513 ~ 517) — 조회 중 · 실패는 개별 신청 정보 없이 상태만(TP3017-R1-01)
            <div className="caption muted" role="status" id="cf-req-state">
              {reqState}
            </div>
          ) : (
            <div className="caption muted">없음</div>
          )}
        </div>
        <div className="field u-mt-12">
          <label htmlFor="cf-why">신청 사유 *</label>
          <textarea className="input" id="cf-why" rows={2} placeholder="예: 산출물 관리 테이블 추가에 따른 확정" value={why} onChange={(e) => setWhy(e.target.value)} />
        </div>
        <div className="section-t">결재선</div>
        <div className="approval-line">
          <div className="al-step">
            <span className="pt" />
            <div>
              <b>DA 승인</b> <span className="caption faint">필수</span>
            </div>
          </div>
          {ctl.finalModel && (
            <div className="al-step" id="cf-final">
              <span className="pt" />
              <div>
                <b>최종 승인 (기관 담당자)</b> <span className="caption faint">시스템 설정 사용 중</span>
              </div>
            </div>
          )}
        </div>
        <div className="flex u-mt-8 u-gap-4 cf-ccrow">
          <span className="caption muted">참조</span>
          <span id="cf-ccl" className="flex u-gap-4">
            {cc.length ? (
              cc.map((id) => (
                <button type="button" key={id} className="chip on u-h-28 u-fs-12" data-cc={id} title="빼기" aria-label={`참조자 ${nameOfCc(id)} 빼기`} onClick={() => setCcPick(cc.filter((x) => x !== id))}>
                  {nameOfCc(id)} ✕
                </button>
              ))
            ) : (
              <span className="caption faint">없음</span>
            )}
          </span>
          <button type="button" className="btn ghost sm" id="cf-cc-add" aria-expanded={ccOpen} disabled={!ccLeft.length} onClick={() => setCcOpen((v) => !v)}>
            <Icon name="plus" />
            참조자
          </button>
          <select
            className="input cf-ccsel"
            id="cf-cc"
            aria-label="참조자 고르기"
            hidden={!ccOpen}
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v && !cc.includes(v)) setCcPick([...cc, v]);
              setCcOpen(false);
            }}
          >
            <option value="">참조자 고르기…</option>
            {ccLeft.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
        <div className="banner u-mt-12">
          <Icon name="info" />
          <div>
            신청하면 이 업무 영역은 <b>검토 중</b>이 되어 <b>접속 중인 모든 사람</b>에게 조회 전용으로 바뀝니다. 회수하면 다시 편집할 수 있습니다.
          </div>
        </div>
        {ctl.lock && (
          <div className="banner danger" id="cf-lock" role="alert">
            {ctl.lock}
          </div>
        )}
        {problem && (
          <div className="banner danger u-mt-12" role="alert">
            <Icon name="err" />
            <div className="grow">{problem.text}</div>
            <button type="button" className="btn sm" onClick={onProblem}>
              {problem.action === 'check' ? '모델 검증 열기' : problem.action === 'retry' ? '다시 시도' : '새로고침'}
            </button>
          </div>
        )}
      </div>
      <div className="rp-foot">
        <span className="grow" />
        <button type="button" className="btn" onClick={close}>
          취소
        </button>
        <span className="sr-only" id="cf-go-why">
          {dimWhy ?? ''}
        </span>
        <button
          type="button"
          className={`btn primary${dimWhy ? ' disabled' : ''}`}
          id="cf-go"
          disabled={!why.trim() || busy}
          aria-disabled={dimWhy ? 'true' : undefined}
          aria-describedby={dimWhy ? 'cf-go-why' : undefined}
          title={dimWhy ?? undefined}
          aria-busy={busy || undefined}
          onClick={() => void go()}
        >
          확정 신청
        </button>
      </div>
    </aside>
  );
}
