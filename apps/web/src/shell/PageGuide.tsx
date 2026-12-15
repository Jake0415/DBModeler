/**
 * 화면 안내 — 목업 app.js pageGuide(2849 ~ 2876줄) · 내용 표 PAGE_GUIDE(pageGuides.ts):
 * - [ⓘ 화면 안내] 단추는 탭 줄(없으면 화면 머리) 오른쪽 끝, 패널은 그 아래. 기본 접힘 — 사용자가 펼친 화면만 펼친 채(사용자별 · 화면별 저장, BH-_shell-053)
 * - 단추 · ?(입력 칸 밖) → 펼침/접힘, 펼치면 [접기]에 초점. 탭이 있는 화면은 지금 탭의 내용(BH-_shell-054)
 * - 패널 안 Esc · [접기] → 접고 단추로 초점(BH-_shell-055)
 * 내용 바꿈(v)은 권한 판정(canNow)으로만 고른다.
 * 사전 계열 화면은 DictTabs(사전 화면 탭 줄 — BH-_shell-056)가 이 단추를 탭 줄 끝에 단다.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { PermId } from '@neodb/rules';
import { useMeData, useToday } from '../context';
import { SCREENS } from '../screens';
import { canNow } from '../session/access';
import { Icon } from './icons';
import { PAGE_GUIDE, type GuideBody } from './pageGuides';

const KEY = (uid: string) => `neodb-guide-${uid}`;
function readOpen(uid: string, file: string): boolean {
  try {
    const m = JSON.parse(localStorage.getItem(KEY(uid)) ?? '{}') as Record<string, unknown>;
    return m[file] === 1;
  } catch {
    return false;
  }
}
function saveOpen(uid: string, file: string, open: boolean): void {
  try {
    const m = JSON.parse(localStorage.getItem(KEY(uid)) ?? '{}') as Record<string, unknown>;
    m[file] = open ? 1 : 0;
    localStorage.setItem(KEY(uid), JSON.stringify(m));
  } catch {
    /* 저장이 막힘 — 이번 화면에서만 */
  }
}

