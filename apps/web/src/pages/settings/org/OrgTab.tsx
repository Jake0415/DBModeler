/**
 * 설정 › 기관 탭 — 이 작업(T-P2-205)은 ‘결재’ 절 최소분만: 사전 신청 최종 승인(#fin-dict) · 자기 승인 허용/비허용(#self-on/#self-off) · 마지막 변경.
 * 목업 settings.html 57 ~ 84줄. 기관 정보는 읽기 전용(설치 때 정한 기관명 — 저장 계약 없음, T-P2-G6F07). 사업 · 결재선 템플릿 · 운영 목표 · 알림(P4)은 그리지 않는다.
 * - 저장 바: 저장하지 않은 변경 n건 · [되돌리기] · [저장] — 계약이 사유를 요구해 저장할 때 사유 창을 한 번 묻는다(목업 저장 바에는 사유 칸이 없음 — 보고)
 * - If-Match = 정책 판(ver). 409면 정책을 다시 받아 내가 고친 칸만 최신 판 위에 다시 얹는다(남이 바꾼 다른 칸은 되돌리지 않음).
 *   같은 칸을 남도 바꿨으면 그 칸은 최신 값으로 두고 다시 확인하라고 알린다(TP2205-01). 느슨해지는 변경(자기 승인 켜기 · 최종 승인 끄기)의 확인 요청(478 ~ 506줄)은 P4 — 바로 저장(202가 감사)
 * - 편집값(draft)은 설정 페이지가 들고 있다 — 탭을 바꿔도 남고, 다른 화면으로 가면 페이지의 확인 창이 묻는다
 */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { ApprovalPolicy } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../../context';
import { ORG_NAME } from '../../../lib/buildInfo';
import { canNow } from '../../../session/access';
import { authRedirect } from '../../../session/authRedirect';
import { failureSentence } from '../../../session/failure';
import { safeReturnTo } from '../../../session/returnTo';
import { inertOutside, trapTab } from '../../../shell/modal';
import { useToast } from '../../../shell/Toast';
import { reasonError } from '../../approvals/apprRules';
import { savedToastText, sysFailure } from '../system/sysRules';
import { useAllUsers } from '../useUsers';
import { finText, lastChangeText, orgChanges, orgDirtyN, orgEdit, orgRebase, orgView, type OrgDraft, type OrgSync } from './orgRules';

export const POLICY_KEY = ['approvals', 'policy'] as const;
/** 기관 사전 이름 — 기관 사전은 하나(화면 전체가 ‘기관 사전’으로 부름) */
export const ORG_DICT_NAME = '기관 사전';
export const ORG_INFO_RO = '기관명은 설치할 때 배포 설정으로 정합니다 — 이 화면에서는 바꿀 수 없습니다';
const hhmm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

class PolicyError extends Error {
  constructor(readonly status: number) {
    super(String(status));
  }
}

function usePolicy() {
  const api = useApi();
  return useQuery<ApprovalPolicy, PolicyError>({
    queryKey: POLICY_KEY,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsGetPolicy', { signal });
      if (!r.ok) throw new PolicyError(r.status);
      return r.data;
    },
  });
}

