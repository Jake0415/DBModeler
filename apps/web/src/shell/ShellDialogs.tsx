/**
 * 셸이 여는 창 셋 — 목업 buildShell #mo-about · #mo-keys(app.js 3622 ~ 3650줄) · 전체 검색 창(#gsearch → 명령 팔레트).
 * - 단축키 창(BH-_shell-043 · 051 · 052): 공통 · 모델 캔버스 단축키 표 + ‘한 글자 단축키(V·E·R·M) 사용’ 체크 — 저장 키 하나(prefs SINGLE_KEYS_KEY, F-675)
 * - 제품 정보 창(BH-_shell-045 ~ 048): 제품 · 버전 · 빌드 · 배포 환경 · 사전 기준 · 기관 · 릴리스 노트 · 오픈소스 라이선스 · 지원. 열면 본 버전으로 기록(새 기능 점 · 배지 사라짐)
 * - 전체 검색 창(BH-_shell-019 · 020): 열면 검색어 입력에 초점 · 빈 칸. 검색 결과(사전 · 결재 문서 · 모델 · 화면)는 T-P3-708(BH-_shell-021 ~ 026)
 * 전역 단축키(Shell): ?(입력 칸 밖 · 화면 안내가 먼저 받지 않았을 때) → 단축키 창, Ctrl+K(Mac Cmd+K) → 전체 검색 창.
 */
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useApi, useMeData } from '../context';
import { BUILD_INFO, ORG_NAME } from '../lib/buildInfo';
import { Dialog } from './Dialog';
import { Icon, Mark } from './icons';
import { saveSeenVersion, saveSingleKeys, useSingleKeys } from './prefs';
import { useToast } from './Toast';

type Which = 'keys' | 'about' | 'search' | null;
interface Api {
  open: (w: Exclude<Which, null>, back?: () => HTMLElement | null) => void;
}
const Ctx = createContext<Api>({ open: () => {} });
export const useShellDialogs = (): Api => useContext(Ctx);

const userBtn = () => document.getElementById('btn-user');

export function ShellDialogsProvider({ children }: { children: ReactNode }) {
  const [which, setWhich] = useState<{ w: Which; back?: () => HTMLElement | null }>({ w: null });
  const api: Api = { open: (w, back) => setWhich({ w, back }) };
  const close = () => setWhich({ w: null });
  return (
    <Ctx.Provider value={api}>
      {children}
      {which.w === 'keys' && <KeysDialog onClose={close} back={which.back} />}
      {which.w === 'about' && <AboutDialog onClose={close} back={which.back} />}
      {which.w === 'search' && <SearchDialog onClose={close} back={() => document.getElementById('gsearch')} />}
    </Ctx.Provider>
  );
}

/** 사용자 메뉴에서 연 창은 닫으면 사용자 단추로 초점(메뉴 항목은 메뉴와 함께 사라진다) */
export const backToUserButton = userBtn;

function Head({ id, title, onClose, mark }: { id: string; title: string; onClose: () => void; mark?: boolean }) {
  return (
    <div className="flex">
      {mark && <Mark size={28} />}
      <h3 id={id}>{title}</h3>
      <span className="grow" />
      <button type="button" className="iconbtn" aria-label="닫기" style={{ width: 28, height: 28 }} onClick={onClose}>
        <Icon name="x" />
      </button>
    </div>
  );
}

const K = ({ k }: { k: string }) => <kbd>{k}</kbd>;
const KEY_ROWS: Array<[ReactNode, string]> = [
  [<><K k="V" /> <K k="E" /> <K k="R" /> <K k="M" /></>, '선택 · 엔터티 · 관계 · 메모 도구'],
  [<K k="Enter" />, '선택한 엔터티에 속성 추가'],
  [<K k="Delete" />, '선택 삭제 (영향 확인)'],
  [<><K k="Ctrl" /><K k="Z" /> / <K k="Ctrl" /><K k="Y" /></>, '내 편집 되돌리기 / 다시 실행'],
  [<><K k="Ctrl" /><K k="F" /></>, '표 보기 · 찾기/바꾸기'],
  [<><K k="Shift" /><K k="1" /> · <K k="Shift" /><K k="2" /></>, '전체 맞춤 · 선택 맞춤'],
  [<><K k="E" /> → <K k="Enter" /></>, '보이는 곳 가운데에 엔터티 놓기'],
];

