/**
 * 기준 시각 비교 창(T-P5-303 · SC-16 W2 · D-159 ⑪) — 목업 dict-history.html openCmp · assets/w2.js w2Dlg, 33-w2-mockup §2 · §3-4 · §3-5.
 * - 시점 A (앞) · B (뒤): 서버가 준 시점 목록(dictionaryCompareChanges points — 시각 순). 처음엔 a · b 없이 물어 서버 기본(A = 현재 제정 차수 공표, B = 지금)을 고른다(BH-dict-history-023)
 * - 고른 시점 값은 글자 그대로 보낸다(마이크로초 — TP5301-05). 목록에 없는 값(주소 ?cmp=)도 그대로 보내고, 400 VALIDATION_FORMAT이면 그 칸 오류(field a | b)
 * - 결과: 요약 줄 · 항목별 표(BH-dict-history-024). a ≥ b면 서버 why를 경고 띠로 · 표 없음(BH-dict-history-025)
 * - 주소 ?cmp=<A>~<B>(부르는 쪽이 닫을 때 지운다) · 닫으면 [기준 시각 비교]로 포커스(복귀 대상 고정 — BH-dict-history-026)
 * - [비교 결과 내려받기]: 서버 CSV + 감사(BH-dict-history-027). 순서 오류 · 0건이면 흐리게 + 이유(R-17), 누르면 이유만 알린다
 * 권한: dict.view(이 화면을 볼 수 있는 사람 전원 — 숨김 · 흐리게 없음). 401 · 403이면 로그인 · 오류 화면으로.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { ClientError, DictComparePoint, DictCompareResult } from '@neodb/api-client';
import { DICT_COMPARE_RESULT_NAME, DICT_COMPARE_RESULTS, dictCompareFileName } from '@neodb/domain';
import { useApi } from '../../context';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { Dialog } from '../../shell/Dialog';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { fmtAt } from '../audit/rows';
import { saveBlob } from '../ddl/outputsPort';
import { BASKET_KIND_NAME, type BasketKind } from '../dictionary/request/basket';
import { conflictText, downloadBlock, downloadCompare, fetchCompare, writeCmp, type CmpPair } from './compareRules';

/** 비교 요청 실패 — 상태 코드와 서버 오류를 함께 들고 간다 */
class CompareError extends Error {
  constructor(
    readonly status: number,
    readonly error: ClientError,
  ) {
    super(error.message);
  }
}

const COMPARING = '비교하는 중입니다 — 결과가 나오면 내려받을 수 있습니다';
const AUDIT_FAILED ='내려받지 못했습니다 — 감사 로그를 남기지 못해 파일을 내려주지 않았습니다. 잠시 뒤 다시 시도하세요';
const kindName = (k: string): string => BASKET_KIND_NAME[k as BasketKind] ?? k;

function useCompare(pick: Partial<CmpPair> | null) {
  const api = useApi();
  return useQuery<DictCompareResult, CompareError>({
    queryKey: ['dict-compare', pick?.a ?? null, pick?.b ?? null],
    enabled: pick !== null,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const r = await fetchCompare(api, pick ?? {});
      if (!r.ok) throw new CompareError(r.status, r.error);
      return r.data;
    },
  });
}

