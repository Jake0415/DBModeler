/**
 * 속성 상세의 ‘코드 그룹’(T-P3-903 · MD-32) — 컬럼에 표준코드를 연결한다(model-doc 속성 칸 codeId, 끊으면 칸을 지운다).
 * 후보 = dictionaryListCodeGroups(용어가 있으면 그 용어의 지금 도메인, 없으면 속성의 도메인과 같은 코드 먼저).
 * 도메인이 다르면 · 사라졌으면 rules attrCodeProblem의 글로 경고한다(모델 검증과 같은 판정).
 */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { setAttr, type AttrSnap, type EntitySnap } from '@neodb/model-doc';
import { attrCodeProblem, type CodeGroupMatch } from '@neodb/rules';
import { useApi } from '../../../context';
import { josa } from '../../system/areaRules';
import { LOCAL } from '../collabPort';
import type { ModelCtx } from '../registry';
import { useCodeLookup } from './codeLookup';

/** 질의 칸의 길이 상한(계약) — 도메인 · 용어 / 찾기 글 */
const ARG_MAX = 128;
const Q_MAX = 100;
/**
 * 질의에 실을 수 있는 글로 — NUL을 빼고 상한에서 자른다. 모델 문서의 도메인 글은 길이 제한이 없어 그대로 보내면 400이다.
 * 사전 이름은 100자까지라 잘린 글이 다른 항목과 맞는 일은 없다(맞는 코드가 없는 것이 된다).
 */
const clip = (s: string, n: number) => [...s.split(String.fromCharCode(0)).join('').trim()].slice(0, n).join('').trim();

const GROUP_LABEL: Readonly<Record<CodeGroupMatch, string>> = { domain: '도메인이 같은 코드', term: '용어에 연결된 코드', other: '그 밖의 코드' };
const MATCHES: readonly CodeGroupMatch[] = ['domain', 'term', 'other'];
/** 찾기 입력이 멈춘 뒤 묻는 시간(ms) */
const Q_MS = 250;

export function AttrCode({ ctx, e, a, ro }: { ctx: ModelCtx; e: EntitySnap; a: AttrSnap; ro: boolean }) {
  const api = useApi();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(clip(text, Q_MAX)), Q_MS);
    return () => clearTimeout(t);
  }, [text]);
  const { look } = useCodeLookup(api, ctx.items, ctx.system.code, !!a.codeId);
  const term = clip(a.term ?? '', ARG_MAX), domain = clip(a.dom ?? '', ARG_MAX);
  const query = { system: ctx.system.code, ...(term ? { term } : domain ? { domain } : {}), ...(q ? { q } : {}) };
  const list = useQuery({
    queryKey: ['dict', 'code-groups', query],
    enabled: !ro,
    staleTime: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryListCodeGroups', { query, signal });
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
        <input className="input" id="ag-code-q" type="search" maxLength={Q_MAX}placeholder="코드명 찾기" aria-label="코드 그룹 찾기 — 코드명 · 영문 코드명" value={text} onChange={(ev) => setText(ev.target.value)} />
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