export function KeysDialog({ onClose, back }: { onClose: () => void; back?: () => HTMLElement | null }) {
  const id = useId();
  const single = useSingleKeys();
  return (
    <Dialog
      labelledBy={`${id}-t`}
      width={560}
      onClose={onClose}
      back={back}
      bodyStyle={{ maxHeight: '60vh', overflow: 'auto' }}
      head={<Head id={`${id}-t`} title="단축키" onClose={onClose} />}
      foot={
        <button type="button" className="btn primary" onClick={onClose}>
          닫기
        </button>
      }
    >
      <table className="tbl sc-table">
        <tbody>
          <tr>
            <td colSpan={2}>
              <b>공통</b>
            </td>
          </tr>
          <tr>
            <td><K k="?" /></td>
            <td>단축키 도움말</td>
          </tr>
          <tr>
            <td><K k="Ctrl" /><K k="K" /></td>
            <td>검색·명령</td>
          </tr>
          <tr>
            <td><K k="Esc" /></td>
            <td>닫기 · 취소</td>
          </tr>
          <tr>
            <td colSpan={2}>
              <b>모델 캔버스</b> <span className="caption muted">캔버스에 포커스가 있을 때만</span>
            </td>
          </tr>
          {KEY_ROWS.map(([k, t]) => (
            <tr key={t}>
              <td>{k}</td>
              <td>{t}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="flex caption" style={{ marginTop: 12 }}>
        <input type="checkbox" id="kb-single" checked={single} onChange={(e) => saveSingleKeys(e.target.checked)} /> 한 글자 단축키(V·E·R·M) 사용 — 끄면 화면 낭독기·음성 입력과 충돌하지 않습니다
      </label>
    </Dialog>
  );
}

/** 사전 기준 — 지금 쓰는 공통표준 판(제정 차수 · 판). 기관 사전 제정 차수는 공표 기록 계약(P3 공표)이 생기면 붙인다 — 지금 계약에 없음 */
function useCommonEdition(): string {
  const api = useApi();
  const q = useQuery({
    queryKey: ['dict', 'editions'],
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryListCommonEditions', { signal });
      if (!r.ok) throw new Error(String(r.status));
      return r.data;
    },
    retry: false,
    staleTime: 60_000,
  });
  const list = q.data?.items ?? [];
  const c = list.find((e) => e.current) ?? list[0];
  return c ? `${c.round}차(${c.ver})` : '—';
}

export function AboutDialog({ onClose, back }: { onClose: () => void; back?: () => HTMLElement | null }) {
  const id = useId();
  const me = useMeData();
  const toast = useToast();
  const common = useCommonEdition();
  const b = BUILD_INFO;
  // 열면 이 버전을 본 것으로 기록 — 새 기능 점 · 배지가 사라진다(목업 openAbout)
  useEffect(() => saveSeenVersion(me.id, b.version), [me.id, b.version]);
  return (
    <Dialog
      labelledBy={`${id}-t`}
      width={520}
      onClose={onClose}
      back={back}
      head={<Head id={`${id}-t`} title="제품 정보" onClose={onClose} mark />}
      foot={
        <>
          <button type="button" className="btn" onClick={() => toast('버전 정보를 복사했습니다', 'info')}>
            버전 정보 복사
          </button>
          <button type="button" className="btn primary" onClick={onClose}>
            닫기
          </button>
        </>
      }
    >
      <dl className="kv">
        <dt>제품</dt>
        <dd>
          <b>{b.product}</b> — 웹 데이터 모델러 · 데이터 표준 사전
        </dd>
        <dt>버전</dt>
        <dd className="mono">{b.version}</dd>
        <dt>빌드</dt>
        <dd className="mono">{b.build}</dd>
        <dt>배포 환경</dt>
        <dd>{b.env}</dd>
        <dt>사전 기준</dt>
        <dd>공통표준 {common}</dd>
        <dt>기관</dt>
        <dd>{ORG_NAME}</dd>
      </dl>
      <div className="section-t">릴리스 노트 · {b.version}</div>
      <ul className="caption" style={{ margin: 0, paddingLeft: 18, lineHeight: '22px' }}>
        <li>산출물 화면: 테이블 정의서·준수검사·개인정보 컬럼 목록</li>
        <li>모델: 표 보기(일괄편집·찾기/바꾸기), 모델 검토, 제약·인덱스, 서브타입·배타 관계</li>
        <li>실시간 공동 편집, 내 편집만 되돌리기</li>
        <li>DBMS 비교: DB 카탈로그에 파일로 수집한 판 기준(운영 DB 접속 수집은 다음 버전)</li>
      </ul>
      <div className="section-t">오픈소스 라이선스</div>
      <div className="caption" style={{ lineHeight: '20px' }}>
        React Flow (MIT) · Yjs (MIT) · elkjs (EPL-2.0) · Pretendard (OFL-1.1) · Geist Mono (OFL-1.1){' '}
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault();
            toast('라이선스 전문을 엽니다', 'info');
          }}
        >
          전문 보기
        </a>
      </div>
      <div className="section-t">지원</div>
      <div className="caption">데이터정책팀 · 내선 1234 · neodb@kda.go.kr</div>
    </Dialog>
  );
}

/** 전체 검색 창 — 열면 빈 검색어 입력에 초점. 결과 목록은 T-P3-708 */
export function SearchDialog({ onClose, back }: { onClose: () => void; back?: () => HTMLElement | null }) {
  const id = useId();
  const [q, setQ] = useState('');
  return (
    <Dialog
      labelledBy={`${id}-t`}
      width={640}
      onClose={onClose}
      back={back}
      head={<Head id={`${id}-t`} title="전체 검색" onClose={onClose} />}
      foot={
        <button type="button" className="btn" onClick={onClose}>
          닫기
        </button>
      }
    >
      <input className="input" type="search" aria-label="검색어" placeholder="표준 사전 · 결재 문서 · 모델 · 화면 찾기" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%' }} />
    </Dialog>
  );
}
