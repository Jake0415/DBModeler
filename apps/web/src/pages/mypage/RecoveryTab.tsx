/**
 * 마이페이지 › 복구 사본(T-P2-406r 할 일 10 — BH-mypage-065 ~ 073 · Q-S2 · 목업 mypage.html #recovery 64 ~ 67 · 스크립트 315 ~ 350).
 * 이 브라우저(IndexedDB)에 있는 내 복구 사본 목록 — [모델에서 열기](?recover=1&rkey=) · [지우기](확인 창 · 실패 토스트).
 * 들어올 때 만료 사본(30일 지남 · 그 버전 확정 · 영역 없음)을 정리한다. 버전 상태는 영역마다 areasGet으로 읽는다(못 읽으면 나이로만 판정).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useApi, useMeData } from '../../context';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { useToast } from '../../shell/Toast';
import { RECOVER_DAYS, recoverState, recoverStore, type RecoverCopy, type RecoverStateName, type VersionInfo } from '../model/recover/store';
import { docItems } from '../model/recover/items';
import { readWorkItems } from '../../shell/treeSource';
import type { Area } from '@neodb/api-client';
import type { LiveItems } from '@neodb/model-doc';

/** 바뀐 항목 종류(목업 mypage.html 331줄 KIND) */
const KIND: ReadonlyArray<[string, string]> = [['E', '엔터티'], ['A', '속성'], ['R', '관계'], ['P', '배치'], ['M', '메모'], ['V', '보기'], ['MV', '영역 이동'], ['S', '물리 반영']];
/** ‘바뀐 항목: 엔터티 n · 속성 n …’ — 사본(copy)과 시작한 서버본(base)의 항목 키가 다른 것. 읽을 수 없으면 빈칸(개수를 지어내지 않음) */
export function changedBreakdown(c: Pick<RecoverCopy, 'base' | 'copy'>): string {
  try {
    const cur = docItems(c.copy);
    const base = docItems(c.base);
    const noS = !Object.keys(base).some((k) => k.startsWith('S:'));
    const n: Record<string, number> = {};
    for (const k of new Set([...Object.keys(cur), ...Object.keys(base)])) {
      if (cur[k] === base[k]) continue;
      const kd = k === 'MV' ? 'MV' : k.split(':')[0]!;
      if (kd === 'S' && noS) continue;
      n[kd] = (n[kd] ?? 0) + 1;
    }
    const t = KIND.filter(([k]) => n[k]).map(([k, l]) => `${l} ${n[k]}`).join(' · ');
    return t ? `바뀐 항목: ${t}` : '';
  } catch {
    return '';
  }
}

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

type RowT = { c: RecoverCopy; state: RecoverStateName; old: boolean };

