/**
 * 홈(SC-55) — 목업 home.html. 대표 역할(lead)별 배치 · 섹션 제목 · 머리 링크는 목업대로(layout.ts), 값은 계약에 있는 것만:
 * - 긴급 배너(124 ~ 129줄) · 오늘 할 일(89 ~ 133줄 — todo.ts) · 내 결재 · 기한 넘김(211 ~ 222줄) · 내 신청(180 ~ 186줄) ·
 *   결재 흐름 · 막힘 사유 · 오래 머무는 결재(189 ~ 205줄) · DA ‘사전 구축 순서’ 카드(226 ~ 236줄)
 * - 업무 영역(136 ~ 145줄) · 현황(147 ~ 164줄) · 사전 변경 6주(199 ~ 203줄) · 내 후보(168 ~ 169줄) · 머리 판 링크(72줄) — sections.ts(T-P4-G6S8).
 *   목표 준수율은 settings 권한의 approvalsGetPolicy에만 있어, 못 읽으면 목표선 · 목표 판정을 그리지 않는다(거짓 기본값 금지)
 * - 값을 부를 권한이 없는 섹션은 빈 상태 ‘아직 연결되지 않았습니다’(조정자 판정 ⑤ — 거짓 ‘없음’ · 0건을 쓰지 않는다)
 * - 값을 읽지 못한 행은 그리지 않고, 그때는 ‘처리할 일이 없습니다’로 접지 않는다(거짓 ‘없음’ 금지). 사람이 친 이름 · 제목은 글자로만(R-01).
 * 권한 영향: 부를 값은 canNow로 정한다 — 관리 변경 요청은 admin.confirm · users, 사용자 · 결재 공백은 users, 집계는 appr.da · appr.final · settings.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { readTree } from '../../shell/treeStore';
import { useApprToday, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { daysLeft } from '../settings/userRules';
import { useAllUsers, useListFailure } from '../settings/useUsers';
import { docAge, isLive, STEP_NAME } from '../approvals/apprRules';
import { useBoxList } from '../approvals/useAppr';
import type { ApprovalStep, ApprovalSummary } from '@neodb/api-client';
import { canUser, inScope } from '@neodb/rules';
import { meToActor, rulesCtxFor } from '../../session/access';
import { headBadge } from '../std-common/edition';
import { homeDate, homeLayout, leadOf, type SectionId } from './layout';
import { apprRows, apprRowsSum, flowBars, flowFromSummary, mineSplit, type FlowBar, slaOf, splitTodo, todoRows, urgentOf, type OrgLateDoc, type TodoInput, type TodoRow } from './todo';
import { areaRow, blockItems, lastChangeDays, recentStartPath, ledgerRows, monthCount, myCands, weekBars, weeksFrom, type AreaComp, type AreaRow, type LedgerRow } from './sections';
import {
  gapSystems,
  useAllCands,
  useApprStats,
  useAreaComps,
  useCandWait,
  useDictChanges,
  useDictCount,
  useGoal,
  useHeadEditions,
  useHomeSummary,
  useMyAdminRequests,
  useRulesVer,
  useSystemsAreas,
  useWaitingAdminRequests,
} from './useHome';

export const NOT_YET = '아직 연결되지 않았습니다';
/** 사전 변경 이력이 상한(1만 건)을 넘어 일부만 셈(F-1526) */
export const PARTIAL_CHANGES = '변경 이력이 많아 최근 1만 건까지만 셌습니다 — 막대 · 이번 달 건수는 일부입니다.';
/** 값을 읽지 못한 할 일이 있을 때 — 접지 않고 한 줄로 알린다 */
export const TODO_FAIL = '할 일 일부를 불러오지 못했습니다. 화면을 새로 고치세요';
const guideKey = (id: string) => `dbm-home-buildguide-${id}`;

function readClosed(id: string): boolean {
  try {
    return localStorage.getItem(guideKey(id)) === '1';
  } catch {
    return false;
  }
}

/** 빈 상태 한 줄 — 01 §6.8(값의 API가 없는 섹션) */
function NotYet() {
  return (
    <div className="ok-line home-notyet">
      <Icon name="info" size={12} /> {NOT_YET}
    </div>
  );
}
const Busy = () => <div className="ok-line" aria-busy="true" />;
const Fail = ({ text }: { text: string }) => <div className="ok-line u-danger">{text}</div>;
const LOAD_FAIL = '불러오지 못했습니다. 화면을 새로 고치세요';
const ORG_LATE_FAIL = '기관 전체 기한 넘긴 결재를 불러오지 못했습니다. 화면을 새로 고치세요';

function Sec({ id, title, end, className, children }: { id?: string; title: string; end?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <section className={className ? `sec ${className}` : 'sec'} id={id}>
      <div className="sec-h">
        <h2>{title}</h2>
        {end}
      </div>
      {children === undefined ? <NotYet /> : children}
    </section>
  );
}

