/**
 * C3 §3 · §1 — 모델 비교 탭의 ‘DB에만 있는 테이블’ 상자(DbOnlyBox)와 오른쪽 창 ‘모델로 가져오기’(ImportPanel).
 * 목업 db-catalog.html dbOnlyBox · impPanel · impDoneHtml(12-c3-contract §3 · §5).
 * - 후보: 판 테이블 목록(dbcatListTables 전부) + 모델 비교 두 기준(확정본 · 작업본)의 모델 쪽 물리명 → c3 importCands(판 전체로 — 기준 모델 선택과 상관없이).
 * - 표시(§1 3단): perms.import.role=false(dbcat.import 역할 없음)면 고르기 칸 · [모델로 가져오기] 숨김 + 안내,
 *   역할은 있으나 지금 못 하면(담당 밖 · 시스템 상태 · 최신 판 아님 · 영역 없음) 흐리게 + 이유. 서버는 403 · 409로 다시 막는다.
 * - 창: 대상 영역(작업 중 버전, 편집할 수 없으면 흐린 선택지 + 이유) → 서버 미리보기(dbcatImportPreview)의 판정 · 건수 그대로 →
 *   [가져오기] 확인 → dbcatImportSnapshot(sig · rev — 같은 키 재시도: 응답을 못 받으면 같은 Idempotency-Key로 다시 보내 두 번 쓰지 않는다).
 * - 보기 ‘가져온 테이블’ 생성은 T-P5-214 몫(D-168 §4) — 완료 안내에 보기를 말하지 않는다.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Area } from '@neodb/api-client';
import { canUser } from '@neodb/rules';
import { DBCAT_IMPORT_WHY } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { meToActor, rulesCtxFor } from '../../session/access';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Icon } from '../../shell/icons';
import { Reason } from '../../shell/Reason';
import { useToast } from '../../shell/Toast';
import { areasKey, useAreas } from '../system/useCatalog';
import {
  CANDS_FAIL,
  DONE_BASIS,
  EMPTY_PLAN,
  PLAN_FAIL,
  PLAN_WAIT,
  IMP_BOX_SUB,
  IMP_HINT,
  IMP_RULES,
  VERDICT,
  areaOption,
  areaWhy,
  doneHead,
  importCands,
  importConfirm,
  importFailText,
  importToast,
  physOf,
  type ImportCand,
} from './c3';
import { dbcatPort, type DbcatImportGate, type DbcatImportPlan, type DbcatImportResult, type DbcatMatch, type DbcatSource, type DbcatTableRow } from './port';
import { DBCAT_KEY, DbcatError, snapsKey, sourcesKey } from './queries';
import type { OnFail } from './parts';

/** 모델 비교 한 기준 — MatchTab과 같은 키(같은 캐시) */
function useMatchOf(snapId: string, basis: 'conf' | 'work', on: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: [...DBCAT_KEY, 'match', snapId, basis],
    enabled: on && !!snapId,
    retry: false,
    queryFn: async ({ signal }): Promise<DbcatMatch> => {
      const r = await dbcatPort.dbcatGetMatch(api, snapId, basis, signal);
      if (!r.ok) throw new DbcatError(r.status, r.error);
      return r.data;
    },
  });
}

/** DB에만 있는 테이블 후보(§3-1) — 판 테이블 전부 + 두 기준의 모델 물리명. 다 받기 전에는 cands null, 조회 실패면 error + retry(TP5210-04) */
export function useImportCands(src: DbcatSource, snapId: string): { cands: ImportCand[] | null; error: Error | null; retry: () => void } {
  const api = useApi();
  const conf = useMatchOf(snapId, 'conf', true);
  const work = useMatchOf(snapId, 'work', true);
  const rows = useQuery({
    queryKey: [...DBCAT_KEY, 'impRows', snapId],
    enabled: !!snapId,
    retry: false,
    queryFn: async ({ signal }): Promise<DbcatTableRow[]> => {
      const out: DbcatTableRow[] = [];
      let cursor: string | null = null;
      do {
        const r = await dbcatPort.dbcatListTables(api, snapId, { q: '', f: 'all', cursor }, signal);
        if (!r.ok) throw new DbcatError(r.status, r.error);
        out.push(...r.data.items);
        cursor = r.data.nextCursor;
      } while (cursor);
      return out;
    },
  });
  const cands = useMemo(
    () => (conf.data && work.data && rows.data ? importCands(rows.data, src, physOf([conf.data, work.data])) : null),
    [conf.data, work.data, rows.data, src],
  );
  const error = conf.error ?? work.error ?? rows.error ?? null;
  const retry = () => {
    for (const x of [conf, work, rows]) if (x.error) void x.refetch();
  };
  return { cands, error, retry };
}

