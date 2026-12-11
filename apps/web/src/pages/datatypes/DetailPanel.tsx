/** 오른쪽 상세 — 목업 datatypes.html panel() 223 ~ 257줄. 단추를 막는 이유는 rules typeActWhy */
import type { ReactNode } from 'react';
import { TYPE_ARG_NAME, TYPE_LOG_ACT_NAME } from '@neodb/domain';
import { domainNameFrom, typeActWhy, typeScopeText } from '@neodb/rules';
import { useMeData, useToday } from '../../context';
import { meToActor, rulesCtxFor } from '../../session/access';
import { Icon } from '../../shell/icons';
import { fmtAt } from '../audit/rows';
import { DimButton, Fail, KindTag, StTag } from './bits';
import { logicalOf, useTypeDetail, type DataType, type TypeDetail, type TypeLogEntry } from './port';
import { PARTIAL, dbmsText } from './typeRules';

export type Act = 'edit' | 'move' | 'promote' | 'stop' | 'reuse';

export const LogItem = ({ e }: { e: TypeLogEntry }) => (
  <li>
    <b>{TYPE_LOG_ACT_NAME[e.act]}</b> · {e.target}
    <div>{e.why || '—'}</div>
    <div className="meta">
      {fmtAt(e.at)} · {e.by.name ?? e.by.id}
    </div>
  </li>
);
const None = ({ children = '없음' }: { children?: ReactNode }) => <div className="caption muted">{children}</div>;

function Uses({ t, d }: { t: DataType; d: TypeDetail }) {
  const scope = t.kind === 'dbms' ? `${t.dbms} 전용` : typeScopeText(t, () => t.scopeName);
  return (
    <>
      <div className="section-t">시스템별 물리 타입</div>
      <table className="tbl">
        <tbody>
          {d.systems.map((s) => (
            <tr key={s.code}>
              <td>{s.name}</td>
              {s.state === 'not_target' ? (
                <td className="faint" colSpan={2}>
                  대상 아님 ({scope})
                </td>
              ) : (
                <>
                  <td className="caption">{dbmsText(s)}</td>
                  <td className="mono">
                    {s.rules.map((r, i) => (
                      <div key={i}>{t.arg === '' ? r.t : `${r.lo ?? 0}~${r.hi ?? ''} → ${r.t}`}</div>
                    ))}
                    {s.rules.length ? null : <span className="tm-st wrn">매핑 없음</span>}
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="section-t">
        쓰는 도메인 <span className="badge">{d.domains.length}</span>
      </div>
      {d.domains.length ? (
        <div className="dlist">
          {d.domains.map((x) => (
            <span key={x}>{x}</span>
          ))}
        </div>
      ) : (
        <None />
      )}
      <div className="section-t">
        직접 고른 속성(표준 외 타입) <span className="badge">{d.directCount}</span>
      </div>
      {d.direct.length ? (
        <ul className="logl">
          {d.direct.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : (
        <None />
      )}
      {d.partial ? (
        <div className="caption muted u-mt-8" id="d-partial">
          {PARTIAL}
        </div>
      ) : null}
      <div className="section-t">변경 기록</div>
      {d.log.length ? (
        <ul className="logl">
          {d.log.map((e) => (
            <LogItem key={e.id} e={e} />
          ))}
        </ul>
      ) : (
        <None>기록 없음</None>
      )}
    </>
  );
}

const ACTS: ReadonlyArray<readonly [Act, string, string]> = [
  ['edit', 'd-edit', '수정'],
  ['move', 'd-move', '새 축약명으로 옮기기'],
  ['promote', 'd-promo', '표준으로 올리기'],
  ['stop', 'd-stop', '사용 중지'],
  ['reuse', 'd-reuse', '다시 사용'],
];

export function DetailPanel({ t, types, onClose, onAct }: { t: DataType; types: readonly DataType[]; onClose: () => void; onAct: (a: Act) => void }) {
  const me = useMeData();
  const today = useToday();
  const q = useTypeDetail(t.ab);
  const d = q.data;
  const actor = meToActor(me);
  const why = typeActWhy(rulesCtxFor(actor, today), actor, logicalOf(t), { domains: d?.domains.length ?? t.usage.domains, attrs: d?.type.usage.attrs ?? t.usage.attrs });
  return (
    <aside className="rpanel open" id="pn-detail" aria-label="타입 상세">
      <div className="rp-head">
        <div className="t">
          <KindTag t={t} />
          <StTag t={t} />
          <button className="iconbtn close u-w-28 u-h-28" type="button" aria-label="상세 닫기" title="상세 닫기" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <h2 className="u-mt-8">
          <span className="mono">{t.ab}</span> · {t.name}
        </h2>
        <div className="caption muted">
          {typeScopeText(t, () => t.scopeName)} · {t.by} {fmtAt(t.at).slice(0, 10)}
        </div>
      </div>
      <div className="rp-body">
        {t.movedTo ? (
          <div className="banner u-mb-12">
            <Icon name="info" />
            <div>
              새 축약명 <b className="mono">{t.movedTo}</b>(으)로 옮겼습니다 — 이 축약명은 다시 쓰지 않습니다.
            </div>
          </div>
        ) : null}
        <dl className="kv">
          <dt>인자</dt>
          <dd>{TYPE_ARG_NAME[t.arg]}</dd>
          <dt>설명</dt>
          <dd>{t.description || '—'}</dd>
          {t.why ? (
            <>
              <dt>등록 사유</dt>
              <dd>{t.why}</dd>
            </>
          ) : null}
          <dt>도메인 예</dt>
          <dd className="mono">{domainNameFrom({ cls: '코드', ab: t.ab, len: t.arg === '' ? '' : t.arg === 'f' ? '3' : '10', sc: '' }, types.map(logicalOf))}</dd>
        </dl>
        {d ? <Uses t={t} d={d} /> : <div className="caption muted">{q.error ? <Fail error={q.error} retry={q.refetch} /> : '불러오는 중'}</div>}
      </div>
      <div className="rp-foot">
        <span className="grow" />
        {ACTS.map(([a, id, label]) =>
          why[a] === null ? null : (
            <DimButton key={a} id={id} className={a === 'stop' ? 'btn sm danger' : 'btn sm'} why={why[a]} onClick={() => onAct(a)}>
              {a === 'edit' ? <Icon name="edit" size={12} /> : null}
              {label}
            </DimButton>
          ),
        )}
      </div>
    </aside>
  );
}