const EndLink = ({ to, children }: { to: string; children: string }) => (
  <Link className="end" to={to}>
    {children}
  </Link>
);
/** 같은 화면 안 자리(#stale · #areas)는 a, 다른 화면은 Link */
const Go = ({ href, children, ...rest }: { href: string; children: ReactNode; className?: string; title?: string }) =>
  href.startsWith('#') ? (
    <a href={href} {...rest}>
      {children}
    </a>
  ) : (
    <Link to={href} {...rest}>
      {children}
    </Link>
  );
const Badge = ({ tone, children }: { tone: 'warn' | 'err' | 'ok' | 'end' | 'mine' | 'run'; children: ReactNode }) => {
  const cls = { warn: 'b-warning', err: 'b-danger', ok: 'b-success', end: 'b-end', mine: 'b-info', run: '' }[tone];
  return <span className={cls ? `badge ${cls}` : 'badge'}>{children}</span>;
};
const docHref = (id: string) => `/approvals?doc=${encodeURIComponent(id)}`;

/** 결재 문서 단계 꼬리표(목업 app.js docTag) */
function DocTag({ d }: { d: ApprovalSummary }) {
  if (d.step === 'rejected') return <Badge tone="err">{STEP_NAME[d.step]}</Badge>;
  if (d.step === 'withdrawn') return <Badge tone="end">{STEP_NAME[d.step]}</Badge>;
  if (d.step === 'done') return <Badge tone="ok">완료</Badge>;
  return <Badge tone={d.myTurn ? 'mine' : 'run'}>{STEP_NAME[d.step] + (d.myTurn ? ' · 내 차례' : '')}</Badge>;
}

