/**
 * 표준 맞추기 창 셋 — 비대상(목업 68 ~ 76줄) · 예외(77 ~ 79줄) · 적용(80 ~ 89줄 · drawApplyModal 417 ~ 431줄 · drawRev 402 ~ 416줄).
 * 적용 창의 숫자: 물리명 변경 · 남는 미준수 · 용어 수는 서버 미리보기 요약(summary), 처리별 행 수는 고른 행을 센 것(판정 없음).
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { STD_ALIGN_ACTION_LABEL, type StdAlignAction } from '@neodb/domain';
import { FormDialog } from '../system/FormDialog';
import { fieldConfirmed, isConfirmed, type FlowState } from './flow';
import { rowKey, type StdAlignPreview, type StdAlignRow } from './port';
import { isRequest } from './rules';

/** 서버가 건너뛴 까닭(change.skip — gone은 재검토 표) — TP2504-01 · BH-standardize-068 */
export const SKIP_TEXT: Record<string, string> = {
  no_term: '연결할 용어를 고르지 않았습니다 — 행에서 유효 용어를 고르세요',
  no_doc: '진행 중인 신청 문서를 찾지 못했습니다',
  no_why: '사유가 없습니다',
  not_allowed: '이 행에서 고를 수 없는 처리입니다',
};

const NEED_WHY = '사유를 입력해야 합니다';
const labelOf = (r: StdAlignRow) => (r.kind === 'entity' ? r.entityName : `${r.entityName}.${r.name}`);

function Badges({ rows }: { rows: readonly StdAlignRow[] }) {
  return (
    <div className="caption u-mb-8">
      {rows.map((r) => (
        <span key={rowKey(r)} className="badge">
          {labelOf(r)}
        </span>
      ))}
    </div>
  );
}

/** 예외로 유지(목업 77 ~ 79줄) */
export function ExDialog({ rows, onClose, onGo }: { rows: readonly StdAlignRow[]; onClose: () => void; onGo: (why: string) => void }) {
  const [why, setWhy] = useState('');
  const blank = !why.trim();
  return (
    <FormDialog
      id="mo-ex"
      title={`예외로 유지 (선택 ${rows.length}건)`}
      focusId="sx-why"
      backTo="#sd-ex"
      onClose={onClose}
      foot={
        <>
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" id="sx-go" aria-disabled={blank || undefined} aria-describedby={blank ? 'sx-need' : undefined} onClick={() => !blank && onGo(why.trim())}>
            예외 기록
          </button>
        </>
      }
    >
      <Badges rows={rows} />
      <div className="field">
        <label htmlFor="sx-why">
          사유 * <span className="faint">모델 확정 결재에서 DA가 검토합니다</span>
        </label>
        <textarea className="input" id="sx-why" rows={3} value={why} aria-invalid={blank || undefined} onChange={(e) => setWhy(e.target.value)} />
        {blank && (
          <div className="caption danger" id="sx-need">
            {NEED_WHY}
          </div>
        )}
      </div>
    </FormDialog>
  );
}

export const NA_KINDS = ['연계·이관용 임시 컬럼', '외부 시스템 소유 컬럼', '기타'] as const;

/**
 * 비대상으로 지정(목업 68 ~ 76줄) — 사유 = ‘<구분> · <사유>’. ‘같은 이름 패턴을 표준 제외 규칙에 추가 신청’(BH-standardize-035)은
 * 검수 기준 제안(rulePolicyPropose — dict.view)으로 보낸다. 제안 권한이 없으면 체크 상자를 흐리게 + 이유(ruleOff)
 */
