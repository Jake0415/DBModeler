/**
 * 설정 › 기관 › 사업 · 외부 계정(N-03 · R-09 · R-10 — T-P4-103). 목업 settings.html drawProj · openPjEnd(768 ~ 816줄).
 * - 사업 표: 사업 · 용역사 · 구분 · 기간(종료일 칸 — 바꾸면 기간 연장) · 대상 시스템 · 계정 · [사업 종료…]. 30일 안 ‘D-n’, 끝난 사업 ‘끝남’ + 칸 흐림 · 버튼 없음
 * - 종료일 바꾸기: 시작일보다 앞 · 빈 값이면 거절 후 원래 값. 올바르면 ‘사업 기간 변경’ 확인 → orgUpdateProject(If-Match rev)
 * - 사업 추가: 사업명 · 용역사 · 구분 · 시작일 · 종료일, 대상 시스템 = 지금 상단 바에서 고른 시스템 → orgCreateProject
 * - 사업 종료 창: close-plan(중지할 외부 계정 · 내부 계정 · 인계할 일 · 인수자) → orgCloseProject(인계 → 일괄 중지, 한 트랜잭션 — 막히면 409 detail.reason)
 * 저장 바와 무관하게 바로 적용된다(목업 그대로 — 감사 로그에 남음).
 */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ACCT_KIND, ROLE_NAME } from '@neodb/domain';
import { useApi, useMeData, useOrgToday, useToday } from '../../../context';
import { canNow } from '../../../session/access';
import { failureSentence } from '../../../session/failure';
import { ConfirmDialog } from '../../../shell/ConfirmDialog';
import { inertOutside, trapTab } from '../../../shell/modal';
import { useToast } from '../../../shell/Toast';
import { useCurrentSystem } from '../../../shell/openedSystem';
import { useSystems } from '../../system/useCatalog';
import { USERS_QUERY_KEY } from '../useUsers';
import { orgApi, type Project, type ProjectClosePlan } from './orgApi';
import {
  KIND_NAME, PJ_ADD_ERR, PJ_NO_HEIR, PJ_TO_ERR, pjAddDoneText, pjAddOk, pjBadge, pjCloseCheck, pjCloseConflictText, pjCloseDoneText, pjToConfirmBody, pjToDoneText, pjToOk,
} from './projRules';

export const PROJECTS_KEY = ['org', 'projects'] as const;
type Fail = { ok: false; status: number; error: { code: string; message: string; field?: string; detail?: unknown } };
const STALE = '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요';
const detailOf = (r: Fail) => (r.error.detail && typeof r.error.detail === 'object' ? (r.error.detail as { reason?: string; docs?: string[] }) : {});
/** 실패 문구 — 403 · 409 갈래, 그 밖은 서버 문구 또는 일반 문장 */
function failText(r: Fail, head: string): string {
  if (r.status === 403) return 'Admin만 할 수 있습니다 — 권한이 바뀌었으면 새로고침하세요';
  if (r.error.code === 'CONFLICT_STALE_REVISION') return STALE;
  if (r.status === 400 && r.error.message) return r.error.message;
  return failureSentence(head);
}

/** 사업 목록(기관 탭 사업 표 · 사용자 양식의 사업 고르기가 같은 캐시를 쓴다 — T-P4-104) */
export function useProjects(enabled = true) {
  const api = useApi();
  return useQuery<Project[], Fail>({
    queryKey: PROJECTS_KEY,
    enabled,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await orgApi.listProjects(api, signal);
      if (!r.ok) throw r as Fail;
      return r.data.items;
    },
  });
}

