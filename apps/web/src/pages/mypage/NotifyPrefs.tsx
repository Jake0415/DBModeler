/**
 * 마이페이지 › 알림 설정(T-P3-703 · BH-_shell-038) — 목업 mypage.html 70 ~ 75 · 105 ~ 110 · 166 ~ 170 · 224 ~ 283줄.
 * 표의 줄 · 글자 · ‘필수’는 @neodb/domain NOTIFY_PREF_SPECS. 서버에는 끈 것만 저장한다(If-Match = rev).
 * 저장이 실패하면 마지막 저장값으로 되돌린다. 다른 곳에서 먼저 바꿨으면(409) 서버의 지금 값으로 맞춘다.
 */
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotifyPrefs } from '@neodb/api-client';
import { NOTIFY_PREF_SPECS, type NotifyAppOffKind, type NotifyKind, type NotifyMailOffKind } from '@neodb/domain';
import { useApi, useMeData } from '../../context';
import { NotifyError, notifyKeys } from '../../notify/useNotify';
import { actorRefused } from '../../session/actor';
import { failureSentence } from '../../session/failure';
import { identityEpochNow, ME_QUERY_KEY } from '../../session/sessionIdentity';
import { useToast } from '../../shell/Toast';

type Ch = 'app' | 'mail';
/** 고친 칸 — ‘종류:통로’ → 켬 */
type Draft = Readonly<Record<string, boolean>>;
const keyOf = (kind: NotifyKind, ch: Ch) => `${kind}:${ch}`;
const savedOn = (d: NotifyPrefs, kind: NotifyKind, ch: Ch) => !((ch === 'app' ? d.appOff : d.mailOff) as readonly string[]).includes(kind);
const cells = (ch: Ch) => NOTIFY_PREF_SPECS.filter((s) => s[ch] === 'opt').map((s) => s.kind);
const hhmm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const SAVED_MS = 2500;

