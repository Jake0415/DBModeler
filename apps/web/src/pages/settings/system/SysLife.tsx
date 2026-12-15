/**
 * 시스템 정리 · 영구 삭제 코드 · 시스템 컬럼 화면 조각(T-P4-105b · F-1428) — 목업 settings.html 111 ~ 124 · 184 ~ 189 · 306 ~ 316 · 363 ~ 400줄.
 * - useSystemAdmin: 설정 › 시스템 고르기 목록(사용 중지 · 삭제됨 포함 — systemLifeList). 바뀌면 상단 시스템 목록(catalogListSystems)도 다시 읽는다
 * - useAutoPurge: 탭을 열 때 한 번 보관 기간이 끝난 삭제 시스템 자동 영구 삭제(systemLifePurgeExpired — 목업 app.js 3973줄 · settings.html 261줄)
 * - ReservedRow: [영구 삭제한 시스템 코드] 줄 — 없으면 줄을 숨김, [예약 풀기] → 확인 창 → systemLifeReleaseCode(BH-settings-150 ~ 152)
 * - SystemColumnsRow: 공통 컬럼 표 + 두 체크(저장은 시스템 탭 저장 바가 — BH-settings-050)
 * - LifeConfirm: 사용 중지 · 삭제(30일 보관) · 영구 삭제 확인 창(WC-11) — 영구 삭제는 확인 칸까지
 */
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { SystemAdmin, SystemColumns } from '@neodb/api-client';
import { useApi } from '../../../context';
import { ConfirmDialog } from '../../../shell/ConfirmDialog';
import { Icon } from '../../../shell/icons';
import { useToast } from '../../../shell/Toast';
import { CatalogError, CATALOG_KEY, systemsKey } from '../../system/useCatalog';
import { ADMIN_ONLY, sysFailure } from './sysRules';
import { LIFE_DONE, PURGE_CHECK, PURGE_CHECK_ERR, lifeConfirm, releaseConfirm, type LifeKind } from './sysLifeRules';
import { createPortal } from 'react-dom';
import type { ColVal } from './sysDrafts';
import { EXCL_HELP, SYSCOL_EMPTY, exclKey, exclOptions } from './sysColsW2';
import { SysColAddDialog, useSysColWrite } from './SysColSet';

export const sysAdminKey = () => [...CATALOG_KEY, 'system-admin'] as const;
export const reservedKey = () => [...CATALOG_KEY, 'reserved-codes'] as const;
export const sysColumnsKey = () => [...CATALOG_KEY, 'system-columns'] as const;

export function useSystemAdmin(enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: sysAdminKey(),
    enabled,
    queryFn: async ({ signal }): Promise<SystemAdmin[]> => {
      const r = await api.call('systemLifeList', { signal });
      if (!r.ok) throw new CatalogError(r.status, r.error);
      return r.data.items;
    },
  });
}
export function useReservedCodes() {
  const api = useApi();
  return useQuery({
    queryKey: reservedKey(),
    queryFn: async ({ signal }) => {
      const r = await api.call('systemLifeListReservedCodes', { signal });
      if (!r.ok) throw new CatalogError(r.status, r.error);
      return r.data.items;
    },
  });
}
/** 시스템 컬럼 조회 옵션 — 화면 조회(useSystemColumns)와 409 뒤 다시 읽기(fetchQuery — 실제 재조회 결과로 판정, F-1494)가 같이 쓴다 */
export const sysColumnsQuery = (api: ReturnType<typeof useApi>) => ({
  queryKey: sysColumnsKey(),
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<SystemColumns> => {
    const r = await api.call('systemLifeGetColumns', { signal });
    if (!r.ok) throw new CatalogError(r.status, r.error);
    return r.data;
  },
});

export function useSystemColumns() {
  const api = useApi();
  return useQuery(sysColumnsQuery(api));
}

/** 시스템 상태가 바뀜 — 설정 목록 · 상단 시스템 목록 · 예약 목록을 다시 읽는다 */
export function refreshLife(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: sysAdminKey() });
  void qc.invalidateQueries({ queryKey: systemsKey(), exact: true });
  void qc.invalidateQueries({ queryKey: reservedKey() });
}

/**
 * [예약 풀기] CAT-9 거절 글(BH-settings-154 · 목업 app.js 391줄) — 그 코드의 DB 카탈로그 원천 · 판이 보관되어 있으면 풀지 않는다.
 * 원천 수는 서버 detail에 있을 때만 붙인다(지금 계약 detail = { code } — 없으면 수 없이)
 */
export const CODE_HELD = (n: number | null): string =>
  `이 코드의 DB 카탈로그 원천${n ? ` ${n}개가` : '이'} 남아 있습니다 — 영구 삭제한 시스템의 카탈로그는 보관하므로 이 코드는 다시 쓸 수 없습니다`;
