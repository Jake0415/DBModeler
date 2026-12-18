/**
 * 시스템 홈(SC-30) — 목업 docs/ux/mockups/system.html. 경로 /system?system=<코드>(없으면 받은 시스템 목록의 첫 시스템 — 상단 바 시스템 고르기는 아직 없다).
 * - 머리: 시스템 이름 · ‘DBMS 버전 · 스키마’ 배지 · 브라우저 제목, [DB 카탈로그](dbcat.view) · [시스템 설정](settings 없으면 숨김) · [시스템 전체 ERD] · [+ 업무 영역](area.create — 숨김 · 흐리게 + 이유)
 * - 요약: 영역 수 · 테이블 · 컬럼(계약 없음 ‘—’) · 명명 템플릿 · 모델 확정 최종 승인(시스템 단위 — 계약 finalModel)
 * - 업무 영역 표(areasList): 이름 링크 → /model?area=<id>(행 빈 곳 클릭도) · 설명 · 상태 배지 · 작업 버전 · 담당 · 행 끝 ⋯ ‘영역 정보 수정’(area.info)
 *   테이블 수 · 준수율 · 미준수 · 예외 · 수정일은 계약에 없어 ‘—’. #area-<id>로 오면 그 행 강조. 작성 상태 칩 + ?ws=
 * - #new → [+ 업무 영역]을 할 수 있을 때만 창(주소의 #new는 지운다), ?area=<id>&act=edit → 영역 정보 수정 창(흐리면 이유 토스트만)
 * - 읽기 실패(조회 범위 밖 403 · 없는 시스템 404 포함)는 CatalogFail 공통 처리
 * - 업무 영역 정리(T-P6-402 · D-094 — AreaLifeDialogs): ⋯ ‘다른 시스템으로 옮기기 · 복제’ · ‘사용 중지…’/‘삭제(30일 보관)…’(area.manage), 모델러는 ‘Admin에게 … 요청…’,
 *   보관함(다시 사용 · 되살리기 · 영구 삭제), 머리 [사용 중인 영역 모두 옮기기 · 복제], ?area=…&act=move|off, 페이지를 열 때 만료 영역 자동 영구 삭제(누가 열든)
 * - 삭제 · 사용 중지한 시스템(BH-system-073): 설정 권한자는 안내와 함께 그대로, 그 밖의 역할은 볼 수 있는 다른 시스템으로 바꾸고 알림
 */
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { ApiClient, Area, Me, System, UserItem } from '@neodb/api-client';
import { canUser } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { canNow, meToActor, rulesCtxFor } from '../../session/access';
import { checkUser, staleUserText, USER_UNKNOWN } from '../../session/userCheck';
import { authRedirect } from '../../session/authRedirect';
import { safeReturnTo } from '../../session/returnTo';
import { DropMenu } from '../../shell/DropMenu';
import { useOpenedSystem } from '../../shell/openedSystem';
import { useIdempotency } from '../../lib/idempotency';
import { Icon } from '../../shell/icons';
import { Reason } from '../../shell/Reason';
import { flashState, useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import {
  NAME_REQUIRED,
  NO_CHANGE,
  WS_CHIPS,
  addAreaAccess,
  areaFailure,
  areaInfoAccess,
  canCreateName,
  createdText,
  editorsOf,
  excelHref,
  filterByWs,
  infoPatch,
  noEditorText,
  ownerOptions,
  readAct,
  readWs,
  areaDay,
  areaWork,
  summaryOf,
  sysBadge,
  sysDocTitle,
  verText,
  withWs,
  type AreaFailure,
  type Ws,
} from './areaRules';
import { CatalogFail, NEED_SCOPE, SCOPE_WHAT } from './CatalogFail';
import { DbcatCell } from './DbcatCell';
import { FormDialog } from './FormDialog';
import { DRAFT_RESTORED, areaDraftKey, draftStore, dropAreaDraft, editDraftOf, keepAreaDraft, restoreEdit, takeAreaDraft, type AreaDraft, type EditDraft } from './areaDraft';
import { sessionExpired } from '../../session/sessionExpiry';
import { areasKey, useAreas, useSystem, useSystems } from './useCatalog';
import { Archive, BulkDialog, LifeMenuItems, MoveDialog, OffDialog, PurgeDialog, RequestDialog, bulkVisible, lifeRole, reqWhyOf, type AfterCopy, type ArchFilter, type LifeMenuAct } from './AreaLifeDialogs';
import { REVIEW_BLOCK, autoPurgedText, guessHistory, sysGoneNote, sysRedirectText } from './areaLife';
import type { AreaArchiveItem, SystemAdmin } from '@neodb/api-client';
import { holdPurgeDate } from '@neodb/domain';
import { useSources } from '../db-catalog/queries';
import { CatalogError } from './useCatalog';
import { type ToastType } from '../../shell/Toast';

/** #area-<id> 해시 풀기 — 깨진 %가 있으면 대상 없음(F-320) */
const safeDecode = (v: string): string | null => {
  try {
    return decodeURIComponent(v);
  } catch {
    return null;
  }
};

// 다른 탭 사용자 확인(checkUser · USER_UNKNOWN · staleUserText)은 session/userCheck로 옮겼다(설정 › 기관 저장도 함께 씀 — BH-settings-038)
export { USER_UNKNOWN };

/** 창이 열려 있는 동안만 true — 닫거나 취소한 뒤 돌아온 확인 · 요청 결과는 버린다(TPG6F07-02) */
function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}
/** 영역 항목 실행 직전 사용자 바뀜(목업 areaActWhy 288) */
const ROLE_CHANGED = '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요';

/**
 * 이 시스템을 편집할 수 있는 사용자(목업 system.html 197 · 141) — 후보 목록 계약이 없어 읽을 수 있는 길로(조정자 답 — T-P2-G6F07 A안, 서버 칸은 F-728):
 * users 권한(Admin) = 사용자 목록 전체, 모델러(model.submit) = 그 영역의 참조자 후보(그 시스템 담당 — 나 제외). 거른 뒤 canUser(model.edit).
 * 판정할 길이 없거나(DA 등) 조회가 실패하면 null — 지어내지 않는다(편집자 없음으로 단정하지 않음)
 */
