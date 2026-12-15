/**
 * ③ 테이블 · 컬럼 탭 — 판 고르기(기본 최신) · 찾기(테이블 · 컬럼 · 코멘트, 서버가 거름) · 필터 칩(PK 없음 · 코멘트 없음 · 뷰) · 목록 → 오른쪽 상세(컬럼 · 키).
 * 주소 snap · q · f · sel. 찾기 칸은 다시 그리지 않는다(한글 조합 — F-037), Esc = 찾기 비우기.
 */
import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useApi } from '../../context';
import { Icon } from '../../shell/icons';
import { ReadFail } from './HistTab';
import { Next } from './parts';
import { liveReader, type DbcatReader, type DbcatSource, type DbcatTablePage } from './port';
import { DBCAT_KEY, DbcatError, archKey, useSnaps } from './queries';
import { ARCH_NO_SNAP } from './c3';
import { KEY_TY, TF, TF_API, TF_CHIP, TF_LABEL, countText, keysOf, refText, snapOption, splitSel, tableTypeText, type UrlState } from './rules';

export function TablesTab({ src, url, setUrl, onGoCollect, reader = liveReader }: { src: Pick<DbcatSource, 'id'>; url: UrlState; setUrl: (p: Partial<UrlState>) => void; onGoCollect: () => void; reader?: DbcatReader }) {
  const api = useApi();
  const snaps = useSnaps(src.id, reader);
  const L = snaps.data;
  const snapId = L?.some((x) => x.id === url.snap) ? url.snap : (L?.[0]?.id ?? '');
  const [qv, setQv] = useState(url.q);
  const typed = useRef(url.q);
  // 주소 q가 바깥에서 바뀌면(필터 지우기 · 뒤로) 칸을 맞춘다
  useEffect(() => {
    if (url.q !== typed.current) {
      typed.current = url.q;
      setQv(url.q);
    }
  }, [url.q]);
  useEffect(() => {
    if (qv === url.q) return;
    const t = setTimeout(() => {
      typed.current = qv.trim() ? qv : '';
      setUrl({ q: typed.current, sel: '' });
    }, 250);
    return () => clearTimeout(t);
  });
  const list = useInfiniteQuery({
    queryKey: reader.arch ? archKey('tables', snapId, url.q.trim(), url.f) : [...DBCAT_KEY, 'tables', snapId, url.q.trim(), url.f],
    enabled: !!snapId,
    retry: false,
    initialPageParam: null as string | null,
    getNextPageParam: (p: DbcatTablePage) => p.nextCursor,
    queryFn: async ({ pageParam, signal }) => {
      const r = await reader.listTables(api, snapId, { q: url.q.trim(), f: TF_API[url.f], cursor: pageParam }, signal);
      if (!r.ok) throw new DbcatError(r.status, r.error);
      return r.data;
    },
  });
  if (snaps.error) return <ReadFail what="판 목록" error={snaps.error} onRetry={() => void snaps.refetch()} />;
  if (!L) return <div className="pad" aria-busy="true" />;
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
          <div className="caption muted">판을 저장하면 테이블 · 컬럼을 여기서 찾아볼 수 있습니다.</div>
          <button type="button" className="btn sm u-mt-12" onClick={onGoCollect}>
            수집으로
          </button>
        </div>
        <Next />
      </>
    );
  const pages = list.data?.pages ?? [];
  const head = pages[0];
  const rows = pages.flatMap((x) => x.items);
  const filtered = !!url.q.trim() || !!url.f;
  const clear = () => {
    typed.current = '';
    setQv('');
    setUrl({ q: '', f: '', sel: '' });
  };
  return (
    <>
      <div className="toolbar u-px-0">
        <label className="caption" htmlFor="dc-snap">
          판
        </label>
        <select className="input dc-sel" id="dc-snap" value={snapId} onChange={(e) => setUrl({ snap: e.target.value, sel: '' })}>
          {L.map((x, i) => (
            <option key={x.id} value={x.id}>
              {snapOption(x, i === 0)}
            </option>
          ))}
        </select>
        <div className="search dc-search">
          <Icon name="search" size={14} />
          <input
            className="input"
            id="dc-q"
            placeholder="테이블 · 컬럼 · 코멘트 찾기"
            aria-label="테이블, 컬럼, 코멘트 찾기"
            value={qv}
            onChange={(e) => setQv(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && qv) {
                e.stopPropagation();
                typed.current = '';
                setQv('');
                setUrl({ q: '', sel: '' });
              }
            }}
          />
        </div>
        <span role="group" aria-label="필터" className="flex u-gap-8">
          <button type="button" className={`chip${!url.f ? ' on' : ''}`} data-tf="" aria-pressed={!url.f} onClick={() => setUrl({ f: '', sel: '' })}>
            전체
          </button>
          {TF.map((k) => (
            <button key={k} type="button" className={`chip${url.f === k ? ' on' : ''}`} data-tf={k} aria-pressed={url.f === k} onClick={() => setUrl({ f: k, sel: '' })}>
              {TF_LABEL[k]} <span className="n">{head ? head.chips[TF_CHIP[k]] : ''}</span>
            </button>
          ))}
        </span>
      </div>
      {list.error ? (
        <ReadFail what="테이블 목록" error={list.error} onRetry={() => void list.refetch()} />
      ) : !head ? (
        <div className="pad" aria-busy="true" />
      ) : (
        <>
          <div className="listhead" id="dc-lh" aria-live="polite">
            <b className="u-fg">{countText(head.total, head.chips.all, filtered)}</b> · 판 <span className="mono">{snapId}</span> 기준 · 행 수는 통계 추정치
          </div>
          <table className="tbl dc-tables">
            <thead>
              <tr>
                <th>테이블</th>
                <th>종류</th>
                <th>코멘트</th>
                <th className="num">컬럼</th>
                <th className="num">행 수(추정)</th>
                <th>PK</th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map((t) => {
                  const k = `${t.s}.${t.t}`;
                  return (
                    <tr
                      key={k}
                      className={`click${url.sel === k ? ' sel' : ''}`}
                      data-t={k}
                      tabIndex={0}
                      aria-selected={url.sel === k}
                      onClick={() => setUrl({ sel: k })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setUrl({ sel: k });
                      }}
                    >
                      <td className="mono">{t.t}</td>
                      <td>{tableTypeText(t.ty)}</td>
                      <td>{t.cm ? t.cm : <span className="faint">없음</span>}</td>
                      <td className="num">{t.cols}</td>
                      <td className="num">{t.rows == null ? '—' : t.rows.toLocaleString('en-US')}</td>
                      <td>{t.ty !== 'TABLE' ? <span className="faint">—</span> : t.pk ? '있음' : <span className="badge b-warning">없음</span>}</td>
                    </tr>
                  );
                })
              ) : (
                <tr className="er none">
                  <td colSpan={6} className="caption muted u-tc u-p-32">
                    <span className="et">조건에 맞는 테이블이 없습니다</span>{' '}
                    <button type="button" className="btn sm ghost" onClick={clear}>
                      필터 지우기
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {list.hasNextPage && (
            <button type="button" className="btn sm u-mt-8" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              더 보기
            </button>
          )}
        </>
      )}
      {!reader.arch && <Next />}
    </>
  );
}