/** 저장 사유 창 — 목업 askReason(app.js 1475줄)과 같은 꼴 */
function ReasonDialog({ busy, onOk, onClose }: { busy: boolean; onOk: (why: string) => void; onClose: () => void }) {
  const [why, setWhy] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const inRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const a = document.activeElement;
    const back = a instanceof HTMLElement ? a : null;
    inRef.current?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      release();
      if (back?.isConnected) back.focus();
    };
  }, []);
  const err = reasonError(why);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  return (
    <div className="overlay open" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id={`${id}-t`}>결재 정책 저장</h3>
        </div>
        <div className="m-body">
          <p className="caption muted u-mt-0">저장하면 다음 신청부터 적용됩니다. 사유는 감사 로그에 남습니다.</p>
          <label htmlFor={`${id}-in`}>
            변경 사유 <b>*</b>
          </label>
          <textarea className="input" id={`${id}-in`} ref={inRef} rows={3} aria-required="true" value={why} onChange={(e) => setWhy(e.target.value)} />
        </div>
        <div className="m-foot">
          {err && (
            <span className="caption u-danger grow" id={`${id}-e`}>
              {err}
            </span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            className="btn primary"
            aria-disabled={!!err || busy || undefined}
            aria-describedby={err ? `${id}-e` : undefined}
            onClick={() => {
              if (!err && !busy) onOk(why.trim());
            }}
          >
            저장
          </button>
        </div>
      </div>
    </div>
  );
}

export function OrgTab({
  draft,
  setDraft,
  sync,
  setSync,
}: {
  draft: OrgDraft | null;
  setDraft: (d: OrgDraft | null) => void;
  sync: OrgSync;
  setSync: (s: OrgSync) => void;
}) {
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const q = usePolicy();
  const users = useAllUsers(canNow(me, 'users', today));
  const [asking, setAsking] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  /** 저장 중 · 409 뒤 최신 정책을 받는 중 · 받지 못함 — 끝날 때까지 편집 · 되돌리기 · 저장을 잠근다(TP2205-R1-01).
   *  상태는 설정 페이지가 들어 탭을 오가도 남는다(TP2205-R2-01). 요청은 탭이 사라져도 이어 가 페이지 상태를 고친다 */
  const busy = sync?.phase === 'saving';
  const rebasing = sync?.phase === 'rebasing';
  const failed = sync?.phase === 'failed' ? sync : null;
  const locked = sync !== null;
  const toLogin = (r: { status: number; error: Parameters<typeof authRedirect>[1] }) => {
    const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search + loc.hash));
    void nav(to ? to.to : '/login', { replace: true, state: to?.state ?? null });
  };
  /** 409 뒤 — 캐시가 아니라 서버의 최신 판을 직접 받는다. 받지 못하면 캐시 정책을 최신으로 쓰지 않고 잠근 채 [다시 시도](TP2205-R2-01) */
  const resync = async (base: ApprovalPolicy, mine: OrgDraft | null) => {
    setSync({ phase: 'rebasing', base, mine });
    const r = await api.call('approvalsGetPolicy', {});
    if (!r.ok) {
      if (sysFailure(r, 'save').kind === 'session') return toLogin(r);
      return setSync({ phase: 'failed', base, mine });
    }
    // F-363: 복구 중 따로 시작된 일반 정책 조회는 취소한다 — 늦게 실패해도 복구한 화면을 #org-err로 다시 가리지 않게(취소된 조회는 이전 상태로 돌아간다)
    await qc.cancelQueries({ queryKey: POLICY_KEY });
    qc.setQueryData(POLICY_KEY, r.data);
    const rb = orgRebase(base, r.data, mine);
    setDraft(rb.draft);
    setSync(null);
    if (rb.clash.length) toast(`다른 관리자가 ${rb.clash.join(' · ')}도 바꿨습니다. 최신 값을 확인한 뒤 다시 고르세요`, 'info');
  };
  // 화면 우선순위: 복구 상태(확인 중 / 실패 + [다시 시도]) > 일반 조회 오류 > 일반 화면(TP2205-R3-01).
  // 복구 중에는 돌아와서 따로 시작된 일반 조회의 실패를 쓰지 않는다 — 잠금 · 표시는 복구 요청만 푼다(성공하면 캐시를 새 판으로 바꿔 오류도 지워진다)
  const recovering = sync !== null && sync.phase !== 'saving' ? sync : null;
  if (q.error && !recovering) return <div className="pad u-danger" id="org-err">{failureSentence('불러오지 못했습니다')}</div>;
  const p = q.data ?? recovering?.base;
  if (!p) return <div className="pad" aria-busy="true" />;
  const cur = orgView(p, draft);
  const n = orgDirtyN(p, draft);
  const edit = (patch: OrgDraft) => {
    if (locked) return;
    setSaved(null);
    setDraft(orgEdit(p, draft, patch));
  };
  const owners = users.data ? users.data.filter((u) => u.roles.includes('owner') && u.status === 'active').length : null;
  const nameOf = (id: string) => users.data?.find((u) => u.id === id)?.name ?? id;
  const last = lastChangeText(p, nameOf);
  const save = async (why: string) => {
    setSync({ phase: 'saving' });
    const r = await api.call('approvalsUpdatePolicy', { body: { ...cur, why }, headers: { 'If-Match': String(p.ver) } });
    setAsking(false);
    if (r.ok) {
      qc.setQueryData(POLICY_KEY, r.data);
      setDraft(null);
      setSync(null);
      setSaved(hhmm());
      toast(savedToastText(orgChanges(p, r.data), ['기관']), 'success');
      return;
    }
    const x = sysFailure(r, 'save');
    if (x.kind === 'session') {
      setSync(null);
      return toLogin(r);
    }
    // 행위자 거절 — 정책 충돌(409) 복구로 가지 않는다 · 안내는 셸(TP3003-02)
    if (x.kind === 'actor') return setSync(null);
    toast(x.text, 'danger');
    if (r.status !== 409) return setSync(null);
    await resync(p, draft);
  };
  return (
    <div className="set-wrap">
      {/* 기관 정보(SC-40 · 목업 57 ~ 59줄) — 기관 정보 저장 계약이 없어 설치 때 정한 값(배포 설정)을 읽기 전용으로 보인다 */}
      <h3 className="set-sec first">기관 정보</h3>
      <div className="set-row">
        <div className="l">
          <b>기관</b>
          <span>상단 바와 산출물에 표시</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="org-name">기관명</label>
            <input className="input" id="org-name" value={ORG_NAME} readOnly aria-describedby="org-ro" />
          </div>
          <div className="field">
            <label htmlFor="org-dict">기관 사전 이름</label>
            <input className="input" id="org-dict" value={ORG_DICT_NAME} readOnly aria-describedby="org-ro" />
          </div>
        </div>
        <div className="aside">
          <span id="org-ro">{ORG_INFO_RO}</span>
        </div>
      </div>
      <h3 className="set-sec">결재</h3>
      <div className="set-row">
        <div className="l">
          <b>사전 신청 최종 승인</b>
          <span>켜면 DA 승인 뒤 기관 담당자 승인을 거쳐 반영</span>
        </div>
        <div className="flex">
          <label className="flex">
            <input type="checkbox" id="fin-dict" disabled={locked} checked={cur.finalDict} onChange={(e) => edit({ finalDict: e.target.checked })} /> <span id="fin-dict-t">{finText(cur.finalDict, owners)}</span>
          </label>
        </div>
        <div className="aside">
          <span className="lastchg" data-last="결재선">
            {last}
          </span>
          <span>저장하면 다음 신청부터 적용됩니다.</span>
          <span>진행 중인 결재는 신청 당시 결재선을 따릅니다.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>자기 승인</b>
          <span>역할을 겸한 사용자(예: 모델러 · DA)가 자기 신청을 직접 승인할 수 있는지</span>
        </div>
        <div className="self-opt" role="radiogroup" aria-label="자기 승인">
          <label className="flex">
            <input type="radio" name="self-appr" id="self-on" value="1" disabled={locked} checked={cur.selfAppr} onChange={() => edit({ selfAppr: true })} />{' '}
            <span>
              <b>허용</b>(기본) — 사유 필수 · 자기 승인한 문서는 <b>최종 승인을 반드시 거침</b>(신청자 아닌 최종 승인자가 있을 때만) · 이력과 감사 로그에 ‘자기 승인’ 표시
            </span>
          </label>
          <label className="flex">
            <input type="radio" name="self-appr" id="self-off" value="0" disabled={locked} checked={!cur.selfAppr} onChange={() => edit({ selfAppr: false })} />{' '}
            <span>
              <b>비허용</b> — 자기 신청은 같은 단계의 다른 결재자가 승인(직무 분리) · 대기함에도 뜨지 않음
            </span>
          </label>
        </div>
        <div className="aside">
          <span className="lastchg" data-last="자기 승인">
            {last}
          </span>
          <span>결재함의 [자기 승인] 버튼이 이 설정을 따릅니다.</span>
          <a href="/audit">자기 승인 기록 → 감사 로그</a>
        </div>
      </div>
      <div className={`setbar${n || saved || sync ? ' show' : ''}`} id="setbar" role="region" aria-label="저장하지 않은 변경">
        <span id="sb-msg" aria-live="polite">
          {rebasing ? (
            <span className="savest">
              <span className="sdot run" />
              최신 정책을 확인하는 중
            </span>
          ) : failed ? (
            <span className="savest">
              <span className="sdot err" />
              {failureSentence('최신 정책을 확인하지 못했습니다')}
            </span>
          ) : n ? (
            <span className="savest">
              <span className="sdot run" />
              저장하지 않은 변경 <b className="mono">{n}</b>건 · 기관
            </span>
          ) : saved ? (
            <span className="savest">
              <span className="sdot ok" />
              저장됨 · {saved}
            </span>
          ) : null}
        </span>
        <span className="grow" />
        {failed && (
          <button type="button" className="btn" id="sb-retry" onClick={() => void resync(failed.base, failed.mine)}>
            다시 시도
          </button>
        )}
        {n > 0 && (
          <>
            <button
              type="button"
              className="btn"
              id="sb-revert"
              title="저장하지 않은 변경을 마지막 저장값으로 되돌립니다"
              disabled={locked}
              onClick={() => {
                if (locked) return;
                setDraft(null);
                toast('마지막 저장값으로 되돌렸습니다', 'info');
              }}
            >
              되돌리기
            </button>
            <button type="button" className="btn primary" id="sb-save" disabled={locked} onClick={() => setAsking(true)}>
              저장
            </button>
          </>
        )}
      </div>
      {asking && <ReasonDialog busy={busy} onOk={(w) => void save(w)} onClose={() => setAsking(false)} />}
    </div>
  );
}