export async function loadEditors(api: ApiClient, me: Me, today: string, code: string, areaId: string, signal?: AbortSignal): Promise<Array<{ id: string; name: string; org?: string }> | null> {
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  try {
    if (canUser(ctx, actor, 'users')) {
      const all: UserItem[] = [];
      let cursor: string | null = null;
      for (let i = 0; i < 50; i++) {
        const query: { limit: number; cursor?: string } = cursor ? { limit: 200, cursor } : { limit: 200 };
        const r = await api.call('iamListUsers', { query, signal });
        if (!r.ok) return null;
        all.push(...r.data.items);
        if (!r.data.nextCursor || r.data.nextCursor === cursor) return editorsOf(all, code, today);
        cursor = r.data.nextCursor;
      }
      return null;
    }
    if (canUser(ctx, actor, 'model.submit', { system: code })) {
      const r = await api.call('modelVersionsListCcCandidates', { path: { areaId }, signal });
      return r.ok ? editorsOf(r.data.items, code, today) : null;
    }
  } catch {
    return null;
  }
  return null;
}

/** 목업 areaActWhy(app.js 289) — 영역 정보 권한 없음 */
const AREA_INFO_DENIED = '이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)';
/** 후보 500명 넘음(G6F23 truncated) — 목업 근거 없음, 고르기 아래 짧은 안내(T-P2-G6F25 지시) */
const OWNER_TRUNCATED = '후보가 많아 500명까지만 보입니다';
type OwnerCandidates = { kind: 'ok'; items: Array<{ id: string; name: string; org: string }>; truncated: boolean } | { kind: 'forbidden' };

/**
 * 담당 모델러 후보(F-737 — GET /areas/{id}/modeler-candidates, 판정은 서버 담당자 저장과 같음).
 * 403 = 이 영역 정보 권한 없음(고르기 흐리게 + 이유) · 그 밖 실패 = null(지어내지 않음 — 지금 담당 + 나만)
 */
export async function loadOwnerCandidates(api: ApiClient, areaId: string, signal?: AbortSignal): Promise<OwnerCandidates | null> {
  try {
    const r = await api.call('areasListModelerCandidates', { path: { areaId }, signal });
    if (r.ok) return { kind: 'ok', items: r.data.items, truncated: r.data.truncated };
    return r.status === 403 ? { kind: 'forbidden' } : null;
  } catch {
    return null;
  }
}

/** 응답 오류 → 세션이면 로그인 · 403 화면으로, 아니면 문구 */
function useFailHandler() {
  const nav = useNavigate();
  const loc = useLocation();
  return (f: AreaFailure, r: { status: number; error: { code: string; message: string } } | undefined): string | null => {
    if (f.kind === 'actor') return null; // 행위자 거절 — 셸이 안내(TP3003-02)
    if (f.kind !== 'session') return f.text;
    const to = r && authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
    void nav(to ? to.to : '/login', { replace: true, state: to?.state ?? null });
    return null;
  };
}

/**
 * 창이 닫힐 때(F-1203 · D-200) — 세션 만료(401)가 확인됐으면 입력값을 보관하고, 아니면(저장 · 취소 · 다른 화면 · 직접 로그아웃 ·
 * 변경 전용 세션 403 · 일반 로그인 이동) 지운다. 주소가 아니라 만료 표지(session/sessionExpiry)로 판정한다 — 나 확인 401로 셸이
 * 이동보다 먼저 내려가도(주소가 아직 시스템 홈) 보관된다(TP6G7D-02 · 03).
 */
function useKeepOnSessionEnd(userId: string, systemCode: string, read: () => AreaDraft | null, slot: { kind: 'new' } | { kind: 'edit'; areaId: string }) {
  const latest = useRef(read);
  latest.current = read;
  const key = areaDraftKey(userId, systemCode, slot);
  useEffect(
    () => () => {
      const s = draftStore();
      if (!s) return;
      const d = sessionExpired() ? latest.current() : null;
      if (d) keepAreaDraft(s, userId, systemCode, d, Date.now());
      else dropAreaDraft(s, key);
    },
    [key, userId, systemCode],
  );
}

