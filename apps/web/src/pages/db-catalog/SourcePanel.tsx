/**
 * 원천 관리 패널(Admin — dbcat.source, C1 계약 §0 · §2) — 그 시스템의 원천 표 · 지금 원천 고치기(대상 스키마 · 상태) · [새 원천](남은 환경만).
 * 스키마는 domain dbcatCheckSchemas(DBMS 이름 규칙 · 시스템 스키마)로 먼저 보고, 저장은 서버(감사 ‘DB 카탈로그 원천 등록 · 변경’).
 * 사용 중지 · 삭제 · 대체 시스템이면 입력 · [저장] · [새 원천]을 흐리게 + 경고 띠(UV-01).
 * 고치기에는 비교 제외 규칙(C2 — 테이블 패턴 · 시스템 컬럼 · 뷰 제외) 칸: 바뀌었으면 domain dbcatExCheck로 먼저 보고(폼 오류),
 * 스키마 · 상태를 저장한 뒤 따로 저장한다(dbcatSaveExclusions — 감사 ‘DB 카탈로그 비교 제외 규칙 변경’, BH-db-catalog-055).
 */
import { useEffect, useRef, useState } from 'react';
import { dbcatCheckSchemas } from '@neodb/domain';
import { useApi, useMeData } from '../../context';
import { newIdemKey } from '../../lib/idempotency';
import { checkUser, staleUserText, USER_UNKNOWN } from '../../session/userCheck';
import { Icon } from '../../shell/icons';
import { Reason } from '../../shell/Reason';
import { useToast } from '../../shell/Toast';
import type { OnFail } from './parts';
import { dbcatPort, type DbcatEnv, type DbcatSource, type DbcatSourceList, type DbcatSourceStatus } from './port';
import { writeFailText } from './queries';
import { ALL_ENVS, BOTH_SAVED, EX_SAVED, exPlan, freeEnvs, splitList, splitSchemas } from './rules';

