/**
 * 마이페이지 › 복구 사본(T-P2-406r 할 일 10 — BH-mypage-065 ~ 073 · Q-S2 · 목업 mypage.html #recovery 64 ~ 67 · 스크립트 315 ~ 350).
 * 이 브라우저(IndexedDB)에 있는 내 복구 사본 목록 — [모델에서 열기](?recover=1&rkey=) · [지우기](확인 창 · 실패 토스트).
 * 들어올 때 만료 사본(30일 지남 · 그 버전 확정 · 영역 없음)을 정리한다. 버전 상태는 영역마다 areasGet으로 읽는다(못 읽으면 나이로만 판정).
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useApi, useMeData } from '../../context';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { useToast } from '../../shell/Toast';
import { RECOVER_DAYS, recoverState, recoverStore, type RecoverCopy, type RecoverStateName, type VersionInfo } from '../model/recover/store';

const pad = (n: number) => String(n).padStart(2, '0');
const when = (at: number) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const ST: Record<RecoverStateName, [string, string]> = {
  ok: ['b-info', '보관 중'],
  changed: ['b-warning', '서버 작업본이 바뀜 — 모델에서 비교'],
  locked: ['b-warning', '적용 불가 — 새 버전에서 비교'],
  expired: ['', '만료'],
};
export const recoveryUrl = (c: Pick<RecoverCopy, 'area' | 'key'>) => `/model?area=${encodeURIComponent(c.area)}&recover=1&rkey=${encodeURIComponent(c.key)}`;

type RowT = { c: RecoverCopy; state: RecoverStateName };

/** 영역 버전(없음 = null · 못 읽음 = undefined) */
async function versionsOf(api: ReturnType<typeof useApi>, areas: string[]): Promise<Map<string, VersionInfo | null | undefined>> {
  const out = new Map<string, VersionInfo | null | undefined>();
  await Promise.all(
    areas.map(async (id) => {
      const r = await api.call('areasGet', { path: { areaId: id } });
      out.set(id, r.ok ? { ver: r.data.version.ver, state: r.data.version.state, baseVer: r.data.version.baseVer } : r.status === 404 ? null : undefined);
    }),
  );
  return out;
}

export function RecoveryTab({ onCount }: { onCount?(n: number): void }) {
  const me = useMeData();
  const api = useApi();
  const toast = useToast();
  const [rows, setRows] = useState<RowT[] | null>(null);
  const [purged, setPurged] = useState(0);
  const [ask, setAsk] = useState<RecoverCopy | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let stop = false;
    void (async () => {
      const st = recoverStore();
      const L0 = await st.list(me.id);
      const vers = await versionsOf(api, [...new Set(L0.map((c) => c.area))]);
      const now = Date.now();
      // 못 읽은 영역(undefined)은 나이로만 — 확정 여부를 모르니 지우지 않는다(30일만)
      const stateOf = (c: RecoverCopy): RecoverStateName => {
        const v = vers.get(c.area);
        if (v === undefined) return now - c.at > RECOVER_DAYS * 864e5 ? 'expired' : 'ok';
        return recoverState(c, { now, version: v });
      };
      let n = 0;
      if (tick === 0) for (const c of L0) if (stateOf(c) === 'expired' && (await st.del(me.id, c.key))) n += 1;
      const L = (await st.list(me.id)).map((c) => ({ c, state: stateOf(c) }));
      L.sort((a, b) => a.c.areaName.localeCompare(b.c.areaName) || b.c.ver - a.c.ver || b.c.at - a.c.at);
      if (stop) return;
      if (tick === 0) setPurged(n);
      setRows(L);
      onCount?.(L.length);
    })();
    return () => {
      stop = true;
    };
  }, [tick]);
  const del = async (c: RecoverCopy) => {
    setAsk(null);
    const ok = await recoverStore().del(me.id, c.key);
    if (!ok) return toast('복구 사본을 지우지 못했습니다. 지금 로그인한 사람의 사본이 아니거나(다른 탭에서 계정이 바뀜) 브라우저 저장소에 접근할 수 없습니다. 새로고침한 뒤 다시 하세요', 'danger');
    toast('복구 사본을 지웠습니다', 'info');
    setTick((t) => t + 1);
  };
  return (
    <div id="recovery">
      <div className="banner u-mb-12">
        <div>이 브라우저에만 있습니다. 다른 PC · 브라우저에서는 보이지 않습니다. 30일 또는 그 버전이 확정될 때까지 보관합니다.</div>
      </div>
      <table className="tbl box">
        <thead>
          <tr>
            <th>업무 영역</th>
            <th>버전</th>
            <th>보관 시각</th>
            <th className="num">편집</th>
            <th>상태</th>
            <th />
          </tr>
        </thead>
        <tbody id="rc-body">
          {rows === null ? null : rows.length ? (
            rows.map(({ c, state }) => (
              <tr key={c.key}>
                <td>{c.areaName || c.area}</td>
                <td className="mono">v{c.ver}</td>
                <td className="mono">{when(c.at)}</td>
                <td className="num">{c.n}건</td>
                <td>
                  <span className={`badge ${ST[state][0]}`}>{ST[state][1]}</span>
                  {c.why ? <div className="caption muted">{c.why}</div> : null}
                </td>
                <td>
                  {state !== 'expired' && (
                    <Link className="btn sm" to={recoveryUrl(c)} aria-label={`${c.areaName || c.area} v${c.ver} 모델에서 열기`}>
                      모델에서 열기
                    </Link>
                  )}{' '}
                  <button type="button" className="btn sm ghost" data-rcdel={c.key} onClick={() => setAsk(c)}>
                    지우기
                  </button>
                </td>
              </tr>
            ))
          ) : (
            <tr className="er none">
              <td colSpan={6} className="caption muted u-tc u-p-24">
                이 브라우저에 보관된 복구 사본이 없습니다 — 서버에 저장되지 않은 편집이 생기면 여기에 보관됩니다
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {purged > 0 && (
        <div className="caption muted u-mt-8" id="rc-purged" role="status">
          만료된 복구 사본 {purged}개(30일 지남 · 그 버전 확정)를 정리했습니다.
        </div>
      )}
      {ask && (
        <ConfirmDialog
          title="복구 사본 지우기"
          ok="지우기"
          onCancel={() => setAsk(null)}
          onOk={() => void del(ask)}
          body={
            <p>
              <b>
                {ask.areaName || ask.area} v{ask.ver}
              </b>{' '}
              · {when(ask.at)} 보관 · 편집 {ask.n}건의 복구 사본을 이 브라우저에서 지웁니다. 되돌릴 수 없습니다.
            </p>
          }
        />
      )}
    </div>
  );
}
