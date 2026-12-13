/**
 * 홈(SC-55) — 목업 home.html. 대표 역할(lead)별 배치 · 섹션 제목 · 머리 링크는 목업대로(layout.ts), 값은 계약에 있는 것만:
 * - 긴급 배너(124 ~ 129줄) · 오늘 할 일(89 ~ 133줄 — todo.ts) · 내 결재 · 기한 넘김(211 ~ 222줄) · 내 신청(180 ~ 186줄) ·
 *   결재 흐름 · 막힘 사유 · 오래 머무는 결재(189 ~ 205줄) · DA ‘사전 구축 순서’ 카드(226 ~ 236줄)
 * - 값의 API가 아직 없는 섹션(업무 영역 · 현황 · 사전 변경 · 내 후보)은 빈 상태 ‘아직 연결되지 않았습니다’(조정자 판정 ⑤ — 거짓 ‘없음’ · 0건을 쓰지 않는다)
 * - 값을 읽지 못한 행은 그리지 않고, 그때는 ‘처리할 일이 없습니다’로 접지 않는다(거짓 ‘없음’ 금지). 사람이 친 이름 · 제목은 글자로만(R-01).
 * 권한 영향: 부를 값은 canNow로 정한다 — 관리 변경 요청은 admin.confirm · users, 사용자 · 결재 공백은 users, 집계는 appr.da · appr.final · settings.
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useApprToday, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { daysLeft } from '../settings/userRules';
import { useAllUsers, useListFailure } from '../settings/useUsers';
import { docAge, isLive, STEP_NAME } from '../approvals/apprRules';
import { useBoxList } from '../approvals/useAppr';
import type { ApprovalSummary } from '@neodb/api-client';
import { homeDate, homeLayout, leadOf, type SectionId } from './layout';
import { apprRows, flowBars, mineSplit, splitTodo, todoRows, urgentOf, type OrgLateDoc, type TodoInput, type TodoRow } from './todo';
import { gapSystems, useApprStats, useCandWait, useDictCount, useMyAdminRequests, useSystemsAreas, useWaitingAdminRequests } from './useHome';

export const NOT_YET = '아직 연결되지 않았습니다';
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
                <td>{t.st ? <Badge tone={t.st.tone}>{t.st.text}</Badge> : null}</td>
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

const val = <T,>(q: { data?: T; isError: boolean }): T | undefined => (q.isError ? undefined : q.data);

export function HomePage() {
  const me = useMeData();
  const today = useToday();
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
  const sa = useSystemsAreas(can('model.view') && ((isAdmin && canUsers) || has('modeler')));
  const cand = useCandWait(has('da') && can('dict.view'));
  const dict = useDictCount(!me.roles.length && can('dict.view'));

  const st = val(stats);
  const allList = val(allDocs)?.items;
  const stepOf = new Map((allList ?? []).map((d) => [d.id, d.step] as const));
  const orgLateDocs: OrgLateDoc[] = isAdmin && st ? st.oldest.filter((o) => o.late).map((o) => ({ id: o.id, title: o.title, days: o.days, ...(stepOf.get(o.id) ? { step: stepOf.get(o.id)! } : {}) })) : [];
  const ars = val(waitAR);
  const saData = val(sa);
  const myBad = saData && has('modeler') ? saData.flatMap((x) => (me.systems.includes('전체') || me.systems.includes(x.system.code) ? x.areas : [])).filter((a) => !a.off && a.version.state === 'edit' && (a.bad ?? 0) > 0) : undefined;

  const input: TodoInput = { today, apprToday: apprDay, roles: me.roles, until: me.until };
  const q = val(queue)?.items;
  const m = val(mine)?.items;
  if (q) input.queue = q;
  if (m) input.mine = m;
  if (auditorOnly && allList) input.auditDone = allList.filter((d) => d.step === 'done').length;
  if (ars && can('admin.confirm')) input.confirmWait = ars.filter((x) => x.canConfirm).length;
  if (ars && isAdmin) input.profileReqs = ars.filter((x) => x.kind === 'profile' && x.requester !== me.id).map((x) => ({ id: x.requester, name: x.requesterName }));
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

  const used = [queue, mine, waitAR, myAR, stats, users, sa, cand, dict, allDocs].filter((x) => x.fetchStatus !== 'idle' || x.status !== 'pending');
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
  const { lf, cols } = homeLayout({ lead, canEditModel: can('model.edit'), isDa: has('da'), isModeler: has('modeler'), guideClosed: closed });

  const apprSection = () => {
    const body = (() => {
      if (queue.isPending || (isAdmin && stats.isPending)) return { n: 0, el: <Busy /> };
      if (!q) return { n: 0, el: <Fail text={LOAD_FAIL} /> };
      const a = apprRows(q, orgLateDocs, apprDay, isAdmin && st ? st.late : 0);
      // Admin 집계를 읽지 못하면 기관 전체 기한 넘김은 모른다 — ‘없습니다’ 대신 안내, 읽은 내 차례는 그대로(TP4107-07)
      const orgFail = isAdmin && !st && stats.isError ? <Fail text={ORG_LATE_FAIL} /> : null;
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

  const flowBody = (): ReactNode => {
    if (allDocs.isPending) return <Busy />;
    if (!allList) return <Fail text={LOAD_FAIL} />;
    const { bars, worst } = flowBars(allList, apprDay, st?.slaDays ?? 3);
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
  const flowWorst = allList ? flowBars(allList, apprDay, st?.slaDays ?? 3).worst : null;

  const blockBody = (): ReactNode => {
    if (stats.isPending && stats.fetchStatus !== 'idle') return <Busy />;
    if (!st) return stats.isError ? <Fail text={LOAD_FAIL} /> : undefined;
    const top = st.reasons
      .slice()
      .sort((a, b) => b.n - a.n)
      .slice(0, 5);
    return top.length ? (
      <ol className="reasons">
        {top.map((r) => (
          <li key={r.text}>
            {r.text} <span className="num muted">{r.n}건</span>
          </li>
        ))}
      </ol>
    ) : (
      <div className="ok-line">막힌 신청이 없습니다.</div>
    );
  };

  const staleBody = (): ReactNode => {
    if (stats.isPending && stats.fetchStatus !== 'idle') return <Busy />;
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
        return <Sec key={s} id="areas" title="업무 영역" end={<EndLink to="/system">시스템 홈</EndLink>} />;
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
        return <Sec key={s} title="현황" />;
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
        return <Sec key={s} title="사전 변경 · 최근 6주" end={<EndLink to="/dict-history">변경 내역</EndLink>} />;
      case 'cand':
        return <Sec key={s} title="내 후보" end={<EndLink to="/candidates">후보 큐</EndLink>} />;
    }
  };
  return (
    <>
      <div className="page-header">
        <h1>홈</h1>
        <span className="d" id="today">
          {homeDate(today)}
        </span>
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