/** 목업 주소(‘dict-grid.html?x=1’) → 앱 경로 */
export function appHref(mock: string): string {
  const [file, rest] = [mock.split(/[?#]/)[0]!, mock.slice(mock.split(/[?#]/)[0]!.length)];
  const s = SCREENS.find((x) => x.mockup === file);
  return s ? s.path + rest : '/';
}

const inField = (t: EventTarget | null) => t instanceof Element && !!t.closest('input,textarea,select,[contenteditable="true"],[contenteditable=""]');

/**
 * 화면 안내 단추 · 패널 — file = 목업 파일 이름, tab = 지금 탭(탭별 내용이 있으면). 안내가 없는 화면이면 null.
 * 단추와 패널은 화면이 놓을 곳에 따로 그린다(단추 = 탭 줄 · 머리 끝, 패널 = 그 아래).
 * can = 변형 고르기 판정(선택) — 시스템별 권한처럼 화면만 아는 판정을 줄 때. 안 주면 canNow(나, 권한, 오늘).
 */
export function usePageGuide(file: string, tab?: string, canOf?: (perm: string) => boolean): { button: ReactNode; panel: ReactNode } | null {
  const me = useMeData();
  const today = useToday();
  const id = useId();
  const panelId = `${id}-pg`;
  const [open, setOpen] = useState(() => readOpen(me.id, file));
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLElement>(null);
  const focusX = useRef(false);
  const base = PAGE_GUIDE[file];
  const set = (o: boolean) => {
    setOpen(o);
    saveOpen(me.id, file, o);
  };
  useEffect(() => {
    if (!base) return;
    // document에서 먼저 받는다 — 셸의 ?(단축키 창)는 window에서 defaultPrevented를 보고 건너뛴다
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || inField(e.target) || document.querySelector('.overlay.open')) return;
      e.preventDefault();
      setOpen((o) => {
        saveOpen(me.id, file, !o);
        focusX.current = !o;
        return !o;
      });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [base, me.id, file]);
  useEffect(() => {
    if (open && focusX.current) box.current?.querySelector<HTMLElement>('.pg-x')?.focus();
    focusX.current = false;
  }, [open]);
  if (!base) return null;
  const can = canOf ?? ((p: string) => canNow(me, p as PermId, today));
  const variant = (base.v ?? []).find((x) => x.if(can));
  const g: GuideBody = { ...base, ...(variant ?? {}), ...(tab && base.t?.[tab] ? base.t[tab] : {}) };
  const meta = ([['언제', g.when], ['누가', g.who], ['참고', g.note]] as const).filter((x) => x[1]);
  const fold = () => {
    set(false);
    btn.current?.focus();
  };
  const button = (
    <button ref={btn} type="button" className="pg-btn" aria-controls={panelId} aria-expanded={open} title={open ? '화면 안내 접기 (?)' : '이 화면에서 무엇을 하는지 · 사용 방법 (?)'} onClick={() => set(!open)}>
      <Icon name="info" size={14} />
      화면 안내
      <Icon name={open ? 'up' : 'down'} size={12} />
    </button>
  );
  const panel = (
    <section
      ref={box}
      className={`pguide${g.ro ? ' ro' : ''}`}
      id={panelId}
      aria-label={`${g.n} 화면 안내`}
      hidden={!open}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          fold();
        }
      }}
    >
      <div className="pg-line">
        <span className="ic" aria-hidden="true">
          <Icon name="info" size={14} />
        </span>
        <p className="pg-d">{g.d}</p>
        <button type="button" className="iconbtn sm pg-x" aria-label="화면 안내 접기" title="접기 (?)" onClick={fold}>
          <Icon name="up" size={14} />
        </button>
      </div>
      <ol className="pg-steps">
        {(g.s ?? []).map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      {g.x?.length ? (
        <div className="pg-x3">
          {g.x.map((sec) => (
            <div className="pg-sec" key={sec.h}>
              <h3>{sec.h}</h3>
              <dl>
                {sec.items.map(([t, v]) => (
                  <GuideItem key={t} t={t} v={v} />
                ))}
              </dl>
            </div>
          ))}
        </div>
      ) : null}
      <div className="pg-meta">
        {meta.map(([k, t]) => (
          <span key={k}>
            <b>{k}</b>
            {t}
          </span>
        ))}
        {g.l?.length ? (
          <span className="pg-links">
            {g.l.map(([h, t]) => (
              <Link key={h} to={appHref(h)}>
                {t}
              </Link>
            ))}
          </span>
        ) : null}
      </div>
    </section>
  );
  return { button, panel };
}

function GuideItem({ t, v }: { t: string; v: string }) {
  return (
    <>
      <dt>{t}</dt>
      <dd>{v}</dd>
    </>
  );
}

/** 사전 화면 탭 줄 — 목업 DICT_TABS(app.js 2877줄): 묶음 사이 구분선, 지금 화면 강조(업로드 이력은 사전 엑셀 일괄 묶음), 끝에 화면 안내 단추 */
type DictTab = readonly [string, string, (readonly string[])?];
const DICT_TABS: ReadonlyArray<DictTab | 0> = [
  ['/dictionary', '통합 검색'],
  ['/excel-import', '사전 엑셀 일괄', ['/uploads']],
  0,
  ['/dict-grid', '직접 등록'],
  0,
  ['/candidates', '후보 큐'],
  ['/dict-history', '변경 내역'],
  0,
  ['/domain-groups', '도메인 그룹 · 분류'],
  ['/datatypes', '데이터 타입 · 축약명'],
  ['/std-common', '공통표준 · 행정표준코드'],
  ['/rules', '검수 기준'],
];

export function DictTabs(): ReactNode {
  const { pathname } = useLocation();
  const file = SCREENS.find((s) => s.path === pathname)?.mockup ?? '';
  const guide = usePageGuide(file);
  return (
    <>
      <nav className="tabs dtabs" aria-label="표준 사전 화면">
        {DICT_TABS.map((t, i) => {
          if (!t) return <span className="dsep" aria-hidden="true" key={`s${i}`} />;
          const on = t[0] === pathname || (t[2] ?? []).includes(pathname);
          return (
            <Link key={t[0]} to={t[0]} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}>
              {t[1]}
            </Link>
          );
        })}
        {guide?.button}
      </nav>
      {guide?.panel}
    </>
  );
}
