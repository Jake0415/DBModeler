/**
 * 표준 맞추기 표(목업 standardize.html 51줄 머리 · 288줄 행) — 체크 · 상태 · 테이블 · 이름(현재/제안) · 물리명(현재 → 제안) · 도메인 · 처리 · 진단.
 * 조회 전용이면 체크 · 처리 칸을 숨긴다(BH-standardize-046 · 047 · 048). 글은 모두 React 글자(마크업 해석 없음 — BH-063).
 */
import { Link } from 'react-router';
import { STD_ALIGN_ACTION_LABEL, STD_JUDGE_LABEL, type StdAlignAction } from '@neodb/domain';
import { dxText, unregWord, type CandByWord } from './dx';
import type { StdAlignRow } from './port';
import { ST_LOOK, actionDim, firstAction, isTodo, type ChipKey } from './rules';
import './standardize.css';

export interface Recorded {
  st: 'ex' | 'na';
  why: string;
}

/** 한 칸 두 줄 — 윗줄 현재(바뀌면 취소선), 아랫줄 제안(굵게). 제안이 없거나 같으면 값만 */
function Two({ cur, next, note }: { cur: string; next?: string | null; note?: string }) {
  const none = (v?: string | null) => !v || v === '—';
  const top = none(cur) ? <span className="faint">—</span> : cur;
  if (none(next) || next === cur)
    return note ? (
      <span className="cv">
        <span>{top}</span>
        <span className="faint">{note}</span>
      </span>
    ) : (
      <>{top}</>
    );
  return (
    <span className="cv">
      {none(cur) ? (
        top
      ) : (
        <s>
          <span className="sr-only">현재 </span>
          {cur}
        </s>
      )}
      <b>
        <span className="sr-only">제안 </span>
        {next}
      </b>
    </span>
  );
}

export interface StdTableProps {
  rows: readonly StdAlignRow[];
  /** 영역 단어 후보의 상태(W-CAND 문구 ‘후보 {상태}’ — MD-42). 아직 못 읽었으면 없음 */
  cands?: CandByWord;
  chip: ChipKey;
  readOnly: boolean;
  canRequest: boolean;
  areaId: string;
  checked: ReadonlySet<string>;
  acts: ReadonlyMap<string, StdAlignAction>;
  recorded: ReadonlyMap<string, Recorded>;
  hl: ReadonlySet<string>;
  building: boolean;
  loading: boolean;
  /** 결재 중인 버전을 볼 수 없는 사용자 — 빈 줄 ‘결재 중인 버전이라 열람이 제한됩니다.’(목업 288줄 HIDDEN · BH-062) */
  hidden?: boolean;
  /** 모델로 가는 링크에 검토 모드(&audit=1&as=)를 잇는다(BH-051) */
  toModel?: (href: string) => string;
  visible: (r: StdAlignRow) => boolean;
  onCheck: (id: string, on: boolean) => void;
  onAct: (id: string, a: StdAlignAction) => void;
  onCheckAll: (on: boolean) => void;
  onClearFilter: () => void;
  /** 다른 용어로 연결 — 행마다 고른 용어 · 검색 후보(TP2504-01 · 목업 F4-05) */
  links: ReadonlyMap<string, { id: string; name: string }>;
  termOpts: ReadonlyArray<{ id: string; name: string; abbr: string; domainName: string | null }>;
  onTermQuery: (id: string, q: string) => void;
  onTermPick: (id: string, value: string) => void;
}

