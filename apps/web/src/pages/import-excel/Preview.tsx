/**
 * ③ 검사 · 미리보기 — 목업 import-excel.html 96 ~ 108줄 · preview 441 · drawExist 495 · drawW8 504 · drawRev 514 · drawPlan 524.
 * 모두 서버 응답(계획 · 문제 목록)을 그대로 그린다. 선택(빼고 가져오기 · 참조로 가져오기 · 되살리기)은 onChoices로 서버에 보내고 다시 받는다.
 */
import { Fragment, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { ImportChoices, ImportIssue, ModelImport, ModelImportPlan, PlanRelation, PlanTable } from '@neodb/api-client';
import { LOW_STD, countsOf, isStop, stdEstView, issueBadge, sortIssues, stateBadges, summaryCards, summaryLine, tableCheck, tableDups, skipBasisOf } from './importRules';
import { Link } from 'react-router';
import { Icon } from '../../shell/icons';

export type Tab = 'iss' | 'tbl' | 'rel' | 'plan';
export interface Pre {
  batch: ModelImport;
  plan: ModelImportPlan;
  issues: ImportIssue[];
}

type DraftTable = ModelImportPlan['draft']['tables'][number];
const low = (s: string) => s.toLowerCase();

/**
 * 다른 영역 부모를 쓸 수 없는 관계의 이유(목업 import-excel.html 372 par.ok · par.why → 475 · Z-06). 서버는 쓸 수 없는 부모(확정본 없음 ·
 * 확정본에 그 테이블 없음)를 parentEntityId null · take false로 보내고, 이유는 같은 행의 REF_OTHER_UNAVAILABLE 경고 params.why에 둔다(rules model-def-plan 266).
 * 쓸 수 있으면 null.
 */
export function otherUnusable(r: PlanRelation, draftOf: (p: string) => DraftTable | undefined, issues: ImportIssue[]): string | null {
  if (r.parentKind !== 'other' || r.parentEntityId !== null) return null;
  const col = draftOf(r.child)?.columns.find((c) => low(c.phys) === low(r.columns[0]?.col ?? ''));
  // 관계마다 자기 첫 컬럼 위치의 경고만 짝짓는다 — 위치를 모르면 다른 행 경고를 빌리지 않는다(F-760)
  const hit = col ? issues.find((x) => x.code === 'REF_OTHER_UNAVAILABLE' && x.sheet === col.at.sheet && x.row === col.at.row) : undefined;
  const why = hit?.params?.['why'];
  return typeof why === 'string' && why ? why : '참조할 수 있는 확정본이 없어 참조로 가져올 수 없습니다';
}

export function tabsOf(pre: Pre): Array<[Tab, string, number | null]> {
  const t: Array<[Tab, string, number | null]> = [
    ['iss', '문제', pre.issues.length],
    ['tbl', '테이블', pre.plan.plan.tables.length],
    ['rel', '관계', pre.plan.plan.relations.length],
  ];
  if (pre.plan.plan.target === 'existing_area') t.push(['plan', '추가 계획', null]);
  return t;
}

/** 고른 값(choices)을 서버 답 전에 화면에 먼저 — 빼고 가져오기 체크 · 참조로 가져오기 체크 · 되살리기 라디오가 누른 대로 보이게 */
export function optimistic(pre: Pre, choices: ImportChoices): Pre {
  const ref = new Set(choices.asReference.map(low));
  return {
    ...pre,
    batch: { ...pre.batch, choices },
    plan: {
      ...pre.plan,
      plan: {
        ...pre.plan.plan,
        relations: pre.plan.plan.relations.map((r) => (r.parentKind === 'other' && r.status === 'new' ? { ...r, take: r.parentEntityId !== null && ref.has(low(r.parentPhys)) } : r)),
        tables: pre.plan.plan.tables.map((t) => {
          const v = choices.revive[t.phys];
          return t.revive && v && (t.action === 'add' || t.action === 'revive') ? { ...t, action: v === 'revive' ? 'revive' : 'add', reviveChoice: v } : t;
        }),
      },
    },
  };
}

/** 상태 배지 줄 */
export function StateBadges({ pre }: { pre: Pre }) {
  const c = countsOf(pre.plan, pre.issues);
  return (
    <span id="xi-state">
      {stateBadges(pre.plan.commitGate, c).map((b, i) => (
        <Fragment key={b.t}>
          {i ? ' ' : ''}
          <span className={`badge ${b.cls}`.trim()}>{b.t}</span>
        </Fragment>
      ))}
    </span>
  );
}

export function Preview(props: {
  pre: Pre;
  areaName: (id: string | null) => string;
  targetName: string;
  tab: Tab;
  setTab: (t: Tab, focus?: boolean) => void;
  onChoices: (c: ImportChoices, focusSel: string) => void;
  onRecheck: () => void;
  busy: boolean;
  /** [행 보기] 값(목업 464 ~ 465) — 원본을 읽지 못했거나 데이터 행이 아니면 null(버튼 없음) */
  rowView?: (sheet: string, row: number) => Array<[string, string]> | null;
}) {
  const { pre, tab, setTab } = props;
  const { plan } = pre.plan;
  const gate = pre.plan.commitGate;
  const stop = isStop(gate);
  const c = countsOf(pre.plan, pre.issues);
  const choices = pre.batch.choices;
  const drafts = new Map<string, DraftTable>(pre.plan.draft.tables.map((t) => [low(t.phys), t]));
  const draftOf = (phys: string) => drafts.get(low(phys));
  const tabs = tabsOf(pre);
  const others = plan.relations.filter((r) => r.parentKind === 'other' && r.status === 'new');

  const onKey = (e: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const ks = tabs.map((x) => x[0]);
    let i = ks.indexOf(tab);
    i = e.key === 'Home' ? 0 : e.key === 'End' ? ks.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + ks.length) % ks.length;
    setTab(ks[i]!, true);
    e.preventDefault();
  };
  const choose = (patch: Partial<ImportChoices>, focusSel: string) => props.onChoices({ ...choices, ...patch }, focusSel);

  return (
    <>
      <div className="xi-card xi-sum" id="xi-sum" aria-live="polite">
        {summaryCards(gate, c).map((k) => (
          <div key={k.k}>
            <div className="k">{k.k}</div>
            <div className={`v ${k.cls ?? ''}`.trim()}>
              {k.v}
              {k.sub ? <span className="caption"> ({k.sub})</span> : null}
            </div>
          </div>
        ))}
        {others.length ? (
          <>
            <div className="grow" />
            <button className="btn sm" id="xi-go-rel" type="button" onClick={() => setTab('rel', true)}>
              다른 영역 참조 {others.length} — 고르기
            </button>
          </>
        ) : null}
        <div className="caption xi-line">{summaryLine(gate, c)}</div>
      </div>
      <StdEst pre={pre} stop={stop} />
      <W8 pre={pre} busy={props.busy} onSkip={(v) => choose({ skipBlocked: v }, '#xi-skipbad')} />
      <Revive pre={pre} busy={props.busy} onPick={(phys, v, sel) => choose({ revive: { ...choices.revive, [phys]: v } }, sel)} />
      <Exist pre={pre} onRecheck={props.onRecheck} busy={props.busy} />
      <div className="tabs u-mt-16 u-mb-12 u-p-0" role="tablist" aria-label="미리보기" id="xi-tabs" onKeyDown={onKey}>
        {tabs.map(([k, l, n]) => (
          <button key={k} type="button" role="tab" id={`xt-${k}`} aria-controls={`xp-${k}`} aria-selected={k === tab} tabIndex={k === tab ? 0 : -1} className={k === tab ? 'on' : ''} onClick={() => setTab(k)}>
            {l}
            {n !== null ? (
              <>
                {' '}
                <span className="n">{n}</span>
              </>
            ) : null}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="xp-iss" aria-labelledby="xt-iss" hidden={tab !== 'iss'}>
        <table className="tbl xi-tbl">
          <thead>
            <tr>
              <th>구분</th>
              <th>시트</th>
              <th className="num">행</th>
              <th>열</th>
              <th>내용</th>
              <th>
                <span className="sr-only">행 값</span>
              </th>
            </tr>
          </thead>
          <tbody id="xi-iss">
            {pre.issues.length ? (
              sortIssues(pre.issues).map((x, i) => {
                const b = issueBadge(x.lv, stop);
                return (
                  <IssueRow key={`${x.n}-${x.lv}-${x.row}-${x.code}`} i={i} sheet={x.sheet} row={x.row} rv={props.rowView?.(x.sheet, x.row) ?? null}>
                    <td>
                      <span className={`badge ${b.cls}`.trim()}>{b.t}</span>
                    </td>
                    <td>{x.sheet}</td>
                    <td className="num mono">{x.row || '—'}</td>
                    <td>{x.col}</td>
                    <td>{x.msg}</td>
                  </IssueRow>
                );
              })
            ) : (
              <tr>
                <td colSpan={6} className="caption muted u-tc u-p-24">
                  문제가 없습니다
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div role="tabpanel" id="xp-tbl" aria-labelledby="xt-tbl" hidden={tab !== 'tbl'}>
        <TableTab pre={pre} stop={stop} draftOf={draftOf} areaName={props.areaName} />
      </div>
      <div role="tabpanel" id="xp-rel" aria-labelledby="xt-rel" hidden={tab !== 'rel'}>
        <div className="caption muted u-mb-8">참조 테이블 · 참조 컬럼으로 만들 관계입니다. 유형 · 선택성은 컬럼의 PK · 필수 값에서 정하고, 관계명은 가져온 뒤 ERD 관계 패널에서 입력합니다.</div>
        <RelTab pre={pre} draftOf={draftOf} areaName={props.areaName} busy={props.busy} onTake={(r, v, sel) => choose({ asReference: v ? [...new Set([...choices.asReference, r.parentPhys])] : choices.asReference.filter((x) => low(x) !== low(r.parentPhys)) }, sel)} />
        {plan.hiddenRelations ? <div className="caption muted u-mt-8">열람 권한 밖 업무 영역을 부모로 하는 관계 {plan.hiddenRelations}개는 보이지 않습니다</div> : null}
      </div>
      <div role="tabpanel" id="xp-plan" aria-labelledby="xt-plan" hidden={tab !== 'plan'}>
        <div id="xi-plan">{plan.target === 'existing_area' ? <PlanTab pre={pre} targetName={props.targetName} /> : null}</div>
      </div>
    </>
  );
}

/**
 * 문제 행 + 숨은 상세 행(목업 464 ~ 465 Z-10): [행 보기]를 누르면 그 엑셀 행의 채워진 칸을 ‘열 이름 값’으로 펼치고 버튼은 ‘접기’.
 * 버튼의 접근 가능한 이름 = ‘<시트> <행>행 값 보기’.
 */
// 목업 import-excel.html 29 · 30 .xi-rowv — 공용 CSS(styles/pages.css)가 이 작업 범위 밖이라 같은 값을 여기 둔다(보고 · followups)
const ROWV = { display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: 12, color: 'var(--fg-2)', padding: '4px 0 8px' } as const;
const ROWV_B = { color: 'var(--fg)', fontWeight: 500 } as const;
function IssueRow({ i, sheet, row, rv, children }: { i: number; sheet: string; row: number; rv: Array<[string, string]> | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = `xi-rowd-${i}`;
  return (
    <>
      <tr>
        {children}
        <td>
          {rv ? (
            <button className="btn sm ghost" type="button" data-rowv={i} aria-expanded={open} aria-controls={id} aria-label={`${sheet} ${row}행 값 보기`} onClick={() => setOpen((o) => !o)}>
              {open ? '접기' : '행 보기'}
            </button>
          ) : null}
        </td>
      </tr>
      {rv ? (
        <tr hidden={!open} data-rowd={i} id={id}>
          <td />
          <td colSpan={5}>
            <div className="xi-rowv" style={ROWV}>
              {rv.map(([k, v]) => (
                <span key={k}>
                  {k} <b style={ROWV_B}>{v}</b>
                </span>
              ))}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

/** B-1 사전 기준 표준 예상(BH-import-excel-090 — 목업 import-excel.html 99 #xi-std · 486 ~ 493 drawStd). 값은 서버 계획 summary.stdEst 그대로 */
function StdEst({ pre, stop }: { pre: Pre; stop: boolean }) {
  const v = stdEstView(pre.plan.plan.summary.stdEst, stop);
  if (!v) return <div className="banner u-mt-12" id="xi-std" hidden />;
  if (v.kind === 'stop')
    return (
      <div className="banner u-mt-12" id="xi-std">
        <Icon name="info" size={16} />
        <div className="grow">
          사전 기준 표준 예상 — <b>막힘(가져올 컬럼 0개)</b>. 막는 오류를 고친 뒤 다시 올리면 계산합니다
        </div>
      </div>
    );
  return (
    <div className={`banner u-mt-12${v.low ? ' warning' : ''}`} id="xi-std">
      <Icon name={v.low ? 'warn' : 'info'} size={16} />
      <div className="grow">
        사전 기준 <b>표준 예상 {v.rate}%</b>(가져올 컬럼 {v.cols}개 중 {v.term}개가 사전 용어) · <b>사전에 없는 용어(단어는 있음) {v.comb}개</b> · <b>미등록 단어 {v.unreg}개</b>
        {v.unreg ? `(${v.words}${v.more ? ' …' : ''})` : ''} — 가져온 뒤 표준 맞추기 → 용어 자동분석
        {v.pend ? <div className="caption u-mt-4">결재 중인 단어 · 용어 추가 신청 {v.pend}건 — 승인 뒤 표준이 늘어납니다</div> : null}
        {v.low ? (
          <div className="u-mt-4">
            예상 표준률이 {LOW_STD}% 미만입니다 — <b>사전을 먼저 채우면 표준 맞추기에서 더 많이 해결됩니다.</b>
          </div>
        ) : null}
      </div>
      {v.low ? (
        <Link className="btn sm" to="/excel-import">
          사전 엑셀 일괄
        </Link>
      ) : null}
    </div>
  );
}

/** W-8(26 §8-3) — 새 영역에 막힌 테이블: 이유 목록 + [막힌 테이블만 빼고 가져오기] */
function W8({ pre, busy, onSkip }: { pre: Pre; busy: boolean; onSkip: (v: boolean) => void }) {
  const s = pre.plan.plan.summary;
  const show = pre.plan.plan.target === 'new_area' && s.blocking === 0 && (s.excluded > 0 || s.errors > 0);
  if (!show) return <div className="banner warning u-mt-12" id="xi-w8" hidden />;
  const bad = pre.plan.plan.tables.filter((t) => t.action === 'exclude');
  const okN = pre.plan.plan.tables.filter((t) => t.action === 'add' || t.action === 'revive').length;
  const why = (t: PlanTable) => [...new Set(pre.issues.filter((x) => (x.lv === 'err' || x.lv === 'excluded') && x.tablePhys !== null && low(x.tablePhys) === low(t.phys)).map((x) => x.msg))];
  const loose = pre.issues.filter((x) => (x.lv === 'err' || x.lv === 'excluded') && !x.whole && !x.tablePhys).length;
  return (
    <div className="banner warning u-mt-12" id="xi-w8">
      <div className="grow">
        <b>막는 오류가 있는 테이블 {bad.length}개</b> — 고친 파일을 다시 올리거나, 그 테이블만 빼고 나머지 {okN}개를 먼저 가져올 수 있습니다. 뺀 테이블은 완료 화면 · 가져오기 이력에 남고, 고친 파일을 이 영역에 다시 올리면 남은 것만 더합니다.
        <ul className="caption xi-ul u-mt-8 u-mb-0">
          {bad.map((t) => (
            <li key={t.phys}>
              <span className="mono">{t.phys}</span> — {why(t).join(' · ') || '오류'}
            </li>
          ))}
          {loose ? <li>테이블에 붙지 않는 행 {loose}개(테이블 물리명 빈칸 등)도 빠집니다</li> : null}
        </ul>
        <label className="flex caption u-mt-8">
          <input type="checkbox" id="xi-skipbad" checked={pre.batch.choices.skipBlocked} disabled={busy || !okN} aria-describedby={okN ? undefined : 'xi-skipbad-why'} onChange={(e) => onSkip(e.target.checked)} /> <b>막힌 테이블만 빼고 가져오기</b>
        </label>
        {okN ? null : (
          <div className="caption u-danger" id="xi-skipbad-why">
            가져올 수 있는 테이블이 없습니다 — 고친 파일을 올리세요
          </div>
        )}
      </div>
    </div>
  );
}

/** W-3(26 §8-2) — 지운 테이블 · 확정본에만 있는 테이블: 되살리기(기본) / 새로 추가 */
function Revive({ pre, busy, onPick }: { pre: Pre; busy: boolean; onPick: (phys: string, v: 'revive' | 'new', sel: string) => void }) {
  const ts = pre.plan.plan.tables.filter((t) => t.revive && (t.action === 'revive' || t.action === 'add'));
  if (!ts.length) return <div className="banner u-mt-12" id="xi-rev" hidden />;
  return (
    <div className="banner u-mt-12" id="xi-rev">
      <div className="grow">
        <b>지운 테이블은 원래 엔터티로 되살립니다</b> — 같은 엔터티 id로 되살려 파일 값으로 채우므로 관계 · DDL이 이어집니다(ALTER). 속성은 물리명으로 짝지어 원래 id를 쓰고, 파일에 없는 옛 속성은 지운 상태로 남습니다.
        {ts.map((t, i) => {
          const rev = t.action === 'revive';
          const src = t.revive!.source === 'deleted' ? '지운 테이블' : `v${t.revive!.ver ?? ''} 확정본에 있음(작업본에서 빠짐)`;
          return (
            <fieldset className="xi-rv" key={t.phys}>
              <legend>
                <span className="mono">{t.phys}</span> — {src}
              </legend>
              <label className="flex caption">
                <input type="radio" name={`xi-rv-${i}`} value="revive" checked={rev} disabled={busy} onChange={() => onPick(t.phys, 'revive', `[name="xi-rv-${i}"][value="revive"]`)} /> 원래 엔터티로 되살려 파일 값으로 채우기 <span className="badge b-info">권장</span>
              </label>
              <label className="flex caption">
                <input type="radio" name={`xi-rv-${i}`} value="new" checked={!rev} disabled={busy} aria-describedby={`xi-rv-w-${i}`} onChange={() => onPick(t.phys, 'new', `[name="xi-rv-${i}"][value="new"]`)} /> 새로 추가(새 id)
              </label>
              <div className={`caption ${rev ? 'muted' : 'u-danger'}`} id={`xi-rv-w-${i}`}>
                {rev ? (
                  '새로 추가하면 운영 DB에는 DROP/CREATE로 나갈 수 있습니다'
                ) : (
                  <>
                    <b>주의</b> — 운영 DB에는 DROP/CREATE로 나갈 수 있습니다(데이터 이관이 필요할 수 있음). 지운 엔터티는 지운 항목에 그대로 남습니다
                  </>
                )}
              </div>
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}

/** M-4 · W-3 — 이미 있는 테이블은 건너뜀 + [모델에서 … 열기] · [다시 검사] */
function Exist({ pre, onRecheck, busy }: { pre: Pre; onRecheck: () => void; busy: boolean }) {
  const ts = pre.plan.plan.tables.filter((t) => t.action === 'skip');
  if (!ts.length) return <div className="banner u-mt-12" id="xi-exist" hidden />;
  const dn = ts.filter((t) => t.fileDiff && t.fileDiff.items.length).length;
  const hid = ts.filter((t) => !t.matches.length && t.hiddenMatches > 0);
  const links = ts.flatMap((t) => (t.matches[0] ? [{ phys: t.phys, m: t.matches[0] }] : []));
  return (
    <div className="banner u-mt-12" id="xi-exist">
      <div className="grow" id="xi-exist-t">
        <b>이미 있는 테이블 {ts.length}개는 건너뜁니다</b> — 기존 테이블 · 컬럼 · 관계는 바꾸지 않습니다.{dn ? ` 그중 ${dn}개는 파일과 다른 점이 있습니다(테이블 탭에서 펼쳐 보기).` : ''} 바꾸려면 모델에서 고치세요.
        {hid.length ? ` ${hid.map((t) => t.phys).join(' · ')} — 열람 권한 밖의 업무 영역에 있습니다(이름은 보이지 않습니다). 그 영역 담당자에게 확인하세요.` : ''}
        <div className="flex u-gap-8 u-mt-8 u-wrap">
          {links.map(({ phys, m }) => (
            <a key={phys} className="btn sm" href={`/model?area=${encodeURIComponent(m.areaId)}&focus=${encodeURIComponent(m.entityId)}`} target="_blank" rel="noopener">
              모델에서 {phys} 열기<span className="sr-only"> (새 탭)</span>
            </a>
          ))}
          <button className="btn sm" id="xi-recheck" type="button" disabled={busy} onClick={onRecheck}>
            다시 검사
          </button>
        </div>
      </div>
    </div>
  );
}

function TableTab({ pre, stop, draftOf, areaName }: { pre: Pre; stop: boolean; draftOf: (p: string) => DraftTable | undefined; areaName: (id: string | null) => string }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const ts = pre.plan.plan.tables;
  return (
    <table className="tbl xi-tbl">
      <thead>
        <tr>
          <th>테이블 물리명</th>
          <th>논리명</th>
          <th className="num">컬럼</th>
          <th>PK</th>
          <th className="num">참조</th>
          <th>점검</th>
        </tr>
      </thead>
      <tbody id="xi-tbl">
        {ts.length ? (
          ts.map((t, i) => {
            const d = draftOf(t.phys);
            const pk = (d?.columns ?? []).filter((x) => x.pk).map((x) => x.phys);
            const ri = pre.plan.plan.relations.filter((r) => low(r.child) === low(t.phys)).length;
            const dups = t.action === 'exclude' ? tableDups(t, pre.issues) : [];
            const basis = t.action === 'skip' ? skipBasisOf(t, pre.issues) : [];
            const diff = t.fileDiff?.items ?? [];
            const link = pre.plan.plan.relations.some((r) => low(r.child) === low(t.phys) && r.parentKind === 'target' && r.status === 'new');
            const chk = tableCheck(t, stop, pk.length > 0, dups, link && (t.action === 'add' || t.action === 'revive'));
            const id = `xi-df-${i}`;
            return (
              <tr key={t.phys}>
                <td className="mono">{t.phys}</td>
                <td>{d?.logical ?? ''}</td>
                <td className="num">{d?.columns.length ?? 0}</td>
                <td className="mono caption">{pk.length ? pk.join(', ') : '—'}</td>
                <td className="num">{ri || '—'}</td>
                <td>
                  {chk ? <span className={`badge ${chk.cls}`.trim()}>{chk.t}</span> : null}
                  {dups.length ? (
                    <div className="caption muted u-mt-4">
                      {dups.map((m, k) => (
                        <span key={m}>
                          {k ? <br /> : null}
                          {m}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {t.action === 'skip' ? (
                    <>
                      {diff.length ? (
                        <>
                          {' '}
                          <button className="btn sm ghost" type="button" aria-expanded={!!open[id]} aria-controls={id} onClick={() => setOpen((o) => ({ ...o, [id]: !o[id] }))}>
                            파일과 다른 점 {diff.length}
                          </button>
                        </>
                      ) : (
                        <span className="caption muted"> 파일과 같음</span>
                      )}
                      <div className="caption muted u-mt-4">
                        {basis.length
                          ? basis.map((m, k) => (
                              <span key={m}>
                                {k ? <br /> : null}
                                {m}
                              </span>
                            ))
                          : null}
                        {basis.length ? null : t.matches.map((m) => `${areaName(m.areaId)} — ${m.samePhys ? '물리명 일치' : '논리명 일치'}${m.source === 'confirmed' ? ` · v${m.ver ?? ''} 확정본` : ''}`).join(' · ')}
                        {!basis.length && t.hiddenMatches ? `${t.matches.length ? ' · ' : ''}열람 권한 밖의 업무 영역 ${t.hiddenMatches}곳` : ''}
                      </div>
                      {diff.length ? (
                        <ul className="xi-diff" id={id} hidden={!open[id]}>
                          {diff.map((x) => (
                            <li key={x}>{x}</li>
                          ))}
                        </ul>
                      ) : null}
                    </>
                  ) : null}
                  {link && (t.action === 'add' || t.action === 'revive') ? (
                    <>
                      {chk ? ' ' : null}
                      <span className="badge b-info">기존 부모 참조(연결)</span>
                    </>
                  ) : null}
                </td>
              </tr>
            );
          })
        ) : (
          <tr>
            <td colSpan={6} className="caption muted u-tc u-p-24">
              읽은 테이블이 없습니다
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function RelTab({ pre, draftOf, areaName, busy, onTake }: { pre: Pre; draftOf: (p: string) => DraftTable | undefined; areaName: (id: string | null) => string; busy: boolean; onTake: (r: PlanRelation, v: boolean, sel: string) => void }) {
  const rels = pre.plan.plan.relations;
  const tableOf = new Map(pre.plan.plan.tables.map((t) => [low(t.phys), t]));
  return (
    <table className="tbl xi-tbl">
      <thead>
        <tr>
          <th>부모</th>
          <th />
          <th>자식</th>
          <th>FK 컬럼</th>
          <th>유형</th>
          <th>선택성</th>
          <th>처리</th>
        </tr>
      </thead>
      <tbody id="xi-rel">
        {rels.length ? (
          rels.map((r, i) => {
            const child = draftOf(r.child);
            const parent = r.parentKind === 'file' ? draftOf(r.parentPhys) : undefined;
            const fk = r.columns.map((x) => child?.columns.find((c) => low(c.phys) === low(x.col)));
            const self = low(r.child) === low(r.parentPhys) && r.parentKind === 'file';
            const ident = !self && fk.length > 0 && fk.every((c) => c?.pk);
            const must = fk.length > 0 && fk.every((c) => c && (c.pk || c.required));
            const ct = tableOf.get(low(r.child));
            const pn = `${r.parentKind === 'other' ? `${areaName(r.parentAreaId)} › ` : ''}${parent?.logical ?? r.parentPhys}`;
            const no = otherUnusable(r, draftOf, pre.issues);
            const act =
              r.status === 'skip' ? (
                <span className="caption muted">{ct?.action === 'skip' ? '자식 테이블이 이미 있음' : '자식 테이블이 오류 · 중복으로 빠짐'} — 만들지 않음</span>
              ) : no !== null ? (
                <span className="caption u-danger">{no}</span>
              ) : r.parentKind === 'other' ? (
                <label className="flex caption">
                  <input type="checkbox" data-take={i} checked={r.take} disabled={busy} aria-label={`${pn} → ${child?.logical ?? r.child} 참조로 가져오기`} onChange={(e) => onTake(r, e.target.checked, `[data-take="${i}"]`)} /> 참조로 가져오기
                </label>
              ) : r.parentKind === 'target' ? (
                <span className="badge b-info">기존 부모 참조(연결)</span>
              ) : self ? (
                <span className="caption muted">재귀 · 역할명은 ERD에서</span>
              ) : (
                <span className="caption muted">새로 만듦</span>
              );
            return (
              <tr key={`${r.child}-${r.parentPhys}-${i}`}>
                <td>
                  {r.parentKind === 'other' ? <span className="caption muted">{areaName(r.parentAreaId)} › </span> : r.parentKind === 'target' ? <span className="caption muted">대상 영역 › </span> : null}
                  {parent ? (
                    <>
                      <b>{parent.logical}</b> <span className="mono caption">{r.parentPhys}</span>
                    </>
                  ) : (
                    <b className="mono">{r.parentPhys}</b>
                  )}
                </td>
                <td aria-hidden="true">→</td>
                <td>
                  <b>{child?.logical ?? r.child}</b> <span className="mono caption">{r.child}</span>
                </td>
                <td className="mono caption">{r.columns.map((x) => `${x.col}→${x.parentCol}`).join(', ')}</td>
                <td>{self ? '재귀' : ident ? '식별' : '비식별'}</td>
                <td>{must && !self ? '반드시 있다' : '없어도 된다'}</td>
                <td>{act}</td>
              </tr>
            );
          })
        ) : (
          <tr>
            <td colSpan={7} className="caption muted u-tc u-p-24">
              참조 테이블 · 참조 컬럼이 적힌 행이 없습니다 — 관계는 가져온 뒤 ERD에서 맺습니다
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function PlanTab({ pre, targetName }: { pre: Pre; targetName: string }) {
  const ts = pre.plan.plan.tables;
  const add = ts.filter((t) => t.action === 'add' || t.action === 'revive');
  const skip = ts.filter((t) => t.action === 'skip');
  const out = ts.filter((t) => t.action === 'exclude');
  const rN = pre.plan.plan.relations.filter((r) => r.status === 'new' && r.take);
  const link = rN.filter((r) => r.parentKind === 'target').length;
  const revN = add.filter((t) => t.action === 'revive').length;
  const newOfRev = add.filter((t) => t.revive && t.action === 'add').length;
  return (
    <div className="xi-card">
      <b>추가 계획 — {targetName}</b>
      <ul className="caption u-mt-8 u-mb-0 u-lh-22 xi-ul">
        <li>
          추가할 테이블 <b>{add.length}</b>
          {add.length ? ` (${add.map((t) => t.phys).join(', ')})` : ''}
        </li>
        {revN || newOfRev ? (
          <li>
            그중 원래 엔터티로 되살림 <b>{revN}</b>
            {newOfRev ? ` · 같은 이름을 새로 추가 ${newOfRev}(DROP/CREATE 주의)` : ''}
          </li>
        ) : null}
        <li>
          이미 있음 — 건너뜀 <b>{skip.length}</b>
          {skip.length ? ` (${skip.map((t) => `${t.phys}${t.fileDiff && t.fileDiff.items.length ? ` · 파일과 다른 점 ${t.fileDiff.items.length}` : ''}${!t.matches.length && t.hiddenMatches ? ' — 열람 권한 밖' : ''}`).join(', ')})` : ''}
        </li>
        {out.length ? (
          <li>
            오류 · 중복으로 빠짐 <b>{out.length}</b> ({out.map((t) => t.phys).join(', ')}) — 엑셀에서 고쳐 다시 올리면 추가됩니다
          </li>
        ) : null}
        <li>
          관계: 새로 <b>{rN.length}</b>
          {link ? `(그중 기존 부모 연결 ${link})` : ''} · 기존 테이블 · 컬럼 · 관계는 바꾸지 않습니다
        </li>
      </ul>
    </div>
  );
}
