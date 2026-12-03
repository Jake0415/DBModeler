/**
 * 홈 틀(SC-55) — 목업 home.html. 대표 역할(lead)별 배치 · 섹션 제목 · 머리 링크는 목업대로(layout.ts), 값은 계약에 있는 것만:
 * - ‘오늘 할 일’ › ‘7일 안 만료 계정’(users 권한 — iamListUsers, 108줄) · DA ‘사전 구축 순서’ 카드(사용자별 닫기, 226 ~ 236줄)
 * - 그 밖의 섹션 본문은 결재 · 모델 · 사전 API가 없어 빈 상태 ‘아직 연결되지 않았습니다’(조정자 판정 ⑤ — 거짓 ‘없음’ · 0건을 쓰지 않는다)
 * 그리지 않음: 긴급 배너(33줄 — 계산할 값 없음) · 사전 판 링크(72줄 — 값의 API 없음). 사람이 친 이름은 글자로만(R-01).
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { daysLeft } from '../settings/userRules';
import { useAllUsers, useListFailure } from '../settings/useUsers';
import { homeDate, homeLayout, leadOf, type SectionId } from './layout';

export const NOT_YET = '아직 연결되지 않았습니다';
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

function Sec({ id, title, end, children }: { id?: string; title: string; end?: ReactNode; children?: ReactNode }) {
  return (
    <section className="sec" id={id}>
      <div className="sec-h">
        <h2>{title}</h2>
        {end}
      </div>
      {children ?? <NotYet />}
    </section>
  );
}

const EndLink = ({ to, children }: { to: string; children: string }) => (
  <Link className="end" to={to}>
    {children}
  </Link>
);

/** 오늘 할 일 › 7일 안 만료 계정(목업 108줄) — users 권한일 때만 부른다 */
function ExpiringRow() {
  const today = useToday();
  const q = useAllUsers(true);
  const f = useListFailure(q.error);
  if (f) return f.kind === 'session' ? null : <div className="ok-line u-danger">{f.text}</div>;
  if (q.isPending) return <div className="ok-line" aria-busy="true" />;
  const soon = q.data
    .filter((u) => u.status !== 'stopped')
    .map((u) => ({ u, d: daysLeft(u.until, today) }))
    .filter((x): x is { u: (typeof q.data)[number]; d: number } => x.d !== null && x.d >= 0 && x.d <= 7);
  if (!soon.length) return <div className="ok-line">문제 없음: 7일 안 만료 계정 0건</div>;
  return (
    <table className="tbl box">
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
        <tr>
          <td>7일 안 만료 계정</td>
          <td className="r num">{soon.length}</td>
          <td className="r num">—</td>
          <td>
            <span className="badge b-warning">{soon.map((x) => `${x.u.name} D-${x.d}`).join(' · ')}</span>
          </td>
          <td className="r">
            <Link to="/settings?tab=users">사용자 · 역할</Link>
          </td>
        </tr>
      </tbody>
    </table>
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

export function HomePage() {
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const [closed, setClosed] = useState(() => readClosed(me.id));
  const canUsers = canNow(me, 'users', today);
  const { lf, cols } = homeLayout({
    lead: leadOf(me.roles),
    canEditModel: canNow(me, 'model.edit', today),
    isDa: me.roles.includes('da'),
    isModeler: me.roles.includes('modeler'),
    guideClosed: closed,
  });
  const closeGuide = () => {
    try {
      localStorage.setItem(guideKey(me.id), '1');
    } catch {
      /* 저장 못 해도 이번에는 닫는다 */
    }
    setClosed(true);
    toast('사전 구축 순서 안내를 닫았습니다', 'info');
  };
  const section = (s: SectionId): ReactNode => {
    switch (s) {
      case 'appr':
        return (
          <section className="sec" id="my-appr" key={s}>
            <div className="sec-h">
              <h2>내 결재 · 기한 넘김</h2>
              <span className="end">
                <Link to="/approvals?box=queue">결재함</Link>
              </span>
            </div>
            <NotYet />
            <div className="ok-line">모델 편집 권한이 없어 왼쪽 모델 트리는 접어 두었습니다. 트리 아래 [접기] 단추로 펼칠 수 있습니다.</div>
          </section>
        );
      case 'todo':
        return (
          <Sec key={s} title="오늘 할 일">
            {canUsers ? <ExpiringRow /> : undefined}
          </Sec>
        );
      case 'guide':
        return <BuildGuide key={s} onClose={closeGuide} />;
      case 'areas':
        return <Sec key={s} id="areas" title="업무 영역" end={<EndLink to="/system">시스템 홈</EndLink>} />;
      case 'flow':
        return <Sec key={s} title="결재 흐름" />;
      case 'block':
        return <Sec key={s} title="막힘 사유" end={<EndLink to="/rules">검수 기준</EndLink>} />;
      case 'ledger':
        return <Sec key={s} title="현황" />;
      case 'mine':
        return <Sec key={s} id="mine" title="내 신청" end={<EndLink to="/approvals?box=mine">전체</EndLink>} />;
      case 'stale':
        return <Sec key={s} id="stale" title="오래 머무는 결재" end={<EndLink to="/approvals">결재함</EndLink>} />;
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
          <div className={lf ? 'hl lf' : 'hl'}>
            <div>{cols[0].map(section)}</div>
            <div>{cols[1].map(section)}</div>
          </div>
        </div>
      </div>
    </>
  );
}
