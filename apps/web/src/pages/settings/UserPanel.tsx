/**
 * 설정 › 사용자 · 역할 오른쪽 패널 — 등록 · 보기/수정 · 계정 관리(목업 settings.html 609 ~ 725줄).
 * - T-P5-005(T-P5-001 계약): 상태의 중지 사유(stopWhy — 634줄) · 역할 변경 요청 띠(668줄 — RoleChangeBanner) · 계정 삭제(삭제 확인 → 확인 띠 → iamDeleteUser, 676 · 744 ~ 748줄) ·
 *   담당 시스템 선택지 = 사용 중지 아닌 시스템 전부 + 꼬리표(userSysTag — 646줄 SYSOPT) · 사용 중지 시스템 안내(648줄) · 저장 · 중지 · 삭제 뒤 결재 공백 경고(751줄 warnGaps)
 * - 양식은 계약에 있는 칸만. 할당 업무 영역(T-P2-605 · 목업 632 ~ 634줄)은 업무 담당자를 골랐을 때만 켠다
 * - T-P4-104: 사업(projectId — 목업 620 · 670줄, N-06) · 역할 확인 대기 띠(623줄) · 저장 전 영향 띠(orgGetRoleImpact — 692 ~ 699줄) ·
 *   확인할 기관 담당자 없음(684줄 · 409 no_confirmer) · 첫 기관 담당자(N-01) · 이름 · 부서 수정 요청(ProfileRequest) · 사용 중지 확인의 결재 n건(714줄).
 *   겸임 · 부여 사유는 받지만 계약에 칸이 없어 서버로 보내지 못한다(서버가 고정 문구로 남김 — F-1374)
 * - 검증: userRules.formProblems → 칸 아래 오류 + 맨 위 요약 한 곳(#uf-sum role=alert) + 첫 오류 칸 포커스(14-user-account-auth 91줄)
 * - 수정은 사용자가 바꾼 칸만(editPatch — 편집 시작 때 양식과 비교, 같은 칸을 그사이 서버도 바꿨으면 충돌로 멈춤), 자기 계정은 역할 · 소속 · 기한 · 조회 범위 · 담당을 흐리게 + 배너 이유, 계정 관리 영역 없음(648 · 654줄)
 * - 서버 오류는 session/iamError 한 곳으로 해석. 사람이 친 값(이름 · 회사 · 부서 · 사유)은 글자로만(FC-03)
 * - 발급(등록 · 비밀번호 초기화)은 설정 페이지의 발급 보관소(issueVault)로 보낸다 — 응답 · 임시 비밀번호 · 목록 캐시 반영을 보관소가 받으므로
 *   이 패널이 그사이 사라져도(목록 오류 · 다시 읽기 · 선택 바뀜) 발급한 값을 버리지 않는다(TP109-03 · 13). 여기에는 값을 남기지 않는다
 * - 기존 계정 저장(PATCH) 성공은 onSaved로 알린다 — 화면이 막아 둔 이동을 이어 가는 것은 이 경우뿐이다(TP109-15)
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authPolicyQuery } from './AuthBar';
import { orgApi, type RoleImpact } from './org/orgApi';
import { ACCT_KIND, ALL_SYSTEMS, ROLES, ROLE_NAME, USER_DELETE_LAST_ADMIN, formatMessage, stoppedSysNote, userDeleteBlocked, userDeleteConfirmText, userDeletedToast, userSysTag, type AccountKind, type Role } from '@neodb/domain';
import { useApi, useToday } from '../../context';
import type { Failed } from '../../session/authError';
import { LAST_ADMIN_ROLE, LAST_ADMIN_STOP, USER_DELETE_BREAK_GLASS, type IamAction } from '../../session/iamError';
import { AUTH_DEFAULTS } from '../../session/pwRules';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import {
  ALL_NOTE,
  AREAS_HINT,
  FIELD_LABEL,
  NO_CONFIRMER_BODY,
  NO_CONFIRMER_HEAD,
  applyProject,
  createBody,
  editPatch,
  emptyForm,
  fmtPhone,
  formOf,
  formProblems,
  impactBody,
  impactLines,
  impactWhy,
  localDay,
  needsImpact,
  pendingBanner,
  pendingToast,
  permLines,
  projectChoices,
  showImpact,
  statusBadges,
  type PendingAdminRequest,
  type UserForm,
  type UpdateUserRequest,
  type UserItem,
} from './userRules';
import { USERS_QUERY_KEY, useIamFailure } from './useUsers';
import { NEW_TARGET, type IssueVault } from './issueVault';
import { useAreaOptions } from './useAreaOptions';
import { PROJECTS_KEY, useProjects } from './org/ProjectsSection';
import { USER_AR_KEY, useUserAdminRequests } from './useUserAdmin';
import { ProfileRequestBanner, RoleChangeBanner } from './ProfileRequest';
import { approvalGapText, deleteCheckKey, useDeleteCheck, useUserSysOptions } from './useUserAcct';
import { useSystems } from '../system/useCatalog';
import { useSystemAdmin } from './system/SysLife';

/** 역할 설명 — 목업 513줄 RD(감리는 목업에 설명이 없다) */
const RD: Partial<Record<Role, string>> = {
  modeler: '모델 편집·사전 신청',
  biz: '할당 영역 업무 검토·담당 시스템 모델 수정·사전 신청',
  da: '1단계 승인·후보 큐',
  owner: '최종 승인',
  admin: '설정·사용자',
};
const SELF_WHY = 'self-why';

