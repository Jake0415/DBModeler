/**
 * ‘새 판 반영’ 탭(SC-18) — 목업 std-common.html 110 ~ 133 · 333 ~ 455줄. 1 원본 올리기 → 2 판 비교 → 3 신청하기. 상태는 useNewEdition.
 * 표는 한 쪽(200행)만 그린다 — 거르기(구분 · 종류)와 쪽은 서버에 묻는다.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { CommonEdition, Me } from '@neodb/api-client';
import { COMMON_CHANGE_NAME, COMMON_CHANGES, COMMON_ISSUES, COMMON_KIND_NAME, COMMON_LIMITS, COMMON_VER_RE, type CommonKind } from '@neodb/domain';
import { commonIssueText, commonPickDeny, commonRoundProblem } from '@neodb/rules';
import { Icon } from '../../shell/icons';
import { failText } from '../dictionary/fail';
import { lineView, useDictCtx } from '../dictionary/request/ctx';
import { DimButton } from '../dictionary/request/RequestPanel';
import { editionLabel } from './edition';
import { applyText, docHref, isBlocked, itemText, marksOf, rowView } from './newEdition';
import type { CommonRow, Page } from './port';
import type { Supplement } from './supplement';
import { ISSUE_ROWS, ROWS_PAGE, type NewEdition } from './useNewEdition';

const n3 = (n: number) => n.toLocaleString('en-US');
const KINDS: ReadonlyArray<[CommonKind | '', string]> = [['', '전체 종류'], ['word', '단어'], ['term', '용어'], ['domain', '도메인'], ['code', '코드']];
const TAG = { add: 'badge b-info', change: 'badge', retire: 'badge b-end' } as const;

export function NewEditionTab(p: { nv: NewEdition; me: Me; canCommon: boolean; current: CommonEdition | undefined; supps: readonly Supplement[] }) {
  const { nv } = p;
  const step = !nv.ready ? 1 : nv.ready.picked ? 3 : 2;
  return (
    <div className="wrap nv">
      <div id="nv-block">
        <Blocks nv={nv} me={p.me} canCommon={p.canCommon} />
      </div>
      <div className="steps" id="nv-steps" role="group" aria-label="진행 단계">
        {['원본 올리기', '판 비교', '신청하기'].map((t, i) => (
          <StepDot key={t} n={i + 1} cur={step} label={t} />
        ))}
      </div>
      <section className="card" id="st1" aria-labelledby="st1-t">
        <h3 id="st1-t">
          <span className="sn">1</span>원본 올리기
        </h3>
        <div className="caption muted">행정안전부가 배포한 공공데이터 공통표준 엑셀을 고릅니다. 시트 이름 · 열 이름을 지금 판과 맞춰 봅니다.</div>
        <Upload nv={nv} curVer={p.current?.ver} />
      </section>
      <section className={nv.ready ? 'card' : 'card dim'} id="st2" aria-labelledby="st2-t">
        <h3 id="st2-t">
          <span className="sn">2</span>판 비교{' '}
          <span className="caption muted" id="st2-sub">
            {nv.ready ? `${nv.ready.baseVer ? editionLabel({ ver: nv.ready.baseVer, round: nv.ready.baseRound ?? 0 }) : '—'} → ${nv.roundN || '—'}차(${nv.ready.ver}) · 차이 ${n3(nv.total ?? 0)}건` : ''}
          </span>
        </h3>
        <div id="st2-body">
          <SuppBand nv={nv} supps={p.supps} />
          {nv.ready ? <Compare nv={nv} canCommon={p.canCommon} /> : <div className="caption muted">원본을 올리면 지금 판과 다른 항목이 여기에 나옵니다.</div>}
        </div>
      </section>
      <section className={nv.ready ? 'card' : 'card dim'} id="st3" aria-labelledby="st3-t">
        <h3 id="st3-t">
          <span className="sn">3</span>신청하기
        </h3>
        <div id="st3-body">{nv.ready ? <Submit nv={nv} me={p.me} canCommon={p.canCommon} current={p.current} /> : <div className="caption muted">비교 결과에서 반영할 항목을 고르면 신청을 올릴 수 있습니다.</div>}</div>
      </section>
    </div>
  );
}

function StepDot({ n, cur, label }: { n: number; cur: number; label: string }) {
  return (
    <>
      {n > 1 ? <span className="step-sep" /> : null}
      <span className={`step${n < cur ? ' done' : n === cur ? ' cur' : ''}`} aria-current={n === cur ? 'step' : undefined}>
        <span className="n">{n}</span>
        {label}
      </span>
    </>
  );
}

function Blocks({ nv, me, canCommon }: { nv: NewEdition; me: Me; canCommon: boolean }) {
  const b = nv.block;
  const apply = b?.kind === 'open' && nv.openApply ? applyText(nv.openApply) : '';
  return (
    <>
      {b && canCommon ? (
        <div className="banner warning u-mb-8">
          <Icon name="warn" />
          <div className="grow">
            {b.msg}
            {apply ? <div className="caption">{apply}</div> : null}
          </div>
          {b.doc ? (
            <Link className="btn sm" to={docHref(b.doc.id)}>
              신청 보기
            </Link>
          ) : null}
        </div>
      ) : null}
      {!canCommon ? (
        <div className="banner violet">
          <Icon name="lock" />
          <div className="grow">공통표준 새 판 신청은 DA · Admin만 작성합니다(지금 {me.name}) — 내용은 읽기만 할 수 있습니다 원본 비교는 볼 수 있지만 항목 고르기와 신청은 할 수 없습니다.</div>
        </div>
      ) : null}
    </>
  );
}

/* ---------- 1. 원본 올리기 ---------- */
function Upload({ nv, curVer }: { nv: NewEdition; curVer: string | undefined }) {
  const file = useRef<HTMLInputElement>(null);
  const b = nv.batch;
  const c = nv.ready;
  return (
    <>
      <div className="fpick">
        <input
          ref={file}
          id="nv-file"
          type="file"
          accept=".xlsx"
          hidden
          aria-label="공통표준 원본 파일"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) nv.takeFile(f);
            // 같은 파일을 다시 골라도 알 수 있게 비운다
            e.currentTarget.value = '';
          }}
        />
        <DimButton id="b-pick" className="btn" reason={nv.pickWhy ?? (nv.busy || b?.status === 'reading' ? '원본을 올리는 중입니다' : null)} onClick={() => file.current?.click()}>
          <Icon name="upload" size={14} />
          {b || nv.bad ? '다시 고르기' : '원본 파일 고르기'}
        </DimButton>
        {nv.bad || b ? (
          <span className="fname" id="fname">
            {nv.bad ? nv.bad.name : b!.fileName}
          </span>
        ) : null}
        {b?.status === 'reading' ? (
          <span className="caption muted" role="status" id="nv-read">
            원본을 읽고 있습니다{b.rowsTotal ? ` — ${n3(b.rowsDone)} / ${n3(b.rowsTotal)}행` : ''}
          </span>
        ) : null}
      </div>
      {nv.asking ? <AskVer key={nv.asking.name} file={nv.asking} onGo={(ver) => void nv.upload(nv.asking!, ver)} /> : null}
      {b?.status === 'failed' ? (
        <div className="banner danger u-mt-12" role="alert">
          <Icon name="err" />
          <div className="grow">
            <b>원본을 읽지 못했습니다</b>
            <div className="caption">{b.errorMsg ?? '파일을 확인한 뒤 다시 고르세요'}</div>
          </div>
        </div>
      ) : null}
      {nv.batchError ? <div className="caption u-danger u-mt-8">{failText(nv.batchError)}</div> : null}
      {nv.bad ? (
        <ul className="hchk" id="hchk">
          {/* BH-std-common-028 · F-1263: 현재 · 앞선 판 파일은 올리지 않고 판 표기 검사 실패 줄 — [다시 고르기]로 더 새 판을 고른다 */}
          <li>
            <span className="u-danger">✕</span>
            판 표기 {nv.bad.ver} — 지금 판 {curVer ?? '—'}보다 새 판이 아님(신청할 수 없음 · 다시 고르기)
          </li>
        </ul>
      ) : c ? (
        <ul className="hchk" id="hchk">
          {[
            `판 표기 ${c.ver} — 지금 판 ${c.baseVer ?? '—'}보다 새 판`,
            '시트 3개(단어 · 용어 · 도메인) — 지금 판과 같음',
            '열 이름 일치 — 용어 시트 ‘행정표준코드명’ · ‘허용값’ 열 포함',
            `행 수 — ${n3(c.rowsTotal)}행`,
          ].map((t) => (
            <li key={t}>
              <span className="okk">✓</span>
              {t}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** 파일 이름에 판이 없을 때 — 판 표기를 묻는다 */
function AskVer({ file, onGo }: { file: File; onGo: (ver: string) => void }) {
  const [ver, setVer] = useState('');
  return (
    <div className="field u-mt-12">
      <label htmlFor="nv-ver">판 표기 *</label>
      <div className="u-flex u-gap-8">
        <input className="input mono u-w-200" id="nv-ver" placeholder="2026.05" value={ver} aria-describedby="nv-ver-h" onChange={(e) => setVer(e.target.value.trim())} />
        <DimButton className="btn primary" reason={COMMON_VER_RE.test(ver) ? null : '판 표기를 2026.05 꼴로 적으세요'} onClick={() => onGo(ver)}>
          올리기
        </DimButton>
      </div>
      <span className="help" id="nv-ver-h">
        파일 이름({file.name})에서 판을 읽지 못했습니다 — 원본의 판을 ‘연도.월’로 적으세요
      </span>
    </div>
  );
}

/* ---------- 2. 판 비교 ---------- */
/** 담아 둔 보완 — 원본 전에는 안내, 비교 뒤에는 보내지 못한 것만 */
function SuppBand({ nv, supps }: { nv: NewEdition; supps: readonly Supplement[] }) {
  if (nv.suppFail.length)
    return (
      <div className="banner warning u-mb-8">
        <Icon name="warn" />
        <div className="grow">
          코드값 보완 <b>{nv.suppFail.length}건</b>({nv.suppFail.map((x) => x.name).join(', ')})을 이 비교에 담지 못했습니다
        </div>
        <button className="btn sm" type="button" onClick={nv.resendSupps}>
          다시 보내기
        </button>
      </div>
    );
  if (nv.ready || !supps.length) return null;
  return (
    <div className="banner info u-mb-8">
      <Icon name="info" />
      <div className="grow" id="supp-band">
        행정표준코드 원본 보완 <b>{supps.length}건</b>({supps.map((s) => s.name).join(', ')})이 담겨 있습니다 — 원본을 올리면 비교 결과에 함께 나오고 같은 신청으로 올라갑니다. 이 화면을 떠나면 비워집니다.
      </div>
    </div>
  );
}

function Compare({ nv, canCommon }: { nv: NewEdition; canCommon: boolean }) {
  const c = nv.counts;
  if (!c || !nv.ready) return null;
  const items = nv.rows.data?.items ?? [];
  const free = items.filter((r) => !isBlocked(r));
  const on = (r: CommonRow) => nv.opt[r.key] ?? r.picked;
  const filtered = !!(nv.fG || nv.fK);
  const canPick = (nv.total ?? 0) - c.block;
  // 거르지 않았으면 묶음 전체 수로, 걸렀으면 보이는 쪽으로 판정한다
  const allOn = filtered ? free.length > 0 && free.every(on) && !nv.restUnpicked : canPick > 0 && nv.ready.picked >= canPick && free.every(on);
  const someOn = free.some(on) || (!filtered && nv.ready.picked > 0);
  const lock = !canCommon || nv.block?.kind === 'open' || nv.refused;
  return (
    <>
      <div className="caption muted" id="st2-sum">
        신규 단어 {n3(c.newWord)} · 신규 용어 {n3(c.newTerm)} · 신규 도메인 {n3(c.newDomain)} · 변경 {n3(c.change)} · 폐기 {n3(c.retire)} · 행정표준코드 {n3(c.code)}
      </div>
      {c.warn ? (
        <IssueBand
          q={nv.warnRows.data}
          total={c.warn}
          cls="info"
          title={`충돌 검토 경고 ${n3(c.warn)}건`}
          lead=" — 고를 수 있지만 반영 전에 확인하세요(③ 같은 단어 조합 · ④ 폐기인데 사용 중 · ⑤ 도메인 변경 영향)"
          level="warn"
        />
      ) : null}
      {c.warn + c.block ? (
        <div className="flex u-mt-8">
          <span className="grow" />
          <button className="btn sm" id="cf-report" type="button" onClick={() => void nv.report()}>
            <Icon name="down" size={12} />
            충돌 검토 보고서(CSV)
          </button>
        </div>
      ) : null}
      {c.block ? (
        <IssueBand
          q={nv.blockRows.data}
          total={c.block}
          cls="warning"
          title={`기관 항목과 충돌 ${n3(c.block)}건 — DA 처리 목록`}
          caption="같은 이름의 기관 항목이 약어 · 도메인을 다르게 쓰거나(①), 같은 약어를 기관 항목이 이미 씁니다(②). 공통으로 올릴 수 없어 이번 신청에서 빠집니다 — DA가 기관 항목을 사용 중지 · 이름 변경으로 먼저 정리한 뒤 다음 신청에 담으세요."
          level="block"
        />
      ) : null}
      <div className="tbar">
        <span className="flex u-gap-8" id="f-g" role="group" aria-label="구분">
          <Chip on={!nv.fG} onClick={() => nv.setFilter('', nv.fK)}>
            전체 구분
          </Chip>
          {COMMON_CHANGES.map((g) => (
            <Chip key={g} on={nv.fG === g} onClick={() => nv.setFilter(g, nv.fK)}>
              {COMMON_CHANGE_NAME[g]} <span className="n">{n3(c[g])}</span>
            </Chip>
          ))}
        </span>
        <span className="flex u-gap-8" id="f-k" role="group" aria-label="종류">
          {KINDS.map(([k, t]) => (
            <Chip key={k} on={nv.fK === k} onClick={() => nv.setFilter(nv.fG, k)}>
              {t}
            </Chip>
          ))}
        </span>
        <span className="grow" />
        <span className="caption muted" id="nv-picked">
          고른 항목 <b>{n3(nv.ready.picked)}</b> / {n3(canPick)}
        </span>
      </div>
      <div className="scroll u-p-0">
        <table className="tbl diff-tbl" aria-busy={nv.rows.isFetching || undefined}>
          <thead>
            <tr>
              <th className="ck">
                <AllBox
                  checked={allOn}
                  some={!allOn && someOn}
                  disabled={lock || !free.length}
                  onChange={(v) => nv.pick({ picked: v, all: { ...(nv.fG ? { change: nv.fG } : {}), ...(nv.fK ? { kind: nv.fK } : {}) } }, free.map((r) => r.key))}
                />
              </th>
              <th>구분</th>
              <th>종류</th>
              <th>이름</th>
              <th>지금</th>
              <th>새 판</th>
              <th>영향</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <Row key={r.key} r={r} on={on(r)} lock={lock} onPick={(v) => nv.pick({ picked: v, keys: [r.key] }, [r.key])} />
            ))}
            {!items.length ? (
              <tr className="er none">
                <td colSpan={7} className="caption muted u-tc u-p-16">
                  {nv.rows.isError ? (
                    <>
                      {failText(nv.rows.error)}{' '}
                      <button className="btn sm ghost" type="button" onClick={() => void nv.rows.refetch()}>
                        다시 시도
                      </button>
                    </>
                  ) : !nv.rows.data ? (
                    '불러오는 중'
                  ) : filtered ? (
                    <>
                      <span className="et">필터에 맞는 차이가 없습니다</span>
                      <button className="btn sm ghost" type="button" onClick={() => nv.setFilter('', '')}>
                        모두 지우기
                      </button>
                    </>
                  ) : (
                    '지금 판과 다른 항목이 없습니다'
                  )}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <Pager page={nv.page} setPage={nv.setPage} data={nv.rows.data} stale={nv.rows.isPlaceholderData} size={ROWS_PAGE} />
      {items.some((r) => r.change === 'retire' && r.uses > 0) ? <div className="caption muted u-mt-8">폐기 항목은 지우지 않고 사용 중지로 바꿉니다. 모델에서 쓰는 곳은 그대로 두고 다음 표준 맞추기에서 다시 검토합니다.</div> : null}
    </>
  );
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={on ? 'chip on' : 'chip'} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

/** 앞뒤 쪽 — page = 지나온 쪽의 cursor. 쪽이 하나면 그리지 않는다 */
export function Pager<T>({ page, setPage, data, stale, size }: { page: ReadonlyArray<string | null>; setPage: (p: Array<string | null>) => void; data: Page<T> | undefined; stale: boolean; size: number }) {
  if (!data || (page.length === 1 && !data.nextCursor)) return null;
  const from = (page.length - 1) * size;
  return (
    <div className="flex u-gap-8 u-mt-8" role="group" aria-label="쪽 넘기기">
      <span className="caption muted" role="status">
        {data.items.length ? `${n3(from + 1)} ~ ${n3(from + data.items.length)}번째` : ''}
      </span>
      <span className="grow" />
      <button type="button" className="btn sm" disabled={page.length === 1 || stale} onClick={() => setPage(page.slice(0, -1))}>
        이전 쪽
      </button>
      <button type="button" className="btn sm" disabled={!data.nextCursor || stale} onClick={() => setPage([...page, data.nextCursor])}>
        다음 쪽
      </button>
    </div>
  );
}

function AllBox(p: { checked: boolean; some: boolean; disabled: boolean; onChange: (v: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = p.some;
  });
  return <input ref={ref} type="checkbox" id="ck-all" aria-label="보이는 항목 모두 고르기" title="걸러 보이는 항목 모두(다른 쪽 포함)" checked={p.checked} disabled={p.disabled} onChange={(e) => p.onChange(e.currentTarget.checked)} />;
}

export function Lines({ xs }: { xs: readonly string[] }) {
  return (
    <>
      {xs.map((t, i) => (
        <div key={i}>{t}</div>
      ))}
    </>
  );
}

function Row({ r, on, lock, onPick }: { r: CommonRow; on: boolean; lock: boolean; onPick: (v: boolean) => void }) {
  const v = rowView(r);
  const deny = commonPickDeny(r);
  const warn = marksOf(r.issues, 'warn');
  return (
    <tr className={deny ? 'cf' : undefined} data-key={r.key}>
      <td className="ck">
        <input type="checkbox" aria-label={`${r.name} 고르기`} checked={!deny && on} disabled={lock || !!deny} title={deny ?? undefined} onChange={(e) => onPick(e.currentTarget.checked)} />
      </td>
      <td>
        <span className={TAG[r.change]}>{COMMON_CHANGE_NAME[r.change]}</span>
      </td>
      <td>{COMMON_KIND_NAME[r.kind]}</td>
      <td className="wrapc">
        <b>{r.name}</b>
        {r.itemId ? <span className="caption muted mono"> {r.itemId}</span> : null}
        {r.supplement ? (
          <>
            {' '}
            <span className="badge b-info">원본 보완</span>
          </>
        ) : null}
        {v.why ? <div className="caption muted">{v.why}</div> : null}
      </td>
      <td className="chgc muted">
        <Lines xs={v.now} />
      </td>
      <td className="chgc">
        <Lines xs={v.next} />
      </td>
      <td>
        {deny ? <span className="badge b-warning">기관 충돌 {marksOf(r.issues, 'block')}</span> : null}
        {warn ? (
          <>
            {' '}
            <span
              className="badge b-info"
              title={r.issues
                .filter((i) => i.level === 'warn')
                .map(commonIssueText)
                .join(' / ')}
            >
              확인 {warn}
            </span>
          </>
        ) : null}
        {r.uses ? (
          <span className="caption" title={r.usesPartial ? '볼 수 있는 모델에서만 센 수입니다' : undefined}>
            {' '}
            모델 {n3(r.uses)}곳{r.usesPartial ? ' 이상' : ''}
          </span>
        ) : null}
        {!r.issues.length && !r.uses ? <span className="faint">—</span> : null}
      </td>
    </tr>
  );
}

/** 충돌 · 경고 안내 — 앞 100행, 나머지는 보고서(CSV)로 */
function IssueBand(p: { q: Page<CommonRow> | undefined; total: number; cls: 'info' | 'warning'; title: string; lead?: string; caption?: string; level: 'block' | 'warn' }) {
  const rows = p.q?.items ?? [];
  return (
    <div className={`banner ${p.cls} u-mt-12`}>
      <Icon name={p.cls === 'info' ? 'info' : 'warn'} />
      <div className="grow">
        <b>{p.title}</b>
        {p.lead}
        {p.caption ? <div className="caption">{p.caption}</div> : null}
        <ul className="cflist">
          {rows.flatMap((r) =>
            r.issues
              .filter((i) => i.level === p.level)
              .map((i) => {
                const org = i.items[0];
                return (
                  <li key={`${r.key}-${i.code}`}>
                    <b>{r.name}</b>{' '}
                    <span className="caption muted">
                      {COMMON_ISSUES[i.code].mark} {COMMON_KIND_NAME[r.kind]}
                    </span>{' '}
                    —{' '}
                    {i.code === 'same_name' && org ? (
                      <>
                        기관 <span className="mono">{[org.abbr, org.domain].filter(Boolean).join(' · ')}</span> ({org.id}) ↔ 공통 새 판 <span className="mono">{itemText(r)}</span>
                      </>
                    ) : (
                      commonIssueText(i)
                    )}{' '}
                    {p.level === 'block' ? <Link to={`/dictionary?q=${encodeURIComponent(org?.name ?? r.name)}`}>사전에서 열기</Link> : null}
                  </li>
                );
              }),
          )}
        </ul>
        {p.total > ISSUE_ROWS ? <div className="caption muted">앞 {ISSUE_ROWS}건만 보입니다 — 나머지는 충돌 검토 보고서(CSV)에서 보세요</div> : null}
      </div>
    </div>
  );
}

/* ---------- 3. 신청하기 ---------- */
function Submit({ nv, me, canCommon, current }: { nv: NewEdition; me: Me; canCommon: boolean; current: CommonEdition | undefined }) {
  const b = nv.ready!;
  const lv = lineView(useDictCtx()?.linePreview);
  const lock = !canCommon || nv.block?.kind === 'open' || nv.refused;
  const roundBad = lock ? null : commonRoundProblem(nv.roundN, current?.round ?? 0);
  const why = nv.deny?.text ?? '';
  const line: Array<[string, string]> = [['올림', me.name], ['DA 승인', lv?.da ?? '신청 뒤 결재함에서 확인합니다'], ...(!lv || lv.final !== null ? [['최종 승인', lv?.final ?? '기관 결재 정책대로'] as [string, string]] : [])];
  return (
    <>
      <div className="field u-mt-8">
        <label htmlFor="nv-round">제정 차수 *</label>
        <input className="input mono nv-round" id="nv-round" type="number" min={(current?.round ?? 0) + 1} value={nv.round} disabled={lock} aria-invalid={!!roundBad} aria-describedby="nv-round-h" onChange={(e) => nv.setRound(e.currentTarget.value)} />{' '}
        <span className="help" id="nv-round-h">
          {roundBad ? (
            <span className="u-danger">{roundBad}</span>
          ) : (
            `지금 ${current ? editionLabel(current) : '—'} — 반영되면 ‘${nv.roundN || '—'}차(${b.ver})’로 표기하고 지금 판은 적재 이력에 읽기 전용으로 보관합니다`
          )}
        </span>
      </div>
      <div className="field">
        <label htmlFor="nv-reason">신청 사유 *</label>
        <textarea className="input" id="nv-reason" rows={3} maxLength={COMMON_LIMITS.why} placeholder={`예: 행정안전부 공공데이터 공통표준 ${b.ver} 개정 반영`} disabled={lock} value={nv.why} onChange={(e) => nv.setWhy(e.currentTarget.value)} />
      </div>
      <div className="field">
        <span className="lb">결재선</span>
        <div className="line-pv">
          {line.map(([t, s], i) => (
            <span key={t}>
              {i ? <span className="faint">→ </span> : null}
              <span className="st">
                {t} <small>{s}</small>
              </span>
            </span>
          ))}
        </div>
        <span className="help">공통표준 신청도 일반 사전 신청과 같은 결재선을 탑니다. 최종 승인되면 공통 항목이 반영되고 현재 판이 {b.ver}로 바뀝니다.</span>
      </div>
      <div className="caption muted">담기는 항목 {n3(b.picked)}건</div>
      {nv.blocked ? (
        <div className="banner danger u-mt-8">
          <Icon name="warn" />
          <div className="grow">
            <b>검사에서 막힌 항목 {n3(nv.blocked.n)}건</b>
            <ul className="probs">
              {nv.blocked.items.map((t) => (
                <li className="blk" key={t}>
                  {t}
                </li>
              ))}
            </ul>
            {nv.blocked.n > nv.blocked.items.length ? <div className="caption">외 {n3(nv.blocked.n - nv.blocked.items.length)}건</div> : null}
          </div>
        </div>
      ) : null}
      {b.stale ? (
        <div className="banner warning u-mt-8">
          <Icon name="warn" />
          <div className="grow">비교한 뒤 사전이나 판이 바뀌었습니다 — [다시 고르기]로 원본을 다시 올려야 합니다.</div>
        </div>
      ) : null}
      <div className="u-flex u-gap-8 u-mt-12">
        <span className="grow" />
        {canCommon ? (
          <>
            {why ? (
              <span className="why" id="nv-why">
                {why}
              </span>
            ) : null}
            <button className={nv.deny ? 'btn primary dim' : 'btn primary'} id="b-submit" type="button" aria-disabled={!!nv.deny || nv.busy || undefined} aria-busy={nv.busy || undefined} aria-describedby={why ? 'nv-why' : undefined} title={why || undefined} onClick={() => void nv.submit()}>
              신청하기
            </button>
          </>
        ) : null}
      </div>
    </>
  );
}
