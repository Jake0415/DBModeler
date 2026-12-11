/**
 * 도메인 그룹 · 분류의 오른쪽 상세(#pn-detail) — 그룹 · 분류(변경 · 사용 중지 폼) · 신청 중 새 분류.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { DOMAIN_GROUP_LIMITS } from '@neodb/domain';
import { josa } from '@neodb/rules';
import type { ApiResult } from '@neodb/api-client';
import { useApi, useMeData } from '../../context';
import { Icon } from '../../shell/icons';
import { OP_LABEL, type BasketRow } from '../dictionary/request/basket';
import { DG_KEY, dgClass, dgGroup, type DomainClass, type DomainClassDetail, type DomainGroup, type DomainGroupDetail, type DomainRef } from './dgPort';
import { Problems } from './Dialogs';
import * as R from './dgRules';

export type Mode = 'chg' | 'retire' | null;
const CLOSE = '상세 닫기 — 그룹 · 분류는 그대로';

export const SrcTag = ({ src }: { src: 'common' | 'org' }) => <span className={src === 'common' ? 'badge b-common' : 'badge b-org'}>{R.SRC_LABEL[src]}</span>;
export const StTag = ({ st }: { st: 'active' | 'retired' }) => <span className={st === 'active' ? 'badge b-success' : 'badge b-end'}>{R.ST_LABEL[st]}</span>;
export const PendTag = ({ p }: { p: R.Pend }) => (p.src === 'basket' ? <span className="badge b-info">바구니</span> : <span className="badge">신청 중</span>);
/** 기존 분류의 변경 · 사용 중지 표시 — 진행 중 신청 · 내 바구니 */
export function ChgTag({ c, bk }: { c: DomainClass; bk: BasketRow | undefined }) {
  return (
    <>
      {c.request ? (
        <>
          {' '}
          <span className="badge">신청 중</span> <span className="caption muted mono">{[c.request.doc, OP_LABEL[c.request.op]].filter(Boolean).join(' · ')}</span>
        </>
      ) : null}
      {bk ? (
        <>
          {' '}
          <span className="badge b-info">바구니</span> <span className="caption muted">{OP_LABEL[bk.op]}</span>
        </>
      ) : null}
    </>
  );
}
const docHref = (doc: string) => `/approvals?doc=${encodeURIComponent(doc)}`;
const DocLink = ({ doc }: { doc: string }) => <Link to={docHref(doc)}>{doc}</Link>;

function Head(p: { tags: ReactNode; title: string; sub: string; onClose(): void }) {
  return (
    <div className="rp-head">
      <div className="t">
        {p.tags}
        <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label={CLOSE} title={CLOSE} onClick={p.onClose}>
          <Icon name="x" />
        </button>
      </div>
      <h2 className="u-mt-8">{p.title}</h2>
      <div className="caption muted">{p.sub}</div>
    </div>
  );
}

function useDetail<T>(key: string, id: string, stamp: unknown, read: (signal: AbortSignal) => Promise<ApiResult<T>>) {
  const me = useMeData();
  const q = useQuery<T>({
    // stamp = 목록의 rev · ver — 목록이 바뀌면 상세도 다시 읽는다
    queryKey: [...DG_KEY, key, me.id, id, stamp],
    queryFn: async ({ signal }) => {
      const r = await read(signal);
      if (!r.ok) throw new Error(r.error.message);
      return r.data;
    },
    staleTime: 0,
    retry: false,
  });
  const wait = q.data ? null : q.isError && !q.isFetching ? (
    <div className="caption muted">
      불러오지 못했습니다{' '}
      <button type="button" className="btn sm" onClick={() => void q.refetch()}>
        다시 시도
      </button>
    </div>
  ) : (
    <div className="caption muted">불러오는 중</div>
  );
  return { data: q.data, wait };
}

function Domains({ list, total, none }: { list: readonly DomainRef[]; total: number; none: string }) {
  if (!list.length) return <div className="caption muted">{none}</div>;
  return (
    <>
      <div className="dlist">
        {list.map((d) => (
          <Link key={d.id} to={`/dictionary?sel=${encodeURIComponent(d.id)}`} title={`사전에서 ${d.name} 열기`}>
            {d.name}
          </Link>
        ))}
      </div>
      {total > list.length ? <div className="caption muted u-mt-4">외 {total - list.length}개</div> : null}
    </>
  );
}