export interface PanelProps {
  /** 보기 · 수정할 계정 — 없으면 등록 */
  user: UserItem | null;
  users: readonly UserItem[];
  meId: string;
  systems: readonly string[];
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  /** 발급 보관소 — 등록 · 비밀번호 초기화 요청과 응답(임시 비밀번호)을 받는다 */
  vault: IssueVault;
  /** 기존 계정 저장(PATCH) 성공 */
  onSaved: () => void;
}

/** 사용 중인 Admin 수 — 목업 554줄 adminCount */
/** 삭제 확인 띠의 굵은 머리 — ‘이름(ID) 계정 삭제’(목업 747줄) */
const deleteHead = (u: Pick<UserItem, 'name' | 'id'>) => `${u.name}(${u.id}) 계정 삭제`;
const adminCount = (users: readonly UserItem[]) => users.filter((u) => u.status !== 'stopped' && u.roles.includes('admin')).length;

function Badges({ u, today }: { u: UserItem; today: string }) {
  return (
    <>
      {statusBadges(u, today).map((b) => (
        <span key={b.text} className={`badge${b.cls ? ` ${b.cls}` : ''}`} title={b.title}>
          {b.text}
        </span>
      ))}
    </>
  );
}
export { Badges as StatusBadges };

export function UserPanel({ user, users, meId, systems, onDirty, onCancel, vault, onSaved }: PanelProps) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const today = useToday();
  // 할 수 있는 일의 담당 시스템은 이름으로(BH-settings-120 · 목업 sysNames) — 목록을 못 받으면 코드 그대로
  // 조회 목록(사용 중)에 없는 중지 시스템도 담당 배정이 남을 수 있다 — 중지를 포함하는 관리 목록으로 먼저 찾는다(TP4G6S7-06). 관리 목록을 못 받으면 조회 목록 → 코드
  const sysQ = useSystems(!!user, { passive: true });
  const adminSysQ = useSystemAdmin(!!user);
  const sysName = (c: string) => adminSysQ.data?.find((x) => x.system.code === c)?.system.name ?? sysQ.data?.find((x) => x.code === c)?.name ?? c;
  const failure = useIamFailure();
  const areaOpts = useAreaOptions();
  // 지운(목록에 없는) 영역 할당 — 저장된 할당에만 남은 영역도 칸으로 보여 회수할 수 있게(TP2605-03). 새로 추가는 못 한다(저장된 할당에 있는 것만)
  const goneAreas = areaOpts.data ? (user?.areas ?? []).filter((a) => !areaOpts.data.some((o) => o.id === a)) : [];
  const isNew = user === null;
  // 등록 안내는 기관 인증 방식을 따른다(BH-settings-088) — 막대와 같은 캐시. 못 읽으면 로컬 계정 안내 그대로
  const policyQ = useQuery({ ...authPolicyQuery(api), enabled: isNew });
  const ssoOnly = policyQ.data?.mode === 'sso';
  const self = !!user && user.id === meId;
  const lock = self; // 자기 계정 — 역할 · 소속 · 기한 · 조회 범위 · 담당을 흐리게
  const [base, setBase] = useState<UserForm>(() => (user ? formOf(user) : emptyForm()));
  const [form, setForm] = useState<UserForm>(base);
  const [P, setP] = useState<Record<string, string>>({});
  const [allAck, setAllAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ why: string; err: string; mine: number } | null>(null);
  const focusNext = useRef<string | null>(isNew ? '#uf-org' : null);
  const alive = useRef(true);
  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  const projectsQ = useProjects();
  const reqsQ = useUserAdminRequests(!isNew);
  const sysOptsQ = useUserSysOptions(true);
  const delQ = useDeleteCheck(!isNew && !self ? user.id : null);
  /** 삭제 확인 띠(목업 747줄 ask) */
  const [delAsk, setDelAsk] = useState(false);
  /** 저장 전 영향 띠(목업 692 ~ 699줄) — 사유는 화면에서만 받는다(계약에 칸이 없음 — F-1374) */
  const [preview, setPreview] = useState<{ imp: RoleImpact; why: string; bad: boolean; key: string } | null>(null);
  /** 확인할 기관 담당자가 없음(목업 684줄 · 409 no_confirmer) */
  const [noConf, setNoConf] = useState(false);
  /** 이번 저장에 쓴 영향(확인 요청 알림 문구) */
  const lastImp = useRef<RoleImpact | null>(null);
  // 양식이 바뀌면 띠는 옛 값이므로 지운다
  const formKey = JSON.stringify(form);
  /** 지금 양식(영향 보기 응답이 왔을 때 요청 당시 양식과 같은지 — BH-settings-106 · TP4104-03) */
  const liveForm = useRef(formKey);
  useLayoutEffect(() => {
    liveForm.current = formKey;
  });
  const [seenForm, setSeenForm] = useState(formKey);
  if (formKey !== seenForm) {
    setSeenForm(formKey);
    if (preview) setPreview(null);
    if (noConf) setNoConf(false);
  }

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  // 포커스는 그린 직후 같은 커밋에서(오류 문구와 포커스가 함께 보이게)
  useLayoutEffect(() => {
    const sel = focusNext.current;
    if (!sel) return;
    focusNext.current = null;
    document.querySelector<HTMLElement>(sel)?.focus();
  });
  // 목록을 다시 읽어 같은 계정의 값이 바뀌었고 고치던 것이 없으면 새 값으로
  const savedKey = user ? JSON.stringify(user) : '';
  const [seen, setSeen] = useState(savedKey);
  if (savedKey !== seen) {
    setSeen(savedKey);
    if (user && !dirty) {
      setBase(formOf(user));
      setForm(formOf(user));
    }
  }

  const set = <K extends keyof UserForm>(k: K, v: UserForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const toggleRole = (r: Role, on: boolean) => setForm((f) => ({ ...f, roles: on ? [...f.roles, r] : f.roles.filter((x) => x !== r), viewOnly: on ? false : f.viewOnly }));
  const toggleViewOnly = (on: boolean) => setForm((f) => ({ ...f, viewOnly: on, roles: on ? [] : f.roles }));
  const toggleSys = (c: string, on: boolean) => setForm((f) => ({ ...f, systems: on ? [...f.systems, c] : f.systems.filter((x) => x !== c) }));
  const toggleArea = (a: string, on: boolean) => setForm((f) => ({ ...f, areas: on ? [...f.areas, a] : f.areas.filter((x) => x !== a) }));

  const showProblems = (p: Record<string, string>) => {
    setP(p);
    const first = Object.keys(p)[0];
    if (first)
      focusNext.current =
        first === 'roles'
          ? '#pn-acct input[data-role]:not(:disabled)'
          : first === 'systems'
            ? '#pn-acct input[data-sys]:not(:disabled)'
            : first === 'areas'
              ? '#pn-acct input[data-area]'
              : first === 'project'
                ? '#uf-proj'
                : `#uf-${first}`;
  };
  /** 실패 해석 — 칸이면 그 칸에, 글이면 오류 토스트. 성공이 아니면 false */
  const fail = (r: Failed | undefined, action: IamAction) => {
    const f = failure(r, action);
    // 세션 오류(401 · 변경 전용 세션)를 받으면 발급 보관소도 폐기한다(TP109-16)
    if (f.kind === 'session') vault.dispose();
    if (f.kind === 'field') {
      if (f.field === 'project') void qc.invalidateQueries({ queryKey: PROJECTS_KEY }); // 그사이 끝난 사업 — 선택지를 다시 읽는다
      showProblems({ [f.field]: f.text });
    } else if (f.kind === 'no_confirmer') setNoConf(true);
    else if (f.kind !== 'session' && f.kind !== 'actor') toast(f.text, 'danger'); // actor = 행위자 거절(셸이 안내 — TP3003-02)
  };
  const call = async <T,>(run: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    try {
      return await run();
    } catch {
      return undefined;
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    void qc.invalidateQueries({ queryKey: USER_AR_KEY });
  };
  /** 계정 변경 뒤 결재 공백 경고(목업 751줄 warnGaps — 성공 알림 뒤에 한 번, BH-settings-129 · 137) */
  const warnGaps = async () => {
    const text = await approvalGapText(api);
    if (text) toast(text, 'danger');
  };
  /** 확인 요청으로 간 부분의 알림 — 목업 553줄. 영향을 물었으면 그 confirm, 아니면 저장 결과의 대기 역할 */
  const pendingNote = (name: string, u: UserItem) => {
    const c = lastImp.current?.confirm;
    toast(pendingToast(name, c ? c.roles : (u.pendingRoles ?? []), { systems: !!c?.systems.length, areas: !!c?.areas.length }), 'info');
  };
  const areaName = (id: string) => areaOpts.data?.find((a) => a.id === id)?.name ?? id;

  /**
   * 저장 — 검증 → (수정) 바뀐 것 확인 → 역할 · 담당이 바뀌면 영향 보기(orgGetRoleImpact) → 띠 → [이대로 저장](approved).
   * 확인할 기관 담당자가 없으면 띠 대신 목업 684줄 오류(저장 안 함).
   */
  const onSave = async (approved = false) => {
    if (busy) return;
    const p = formProblems(form, { isNew, users, editingId: user?.id ?? null, allAck, ...(areaOpts.data ? { areaOptions: areaOpts.data } : {}) });
    if (p.systems === ALL_NOTE) setAllAck(true);
    if (Object.keys(p).length) return showProblems(p);
    setP({});
    setNoConf(false);
    /** 수정 저장 본문 — 영향 보기도 이 본문의 기한(until)과 같은 값으로 묻는다(D-137 · TP4104-R01) */
    let editBody: UpdateUserRequest | undefined;
    if (!isNew) {
      const prev = user!;
      if (!self && prev.roles.includes('admin') && !form.roles.includes('admin') && adminCount(users) <= 1) return toast(LAST_ADMIN_ROLE, 'danger');
      const { patch, conflict } = editPatch(base, form, prev, self);
      if (conflict) return toast(formatMessage('error.conflict.state', { action: '저장' }), 'danger');
      if (!Object.keys(patch).length) return toast('바뀐 내용이 없습니다', 'info');
      editBody = patch;
    }
    if (!approved) {
      lastImp.current = null;
      if (needsImpact(user, form, self)) {
        const asked = formKey;
        const r = await call(() => orgApi.roleImpact(api, impactBody(user, form, editBody)));
        if (!alive.current) return;
        // 묻는 사이 양식이 바뀌었으면 옛 양식의 영향 — 버린다(띠 · 확인자 없음 · 저장 모두 하지 않음)
        if (liveForm.current !== asked) return;
        if (!r?.ok) return fail(r, isNew ? 'create' : 'save');
        const imp = r.data;
        lastImp.current = imp;
        if (imp.gate === 'confirm' && imp.confirmers === 0) return setNoConf(true);
        if (showImpact(user, form, imp)) {
          setPreview({ imp, why: '', bad: false, key: asked });
          focusNext.current = impactWhy(imp) ? '#pv-why' : '#pv-yes';
          return;
        }
      }
    }
    return isNew ? create() : update();
  };
  /** 띠의 [이대로 저장] — 사유가 필요한데 비었으면 칸을 빨갛게 + 포커스(목업 704줄) */
  const onYes = () => {
    if (!preview) return;
    // 띠가 본 양식과 지금 양식이 다르면 저장하지 않는다(BH-settings-106) — 다시 [저장]으로 새 영향을 본다
    if (preview.key !== formKey) {
      setPreview(null);
      return;
    }
    if (impactWhy(preview.imp) && !preview.why.trim()) {
      setPreview({ ...preview, bad: true });
      focusNext.current = '#pv-why';
      return;
    }
    setPreview(null);
    void onSave(true);
  };

  const create = async () => {
    // 성공 처리(목록 캐시 · 알림 · 값 보관)는 보관소가 응답을 받을 때 — 이 패널이 그사이 사라져도 한다
    const r = await call(() =>
      vault.issue(NEW_TARGET, 'create', (signal) => api.call('iamCreateUser', { body: createBody(form), signal }), (res) => {
        if (!res.ok) return null;
        const { user: nu, tempPassword, adminRequest } = res.data as typeof res.data & { user: UserItem; adminRequest?: PendingAdminRequest | null };
        // 새 계정을 목록 캐시에 바로 넣는다 — 다시 읽기 전에도 선택이 새 계정에 고정된다(TP109-08)
        qc.setQueryData<UserItem[]>(USERS_QUERY_KEY, (old) => (old && !old.some((u) => u.id === nu.id) ? [...old, nu] : old));
        refresh();
        toast(`${nu.name}(${nu.id}) 계정을 만들었습니다 · 감사 로그에 기록`, 'success');
        if (adminRequest) pendingNote(nu.name, nu);
        return { user: nu, tempPassword };
      }),
    );
    // 보관소가 폐기된 뒤(떠남 · 세션 종료)의 결과는 실패로 알리지 않는다
    if (alive.current && vault.live && !r?.ok) fail(r, 'create');
  };

  const update = async () => {
    const prev = user!;
    const { patch } = editPatch(base, form, prev, self);
    const r = await call(() => api.call('iamUpdateUser', { path: { id: prev.id }, body: patch }));
    if (!alive.current) return;
    if (!r?.ok) return fail(r, 'save');
    const data = r.data as typeof r.data & { user: UserItem; adminRequest?: PendingAdminRequest | null };
    const saved = formOf(data.user);
    setBase(saved);
    setForm(saved);
    setAllAck(false);
    refresh();
    if (data.adminRequest) pendingNote(data.user.name, data.user);
    if (!data.changed) {
      if (!data.adminRequest) toast('바뀐 내용이 없습니다', 'info');
    } else {
      toast(`${r.data.user.name} 정보를 저장했습니다 · 감사 로그에 기록`, 'success');
      void warnGaps();
    }
    onSaved();
  };

  /** 비밀번호 초기화 — 응답 · 값은 보관소가 받는다(창은 보관소에 값이 있으면 그려진다) */
  const reset = async () => {
    const u = user!;
    const r = await call(() =>
      vault.issue(u.id, 'reset', (signal) => api.call('iamResetUserPassword', { path: { id: u.id }, signal }), (res) => {
        if (!res.ok) return null;
        refresh();
        return { user: res.data.user, tempPassword: res.data.tempPassword };
      }),
    );
    if (alive.current && vault.live && !r?.ok) fail(r, 'reset');
  };
  const act = async (kind: 'unlock' | 'resume') => {
    const u = user!;
    const op = kind === 'unlock' ? 'iamUnlockUser' : 'iamResumeUser';
    const r = await call(() => api.call(op, { path: { id: u.id } }));
    if (!alive.current) return;
    if (!r?.ok) return fail(r, kind);
    refresh();
    toast(kind === 'unlock' ? `${u.name} 계정 잠금을 풀었습니다` : `${u.name} 계정을 다시 사용합니다`, 'success');
  };
  /**
   * 사용 중지 확인 띠 — 목업 714줄: 다른 처리자가 없는 결재가 있으면 그 건수(myQueueOf)를 함께 알린다.
   * 건수는 ‘역할을 모두 뺐을 때의 영향’(orgGetRoleImpact roles [])의 orphanDocs — 못 읽으면 그 줄 없이 연다
   */
  const openStop = async () => {
    const u = user!;
    if (u.roles.includes('admin') && adminCount(users) <= 1) return toast(LAST_ADMIN_STOP, 'danger');
    let mine = 0;
    if (u.roles.length && u.systems.length) {
      const r = await call(() => orgApi.roleImpact(api, { userId: u.id, roles: [], systems: [...u.systems] }));
      if (!alive.current) return;
      if (r?.ok) mine = r.data.orphanDocs.length;
    }
    setDelAsk(false);
    setAsk({ why: '', err: '', mine });
    focusNext.current = '#ua-why';
  };
  const confirmStop = async () => {
    const u = user!;
    const why = ask?.why.trim() ?? '';
    if (!why) {
      setAsk({ why: ask?.why ?? '', err: '사유를 입력하세요', mine: ask?.mine ?? 0 });
      focusNext.current = '#ua-why';
      return;
    }
    const r = await call(() => api.call('iamStopUser', { path: { id: u.id }, body: { why } }));
    if (!alive.current) return;
    if (!r?.ok) return fail(r, 'stop');
    setAsk(null);
    refresh();
    toast(`${u.name} 계정을 사용 중지했습니다 · 감사 로그에 기록`, 'success');
    void warnGaps();
  };
  /**
   * [삭제] — 목업 744 ~ 748줄: 이력이 있으면 · 마지막 Admin이면 오류 알림(서버 삭제 확인의 reason), 아니면 확인 띠.
   * 삭제 확인을 아직 못 받았으면 지금 한 번 읽는다(읽지 못하면 띠를 열고 판정은 서버 삭제가 한다 — 409 문구)
   */
  const openDelete = async () => {
    const u = user!;
    let c = delQ.data;
    if (!c) {
      const r = await call(() => api.call('iamGetUserDeleteCheck', { path: { id: u.id } }));
      if (!alive.current) return;
      if (r?.ok) c = r.data;
    }
    if (c?.reason === 'has_history') return toast(userDeleteBlocked(c.history), 'danger');
    // last_admin인데 사용 중 Admin이 대상 말고도 있으면 SSO만 모드의 마지막 비상 로그인 Admin(서버 deleteCheck가 같은 reason으로 묶는다 — TP5005-01)
    if (c?.reason === 'last_admin') return toast(adminCount(users) > 1 ? USER_DELETE_BREAK_GLASS : USER_DELETE_LAST_ADMIN, 'danger');
    setAsk(null);
    setDelAsk(true);
    focusNext.current = '#ua-delyes';
  };
  const confirmDelete = async () => {
    const u = user!;
    const r = await call(() => api.call('iamDeleteUser', { path: { id: u.id }, body: { confirmId: u.id } }));
    if (!alive.current) return;
    setDelAsk(false);
    if (!r?.ok) {
      void qc.invalidateQueries({ queryKey: deleteCheckKey(u.id) });
      return fail(r, 'delete');
    }
    // 지운 계정은 목록에서 바로 뺀다(다시 읽기 전에 패널이 옛 계정을 그리지 않게) — 화면이 다른 계정을 고른다
    qc.setQueryData<UserItem[]>(USERS_QUERY_KEY, (list) => list?.filter((x) => x.id !== u.id));
    refresh();
    toast(userDeletedToast(r.data.name, r.data.id), 'success');
    void warnGaps();
  };

  /** 칸 하나 — 목업 611줄 fld */
  const fld = (k: 'company' | 'org' | 'name' | 'phone' | 'mail', label: string, ph: string) => (
    <div className="ufield">
      <label htmlFor={`uf-${k}`}>
        {label} <b>*</b>
      </label>
      <input
        className={`input${k === 'mail' || k === 'phone' ? ' mono' : ''}`}
        id={`uf-${k}`}
        value={form[k]}
        placeholder={ph}
        autoComplete="off"
        aria-required="true"
        aria-invalid={P[k] ? true : undefined}
        aria-describedby={P[k] ? `ue-${k}` : undefined}
        {...(k === 'phone' ? { inputMode: 'tel' as const, maxLength: 13 } : k === 'mail' ? { type: 'email' } : {})}
        onChange={(e) => set(k, k === 'phone' ? fmtPhone(e.target.value) : e.target.value)}
      />
      <div className="err" id={`ue-${k}`}>
        {P[k]}
      </div>
    </div>
  );
  const lockProps = lock ? { disabled: true, 'aria-describedby': SELF_WHY } : {};
  // 할당 업무 영역은 업무 담당자를 골랐을 때만 켠다(아니면 흐리게 + 이유 = 칸 설명). 이미 고른 영역은 남겨 두어 저장 때 목업 601줄 문구로 막는다
  const bizOn = !lock && form.roles.includes('biz') && !form.viewOnly;
  const err = (k: string) => (
    <div className="err" id={`ue-${k}`}>
      {P[k]}
    </div>
  );
  const kind = form.kind;
  const dflt = kind === 'in' ? '기관 전체' : '담당 시스템만';
  const other = kind === 'in' ? '담당 시스템만' : '기관 전체';
  const sumKeys = Object.keys(P);
  // 사업 선택지 — 끝나지 않은 사업 + 지금 연결된 사업(목업 620줄)
  const projOpts = projectChoices(projectsQ.data ?? [], base.project);
  const curProjGone = !!form.project && !projOpts.some((p) => p.id === form.project);
  // 담당 시스템 선택지 — 받은 목록 + 지금 값 + 사업 대상 시스템(사업을 고르면 그 시스템이 칸에 있어야 한다)
  // 담당 시스템 선택지(목업 533 · 646줄 SYSOPT) — 사용 중지 아닌 시스템 전부(삭제 보관 중은 꼬리표) + 이 계정 · 양식에 남은 코드. 사용 중지 시스템은 담당한 계정에만(안내 648줄)
  const optOf = (c: string) => sysOptsQ.data?.find((o) => o.code === c);
  const mine = new Set([...(user?.systems ?? []), ...form.systems]);
  const sysOpts = [
    ALL_SYSTEMS,
    ...[...new Set([...systems, ...form.systems, ...(projectsQ.data ?? []).flatMap((p) => p.systems), ...(sysOptsQ.data ?? []).filter((o) => o.state !== 'stopped').map((o) => o.code)])]
      .filter((c) => c !== ALL_SYSTEMS && (optOf(c)?.state !== 'stopped' || mine.has(c)))
      .sort(),
  ];
  const sysLabel = (c: string) => {
    const o = optOf(c);
    return o ? `${o.name}${userSysTag(o, today)}` : c;
  };
  const sysNameMap: Record<string, string> = Object.fromEntries((sysOptsQ.data ?? []).map((o) => [o.code, o.name]));
  const stoppedNote = user ? stoppedSysNote(user.systems.filter((c) => optOf(c)?.state === 'stopped').map((c) => optOf(c)!.name)) : null;
  const pendingText = user ? pendingBanner(user, reqsQ.data) : null;
  const whyLabel = preview ? impactWhy(preview.imp) : null;

  let head: ReactNode;
  if (isNew) {
    head = (
      <div className="rp-head">
        <h2>사용자 등록</h2>
        <div className="rp-sub">* 표시는 필수입니다</div>
      </div>
    );
  } else {
    head = (
      <div className="rp-head">
        <h2>
          {user.name}
          {self && <span className="caption muted"> (나)</span>}
        </h2>
        <div className="rp-sub">
          {user.company || '—'} · {user.org || '—'} · <span className="mono">{user.id}</span>
        </div>
      </div>
    );
  }

  return (
    <>
      {head}
      <div className="rp-body">
        {self && (
          <div className="banner warning u-mb-12">
            <i data-ic="warn">
              <Icon name="warn" size={14} />
            </i>
            <div id={SELF_WHY}>
              <b>자기 역할과 계정 상태는 스스로 바꿀 수 없습니다.</b> 연락처는 바꿀 수 있습니다.
            </div>
          </div>
        )}
        {!isNew && <ProfileRequestBanner user={user} self={self} reqs={reqsQ.data} />}
        {!isNew && <RoleChangeBanner user={user} reqs={reqsQ.data} sysNames={sysNameMap} />}
        <div className="usum" id="uf-sum" role="alert">
          {noConf && (
            <div className="banner danger u-mb-12" id="uf-noconf">
              <i data-ic="err">
                <Icon name="err" size={14} />
              </i>
              <div className="caption">
                <b>{NO_CONFIRMER_HEAD}</b> — {NO_CONFIRMER_BODY}
              </div>
            </div>
          )}
          {preview && (
            <div className="banner info u-mb-8" id="uf-preview">
              <i data-ic="info">
                <Icon name="info" size={14} />
              </i>
              <div className="grow caption">
                <b>저장하면 이렇게 바뀝니다</b>
                {impactLines(preview.imp, areaName).map((l) => (
                  <div key={`${l.head ?? ''}${l.text}`} className={`u-mt-4${l.warn ? ' u-warning' : ''}`}>
                    {l.head && <b>{l.head}</b>}
                    {l.text}
                    {l.tail && (
                      <>
                        {' · '}
                        <b>{l.tail}</b>
                      </>
                    )}
                  </div>
                ))}
                {whyLabel && (
                  <>
                    <label className="u-mt-4" htmlFor="pv-why">
                      {whyLabel} <b>*</b>
                    </label>
                    <input
                      className="input"
                      id="pv-why"
                      placeholder="예: 2단계 사업 DA · 소규모 기관 — DA 1명"
                      aria-required="true"
                      aria-invalid={preview.bad || undefined}
                      value={preview.why}
                      onChange={(e) => setPreview({ ...preview, why: e.target.value, bad: false })}
                    />
                  </>
                )}
                <div className="flex u-mt-8">
                  <button className="btn sm" id="pv-no" type="button" onClick={() => setPreview(null)}>
                    취소
                  </button>
                  <span className="grow" />
                  <button className="btn sm primary" id="pv-yes" type="button" disabled={busy} onClick={onYes}>
                    이대로 저장
                  </button>
                </div>
              </div>
            </div>
          )}
          {sumKeys.length > 0 && (
            <div className="banner danger u-mb-12">
              <i data-ic="warn">
                <Icon name="warn" size={14} />
              </i>
              <div>입력을 확인하세요 — {sumKeys.map((k) => FIELD_LABEL[k] ?? k).join(' · ')}</div>
            </div>
          )}
        </div>
        <div className="urow2">
          {fld('company', '회사명', '예: 한국데이터진흥원')}
          {fld('org', '부서명', '예: 데이터정책팀')}
        </div>
        {fld('name', '이름', '')}
        <div className="urow2">
          {fld('phone', '전화번호', '010-1234-5678')}
          {fld('mail', '이메일', 'name@company.co.kr')}
        </div>
        <div className="section-t">로그인 계정</div>
        {isNew ? (
          <>
            <div className="ufield">
              <label htmlFor="uf-id">
                ID <b>*</b>
              </label>
              <input
                className="input mono"
                id="uf-id"
                placeholder="영문 소문자 · 숫자 4~20자"
                autoComplete="off"
                aria-required="true"
                autoCapitalize="off"
                spellCheck={false}
                value={form.id}
                aria-invalid={P.id ? true : undefined}
                aria-describedby={P.id ? 'ue-id' : undefined}
                onChange={(e) => set('id', e.target.value)}
              />
              {err('id')}
              <div className="hint">로그인 때는 대문자로 쳐도 소문자로 읽습니다 · 등록 뒤 바꿀 수 없습니다</div>
            </div>
            <div className="banner u-mt-4">
              <i data-ic="info">
                <Icon name="info" size={14} />
              </i>
              {/* BH-settings-088 · TP6G6B5-03(목업 settings.html 633줄) — SSO만이면 이 시스템의 비밀번호를 만들지 않는다 */}
              {ssoOnly ? (
                <div className="caption">
                  <b>SSO 계정</b>으로 만듭니다 — 이 시스템의 비밀번호는 만들지 않습니다.
                </div>
              ) : (
                <div className="caption">
                  <b>비밀번호는 관리자가 정하지 않습니다.</b> 등록하면 임시 비밀번호(12자)가 만들어져 <b>한 번만</b> 보입니다. 본인에게 직접 전달하세요 — 24시간 안에 첫
                  로그인하고 새 비밀번호로 바꾸게 안내하세요.
                </div>
              )}
            </div>
          </>
        ) : (
          <dl className="kv">
            <dt>ID</dt>
            <dd className="mono">{user.id}</dd>
            <dt>인증</dt>
            <dd>{user.auth === 'sso' ? 'SSO 연동 계정' : 'ID · 비밀번호'}</dd>
            <dt>비밀번호</dt>
            <dd>
              {user.auth === 'sso' ? (
                '—'
              ) : (
                <>
                  {localDay(user.pwAt)} 변경
                  {user.pwTemp && (
                    <>
                      {' · '}
                      <span className="badge b-warning">임시 비밀번호</span>
                    </>
                  )}
                </>
              )}
            </dd>
            <dt>상태</dt>
            <dd>
              <Badges u={user} today={today} />
              {user.status === 'locked' && <span className="caption muted"> 비밀번호 {AUTH_DEFAULTS.lockFails}회 실패</span>}
              {user.status === 'stopped' && user.stopWhy && (
                <>
                  {' '}
                  <span className="caption muted" id="ua-stopwhy">
                    {user.stopWhy}
                  </span>
                </>
              )}
            </dd>
            <dt>등록</dt>
            <dd className="mono">{localDay(user.createdAt)}</dd>
          </dl>
        )}
        <div className="section-t">소속 · 사용 기한</div>
        <div className="urow2">
          <div className="ufield">
            <label htmlFor="uf-kind">
              소속 <b>*</b>
            </label>
            <select className="input" id="uf-kind" value={kind} {...lockProps} onChange={(e) => set('kind', e.target.value as AccountKind)}>
              {(Object.keys(ACCT_KIND) as AccountKind[]).map((k) => (
                <option value={k} key={k}>
                  {ACCT_KIND[k]}
                </option>
              ))}
            </select>
            <div className="hint">내부 직원이 외주 사업을 맡아도 소속은 내부</div>
          </div>
          <div className="ufield">
            <label htmlFor="uf-proj">사업</label>
            <select
              className="input"
              id="uf-proj"
              value={form.project}
              aria-invalid={P.project ? true : undefined}
              {...(lock ? lockProps : P.project ? { 'aria-describedby': 'ue-project' } : {})}
              onChange={(e) => {
                const p = projOpts.find((x) => x.id === e.target.value) ?? null;
                setForm((f) => applyProject(f, p, isNew));
              }}
            >
              <option value="">— 없음</option>
              {projOpts.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name} (~{p.to})
                </option>
              ))}
              {curProjGone && <option value={form.project}>{form.project}</option>}
            </select>
            {err('project')}
          </div>
        </div>
        <div className="urow2">
          <div className="ufield">
            <label htmlFor="uf-until">
              사용 기한 {kind !== 'in' && <b>*</b>}
            </label>
            <input
              className="input mono"
              type="date"
              id="uf-until"
              value={form.until}
              aria-invalid={P.until ? true : undefined}
              {...(lock ? lockProps : P.until ? { 'aria-describedby': 'ue-until' } : {})}
              onChange={(e) => set('until', e.target.value)}
            />
            {err('until')}
          </div>
          <div className="ufield">
            <span className="u-label">조회 범위</span>
            <div className="caption" id="uf-scope-t">
              <b>{form.scx ? other : dflt}</b> {form.scx ? <span className="badge b-warning">예외</span> : <span className="faint">— {ACCT_KIND[kind]} 기본</span>}
            </div>
            <label className="flex caption">
              <input type="checkbox" id="uf-scx" checked={form.scx} {...lockProps} onChange={(e) => set('scx', e.target.checked)} /> <span>예외: {other} 조회</span>
            </label>
            {form.scx && (
              <input
                className="input u-mt-4"
                id="uf-scwhy"
                placeholder="예외 사유"
                aria-label="조회 범위 예외 사유"
                value={form.scwhy}
                aria-invalid={P.scwhy ? true : undefined}
                {...(lock ? lockProps : P.scwhy ? { 'aria-describedby': 'ue-scwhy' } : {})}
                onChange={(e) => set('scwhy', e.target.value)}
              />
            )}
            {err('scwhy')}
          </div>
        </div>
        {pendingText && (
          <div className="banner info u-mt-4" id="uf-pending">
            <i data-ic="info">
              <Icon name="info" size={14} />
            </i>
            <div className="caption">
              <b>역할 확인 대기</b> — {pendingText} · 기관 담당자가 확인하면 적용됩니다
            </div>
          </div>
        )}
        <div className="section-t">
          역할 <span className="caption muted">여러 개 선택 가능 · DA · 기관 담당자 · Admin · 감리를 새로 주면 기관 담당자 확인</span>
        </div>
        <div role="group" aria-labelledby="ul-roles" aria-describedby="ue-roles">
          <span id="ul-roles" className="sr-only">
            역할
          </span>
          {ROLES.map((r) => (
            <label className="flex u-mb-8" key={r}>
              <input type="checkbox" data-role={r} checked={form.roles.includes(r)} {...lockProps} onChange={(e) => toggleRole(r, e.target.checked)} /> <span className="rname">{ROLE_NAME[r]}</span>{' '}
              <span className="caption faint">{RD[r] ?? ''}</span>
            </label>
          ))}
          <label className="flex u-mb-8">
            <input type="checkbox" id="uf-viewonly" checked={form.viewOnly} {...lockProps} onChange={(e) => toggleViewOnly(e.target.checked)} /> 조회만{' '}
            <span className="caption faint">역할 없이 모델·사전을 보기만</span>
          </label>
        </div>
        {err('roles')}
        <div className="section-t">담당 시스템</div>
        <div className="flex u-wrap usys" role="group" aria-label="담당 시스템" aria-describedby="ue-systems">
          {sysOpts.map((c) => (
            <label className="flex caption" key={c}>
              <input type="checkbox" data-sys={c} checked={form.systems.includes(c)} {...lockProps} onChange={(e) => toggleSys(c, e.target.checked)} /> {sysLabel(c)}
            </label>
          ))}
        </div>
        {stoppedNote && (
          <div className="caption muted" id="uf-stoppedsys">
            {stoppedNote}
          </div>
        )}
        {err('systems')}
        <div className="section-t">
          할당 업무 영역 <span className="caption muted" id="uh-areas">{AREAS_HINT}</span>
        </div>
        <div
          className="flex u-wrap usys"
          role="group"
          aria-label="할당 업무 영역"
          aria-describedby={bizOn ? 'ue-areas' : 'ue-areas uh-areas'}
          {...(bizOn ? {} : { 'aria-disabled': true })}
        >
          {(areaOpts.data ?? []).map((a) => (
            <label className="flex caption" key={a.id}>
              <input type="checkbox" data-area={a.id} checked={form.areas.includes(a.id)} disabled={lock || !bizOn} onChange={(e) => toggleArea(a.id, e.target.checked)} /> {a.systemName} › {a.name}
            </label>
          ))}
          {goneAreas.map((id) => (
            <label className="flex caption" key={id} title={`영역 id ${id}`}>
              <input type="checkbox" data-area={id} data-area-gone="" checked={form.areas.includes(id)} disabled={lock || !bizOn} onChange={(e) => toggleArea(id, e.target.checked)} /> 삭제된 영역{' '}
              <span className="muted">({id.slice(0, 8)})</span>
            </label>
          ))}
          {areaOpts.isError && <span className="caption muted">업무 영역 목록을 불러오지 못했습니다</span>}
          {areaOpts.data && !areaOpts.data.length && <span className="caption muted">등록된 업무 영역이 없습니다</span>}
        </div>
        {err('areas')}
        {!isNew && (
          <>
            <div className="section-t">
              할 수 있는 일 <span className="caption muted">권한표 기준 · 저장된 역할과 담당 시스템</span>
            </div>
            <ul className="caption ucan">
              {permLines(user, today, sysName).map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </>
        )}
        {!isNew && !self && (
          <div className="dz">
            <div className="section-t u-mt-0">계정 관리</div>
            <div className="flex u-wrap u-gap-8">
              {user.auth !== 'sso' && (
                <button className="btn sm" id="ua-reset" type="button" disabled={busy} aria-busy={busy || undefined} onClick={() => void reset()}>
                  비밀번호 초기화
                </button>
              )}
              {user.status === 'locked' && (
                <button className="btn sm" id="ua-unlock" type="button" disabled={busy} onClick={() => void act('unlock')}>
                  잠금 해제
                </button>
              )}
              {user.status === 'stopped' ? (
                <button className="btn sm" id="ua-resume" type="button" disabled={busy} onClick={() => void act('resume')}>
                  다시 사용
                </button>
              ) : (
                <button className="btn sm" id="ua-stop" type="button" disabled={busy} onClick={() => void openStop()}>
                  사용 중지
                </button>
              )}
              <button className="btn sm danger" id="ua-del" type="button" disabled={busy} onClick={() => void openDelete()}>
                삭제
              </button>
            </div>
            {delQ.data && (
              <div className="caption muted u-mt-8" id="ua-delhint">
                {delQ.data.hint}
              </div>
            )}
            <div id="ua-ask">
              {delAsk && (
                <div className="banner warning u-mt-8" id="ua-delask">
                  <i data-ic="warn">
                    <Icon name="warn" size={14} />
                  </i>
                  <div className="grow">
                    {/* 목업 747줄 — 굵게 ‘이름(ID) 계정 삭제’ + 나머지(domain userDeleteConfirmText와 같은 글) */}
                    <b>{deleteHead(user)}</b>
                    {userDeleteConfirmText(user.name, user.id).slice(deleteHead(user).length)}
                    <div className="flex u-mt-8">
                      <button className="btn sm" id="ua-delno" type="button" onClick={() => setDelAsk(false)}>
                        취소
                      </button>
                      <span className="grow" />
                      <button className="btn sm danger" id="ua-delyes" type="button" disabled={busy} onClick={() => void confirmDelete()}>
                        삭제
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {ask && (
                <div className="banner warning u-mt-8">
                  <i data-ic="warn">
                    <Icon name="warn" size={14} />
                  </i>
                  <div className="grow">
                    <b>{user.name} 계정 사용 중지</b> — 로그인이 막히고, 이력은 그대로 남습니다.
                    {ask.mine > 0 && (
                      <>
                        {` 지금 이 사람의 역할로 처리할 결재가 ${ask.mine}건 있습니다 — `}
                        <b>자동으로 넘어가지 않으니</b> 중지 전에 처리하거나 결재선의 담당자를 바꾸세요.
                      </>
                    )}{' '}
                    열려 있는 세션은 바로 끝납니다.
                    <div className="field u-mt-8">
                      <label htmlFor="ua-why">사유 *</label>
                      <input
                        className="input"
                        id="ua-why"
                        placeholder="예: 퇴사 · 전출 · 휴직"
                        aria-describedby="ua-whyerr"
                        value={ask.why}
                        onChange={(e) => setAsk({ ...ask, why: e.target.value })}
                      />
                      <div className="err u-fs-12 u-danger" id="ua-whyerr" role="alert">
                        {ask.err}
                      </div>
                    </div>
                    <div className="flex u-mt-8">
                      <button className="btn sm" id="ua-no" type="button" onClick={() => setAsk(null)}>
                        취소
                      </button>
                      <span className="grow" />
                      <button className="btn sm danger" id="ua-yes" type="button" disabled={busy} onClick={() => void confirmStop()}>
                        사용 중지
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="rp-foot">
        {isNew && (
          <button className="btn" id="uf-cancel" type="button" disabled={busy} onClick={onCancel}>
            취소
          </button>
        )}
        <span className="grow" />
        <button className="btn primary sm" id="uf-save" type="button" aria-busy={busy || undefined} onClick={() => void onSave()}>
          {isNew ? '등록' : self ? '내 정보 저장' : `${user.name} 저장`}
        </button>
      </div>
    </>
  );
}
