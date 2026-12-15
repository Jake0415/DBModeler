/**
 * ② 수집 이력 탭 — 판 목록(최근 순 · 불변, 고치기 · 지우기 없음) · [테이블 보기] · 두 판 비교(dbcatDiffSnapshots — 서버가 domain dbcatDiff로).
 * 비교 순서는 이전 = 순번이 작은 판으로 맞춘다(F-039).
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../context';
import { Next } from './parts';
import { liveReader, type DbcatReader, type DbcatSnapshot, type DbcatSource } from './port';
import { DBCAT_KEY, DbcatError, archKey, useSnaps } from './queries';
import { ARCH_NO_SNAP } from './c3';
import { cmpOrder, diffText, fmtAt, methodText } from './rules';

export function HistTab({ src, onGoCollect, onView, reader = liveReader }: { src: Pick<DbcatSource, 'id'>; onGoCollect: () => void; onView: (snapId: string) => void; reader?: DbcatReader }) {
  const q = useSnaps(src.id, reader);
  const L = q.data;
  if (q.error) return <ReadFail what="수집 이력" error={q.error} onRetry={() => void q.refetch()} />;
  if (!L) return <div className="pad" aria-busy="true" />;
  // 보관(C3 §4): 수집으로 가는 길 · 다음 단계 안내가 없다
  if (!L.length && reader.arch)
    return (
      <div className="empty u-p-32 u-tc u-mt-16">
        <span className="et">{ARCH_NO_SNAP}</span>
      </div>
    );
  if (!L.length)
    return (
      <>
        <div className="empty u-p-32 u-tc u-mt-16">
          <span className="et">아직 수집한 판이 없습니다</span>
          <div className="caption muted">[수집] 탭에서 추출 SQL을 내려받아 시작하세요.</div>
          <button type="button" className="btn sm u-mt-12" onClick={onGoCollect}>
            수집으로
          </button>
        </div>
        <Next />
      </>
    );
  return (
    <>
      <div className="listhead u-mt-12">
        <b className="u-fg">{L.length}개 판</b> · 최근 순 · 판은 저장 뒤 바뀌지 않습니다{reader.arch ? ' · 보관(읽기 전용)' : ''}
      </div>
      <table className="tbl dc-hist">
        <thead>
          <tr>
            <th>판</th>
            <th>수집 시각</th>
            <th>수집자</th>
            <th>방식</th>
            <th>파일</th>
            <th className="num">테이블</th>
            <th className="num">컬럼</th>
            <th className="num">제약</th>
            <th>경고</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {L.map((x) => (
            <tr key={x.id}>
              <td className="mono">{x.id}</td>
              <td className="mono">{fmtAt(x.collectedAt)}</td>
              <td>{x.collectedByName ?? x.collectedBy ?? '—'}</td>
              <td>{methodText(x.method)}</td>
              <td className="caption">
                {x.files.map((f, i) => (
                  <span key={i}>
                    {i > 0 && <br />}
                    {f.name}
                  </span>
                ))}
              </td>
              <td className="num">{x.counts.t}</td>
              <td className="num">{x.counts.c}</td>
              <td className="num">{x.counts.k}</td>
              <td className="caption">{x.warns.length ? `${x.warns.length}종` : '—'}</td>
              <td>
                <button type="button" className="btn sm ghost" data-view={x.id} onClick={() => onView(x.id)}>
                  테이블 보기
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Compare key={src.id} L={L} reader={reader} />
      {!reader.arch && <Next />}
    </>
  );
}

function Compare({ L, reader }: { L: DbcatSnapshot[]; reader: DbcatReader }) {
  const api = useApi();
  const [ab, setAb] = useState<[string, string]>(() => [(L[1] ?? L[0])!.id, L[0]!.id]);
  const has = (id: string) => L.some((x) => x.id === id);
  const a = has(ab[0]) ? ab[0] : (L[1] ?? L[0])!.id;
  const b = has(ab[1]) ? ab[1] : L[0]!.id;
  const set = (na: string, nb: string) => setAb(na === nb ? [na, nb] : cmpOrder(L.find((x) => x.id === na), L.find((x) => x.id === nb)));
  const q = useQuery({
    queryKey: reader.arch ? archKey('diff', b, a) : [...DBCAT_KEY, 'diff', b, a],
    enabled: a !== b,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await reader.diff(api, b, a, signal);
      if (!r.ok) throw new DbcatError(r.status, r.error);
      return r.data;
    },
  });
  const opt = L.map((x) => (
    <option key={x.id} value={x.id}>
      {x.id} · {fmtAt(x.collectedAt)}
    </option>
  ));
  const d = q.data;
  const row = (k: string, cls: string, t: string, f = '', to = '', i = 0) => (
    <tr key={`${k}${t}${i}`}>
      <td>
        <span className={`badge ${cls}`}>{k}</span>
      </td>
      <td className="mono">{t}</td>
      <td className="mono caption">{f}</td>
      <td className="mono caption">{to}</td>
    </tr>
  );
  return (
    <div className="dc-box u-mt-16">
      <h3>두 판 비교</h3>
      <div className="flex u-gap-8 u-wrap">
        <label className="caption" htmlFor="dc-ca">
          이전
        </label>
        <select className="input dc-sel" id="dc-ca" value={a} onChange={(e) => set(e.target.value, b)}>
          {opt}
        </select>
        <label className="caption" htmlFor="dc-cb">
          이후
        </label>
        <select className="input dc-sel" id="dc-cb" value={b} onChange={(e) => set(a, e.target.value)}>
          {opt}
        </select>
      </div>
      <div id="dc-cmp" className="u-mt-12" aria-live="polite">
        {a === b ? (
          <div className="caption muted">서로 다른 두 판을 고르세요</div>
        ) : q.error ? (
          <div className="caption err">두 판을 비교하지 못했습니다 — {q.error.message}</div>
        ) : !d ? (
          <div aria-busy="true" />
        ) : !d.total ? (
          <div className="caption muted">두 판의 구조가 같습니다</div>
        ) : (
          <>
            <div className="caption u-mb-8">
              <b>{diffText(d)}</b>
            </div>
            <table className="tbl">
              <thead>
                <tr>
                  <th>구분</th>
                  <th>대상</th>
                  <th>이전</th>
                  <th>이후</th>
                </tr>
              </thead>
              <tbody>
                {d.tAdd.map((k) => row('테이블 추가', 'b-info', k))}
                {d.tDel.map((k) => row('테이블 삭제', 'b-danger', k))}
                {d.cAdd.map((k) => row('컬럼 추가', 'b-info', k))}
                {d.cDel.map((k) => row('컬럼 삭제', 'b-danger', k))}
                {d.cChg.map((x, i) => row('컬럼 변경', 'b-warning', x.key, x.from, x.to, i))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}

export function ReadFail({ what, error, onRetry }: { what: string; error: Error; onRetry: () => void }) {
  return (
    <div className="empty u-p-32 u-tc u-mt-16" role="alert">
      <span className="et">{what}을(를) 불러오지 못했습니다</span>
      <div className="caption muted">{error.message}</div>
      <button type="button" className="btn sm u-mt-12" onClick={onRetry}>
        다시 시도
      </button>
    </div>
  );
}