export function CompareDialog(props: { init: Partial<CmpPair>; deny: { need: string; what: string }; onClose: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const [pick, setPick] = useState<Partial<CmpPair>>(props.init);
  const [msg, setMsg] = useState('');
  const cmp = useCompare(pick);
  const err = cmp.error;
  const data = cmp.isError ? undefined : cmp.data;
  const fieldErr = err && err.status === 400 && err.error.code === 'VALIDATION_FORMAT' && (err.error.field === 'a' || err.error.field === 'b') ? { field: err.error.field, text: err.error.message } : null;
  /** 내려받기가 받은 칸 오류(400 VALIDATION_FORMAT field a | b — F-1681). 시점을 다시 고르면 지운다 */
  const [dlErr, setDlErr] = useState<{ field: 'a' | 'b'; text: string } | null>(null);
  /** 시점 목록 — 마지막으로 받은 것. 처음부터 칸 오류면 기본값으로 목록만 받아 고칠 수 있게 한다 */
  const lastPoints = useRef<DictComparePoint[] | null>(null);
  if (data) lastPoints.current = data.points;
  const base = useCompare(fieldErr && !lastPoints.current ? {} : null);
  const points = data?.points ?? lastPoints.current ?? base.data?.points ?? [];
  const cur = { a: pick.a ?? data?.a.v, b: pick.b ?? data?.b.v };

  // 401 · 403 → 로그인 · 오류 화면(목록과 같은 갈래)
  const here = safeReturnTo(loc.pathname + loc.search);
  const away = err ? authRedirect(err.status, err.error, here, props.deny) : null;
  useEffect(() => {
    if (away) void nav(away.to, { replace: true, state: away.state });
  }, [away?.to]);

  // 주소 ?cmp=<A>~<B> — 두 시점이 정해지면 따라 쓴다(목업 urlSync)
  const pair = cur.a !== undefined && cur.b !== undefined ? { a: cur.a, b: cur.b } : null;
  useEffect(() => {
    if (!pair) return;
    const next = writeCmp(loc.search, pair);
    if (next !== loc.search) void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
  }, [pair?.a, pair?.b, loc.search]);

  const labelOf = (side: 'a' | 'b'): string => {
    const v = cur[side];
    return data?.[side].label ?? points.find((p) => p.v === v)?.label ?? v ?? '';
  };
  const choose = (side: 'a' | 'b', v: string) => {
    setMsg('');
    setDlErr(null);
    setPick({ a: cur.a, b: cur.b, [side]: v });
  };

  // 내려받기는 지금 고른 A · B의 결과가 도착한 뒤에만(TP5303-02) — 이전 결과(placeholder)나 다시 받는 중이면 흐리게 + 이유.
  // 보내는 A · B는 화면에 보이는 결과를 낸 시점 값(조회 키 = pick, 비어 있으면 서버가 고른 값)
  const settled = data && !cmp.isPlaceholderData && !cmp.isFetching ? data : null;
  const shown = settled ? { a: pick.a ?? settled.a.v, b: pick.b ?? settled.b.v } : null;
  const block = data && !settled ? COMPARING : downloadBlock(settled);
  // 조회 중에 눌러 남은 ‘비교하는 중’ 안내는 결과가 오면 지운다(F-1683)
  useEffect(() => {
    if (settled) setMsg((m) => (m === COMPARING ? '' : m));
  }, [settled]);
  const busy = useRef(false);
  const download = async () => {
    if (block) return setMsg(block);
    if (busy.current || !shown || !settled) return;
    busy.current = true;
    setMsg('');
    setDlErr(null);
    try {
      const r = await downloadCompare(api, shown);
      if (!r.ok) {
        const to = r.status === 401 ? authRedirect(r.status, r.error, here) : null;
        if (to) return void nav(to.to, { replace: true, state: to.state });
        if (r.status === 409 && r.error.code === 'CONFLICT_STATE') {
          // 그 사이 결과가 바뀌었다 — 이유를 알리고 비교를 다시 받는다
          void qc.invalidateQueries({ queryKey: ['dict-compare'] });
          return setMsg(conflictText(r.error.detail) ?? failureSentence('내려받지 못했습니다', r.error));
        }
        if (r.status === 400 && r.error.code === 'VALIDATION_FORMAT' && (r.error.field === 'a' || r.error.field === 'b')) return setDlErr({ field: r.error.field, text: r.error.message });
        if (r.error.code === 'SERVER_AUDIT_FAILED') return setMsg(AUDIT_FAILED);
        return setMsg(r.status === 403 ? r.error.message : failureSentence('내려받지 못했습니다', r.status >= 500 || r.status === 0 ? undefined : r.error));
      }
      const name = r.fileName || dictCompareFileName(settled.total);
      saveBlob(r.data, name);
      toast(`${name}을(를) 내려받았습니다 — ${settled.a.label} → ${settled.b.label} · 감사 로그에 기록`, 'success');
    } finally {
      busy.current = false;
    }
  };

  const select = (side: 'a' | 'b', label: string) => {
    const v = cur[side] ?? '';
    const fe = fieldErr?.field === side ? fieldErr : dlErr?.field === side ? dlErr : null;
    const bad = fe !== null;
    const known = points.some((p) => p.v === v);
    return (
      <div className="field">
        <label htmlFor={`cmp-${side}`}>{label}</label>
        <select
          className="input"
          id={`cmp-${side}`}
          value={v}
          aria-invalid={bad ? true : undefined}
          aria-describedby={bad ? `cmp-${side}-err` : undefined}
          onChange={(e) => choose(side, e.target.value)}
        >
          {!known ? <option value={v}>{data?.[side].label ?? (v || '—')}</option> : null}
          {points.map((p) => (
            <option key={p.v} value={p.v}>
              {p.label}
            </option>
          ))}
        </select>
        {bad ? (
          <div className="caption danger" id={`cmp-${side}-err`}>
            {fe.text}
          </div>
        ) : null}
      </div>
    );
  };

  let res: ReactNode = null;
  if (data && data.why) {
    res = (
      <div className="banner warning">
        <Icon name="warn" />
        <div>{data.why}</div>
      </div>
    );
  } else if (data) {
    res = (
      <>
        <div className="caption u-mb-4" id="cmp-sum">
          <b>{data.total}개 항목</b>
          {DICT_COMPARE_RESULTS.map((k) => ` · ${DICT_COMPARE_RESULT_NAME[k]} ${data.sum[k]}`).join('')} · {labelOf('a')} → {labelOf('b')}
        </div>
        {data.truncated ? <div className="caption muted u-mb-4">앞 {data.rows.length}줄만 보입니다 — 전체는 [비교 결과 내려받기]로 받으세요</div> : null}
        <table className="tbl">
          <thead>
            <tr>
              <th>항목</th>
              <th>종류</th>
              <th>결과</th>
              <th>A → B</th>
              <th>변경 수</th>
              <th>마지막 반영</th>
              <th>신청</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.length ? (
              data.rows.map((r, i) => (
                <tr key={`${r.kind}:${r.itemId ?? r.item}:${i}`}>
                  <td>
                    <b>{r.item}</b>
                    {r.itemId ? <div className="caption faint mono">{r.itemId}</div> : null}
                  </td>
                  <td>{kindName(r.kind)}</td>
                  <td>
                    <span className="badge">{DICT_COMPARE_RESULT_NAME[r.res]}</span>
                  </td>
                  <td className="caption">{r.det || '—'}</td>
                  <td className="mono">{r.n}</td>
                  <td className="mono">{fmtAt(r.last)}</td>
                  <td>
                    {r.docs.length
                      ? r.docs.map((d, j) => (
                          <span key={d}>
                            {j ? ' ' : ''}
                            <Link className="mono" to={`/approvals?doc=${encodeURIComponent(d)}`}>
                              {d}
                            </Link>
                          </span>
                        ))
                      : '—'}
                  </td>
                </tr>
              ))
            ) : (
              <tr className="er none">
                <td colSpan={7} className="caption muted u-tc u-p-32">
                  두 시점 사이에 반영된 변경이 없습니다
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </>
    );
  } else if (err && !fieldErr && !away) {
    const [head, ...rest] = failureSentence('비교하지 못했습니다', err.status >= 500 || err.status === 0 ? undefined : err.error).split('. ');
    res = (
      <div className="caption muted u-tc u-p-24" role="alert">
        <span className="et">{head}</span>. {rest.join('. ')}{' '}
        <button className="btn sm ghost" type="button" onClick={() => void cmp.refetch()}>
          다시 시도
        </button>
      </div>
    );
  } else if (cmp.isFetching) {
    res = <div className="caption muted u-p-24 u-tc">비교하는 중입니다…</div>;
  }

  return (
    <Dialog
      labelledBy="cmpd-t"
      width={760}
      onClose={props.onClose}
      back={() => document.getElementById('b-cmp')}
      head={<h3 id="cmpd-t">기준 시각 비교</h3>}
      foot={
        <>
          <button className="btn" type="button" onClick={props.onClose}>
            닫기
          </button>
          <button
            className={block ? 'btn disabled' : 'btn'}
            type="button"
            id="cmp-xls"
            aria-disabled={block ? true : undefined}
            title={block || undefined}
            onClick={() => void download()}
          >
            비교 결과 내려받기
          </button>
        </>
      }
    >
      <div className="caption muted u-mb-8">두 시점 사이에 반영된 사전 변경을 항목별로 모읍니다 — 같은 항목이 여러 번 바뀌었으면 A 시점 값 → B 시점 값으로 합칩니다. 공표는 시점으로만 씁니다.</div>
      <div className="field-row">
        {select('a', '시점 A (앞)')}
        {select('b', '시점 B (뒤)')}
      </div>
      <div id="cmp-res" aria-live="polite">
        {res}
      </div>
      <div className="caption u-mt-8" id="cmpd-msg" role="status" aria-live="polite">
        {msg}
      </div>
    </Dialog>
  );
}
