/**
 * 속성 상세의 ‘코드 그룹’(T-P3-903 · MD-32) — 컬럼에 표준코드를 연결한다(model-doc 속성 칸 codeId, 끊으면 칸을 지운다).
 * 후보 = GET /dictionary/code-groups(T-P3-901 계약 — 용어가 있으면 그 용어의 지금 도메인, 없으면 속성의 도메인과 같은 코드 먼저).
 * 조각이 아직 생성 타입에 없어(T-P3-902 병합 전) operationId 대신 공용 클라이언트 request를 쓴다.
 * 도메인이 다르면 · 사라졌으면 rules attrCodeProblem의 글로 경고한다(모델 검증과 같은 판정).
 */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient, ApiResult } from '@neodb/api-client';
import { setAttr, type AttrSnap, type EntitySnap } from '@neodb/model-doc';
import { attrCodeProblem, type CodeGroupMatch } from '@neodb/rules';
import { useApi } from '../../../context';
import { josa } from '../../system/areaRules';
import { LOCAL } from '../collabPort';
import type { ModelCtx } from '../registry';
import { useCodeLookup } from './codeLookup';

export interface CodeGroup {
  id: string;
  name: string;
  abbr: string;
  domain: { id: string; name: string } | null;
  valueCount: number;
  match: CodeGroupMatch;
}
export interface CodeGroupQuery {
  system: string;
  domain?: string;
  term?: string;
  q?: string;
}
export const listCodeGroups = (api: ApiClient, query: CodeGroupQuery, signal?: AbortSignal): Promise<ApiResult<{ items: CodeGroup[] }>> =>
  api.request<{ items: CodeGroup[] }>('GET', '/api/v1/dictionary/code-groups', { query: { ...query }, ...(signal ? { signal } : {}) });

const GROUP_LABEL: Readonly<Record<CodeGroupMatch, string>> = { domain: '도메인이 같은 코드', term: '용어에 연결된 코드', other: '그 밖의 코드' };
const MATCHES: readonly CodeGroupMatch[] = ['domain', 'term', 'other'];
/** 찾기 입력이 멈춘 뒤 묻는 시간(ms) */
const Q_MS = 250;

export function AttrCode({ ctx, e, a, ro }: { ctx: ModelCtx; e: EntitySnap; a: AttrSnap; ro: boolean }) {
  const api = useApi();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), Q_MS);
    return () => clearTimeout(t);
  }, [text]);
  const { look } = useCodeLookup(api, ctx.items, !!a.codeId);
  const query: CodeGroupQuery = { system: ctx.system.code, ...(a.term ? { term: a.term } : a.dom ? { domain: a.dom } : {}), ...(q ? { q } : {}) };
  const list = useQuery({
    queryKey: ['dict', 'code-groups', query],
    enabled: !ro,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await listCodeGroups(api, query, signal);
      if (!r.ok) throw new Error(r.error.message);
      return r.data.items;
    },
  });
  const items = list.data ?? [];
  const linked = a.codeId ? (look?.code(a.codeId) ?? null) : null;
  const name = linked?.name ?? items.find((x) => x.id === a.codeId)?.name ?? a.codeId ?? '';
  const bad = look ? attrCodeProblem(a, look) : null;

  if (ro)
    return a.codeId ? (
      <dl className="kv">
        <dt>코드 그룹</dt>
        <dd>
          {name}
          {bad ? <div className="caption u-warning">{bad.msg}</div> : null}
        </dd>
      </dl>
    ) : null;

  const pick = (id: string) => {
    if (id === (a.codeId ?? '') || !ctx.actions.guard()) return;
    if (!setAttr(ctx.doc, e.id, a.id, { codeId: id || null }, LOCAL)) return;
    const c = items.find((x) => x.id === id);
    ctx.actions.edited(`‘${a.name}’${josa(a.name, '은/는').slice(a.name.length)} ${id ? `코드 그룹을 ‘${c?.name ?? id}’(으)로 연결했습니다` : '코드 그룹 연결을 끊었습니다'}`);
  };
  return (
    <div className="field">
      <label htmlFor="ag-code">
        코드 그룹 <span className="faint">— 이 컬럼이 쓰는 표준코드</span>
      </label>
      <div className="flex u-gap-8">
        <select className="input" id="ag-code" aria-describedby={bad ? 'ag-code-warn' : undefined} value={a.codeId ?? ''} onChange={(ev) => pick(ev.target.value)}>
          <option value="">(없음)</option>
          {a.codeId && !items.some((x) => x.id === a.codeId) ? <option value={a.codeId}>{name}</option> : null}
          {MATCHES.map((m) => {
            const L = items.filter((x) => x.match === m);
            return L.length ? (
              <optgroup key={m} label={GROUP_LABEL[m]}>
                {L.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.abbr}
                    {x.domain ? ` · ${x.domain.name}` : ''} ({x.valueCount}개)
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
        <input className="input" id="ag-code-q" type="search" placeholder="코드명 찾기" aria-label="코드 그룹 찾기 — 코드명 · 영문 코드명" value={text} onChange={(ev) => setText(ev.target.value)} />
      </div>
      {list.isError ? (
        <div className="caption u-danger" id="ag-code-fail">
          코드 그룹 목록을 불러오지 못했습니다{' '}
          <button type="button" className="btn sm ghost" onClick={() => void list.refetch()}>
            다시 시도
          </button>
        </div>
      ) : list.isSuccess && !items.length ? (
        <div className="caption muted">{q ? '맞는 코드가 없습니다' : '도메인이 같은 코드가 없습니다 — 이름으로 찾아보세요'}</div>
      ) : null}
      {bad ? (
        <div className="caption u-warning" id="ag-code-warn">
          {bad.msg}
        </div>
      ) : null}
    </div>
  );
}
