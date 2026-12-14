/**
 * 마이페이지 › 환경(T-P4-204 — 목업 mypage.html 96 ~ 103 · 스크립트 211 ~ 224줄, BH-mypage-051 ~ 054 · 063 · 064 · BH-_shell-077).
 * 고르면 바로 적용 · 이 브라우저에 저장한다(서버 저장 없음 — D-123 ⑧). 저장 막대와 상관없다.
 * - 테마 · 표 밀도: shell/prefs(셸 ShellWatch · main.tsx가 모든 화면에 단다) — 새로고침 없이 문서 data-theme · data-density만 바꾼다(입력 중인 값 유지).
 * - 캔버스 밀도: 모델 화면이 읽는 neodb-cv-density(lod CV_DENSITY_KEY) + 문서 data-cv-density.
 * - 진행 띠: 사용자별로 닫아 둔 영역을 모두 다시 켠다(standardize/band reopenBands).
 * - 시작 화면: 로그인 뒤 첫 화면(pages/LoginPage → loginRules startPath). 단축키: 한 글자 단축키(V·E·R·M — prefs saveSingleKeys).
 */
import { useState } from 'react';
import { useMeData } from '../../context';
import { useToast } from '../../shell/Toast';
import {
  START_NAME,
  applyDensity,
  applyTheme,
  readStart,
  saveDensity,
  saveSingleKeys,
  saveStart,
  saveTheme,
  useDensity,
  useSingleKeys,
  useTheme,
  type Density,
  type StartScreen,
  type Theme,
} from '../../shell/prefs';
import { CV_DENSITY_KEY, readCvDensity, type CvDensity } from '../model/canvas/lod';
import { reopenBands } from '../standardize/band';

const THEME_NAME: Readonly<Record<Theme, string>> = { light: '라이트', dark: '다크', system: '시스템' };
const DENSITY_NAME: Readonly<Record<Density, string>> = { compact: '촘촘 32', default: '기본 36', comfy: '넓게 44' };
const CV_NAME: Readonly<Record<CvDensity, string>> = { compact: '촘촘 16', default: '기본 20', comfy: '넓게 24' };
const CV_PX: Readonly<Record<CvDensity, string>> = { compact: '촘촘 16px', default: '기본 20px', comfy: '넓게 24px' };

const storage = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

function Seg<T extends string>({ id, label, names, value, onPick }: { id: string; label: string; names: Readonly<Record<T, string>>; value: T; onPick(v: T): void }) {
  return (
    <div className="seg" id={id} role="group" aria-label={label}>
      {(Object.keys(names) as T[]).map((v) => (
        <button key={v} type="button" data-v={v} className={v === value ? 'on' : undefined} aria-pressed={v === value} onClick={() => onPick(v)}>
          {names[v]}
        </button>
      ))}
    </div>
  );
}

const Now = () => <span className="now-tag">바로 적용</span>;

