/**
 * 이전 판 보기(SC-18 적재 이력) — 보관한 판(dict.edition_items)의 항목을 읽기 전용으로, 다음 판과의 차이를(commonEditionsListItems · Compare).
 * PickedRowsDialog = 결재 문서의 고른 항목 전부(문서 상세는 앞 1,000건만 싣는다). 둘 다 한 쪽씩만 받는다.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { COMMON_CHANGE_NAME, COMMON_KIND_NAME, type CommonKind } from '@neodb/domain';
import type { ApiResult } from '@neodb/api-client';
import { useApi, useMeData } from '../../context';
import { ListError, failText } from '../dictionary/fail';
import { FormDialog } from '../system/FormDialog';
import { Chip, Lines, Pager } from './NewEditionTab';
import { editionLabel } from './edition';
import { fieldName, itemText, rowView, valueText, type Ed } from './newEdition';
import { commonPort, type Page } from './port';
import './std-common.css';

const SIZE = 100;
const KINDS = ['word', 'term', 'domain', 'code'] as const;
const n3 = (n: number) => n.toLocaleString('en-US');

function usePaged<P extends Page<unknown>>(key: readonly unknown[], load: (cursor: string | null, signal: AbortSignal) => Promise<ApiResult<P>>) {
  const me = useMeData();
  const sig = JSON.stringify(key);
  const [at, setAt] = useState<{ sig: string; page: Array<string | null> }>({ sig, page: [null] });
  // 거르기가 바뀌면 첫 쪽부터
  const page = at.sig === sig ? at.page : [null];
  const cursor = page[page.length - 1] ?? null;
  const q = useQuery<P, ListError>({
    queryKey: ['std', 'edition', me.id, ...key, cursor],
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await load(cursor, signal);
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    placeholderData: (p, prev) => (prev && JSON.stringify(prev.queryKey.slice(3, -1)) === sig ? p : undefined),
  });
  return { q, page, setPage: (p: Array<string | null>) => setAt({ sig, page: p }) };
}

function Body({ q, cols, head, empty, children }: { q: { isError: boolean; error: unknown; data: Page<unknown> | undefined; refetch: () => unknown }; cols: number; head: readonly string[]; empty: string; children: ReactNode }) {
  return (
    <div className="scroll u-p-0 ed-list">
      <table className="tbl diff-tbl">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {q.data?.items.length ? (
            children
          ) : (
            <tr className="er none">
              <td colSpan={cols} className="caption muted u-tc u-p-16">
                {q.isError ? (
                  <>
                    {failText(q.error)}{' '}
                    <button className="btn sm ghost" type="button" onClick={() => void q.refetch()}>
                      다시 시도
                    </button>
                  </>
                ) : q.data ? (
                  empty
                ) : (
                  '불러오는 중'
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

const foot = (onClose: () => void) => (
  <button className="btn" type="button" id="ed-x" onClick={onClose}>
    닫기
  </button>
);

export function EditionDialog({ ed, next, onClose }: { ed: Ed; next: Ed | null; onClose: () => void }) {
  const [mode, setMode] = useState<'items' | 'diff'>('items');
  return (
    <FormDialog id="mo-ed" wide title={`공통표준 ${editionLabel(ed)} — 읽기 전용`} focusId="ed-x" onClose={onClose} foot={foot(onClose)}>
      <div className="nv">
        {next ? (
          <div className="flex u-gap-8 u-mb-8" role="group" aria-label="보기">
            <Chip on={mode === 'items'} onClick={() => setMode('items')}>
              이 판의 항목
            </Chip>
            <Chip on={mode === 'diff'} onClick={() => setMode('diff')}>
              {editionLabel(next)}와 비교
            </Chip>
          </div>
        ) : null}
        {mode === 'diff' && next ? <Diff from={ed} to={next} /> : <Items ed={ed} />}
      </div>
    </FormDialog>
  );
}

function Items({ ed }: { ed: Ed }) {
  const api = useApi();
  const port = useMemo(() => commonPort(api), [api]);
  const [kind, setKind] = useState<CommonKind>('word');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [enacted, setEnacted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 150);
    return () => clearTimeout(t);
  }, [text]);
  const p = usePaged(['items', ed.ver, kind, q, enacted], (c, s) => port.editionItems(ed.ver, { kind, ...(q ? { q } : {}), ...(enacted ? { enacted } : {}) }, c, s));
  return (
    <>
      <div className="tbar">
        <span className="flex u-gap-8" role="group" aria-label="종류">
          {KINDS.map((k) => (
            <Chip key={k} on={kind === k} onClick={() => setKind(k)}>
              {COMMON_KIND_NAME[k]}
            </Chip>
          ))}
        </span>
        <input className="input u-w-200" type="search" aria-label="이름 · 약어 검색" placeholder="이름 · 약어 검색" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} />
        <label className="flex u-gap-8">
          <input type="checkbox" checked={enacted} onChange={(e) => setEnacted(e.currentTarget.checked)} />이 차수에 새로 제정된 항목만
        </label>
      </div>
      <Body q={p.q} cols={3} head={['이름', 'ID', '값']} empty="맞는 항목이 없습니다">
        {p.q.data?.items.map((x) => (
          <tr key={x.id}>
            <td>
              <b>{x.name}</b>
            </td>
            <td className="mono">{x.id}</td>
            <td className="chgc">{itemText(x)}</td>
          </tr>
        ))}
      </Body>
      <Pager page={p.page} setPage={p.setPage} data={p.q.data} stale={p.q.isPlaceholderData} size={SIZE} />
    </>
  );
}

function Diff({ from, to }: { from: Ed; to: Ed }) {
  const api = useApi();
  const port = useMemo(() => commonPort(api), [api]);
  const p = usePaged(['diff', from.ver, to.ver], (c, s) => port.compare(from.ver, to.ver, {}, c, s));
  const c = p.q.data?.counts;
  return (
    <>
      <div className="caption muted u-mb-8">{c ? `신규 ${n3(c.add)} · 변경 ${n3(c.change)} · 폐기 ${n3(c.retire)}` : ''}</div>
      <Body q={p.q} cols={4} head={['구분', '종류', '이름', '바뀐 것']} empty="두 판이 같습니다">
        {p.q.data?.items.map((x) => (
          <tr key={`${x.change}-${x.id}`}>
            <td>{COMMON_CHANGE_NAME[x.change]}</td>
            <td>{COMMON_KIND_NAME[x.kind]}</td>
            <td>
              <b>{x.name}</b> <span className="caption muted mono">{x.id}</span>
            </td>
            <td className="chgc">
              <Lines xs={Object.entries(x.fields).map(([k, f]) => `${fieldName(k)}: ${valueText(f.before)} → ${valueText(f.after)}`)} />
            </td>
          </tr>
        ))}
      </Body>
      <Pager page={p.page} setPage={p.setPage} data={p.q.data} stale={p.q.isPlaceholderData} size={SIZE} />
    </>
  );
}

/** 결재 문서의 고른 항목 전부 — 항목 탭에는 앞 1,000건만 있다 */
export function PickedRowsDialog({ batchId, title, onClose }: { batchId: string; title: string; onClose: () => void }) {
  const api = useApi();
  const port = useMemo(() => commonPort(api), [api]);
  const p = usePaged(['picked', batchId], (c, s) => port.rows(batchId, { picked: true }, c, SIZE, s));
  return (
    <FormDialog id="mo-picked" wide title={title} focusId="ed-x" onClose={onClose} foot={foot(onClose)}>
      <div className="nv">
        <Body q={p.q} cols={5} head={['구분', '종류', '이름', '지금', '새 판']} empty="고른 항목이 없습니다">
          {p.q.data?.items.map((r) => {
            const v = rowView(r);
            return (
              <tr key={r.key}>
                <td>{COMMON_CHANGE_NAME[r.change]}</td>
                <td>{COMMON_KIND_NAME[r.kind]}</td>
                <td>
                  <b>{r.name}</b>
                </td>
                <td className="chgc muted">
                  <Lines xs={v.now} />
                </td>
                <td className="chgc">
                  <Lines xs={v.next} />
                </td>
              </tr>
            );
          })}
        </Body>
        <Pager page={p.page} setPage={p.setPage} data={p.q.data} stale={p.q.isPlaceholderData} size={SIZE} />
      </div>
    </FormDialog>
  );
}