/** 오른쪽 상세 — 이름 · 스키마 · 종류 · 코멘트 · 행 수(추정, 통계 일자), 컬럼 표(PK 굵게 + 배지), 키 표(다른 스키마 참조는 스키마.테이블) */
export function TableDetail({ src, url, onClose, reader = liveReader }: { src: Pick<DbcatSource, 'id'>; url: UrlState; onClose: () => void; reader?: DbcatReader }) {
  const api = useApi();
  const snaps = useSnaps(src.id, reader);
  const L = snaps.data;
  const snapId = L?.some((x) => x.id === url.snap) ? url.snap : (L?.[0]?.id ?? '');
  const key = splitSel(url.sel);
  const q = useQuery({
    queryKey: reader.arch ? archKey('table', snapId, url.sel) : [...DBCAT_KEY, 'table', snapId, url.sel],
    enabled: !!snapId && !!key,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await reader.getTable(api, snapId, key!.s, key!.t, signal);
      if (!r.ok) throw new DbcatError(r.status, r.error);
      return r.data;
    },
  });
  const close = (
    <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="닫기" onClick={onClose}>
      <Icon name="x" size={16} />
    </button>
  );
  const d = q.data;
  if (!d)
    return (
      <div className="rp-head">
        <div className="t">
          <h2 className="mono">{key?.t ?? url.sel}</h2>
          {close}
        </div>
        <div className="caption muted" aria-busy={!q.error}>
          {q.error ? `테이블을 불러오지 못했습니다 — ${q.error.message}` : ''}
        </div>
      </div>
    );
  const t = d.table;
  const cols = [...d.columns].sort((a, b) => (a.i ?? 0) - (b.i ?? 0));
  const keys = keysOf(d.cons);
  return (
    <>
      <div className="rp-head">
        <div className="t">
          <h2 className="mono">{t.t}</h2>
          {close}
        </div>
        <div className="caption muted">
          {t.s} · {tableTypeText(t.ty)} · {t.cm || '코멘트 없음'}
          {t.rows != null ? ` · 행 ${t.rows.toLocaleString('en-US')}(추정, ${t.an || '통계 일자 없음'})` : ''}
        </div>
      </div>
      <div className="rp-body">
        <h3 className="u-mb-8">컬럼 {cols.length}</h3>
        <table className="tbl dc-cols">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>컬럼</th>
              <th>타입</th>
              <th>NULL</th>
              <th>코멘트</th>
            </tr>
          </thead>
          <tbody>
            {cols.map((c) => (
              <tr key={c.c}>
                <td className="num">{c.i ?? ''}</td>
                <td className="mono">
                  {c.pk ? (
                    <>
                      <b>{c.c}</b> <span className="badge">PK</span>
                    </>
                  ) : (
                    c.c
                  )}
                </td>
                <td className="mono caption">{c.typeText}</td>
                <td>{c.nl === 'N' ? 'NOT NULL' : ''}</td>
                <td className="caption">{c.cm ? c.cm : <span className="faint">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="u-mt-16 u-mb-8">키 {keys.length}</h3>
        {keys.length ? (
          <table className="tbl dc-keys">
            <thead>
              <tr>
                <th>이름</th>
                <th>종류</th>
                <th>컬럼</th>
                <th>참조</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.k}>
                  <td className="mono caption">{k.k}</td>
                  <td>{KEY_TY[k.ty]}</td>
                  <td className="mono caption">{k.cols.join(', ')}</td>
                  <td className="mono caption">{refText(k, t.s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="caption muted">키 없음</div>
        )}
      </div>
    </>
  );
}
