/**
 * 마이페이지 › 알림 설정(T-P3-703 · BH-_shell-038) — 목업 mypage.html 70 ~ 75 · 105 ~ 110 · 166 ~ 170 · 224 ~ 283줄.
 * 표의 줄 · 글자 · ‘필수’는 @neodb/domain NOTIFY_PREF_SPECS. 서버에는 끈 것만 저장한다(If-Match = rev).
 * 저장이 실패하면 마지막 저장값으로 되돌린다. 다른 곳에서 먼저 바꿨으면(409) 서버의 지금 값으로 맞춘다.
 * 저장 막대 · Ctrl+S · 떠나기 확인 · 성공 토스트는 프로필(연락처 · 표시 이름)과 함께 SaveBar(T-P4-203b)가 맡는다 — 여기는 값 · 저장(commit)만.
 */
import { useEffect, useState } from 'react';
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
/** on = 이 탭이 열렸나 — 열기 전에는 읽지 않는다 */
export function useNotifyPrefs(on: boolean) {
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  /** 이 화면에서 한 번 저장했나 — 끈 종류가 없으면 ‘모든 앱 알림 받음’(목업 saveNotify) */
  const [saved, setSaved] = useState(false);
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
  const d = q.data;
  const isOn = (kind: NotifyKind, ch: Ch): boolean => draft[keyOf(kind, ch)] ?? (d ? savedOn(d, kind, ch) : true);
  /** 저장하지 않은 변경 — 칸 이름(목업 fName: 줄 이름 · 칸의 aria-label)과 바꾼 뒤 값(앞 값은 그 반대) */
  const changes = d
    ? NOTIFY_PREF_SPECS.flatMap((s) =>
        (['app', 'mail'] as const)
          .filter((ch) => s[ch] === 'opt' && isOn(s.kind, ch) !== savedOn(d, s.kind, ch))
          .map((ch) => ({ key: keyOf(s.kind, ch), name: `알림 받기 · ${s.label} ${ch === 'app' ? '앱 알림' : '메일'}`, to: isOn(s.kind, ch) })),
      )
    : [];
  const n = changes.length;
  const set = (kind: NotifyKind, ch: Ch, v: boolean) => {
    setDraft((x) => ({ ...x, [keyOf(kind, ch)]: v }));
  };
  const revert = () => setDraft({});
  /** 저장 — 성공이면 true(성공 토스트는 저장 막대가 한 번에). 실패는 여기서 알리고 마지막 저장값으로 되돌린다 */
  const commit = async (): Promise<boolean> => {
    if (!d || !n) return false;
    setBusy(true);
    const ep = identityEpochNow();
    try {
      const body = { appOff: cells('app').filter((k) => !isOn(k, 'app')) as NotifyAppOffKind[], mailOff: cells('mail').filter((k) => !isOn(k, 'mail')) as NotifyMailOffKind[] };
      const r = await api.call('notifySetPrefs', { body, headers: { 'If-Match': String(d.rev) } });
      if (identityEpochNow() !== ep) return false;
      if (r.ok) {
        qc.setQueryData(key, r.data);
        setDraft({});
        setSaved(true);
        return true;
      }
      setDraft({});
      if (actorRefused(r)) return false; // 행위자 거절 — 셸이 다시 확인 · 안내
      if (r.status === 401) {
        void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
        return false;
      }
      if (r.status === 409) await qc.invalidateQueries({ queryKey: key });
      toast(failureSentence('저장하지 않았습니다', r.error), 'danger');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { q, n, changes, busy, saved, isOn, set, revert, commit };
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
