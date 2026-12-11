/**
 * 상세 [연관] 탭 — 목업 dictionary.html 353 ~ 373줄(DX-13 · MD-35), BH-dictionary-087 ~ 090.
 * 판정 · 순서 · 건수는 서버(dictionaryGetRelated) 그대로. [재진단]은 다시 계산한 결과로 바꾼다.
 */
import { useRef, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DictRelated } from '@neodb/api-client';
import { DICT_KIND_NAME, type DictKind } from '@neodb/domain';
import { useApi } from '../../context';
import { actorRefused } from '../../session/actor';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { ListError, failText } from './fail';
import { useAuthExit } from './publication';

type Ref = { kind: DictKind; id: string };
const keyOf = (r: Ref) => ['dict', 'related', `${r.kind}/${r.id}`] as const;

/** item = 열린 항목(아직 모르면 null), on = 연관 탭이 열려 있는가 */
export function useRelated(item: Ref | null, on: boolean) {
  const api = useApi();
  return useQuery<DictRelated, ListError>({
    queryKey: item ? keyOf(item) : ['dict', 'related', ''],
    enabled: !!item && on,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryGetRelated', { path: { kind: item!.kind, id: item!.id }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function RelatedTab({ item, q, onGo }: { item: Ref; q: ReturnType<typeof useRelated>; onGo: (r: Ref) => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const exit = useAuthExit();
  const busy = useRef(false);
  const d = q.data;
  if (!d)
    return q.isError ? (
      <div className="caption muted">
        {failText(q.error)}{' '}
        <button className="btn sm ghost" type="button" onClick={() => void q.refetch()}>
          다시 시도
        </button>
      </div>
    ) : (
      <div className="caption muted">불러오는 중</div>
    );
  if (!d.total) return <div className="caption muted">연관 항목이 없습니다.</div>;

  const rediag = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await api.call('dictionaryRediagnose', { path: { kind: item.kind, id: item.id } });
      if (r.ok) {
        qc.setQueryData(keyOf(item), r.data);
        toast(`재진단했습니다 — 연관 ${r.data.total}건 중 재검토 ${r.data.bad}건`, r.data.bad ? 'info' : 'success');
      } else if (!exit(r) && !actorRefused(r)) toast(failText(new ListError(r.status, r.error), '재진단하지 않았습니다'), 'danger');
    } finally {
      busy.current = false;
    }
  };
  const link = (r: Ref, name: string) => (
    <a
      href={`?sel=${encodeURIComponent(`${r.kind}/${r.id}`)}`}
      data-goto={`${r.kind}/${r.id}`}
      onClick={(e: MouseEvent) => {
        e.preventDefault();
        onGo(r);
      }}
    >
      {name}
    </a>
  );
  const noDom = item.kind === 'term' && d.items.some((r) => r.relation === '도메인' && r.why);
  const more = d.total - d.items.length;
  return (
    <>
      <div className="flex u-mb-8">
        <span className="caption muted">재검토 {d.bad}건</span>
        <span className="grow" />
        <button className="btn ghost sm" type="button" id="rel-diag" onClick={() => void rediag()}>
          <Icon name="refresh" size={12} />
          재진단
        </button>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>관계</th>
            <th>항목</th>
            <th>재검토 사유</th>
          </tr>
        </thead>
        <tbody>
          {d.items.map((r, i) => (
            <tr key={`${r.relation}/${r.id ?? r.name}/${i}`}>
              <td className="caption">{r.relation}</td>
              <td>
                {r.id ? link({ kind: r.kind, id: r.id }, r.name) : r.name} <span className="caption muted">{DICT_KIND_NAME[r.kind]}</span>
              </td>
              <td>
                {r.why ? (
                  <>
                    <span className="badge b-warning">재검토</span> <span className="caption">{r.why}</span>
                  </>
                ) : (
                  <span className="caption muted">정상</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {more > 0 ? <div className="caption muted">… {more}건 더</div> : null}
      {noDom ? (
        <div className="caption u-mt-8">
          같은 이름의 도메인 후보:{' '}
          {d.domainCandidates.length
            ? d.domainCandidates.map((c, i) => (
                <span key={c.id}>
                  {i ? ', ' : ''}
                  {link({ kind: 'domain', id: c.id }, c.name)}
                </span>
              ))
            : '없음 — 도메인부터 신청하세요'}
        </div>
      ) : null}
    </>
  );
}