export function SourcePanel(p: {
  code: string;
  list: DbcatSourceList;
  cur: DbcatSource | null;
  defSchema: string;
  lock: string;
  /** 모델 비교의 [바꾸기]로 열었으면 테이블 패턴 칸에 포커스 */
  focusEx?: boolean;
  onClose: () => void;
  /** 일부만 저장됐을 때(스키마 · 상태는 저장, 제외 규칙은 실패) 패널을 연 채 목록만 다시 받는다 */
  onRefresh?: () => void;
  onFail: OnFail;
  onEdit: (id: string) => void;
  onNew: () => void;
  /** 새 원천을 만들었으면 그 원천(목록에 먼저 넣고 고른다 — BH-029), 고치기면 null */
  onSaved: (created: DbcatSource | null) => void;
}) {
  const { list, cur: s, lock } = p;
  const api = useApi();
  const me = useMeData();
  const toast = useToast();
  const envs = freeEnvs(list.items);
  const [env, setEnv] = useState<DbcatEnv | ''>(envs[0] ?? '');
  const [sch, setSch] = useState(s ? s.schemas.join(', ') : p.defSchema);
  const [st, setSt] = useState<DbcatSourceStatus>(s?.status ?? '사용');
  const [ext, setExt] = useState(s ? s.ex.tables.join(', ') : '');
  const [exc, setExc] = useState(s ? s.ex.cols.join(', ') : '');
  const [exv, setExv] = useState(s ? s.ex.views : true);
  const [err, setErr] = useState('');
  const busy = useRef(false);
  const focusEx = !!p.focusEx && !!s;
  useEffect(() => {
    if (focusEx) document.getElementById('sf-ext')?.focus();
  }, [focusEx]);
  const dimAttr = (id: string) => (lock ? { 'aria-disabled': true as const, 'aria-describedby': `${id}-why`, title: lock } : {});

  const save = async () => {
    if (lock) return void toast(lock, 'info');
    if (busy.current) return;
    const c = dbcatCheckSchemas(list.sys.dbms, splitSchemas(sch));
    if (!c.ok) return setErr(c.why);
    if (!s && !env) return void toast(ALL_ENVS, 'info');
    // C2: 제외 규칙이 바뀌었으면 저장하기 전에 둘 다 검사(C2X-11) — 패턴 글자 규칙 어긋나면 폼 오류
    // 검사 먼저(TP5206-01) — 금지 문자가 든 패턴은 바뀜 판정 전에 거절하고, 다듬은 배열을 항목별로 비교
    const plan = s ? exPlan({ tables: splitList(ext), cols: splitList(exc), views: exv }, s.ex) : null;
    if (plan && !plan.ok) return setErr(plan.why);
    const exCh = !!plan?.ok && plan.changed;
    const ex0 = plan?.ok && plan.changed ? plan : null;
    setErr('');
    busy.current = true;
    try {
      const who = await checkUser(api, me);
      if (who.kind === 'session') return void p.onFail(who.status, who.error);
      if (who.kind === 'other') return void toast(staleUserText(who.now), 'danger');
      if (who.kind === 'unknown') return void toast(USER_UNKNOWN, 'danger');
      const failed = (r: { status: number; error: { code: string; message: string; detail?: unknown } }) => {
        if (p.onFail(r.status, r.error)) return;
        const t = writeFailText('원천 저장을', r.status, r.error as never);
        if (r.status === 400) setErr(t);
        else toast(t, 'danger');
      };
      if (!s) {
        const r = await dbcatPort.dbcatCreateSource(api, p.code, { env: env as DbcatEnv, schemas: c.schemas }, newIdemKey());
        if (!r.ok) return failed(r);
        p.onSaved(r.data);
        toast(`원천 ${r.data.id}을(를) 만들었습니다 — 이제 추출 SQL을 내려받을 수 있습니다`, 'success');
        return;
      }
      const schCh = c.schemas.join('|') !== s.schemas.join('|');
      const stCh = st !== s.status;
      const same = !schCh && !stCh;
      if (same && !exCh) {
        p.onClose();
        toast('바뀐 것이 없습니다', 'info');
        return;
      }
      let rev = s.rev;
      if (schCh) {
        const r = await dbcatPort.dbcatUpdateSource(api, s.id, { schemas: c.schemas }, rev);
        if (!r.ok) return failed(r);
        rev = r.data.rev;
      }
      if (stCh) {
        const r = st === '중지' ? await dbcatPort.dbcatStopSource(api, s.id, rev) : await dbcatPort.dbcatResumeSource(api, s.id, rev);
        if (!r.ok) {
          if (schCh) p.onSaved(null);
          return failed(r);
        }
        rev = r.data.rev;
      }
      // 스키마 · 상태가 그대로면 원천 변경 감사는 남지 않는다 — 제외 규칙만 따로 저장(감사 ‘비교 제외 규칙 변경’)
      if (ex0?.ok) {
        const r = await dbcatPort.dbcatSaveExclusions(api, s.id, ex0.ex, rev);
        if (!r.ok) {
          if (p.onFail(r.status, r.error)) return;
          const t = writeFailText('비교 제외 규칙 저장을', r.status, r.error as never);
          if (!same) p.onRefresh?.();
          if (r.status === 400 || !same) setErr(`${same ? '' : '스키마 · 상태는 저장했지만 '}${t}`);
          else toast(t, 'danger');
          return;
        }
      }
      p.onSaved(null);
      toast(exCh && !same ? BOTH_SAVED : exCh ? EX_SAVED : `원천 ${s.id}을(를) 저장했습니다 — 감사 로그에 남았습니다`, 'success');
    } finally {
      busy.current = false;
    }
  };
  const onNew = () => {
    if (lock) return void toast(lock, 'info');
    if (!envs.length) return void toast(ALL_ENVS, 'info');
    p.onNew();
  };

  return (
    <>
      <div className="rp-head">
        <div className="t">
          <h2>수집 원천 관리</h2>
          <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="닫기" onClick={p.onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="caption muted">
          {list.sys.name} · DBMS {list.sys.dbms}(시스템에서 정해지고 바꾸지 않습니다)
        </div>
      </div>
      <div className="rp-body">
        {lock && (
          <div className="banner warning u-mb-12" role="status">
            <div className="caption">{lock}</div>
          </div>
        )}
        {list.items.length > 0 && (
          <table className="tbl u-mb-16">
            <thead>
              <tr>
                <th>원천</th>
                <th>환경</th>
                <th>스키마</th>
                <th>상태</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.items.map((x) => (
                <tr key={x.id} className={s?.id === x.id ? 'sel' : undefined}>
                  <td className="mono caption">{x.id}</td>
                  <td>{x.env}</td>
                  <td className="mono caption">{x.schemas.join(', ')}</td>
                  <td>{x.status === '중지' ? <span className="badge">수집 중지</span> : '사용'}</td>
                  <td>
                    <button type="button" className="btn sm ghost" onClick={() => p.onEdit(x.id)}>
                      고치기
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <h3 className="u-mb-8">{s ? `고치기 — ${s.id}` : '새 원천'}</h3>
        <div className="field">
          <label htmlFor="sf-env">환경</label>
          {s ? (
            <input className="input" id="sf-env" value={s.env} disabled readOnly />
          ) : (
            <select className="input" id="sf-env" value={env} disabled={!!lock} onChange={(e) => setEnv(e.target.value as DbcatEnv)}>
              {envs.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="field">
          <label htmlFor="sf-sch">
            대상 스키마 <span className="caption muted">(쉼표로 여러 개)</span>
          </label>
          <input
            className="input mono"
            id="sf-sch"
            value={sch}
            disabled={!!lock}
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? 'sf-err' : undefined}
            onChange={(e) => {
              setSch(e.target.value);
              if (err) setErr('');
            }}
          />
          <div className="caption muted">시스템 스키마(SYS · SYSTEM · pg_catalog 등)는 추출 SQL에서 뺍니다.</div>
        </div>
        {s && (
          <div className="field">
            <label htmlFor="sf-st">상태</label>
            <select className="input" id="sf-st" value={st} disabled={!!lock} onChange={(e) => setSt(e.target.value as DbcatSourceStatus)}>
              <option value="사용">사용</option>
              <option value="중지">중지</option>
            </select>
            <div className="caption muted">중지해도 이미 저장한 판은 그대로 보입니다.</div>
          </div>
        )}
        {s && (
          <>
            <div className="field">
              <label htmlFor="sf-ext">
                비교 제외 — 테이블 패턴 <span className="caption muted">(쉼표 · * = 아무 글자 · YYYYMMDD = 숫자 8자리)</span>
              </label>
              <input
                className="input mono"
                id="sf-ext"
                value={ext}
                disabled={!!lock}
                onChange={(e) => {
                  setExt(e.target.value);
                  if (err) setErr('');
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="sf-exc">
                비교 제외 — 시스템 컬럼 <span className="caption muted">(쉼표)</span>
              </label>
              <input
                className="input mono"
                id="sf-exc"
                value={exc}
                disabled={!!lock}
                onChange={(e) => {
                  setExc(e.target.value);
                  if (err) setErr('');
                }}
              />
            </div>
            <div className="field">
              <label className="caption">
                <input type="checkbox" id="sf-exv" checked={exv} disabled={!!lock} onChange={(e) => setExv(e.target.checked)} /> 뷰 · 구체화 뷰는 모델 비교 · 표준 준수에서 뺍니다
              </label>
            </div>
          </>
        )}
        <div className="field">
          <label>수집 방식</label>
          <div className="caption">
            파일 수집(CSV · DDL) <span className="badge b-info">지금</span> · 접속 수집 <span className="badge">다음 단계</span>
          </div>
        </div>
        {!envs.length && <div className="caption muted u-mb-8">{ALL_ENVS}</div>}
        <div className="caption err" id="sf-err" role="alert">
          {err}
        </div>
      </div>
      <div className="rp-foot">
        <button type="button" className="btn ghost" onClick={p.onClose}>
          닫기
        </button>
        <span className="grow" />
        {s && envs.length > 0 && (
          <>
            <button type="button" className={`btn${lock ? ' dim' : ''}`} id="sf-new" {...dimAttr('sf-new')} onClick={onNew}>
              새 원천
            </button>
            {lock && <Reason id="sf-new-why" text={lock} />}
          </>
        )}
        <button type="button" className={`btn primary${lock ? ' dim' : ''}`} id="sf-save" {...dimAttr('sf-save')} onClick={() => void save()}>
          {s ? '저장' : '원천 만들기'}
        </button>
        {lock && <Reason id="sf-save-why" text={lock} />}
      </div>
    </>
  );
}