/** 사업 종료 창 — 제출 중에는 취소 · Esc · 입력을 잠그고, 결과는 onDone(제출한 사업 id)로만 알린다(TP4103-02) */
function CloseDialog({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: (id: string) => void }) {
  const api = useApi();
  const toast = useToast();
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const whyRef = useRef<HTMLInputElement>(null);
  const [key] = useState(() => orgApi.newKey());
  const plan = useQuery<ProjectClosePlan, Fail>({
    queryKey: ['org', 'close-plan', project.id],
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const r = await orgApi.closePlan(api, project.id);
      if (!r.ok) throw r as Fail;
      return r.data;
    },
  });
  const [pick, setPick] = useState<string[] | null>(null);
  const [heir, setHeir] = useState<string | null>(null);
  const [why, setWhy] = useState(`${project.name} 종료`);
  const [busy, setBusy] = useState(false);
  const p = plan.data;
  const picked = pick ?? p?.stop.map((u) => u.id) ?? [];
  const heirNow = heir ?? p?.heirs[0]?.id ?? null;
  useLayoutEffect(() => {
    const a = document.activeElement;
    const back = a instanceof HTMLElement ? a : null;
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    boxRef.current?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      release();
      if (back?.isConnected) back.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (!busy) onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  const cancel = () => {
    if (!busy) onClose();
  };
  const go = async () => {
    if (!p || busy) return;
    const c = pjCloseCheck({ pick: picked, why, heir: heirNow, work: p });
    if (!c.ok) {
      if (c.field === 'why') whyRef.current?.focus();
      if (c.text) toast(c.text, 'danger');
      return;
    }
    setBusy(true);
    const r = await orgApi.closeProject(api, project.id, { pick: picked, heir: heirNow, why: why.trim() }, p.project.rev, key);
    setBusy(false);
    if (r.ok) {
      toast(pjCloseDoneText(project.name, r.data.stopped.length, r.data.docs + r.data.areas + r.data.batches), 'success');
      onDone(project.id);
      return;
    }
    const f = r as Fail;
    const d = detailOf(f);
    const t = f.error.code === 'CONFLICT_STATE' ? pjCloseConflictText(d.reason, d.docs ?? []) : null;
    toast(t ?? failText(f, '사업을 종료하지 못했습니다'), 'danger');
    if (d.reason === 'project_ended' || f.error.code === 'CONFLICT_STALE_REVISION') onDone(project.id);
  };
  const kindOf = (k: string) => ACCT_KIND[k as keyof typeof ACCT_KIND] ?? k;
  const rolesOf = (rs: readonly string[]) => rs.map((x) => ROLE_NAME[x as keyof typeof ROLE_NAME] ?? x).join('·');
  return (
    <div className="overlay open" id="mo-pjend" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} onKeyDown={onKey}>
      <div className="modal wide">
        <div className="m-head">
          <h3 id={`${id}-t`}>사업 종료 — {project.name}</h3>
        </div>
        <div className="m-body" id="pje-body" aria-busy={plan.isPending || undefined}>
          {plan.error ? (
            <p className="u-danger">{failText(plan.error, '종료 계획을 불러오지 못했습니다')}</p>
          ) : !p ? null : (
            <ol className="pje">
              <li>
                <b>중지할 외부 계정 {p.stop.length}명</b>
                <div className="caption">
                  {p.stop.length
                    ? p.stop.map((u) => (
                        <label className="flex" key={u.id}>
                          <input
                            type="checkbox"
                            data-pje-u={u.id}
                            checked={picked.includes(u.id)}
                            disabled={busy}
                            onChange={(e) => setPick(e.target.checked ? [...picked, u.id] : picked.filter((x) => x !== u.id))}
                          />{' '}
                          {u.name} <span className="mono faint">{u.id}</span> · {kindOf(u.kind)} · {rolesOf(u.roles) || '조회만'}
                        </label>
                      ))
                    : '없음'}
                  {p.inner.length > 0 && (
                    <div className="u-mt-4">
                      내부 계정 {p.inner.length}명({p.inner.map((u) => u.name).join(', ')})은 중지하지 않고 <b>사업 연결만 풉니다</b>.
                    </div>
                  )}
                </div>
              </li>
              <li>
                <b>인계할 일</b>
                <div className="caption">
                  {p.docs.length ? `진행 중 신청 ${p.docs.length}건 — ${p.docs.map((d) => `${d.id} ${d.title}`).join(' · ')}` : '진행 중 신청 없음'}
                  <br />
                  {p.areas.length ? `업무 영역 담당 ${p.areas.length}곳 — ${p.areas.map((a) => a.name).join(' · ')}` : '맡은 업무 영역 없음'}
                  <br />
                  {p.batches.length ? `엑셀 묶음 ${p.batches.length}개 — ${p.batches.map((b) => b.file).join(' · ')}` : '남은 엑셀 묶음 없음'}
                  <br />
                  <span className="faint">후보 큐의 발생 기록은 신청자 이름 그대로 남고, DA가 판단합니다.</span>
                </div>
                {p.docs.length > 0 && <div className="caption u-mt-4">진행 중 신청은 인수자에게 넘어갑니다(이력에 인계 · 원래 신청자 보존). 거둘 것은 인수자가 결재함에서 회수합니다.</div>}
              </li>
              <li>
                <b>인수자</b> <span className="caption muted">대상 시스템({p.project.systems.join(', ')})을 편집할 수 있는 내부 모델러</span>{' '}
                <select className="input u-w-150" id="pje-to" aria-label="인수자" disabled={busy} value={heirNow ?? ''} onChange={(e) => setHeir(e.target.value || null)}>
                  {p.heirs.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {rolesOf(u.roles)}
                    </option>
                  ))}
                </select>
                {!p.heirs.length && <span className="u-danger caption"> {PJ_NO_HEIR}</span>}
              </li>
              <li>
                <b>일괄 중지</b>
                <div className="field u-mt-4">
                  <label htmlFor="pje-why">
                    종료 사유 <b>*</b>
                  </label>
                  <input className="input" id="pje-why" ref={whyRef} placeholder="사유 (예: 2단계 사업 종료 · 검수 완료)" disabled={busy} value={why} onChange={(e) => setWhy(e.target.value)} />
                </div>
                <div className="caption muted">중지된 계정의 이력 · 결재 기록은 그대로 남고, 사업은 ‘끝남’으로 저장돼 계정 양식에서 더 고를 수 없습니다.</div>
              </li>
            </ol>
          )}
        </div>
        <div className="m-foot">
          <button type="button" className="btn" aria-disabled={busy || undefined} onClick={cancel}>
            취소
          </button>
          <span className="grow" />
          <button type="button" className="btn danger" id="pje-go" aria-disabled={!p || busy || undefined} onClick={() => void go()}>
            인계하고 계정 일괄 중지
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProjectsSection() {
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  /** 사업 D-n · 끝남 배지는 기관 날짜(KST)로 센다 — 브라우저 시간대가 달라도 같은 날(F-1536 · TP5004-01) */
  const orgDay = useOrgToday();
  const toast = useToast();
  const q = useProjects();
  const systems = useSystems(true, { passive: true }).data;
  const curCode = useCurrentSystem();
  const cur = systems?.find((s) => s.code === curCode);
  const canClose = canNow(me, 'users', today);
  const [ask, setAsk] = useState<{ p: Project; to: string } | null>(null);
  const [closing, setClosing] = useState<Project | null>(null);
  /** 종료일 변경 요청 중인 사업들 — 응답까지 그 행 종료일 칸을 잠근다(TP4103-06). 사업 ID별로 따로(TP4103-R03) */
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  /** 종료일 칸을 원래 값으로 다시 그리기(거절 · 취소) */
  const [reset, setReset] = useState(0);
  const [form, setForm] = useState({ name: '', vendor: '', kind: 'out' as 'out' | 'aud', from: '', to: '' });
  const [adding, setAdding] = useState(false);
  const sysName = (codes: readonly string[]) => codes.map((c) => systems?.find((s) => s.code === c)?.name ?? c).join(', ');
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: PROJECTS_KEY });
    void qc.invalidateQueries({ queryKey: USERS_QUERY_KEY });
  };
  const changeTo = (p: Project, to: string) => {
    if (!pjToOk(p.from, to)) {
      toast(PJ_TO_ERR, 'danger');
      setReset((n) => n + 1);
      return;
    }
    if (to === p.to) return;
    setAsk({ p, to });
  };
  const applyTo = async () => {
    if (!ask) return;
    const { p, to } = ask;
    setAsk(null);
    setPending((s) => new Set(s).add(p.id));
    const r = await orgApi.updateProject(api, p.id, { to }, p.rev);
    setPending((s) => {
      const n = new Set(s);
      n.delete(p.id);
      return n;
    });
    if (r.ok) {
      // 성공 응답의 사업(새 rev)으로 바로 갱신 — 다시 받기를 기다리지 않는다
      const next = r.data.project;
      qc.setQueryData<Project[]>(PROJECTS_KEY, (xs) => xs?.map((x) => (x.id === next.id ? next : x)));
      toast(pjToDoneText(p.name, r.data.project.to, r.data.usersUpdated), 'success');
      refresh();
      return;
    }
    const f = r as Fail;
    toast(f.status === 400 && f.error.field === 'to' ? PJ_TO_ERR : detailOf(f).reason === 'project_ended' ? pjCloseConflictText('project_ended')! : failText(f, '종료일을 바꾸지 않았습니다'), 'danger');
    setReset((n) => n + 1);
    if (f.status === 409) refresh();
  };
  const add = async () => {
    if (adding) return;
    if (!pjAddOk(form.name, form.from, form.to)) return toast(PJ_ADD_ERR, 'danger');
    if (!curCode) return toast('대상 시스템을 정하지 못했습니다 — 상단 바에서 시스템을 고르세요', 'danger');
    setAdding(true);
    const name = form.name.trim();
    const r = await orgApi.createProject(api, { name, vendor: form.vendor.trim(), kind: form.kind, from: form.from, to: form.to, systems: [curCode] });
    setAdding(false);
    if (r.ok) {
      toast(pjAddDoneText(name), 'success');
      setForm({ name: '', vendor: '', kind: 'out', from: '', to: '' });
      refresh();
      return;
    }
    toast(failText(r as Fail, '사업을 등록하지 못했습니다'), 'danger');
  };
  if (q.error) return <div className="u-danger" id="pj-err">{failText(q.error, '사업 목록을 불러오지 못했습니다')}</div>;
  if (!q.data) return <div id="pj-box" aria-busy="true" />;
  return (
    <div id="pj-box">
      <table className="tbl set-tbl" aria-label="사업">
        <thead>
          <tr>
            <th>사업</th>
            <th>용역사</th>
            <th>구분</th>
            <th>기간</th>
            <th>대상 시스템</th>
            <th>계정</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {q.data.map((p) => {
            const b = pjBadge(p, orgDay);
            return (
              <tr key={p.id} data-pj={p.id}>
                <td>{p.name}</td>
                <td>{p.vendor || '—'}</td>
                <td>
                  <span className="badge">{KIND_NAME[p.kind] ?? p.kind}</span>
                </td>
                <td className="mono">
                  {p.from} ~{' '}
                  <input
                    key={`${p.id}-${p.to}-${reset}`}
                    className="input mono u-w-130"
                    type="date"
                    defaultValue={p.to}
                    data-pjto={p.id}
                    aria-label={`${p.name} 종료일 — 바꾸면 기간 연장`}
                    disabled={!!p.endedAt || pending.has(p.id)}
                    onChange={(e) => changeTo(p, e.target.value)}
                  />
                  {b && (
                    <>
                      {' '}
                      <span className={`badge${b.warn ? ' b-warning' : ''}`}>{b.text}</span>
                    </>
                  )}
                </td>
                <td>{sysName(p.systems)}</td>
                <td className="mono">{p.accounts}</td>
                <td>
                  {!p.endedAt && canClose && (
                    <button type="button" className="btn sm" data-pjend={p.id} onClick={() => setClosing(p)}>
                      사업 종료…
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="flex u-gap-8 u-mt-8 u-wrap u-items-end">
        <div className="field">
          <label htmlFor="pj-name">사업명</label>
          <input className="input" id="pj-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pj-vendor">용역사</label>
          <input className="input" id="pj-vendor" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pj-kind">구분</label>
          <select className="input" id="pj-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value === 'aud' ? 'aud' : 'out' })}>
            <option value="out">외주</option>
            <option value="aud">감리</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="pj-from">시작일</label>
          <input className="input mono" type="date" id="pj-from" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="pj-to">종료일</label>
          <input className="input mono" type="date" id="pj-to" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
        </div>
        <button type="button" className="btn sm" id="pj-add" aria-disabled={adding || undefined} onClick={() => void add()}>
          사업 추가
        </button>
      </div>
      <div className="caption muted u-mt-4">대상 시스템은 지금 고른 시스템({cur?.name ?? curCode ?? '—'})으로 만들고, 계정의 담당 시스템 기본값이 됩니다.</div>
      {ask && (
        <ConfirmDialog
          title="사업 기간 변경"
          body={pjToConfirmBody(ask.p.name, ask.p.to, ask.to, ask.p.accounts > 0)}
          ok="기간 변경"
          danger={false}
          onCancel={() => {
            setAsk(null);
            setReset((n) => n + 1);
          }}
          onOk={() => void applyTo()}
        />
      )}
      {closing && (
        <CloseDialog
          key={closing.id}
          project={closing}
          onClose={() => setClosing(null)}
          onDone={(id) => {
            // 늦게 온 결과가 그사이 열린 다른 사업 창을 닫지 않는다(TP4103-02)
            setClosing((c) => (c?.id === id ? null : c));
            refresh();
          }}
        />
      )}
    </div>
  );
}