export function StdTable(p: StdTableProps) {
  const vis = p.rows.filter(p.visible);
  const can = (r: StdAlignRow) => !p.readOnly && !p.recorded.has(r.itemId) && !!firstAction(r, p.canRequest);
  const visCan = vis.filter(can);
  const on = visCan.filter((r) => p.checked.has(r.itemId)).length;
  const cols = p.readOnly ? 6 : 8;
  return (
    <>
    <datalist id="sd-terms">
      {p.termOpts.map((t) => (
        <option key={t.id} value={t.name}>
          {t.abbr} · {t.domainName ?? ''}
        </option>
      ))}
    </datalist>
    <table className="tbl">
      <thead>
        <tr>
          {!p.readOnly && (
            <th>
              <input
                type="checkbox"
                id="sd-all"
                aria-label="보이는 행 중 처리 가능한 행 모두 선택"
                disabled={!visCan.length}
                checked={!!visCan.length && on === visCan.length}
                ref={(el) => {
                  if (el) el.indeterminate = on > 0 && on < visCan.length;
                }}
                onChange={(e) => p.onCheckAll(e.target.checked)}
              />
            </th>
          )}
          <th>상태</th>
          <th>테이블</th>
          <th title="윗줄 현재 · 아랫줄 제안">이름</th>
          <th title="윗줄 현재 · 아랫줄 제안">물리명</th>
          <th>도메인</th>
          {!p.readOnly && <th>처리</th>}
          <th>진단</th>
        </tr>
      </thead>
      <tbody id="rows">
        {!vis.length && (
          <tr className="er first">
            <td colSpan={cols} className="caption muted" style={{ textAlign: 'center', padding: 40 }}>
              {p.hidden ? (
                '결재 중인 버전이라 열람이 제한됩니다.'
              ) : p.loading ? (
                '불러오는 중…'
              ) : p.building ? (
                '판정을 만드는 중입니다 — 잠시 뒤 자동으로 다시 읽습니다.'
              ) : p.rows.length ? (
                <>
                  필터에 맞는 항목이 없습니다{' '}
                  <button type="button" className="linkbtn" onClick={p.onClearFilter}>
                    모두 지우기
                  </button>
                </>
              ) : (
                '이 업무 영역에 분석할 속성이 없습니다.'
              )}
            </td>
          </tr>
        )}
        {vis.map((r) => {
          const rec = p.recorded.get(r.itemId);
          const st = rec ? rec.st : r.st;
          const look = ST_LOOK[st];
          const entRow = r.kind === 'entity';
          const label = `${r.entityName}.${r.name}`;
          const ok = can(r);
          const act = p.acts.get(r.itemId) ?? firstAction(r, p.canRequest);
          return (
            <tr key={r.itemId} className={[look.row, p.hl.has(r.itemId) ? 'thl' : ''].filter(Boolean).join(' ')} data-id={r.itemId} data-f={`${st}${isTodo({ st }) ? ' todo' : ''}`}>
              {!p.readOnly && (
                <td>
                  <input type="checkbox" aria-label={`${label} 선택`} disabled={!ok} checked={ok && p.checked.has(r.itemId)} onChange={(e) => p.onCheck(r.itemId, e.target.checked)} />
                </td>
              )}
              <td>
                <span className={`badge ${look.badge}`.trim()}>{STD_JUDGE_LABEL[st]}</span>
              </td>
              <td>
                {r.entityName}
                {entRow && <span className="muted"> · 테이블명</span>}
              </td>
              <td>
                <Two cur={r.name} next={r.proposal?.name ?? null} {...(unregWord(r) !== null ? { note: `‘${unregWord(r)}’ 미등록` } : {})} />
              </td>
              <td className="mono">
                <Two cur={r.phys} next={r.proposal?.phys ?? null} />
              </td>
              <td className="mono">{r.proposal?.domainId ?? ''}</td>
              {!p.readOnly && (
                <td>
                  <Proc r={r} rec={rec} act={act} canRequest={p.canRequest} areaId={p.areaId} label={label} toModel={p.toModel ?? ((h) => h)} onAct={(a) => p.onAct(r.itemId, a)} />
                  {act === 'relink' && !rec && (
                    <input
                      className="input sd-term u-mt-4"
                      role="combobox"
                      list="sd-terms"
                      placeholder="연결할 유효 용어"
                      aria-label={`${label} 연결할 용어`}
                      defaultValue={p.links.get(r.itemId)?.name ?? ''}
                      onChange={(e) => p.onTermQuery(r.itemId, e.target.value)}
                      onBlur={(e) => p.onTermPick(r.itemId, e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && p.onTermPick(r.itemId, e.currentTarget.value)}
                    />
                  )}
                </td>
              )}
              <td className="dx">
                <b>{r.code}</b> {dxText(r, p.cands)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
    </>
  );
}

/**
 * 처리 칸(목업 288줄) — 처리 방법(둘 이상이면 선택 상자) + 검수 기준 위반이면 ‘· 모델에서 이름 고치기’(BH-009), 진행 중 용어 신청 문서가 있으면
 * ‘· <문서 번호>’ 링크(approvals?doc= — BH-015). 문서는 서버가 준 행의 doc만 쓴다(결재함을 읽지 않음)
 */
function Proc({ r, rec, act, canRequest, areaId, label, toModel, onAct }: { r: StdAlignRow; rec?: Recorded; act: StdAlignAction | null; canRequest: boolean; areaId: string; label: string; toModel: (href: string) => string; onAct: (a: StdAlignAction) => void }) {
  if (rec) return <span className="caption">사유: {rec.why}</span>;
  const extra = (
    <>
      {r.st === 'rule' && (
        <>
          {' · '}
          <Link to={toModel(`/model?area=${encodeURIComponent(areaId)}&focus=${encodeURIComponent(r.entityId)}`)}>모델에서 이름 고치기</Link>
        </>
      )}
      {r.doc && (
        <>
          {' · '}
          <Link to={`/approvals?doc=${encodeURIComponent(r.doc)}`}>{r.doc}</Link>
        </>
      )}
    </>
  );
  if (r.actions.length > 1)
    return (
      <>
        <select className="input sd-proc" aria-label={`${label} 처리 방법`} value={act ?? ''} onChange={(e) => onAct(e.target.value as StdAlignAction)}>
          {r.actions.map((a) => {
            const dim = actionDim(a, canRequest);
            return (
              <option key={a} value={a} disabled={!!dim} title={dim ?? undefined}>
                {STD_ALIGN_ACTION_LABEL[a]}
                {dim ? ` — ${dim}` : ''}
              </option>
            );
          })}
        </select>
        {(r.st === 'rule' || r.doc) && <span className="caption">{extra}</span>}
      </>
    );
  if (r.actions.length === 1) {
    const a = r.actions[0]!;
    const dim = actionDim(a, canRequest);
    return (
      <span className="caption">
        {STD_ALIGN_ACTION_LABEL[a]}
        {dim && <span className="muted"> — {dim}</span>}
        {extra}
      </span>
    );
  }
  return r.doc ? <span className="caption">{extra}</span> : <span className="caption muted">변경 없음</span>;
}