const heldCount = (d: unknown): number | null => {
  const n = d && typeof d === 'object' ? (d as { sources?: unknown }).sources : null;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
};

/** 실패 응답 → 알림 글. 409(상태 · 이름 · 예약) · 400(확인 칸)은 서버 문구(목업과 같은 글자)를, 그 밖은 시스템 탭 공용 규칙 */
export type LifeFailed = { status: number; error: { code: string; message: string; field?: string; detail?: unknown } };
export function lifeFailure(r: LifeFailed): { kind: 'session' } | { kind: 'actor' } | { kind: 'toast'; text: string } {
  const x = sysFailure(r as Parameters<typeof sysFailure>[0], 'info');
  if (x.kind === 'session' || x.kind === 'actor') return x;
  if (r.status === 409 && r.error.code === 'DBCAT_CODE_HELD') return { kind: 'toast', text: CODE_HELD(heldCount(r.error.detail)) };
  if (r.status === 409 && r.error.code !== 'CONFLICT_STALE_REVISION') return { kind: 'toast', text: r.error.message };
  if (r.status === 403 && r.error.code !== 'FORBIDDEN_STALE_PERMISSION') return { kind: 'toast', text: ADMIN_ONLY };
  return { kind: 'toast', text: x.text };
}

/** 탭을 열 때 한 번 — 보관 기간이 끝난 삭제 시스템 자동 영구 삭제(누가 열든). 지운 것이 있으면 알리고 목록을 다시 읽는다 */
export function useAutoPurge(): void {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    void api.call('systemLifePurgeExpired', {}).then((r) => {
      if (!r.ok || !r.data.purged.length) return;
      refreshLife(qc);
      toast(LIFE_DONE.auto(r.data.purged.map((p) => p.name)), 'info');
    }, () => {});
  }, [api, qc, toast]);
}