export function NaDialog({ rows, ruleOff, onClose, onGo }: { rows: readonly StdAlignRow[]; ruleOff: string | null; onClose: () => void; onGo: (why: string, rule: boolean) => void }) {
  const [kind, setKind] = useState<string>(NA_KINDS[0]);
  const [why, setWhy] = useState('');
  const [rule, setRule] = useState(false);
  const blank = !why.trim();
  return (
    <FormDialog
      id="mo-na"
      title={`비대상으로 지정 (선택 ${rows.length}건)`}
      focusId="na-kind"
      backTo="#sd-more"
      onClose={onClose}
      foot={
        <>
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn primary" id="na-go" aria-disabled={blank || undefined} aria-describedby={blank ? 'na-need' : undefined} onClick={() => !blank && onGo(`${kind} · ${why.trim()}`, rule && !ruleOff)}>
            비대상 지정
          </button>
        </>
      }
    >
      <div className="caption muted u-mb-8">
        비대상은 표준 검사와 준수율 계산에서 빠집니다. <b>예외</b>(표준을 알지만 유지)와 달리 처음부터 표준화 대상이 아닌 항목에 씁니다.
      </div>
      <Badges rows={rows} />
      <div className="field">
        <label htmlFor="na-kind">구분</label>
        <select className="input" id="na-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          {NA_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="na-why">
          사유 * <span className="faint">모델 확정 결재에서 DA가 검토합니다</span>
        </label>
        <textarea className="input" id="na-why" rows={2} value={why} aria-invalid={blank || undefined} onChange={(e) => setWhy(e.target.value)} />
        {blank && (
          <div className="caption danger" id="na-need">
            {NEED_WHY}
          </div>
        )}
      </div>
      {ruleOff ? (
        <label className="flex caption" title={ruleOff}>
          <input type="checkbox" id="na-rule" disabled aria-describedby="na-rule-why" /> 같은 이름 패턴을 표준 제외 규칙에 추가 신청{' '}
          <span className="muted" id="na-rule-why">
            — {ruleOff}
          </span>
        </label>
      ) : (
        <label className="flex caption">
          <input type="checkbox" id="na-rule" checked={rule} onChange={(e) => setRule(e.target.checked)} /> 같은 이름 패턴을 <Link to="/rules">표준 제외 규칙</Link>에 추가 신청
        </label>
      )}
    </FormDialog>
  );
}

const FIELD_LABEL: Record<string, string> = { name: '이름', phys: '물리명', t: '타입', len: '길이', scale: '소수', domain: '도메인', term: '용어', s: '표준 상태', doc: '신청 문서', cand: '후보', why: '사유' };
const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

export interface ApplyPickView {
  row: StdAlignRow;
  action: StdAlignAction;
  why?: string;
}