/* ---------- 그룹 ---------- */

export function GroupPanel({ g, v, canGroup, onClose, onEdit, onStatus }: { g: DomainGroup; v: R.DgView; canGroup: boolean; onClose(): void; onEdit(): void; onStatus(): void }) {
  const api = useApi();
  const { data, wait } = useDetail<DomainGroupDetail>('g', g.id, g.rev, (s) => dgGroup(api, g.id, s));
  const blk = R.groupBlocks(v, g);
  const ps = R.pendOf(v, g.id);
  const live = g.status === 'active';
  return (
    <>
      <Head
        tags={
          <>
            <SrcTag src={g.src} />
            <span className="badge">도메인 그룹</span>
            <StTag st={g.status} />
          </>
        }
        title={g.name}
        sub={g.id}
        onClose={onClose}
      />
      <div className="rp-body">
        {g.src === 'common' ? (
          <div className="banner u-mb-12">
            <Icon name="info" />
            <div>
              <b>공통 표준(행안부)</b> — 그룹 자체는 조회 전용입니다. 이 그룹 아래에 기관 분류는 신청할 수 있습니다(정책).
            </div>
          </div>
        ) : null}
        <dl className="kv">
          <dt>설명</dt>
          <dd>{g.description}</dd>
          <dt>분류</dt>
          <dd>
            {g.classes.length}개 (유효 {g.classes.filter((c) => c.status === 'active').length})
          </dd>
          <dt>도메인</dt>
          <dd>{g.domainCount}개</dd>
          <dt>용어</dt>
          <dd>{g.termCount}개</dd>
        </dl>
        <div className="section-t">
          분류 <span className="badge">{g.classes.length + ps.length}</span>
        </div>
        {g.classes.length + ps.length ? (
          <ul className="logl">
            {g.classes.map((c) => (
              <li key={c.id}>
                <b>{c.name}</b> <span className="caption muted">↔ 형식단어</span> <span className="mono">{c.fw}</span> <SrcTag src={c.src} /> {c.status === 'active' ? null : <StTag st={c.status} />}
                <ChgTag c={c} bk={v.inBk.get(c.id)} />
              </li>
            ))}
            {ps.map((p) => (
              <li key={p.key}>
                <b>{p.name}</b> <span className="caption muted">↔ 형식단어</span> <span className="mono">{p.fw}</span> <PendTag p={p} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="caption muted">분류가 없습니다.</div>
        )}
        <div className="section-t">
          도메인 <span className="badge">{g.domainCount}</span>
        </div>
        {data ? <Domains list={data.domains} total={g.domainCount} none="이 그룹에 속한 도메인이 아직 없습니다." /> : wait}
        <div className="section-t">
          변경 기록 <span className="caption muted">결재 없이 반영 · 사유 필수</span>
        </div>
        {!data ? null : data.log.length ? (
          <ul className="logl" id="g-log">
            {data.log.map((e, i) => (
              <li key={i}>
                <b>{R.logAct(e)}</b> · {e.target}
                <div>{e.why}</div>
                <div className="meta">
                  {R.atText(e.at)} · {e.by.name ?? e.by.id}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="caption muted">변경 기록이 없습니다.</div>
        )}
      </div>
      <div className="rp-foot">
        {!canGroup ? (
          <span className="caption muted grow">조회 전용 — 도메인 그룹 직접 관리는 DA만 할 수 있습니다</span>
        ) : (
          <>
            <span className="why grow">{blk.edit ?? blk.status ?? ''}</span>
            <span title={blk.edit ?? undefined}>
              <button type="button" className="btn sm" id="g-edit" disabled={!!blk.edit} onClick={onEdit}>
                <Icon name="edit" size={12} />
                수정
              </button>
            </span>
            <span title={blk.status ?? undefined}>
              <button type="button" className={live ? 'btn sm danger' : 'btn sm'} id={live ? 'g-unuse' : 'g-reuse'} disabled={!!blk.status} onClick={onStatus}>
                {live ? '사용 중지' : '다시 사용'}
              </button>
            </span>
          </>
        )}
      </div>
    </>
  );
}

/* ---------- 분류 ---------- */

const DIFF_LABEL = { name: '분류명', fw: '연결 형식단어', group: '도메인그룹', description: '설명' } as const;
function Diff({ rows }: { rows: ReadonlyArray<readonly [string, string, string]> }) {
  return (
    <div className="diff">
      {rows.map(([l, a, b]) => (
        <div key={l}>
          {l}: <span className="diff-old">{a || '(빈 값)'}</span> → <span className="diff-new">{b || '(빈 값)'}</span>
        </div>
      ))}
    </div>
  );
}

export interface ClassPanelProps {
  c: DomainClass;
  g: DomainGroup;
  x: R.FormCtx;
  canReq: boolean;
  mode: Mode;
  busy: boolean;
  onMode(m: Mode): void;
  onClose(): void;
  /** base = 폼을 연 때의 분류. 그사이 판이 바뀌어 담지 않았으면 지금 분류를 돌려준다 */
  onChange(v: R.ClassValues, doms: string[], base: DomainClass): Promise<DomainClass | null>;
  onRetire(why: string, doms: string[], base: DomainClass): Promise<DomainClass | null>;
}
export function ClassPanel(p: ClassPanelProps) {
  const { c, g, mode } = p;
  const v = p.x.view;
  const api = useApi();
  const bk = v.inBk.get(c.id);
  const { data, wait } = useDetail<DomainClassDetail>('c', c.id, [c.ver, c.status, c.domainCount], (s) => dgClass(api, c.id, s));
  const doms = data?.domains.map((d) => d.name) ?? [];
  const S = R.classState(c, v, doms);
  const x: R.FormCtx = { ...p.x, doms };
  const [vals, setVals] = useState<R.ClassValues>(() => R.valuesOf(c, bk));
  /** 폼을 연 때의 분류 — 바뀐 칸은 이것과 비교한다. from = 열린 사이 판이 바뀌어 다시 확인받을 때의 앞 판 */
  const [held, setHeld] = useState<{ base: DomainClass; from: DomainClass | null }>({ base: c, from: null });
  const [why, setWhy] = useState('');
  /** 폼을 열 때마다 하나 오르는 번호 — 앞에 연 폼의 늦은 담기 응답을 가린다 */
  const opened = useRef(0);
  const body = useRef<HTMLDivElement>(null);
  const back = useRef(false);

  const blocked = (mode === 'chg' && !!S.chg) || (mode === 'retire' && !!S.unuse);
  useEffect(() => {
    if (blocked) p.onMode(null);
  }, [blocked]);
  useEffect(() => {
    if (mode) body.current?.querySelector<HTMLElement>(mode === 'chg' ? '#cf-name:not(:disabled), #cf-fw' : '#cu-why')?.focus();
    else if (back.current) document.getElementById('c-chg')?.focus();
    back.current = false;
  }, [mode]);
  const open = (m: 'chg' | 'retire') => {
    opened.current += 1;
    setVals(R.valuesOf(c, bk));
    setHeld({ base: c, from: null });
    setWhy('');
    p.onMode(m);
  };
  /** 담기 — 그사이 판이 바뀌었으면 새 값 위에 내가 바꾼 칸만 남기고 다시 확인받는다. 기다리는 동안 폼을 다시 열었으면 그 응답은 버린다 */
  const go = async (run: Promise<DomainClass | null>) => {
    const { base } = held;
    const at = opened.current;
    const now = await run;
    if (!now || at !== opened.current) return;
    setVals((cur) => R.rebase(base, cur, now));
    setHeld({ base: now, from: base });
  };
  const cancel = () => {
    back.current = true;
    p.onMode(null);
  };

  const gName = (id: string) => v.items.find((y) => y.id === id)?.name ?? id;
  const fs = new Set(R.changedFields(held.base, vals));
  const movedNote = held.from ? (
    <div className="banner warning u-mb-12" id="cf-moved">
      <Icon name="warn" />
      <div>
        <b>그사이 이 분류가 바뀌었습니다</b> — 새 값을 확인한 뒤 다시 담으세요.
        <Diff rows={R.movedRows(held.from, held.base, gName)} />
      </div>
    </div>
  ) : null;
  const probs = mode === 'chg' ? R.changeProblems(c, R.rebase(held.base, vals, c), x, bk?.op === 'change') : mode === 'retire' ? R.retireProblems(c, x) : [];
  const need = R.firstBlock(probs) || (mode === 'retire' && !why.trim() ? '사용 중지 사유를 입력해야 담을 수 있습니다' : '');
  const set = (o: Partial<R.ClassValues>) => setVals((cur) => ({ ...cur, ...o }));
  const fld = (f: R.Field) => (fs.has(f) ? 'field chg' : 'field');
  const mark = (f: R.Field) => (fs.has(f) ? <span className="chg-mark">바뀜</span> : null);
  const history = [...(data?.history ?? [])].sort((a, b) => (a.at < b.at ? 1 : -1));
  const doc = history[0]?.doc;
  const free = R.freeWords(x, c);
  const linked = R.classOfFw(v, vals.fw);
  const cancelBtn = (
    <button type="button" className="btn sm" id="cf-x" onClick={cancel}>
      취소
    </button>
  );
  const needMsg = need ? (
    <span className="needs-msg" role="status">
      {need}
    </span>
  ) : null;

  let form: ReactNode = null;
  let foot: ReactNode;
  if (mode === 'chg') {
    form = (
      <div className="cform u-mt-16" id="cf">
        <div className="section-t">분류 변경 — 바구니에 담기</div>
        <div className="caption muted u-mb-12">바뀐 칸만 담깁니다(초록 칸). 도메인 신청과 같은 결재(DA → 최종 승인)로 반영됩니다.</div>
        {movedNote}
        <div className={fld('name')}>
          <label htmlFor="cf-name">분류명 *{mark('name')}</label>
          <input className="input" id="cf-name" maxLength={DOMAIN_GROUP_LIMITS.className} disabled={!!S.nameLock} value={vals.name} onChange={(e) => set({ name: e.target.value })} />
          <span className={S.nameLock ? 'help lock' : 'help'} id="cf-name-h">
            {S.nameLock || `도메인명 = 분류명 + 타입 + 길이${vals.name.trim() ? ` — 예: ${vals.name.trim()}C8` : ''}`}
          </span>
        </div>
        <div className={fld('fw')}>
          <label htmlFor="cf-fw">연결 형식단어 *{mark('fw')}</label>
          <select className="input" id="cf-fw" value={vals.fw} onChange={(e) => set({ fw: e.target.value })}>
            {c.fw ? null : <option value="">형식단어 고르기</option>}
            {R.fwOptions(x, c).map((o) => (
              <option key={o.w} value={o.w}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="help" id="cf-fw-h">
            {linked && linked.id !== c.id ? `선택한 단어는 분류 ‘${linked.name}’에 이미 연결되어 있습니다. ` : ''}
            {free.length ? `연결 안 된 형식단어: ${R.wordList(free)}.` : '모든 형식단어가 분류에 연결되어 있습니다.'} 목록에 없으면 단어를 <b>형식단어 Y</b>로 먼저 신청하세요.
          </span>
        </div>
        <div className={fld('groupId')}>
          <label htmlFor="cf-group">도메인 그룹 *{mark('groupId')}</label>
          <select className="input" id="cf-group" value={vals.groupId} onChange={(e) => set({ groupId: e.target.value })}>
            {v.items
              .filter((y) => y.status === 'active' || y.id === c.groupId)
              .map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                  {y.src === 'common' ? ' (공통)' : ''}
                  {y.status === 'active' ? '' : ' (사용 중지)'}
                </option>
              ))}
          </select>
          <span className="help">공통 그룹으로도 옮길 수 있습니다(정책)</span>
        </div>
        <div className={fld('desc')}>
          <label htmlFor="cf-desc">설명{mark('desc')}</label>
          <textarea className="input" id="cf-desc" rows={2} maxLength={DOMAIN_GROUP_LIMITS.description} value={vals.desc} onChange={(e) => set({ desc: e.target.value })} />
        </div>
        <Problems id="cf-probs" list={probs} />
      </div>
    );
    foot = (
      <>
        {needMsg}
        <span className="grow" />
        {cancelBtn}
        <button type="button" className="btn sm primary" id="cf-go" disabled={!!need || p.busy} title={need || undefined} onClick={() => void go(p.onChange(vals, doms, held.base))}>
          <Icon name="basket" size={12} />
          바구니에 담기
        </button>
      </>
    );
  } else if (mode === 'retire') {
    form = (
      <div className="cform u-mt-16" id="cf">
        <div className="section-t">분류 사용 중지 — 바구니에 담기</div>
        <div className="banner warning u-mb-12">
          <Icon name="warn" />
          <div>
            반영되면 이 분류로 새 도메인을 만들 수 없고, 형식단어 <b>{c.fw || '—'}</b>는 연결 안 된 상태가 됩니다. 결재(DA → 최종 승인)를 거쳐 반영됩니다.
          </div>
        </div>
        {movedNote}
        <div className="field">
          <label htmlFor="cu-why">사용 중지 사유 *</label>
          <textarea className="input" id="cu-why" rows={2} maxLength={DOMAIN_GROUP_LIMITS.why} placeholder="예: 쓰지 않는 분류 정리 — 도메인 없음 확인" value={why} onChange={(e) => setWhy(e.target.value)} />
        </div>
        <Problems id="cu-probs" list={probs} />
      </div>
    );
    foot = (
      <>
        {needMsg}
        <span className="grow" />
        {cancelBtn}
        <button type="button" className="btn sm danger" id="cu-go" disabled={!!need || p.busy} title={need || undefined} onClick={() => void go(p.onRetire(why.trim(), doms, held.base))}>
          <Icon name="basket" size={12} />
          사용 중지 담기
        </button>
      </>
    );
  } else if (c.src === 'common') foot = <span className="why grow">{R.COMMON_CLS}</span>;
  else if (!p.canReq) foot = <span className="caption muted grow">조회 전용 — 분류 변경 · 사용 중지 신청은 모델러 · 업무 담당자 · DA만 할 수 있습니다</span>;
  // 도메인을 다 읽기 전에는 막는 이유를 알 수 없다
  else if (!data) foot = <span className="grow" />;
  else
    foot = (
      <>
        <span className="why grow">{S.chg || (S.unuse ? `사용 중지: ${S.unuse}` : '')}</span>
        <span title={S.chg || undefined}>
          <button type="button" className="btn sm" id="c-chg" disabled={!!S.chg} onClick={() => open('chg')}>
            <Icon name="edit" size={12} />
            변경 담기
          </button>
        </span>
        <span title={S.unuse || undefined}>
          <button type="button" className="btn sm danger" id="c-unuse" disabled={!!S.unuse} onClick={() => open('retire')}>
            사용 중지 담기
          </button>
        </span>
      </>
    );

  return (
    <>
      <Head
        tags={
          <>
            <SrcTag src={c.src} />
            <span className="badge">도메인분류</span>
            <StTag st={c.status} />
            <ChgTag c={c} bk={bk} />
          </>
        }
        title={c.name}
        sub={`${g.name} 그룹 · ${c.id} · V${c.ver}`}
        onClose={p.onClose}
      />
      <div className="rp-body" ref={body}>
        {c.src === 'common' ? (
          <div className="banner u-mb-12">
            <Icon name="info" />
            <div>
              <b>공통표준 원문(행안부)</b> — 기관에서 바꾸거나 사용 중지로 돌릴 수 없습니다. 바꾸려면 공통표준 관리에서 새 판으로 신청합니다.
            </div>
          </div>
        ) : null}
        {c.request ? (
          <div className="banner info u-mb-12">
            <Icon name="info" />
            <div>
              <b>신청 중</b> — {c.request.doc ? <DocLink doc={c.request.doc} /> : '다른 신청'}에서 {OP_LABEL[c.request.op]} 결재 중입니다. 결재가 끝날 때까지 새로 담을 수 없습니다.
            </div>
          </div>
        ) : null}
        {bk ? (
          <div className="banner info u-mb-12">
            <Icon name="basket" />
            <div>
              <b>바구니에 {josa(OP_LABEL[bk.op], '으로/로')} 담김</b> — 아직 신청 전{bk.op === 'retire' ? ` · 사유: ${bk.why || '—'}` : ''}
              {bk.op === 'change' ? (
                <>
                  <div className="hist">
                    <Diff rows={Object.entries(bk.chg ?? {}).map(([l, d]) => [l, d[0], d[1]] as const)} />
                  </div>
                  <div className="caption muted u-mt-4">[변경 담기]로 다시 고치면 바구니의 변경 내용이 바뀝니다.</div>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
        <dl className="kv">
          <dt>도메인 그룹</dt>
          <dd>
            {g.name}
            {g.src === 'common' && c.src === 'org' ? <span className="caption muted"> (공통 그룹 아래 기관 분류)</span> : null}
          </dd>
          <dt>연결 형식단어</dt>
          <dd className="mono">{c.fw || '—'}</dd>
          <dt>도메인명 규칙</dt>
          <dd>
            분류명 + 타입 + 길이{' '}
            <span className="caption muted mono">
              예: {c.name}C8 · {c.name}V100
            </span>
          </dd>
          <dt>설명</dt>
          <dd>{c.description || '—'}</dd>
          <dt>버전</dt>
          <dd>V{c.ver}</dd>
          {doc ? (
            <>
              <dt>최근 문서</dt>
              <dd>
                <DocLink doc={doc} />
              </dd>
            </>
          ) : null}
        </dl>
        {form}
        {c.fw ? (
          <div className="caption muted u-mb-12 u-mt-12">
            용어의 끝 단어가 <b>{c.fw}</b>이면 이 분류의 도메인({c.name}…)을 써야 합니다.
          </div>
        ) : null}
        <div className="section-t">
          도메인 <span className="badge">{c.domainCount}</span>
        </div>
        {data ? <Domains list={data.domains} total={c.domainCount} none="이 분류로 만든 도메인이 아직 없습니다." /> : wait}
        {data ? (
          <>
            <div className="section-t">
              이 분류의 도메인을 쓰는 용어 <span className="badge">{c.termCount}</span>
            </div>
            <Domains list={data.terms} total={c.termCount} none="없음" />
          </>
        ) : null}
        {history.length ? (
          <>
            <div className="section-t">
              변경 이력 <span className="badge">{history.length}</span>
            </div>
            <ul className="logl hist" id="c-hist">
              {history.map((h, i) => (
                <li key={i}>
                  {h.ver === null ? null : (
                    <>
                      <b>V{h.ver}</b> ·{' '}
                    </>
                  )}
                  {OP_LABEL[h.op]} · <DocLink doc={h.doc} />
                  <Diff rows={h.diff.map((d) => [DIFF_LABEL[d.field], d.field === 'group' ? gName(d.before) : d.before, d.field === 'group' ? gName(d.after) : d.after] as const)} />
                  <div className="meta">{[R.atText(h.at), h.by.name ?? h.by.id, h.why].filter(Boolean).join(' · ')}</div>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      <div className="rp-foot">{foot}</div>
    </>
  );
}

/* ---------- 신청 중 · 바구니의 새 분류 ---------- */

export function PendPanel({ p, v, onClose }: { p: R.Pend; v: R.DgView; onClose(): void }) {
  const mine = p.src === 'basket';
  return (
    <>
      <Head
        tags={
          <>
            <SrcTag src="org" />
            <span className="badge">도메인분류</span>
            <PendTag p={p} />
          </>
        }
        title={p.name}
        sub={mine ? '내 바구니에 담김 — 아직 신청 전' : `${p.doc ?? '다른 신청'} 결재 중`}
        onClose={onClose}
      />
      <div className="rp-body">
        <dl className="kv">
          <dt>도메인 그룹</dt>
          <dd>{v.items.find((g) => g.id === p.groupId)?.name ?? p.groupId}</dd>
          <dt>연결 형식단어</dt>
          <dd className="mono">{p.fw || '—'}</dd>
          <dt>설명</dt>
          <dd>{p.desc || '—'}</dd>
          <dt>작업</dt>
          <dd>추가</dd>
        </dl>
        <div className="banner info">
          <Icon name="info" />
          <div>
            {mine
              ? '도메인 신청과 함께 결재하면 분류 → 도메인 순서대로 반영됩니다. 같은 이름의 분류는 다시 담을 수 없습니다.'
              : '최종 승인되면 분류가 등록되고 이 그룹 아래 ‘유효’로 바뀝니다. 진행 중에는 같은 이름의 새 신청이 막힙니다.'}
          </div>
        </div>
      </div>
      <div className="rp-foot">
        <span className="grow" />
        {mine ? (
          <Link className="btn sm" to="/dictionary?basket=1">
            <Icon name="basket" size={12} />
            바구니 열기
          </Link>
        ) : p.doc ? (
          <Link className="btn sm" to={docHref(p.doc)}>
            신청 내용 보기
          </Link>
        ) : null}
      </div>
    </>
  );
}