/** on = 이 탭이 열렸나 — 열기 전에는 읽지 않는다 */
export function useNotifyPrefs(on: boolean) {
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const key = notifyKeys.prefs(me.id);
  const q = useQuery<NotifyPrefs, NotifyError>({
    queryKey: key,
    enabled: on,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('notifyGetPrefs', { signal });
      if (!r.ok) throw new NotifyError(r.status, r.error);
      return r.data;
    },
  });
  useEffect(() => {
    if (q.error?.status === 401) void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
  }, [q.error, qc]);
  // 계정이 바뀌면 앞 사람이 고치던 값을 버린다
  useEffect(() => setDraft({}), [me.id]);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(''), SAVED_MS);
    return () => clearTimeout(t);
  }, [saved]);
  const d = q.data;
  const isOn = (kind: NotifyKind, ch: Ch): boolean => draft[keyOf(kind, ch)] ?? (d ? savedOn(d, kind, ch) : true);
  const n = d ? (['app', 'mail'] as const).flatMap((ch) => cells(ch).filter((k) => isOn(k, ch) !== savedOn(d, k, ch))).length : 0;
  const set = (kind: NotifyKind, ch: Ch, v: boolean) => {
    setSaved('');
    setDraft((x) => ({ ...x, [keyOf(kind, ch)]: v }));
  };
  const revert = () => {
    setDraft({});
    toast('마지막 저장값으로 되돌렸습니다', 'info');
  };
  const running = useRef(false);
  const save = async () => {
    if (!d || !n || running.current) return;
    running.current = true;
    setBusy(true);
    const ep = identityEpochNow();
    try {
      const body = { appOff: cells('app').filter((k) => !isOn(k, 'app')) as NotifyAppOffKind[], mailOff: cells('mail').filter((k) => !isOn(k, 'mail')) as NotifyMailOffKind[] };
      const r = await api.call('notifySetPrefs', { body, headers: { 'If-Match': String(d.rev) } });
      if (identityEpochNow() !== ep) return;
      if (r.ok) {
        qc.setQueryData(key, r.data);
        setDraft({});
        setSaved(hhmm());
        toast('저장했습니다 — 알림 설정', 'success');
        return;
      }
      setDraft({});
      if (actorRefused(r)) return; // 행위자 거절 — 셸이 다시 확인 · 안내
      if (r.status === 401) return void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      if (r.status === 409) await qc.invalidateQueries({ queryKey: key });
      toast(failureSentence('저장하지 않았습니다', r.error), 'danger');
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  // 저장하지 않은 변경이 있으면 새로고침 · 닫기를 한 번 묻는다(목업 281줄)
  useEffect(() => {
    if (!n) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [n]);
  return { q, n, busy, saved, isOn, set, revert, save };
}
export type NotifyPrefsState = ReturnType<typeof useNotifyPrefs>;

export function NotifyTable({ p }: { p: NotifyPrefsState }) {
  const d = p.q.data;
  const off = d ? NOTIFY_PREF_SPECS.filter((s) => s.app === 'opt' && !savedOn(d, s.kind, 'app')).map((s) => s.label.split(' (')[0]) : [];
  const must = <span className="caption faint">필수</span>;
  return (
    <div className="set-row wide">
      <div className="l">
        <b>알림 받기</b>
        <span>종류마다 앱 알림 · 메일</span>
      </div>
      <div>
        {p.q.error && !d ? (
          <div className="banner danger">
            <div className="grow">{failureSentence('불러오지 못했습니다', p.q.error.status < 500 ? p.q.error.error : undefined)}</div>
            <button className="btn sm" type="button" onClick={() => void p.q.refetch()}>
              다시 시도
            </button>
          </div>
        ) : (
          <table className="tbl ntbl" aria-busy={!d || undefined}>
            <colgroup>
              <col />
              <col className="nt-c" />
              <col className="nt-c" />
            </colgroup>
            <thead>
              <tr>
                <th>종류</th>
                <th>앱 알림</th>
                <th>메일</th>
              </tr>
            </thead>
            <tbody id="nt-body">
              {d &&
                NOTIFY_PREF_SPECS.map((s) => (
                  <tr key={s.kind}>
                    <td>{s.label}</td>
                    <td>
                      <input type="checkbox" checked={p.isOn(s.kind, 'app')} disabled={s.app === 'must' || p.busy} aria-label={`${s.label} 앱 알림`} onChange={(e) => p.set(s.kind, 'app', e.target.checked)} />
                      {s.app === 'must' && <> {must}</>}
                    </td>
                    <td>
                      {s.mail === 'none' ? (
                        <span className="caption faint">—</span>
                      ) : s.mail === 'must' ? (
                        <>
                          <input type="checkbox" checked readOnly disabled aria-label={`${s.label} 메일(정책상 필수)`} /> {must}
                        </>
                      ) : (
                        <input type="checkbox" checked={p.isOn(s.kind, 'mail')} disabled={p.busy} aria-label={`${s.label} 메일`} onChange={(e) => p.set(s.kind, 'mail', e.target.checked)} />
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="aside">
        <span>앱 알림을 끄면 그 종류는 알림 목록에 오지 않습니다.</span>
        <span>메일은 결재선 담당자에게만 보냅니다. ‘필수’는 끌 수 없습니다.</span>
        <span>아래 [저장]을 누르면 바로 적용됩니다.</span>
        <span className="lastchg" id="nt-state">
          {off.length ? `앱 알림 끔: ${off.join(', ')}` : p.saved ? '모든 앱 알림 받음' : ''}
        </span>
      </div>
    </div>
  );
}

/** 저장 바 — 어느 탭에서든 저장하지 않은 변경이 있으면 보인다 */
export function NotifyBar({ p }: { p: NotifyPrefsState }) {
  const focusTab = () => document.querySelector<HTMLElement>('.page-tabs [role="tab"][aria-selected="true"]')?.focus();
  return (
    <div className={`setbar${p.n || p.saved ? ' show' : ''}`} id="setbar" role="region" aria-label="저장하지 않은 변경">
      <span id="sb-msg" aria-live="polite">
        {p.n ? (
          <span className="savest">
            <span className="sdot run" />
            저장하지 않은 변경 <b className="mono">{p.n}</b>건 · 알림 설정
          </span>
        ) : p.saved ? (
          <span className="savest">
            <span className="sdot ok" />
            저장됨 · {p.saved}
          </span>
        ) : null}
      </span>
      <span className="grow" />
      {p.n > 0 && (
        <>
          <button
            type="button"
            className="btn"
            id="sb-revert"
            title="모든 탭의 저장하지 않은 변경을 마지막 저장값으로 되돌립니다"
            disabled={p.busy}
            onClick={() => {
              p.revert();
              focusTab();
            }}
          >
            되돌리기
          </button>
          <button type="button" className="btn primary" id="sb-save" aria-busy={p.busy || undefined} onClick={() => void p.save().then(focusTab)}>
            저장
          </button>
        </>
      )}
    </div>
  );
}