/* ---------- 새 업무 영역 창 ---------- */
function NewAreaDialog({ system, init, onClose }: { system: System; init?: string; onClose: () => void }) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const onFail = useFailHandler();
  const [name, setName] = useState(init ?? '');
  useKeepOnSessionEnd(me.id, system.code, () => (name.trim() ? { kind: 'new', name } : null), { kind: 'new' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // 잠금은 ref로(같은 틱의 연속 클릭도 막음) — 생성 성공 뒤에는 이동(또는 창 닫힘)까지 풀지 않는다(TPG6F07-02)
  const lock = useRef(false);
  const alive = useAlive();
  const idem = useIdempotency();
  const hold = (v: boolean) => {
    lock.current = v;
    if (alive.current) setBusy(v);
  };
  const go = async () => {
    const nm = name.trim();
    if (!canCreateName(nm) || lock.current) return;
    // 다른 탭에서 사용자가 바뀌었으면 만들지 않는다(BH-system-012 · 목업 141 liveRoleChanged → staleRoleToast)
    hold(true);
    const who = await checkUser(api, me);
    if (!alive.current) return; // 확인 중 취소 · 닫힘 — 결과를 버린다
    if (who.kind !== 'same') {
      hold(false);
      if (who.kind === 'session') onFail(who, who);
      else if (who.kind === 'other') toast(staleUserText(who.now), 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
      else toast(USER_UNKNOWN, 'danger');
      return;
    }
    // 실행 직전 다시 판정(NEW-02) — 막히면 만들지 않고 이유 토스트(BH-system-013)
    if (addAreaAccess(me, system, today).state !== 'show') {
      hold(false);
      toast('이 시스템에 업무 영역을 만들 권한이 없습니다', 'danger');
      return;
    }
    const r = await api.call('areasCreate', { path: { code: system.code }, body: { name: nm }, headers: { 'Idempotency-Key': idem.key(JSON.stringify([system.code, nm])) } });
    if (r.ok) {
      // 서버 쓰기 성공의 목록 반영은 창이 닫혀도 항상(TPG6F07-R1-01 · 03) — 알림 · 이동만 열린 창일 때
      void qc.invalidateQueries({ queryKey: areasKey(system.code) });
      if (!alive.current) return;
      // 잠금 · 멱등 키는 그대로 — 이동까지 같은 생성이 다시 나가지 않게
      // 이 시스템을 편집할 수 있는 사람이 없으면 영역은 만들고 경고(BH-system-014 · 목업 141) — 판정할 수 없으면 띄우지 않는다
      // 서버가 응답 noEditor(G6F18 계약 · F-728)를 주면 그 값, 없으면 읽을 수 있는 목록으로 판정(조정자 A안)
      const actor = meToActor(me);
      if (typeof r.data.noEditor === 'boolean') {
        if (r.data.noEditor) toast(noEditorText(system.name), 'danger');
      } else if (!canUser(rulesCtxFor(actor, today), actor, 'model.edit', { system: system.code })) {
        const eds = await loadEditors(api, me, today, system.code, r.data.id);
        if (!alive.current) return; // 후보 조회 중 닫힘 — 알림 · 이동 없음(TPG6F07-R1-01)
        if (eds && !eds.length) toast(noEditorText(system.name), 'danger');
      }
      void nav(`/model?area=${encodeURIComponent(r.data.id)}`, { state: flashState(createdText(nm)) });
      return;
    }
    idem.settle(r);
    hold(false);
    if (!alive.current) return;
    const f = areaFailure(r, 'create');
    const text = onFail(f, r);
    if (text === null) return;
    if (f.kind === 'field') {
      setErr(text);
      document.getElementById('ma-name')?.focus();
    } else toast(text, 'danger');
  };
  return (
    <FormDialog
      id="mo-area"
      title="새 업무 영역"
      focusId="ma-name"
      backTo="#add-area"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <Link className="btn" to={excelHref(name)} id="ma-xls">
            엑셀로 만들기
          </Link>
          <Link className="btn" to="/import">
            DDL로 만들기
          </Link>
          <button type="button" className="btn primary" id="ma-go" disabled={!canCreateName(name) || busy} onClick={() => void go()}>
            만들기
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="ma-name">이름 *</label>
        <input
          className="input"
          id="ma-name"
          placeholder="예: 산출물 관리"
          value={name}
          aria-invalid={err ? true : undefined}
          aria-describedby="ma-name-e"
          onChange={(e) => {
            setName(e.target.value);
            setErr('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void go();
          }}
        />
        <div className="caption u-danger" id="ma-name-e">
          {err}
        </div>
      </div>
      <div className="caption muted">빈 영역(v1 작업 버전)을 만들고 모델 화면으로 엽니다. 테이블 설계 엑셀이 있으면 [엑셀로 만들기], 기존 DB가 있으면 [DDL로 만들기]로 시작합니다.</div>
    </FormDialog>
  );
}

/* ---------- 영역 정보 수정 창 ---------- */
function AreaInfoDialog({ area, system, init, onClose }: { area: Area; system: System; init?: EditDraft; onClose: () => void }) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const qc = useQueryClient();
  const onFail = useFailHandler();
  // 비교 기준(처음 값)과 rev는 한 스냅샷 — 목록이 다시 읽혀도 바뀌지 않고, 409 뒤 최신 값을 읽을 때만 함께 갱신(TP2405-01)
  // 되살림(F-1203 · TP6G7D-01) — 바꾼 칸만 보관 값, 나머지는 지금 영역. 바꾼 칸이 그사이 서버에서도 바뀌었으면 기준 = 보관한 기준 · rev(저장 → 409 충돌 처리)
  const [start] = useState(() => (init ? restoreEdit(area, init) : null));
  const [base, setBase] = useState<Area>(start?.base ?? area);
  const [name, setName] = useState(start?.form.name ?? area.name);
  const [desc, setDesc] = useState(start?.form.description ?? area.description);
  const [owner, setOwner] = useState(start?.form.owner ?? area.owner ?? '');
  useKeepOnSessionEnd(me.id, system.code, () => editDraftOf(area.id, base, { name, description: desc, owner }), { kind: 'edit', areaId: area.id });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useAlive();
  const actor = meToActor(me);
  const meCanEdit = canUser(rulesCtxFor(actor, today), actor, 'model.edit', { system: system.code });
  // 담당 후보 = 서버 후보 API(F-737 · G6F23 — 판정은 담당자 저장과 같음, BH-system-027) — 모르면(null) 지금 담당 + 나
  const cands = useQuery({
    queryKey: ['catalog', 'modeler-candidates', area.id, me.id],
    retry: false,
    staleTime: 30_000,
    queryFn: ({ signal }) => loadOwnerCandidates(api, area.id, signal),
  });
  const cand = cands.data ?? null;
  const ownerDim = cand?.kind === 'forbidden';
  const opts = ownerOptions(base.owner, me, meCanEdit, cand?.kind === 'ok' ? cand.items : null);
  const ownerMore = cand?.kind === 'ok' && cand.truncated;
  const ownerDesc = [ownerDim ? 'ae-owner-why' : '', ownerMore ? 'ae-owner-more' : ''].filter(Boolean).join(' ') || undefined;
  /** 409 뒤 — 최신 영역을 읽어 비교 기준 · rev를 바꾸고, 사용자가 고친 칸만 남긴다(나머지 칸은 최신 값으로) */
  const rebase = async () => {
    const r = await api.call('areasGet', { path: { areaId: area.id } });
    if (!r.ok) return;
    const fresh = r.data;
    setName((v) => (v.trim() === base.name ? fresh.name : v));
    setDesc((v) => (v === base.description ? fresh.description : v));
    setOwner((v) => ((v || null) === base.owner ? (fresh.owner ?? '') : v));
    setBase(fresh);
  };
  const nameErr = (t: string) => {
    setErr(t);
    document.getElementById('ae-name')?.focus();
  };
  const save = async () => {
    if (busy) return;
    if (!name.trim()) return nameErr(NAME_REQUIRED);
    const patch = infoPatch(base, { name, description: desc, owner });
    if (!patch) {
      onClose();
      toast(NO_CHANGE, 'info');
      return;
    }
    setBusy(true);
    // 저장 직전 사용자 확인(TPG6F07-01 · 목업 248 areaWhyLive) — 바뀌었거나 확인 못 하면 보내지 않고 창 · 입력은 그대로
    const who = await checkUser(api, me);
    if (!alive.current) return;
    if (who.kind !== 'same') {
      setBusy(false);
      if (who.kind === 'session') onFail(who, who);
      else toast(who.kind === 'other' ? ROLE_CHANGED : USER_UNKNOWN, 'danger');
      return;
    }
    const r = await api.call('areasUpdateInfo', { path: { areaId: area.id }, body: patch, headers: { 'If-Match': String(base.rev) } });
    // 성공한 저장의 목록 반영은 창이 닫혀도 항상 — 다시 열면 새 값 · 새 rev로 시작(TPG6F07-R1-03 · BH-system-026)
    const synced = r.ok ? qc.invalidateQueries({ queryKey: areasKey(system.code) }) : null;
    if (!alive.current) return;
    if (!r.ok && r.error.code === 'CONFLICT_STALE_REVISION') await rebase();
    setBusy(false);
    if (r.ok) {
      onClose();
      await synced;
      toast(`업무 영역 정보를 바꿨습니다 · ${Object.keys(patch).length}건 · 감사 로그에 기록`, 'success');
      return;
    }
    const f = areaFailure(r, 'save');
    const text = onFail(f, r);
    if (text === null) return;
    if (f.kind === 'field') nameErr(text);
    else {
      toast(text, 'danger');
      if (r.error.code === 'CONFLICT_STALE_REVISION') void qc.invalidateQueries({ queryKey: areasKey(system.code) });
    }
  };
  return (
    <FormDialog
      id="mo-aedit"
      title="영역 정보 수정"
      focusId="ae-name"
      backTo={`#area-${CSS.escape(area.id)} [data-menu-btn]`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="ae-go" disabled={busy} onClick={() => void save()}>
            저장
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="ae-name">이름 *</label>
        <input
          className="input"
          id="ae-name"
          value={name}
          aria-invalid={err ? true : undefined}
          aria-describedby="ae-name-e"
          onChange={(e) => {
            setName(e.target.value);
            setErr('');
          }}
        />
        <div className="caption u-danger" id="ae-name-e">
          {err}
        </div>
      </div>
      <div className="field">
        <label htmlFor="ae-desc">설명</label>
        <textarea className="input" id="ae-desc" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="ae-owner">담당 모델러</label>
        <select
          className="input"
          id="ae-owner"
          value={owner}
          disabled={ownerDim}
          aria-disabled={ownerDim ? 'true' : undefined}
          aria-describedby={ownerDesc}
          title={ownerDim ? AREA_INFO_DENIED : undefined}
          onChange={(e) => setOwner(e.target.value)}
        >
          {opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {ownerDim && (
          <div className="caption muted" id="ae-owner-why">
            {AREA_INFO_DENIED}
          </div>
        )}
        {ownerMore && (
          <div className="caption muted" id="ae-owner-more">
            {OWNER_TRUNCATED}
          </div>
        )}
      </div>
      <div className="caption muted">결재 없이 바로 바뀌고 감사 로그에 남습니다. 다른 영역의 참조 · 결재함에는 새 이름이 보이고, 이미 만든 결재 문서 본문과 확정본에는 당시 이름이 남습니다.</div>
    </FormDialog>
  );
}

/* ---------- 행 끝 ⋯ ---------- */
function AreaMenu({ area, system, onEdit, onAct }: { area: Area; system: System; onEdit: () => unknown; onAct: (a: LifeMenuAct) => void }) {
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const id = useId();
  const acc = areaInfoAccess(me, area, today);
  if (acc.state === 'hidden') return null;
  const dim = acc.state === 'dim' ? acc.reason : null;
  return (
    <DropMenu label={<Icon name="more" />} ariaLabel={`${area.name} 관리`} buttonClass="iconbtn sm" wrapClass="u-rel" role="menu">
      {(close) => (
        <>
          <button
            type="button"
            className={`mi${dim ? ' dim' : ''}`}
            role="menuitem"
            data-aact="edit"
            aria-disabled={dim ? 'true' : undefined}
            aria-describedby={dim ? `${id}-why` : undefined}
            title={dim ?? undefined}
            onClick={() => {
              close();
              if (dim) {
                toast(dim, 'info');
                document.querySelector<HTMLElement>(`#area-${CSS.escape(area.id)} [data-menu-btn]`)?.focus();
                return;
              }
              onEdit();
            }}
          >
            <Icon name="edit" size={14} />
            영역 정보 수정
          </button>
          {dim && <Reason id={`${id}-why`} text={dim} />}
          <LifeMenuItems area={area} system={system} close={close} onAct={onAct} />
        </>
      )}
    </DropMenu>
  );
}

/* ---------- 시스템 홈 ---------- */
type HomeDlg =
  | { kind: 'new' }
  | { kind: 'edit'; id: string }
  | { kind: 'move'; id: string }
  | { kind: 'off'; id: string; after?: AfterCopy }
  | { kind: 'req'; id: string; hist: boolean }
  | { kind: 'purge'; item: AreaArchiveItem }
  | { kind: 'bulk'; first: string };

/** 페이지를 열 때 한 번 — 보관 기간이 지난 삭제 영역 자동 영구 삭제(누가 열든 — BH-system-071 · 목업 purgeExpiredAreas). 실패는 조용히(다음에 다시) */
function usePurgeExpired(code: string, onPurged: (names: string[]) => void) {
  const api = useApi();
  const done = useRef('');
  const cb = useRef(onPurged);
  cb.current = onPurged;
  useEffect(() => {
    if (done.current === code) return;
    done.current = code;
    void api
      .call('areasPurgeExpired', { path: { code } })
      .then((r) => {
        if (r.ok && r.data.count > 0) cb.current(r.data.purged.map((x) => x.name));
      })
      .catch(() => undefined);
  }, [api, code]);
}

function SystemHome({ system }: { system: System }) {
  useOpenedSystem(system.code);
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const q = useAreas(system.code);
  const systems = useSystems();
  const [dlg, setDlg] = useState<HomeDlg | null>(null);
  const [archOpen, setArchOpen] = useState(false);
  const [archFilter, setArchFilter] = useState<ArchFilter>('all');
  /** 정리 끝 — 목록 다시 읽기(보관함 · 미리보기 포함) · 알림 · 보관함 열기(목업 reload + dbm-open-arch) */
  const lifeDone = (msg: string, tone: ToastType, arch?: 'all' | 'del') => {
    setDlg(null);
    void qc.invalidateQueries({ queryKey: areasKey(system.code) });
    toast(msg, tone);
    if (arch) {
      setArchOpen(true);
      setArchFilter(arch);
    }
  };
  usePurgeExpired(system.code, (names) => {
    void qc.invalidateQueries({ queryKey: areasKey(system.code) });
    toast(autoPurgedText(names), 'info');
  });
  useDocTitle(sysDocTitle(system.name));
  const onFail = useFailHandler();
  const add = addAreaAccess(me, system, today);
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const showCat = canUser(ctx, actor, 'dbcat.view', { system: system.code });
  const showSet = canNow(me, 'settings', today);
  const ws = readWs(loc.search);
  const target = loc.hash.startsWith('#area-') ? safeDecode(loc.hash.slice(6)) : null;

  // #new(모델 트리 [+]) — 할 수 있을 때만 창, #new는 지운다(새로고침해도 다시 열리지 않게 — BH-system-018)
  useEffect(() => {
    if (loc.hash !== '#new') return;
    void nav({ pathname: loc.pathname, search: loc.search }, { replace: true });
    if (add.state === 'show') setDlg({ kind: 'new' });
  }, [loc.hash, loc.pathname, loc.search, nav, add.state]);

  // ?area=<id>&act=edit|move|off(모델 트리 영역 메뉴 · 정리 요청 알림) — 영역이 오면 한 번. 흐리면 이유 토스트만(BH-system-052).
  // 보이지 않는 항목은 주소로도 열리지 않는다(R-17 · BH-system-025) — 모델러의 act=off는 [Admin에게 요청] 창(W-7)
  const actRead = readAct(loc.search);
  const actArea = actRead?.area ?? null;
  const actKind = actRead?.act ?? null;
  const areas = q.data;
  const latest = useRef({ loc, nav, me, today, toast });
  latest.current = { loc, nav, me, today, toast };
  useEffect(() => {
    if (!actArea || !areas) return;
    const { loc, nav, me, today, toast } = latest.current;
    const p = new URLSearchParams(loc.search);
    p.delete('area');
    p.delete('act');
    const s = p.toString();
    void nav({ pathname: loc.pathname, search: s ? `?${s}` : '', hash: loc.hash }, { replace: true });
    const a = areas.find((x) => x.id === actArea && !x.off);
    if (!a) return;
    if (actKind === 'edit') {
      const acc = areaInfoAccess(me, a, today);
      if (acc.state === 'show') setDlg({ kind: 'edit', id: a.id });
      else if (acc.state === 'dim') toast(acc.reason, 'info');
      return;
    }
    const role = lifeRole(me, today);
    if (role.admin) {
      if (actKind === 'move') return setDlg({ kind: 'move', id: a.id });
      if (a.version.state === 'review') return toast(REVIEW_BLOCK, 'info');
      return setDlg({ kind: 'off', id: a.id });
    }
    if (role.req && actKind === 'off') {
      const w = reqWhyOf(me, today, a, system);
      if (w) toast(w, 'info');
      else setDlg({ kind: 'req', id: a.id, hist: guessHistory(a) });
    }
  // 주소의 영역 · 영역 목록이 바뀔 때만(창을 열고 다시 그려도 되풀이하지 않게 — 나머지는 latest에서)
  }, [actArea, actKind, areas]);

  useEffect(() => {
    if (target) document.getElementById(`area-${target}`)?.scrollIntoView?.({ block: 'center' });
  }, [target, areas]);

  const live = (areas ?? []).filter((a) => !a.off);

  // 세션 끝 뒤 돌아왔을 때 창 되살림(F-1203 · D-200) — 목록이 온 뒤 한 번. 같은 계정 · 같은 시스템 보관 값만(다른 계정 것은 지움).
  // 새 영역 창은 지금도 만들 수 있을 때, 정보 창은 그 영역이 있고 지금 편집할 수 있을 때만 — 아니면 조용히 버린다
  const [restored, setRestored] = useState<AreaDraft | null>(null);
  const restoreTried = useRef(false);
  const restoreArgs = useRef({ me, today, toast, add, live });
  restoreArgs.current = { me, today, toast, add, live };
  useEffect(() => {
    if (!areas || restoreTried.current) return;
    restoreTried.current = true;
    const s = draftStore();
    if (!s) return;
    const { me, today, toast, add, live } = restoreArgs.current;
    const d = takeAreaDraft(s, me.id, system.code, Date.now());
    if (!d) return;
    const target = d.kind === 'edit' ? live.find((a) => a.id === d.areaId) : undefined;
    const ok = d.kind === 'new' ? add.state === 'show' : !!target && areaInfoAccess(me, target, today).state === 'show';
    if (!ok) return dropAreaDraft(s, areaDraftKey(me.id, system.code, d));
    setRestored(d);
    setDlg(d.kind === 'new' ? { kind: 'new' } : { kind: 'edit', id: d.areaId });
    toast(DRAFT_RESTORED, 'info');
  }, [areas, system.code]);
  const closeDlg = () => {
    setDlg(null);
    setRestored(null);
  };
  const rows = filterByWs(live, ws);
  const sum = summaryOf(system, live.length);
  const setWs = (v: Ws) => void nav({ pathname: loc.pathname, search: withWs(loc.search, v), hash: loc.hash }, { replace: true });
  const onAdd = () => {
    if (add.state === 'dim') {
      toast(add.reason, 'info');
      return;
    }
    setDlg({ kind: 'new' });
  };
  const onRow = (e: MouseEvent, id: string) => {
    const t = e.target as HTMLElement;
    if (t.closest('a, button, .menu, select, input') || (window.getSelection?.()?.toString() ?? '')) return;
    void nav(`/model?area=${encodeURIComponent(id)}`);
  };
  const editArea = dlg?.kind === 'edit' ? live.find((a) => a.id === dlg.id) : undefined;
  const dlgArea = dlg && (dlg.kind === 'move' || dlg.kind === 'off' || dlg.kind === 'req') ? live.find((a) => a.id === dlg.id) : undefined;
  const showBulk = bulkVisible(me, today, live.length, systems.data, system.code);
  /** ⋯ 정리 항목 — 다른 탭에서 사용자가 바뀌었으면 열지 않는다(목업 areaWhyLive) */
  const startLife = async (a: LifeMenuAct) => {
    const who = await checkUser(api, me);
    if (who.kind === 'session') return void onFail(who, who);
    if (who.kind === 'other') {
      toast(ROLE_CHANGED, 'info');
      document.querySelector<HTMLElement>(`#area-${CSS.escape(a.id)} [data-menu-btn]`)?.focus();
      return;
    }
    setDlg(a);
  };
  /** 영역 항목 실행 — 다른 탭에서 사용자가 바뀌었으면 열지 않고 이유 토스트 · ⋯로 초점(BH-system-026 · 목업 areaActWhy 288) */
  const startEdit = async (id: string) => {
    // 열 때는 바뀜만 막는다 — 확인 실패면 열고, 저장 직전에 다시 확인(TPG6F07-01)
    const who = await checkUser(api, me);
    if (who.kind === 'session') return void onFail(who, who);
    if (who.kind === 'other') {
      toast(ROLE_CHANGED, 'info');
      document.querySelector<HTMLElement>(`#area-${CSS.escape(id)} [data-menu-btn]`)?.focus();
      return;
    }
    setDlg({ kind: 'edit', id });
  };

  return (
    <>
      <div className="page-header">
        <h1 id="sys-name">{system.name}</h1>
        <span className="badge" id="sys-badge">
          {sysBadge(system)}
        </span>
        <div className="actions">
          {showCat && (
            <Link className="btn" to={`/db-catalog?system=${encodeURIComponent(system.code)}`} id="sys-cat">
              DB 카탈로그
            </Link>
          )}
          {showSet && (
            <Link className="btn" to={`/settings?sys=${encodeURIComponent(system.code)}#sys`} id="sys-set">
              시스템 설정
            </Link>
          )}
          {showBulk && (
            <button type="button" className="btn" id="bulk-btn" onClick={() => live[0] && setDlg({ kind: 'bulk', first: live[0].id })}>
              사용 중인 영역 모두 옮기기 · 복제
            </button>
          )}
          <Link className="btn" to="/model?sys=1">
            시스템 전체 ERD
          </Link>
          {add.state !== 'hidden' && (
            <>
              <button
                type="button"
                className={`btn primary${add.state === 'dim' ? ' dim' : ''}`}
                id="add-area"
                aria-disabled={add.state === 'dim' ? 'true' : undefined}
                aria-describedby={add.state === 'dim' ? 'add-area-why' : undefined}
                title={add.state === 'dim' ? add.reason : undefined}
                onClick={onAdd}
              >
                <Icon name="plus" />
                업무 영역
              </button>
              {add.state === 'dim' && <Reason id="add-area-why" text={add.reason} />}
            </>
          )}
        </div>
      </div>
      <div className="scroll">
        <div className="pad">
          <dl className="kv sys-kv">
            <dt>업무 영역</dt>
            <dd className="num" id="k-areas">
              {areas ? sum.areas : '—'}
            </dd>
            <dt title="작업본 기준">테이블 · 컬럼</dt>
            <dd className="num" id="k-tc" title="작업본 기준(잠긴 영역은 제출 사본)">
              {sum.tc}
            </dd>
            <dt>명명 템플릿</dt>
            <dd className="mono" id="k-naming">
              {sum.naming}
            </dd>
            <dt>모델 확정 최종 승인</dt>
            <dd id="k-final">
              <span className={system.finalModel ? '' : 'muted'}>{sum.final}</span>
            </dd>
            {showCat && <DbcatCell code={system.code} />}
          </dl>
          <div className="section-t">업무 영역</div>
          <div className="flex u-gap-8 u-mb-8" id="ws-f" role="group" aria-label="작성 상태">
            {WS_CHIPS.map(([k, n]) => (
              <button key={k || 'all'} type="button" className={`chip${ws === k ? ' on' : ''}`} aria-pressed={ws === k} data-ws={k} onClick={() => setWs(k)}>
                {n}
              </button>
            ))}
            <span className="caption muted" id="ws-n">
              {ws && areas ? `${rows.length}개` : ''}
            </span>
          </div>
          <table className="tbl">
            <thead>
              <tr>
                <th>업무 영역</th>
                <th>상태</th>
                <th>작업 버전</th>
                <th>테이블</th>
                <th>준수율</th>
                <th>미준수</th>
                <th>예외</th>
                <th>담당</th>
                <th>수정</th>
                <th>
                  <span className="sr-only">관리</span>
                </th>
              </tr>
            </thead>
            <tbody id="areas" aria-busy={q.isPending || undefined}>
              {rows.map((a) => {
                const b = areaWork(a);
                const vt = verText(a.version);
                const info = areaInfoAccess(me, a, today);
                return (
                  <tr key={a.id} id={`area-${a.id}`} className={`click${target === a.id ? ' area-hl' : ''}`} data-ws={b.ws} onClick={(e) => onRow(e, a.id)}>
                    <td className="wrap">
                      <Link to={`/model?area=${encodeURIComponent(a.id)}`}>
                        <b>{a.name}</b>
                      </Link>
                      {a.description && <div className="caption muted">{a.description}</div>}
                    </td>
                    <td>
                      <span className={`badge${b.cls ? ` ${b.cls}` : ''}`}>{b.t}</span>
                      {b.ws === 'review' && a.reviewDocId && <div className="caption faint mono">{a.reviewDocId}</div>}
                      {b.sub && <div className="caption faint">{b.sub}</div>}
                    </td>
                    <td className="mono">
                      {vt.main} <span className="faint">{vt.sub}</span>
                    </td>
                    <td className="num">{a.tables}</td>
                    <td className="mono">—</td>
                    <td className="num">—</td>
                    <td className="num">—</td>
                    <td>
                      {a.owner ? (
                        (a.ownerName ?? '—')
                      ) : (
                        <>
                          <span className="muted">담당 없음</span>
                          {info.state === 'show' && (
                            <>
                              {' '}
                              <button type="button" className="btn ghost sm" aria-label={`${a.name} 담당 지정`} onClick={() => void startEdit(a.id)}>
                                지정
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </td>
                    <td className="mono">{areaDay(a.submittedAt)}</td>
                    <td className="u-tc">
                      <AreaMenu area={a} system={system} onEdit={() => startEdit(a.id)} onAct={(x) => void startLife(x)} />
                    </td>
                  </tr>
                );
              })}
              {areas && !rows.length && (
                <tr className="er none">
                  <td colSpan={10} className="caption muted u-tc u-p-24">
                    {live.length ? (
                      <>
                        <span className="et">이 상태의 업무 영역이 없습니다</span>{' '}
                        <button type="button" className="btn sm ghost" onClick={() => setWs('')}>
                          전체 보기
                        </button>
                      </>
                    ) : (
                      <span className="et">업무 영역이 없습니다</span>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {q.error ? <CatalogFail error={q.error} onRetry={() => void q.refetch()} /> : null}
          <Archive
            system={system}
            open={archOpen}
            setOpen={setArchOpen}
            filter={archFilter}
            setFilter={setArchFilter}
            onPurge={(item) => setDlg({ kind: 'purge', item })}
            onDone={lifeDone}
          />
          <div className="caption muted u-mt-8">
            상태·버전·준수율은 결재 문서와 모델 판정에서 계산합니다(모델 화면과 같은 값). 준수율이 ‘—’이면 아직 그 영역을 열지 않은 것입니다. 잘못 만든 영역은 행 끝 ⋯에서 이름 · 담당을 고치거나, 다른 시스템으로 옮기거나, 정리합니다 — 이력이 있으면 사용 중지, 없으면 삭제(30일 보관). 정리는 Admin이 하고, 모델러는 ⋯ › [Admin에게 요청]으로 부탁합니다.
          </div>
        </div>
      </div>
      {dlg?.kind === 'new' && <NewAreaDialog system={system} init={restored?.kind === 'new' ? restored.name : undefined} onClose={closeDlg} />}
      {editArea && <AreaInfoDialog area={editArea} system={system} init={restored?.kind === 'edit' && restored.areaId === editArea.id ? restored : undefined} onClose={closeDlg} />}
      {dlg?.kind === 'move' && dlgArea && (
        <MoveDialog
          area={dlgArea}
          system={system}
          systems={systems.data}
          onClose={() => setDlg(null)}
          onCloned={(after) => {
            void qc.invalidateQueries({ queryKey: areasKey(system.code) });
            setDlg({ kind: 'off', id: dlgArea.id, after });
          }}
          onDone={lifeDone}
        />
      )}
      {dlg?.kind === 'off' && dlgArea && <OffDialog key={`${dlgArea.id}-${dlg.after?.cloneId ?? ''}`} area={dlgArea} system={system} after={dlg.after} onClose={() => setDlg(null)} onDone={lifeDone} />}
      {dlg?.kind === 'req' && dlgArea && <RequestDialog area={dlgArea} hist={dlg.hist} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'purge' && <PurgeDialog item={dlg.item} onClose={() => setDlg(null)} onDone={lifeDone} />}
      {dlg?.kind === 'bulk' && (
        <BulkDialog
          system={system}
          firstAreaId={dlg.first}
          onClose={(ran) => {
            setDlg(null);
            if (ran) void qc.invalidateQueries({ queryKey: areasKey(system.code) });
          }}
        />
      )}
    </>
  );
}

/** 삭제(30일 보관) · 사용 중지한 시스템의 홈 — 설정 권한자만(목업 system.html 122 ~ 124 UX4-02): 안내 + [시스템 설정에서 되살리기 · 다시 사용], 업무 영역은 열거나 만들지 않는다 */
function GoneSystemHome({ sa, system }: { sa: SystemAdmin; system?: System }) {
  const s = sa.system;
  useDocTitle(sysDocTitle(s.name));
  const del = sa.state === 'deleted';
  return (
    <>
      <div className="page-header">
        <h1 id="sys-name">{s.name}</h1>
        <span className="badge" id="sys-badge">
          {sysBadge(s)}
        </span>
      </div>
      <div className="scroll">
        <div className="pad">
          <div className="banner warning u-mb-12" role="note">
            <Icon name="warn" />
            <div className="grow">
              <b>{s.name}</b> — {sysGoneNote(del ? 'deleted' : 'stopped')}
              {del && sa.purgeAt ? ` ${holdPurgeDate(new Date(sa.purgeAt)) ?? ''}에 자동으로 영구 삭제됩니다.` : ''} 상단 시스템 목록에서 빠져 있습니다. {del ? '그동안은 시스템 설정에서 되살릴 수 있습니다.' : '시스템 설정에서 다시 쓸 수 있습니다.'}
            </div>
            <Link className="btn sm" to="/settings#sys">
              {del ? '시스템 설정에서 되살리기' : '시스템 설정에서 다시 사용'}
            </Link>
          </div>
          {/* 시스템이 바뀌면 보관함 상태 · 영구 삭제 확인창을 새로(TP6410-RR1-01 — 이전 시스템 영역 id로 삭제하지 않게, 켜진 홈의 SystemHome key와 같은 방식) */}
          {!del && system ? <GoneArchive key={system.code} system={system} /> : null}
        </div>
      </div>
    </>
  );
}

/**
 * 사용 중지한 시스템 홈의 보관함(TP6410-01 — 목업 system.html: SYS_OFF여도 보관함은 그대로).
 * [다시 사용] · [되살리기]는 보관함 응답의 시스템 상태로 흐리게 + 이유(F-1904 · D-196), [영구 삭제]는 그대로
 */
function GoneArchive({ system }: { system: System }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<ArchFilter>('all');
  const [purge, setPurge] = useState<AreaArchiveItem | null>(null);
  const done = (msg: string, tone: ToastType, arch?: 'all' | 'del') => {
    setPurge(null);
    void qc.invalidateQueries({ queryKey: areasKey(system.code) });
    toast(msg, tone);
    if (arch) {
      setOpen(true);
      setFilter(arch);
    }
  };
  return (
    <>
      <Archive system={system} open={open} setOpen={setOpen} filter={filter} setFilter={setFilter} onPurge={setPurge} onDone={done} />
      {purge && <PurgeDialog item={purge} onClose={() => setPurge(null)} onDone={done} />}
    </>
  );
}

/** 경로 /system — ?system=<코드>가 있으면 그 시스템(catalogGetSystem — 범위 밖 403 · 없음 404), 없으면 목록의 첫 시스템 */
export function SystemPage() {
  const loc = useLocation();
  const nav = useNavigate();
  const api = useApi();
  const code = new URLSearchParams(loc.search).get('system');
  // ?area=<id>&act=edit에 system이 없으면(모델 트리 영역 메뉴 — 목업 app.js 3364줄) 영역의 소속 시스템을 먼저 읽어 그 시스템으로 바꿔 끼운다.
  // 권한 판정 · 창 열기는 시스템 홈이 한 번 한다(BH-system-052, TP2405-02). 영역을 못 읽으면 area · act만 지우고 첫 시스템으로
  const resolveArea = !code ? (readAct(loc.search)?.area ?? null) : null;
  const owner = useQuery({
    queryKey: ['catalog', 'area-of', resolveArea ?? ''],
    enabled: !!resolveArea,
    retry: false,
    queryFn: async ({ signal }): Promise<string | null> => {
      const r = await api.call('areasGet', { path: { areaId: resolveArea! }, signal });
      return r.ok ? r.data.systemCode : null;
    },
  });
  const ownerCode = owner.data;
  const ownerDone = owner.isSuccess || owner.isError;
  useEffect(() => {
    if (!resolveArea || !ownerDone) return;
    const p = new URLSearchParams(loc.search);
    if (ownerCode) p.set('system', ownerCode);
    else {
      p.delete('area');
      p.delete('act');
    }
    const s = p.toString();
    void nav({ pathname: loc.pathname, search: s ? `?${s}` : '', hash: loc.hash }, { replace: true });
  }, [resolveArea, ownerDone, ownerCode, loc.pathname, loc.search, loc.hash, nav]);
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const one = useSystem(code);
  // 삭제 · 사용 중지한 시스템(BH-system-073): 삭제는 catalogGetSystem 404, 사용 중지는 200이지만 시스템 목록(사용 중만)에 없다(TP6402-03).
  // 상세가 200이면 조회 범위 안이므로 목록에 없음 = 사용 중지. 설정 권한자는 systemLifeList, 그 밖은 DB 카탈로그 원천 목록의 시스템 상태로 이름을 안다
  const nf = !!code && one.error instanceof CatalogError && one.error.status === 404;
  const list = useSystems((!code && !resolveArea) || nf || (!!code && one.isSuccess));
  // 캐시 목록(방금 만든 시스템이 아직 없을 수 있음)으로 판정하지 않는다 — 다시 읽는 중이면 기다린다
  const inList = !!list.data?.some((s) => s.code === code);
  const offHint = !!code && one.isSuccess && list.isSuccess && !list.isFetching && !inList;
  const gone = nf || offHint;
  const settings = canNow(me, 'settings', today);
  const admin = useQuery({
    queryKey: ['catalog', 'system-admin-of', code ?? ''],
    enabled: gone && settings,
    retry: false,
    queryFn: async ({ signal }): Promise<SystemAdmin | null> => {
      const r = await api.call('systemLifeList', { signal });
      return r.ok ? (r.data.items.find((x) => x.system.code === code) ?? null) : null;
    },
  });
  const actor = meToActor(me);
  const dbcat = useSources(gone && !settings && canUser(rulesCtxFor(actor, today), actor, 'dbcat.view') ? code : null);
  // 이름이 든 알림은 dbcat.view + 조회 범위를 통과한 DB 카탈로그 응답에서만. 사용 중지는 근거(목록에 없음)가 있으니 응답이 없어도 이름 없이 알린다
  const goneSys = dbcat.data?.sys && (dbcat.data.sys.deleted || dbcat.data.sys.off) ? dbcat.data.sys : null;
  const redirect: { name: string | null; state: 'deleted' | 'stopped' } | null = goneSys
    ? { name: goneSys.name || null, state: goneSys.deleted ? 'deleted' : 'stopped' }
    : offHint && !settings && dbcat.fetchStatus !== 'fetching'
      ? { name: null, state: 'stopped' }
      : null;
  const alt = redirect ? (list.data?.find((s) => s.code !== code) ?? null) : null;
  const redirectName = redirect?.name ?? null;
  const redirectState = redirect?.state ?? null;
  useEffect(() => {
    if (!redirectState || !alt) return;
    toast(sysRedirectText(redirectName, redirectState, alt.name), 'info');
    void nav({ pathname: loc.pathname, search: `?system=${encodeURIComponent(alt.code)}` }, { replace: true });
  }, [redirectName, redirectState, alt, toast, nav, loc.pathname]);
  const q = code ? one : list;
  const system: System | undefined = code ? one.data : list.data?.[0];
  if (resolveArea) return <div className="pad" aria-busy="true" />;
  if (gone && settings && admin.data && admin.data.state !== 'active') return <GoneSystemHome sa={admin.data} system={one.data} />;
  // 목록(사용 중 여부)은 기다리지 않는다 — 목록이 늦어도 홈은 그린다(TP2407f-R1-02). 목록이 와서 사용 중지로 판정되면 그때 안내 · 이동으로 바뀐다
  const goneWait = gone && (settings ? admin.isPending : dbcat.fetchStatus === 'fetching' || (!!redirect && (!list.data || !!alt)));
  if (goneWait) return <div className="pad" aria-busy="true" />;
  if (q.error) return <CatalogFail error={q.error} onRetry={() => void q.refetch()} scope={code ? { need: NEED_SCOPE, what: SCOPE_WHAT } : undefined} />;
  if (!system) {
    if (!code && list.data && !list.data.length) return <div className="pad caption muted">등록된 시스템이 없습니다</div>;
    return <div className="pad" aria-busy="true" />;
  }
  return <SystemHome key={system.code} system={system} />;
}