/** 영역 버전(없음 = null · 못 읽음 = undefined) · 읽은 영역(작업본을 읽을 때 쓴다) */
async function versionsOf(api: ReturnType<typeof useApi>, areas: string[]): Promise<{ vers: Map<string, VersionInfo | null | undefined>; got: Map<string, Area> }> {
  const out = new Map<string, VersionInfo | null | undefined>();
  const got = new Map<string, Area>();
  await Promise.all(
    areas.map(async (id) => {
      const r = await api.call('areasGet', { path: { areaId: id } });
      if (r.ok) got.set(id, r.data);
      out.set(id, r.ok ? { ver: r.data.version.ver, state: r.data.version.state, baseVer: r.data.version.baseVer } : r.status === 404 ? null : undefined);
    }),
  );
  return { vers: out, got };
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
    const ac = new AbortController();
    void (async () => {
      const st = recoverStore();
      const L0 = await st.list(me.id);
      const { vers, got } = await versionsOf(api, [...new Set(L0.map((c) => c.area))]);
      const now = Date.now();
      // 못 읽은 영역(undefined)은 나이로만 — 확정 여부를 모르니 지우지 않는다(30일만)
      const stateOf = (c: RecoverCopy, server?: LiveItems): RecoverStateName => {
        const v = vers.get(c.area);
        if (v === undefined) return now - c.at > RECOVER_DAYS * 864e5 ? 'expired' : 'ok';
        return recoverState(c, { now, version: v, ...(server ? { server } : {}) });
      };
      let n = 0;
      if (tick === 0) for (const c of L0) if (stateOf(c) === 'expired' && (await st.del(me.id, c.key))) n += 1;
      const L = (await st.list(me.id)).map((c) => ({ c, state: stateOf(c), old: now - c.at > RECOVER_DAYS * 864e5 }));
      L.sort((a, b) => a.c.areaName.localeCompare(b.c.areaName) || b.c.ver - a.c.ver || b.c.at - a.c.at);
      if (stop) return;
      if (tick === 0) setPurged(n);
      setRows(L);
      onCount?.(L.length);
      // TP4204-04: 같은 버전 · 작업 중(ok)이면 지금 서버 작업본(공동 편집 문서 — 잠깐 붙어 한 번 읽음)을 사본의 기준과 비교 —
      // 동료가 그 사이 편집했으면 ‘서버 작업본이 바뀜’(목업 app.js recState changed). 못 읽으면 버전 판정 그대로
      const live = [...new Set(L.filter((x) => x.state === 'ok').map((x) => x.c.area))].flatMap((id) => (got.has(id) ? [got.get(id)!] : []));
      if (!live.length) return;
      const server = new Map<string, LiveItems>();
      await Promise.all(live.map((a) => readWorkItems(a, ac.signal).then((it) => void server.set(a.id, it), () => undefined)));
      if (stop || !server.size) return;
      setRows(L.map((x) => (x.state === 'ok' && server.has(x.c.area) ? { ...x, state: stateOf(x.c, server.get(x.c.area)) } : x)));
    })();
    return () => {
      stop = true;
      ac.abort();
    };
  }, [tick]);
  // 다른 탭에서 사본이 생기거나 지워졌을 수 있다 — 창에 초점이 오면 다시 읽는다(목업 353줄)
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    window.addEventListener('focus', f);
    return () => window.removeEventListener('focus', f);
  }, []);
  // 지운 뒤 다음 [지우기](없으면 탭)로 초점(목업 347줄) — 표를 다시 그린 뒤
  const focusNext = useRef(false);
  useEffect(() => {
    if (!focusNext.current || rows === null) return;
    focusNext.current = false;
    (document.querySelector<HTMLElement>('#rc-body [data-rcdel]') ?? document.querySelector<HTMLElement>('.page-tabs [role="tab"][aria-selected="true"]'))?.focus();
  }, [rows]);
  const del = async (c: RecoverCopy) => {
    setAsk(null);
    const ok = await recoverStore().del(me.id, c.key);
    if (!ok) {
      setTick((t) => t + 1); // 행은 남기고 표를 다시 읽는다
      return toast('복구 사본을 지우지 못했습니다. 지금 로그인한 사람의 사본이 아니거나(다른 탭에서 계정이 바뀜) 브라우저 저장소에 접근할 수 없습니다. 새로고침한 뒤 다시 하세요', 'danger');
    }
    toast('복구 사본을 지웠습니다', 'info');
    focusNext.current = true;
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
            rows.map(({ c, state, old }) => {
              // 같은 영역 · 버전의 사본(탭 · 항목 단위 사본) — 최신 순 i/n(ERD-10)
              const grp = rows.filter((x) => x.c.area === c.area && x.c.ver === c.ver);
              const brk = changedBreakdown(c);
              return (
              <tr key={c.key}>
                <td>{c.areaName || c.area}</td>
                <td className="mono">v{c.ver}</td>
                <td className="mono">
                  {when(c.at)}
                  {grp.length > 1 && <span className="caption muted"> 같은 버전 사본 {grp.findIndex((x) => x.c.key === c.key) + 1}/{grp.length}</span>}
                </td>
                <td className="num">
                  {c.n}건{brk && <div className="caption muted rc-brk">{brk}</div>}
                </td>
                <td>
                  <span className={`badge ${ST[state][0]}`}>{state === 'expired' ? `만료 — ${old ? '30일 지남' : '버전 확정'}` : ST[state][1]}</span>
                  {c.why ? <div className="caption muted">{c.why}</div> : null}
                </td>
                <td>
                  {state !== 'expired' && (
                    <Link className="btn sm" to={recoveryUrl(c)} aria-label={`${c.areaName || c.area} v${c.ver} 모델에서 열기`}>
                      모델에서 열기
                    </Link>
                  )}{' '}
                  <button type="button" className="btn sm ghost" data-rcdel={c.key} aria-label={`${c.areaName || c.area} v${c.ver} ${when(c.at)} 복구 사본 지우기`} onClick={() => setAsk(c)}>
                    지우기
                  </button>
                </td>
              </tr>
              );
            })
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
