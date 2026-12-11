/** 타입 추가 요청 탭 · 변경 이력 탭 — 목업 datatypes.html 118 ~ 130 · 433 ~ 456줄 */
import { fmtAt } from '../audit/rows';
import { failText, type ListError } from '../dictionary/fail';
import { DimButton, Fail } from './bits';
import { LogItem } from './DetailPanel';
import { useTypeLog, type TypeRequest, type TypeRequestList } from './port';

const OUT = '담당 시스템 밖이라 할 수 없습니다';

function State({ r }: { r: TypeRequest }) {
  const done = r.doneBy ? `${r.doneBy.name ?? r.doneBy.id}${r.doneAt ? ` · ${fmtAt(r.doneAt)}` : ''}` : '';
  if (r.state === 'open') return r.canHandle ? <span className="badge b-info">내 차례</span> : <span className="badge">대기</span>;
  return (
    <>
      {r.state === 'registered' ? <span className="badge b-success">등록 · {r.ab ?? ''}</span> : r.state === 'rejected' ? <span className="badge b-danger">거절</span> : <span className="badge b-end">회수</span>}
      <div className="caption muted">{r.state === 'rejected' ? (r.rejectWhy ?? '') : done}</div>
    </>
  );
}

interface Props {
  q: { data?: TypeRequestList | undefined; error: ListError | null; refetch: () => unknown };
  canAdd: boolean;
  onRegister: (r: TypeRequest) => void;
  onReject: (r: TypeRequest) => void;
}
export function ReqsTab({ q, canAdd, onRegister, onReject }: Props) {
  const d = q.data;
  return (
    <>
      <div className="listhead" id="rq-lh">
        {d ? (
          <span>
            <b className="u-fg">{canAdd ? `대기 ${d.open}건` : `내 요청 ${d.total}건`}</b>
            {canAdd ? ` · 전체 ${d.total}건 — [등록하기]를 누르면 요청 내용으로 채운 등록 창이 열립니다` : ' — 처리는 DA'}
          </span>
        ) : null}
      </div>
      <div className="scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>요청</th>
              <th>요청자</th>
              <th>시스템</th>
              <th>필요한 물리 타입</th>
              <th>쓰려는 곳</th>
              <th>이유</th>
              <th>상태</th>
              <th aria-label="처리" />
            </tr>
          </thead>
          <tbody id="rq-rows">
            {d?.items.map((r) => (
              <tr key={r.id} data-req={r.id}>
                <td className="mono">
                  {r.id}
                  <div className="caption muted">{fmtAt(r.at)}</div>
                </td>
                <td>{r.by.name ?? r.by.id}</td>
                <td>{r.system.name}</td>
                <td className="mono">{r.phys}</td>
                <td className="caption">{r.where || '—'}</td>
                <td className="caption">{r.why}</td>
                <td>
                  <State r={r} />
                </td>
                <td>
                  {canAdd && r.state === 'open' ? (
                    <>
                      <DimButton className="btn sm" why={r.canHandle ? '' : OUT} onClick={() => onRegister(r)}>
                        등록하기
                      </DimButton>{' '}
                      <DimButton className="btn sm ghost" why={r.canHandle ? '' : OUT} onClick={() => onReject(r)}>
                        거절
                      </DimButton>
                    </>
                  ) : null}
                </td>
              </tr>
            ))}
            {d?.items.length ? null : (
              <tr className="er none">
                <td colSpan={8} className="caption muted u-tc u-p-32">
                  {d ? (canAdd ? '요청이 없습니다' : '보낸 요청이 없습니다') : q.error ? <Fail error={q.error} retry={q.refetch} /> : '불러오는 중'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function LogTab() {
  const q = useTypeLog();
  const pages = q.data?.pages ?? [];
  const items = pages.flatMap((p) => p.items);
  return (
    <>
      <div className="listhead">
        <span>
          결재 없이 반영된 변경입니다. 감사 로그에도 같은 내용이 남습니다. 타입 규칙 버전{' '}
          <b className="mono" id="ver">
            {pages[0] ? `v${pages[0].ver}` : ''}
          </b>
        </span>
      </div>
      <ul className="logl set-note" id="log">
        {items.map((e) => (
          <LogItem key={e.id} e={e} />
        ))}
        {items.length ? null : <li className="caption muted">{q.data ? '아직 변경이 없습니다' : q.error ? <Fail error={q.error} retry={q.refetch} /> : '불러오는 중'}</li>}
        {q.hasNextPage ? (
          <li className="caption muted">
            {q.isFetchNextPageError ? `${failText(q.error)} ` : ''}
            <button className="btn sm ghost" type="button" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
              {q.isFetchNextPageError ? '다시 시도' : '더 보기'}
            </button>
          </li>
        ) : null}
      </ul>
    </>
  );
}
