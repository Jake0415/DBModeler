/**
 * 마이페이지 저장 막대(T-P4-203b — 목업 mypage.html 224 ~ 283줄) — 프로필(연락처 · 표시 이름) · 알림 설정을 한 막대로. 환경 · 보안 · 위임은 바로 적용이라 무관.
 * - ‘저장하지 않은 변경 N건 · {탭들}’ · [변경 보기](탭 · 항목 · 이전 → 새 값) · [되돌리기] · [저장] — BH-mypage-055 ~ 057.
 * - [저장] = 바뀐 탭을 먼저 모두 검사 — 프로필에 오류가 있으면 아무것도 저장하지 않고 프로필 탭을 열어 첫 오류 칸에 초점 ·
 *   ‘저장하지 않았습니다 — 프로필의 오류 N건을 고쳐 주세요’(BH-mypage-058). 없으면 모두 저장하고 토스트 하나 ‘저장했습니다 — …’ · ‘저장됨 · HH:MM’ 2.5초(BH-mypage-059).
 * - Ctrl+S · Cmd+S = [저장](바뀐 것이 없으면 ‘바뀐 내용이 없습니다’ — BH-mypage-061), 저장하지 않은 변경이 있으면 떠나기 확인(BH-mypage-062).
 */
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../shell/Toast';
import type { NotifyPrefsState } from './NotifyPrefs';
import type { ProfileForm } from './profileForm';

const SAVED_MS = 2500;
const hhmm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** 저장 · 되돌리기 뒤 막대의 단추가 사라진다 — 초점이 거기 있었으면 열린 탭으로(목업 237줄) */
function focusTab(): void {
  const a = document.activeElement;
  if (!a || a === document.body || a.closest('#setbar')) document.querySelector<HTMLElement>('.page-tabs [role="tab"][aria-selected="true"]')?.focus();
}
/** 목업 fShow — 빈 값은 ‘(빈 값)’, 체크는 켬/끔 */
const show = (v: string) => (v === '' ? '(빈 값)' : v);

export interface BarItem {
  key: string;
  tab: string;
  name: string;
  from: string;
  to: string;
}

export function useMySaveBar(pf: ProfileForm, np: NotifyPrefsState, goProfile: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const running = useRef(false);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(''), SAVED_MS);
    return () => clearTimeout(t);
  }, [saved]);
  const tabs = { profile: pf.n, notify: np.n };
  const n = pf.n + np.n;
  const items: BarItem[] = [
    ...pf.changes.map((c) => ({ key: `p:${c.field}`, tab: '프로필', name: c.name, from: show(c.from), to: show(c.to) })),
    ...np.changes.map((c) => ({ key: `n:${c.key}`, tab: '알림 설정', name: c.name, from: c.to ? '끔' : '켬', to: c.to ? '켬' : '끔' })),
  ];
  const tabNames = [pf.n ? '프로필' : '', np.n ? '알림 설정' : ''].filter(Boolean).join(', ');

  /** 저장 — 끝나고 열린 탭으로 초점을 옮겨도 되면 true(프로필 오류로 칸에 초점을 줬으면 false) */
  const save = async (): Promise<boolean> => {
    if (!n || running.current) return false;
    running.current = true;
    setBusy(true);
    setSaved('');
    try {
      if (pf.n) {
        const bad = await pf.check();
        if (bad.length) {
          goProfile();
          pf.focus(bad[0]!);
          toast(`저장하지 않았습니다 — 프로필의 오류 ${bad.length}건을 고쳐 주세요`, 'danger');
          return false;
        }
      }
      const done: string[] = [];
      if (pf.n) {
        const r = await pf.commit();
        if (r.kind === 'field') {
          goProfile();
          pf.focus(r.field);
          toast('저장하지 않았습니다 — 프로필의 오류 1건을 고쳐 주세요', 'danger');
          return false;
        }
        if (r.kind === 'fail') return true;
        done.push(r.label);
      }
      if (np.n && (await np.commit())) done.push('알림 설정');
      if (done.length) {
        toast(`저장했습니다 — ${done.join(' · ')}`, 'success');
        setSaved(hhmm());
      }
      return true;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const revert = () => {
    pf.revert();
    np.revert();
    toast('마지막 저장값으로 되돌렸습니다', 'info');
  };
  // Ctrl+S · Cmd+S = 저장 — 마이페이지 어느 탭에서든(목업 279줄 R-13)
  const onKey = useRef<() => void>(() => {});
  onKey.current = () => {
    if (n) void save().then((ok) => ok && focusTab());
    else if (!running.current) toast('바뀐 내용이 없습니다', 'info');
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return;
      e.preventDefault();
      onKey.current();
    };
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  }, []);
  // 저장하지 않은 변경이 있으면 새로고침 · 닫기를 한 번 묻는다(목업 281줄)
  useEffect(() => {
    if (!n) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [n]);
  return { n, tabs, tabNames, items, busy: busy || np.busy, saved, save, revert };
}
export type MySaveBar = ReturnType<typeof useMySaveBar>;

/** [변경 보기] — 저장하지 않은 변경의 앞 → 뒤 값(목업 253 ~ 267줄) */
function ChangesButton({ b }: { b: MySaveBar }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    pop.current?.focus();
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      btn.current?.focus();
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <span className="u-rel">
      <button ref={btn} type="button" className="btn ghost sm" id="sb-diff" aria-expanded={open} aria-controls={open ? 'sb-pop' : undefined} onClick={() => setOpen(!open)}>
        변경 보기
      </button>
      {open && (
        <div ref={pop} className="menu sb-pop open" id="sb-pop" role="dialog" aria-label="저장하지 않은 변경" tabIndex={-1}>
          <div className="caption muted u-mb-8">저장하지 않은 변경 {b.n}건</div>
          <ul className="sb-list">
            {b.items.map((c) => (
              <li key={c.key}>
                <b>{c.tab}</b> · {c.name}
                <span className="muted"> {c.from} → </span>
                <b>{c.to}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </span>
  );
}

/** 저장 막대 — 어느 탭에서든 저장하지 않은 변경이 있으면 보인다 */
export function SaveBar({ b }: { b: MySaveBar }) {
  return (
    <div className={`setbar${b.n || b.saved ? ' show' : ''}`} id="setbar" role="region" aria-label="저장하지 않은 변경">
      <span id="sb-msg" aria-live="polite">
        {b.n ? (
          <span className="savest">
            <span className="sdot run" />
            저장하지 않은 변경 <b className="mono">{b.n}</b>건 · {b.tabNames}
          </span>
        ) : b.saved ? (
          <span className="savest">
            <span className="sdot ok" />
            저장됨 · {b.saved}
          </span>
        ) : null}
      </span>
      {b.n > 0 && <ChangesButton b={b} />}
      <span className="grow" />
      {b.n > 0 && (
        <>
          <button
            type="button"
            className="btn"
            id="sb-revert"
            title="모든 탭의 저장하지 않은 변경을 마지막 저장값으로 되돌립니다"
            disabled={b.busy}
            onClick={() => {
              b.revert();
              focusTab();
            }}
          >
            되돌리기
          </button>
          <button type="button" className="btn primary" id="sb-save" aria-busy={b.busy || undefined} onClick={() => void b.save().then((ok) => ok && focusTab())}>
            저장
          </button>
        </>
      )}
    </div>
  );
}