export function ApplyDialog(p: {
  preview: StdAlignPreview;
  picks: readonly ApplyPickView[];
  flow: FlowState;
  rowsById: ReadonlyMap<string, StdAlignRow>;
  reqWhy: string;
  exWhy: string;
  busy: boolean;
  onReqWhy: (v: string) => void;
  onExWhy: (v: string) => void;
  onConfirm: (id: string, on: boolean) => void;
  onApply: () => void;
  onClose: () => void;
}) {
  const rev = [...p.flow.review.values()];
  const out = (id: string) => p.flow.review.has(id) && !isConfirmed(p.flow, id);
  // 서버가 건너뛴 행(미리보기마다 seedReview가 맞춘 flow.skips — TP2504-03) — 예외 사유는 이 창에서 받으므로(ap-exwhy) 사유 없음 건너뜀은 빼고 센다
  const skipOf = p.flow.skips;
  const skipped = p.picks.filter((x) => { const k = skipOf.get(rowKey(x.row)); return !!k && !(k === 'no_why' && x.action === 'keep_ex' && !x.why); });
  const live = p.picks.filter((x) => !out(rowKey(x.row)) && !skipped.includes(x));
  const n = (f: (x: ApplyPickView) => boolean) => live.filter(f).length;
  const apply = n((x) => x.action === 'apply_term' || x.action === 'relink');
  const req = n((x) => isRequest(x.action));
  const wait = n((x) => x.action === 'wait_term');
  const ex = n((x) => x.action === 'keep_ex');
  const na = n((x) => x.action === 'mark_na');
  const cand = n((x) => x.action === 'cand_register');
  const mod = apply + req + wait + ex + na;
  const kept = rev.filter((e) => out(rowKey(e))).length;
  const s = p.preview.summary;
  const exNeed = live.filter((x) => x.action === 'keep_ex' && !x.why);
  const needs = (req > 0 && !p.reqWhy.trim()) || (exNeed.length > 0 && !p.exWhy.trim());
  const R = (l: string, v: number) => (
    <tr>
      <td>{String.fromCharCode(0x3000)}{l}</td>
      <td className="num mono">{v}</td>
    </tr>
  );
  return (
    <FormDialog
      id="mo-apply"
      title="표준 맞추기 적용"
      focusId="ap-go"
      backTo="#sd-apply"
      wide
      onClose={p.onClose}
      foot={
        <>
          <button className="btn" onClick={p.onClose}>
            취소
          </button>
          <button
            className="btn primary"
            id="ap-go"
            aria-disabled={needs || p.busy || undefined}
            aria-describedby={needs ? 'ap-need' : undefined}
            data-busy={p.busy || undefined}
            onClick={() => !needs && !p.busy && p.onApply()}
          >
            {rev.length ? `적용 ${live.length}건` : '적용'}
          </button>
        </>
      }
    >
      <table className="tbl" id="ap-sum">
        <tbody>
          <tr className="grp">
            <td>
              <b>모델 변경 {mod}건</b>
            </td>
            <td className="num mono">
              <b>{mod}</b>
            </td>
          </tr>
          {R('용어 적용 (사전에 있는 용어로 이름·물리명·타입)', apply)}
          {R('신청할 용어로 이름 맞춤', req)}
          {R('결재 대기 중인 용어로 맞춤(신청 재사용)', wait)}
          {R('예외로 유지', ex)}
          {R('비대상 지정', na)}
          {R('└ 물리명 변경 (운영 DB 영향)', s.physChanges)}
          <tr className="grp">
            <td>
              <b>
                결재 신청 {s.dictRequests ? 1 : 0}건(용어 {s.dictRequests}) · 후보 등록 {cand}건
              </b>
            </td>
            <td className="num mono">
              <b>{(s.dictRequests ? 1 : 0) + cand}</b>
            </td>
          </tr>
          {R(`용어 신청 묶음 → 결재 문서 ${s.dictRequests ? 1 : 0}건`, s.dictRequests)}
          {R('후보 큐 등록 (속성은 미등록으로 남음)', cand)}
          <tr>
            <td>
              <b>적용 뒤 남는 미준수</b>
            </td>
            <td className="num mono">
              <b>{s.left}</b>
            </td>
          </tr>
          {kept > 0 && (
            <tr>
              <td>
                <b>재검토로 남김</b> <span className="caption muted">(그사이 바뀌어 빼 둔 대상)</span>
              </td>
              <td className="num mono">
                <b>{kept}</b>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {rev.length > 0 && (
        <div className="u-mt-12" id="ap-rev">
          <div className="banner warning" role="status">
            <div>
              <b>열어 둔 사이 바뀐 대상 {rev.length}건 — 재검토</b> · 미리보기 뒤에 다른 사람이 저장한 값이 있습니다. 덮어쓰지 않도록 <b>기본으로 빼 두었습니다</b> — 확인하고 체크한 것만 제안대로 적용합니다. 바뀌지 않은 대상은 그대로 적용됩니다.
            </div>
          </div>
          <table className="tbl u-mt-8">
            <thead>
              <tr>
                <th>
                  <span className="sr-only">그래도 적용</span>
                </th>
                <th>대상</th>
                <th>그사이 바뀐 값 (미리보기 → 지금)</th>
                <th>제안</th>
              </tr>
            </thead>
            <tbody>
              {rev.map((e) => {
                // F-1212 — 재검토 · 확인 · 고른 행은 rowKey(종류, 엔터티, 항목)로 잇는다(같은 속성 id의 다른 엔터티 행과 섞이지 않게)
                const id = rowKey(e);
                const r = p.rowsById.get(id);
                const g = e.why === 'gone';
                const on = !g && isConfirmed(p.flow, id);
                const fs = Object.entries(e.fields ?? {});
                // TP2504-05: 확인은 칸 단위 — 확인한 칸과 새로 바뀐 칸이 섞이면 칸마다 표시
                const mixed = !g && fs.some(([k]) => fieldConfirmed(p.flow, id, k)) && !on;
                const pk = p.picks.find((x) => rowKey(x.row) === id);
                const tgt = r ? labelOf(r) : e.itemId;
                return (
                  <tr key={id} className={on ? '' : 'row-mute'}>
                    <td>
                      <input type="checkbox" data-wc={e.itemId} checked={on} disabled={g} aria-describedby={g ? `wcg-${e.itemId}` : undefined} aria-label={`${tgt} 바뀐 값을 확인했고 제안대로 적용`} onChange={(ev) => p.onConfirm(id, ev.target.checked)} />
                    </td>
                    <td>{tgt}</td>
                    <td className="caption">
                      {g ? (
                        <span id={`wcg-${e.itemId}`}>지워졌습니다 — 적용할 수 없습니다</span>
                      ) : (
                        fs.map(([k, v]) => (
                          <div key={k} data-wf={k}>
                            {FIELD_LABEL[k] ?? k} <s>{show(v?.before)}</s> → <b>{show(v?.after)}</b>
                            {mixed && <span className="faint">{fieldConfirmed(p.flow, id, k) ? ' · 확인함' : ' · 새로 바뀜'}</span>}
                          </div>
                        ))
                      )}
                    </td>
                    <td className="caption">{pk ? [STD_ALIGN_ACTION_LABEL[pk.action], r?.proposal?.name, r?.proposal?.phys].filter(Boolean).join(' · ') : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="caption muted u-mt-4">
            재검토로 남김 <b>{kept}</b>건 · 남긴 대상은 [다시 분석]하면 지금 값으로 다시 판정됩니다
          </div>
        </div>
      )}
      {skipped.length > 0 && (
        <div className="banner warning u-mt-12" id="ap-skip" role="status">
          <div>
            <b>적용하지 않는 행 {skipped.length}건</b>
            {skipped.map((x) => (
              <div key={rowKey(x.row)} className="caption">
                {labelOf(x.row)} — {SKIP_TEXT[skipOf.get(rowKey(x.row))!] ?? skipOf.get(rowKey(x.row))}
              </div>
            ))}
          </div>
        </div>
      )}
      {s.physChanges > 0 && (
        <div className="banner warning u-mt-12" id="ap-phys">
          <div>
            <b>물리명 변경은 운영 DB에 영향</b>이 있습니다. 모델에는 바로 반영되고, 운영 DB는 다음 DDL 출력에서 <b>변경분(ALTER)</b>으로 바뀝니다.
          </div>
        </div>
      )}
      {req > 0 && (
        <div className="field u-mt-12" id="ap-reqf">
          <label htmlFor="ap-why">
            용어 신청 사유 * <span className="faint">신청 묶음이 새 결재 문서 1건으로 만들어집니다(번호는 제출할 때 부여)</span>
          </label>
          <textarea className="input" id="ap-why" rows={2} value={p.reqWhy} readOnly={p.busy} onChange={(e) => p.onReqWhy(e.target.value)} />
        </div>
      )}
      {exNeed.length > 0 && (
        <div className="field" id="ap-exf">
          <label htmlFor="ap-exwhy">
            ‘예외로 유지’ 행의 사유 * <span className="faint">{exNeed.map((x) => labelOf(x.row)).join(', ')}</span>
          </label>
          <textarea className="input" id="ap-exwhy" rows={2} value={p.exWhy} readOnly={p.busy} onChange={(e) => p.onExWhy(e.target.value)} />
        </div>
      )}
      {needs && (
        <div className="caption danger" id="ap-need">
          용어 신청 사유·예외 사유를 입력해야 합니다
        </div>
      )}
      <div className="caption muted" id="ap-undo">
        모델 변경은 적용 뒤 토스트의 [실행 취소]로 한 번에 되돌릴 수 있습니다. <b>용어 신청 문서와 후보 등록은 되돌려도 남습니다</b>(결재함에서 회수, 후보 큐에서 반려). 선택하지 않은 행은 그대로 남습니다.
      </div>
    </FormDialog>
  );
}