/** [영구 삭제한 시스템 코드] 줄(목업 124 · 308 ~ 316줄) — 예약이 없으면 줄을 숨긴다 */
export function ReservedRow({ onSession }: { onSession: (r: { status: number; error: { code: string; message: string } }) => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useReservedCodes();
  const [ask, setAsk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = q.data ?? [];
  const release = async (code: string) => {
    if (busy) return;
    setBusy(true);
    const r = await api.call('systemLifeReleaseCode', { path: { code } });
    setBusy(false);
    setAsk(null);
    if (r.ok) {
      refreshLife(qc);
      toast(LIFE_DONE.release(code), 'success');
      return;
    }
    void qc.invalidateQueries({ queryKey: reservedKey() });
    const x = lifeFailure(r);
    if (x.kind === 'session') return onSession(r);
    if (x.kind === 'toast') toast(x.text, 'danger');
  };
  const c = ask ? releaseConfirm(ask) : null;
  // 예약이 없으면 줄 자체를 숨긴다(BH-settings-150 — 목업 row.hidden). set-row는 display를 정하므로 hidden 속성 대신 그리지 않는다
  if (!list.length) return null;
  return (
    <div className="set-row" id="resv-row">
      <div className="l">
        <b>영구 삭제한 시스템 코드</b>
        <span>모든 시스템 공통 · 다시 등록할 수 없게 예약됨</span>
      </div>
      <div className="flex u-wrap" id="resv-list">
        {list.map((x) => (
          <span key={x.code} className="flex">
            <span className="badge mono">{x.code}</span>
            <button type="button" className="btn ghost sm" aria-label={`코드 ${x.code} 예약 풀기`} onClick={() => setAsk(x.code)}>
              예약 풀기
            </button>
          </span>
        ))}
      </div>
      <div className="aside">
        <span>예약을 풀면 같은 코드로 새 시스템을 등록할 수 있습니다. 담당 배정은 영구 삭제 때 이미 정리됐고, 남아 있으면 풀지 않습니다. 감사 로그에 남습니다.</span>
      </div>
      {c && ask && <ConfirmDialog title={c.title} body={c.body} ok={c.ok} danger={false} onOk={() => void release(ask)} onCancel={() => setAsk(null)} />}
    </div>
  );
}

/**
 * 시스템 컬럼 줄(목업 settings.html 112 ~ 117줄 · T-P5-406) — 표(빼기 × = 바로 저장) · [용어로 추가] 창(바로 저장) · 두 체크와 ‘제외할 테이블 유형’은 저장 바 변경(부모가 값을 가진다).
 * 추가 · 빼기는 SysColSet(systemLifeAddColumn · systemLifeRemoveColumn)
 */
export function SystemColumnsRow({ cols, val, onChange, unverified = false }: { cols: SystemColumns | undefined; unverified?: boolean; val: ColVal | null; onChange: (v: ColVal) => void }) {
  const [adding, setAdding] = useState(false);
  const { remove } = useSysColWrite();
  const list = cols?.cols ?? [];
  const excl = val?.excl ?? exclKey(cols?.excl);
  return (
    <div className="set-row wide">
      <div className="l">
        <b>시스템 컬럼</b>
        <span>물리 반영 때 모든 테이블에 붙는 공통 컬럼. 표준 용어로만 지정 · 모든 시스템 공통</span>
      </div>
      <div>
        <table className="tbl" id="sc-tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>용어</th>
              <th>컬럼명</th>
              <th>타입</th>
              <th>필수</th>
              <th>표준 검사</th>
              <th>
                <span className="sr-only">빼기</span>
              </th>
            </tr>
          </thead>
          <tbody id="sc-body">
            {list.map((c, i) => (
              <tr key={c.name}>
                <td className="mono">{i + 1}</td>
                <td>{c.term}</td>
                <td className="mono">{c.name}</td>
                <td className="mono">{c.type}</td>
                <td>{c.req ? <><Icon name="check" /><span className="sr-only">필수</span></> : null}</td>
                <td>
                  <span className="badge">비대상</span>
                </td>
                <td>
                  <button type="button" className="btn ghost sm" aria-label={`${c.term} 빼기`} title="빼기" onClick={() => void remove(c)}>
                    <Icon name="x" />
                  </button>
                </td>
              </tr>
            ))}
            {cols && !list.length && (
              <tr className="er none">
                <td colSpan={7} className="caption muted u-tc">
                  {SYSCOL_EMPTY}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="flex u-mt-8">
          <button type="button" className="btn sm" id="sc-add" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            용어로 추가
          </button>
          {val && (
            <>
              <label className="flex caption">
                <input type="checkbox" id="col-hide-logical" checked={val.hideInLogical} onChange={(e) => onChange({ ...val, hideInLogical: e.target.checked })} /> 논리 모델에는 표시하지 않음
              </label>
              <label className="flex caption">
                <input type="checkbox" id="col-code-reg" checked={val.codeTableRegOnly} onChange={(e) => onChange({ ...val, codeTableRegOnly: e.target.checked })} /> 코드성 테이블(_R)은 등록 컬럼만
              </label>
            </>
          )}
        </div>
        {val && (
          <div className="field u-mt-8">
            <label htmlFor="sc-excl">제외할 테이블 유형</label>
            <select className="input" id="sc-excl" aria-describedby="sc-excl-h" value={excl} onChange={(e) => onChange({ ...val, excl: e.target.value })}>
              {exclOptions(excl).map((o) => (
                <option key={o.v} value={o.v}>
                  {o.label}
                </option>
              ))}
            </select>
            <span className="help" id="sc-excl-h">
              {EXCL_HELP}
            </span>
          </div>
        )}
        {adding && createPortal(<SysColAddDialog onClose={() => setAdding(false)} />, document.body)}
        {/* F-1511 — 409 뒤 서버 값을 다시 읽지 못한 동안(초안은 낡은 캐시와 비교하지 않고 남김) */}
        {unverified && (
          <div className="caption u-warning u-mt-8" id="col-unverified" role="status">
            서버 값을 아직 확인하지 못했습니다 — 다시 읽기에 성공하면 이 표시가 사라집니다
          </div>
        )}
      </div>
    </div>
  );
}

/** 사용 중지 · 삭제(30일 보관) · 영구 삭제 확인 창(WC-11 · 목업 184 ~ 189 · 375 ~ 381줄) */
export function LifeConfirm({ kind, admin, busy, onOk, onCancel }: { kind: LifeKind; admin: SystemAdmin; busy: boolean; onOk: () => void; onCancel: () => void }) {
  const c = lifeConfirm(kind, admin);
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState('');
  const go = () => {
    if (busy) return;
    if (kind === 'purge' && !ok) {
      setErr(PURGE_CHECK_ERR);
      document.getElementById('sd-ok')?.focus();
      return;
    }
    onOk();
  };
  const body = (
    <>
      <div className={`banner ${kind === 'purge' ? 'danger' : 'warning'}`}>
        <div>{c.body}</div>
      </div>
      {kind === 'purge' && (
        <div>
          <label className="flex u-mt-8">
            <input type="checkbox" id="sd-ok" checked={ok} aria-describedby="sd-e" onChange={(e) => { setOk(e.target.checked); if (e.target.checked) setErr(''); }} /> {PURGE_CHECK}
          </label>
          <div className="caption u-danger" id="sd-e" role="alert">
            {err}
          </div>
        </div>
      )}
    </>
  );
  return <ConfirmDialog title={c.title} body={body} ok={c.ok} danger={c.danger} onOk={go} onCancel={() => (busy ? undefined : onCancel())} />;
}