/** 오늘 할 일(목업 130 ~ 133줄) */
function Todo({ rows, loading, failed }: { rows: TodoRow[]; loading: boolean; failed: boolean }) {
  const { act, calm } = splitTodo(rows);
  if (loading)
    return (
      <Sec title="오늘 할 일">
        <Busy />
      </Sec>
    );
  if (!act.length && !failed)
    return (
      <Sec
        title="오늘 할 일"
        className="calm"
        end={
          <span className="end" title={`문제 없음: ${calm}`}>
            처리할 일이 없습니다
          </span>
        }
      >
        {null}
      </Sec>
    );
  return (
    <Sec title="오늘 할 일">
      {act.length ? (
        <table className="tbl box todo">
          <thead>
            <tr>
              <th>할 일</th>
              <th className="r">건수</th>
              <th className="r">가장 오래</th>
              <th>상태</th>
              <th className="r">바로 가기</th>
            </tr>
          </thead>
          <tbody>
            {act.map((t) => (
              <tr key={t.t}>
                <td>{t.t}</td>
                <td className="r num">{t.n}</td>
                <td className="r num">{t.old == null ? '—' : `${t.old}일`}</td>
                <td>{t.st ? <Badge tone={t.st.tone}>{t.st.text}</Badge> : <span className="faint">—</span>}</td>
                <td className="r">
                  <Go href={t.go[1]}>{t.go[0]}</Go>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {calm ? <div className="ok-line">문제 없음: {calm}</div> : null}
      {failed ? <Fail text={TODO_FAIL} /> : null}
    </Sec>
  );
}

function BuildGuide({ onClose }: { onClose: () => void }) {
  return (
    <section className="sec" id="build-guide">
      <div className="card bguide">
        <div className="flex">
          <b>사전 구축 순서</b>
          <span className="grow" />
          <button className="btn ghost sm" id="bg-x" type="button" onClick={onClose}>
            다시 보지 않기
          </button>
        </div>
        <ol className="bsteps">
          <li>
            <Link to="/domain-groups">도메인그룹</Link> <span className="badge b-success">즉시 저장</span>
          </li>
          <li aria-hidden="true" className="ar">
            →
          </li>
          <li>
            <Link to="/domain-groups">분류</Link> <span className="badge">신청 후 반영</span>
          </li>
          <li aria-hidden="true" className="ar">
            →
          </li>
          <li>
            단어 · 도메인 · 용어 <Link to="/dict-grid">직접 등록</Link> → <Link to="/dictionary?basket=1">신청</Link> <span className="badge">신청 후 반영</span>
          </li>
        </ol>
        <div className="caption muted">그룹은 DA가 바로 저장하고 감사 로그에 남습니다. 분류와 단어 · 도메인 · 용어는 결재가 끝나야 사전에 반영됩니다.</div>
      </div>
    </section>
  );
}

const areaQ = (id: string) => `area=${encodeURIComponent(id)}`;

/** 업무 영역 다음 행동(목업 home.html 138 ~ 146줄) — ‘{번호} 완료 후 확정’은 홈 집계 linkWait(BH-home-026 · T-P5-006) */
function NextCell({ a }: { a: AreaRow }) {
  const n = a.next;
  switch (n.k) {
    case 'review':
      return (
        <>
          <Link to={docHref(n.doc)}>{n.doc}</Link> {n.late ? <Badge tone="err">{`${n.age}일`}</Badge> : <span className="muted">{`${n.step} ${n.age}일`}</span>}
        </>
      );
    case 'hidden':
      return <span className="muted">열람 제한</span>;
    case 'next':
      return <Link to={`/model?${areaQ(a.id)}`}>다음 버전 시작</Link>;
    case 'empty':
      return n.edit ? (
        <>
          <Link to={`/import-excel?${areaQ(a.id)}`}>모델 엑셀 가져오기</Link> · <Link to={`/model?${areaQ(a.id)}`}>모델 시작</Link>
        </>
      ) : (
        <span className="muted">모델 없음</span>
      );
    case 'std':
      return <Link to={`/standardize?${areaQ(a.id)}&f=todo`}>표준 맞추기</Link>;
    case 'wait':
      return <span className="muted">{n.text}</span>;
    case 'hold':
      return <span className="muted" title={n.fail ? '연결 신청 대기 여부를 확인하지 못해 확정 신청을 보류합니다' : undefined}>{n.fail ? '확정 신청 보류 — 연결 신청 확인 실패' : '연결 신청 확인 중'}</span>;
    case 'confirm':
      return <Link to={`/model?${areaQ(a.id)}`}>확정 신청</Link>;
  }
}

/** 업무 영역 표(목업 136 ~ 145줄) — goal을 모르면(설정 권한 없음) 목표선 · 목표 미만 색 · 목표 문구 없이 */
function AreasTable({ rows, goal, rules }: { rows: AreaRow[]; goal: number | null; rules: { ver: number; off: string[] } | null }) {
  const goalNote = goal !== null ? `막대의 세로 눈금은 목표 준수율 ${goal}%입니다.` : '';
  // 목업 home.html 148줄 — ‘… v{판}로 계산합니다 · 미적용 규칙 N개.’(꺼 둔 규칙이 있을 때만 링크, 툴팁 = 규칙 이름)
  const note =
    goalNote || rules ? (
      <div className="ok-line">
        {goalNote}
        {goalNote && rules ? ' ' : null}
        {rules ? (
          <>
            준수율은 검수 기준 v{rules.ver}로 계산합니다
            {rules.off.length ? (
              <>
                {' · '}
                <Link className="caption muted" to="/rules?f=off" title={rules.off.join(' · ')}>
                  미적용 규칙 {rules.off.length}개
                </Link>
              </>
            ) : null}
            .
          </>
        ) : null}
      </div>
    ) : null;
  const failed = rows.some((a) => a.compFail);
  return (
    <>
      <table className="tbl box">
        <thead>
          <tr>
            <th>영역</th>
            <th>시스템</th>
            <th>단계</th>
            <th className="r">준수율</th>
            <th className="r">미준수</th>
            <th>다음 행동</th>
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((a) => (
              <tr key={a.id}>
                <td>
                  <Link to={`/model?${areaQ(a.id)}`}>{a.name}</Link>
                </td>
                <td className="muted">
                  {a.sys} <span className="faint">{a.dbms}</span>
                </td>
                <td>{a.state === 'review' ? <Badge tone="run">검토</Badge> : a.state === 'confirmed' ? <Badge tone="ok">확정</Badge> : <span className="muted">{a.stage}</span>}</td>
                <td className="r">
                  {a.compFail ? (
                    <span className="faint" title="준수율을 불러오지 못했습니다">
                      —
                    </span>
                  ) : !a.comp || !a.comp.tot ? (
                    <span className="badge b-warning" title="엔터티 · 속성이 없어 준수율을 계산하지 않았습니다">
                      미산정
                    </span>
                  ) : (
                    <>
                      <span className="num">{a.comp.rate}%</span>
                      <span className={a.below ? 'mbar bad' : 'mbar'}>
                        <i style={{ width: `${a.comp.rate}%` }} />
                        {goal !== null ? <b style={{ left: `${goal}%` }} /> : null}
                      </span>
                    </>
                  )}
                </td>
                <td className="r num">{a.compFail ? <span className="faint">—</span> : a.comp?.bad || '—'}</td>
                <td>
                  <NextCell a={a} />
                </td>
              </tr>
            ))
          ) : (
            <tr className="er first">
              <td colSpan={6} className="muted">
                담당 업무 영역이 없습니다.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {note}
      {failed ? <Fail text={LOAD_FAIL} /> : null}
    </>
  );
}

/** 현황 표(목업 147 ~ 164줄) — 좁은 칸이면 기준 열이 숨고 값 아래 작은 글씨(.lb) */
function Ledger({ rows }: { rows: LedgerRow[] }) {
  return (
    <table className="tbl box ledger">
      <thead>
        <tr>
          <th>항목</th>
          <th className="r">값</th>
          <th className="bc">기준</th>
          <th className="r">판정</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <td>{r.href ? <Go href={r.href}>{r.label}</Go> : r.label}</td>
            <td className="v">
              {r.value}
              {r.basis ? <span className="lb">{r.basis}</span> : null}
            </td>
            <td className="muted bc">{r.basis ?? '—'}</td>
            <td className={r.gap ? `gap ${r.gap.bad ? 'bad' : 'ok'}` : 'gap ok'}>{r.gap ? r.gap.text : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const val = <T,>(q: { data?: T; isError: boolean }): T | undefined => (q.isError ? undefined : q.data);

export function HomePage() {
  const me = useMeData();
  const today = useToday();
  // F-1471 — SSO 시작 화면 ‘최근 업무 영역’: 사람을 안 지금 그 사람의 마지막 영역으로
  const loc = useLocation();
  const nav = useNavigate();
  const recentGo = recentStartPath(loc.search, readTree(me.id).area);
  useEffect(() => {
    if (recentGo) void nav(recentGo, { replace: true });
  }, [recentGo, nav]);
  // 결재 머문 일 · 기한 · 흐름 평균만 KST 날짜(기관 집계와 같은 경계) — 권한 · 사용 기한은 공용 오늘(TP4107-R05)
  const apprDay = useApprToday();
  const toast = useToast();
  const [closed, setClosed] = useState(() => readClosed(me.id));
  const can = (p: Parameters<typeof canNow>[1]) => canNow(me, p, today);
  const has = (r: string) => (me.roles as readonly string[]).includes(r);
  const lead = leadOf(me.roles);
  const showStats = lead !== 'modeler';
  const auditorOnly = me.roles.length === 1 && has('auditor');
  const canList = can('dict.view') || can('model.view');
  const canUsers = can('users');
  const isAdmin = has('admin');

  // 값 읽기 — 권한이 없거나 쓰지 않을 값은 부르지 않는다
  const queue = useBoxList('queue', canList);
  const mine = useBoxList('mine', canList);
  const allDocs = useBoxList('all', canList && (showStats || auditorOnly));
  const waitOn = can('admin.confirm') || (isAdmin && canUsers);
  const waitAR = useWaitingAdminRequests(waitOn);
  // Admin ‘기관 담당자 확인 대기 · 내 신청’은 끝까지 읽는 대기 목록에서 센다(TP4107-06) — 대기 목록을 못 부를 때만 내 요청(최근 50건)
  const myAR = useMyAdminRequests(isAdmin && !waitOn);
  const stats = useApprStats(showStats && (can('appr.da') || can('appr.final') || can('settings')));
  const users = useAllUsers(canUsers);
  const usersFail = useListFailure(users.error);
  // 업무 영역 섹션은 모든 배치에 있다 — 모델 조회가 되면 시스템 · 영역을 읽는다(결재 공백 · 미준수 할 일도 같은 값)
  const sa = useSystemsAreas(can('model.view'));
  const cand = useCandWait((has('da') || showStats) && can('dict.view'));
  const dict = useDictCount((!me.roles.length || showStats) && can('dict.view'));
  const editions = useHeadEditions(can('dict.view'));
  const goalQ = useGoal(can('settings'));
  const rulesVer = useRulesVer(can('dict.view'));
  const chFrom = (() => {
    const w = weeksFrom(today);
    const mon = `${today.slice(0, 7)}-01`;
    return mon < w ? mon : w;
  })();
  const changes = useDictChanges(chFrom, showStats && can('dict.view'));
  const cands = useAllCands(has('modeler') && can('dict.view'));
  // 홈 집계 — 재검사 실패(DA) · 연결 신청 대기 · 영역 linkWait(모델러 · 업무 영역) · 막힘 사유(결재 흐름 배치)에 쓴다(T-P5-006)
  const summary = useHomeSummary(has('da') || has('modeler') || (showStats && me.roles.length > 0) || can('model.view'));
  const sum = val(summary);

  const st = val(stats);
  const allList = val(allDocs)?.items;
  const stepOf = new Map((allList ?? []).map((d) => [d.id, d.step] as const));
  const orgLateDocs: OrgLateDoc[] = isAdmin && st ? st.oldest.filter((o) => o.late).map((o) => ({ id: o.id, title: o.title, days: o.days, ...(stepOf.get(o.id) ? { step: stepOf.get(o.id)! } : {}) })) : [];
  const ars = val(waitAR);
  const saData = val(sa);
  const myBad = saData && has('modeler') ? saData.flatMap((x) => (me.systems.includes('전체') || me.systems.includes(x.system.code) ? x.areas : [])).filter((a) => !a.off && a.version.state === 'edit' && (a.bad ?? 0) > 0) : undefined;
  // 업무 영역 — 모델러 배치는 담당 시스템 영역만, 다른 배치는 전체(목업 86 ~ 87줄). 지운(off) 영역은 빼고
  const actor = meToActor(me);
  const rctx = rulesCtxFor(actor, today);
  const allAreas = saData?.flatMap((x) => x.areas.filter((a) => !a.off).map((area) => ({ area, system: x.system })));
  const shownAreas = allAreas && (lead === 'modeler' ? allAreas.filter((x) => inScope(me, x.system.code)) : allAreas);
  // 준수율은 화면에 보이는 영역만(F-1525 — 모델러 배치는 담당 시스템 영역만 보이고 현황 합계도 없다)
  const comps = useAreaComps(
    shownAreas?.map((x) => x.area),
    can('model.view'),
  );
  const compMap = val(comps);
  const goal = can('settings') ? (val(goalQ) ?? null) : null;
  const rv = val(rulesVer) ?? null;
  const compOf = (id: string): { comp: AreaComp | null; compFail: boolean } => {
    const v = compMap?.get(id);
    return v === 'fail' ? { comp: null, compFail: true } : { comp: v ?? null, compFail: false };
  };
  // 집계 업무 영역 중 연결 신청 대기(linkWait) — 영역 id → 볼 수 있는 신청 번호(BH-home-026)
  const linkWaitOf = new Map((sum?.areas ?? []).filter((a) => a.next.kind === 'linkWait').map((a) => [a.id, a.next.docIds ?? []] as const));
  // 집계를 못 받았으면(읽는 중 · 실패) 연결 신청 대기 여부를 모른다 — ‘확정 신청’을 보류(TP5006-02)
  const linkHold: 'busy' | 'fail' | undefined = sum ? undefined : summary.isError ? 'fail' : 'busy';
  const areaRows =
    shownAreas && compMap
      ? shownAreas.map((x) =>
          areaRow({ area: x.area, sys: { name: x.system.name, dbms: x.system.dbms }, ...compOf(x.area.id), canEdit: canUser(rctx, actor, 'model.edit', { system: x.system.code }), linkWait: linkWaitOf.get(x.area.id), linkHold }, goal, apprDay),
        )
      : undefined;
  const ed = val(editions);
  const chDays = val(changes) ? lastChangeDays(val(changes)!.items) : undefined;
  const chPartial = !!val(changes)?.partial;
  const myC = val(cands) ? myCands(val(cands)!.list, me.id) : undefined;

  const input: TodoInput = { today, apprToday: apprDay, roles: me.roles, until: me.until };
  // 목록을 읽을 때도 기관 결재 기한으로 판정(목업 docLate getOrg().sla || 3) — 결재 통계 › 홈 집계 › 기본 3일(TP5006-01)
  const orgSla = slaOf({ sla: st?.slaDays, sum });
  input.sla = orgSla;
  const q = val(queue)?.items;
  const m = val(mine)?.items;
  if (q) input.queue = q;
  if (m) input.mine = m;
  if (auditorOnly && allList) input.auditDone = allList.filter((d) => d.step === 'done').length;
  if (ars && can('admin.confirm')) input.confirmWait = ars.filter((x) => x.canConfirm).length;
  if (ars && isAdmin) input.roleReqs = ars.filter((x) => x.kind === 'role_change').map((x) => ({ id: x.requester, name: x.requesterName }));
  if (ars && isAdmin) input.profileReqs =ars.filter((x) => x.kind === 'profile' && x.requester !== me.id).map((x) => ({ id: x.requester, name: x.requesterName }));
  if (users.data && isAdmin)
    input.expiring = users.data
      .filter((u) => u.status !== 'stopped')
      .map((u) => ({ name: u.name, d: daysLeft(u.until, today) }))
      .filter((x): x is { name: string; d: number } => x.d !== null && x.d >= 0 && x.d <= 7);
  const myARs = isAdmin && waitOn ? ars : val(myAR);
  if (myARs) input.myAdminWait = myARs.filter((x) => x.status === 'wait' && x.requester === me.id && x.kind !== 'profile').length;
  if (isAdmin && saData && users.data) input.gaps = gapSystems(saData, users.data, today);
  if (isAdmin && st) input.orgLate = { n: st.late, old: st.late ? (st.oldest[0]?.days ?? null) : null, sla: st.slaDays };
  const c = val(cand);
  if (c !== undefined) input.candWait = c;
  const dc = val(dict);
  if (dc !== undefined) input.dictCount = dc;
  if (myBad) input.modelerBad = { n: myBad.reduce((n, a) => n + (a.bad ?? 0), 0), area: myBad[0]?.id ?? null };
  if (sum) {
    input.recheckFail = sum.recheckFail;
    input.linkPending = sum.linkPending;
    // 집계의 내 차례 · 기관 전체 기한 넘김 · 보완 필요 · 사용 기한 · 조회만(TP5006-01 — null = 줄 없음, 0건 = 줄)
    input.sum = sum;
  }

  const used = [queue, mine, waitAR, myAR, stats, users, sa, cand, dict, allDocs, summary].filter((x) => x.fetchStatus !== 'idle' || x.status !== 'pending');
  const todoLoading = used.some((x) => x.isPending);
  const todoFailed = used.some((x) => x.isError) && !(usersFail?.kind === 'session');
  const rows = todoRows(input);
  const urgent = todoLoading ? null : urgentOf(input);

  const closeGuide = () => {
    try {
      localStorage.setItem(guideKey(me.id), '1');
    } catch {
      /* 저장 못 해도 이번에는 닫는다 */
    }
    setClosed(true);
    toast('사전 구축 순서 안내를 닫았습니다', 'info');
  };
  const { lf, cols } = homeLayout({ lead, canEditModel: can('model.edit'), isDa: has('da'), isModeler: has('modeler'), hasCands: !!myC?.length, guideClosed: closed });

  const areasBody = (): ReactNode => {
    if (!can('model.view')) return undefined;
    if (sa.isPending || (allAreas && comps.isPending) || (can('settings') && goalQ.isPending) || (can('dict.view') && rulesVer.isPending)) return <Busy />;
    if (!areaRows) return <Fail text={LOAD_FAIL} />;
    return <AreasTable rows={areaRows} goal={goal} rules={rv} />;
  };

  const ledgerBody = (): ReactNode => {
    const qs = [sa, comps, stats, dict, cand, changes, goalQ].filter((x) => x.fetchStatus !== 'idle' || x.status !== 'pending');
    if (qs.some((x) => x.isPending)) return <Busy />;
    const lr = ledgerRows({
      goal,
      sla: orgSla,
      areas: allAreas && compMap ? { comps: allAreas.map((x) => compOf(x.area.id).comp), compFail: allAreas.some((x) => compOf(x.area.id).compFail), confirmed: allAreas.filter((x) => x.area.version.state === 'confirmed').length, review: allAreas.filter((x) => x.area.version.state === 'review').length, total: allAreas.length } : null,
      late: st ? st.late : null,
      avgDays: st ? (st.avgMs ?? 0) / 864e5 : null,
      live: st ? st.live : null,
      liveHref: has('da') || has('owner') ? '/approvals?box=all' : '/approvals?box=mine',
      dict: dc ?? null,
      month: chDays ? monthCount(chDays, today) : null,
      monthPartial: chPartial,
      cand: c ?? null,
    });
    const bad = qs.some((x) => x.isError) || allAreas?.some((x) => compOf(x.area.id).compFail);
    if (!lr.length) return bad ? <Fail text={LOAD_FAIL} /> : undefined;
    return (
      <>
        <Ledger rows={lr} />
        {bad ? <Fail text={LOAD_FAIL} /> : null}
      </>
    );
  };

  const weeksBody = (): ReactNode => {
    if (changes.fetchStatus === 'idle' && changes.status === 'pending') return undefined;
    if (changes.isPending || editions.isPending) return <Busy />;
    if (!chDays) return <Fail text={LOAD_FAIL} />;
    const bars = weekBars(chDays, today, ed?.pub.at ?? null);
    return (
      <>
        <div className="cols6">
          {bars.map((w, i) => (
            <div className={w.pub ? 'c pub' : 'c'} key={i}>
              <b>{w.n || ''}</b>
              <i style={{ height: `${w.h}px` }} />
              <span>{w.label}</span>
            </div>
          ))}
        </div>
        {chPartial ? (
          <div className="caption muted" role="note">
            {PARTIAL_CHANGES}
          </div>
        ) : null}
      </>
    );
  };

  const candBody = (): ReactNode => (
    <table className="tbl box">
      <tbody>
        {(myC ?? []).map((x) => (
          <tr key={x.id}>
            <td>
              <Link to={`/candidates?c=${encodeURIComponent(x.id)}`}>{x.name}</Link> <span className="muted">{x.kind}</span>
            </td>
            <td className="r">{x.state === 'done' ? <Badge tone="ok">{x.label}</Badge> : x.state === 'open' ? <span className="muted">{x.label}</span> : <Badge tone="run">{x.label}</Badge>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const apprSection = () => {
    const body = (() => {
      // 머문 일 · 기한 넘김은 목록을 결재 날짜로 센다(TP4107-R05). 목록 · 결재 집계를 못 읽었으면 홈 집계 queue · orgLate로(BH-home-045 · 046, TP5006-01)
      if (queue.isPending || (isAdmin && stats.isPending)) return { n: 0, el: <Busy /> };
      const useSum = !!sum && (!q || (isAdmin && !st));
      if (!q && !useSum) return { n: 0, el: <Fail text={LOAD_FAIL} /> };
      const a = useSum ? apprRowsSum(sum!.queue, isAdmin ? sum!.orgLate : null) : apprRows(q!, orgLateDocs, apprDay, isAdmin && st ? st.late : 0, orgSla);
      // Admin 집계를 읽지 못하면 기관 전체 기한 넘김은 모른다 — ‘없습니다’ 대신 안내, 읽은 내 차례는 그대로(TP4107-07)
      const orgFail = !useSum && isAdmin && !st && stats.isError ? <Fail text={ORG_LATE_FAIL} /> : null;
      if (!a.rows.length) return { n: 0, el: orgFail ?? <div className="ok-line">내 차례 결재와 기한 넘긴 결재가 없습니다.</div> };
      return {
        n: a.late,
        el: (
          <>
            <table className="tbl box">
              <thead>
                <tr>
                  <th>문서</th>
                  <th>제목</th>
                  <th>구분</th>
                  <th className="r">머문 일</th>
                </tr>
              </thead>
              <tbody>
                {a.rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link className="mono" to={docHref(r.id)}>
                        {r.id}
                      </Link>
                    </td>
                    <td className="rt" title={r.title}>
                      {r.title}
                    </td>
                    <td className="muted u-nowrap">{r.who}</td>
                    <td className="r">{r.late ? <Badge tone="err">{`기한 넘김 ${r.age}일`}</Badge> : <span className="num muted">{r.age}일</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {a.rest > 0 ? (
              <div className="ok-line">
                <Link to={a.restHref}>나머지 {a.rest}건 결재함에서 보기</Link>
              </div>
            ) : null}
            {orgFail}
          </>
        ),
      };
    })();
    return (
      <section className="sec" id="my-appr" key="appr">
        <div className="sec-h">
          <h2>내 결재 · 기한 넘김</h2>
          <span className="end">
            {body.n ? <Badge tone="err">{`기한 넘김 ${body.n}`}</Badge> : null} <Link to="/approvals?box=queue">결재함</Link>
          </span>
        </div>
        {body.el}
        <div className="ok-line">모델 편집 권한이 없어 왼쪽 모델 트리는 접어 두었습니다. 트리 아래 [접기] 단추로 펼칠 수 있습니다.</div>
      </section>
    );
  };

  const mineBody = (): ReactNode => {
    if (mine.isPending && canList) return <Busy />;
    if (!m) return canList ? <Fail text={LOAD_FAIL} /> : undefined;
    const { open, done } = mineSplit(m);
    return (
      <>
        {open.length ? (
          <table className="tbl box">
            <thead>
              <tr>
                <th>신청번호</th>
                <th>단계</th>
                <th className="r">머문 일</th>
              </tr>
            </thead>
            <tbody>
              {open.map((d) => (
                <tr key={d.id}>
                  <td>
                    <Link className="mono" to={docHref(d.id)} title={d.title}>
                      {d.id}
                    </Link>
                  </td>
                  <td>
                    <DocTag d={d} />
                  </td>
                  <td className="r num">{isLive(d.step) ? `${docAge(d, apprDay) ?? 0}일` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="ok-line">진행 중인 신청이 없습니다.</div>
        )}
        {done.length ? (
          <div className="ok-line">
            완료 {done.length}건:{' '}
            {done.slice(0, 3).map((d, i) => (
              <span key={d.id}>
                {i ? ', ' : ''}
                <Link className="mono" to={docHref(d.id)}>
                  {d.id.slice(-4)}
                </Link>
              </span>
            ))}
          </div>
        ) : null}
      </>
    );
  };

  // 결재 흐름 — 볼 수 있는 목록을 결재 날짜로 센다(평균 머문 일, TP4107-R05). 목록을 못 읽었으면 홈 집계 flow로(BH-home-038 · 039, TP5006-01)
  const flowOf = (): { bars: FlowBar[]; worst: FlowBar | null } | null => (allList ? flowBars(allList, apprDay, orgSla) : sum?.flow ? flowFromSummary(sum.flow) : null);
  const flowBody = (): ReactNode => {
    if (allDocs.isPending && allDocs.fetchStatus !== 'idle') return <Busy />;
    if (!allList && !sum?.flow && summary.isPending && summary.fetchStatus !== 'idle') return <Busy />;
    const fl = flowOf();
    if (!fl) return <Fail text={LOAD_FAIL} />;
    const { bars, worst } = fl;
    const max = Math.max(...bars.map((f) => f.n), 1);
    return (
      <div className="hbars">
        {bars.map((f) => (
          <div className="hbar" key={f.l}>
            <span>{f.l}</span>
            <span className="t">
              <i className={f === worst ? 'hi' : ''} style={{ width: `${(f.n / max) * 100}%` }} />
            </span>
            <span className="v">{f.n + (f.a !== null && f.n ? ` · ${f.a.toFixed(1)}일` : '')}</span>
          </div>
        ))}
      </div>
    );
  };
  const flowWorst = flowOf()?.worst ?? null;

  const blockBody = (): ReactNode => {
    // 홈 집계 blocks — 실제 문구 · 문서 번호(목업 home.html 188 ~ 196줄 reasonLi, BH-home-040)
    if (summary.isPending && summary.fetchStatus !== 'idle') return <Busy />;
    if (!sum?.blocks) return summary.isError ? <Fail text={LOAD_FAIL} /> : undefined;
    const top = blockItems(sum.blocks);
    const docA = (id: string) => (
      <Link key={id} className="mono" to={docHref(id)} title={`${id} 결재 문서 열기`}>
        {id}
      </Link>
    );
    return top.length ? (
      <ol className="reasons">
        {top.map((r, i) => (
          <li key={`${i}-${r.head}`}>
            {r.head} <span className="num muted">{r.n}건</span>
            {r.docs.map((d) => (
              <span key={d}> {docA(d)}</span>
            ))}
            {r.sub.length ? (
              <ul className="rx">
                {r.sub.map((x, j) => (
                  <li key={`${j}-${x.doc}`}>
                    {x.text} {docA(x.doc)}
                  </li>
                ))}
                {r.more ? (
                  <li>
                    <Link to="/approvals?box=all">{`외 ${r.more}건 — 결재함에서 보기`}</Link>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
    ) : (
      <div className="ok-line">막힌 신청이 없습니다.</div>
    );
  };

  const staleBody = (): ReactNode => {
    // 오래 머무는 결재 — 결재 집계 oldest(먼저 들어온 순). 그것을 못 읽었으면 홈 집계 stale(진행 중 상위 5 · 단계 포함, BH-home-043, TP5006-01)
    if (stats.isPending && stats.fetchStatus !== 'idle') return <Busy />;
    if (!st && sum?.stale) {
      if (!sum.stale.length) return <div className="ok-line">진행 중인 결재가 없습니다</div>;
      return (
        <table className="tbl box">
          <tbody>
            {sum.stale.map((d) => (
              <tr key={d.id}>
                <td>
                  <Link className="mono" to={docHref(d.id)} title={d.title}>
                    {d.id}
                  </Link>
                </td>
                <td className="muted">{d.step in STEP_NAME ? STEP_NAME[d.step as ApprovalStep] : ''}</td>
                <td className="r">{d.late ? <Badge tone="err">{`${d.days}일`}</Badge> : <span className="num muted">{d.days}일</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    if (!st && stats.isError && summary.isPending && summary.fetchStatus !== 'idle') return <Busy />;
    if (!st) return stats.isError ? <Fail text={LOAD_FAIL} /> : undefined;
    const top = st.oldest.slice(0, 5);
    if (!top.length) return <div className="ok-line">진행 중인 결재가 없습니다</div>;
    return (
      <table className="tbl box">
        <tbody>
          {top.map((d) => {
            const s = stepOf.get(d.id);
            return (
              <tr key={d.id}>
                <td>
                  <Link className="mono" to={docHref(d.id)} title={d.title}>
                    {d.id}
                  </Link>
                </td>
                <td className="muted">{s ? STEP_NAME[s] : ''}</td>
                <td className="r">{d.late ? <Badge tone="err">{`${d.days}일`}</Badge> : <span className="num muted">{d.days}일</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  const section = (s: SectionId): ReactNode => {
    switch (s) {
      case 'appr':
        return apprSection();
      case 'todo':
        return <Todo key={s} rows={rows} loading={todoLoading} failed={todoFailed} />;
      case 'guide':
        return <BuildGuide key={s} onClose={closeGuide} />;
      case 'areas':
        return (
          <Sec key={s} id="areas" title="업무 영역" end={<EndLink to="/system">시스템 홈</EndLink>}>
            {areasBody()}
          </Sec>
        );
      case 'flow':
        return (
          <Sec key={s} title="결재 흐름" end={flowWorst ? <span className="end"><Badge tone="err">{`병목 ${flowWorst.l.replace(' 대기', '')} ${flowWorst.a!.toFixed(1)}일`}</Badge></span> : undefined}>
            {flowBody()}
          </Sec>
        );
      case 'block':
        return (
          <Sec key={s} title="막힘 사유" end={<EndLink to="/rules">검수 기준</EndLink>}>
            {blockBody()}
          </Sec>
        );
      case 'ledger':
        return (
          <Sec key={s} title="현황">
            {ledgerBody()}
          </Sec>
        );
      case 'mine':
        return (
          <Sec key={s} id="mine" title="내 신청" end={<EndLink to="/approvals?box=mine">전체</EndLink>}>
            {mineBody()}
          </Sec>
        );
      case 'stale':
        return (
          <Sec key={s} id="stale" title="오래 머무는 결재" end={<EndLink to="/approvals">결재함</EndLink>}>
            {staleBody()}
          </Sec>
        );
      case 'weeks':
        return (
          <Sec key={s} title="사전 변경 · 최근 6주" end={<EndLink to="/dict-history">변경 내역</EndLink>}>
            {weeksBody()}
          </Sec>
        );
      case 'cand':
        return (
          <Sec key={s} title="내 후보" end={<EndLink to="/candidates">후보 큐</EndLink>}>
            {candBody()}
          </Sec>
        );
    }
  };
  return (
    <>
      <div className="page-header">
        <h1>홈</h1>
        <span className="d" id="today">
          {homeDate(today)}
        </span>
        {ed ? (
          <div className="actions">
            <span className="caption muted" id="dictver">
              <Link to="/std-common" title="공통표준 · 행정표준코드 화면 열기">
                {headBadge(ed.common)}
              </Link>
              {' · '}
              <Link to="/dict-history">{`기관 사전 제정 ${ed.pub.round}차`}</Link>
            </span>
          </div>
        ) : null}
      </div>
      <div className="scroll">
        <div id="home">
          {urgent ? (
            <div className="banner danger urgent" role="status">
              <Icon name={urgent.icon} />
              <span className="grow">
                {urgent.lead} <b>{urgent.n}건</b>
              </span>
              <Go className="btn sm" href={urgent.href}>
                {urgent.action}
              </Go>
            </div>
          ) : null}
          <div className={lf ? 'hl lf' : 'hl'}>
            <div>{cols[0].map(section)}</div>
            <div>{cols[1].map(section)}</div>
          </div>
        </div>
      </div>
    </>
  );
}

