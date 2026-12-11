/** 데이터 타입 화면의 작은 조각 — 종류 · 상태 배지, 흐린 단추, 검사 목록, 실패 줄 */
import { useId, type ReactNode } from 'react';
import { TYPE_STATUS_NAME } from '@neodb/domain';
import { typeKindText, type TypeProblem } from '@neodb/rules';
import { Reason } from '../../shell/Reason';
import { failText } from '../dictionary/fail';
import { logicalOf, type DataType } from './port';

export const KindTag = ({ t }: { t: DataType }) => <span className={`badge ${t.kind === 'std' ? 'b-common' : t.kind === 'dbms' ? 'b-warning' : 'b-org'}`}>{typeKindText(logicalOf(t))}</span>;
export const StTag = ({ t }: { t: DataType }) => <span className={t.status === '사용' ? 'badge b-success' : 'badge b-end'}>{TYPE_STATUS_NAME[t.status]}</span>;

/** 지금 못 하면 흐리게 + aria-disabled + 이유(29 R-17) */
export function DimButton({ id, className, why, onClick, children }: { id?: string; className: string; why: string; onClick: () => void; children: ReactNode }) {
  const rid = useId();
  return (
    <span title={why || undefined}>
      <button type="button" id={id} className={`${className}${why ? ' disabled' : ''}`} aria-disabled={why ? true : undefined} aria-describedby={why ? rid : undefined} onClick={() => !why && onClick()}>
        {children}
      </button>
      {why ? <Reason id={rid} text={why} /> : null}
    </span>
  );
}

export function Problems({ id, list, ok }: { id: string; list: ReadonlyArray<Pick<TypeProblem, 'level' | 'text'>>; ok?: string }) {
  return (
    <ul className="probs" id={id} aria-live="polite">
      {list.map((p, i) => (
        <li key={i} className={p.level === 'block' ? 'blk' : 'wrn'}>
          {p.level === 'block' ? '⛔' : '⚠'} {p.text}
        </li>
      ))}
      {!list.length && ok ? <li className="okk">✓ {ok}</li> : null}
    </ul>
  );
}

export const Fail = ({ error, retry }: { error: unknown; retry: () => unknown }) => (
  <span role="alert">
    {failText(error)}{' '}
    <button className="btn sm ghost" type="button" onClick={() => void retry()}>
      다시 시도
    </button>
  </span>
);
