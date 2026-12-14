/**
 * 마이페이지(SC-51) — 목업 mypage.html. 세션만 있으면 열린다(권한 id 없음).
 * - 머리(22 ~ 25 · 130줄): 아바타(이름 첫 글자) · 이름 · 역할 배지(Me.roleNames, 없으면 ‘조회만’)
 * - 알림 설정(T-P3-703 · #notify): 종류마다 앱 알림 · 메일(NotifyPrefs) + 아래 저장 바 — 고친 값은 탭을 바꿔도 남는다
 * - 내 신청(T-P3-042 · #mine): 결재함 ‘내 신청’ 요약(MineTab)
 * - 탭(목업 26 ~ 34줄 순서): 프로필 · 내 신청 · 내 작업 · 복구 사본 · 알림 설정 · 보안 · 환경(T-P4-204). 주소 #해시로 바로 열기, 맞는 탭이 없으면 프로필
 * - 내 작업(WorkTab) · 환경(EnvTab — 바로 적용, 저장 막대와 무관). 저장 막대가 떠 있으면 탭의 바로 적용 버튼은 보조 버튼(barOn)
 * - 프로필: 기본 정보(회사 · 부서 · 이름 · ID) 조회 전용, 연락처 · 표시 이름은 고쳐서 아래 저장 막대로 저장(T-P4-203b — profileForm · SaveBar).
 *   저장 막대는 프로필 · 알림 설정을 함께 센다(목업 224 ~ 283줄).
 * - 보안: 인증 방식(목업 기본 local) · 비밀번호 변경(authChangePassword). 비밀번호 값은 입력 칸(DOM)에만 — 상태 · 캐시 · 저장소 · 주소에 넣지 않는다.
 *   실패하면 세 칸을 비운다(F-182와 같은 규칙). 접속 중인 세션 · 최근 로그인(T-P4-203b)도 보안 탭에.
 * 403 화면에서 온 ?req=&what=은 역할 변경 요청이 없어 무시한다.
 */
import { useEffect, useState } from 'react';
import type { Me } from '@neodb/api-client';
import { useMeData } from '../../context';
import { TabList, TabPanel, useHashTab, type TabDef } from '../../shell/Tabs';
import { NotifyTable, useNotifyPrefs } from './NotifyPrefs';
import { SaveBar, useMySaveBar } from './SaveBar';
import { useProfileForm } from './profileForm';
import { EnvTab } from './EnvTab';
import { MineTab } from './MineTab';
import { ProfileTab } from './ProfileTab';
import { RecoveryTab } from './RecoveryTab';
import { SecurityTab } from './SecurityTab';
import { WorkTab } from './WorkTab';
import { recoverStore } from '../model/recover/store';
import { usePageGuide } from '../../shell/PageGuide';

const TABS: readonly TabDef[] = [
  { id: 'profile', label: '프로필' },
  { id: 'mine', label: '내 신청' },
  { id: 'work', label: '내 작업' },
  { id: 'recovery', label: '복구 사본' },
  { id: 'notify', label: '알림 설정' },
  { id: 'security', label: '보안' },
  { id: 'env', label: '환경' },
];

function RoleBadges({ me, id }: { me: Me; id: string }) {
  return (
    <span className="role-tag" id={id}>
      {me.roleNames.length ? (
        me.roleNames.map((n) => (
          <span className="badge" key={n}>
            {n}
          </span>
        ))
      ) : (
        <span className="faint">조회만</span>
      )}
    </span>
  );
}

export function MyPage() {
  const me = useMeData();
  const [tab, setTab] = useHashTab(TABS);
  const guide = usePageGuide('mypage.html', tab);
  const np = useNotifyPrefs(tab === 'notify');
  const pf = useProfileForm();
  const bar = useMySaveBar(pf, np, () => setTab('profile'));
  const barOn = bar.n > 0;
  // 복구 사본 수(#rc-n — 목업 탭 배지를 탭 글자 끝 숫자로)
  const [rcN, setRcN] = useState(0);
  useEffect(() => {
    let stop = false;
    void recoverStore()
      .list(me.id)
      .then((L) => !stop && setRcN(L.length));
    return () => {
      stop = true;
    };
  }, [me.id]);
  const tabs = TABS.map((t) => (t.id === 'recovery' && rcN ? { ...t, label: `${t.label} ${rcN}` } : t.id === 'notify' ? { ...t, dirty: np.n } : t.id === 'profile' ? { ...t, dirty: pf.n } : t));
  return (
    <>
      <div className="page-header mp-head">
        <span className="avatar" id="av" aria-hidden="true">
          {me.name.slice(0, 1)}
        </span>
        <h1 id="nm">{me.name}</h1>
        <RoleBadges me={me} id="rb" />
      </div>
      <TabList scope="mp" label="마이페이지" tabs={tabs} current={tab} onSelect={setTab} end={guide?.button} />
      {guide?.panel}
      <div className="scroll">
        <div className="pad">
          <TabPanel scope="mp" id={tab} className="set-wrap">
            {tab === 'security' ? <SecurityTab me={me} barOn={barOn} /> : tab === 'work' ? <WorkTab /> : tab === 'env' ? <EnvTab /> : tab === 'recovery' ? <RecoveryTab onCount={setRcN} /> : tab === 'notify' ? <NotifyTable p={np} /> : tab === 'mine' ? <MineTab /> : <ProfileTab me={me} barOn={barOn} form={pf} />}
          </TabPanel>
        </div>
      </div>
      <SaveBar b={bar} />
    </>
  );
}