export function EnvTab() {
  const me = useMeData();
  const toast = useToast();
  const theme = useTheme();
  const density = useDensity();
  const single = useSingleKeys();
  const [cv, setCv] = useState<CvDensity>(() => readCvDensity(storage()));
  const [start, setStart] = useState<StartScreen>(readStart);
  return (
    <>
      <div className="caption muted u-mb-8">이 탭의 설정은 고르면 바로 적용됩니다. 저장할 필요가 없습니다.</div>
      <div className="set-row">
        <div className="l">
          <b>테마</b>
        </div>
        <div className="flex u-gap-8">
          <Seg
            id="env-theme"
            label="테마"
            names={THEME_NAME}
            value={theme}
            onPick={(t) => {
              saveTheme(t);
              applyTheme(t);
              toast(`테마를 ‘${THEME_NAME[t]}’로 바꿨습니다`, 'info');
            }}
          />
          <Now />
        </div>
        <div className="aside">
          <span>‘시스템’은 운영체제의 밝기 설정을 따릅니다.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>표 밀도</b>
          <span>목록 · 표의 한 줄 높이</span>
        </div>
        <div className="flex u-gap-8">
          <Seg
            id="env-density"
            label="표 밀도"
            names={DENSITY_NAME}
            value={density}
            onPick={(d) => {
              saveDensity(d);
              applyDensity(d);
              toast(`표 밀도를 ‘${DENSITY_NAME[d]}’ 높이로 바꿨습니다 — 목록 · 표(모델 표 보기 · 속성 그리드 포함)에 바로 적용됩니다`, 'info');
            }}
          />
          <Now />
        </div>
        <div className="aside">
          <span>행이 많은 표준 사전 · 표준 맞추기는 촘촘을 권합니다.</span>
          <span>두 줄 칸은 내용만큼 높아집니다.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>캔버스 밀도</b>
          <span>ERD 엔터티 안 속성 한 줄 높이</span>
        </div>
        <div className="flex u-gap-8">
          <Seg
            id="env-cvdensity"
            label="캔버스 밀도"
            names={CV_NAME}
            value={cv}
            onPick={(v) => {
              try {
                localStorage.setItem(CV_DENSITY_KEY, v);
              } catch {
                /* 저장이 막힌 브라우저 — 이번 화면에서만 */
              }
              document.documentElement.dataset.cvDensity = v;
              setCv(v);
              toast(`캔버스 밀도를 ‘${CV_PX[v]}’ 높이로 바꿨습니다 — 모델 화면의 엔터티 속성 줄에 적용됩니다`, 'info');
            }}
          />
          <Now />
        </div>
        <div className="aside">
          <span>속성이 많은 모델은 촘촘을 권합니다 — 한 화면에 더 많은 속성이 보입니다.</span>
          <span>글자 크기(12px)는 그대로이고, 촘촘에서는 상태를 글자색으로만 표시합니다.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>‘처음 표준화’ 진행 띠</b>
          <span>새로 만든 업무 영역의 단계 안내</span>
        </div>
        <div className="flex u-gap-8">
          <button
            type="button"
            className="btn sm"
            id="env-flow"
            onClick={() => {
              const n = reopenBands(me.id);
              toast(n ? `닫았던 진행 띠 ${n}개 영역을 다시 켰습니다 — 그 영역의 모델 · 표준 맞추기 · 용어 자동분석에 다시 보입니다` : '닫아 둔 진행 띠가 없습니다', 'info');
            }}
          >
            닫은 띠 다시 켜기
          </button>
          <Now />
        </div>
        <div className="aside">
          <span>모델 · 표준 맞추기 · 용어 자동분석 위의 ‘① 모델 등록 → ② 표준 입히기 → ③ 남은 용어 → ④ 검증 · 신청’ 띠입니다.</span>
          <span>영역마다 [닫기]로 껐던 띠를 모두 다시 보이게 합니다. 한 번 확정한 영역에는 나오지 않습니다.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>시작 화면</b>
        </div>
        <div className="flex u-gap-8">
          <label className="sr-only" htmlFor="env-start">
            로그인 후 첫 화면
          </label>
          <select
            className="input u-w-240"
            id="env-start"
            value={start}
            onChange={(e) => {
              const v = e.target.value as StartScreen;
              saveStart(v);
              setStart(v);
              toast(`시작 화면을 ‘${START_NAME[v]}’(으)로 바꿨습니다 — 다음 로그인부터`, 'info');
            }}
          >
            {(Object.keys(START_NAME) as StartScreen[]).map((v) => (
              <option key={v} value={v}>
                {START_NAME[v]}
              </option>
            ))}
          </select>
          <Now />
        </div>
        <div className="aside">
          <span>다음 로그인부터 이 화면으로 시작합니다.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>단축키</b>
        </div>
        <div className="flex u-gap-8">
          <label className="flex">
            <input
              type="checkbox"
              id="kb-single2"
              checked={single}
              onChange={(e) => {
                saveSingleKeys(e.target.checked);
                toast(e.target.checked ? '한 글자 단축키를 켰습니다' : '한 글자 단축키를 껐습니다', 'info');
              }}
            />{' '}
            한 글자 단축키(V·E·R·M) 사용
          </label>
          <Now />
        </div>
        <div className="aside">
          <span>화면 낭독기 · 음성 입력을 쓰면 끄세요.</span>
        </div>
      </div>
    </>
  );
}