/** 후보 조회 실패 — 상자를 조용히 숨기지 않고 안내 + [다시 시도](TP5210-04) */
export function DbOnlyFail({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="dc-box" id="dc-dbonly-fail" role="alert">
      <h3>{CANDS_FAIL}</h3>
      <div className="caption muted">{error.message}</div>
      <button type="button" className="btn sm u-mt-8" id="dc-dbonly-retry" onClick={onRetry}>
        다시 시도
      </button>
    </div>
  );
}

export function DbOnlyBox(p: { cands: ImportCand[]; gate: DbcatImportGate | undefined; why: string; sel: readonly string[]; setSel: (k: string[]) => void; onOpen: () => void }) {
  const T = p.cands;
  const toast = useToast();
  if (!T.length) return null;
  const role = !!p.gate?.role;
  const keys = T.filter((t) => !t.dup).map((t) => t.key);
  const multi = new Set(T.map((t) => t.s)).size > 1;
  const n = p.sel.length;
  const btnWhy = p.why || (n ? '' : DBCAT_IMPORT_WHY.empty);
  const toggle = (k: string, on: boolean) => p.setSel(on ? [...p.sel, k] : p.sel.filter((x) => x !== k));
  return (
    <div className="dc-box" id="dc-dbonly">
      <h3>
        DB에만 있는 테이블 {keys.length}개 <span className="caption muted">{IMP_BOX_SUB}</span>
      </h3>
      <table className="tbl">
        <thead>
          <tr>
            {role && (
              <th className="u-w-28">
                <span className="sr-only">고르기</span>
              </th>
            )}
            <th>테이블</th>
            <th>코멘트</th>
            <th className="num">컬럼</th>
          </tr>
        </thead>
        <tbody>
          {T.map((t) => {
            const off = p.why || t.dup;
            return (
              <tr key={t.key} className={t.dup ? 'dc-dup' : undefined}>
                {role && (
                  <td>
                    <input
                      type="checkbox"
                      data-imk={t.key}
                      aria-label={`${t.t} 고르기`}
                      checked={p.sel.includes(t.key)}
                      disabled={!!off}
                      title={off || undefined}
                      onChange={(e) => toggle(t.key, e.target.checked)}
                    />
                  </td>
                )}
                <td className="mono">
                  {multi && <span className="muted">{t.s}.</span>}
                  {t.t}
                  {t.dup && <span className="caption muted"> {t.dup}</span>}
                </td>
                <td>{t.cm || <span className="faint">없음</span>}</td>
                <td className="num">{t.total}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {role ? (
        <div className="flex u-gap-8 u-mt-8 u-ai-c">
          <button
            type="button"
            id="dc-imp"
            className={`btn sm${n ? ' primary' : ''}${btnWhy ? ' dim' : ''}`}
            {...(btnWhy ? { 'aria-disabled': true as const, title: btnWhy, 'aria-describedby': 'dc-impwhy' } : {})}
            onClick={() => (btnWhy ? toast(btnWhy, 'info') : p.onOpen())}
          >
            모델로 가져오기{n ? ` (${n})` : ''}
          </button>
          <span className={`caption ${p.why ? 'u-warning' : 'muted'}`} id="dc-impwhy">
            {p.why || IMP_HINT}
          </span>
        </div>
      ) : (
        <div className="caption muted u-mt-8" id="dc-improle">
          {DBCAT_IMPORT_WHY.role}.
        </div>
      )}
    </div>
  );
}

type Done = { r: DbcatImportResult; areaName: string; skip: string[]; out: Array<{ t: string; why: string }> };

export function ImportPanel(p: { src: DbcatSource; snapId: string; sel: readonly string[]; boxWhy: string; onClose: () => void; onDone: () => void; onFail: OnFail }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMeData();
  const today = useToday();
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const code = p.src.systemCode;
  const areasQ = useAreas(code);
  const areas = (areasQ.data ?? []).filter((a) => !a.off);
  const whyOf = (a: Area) => areaWhy(a, canUser(ctx, actor, 'model.edit', { system: code }));
  const [areaSel, setAreaSel] = useState('');
  const ok0 = areas.find((a) => !whyOf(a));
  const area = areas.find((a) => a.id === areaSel && !whyOf(a)) ?? ok0 ?? null;
  const [done, setDone] = useState<Done | null>(null);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const idem = useIdempotency();
  const tables = [...p.sel];
  const plan = useQuery({
    queryKey: [...DBCAT_KEY, 'impPlan', p.snapId, area?.id ?? '', tables.join('\n')],
    enabled: !done && !!area && tables.length > 0 && !p.boxWhy,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<DbcatImportPlan> => {
      const r = await dbcatPort.dbcatImportPreview(api, p.snapId, { areaId: area!.id, tables }, signal);
      if (!r.ok) {
        p.onFail(r.status, r.error);
        throw new DbcatError(r.status, r.error);
      }
      return r.data;
    },
  });
  // 영역 · 고른 것이 바뀌면 앞 실행 오류 글은 지운다
  const planKey = `${area?.id}|${tables.join(',')}`;
  const lastKey = useRef(planKey);
  useEffect(() => {
    if (lastKey.current !== planKey) {
      lastKey.current = planKey;
      setErr('');
    }
  }, [planKey]);
  // 실행이 거절한 계획(받은 시각) — 그 계획으로는 다시 누를 수 없다. STALE은 재계산이 끝나 새 계획을 받으면 풀린다(C3 §1 · §5, TP5210-03)
  const [dead, setDead] = useState(0);
  // 재계산 중 · 거절된 계획 · 연 판과 다른 판의 계획은 실행할 계획이 아니다(TP5210-01 · 03)
  const live = !!plan.data && !plan.isFetching && plan.dataUpdatedAt !== dead && plan.data.snapshotId === p.snapId;
  const P = plan.data;
  const pe = plan.error instanceof DbcatError ? plan.error : null;
  // 조회 실패(응답 유실 · 5xx)는 아무것도 쓰지 않았으니 [다시 시도](TP5210-04)
  const readFail = !!plan.error && !plan.isFetching && (!pe || pe.status === 0 || pe.status >= 500);
  const planWhy = !areasQ.data ? '' : !area ? DBCAT_IMPORT_WHY.noArea : readFail ? PLAN_FAIL : pe ? importFailText(pe.status, pe.error).text : '';
  const why = p.boxWhy || planWhy;
  const goWhy = why || (!P || plan.isFetching ? PLAN_WAIT : !live ? err || PLAN_WAIT : P.counts.add > 0 ? '' : EMPTY_PLAN);

  const run = async () => {
    setAsk(false);
    if (!P || !live || goWhy || busy) return;
    const at = plan.dataUpdatedAt;
    setBusy(true);
    const body = { areaId: P.areaId, tables, sig: P.sig, rev: P.rev };
    const r = await dbcatPort.dbcatImportSnapshot(api, p.snapId, body, idem.key(JSON.stringify([p.snapId, body])));
    idem.settle(r);
    setBusy(false);
    if (!r.ok) {
      const f = importFailText(r.status, r.error);
      // 결과 불명(응답 유실 · 같은 키 처리 중 409)만 같은 계획 · 같은 키로 다시 보낼 수 있다. 나머지 거절은 그 계획을 막는다(TP5210-03 · 08)
      if (!f.unclear) setDead(at);
      if (p.onFail(r.status, r.error)) return;
      setErr(f.text);
      toast(f.text, 'danger');
      if (f.stale) void plan.refetch();
      return;
    }
    setErr('');
    setDone({
      r: r.data,
      areaName: P.areaName,
      skip: P.tables.filter((t) => t.verdict === 'skip').map((t) => t.t),
      out: P.tables.filter((t) => t.verdict === 'out').map((t) => ({ t: t.t, why: t.why ?? '' })),
    });
    toast(importToast(r.data.counts.add, P.areaName), 'success');
    p.onDone();
    void qc.invalidateQueries({ queryKey: [...DBCAT_KEY, 'match'] });
    void qc.invalidateQueries({ queryKey: [...DBCAT_KEY, 'conform'] });
    void qc.invalidateQueries({ queryKey: areasKey(code) });
    void qc.invalidateQueries({ queryKey: sourcesKey(code) });
    void qc.invalidateQueries({ queryKey: snapsKey(p.src.id) });
  };
  const doneRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  return (
    <>
      <div className="rp-head">
        <div className="t">
          <h2>모델로 가져오기</h2>
          <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="닫기" onClick={p.onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="caption muted">
          판 <span className="mono">{p.snapId}</span>
          {done ? '' : ` · 고른 테이블 ${tables.length}개`} · DDL 가져오기와 같은 규칙(추가만)
        </div>
      </div>
      <div className="rp-body" id="im-body">
        {done ? (
          <>
            <h3 className="u-mb-8" id="im-done-t" tabIndex={-1} ref={doneRef}>
              {doneHead(done.areaName, done.r.ver)}
            </h3>
            <ul className="caption dc-list">
              <li>
                테이블 {done.r.counts.add}개 추가 · 관계 {done.r.counts.rels}
              </li>
              {done.skip.length > 0 && (
                <li className="u-warning">
                  이미 있어 건너뜀 {done.skip.length} — {done.skip.join(', ')}
                </li>
              )}
              {done.out.length > 0 && (
                <li>
                  뺌 {done.out.length} — {done.out.map((x) => `${x.t}(${x.why})`).join(', ')}
                </li>
              )}
              <li>{DONE_BASIS}</li>
            </ul>
            <div className="caption u-mt-12">
              다음 순서: <b className="u-success">모델 등록 ✓</b> → <b>표준 입히기</b> → 남은 용어 → 검증 · 신청
            </div>
            <div className="flex u-gap-8 u-mt-12 u-wrap">
              <a className="btn primary" id="im-std" href={`/standardize?area=${encodeURIComponent(done.r.areaId)}&from=import&imp=${encodeURIComponent(done.r.importId)}`}>
                표준 맞추기
              </a>
              <a className="btn" id="im-model" href={`/model?area=${encodeURIComponent(done.r.areaId)}`}>
                모델 열기
              </a>
              <a className="btn ghost" id="im-hist" href={`/import?area=${encodeURIComponent(done.r.areaId)}`}>
                가져오기 이력 · 취소
              </a>
            </div>
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor="im-area">
                대상 업무 영역 <span className="caption muted">(작업 중 버전에 추가)</span>
              </label>
              <select className="input" id="im-area" value={area?.id ?? ''} onChange={(e) => setAreaSel(e.target.value)}>
                {areas.length ? (
                  areas.map((a) => {
                    const w = whyOf(a);
                    return (
                      <option key={a.id} value={a.id} disabled={!!w}>
                        {areaOption(a, w)}
                      </option>
                    );
                  })
                ) : (
                  <option value="">업무 영역 없음</option>
                )}
              </select>
            </div>
            {why && (
              <div className="banner warning u-mb-12" role="status" id="im-why">
                <div className="caption">{why}</div>
                {readFail && !p.boxWhy && (
                  <button type="button" className="btn sm u-mt-8" id="im-retry" onClick={() => void plan.refetch()}>
                    다시 시도
                  </button>
                )}
              </div>
            )}
            {P && !why ? (
              <>
                <div className="dc-kv" id="im-counts">
                  <span>
                    <b>{P.counts.add}</b>추가
                  </span>
                  <span>
                    <b>{P.counts.skip}</b>건너뜀
                  </span>
                  <span>
                    <b>{P.counts.out}</b>뺌
                  </span>
                  <span>
                    <b>{P.counts.rels}</b>관계
                  </span>
                  {P.counts.fkOnly > 0 && <span className="caption u-warning">관계 없는 FK 후보 {P.counts.fkOnly}</span>}
                </div>
                <table className="tbl u-mt-8" id="im-rows">
                  <thead>
                    <tr>
                      <th>테이블</th>
                      <th>논리명(코멘트)</th>
                      <th className="num">컬럼</th>
                      <th>결과</th>
                    </tr>
                  </thead>
                  <tbody>
                    {P.tables.map((t) => (
                      <tr key={t.key}>
                        <td className="mono">{t.t}</td>
                        <td>{t.cm}</td>
                        <td className="num">{t.cols}</td>
                        <td>
                          <span className={`badge ${VERDICT[t.verdict][1]}`}>{VERDICT[t.verdict][0]}</span>
                          {t.why ? <span className="caption"> {t.why}</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ul className="caption muted dc-list u-mt-12">
                  {IMP_RULES.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </>
            ) : !why && !P ? (
              <div className="pad" aria-busy="true" />
            ) : null}
            <div className="caption err" id="im-err" role="alert">
              {err}
            </div>
          </>
        )}
      </div>
      <div className="rp-foot">
        <button type="button" className="btn ghost" onClick={p.onClose}>
          닫기
        </button>
        <span className="grow" />
        {!done && (
          <>
            <button
              type="button"
              className={`btn primary${goWhy || busy ? ' dim' : ''}`}
              id="im-go"
              {...(goWhy ? { 'aria-disabled': true as const, title: goWhy, 'aria-describedby': 'im-go-why' } : {})}
              onClick={() => (goWhy ? toast(goWhy, 'info') : !busy && setAsk(true))}
            >
              가져오기{P && P.counts.add ? ` (${P.counts.add})` : ''}
            </button>
            {goWhy && <Reason id="im-go-why" text={goWhy} />}
          </>
        )}
      </div>
      {ask && P && !goWhy && <ConfirmDialog title="모델로 가져오기" body={importConfirm(P.counts.add, P.areaName, P.ver, P.counts.skip)} ok="가져오기" danger={false} onOk={() => void run()} onCancel={() => setAsk(false)} />}
    </>
  );
}
