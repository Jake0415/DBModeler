/**
 * 시스템 컬럼 세트 편집(T-P5-406 · PH-R05 · BH-settings-051 · 159 ~ 161) — 목업 settings.html 112 ~ 117 · 398 ~ 416줄.
 * - 행 빼기(×) = systemLifeRemoveColumn(If-Match rev) 바로 저장 → 토스트(domain syscolSavedText) + [되돌리기](systemLifeRestoreColumn — 원래 위치 · 원래 값, F-1690) · 포커스 [용어로 추가]
 * - [용어로 추가] → 창(찾기 · 사용 중 표준 용어 30개 · ‘이미 있음’ · 필수 체크) → systemLifeAddColumn 바로 저장 → 토스트
 * 권한: 설정 화면 자체가 settings(Admin) 전용 — 서버가 다시 검사(403은 sysFailure 문구).
 */
import { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiResult, SystemColumns, SystemColumnsW2 } from '@neodb/api-client';
import { SYSCOL_TEXT, syscolSavedText } from '@neodb/domain';
import { useApi } from '../../../context';
import { Dialog } from '../../../shell/Dialog';
import { useToast } from '../../../shell/Toast';
import { sysColumnsKey, sysColumnsQuery } from './SysLife';
import { sysFailure } from './sysRules';
import { ADD_TITLE, SYSCOL_FULL, addWhy, candType } from './sysColsW2';

type Col = SystemColumns['cols'][number];

/** 추가 · 빼기 — 응답(지금 세트)을 캐시에 넣는다. 실패면 이유 토스트, 409(낡은 rev)면 다시 읽는다 */
export function useSysColWrite() {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const rev = () => qc.getQueryData<SystemColumns>(sysColumnsKey())?.rev ?? 0;
  const done = (r: ApiResult<SystemColumnsW2>): r is Extract<ApiResult<SystemColumnsW2>, { ok: true }> => {
    if (r.ok) {
      qc.setQueryData<SystemColumns>(sysColumnsKey(), (c) => (c ? { ...c, ...r.data } : r.data));
      return true;
    }
    if (r.status === 409) void qc.invalidateQueries({ queryKey: sysColumnsKey(), exact: true });
    const x = sysFailure(r, 'save');
    if (x.kind === 'toast' || x.kind === 'field') toast(x.text, 'danger');
    return false;
  };
  const add = async (termId: string, req: boolean): Promise<Col | null> => {
    const r = await api.call('systemLifeAddColumn', { body: { termId, req }, headers: { 'If-Match': String(rev()) } });
    if (!done(r)) return null;
    return r.data.cols.find((c) => c.termId === termId) ?? null;
  };
  /**
   * 빼기 + [되돌리기](F-1690 · BH-settings-161) — systemLifeRestoreColumn(If-Match rev · 본문 없음): 서버가 빼기 감사 기록에서 원래 위치 · 원래 값
   * (옛 기본 줄 termId 없음 포함)을 읽어 되살린다(목업 settings.html 404줄 M.splice(at, 0, r)). 실패는 빼기 · 추가와 같게(이유 토스트 · 409는 다시 읽음),
   * 404(되살릴 기록 없음)도 지금 세트를 다시 읽는다
   */
  const remove = async (c: Col) => {
    const r = await api.call('systemLifeRemoveColumn', { path: { name: c.name }, headers: { 'If-Match': String(rev()) } });
    if (!done(r)) return;
    document.getElementById('sc-add')?.focus();
    toast(syscolSavedText('remove', c.term, c.name), 'info', [
      {
        label: '되돌리기',
        fn: () =>
          void (async () => {
            const b = await api.call('systemLifeRestoreColumn', { path: { name: c.name }, headers: { 'If-Match': String(rev()) } });
            if (!done(b) && b.status === 404) void qc.invalidateQueries({ queryKey: sysColumnsKey(), exact: true });
          })(),
      },
    ]);
  };
  return { add, remove, toast };
}

/** 시스템 컬럼 추가 창(BH-settings-051 · 160) */
export function SysColAddDialog({ onClose }: { onClose(): void }) {
  const api = useApi();
  const uid = useId();
  const { add, toast } = useSysColWrite();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const [nn, setNn] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 150);
    return () => clearTimeout(t);
  }, [q]);
  const cands = useQuery({
    queryKey: [...sysColumnsKey(), 'candidates', dq],
    queryFn: async () => {
      const r = await api.call('systemLifeListColumnCandidates', { query: dq ? { q: dq } : {} });
      if (!r.ok) throw new Error(r.error.message);
      return r.data.items;
    },
  });
  // 지금 세트(설정 화면이 이미 읽은 값) — 상한 · 규칙을 요청 전에 rules syscolsUpdateErrors로 본다(TP5406-04)
  const cur = useQuery({ ...sysColumnsQuery(api), retry: false }).data ?? null;
  const L = cands.data ?? [];
  const sel = L.find((c) => c.termId === pick) ?? null;
  const why = addWhy(sel, cur);
  const full = why === SYSCOL_FULL;
  const go = async () => {
    if (why) return setMsg(why);
    if (busy || !sel) return;
    setBusy(true);
    const c = await add(sel.termId, nn);
    setBusy(false);
    if (!c) return;
    onClose();
    toast(syscolSavedText('add', c.term, c.name), 'success');
  };
  const tid = `scd-t${uid}`;
  return (
    <div id="mo-scd">
      <Dialog
        labelledBy={tid}
        width={720}
        onClose={onClose}
        back={() => document.getElementById('sc-add')}
        head={<h3 id={tid}>{ADD_TITLE}</h3>}
        foot={
          <>
            <button type="button" className="btn" onClick={onClose}>
              취소
            </button>
            <button type="button" className={`btn primary${why ? ' disabled' : ''}`} id="scd-go" aria-disabled={why ? 'true' : undefined} title={why ?? undefined} onClick={() => void go()}>
              추가
            </button>
          </>
        }
      >
        <div className="field">
          <label htmlFor="scd-q">찾기</label>
          <input className="input" id="scd-q" placeholder="용어 · 물리명" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div id="scd-list">
          {cands.isError ? (
            <div className="caption u-danger" role="alert">
              표준 용어를 불러오지 못했습니다
            </div>
          ) : L.length ? (
            <table className="tbl">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">고르기</span>
                  </th>
                  <th>용어</th>
                  <th>물리명</th>
                  <th>도메인 · 타입</th>
                </tr>
              </thead>
              <tbody>
                {L.map((c) => (
                  <tr key={c.termId}>
                    <td>
                      <input type="radio" name="scd-p" value={c.termId} disabled={c.dup} checked={pick === c.termId} aria-label={`${c.term} 고르기`} onChange={() => (setPick(c.termId), setMsg(''))} />
                    </td>
                    <td>
                      {c.term}
                      {c.dup && (
                        <>
                          {' '}
                          <span className="badge">{SYSCOL_TEXT.dup}</span>
                        </>
                      )}
                    </td>
                    <td className="mono">{c.name}</td>
                    <td className="mono">{candType(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : cands.isSuccess ? (
            <div className="caption muted u-tc u-p-32">{SYSCOL_TEXT.noCand}</div>
          ) : null}
        </div>
        <label className="flex caption u-mt-8">
          <input type="checkbox" id="scd-nn" checked={nn} onChange={(e) => setNn(e.target.checked)} /> 필수(NOT NULL)
        </label>
        <div className="caption u-mt-8" id="scd-msg" role="status" aria-live="polite">
          {full ? SYSCOL_FULL : msg}
        </div>
      </Dialog>
    </div>
  );
}
