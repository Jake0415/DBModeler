/**
 * 결재함 모델 확정 문서 부품 — 머리 링크 줄(048) · 항목 탭(076 ~ 078 · 167) · 검사 결과 탭(086) · 완료 바닥 링크(097).
 * 계약에 없는 칸(신청 시점 준수율 · 미준수 · 예외 목록 · 검사 · 연결 용어 신청)은 문서에 있으면 그리고 없으면 ‘—’(D-042 ②).
 */
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { ApprovalDetail, ApprovalRecheckModelRow } from '@neodb/api-client';
import { useApi } from '../../../context';
import { Icon } from '../../../shell/icons';
import { getSnapshot } from '../../model-confirm/modelVersionsPort';
import { STEP_NAME, fmtAt, isLive, liveLinked } from '../apprRules';
import { STD_UNJUDGED, modelStdUnjudged } from '../checkPort';
import { diffLabel, doneLinks, exCount, modelHref, modelLinks } from './modelDocRules';
import type { ModelDocInfo } from './useModelDocInfo';

export function ModelLinkRow({ d, info, onDiff }: { d: ApprovalDetail; info: ModelDocInfo; onDiff: () => void }) {
  const L = modelLinks(d, info.ver);
  return (
    <div className="linkrow">
      <Link to={L[0]!.to}>
        <Icon name="ext" />
        {L[0]!.label}
      </Link>
      <button type="button" data-open="mo-diff" onClick={onDiff}>
        <Icon name="compare" />
        {diffLabel(info.base)}
      </button>
      {L.slice(1).map((x) => (
        <Link key={x.label} to={x.to}>
          <Icon name="table" />
          {x.label}
        </Link>
      ))}
    </div>
  );
}

/** 연결된 용어 신청 표(목업 linkedHtml 529줄 · BH-approvals-077) — 신청번호 · 단계는 볼 수 있는 문서만(서버 linkedReqs) */
function LinkedReqs({ d }: { d: ApprovalDetail }) {
  const L = d.linkedReqs ?? [];
  if (!L.length) return null;
  const live = liveLinked(d).n > 0;
  return (
    <>
      <div className="section-t">
        연결된 용어 신청 <span className="mono muted">{L.length}</span>
      </div>
      <table className="tbl" data-linked="">
        <thead>
          <tr>
            <th>속성</th>
            <th>용어 신청</th>
            <th>단계</th>
          </tr>
        </thead>
        <tbody>
          {L.map((x, i) => (
            <tr key={`${x.item}-${i}`}>
              <td>{x.item}</td>
              <td>
                {x.docId ? (
                  <Link className="mono" to={`/approvals?doc=${encodeURIComponent(x.docId)}`}>
                    {x.docId}
                  </Link>
                ) : (
                  <span className="faint">연결 없음</span>
                )}
              </td>
              <td>{x.step ? <span className={`badge ${x.step === 'done' ? 'b-success' : x.step === 'rejected' ? 'b-danger' : x.step === 'withdrawn' ? 'b-end' : ''}`}>{STEP_NAME[x.step]}</span> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {live && (
        <div className="caption u-mt-4">
          진행 중인 용어 신청이 있습니다.{' '}
          {d.step === 'da' && d.line.steps.includes('final') ? (
            <>
              DA 단계는 확인 표시 후 넘길 수 있지만, <b>최종 승인(확정)은 연결 신청이 모두 완료돼야</b> 합니다.
            </>
          ) : (
            <b>연결 신청이 모두 완료돼야 확정할 수 있습니다.</b>
          )}{' '}
          반려·회수된 신청이 있으면 승인할 수 없습니다.
        </div>
      )}
    </>
  );
}

/** 신청 뒤 사전에서 삭제된 용어를 쓰는 표준 속성(목업 goneBan 543 ~ 544줄 · BH-approvals-173) — 진행 중 문서만(서버가 진행 중일 때만 재검사를 싣는다) */
function GoneBand({ d }: { d: ApprovalDetail }) {
  const rows: ApprovalRecheckModelRow[] = isLive(d.step) && d.recheck && 'model' in d.recheck ? (d.recheck.model.rows ?? []) : [];
  const L = rows.filter((r) => r.code === 'attrGone').map((r) => [r.en, r.a].filter(Boolean).join('.'));
  if (!L.length) return null;
  return (
    <div className="banner warning u-mb-8" role="status" data-gone-std="">
      <Icon name="warn" />
      <div>
        <b>신청 뒤 삭제된 표준 {L.length}건</b> — {L.slice(0, 5).join(', ')}
        {L.length > 5 ? ` 외 ${L.length - 5}건` : ''}. 지금 기준으로 표준 연결 끊김(미준수)입니다 — 반려해 다시 맞추게 하거나, 승인하면 확정본에 그대로 남습니다.
      </div>
    </div>
  );
}

const dash = (v: number | undefined | null, suffix = '') => (v == null ? '—' : `${v}${suffix}`);

export function ModelItemsTab({ d, info }: { d: ApprovalDetail; info: ModelDocInfo }) {
  const ex = d;
  return (
    <>
      <GoneBand d={d} />
      <div className="mline">
        <span>
          <b>{dash(ex.rate, '%')}</b>준수율(신청 시점)
        </span>
        <span>
          <b>{dash(ex.bad)}</b>미준수
        </span>
        <span>
          <b>{ex.exList ? ex.exList.length : '—'}</b>예외
        </span>
        {(info.ver ?? d.ver ?? 1) > 1 ? (
          <span>
            <b>{info.changed == null ? '—' : info.changed || '없음'}</b>
            v{(info.ver ?? d.ver ?? 1) - 1} 대비 변경
          </span>
        ) : (
          // 첫 판(v1)은 없는 판 ‘v0’ 대신(목업 518 · F-677)
          <span>
            <b>첫 판</b>비교할 직전 판 없음
          </span>
        )}
      </div>
      <LinkedReqs d={d} />
      <div className="caption muted" style={{ margin: '6px 0 8px' }}>
        승인은 제출 사본({fmtAt(info.at ?? d.createdAt)})으로 판정합니다.{' '}
        {info.legacy ? '제출 사본 없음(이전 판)' : <Link to={modelHref(d)}>제출 사본 보기</Link>}
        {info.hash && (
          <span hidden>
            내용 해시{' '}
            <span className="mono" data-hash="">
              {info.hash}
            </span>
          </span>
        )}
      </div>
      {isLive(d.step) && (
        <div className="caption muted u-mb-8">
          <Icon name="info" size={12} /> 결재 중에는 이 업무 영역의 편집 · 가져오기 취소 · 작업본 되돌리기가 막힙니다. 회수 · 반려되면 다시 할 수 있습니다.
        </div>
      )}
      <div className="section-t">
        표준 예외 목록 <span className="badge b-violet">예외 {ex.exList ? ex.exList.length : '—'}</span>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>위치</th>
            <th>항목</th>
            <th>사유</th>
          </tr>
        </thead>
        <tbody>
          {ex.exList?.length ? (
            ex.exList.map((x) => (
              <tr key={`${x.at}-${x.item}`}>
                <td>{x.at}</td>
                <td className="mono">{x.item}</td>
                <td className="wrap">{x.why}</td>
              </tr>
            ))
          ) : (
            <tr className="er">
              <td colSpan={3} className="caption muted">
                {ex.exList ? '예외 없음' : '—'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

/** 목업 approvals.html 547줄 MC_GRP — 묶음별 ‘막음’ 행 */
const MC_GRP = [
  ['struct', '구조'],
  ['std', '표준'],
  ['name', '정의'],
  ['sync', '논리 · 물리 동기화'],
] as const;
const Tag = ({ k, t }: { k: 'ok' | 'warn' | 'err'; t: string }) => (
  <span className={`badge ${k === 'ok' ? 'b-success' : k === 'warn' ? 'b-warning' : 'b-danger'}`}>{t}</span>
);

/** 제출 사본의 표준 예외 속성 수(목업 467 ‘표준 예외 (사유 기록)’ 지금 열) — 사본을 못 읽으면 null(‘—’) */
function useSnapExCount(d: ApprovalDetail, info: ModelDocInfo | null): number | null {
  const api = useApi();
  const on = !!d.area && !!info?.ver && !info.legacy && !info.gone;
  const q = useQuery({
    queryKey: ['snap-ex', d.area, info?.ver ?? null, info?.hash ?? null],
    queryFn: async () => {
      const r = await getSnapshot(api, d.area ?? '', info!.ver!, { hash: info!.hash });
      return r.ok ? exCount(r.data.body) : null;
    },
    enabled: on,
    retry: false,
    staleTime: Infinity,
  });
  return on ? (q.data ?? null) : null;
}

/**
 * 검사 결과 탭(목업 approvals.html 462 ~ 468 · BH-approvals-086) — 신청 시점(문서 check, 없으면 기존 미준수 집계 bad) · 제출 모델 재검사(서버 조회 재검사 recheck — 오늘 검수 기준).
 * 재검사가 없으면 승인 때 서버가 다시 검사한다는 안내. 표준 예외 행 = 신청 시점 exList 수 · 제출 사본의 s=ex 속성 수(TP3023-01)
 */
export function ModelChecksTab({ d, info = null }: { d: ApprovalDetail; info?: ModelDocInfo | null }) {
  const ck = d.check;
  const re = d.recheck && 'model' in d.recheck ? d.recheck : null;
  const unjudged = modelStdUnjudged(d);
  const atV = ck?.rulesVer ?? null;
  const curV = re?.rulesVer ?? null;
  // 신청 시점 막음 — 문서 check, 없으면 기존 미준수 집계(목업 466 atB = ck.block ?? snap.bad)
  const atB = ck ? ck.block : (d.bad ?? null);
  const exNow = useSnapExCount(d, info);
  // 반려 · 회수된 연결 용어 신청(목업 reqEnded — ‘엔터티.속성(문서 단계)’)
  const ended = (d.linkedReqs ?? []).filter((x) => x.docId && (x.step === 'rejected' || x.step === 'withdrawn')).map((x) => `${x.item}(${x.docId} ${STEP_NAME[x.step!]})`);
  return (
    <div data-pane-model="check">
      <GoneBand d={d} />
      <div className="caption muted u-mb-8">
        검수 기준: 신청 시점 {atV ? `v${atV}` : '기록 없음'}
        {curV ? ` · 현재 v${curV}` : ''}
        {atV && curV && atV !== curV ? (
          <>
            . <b className="u-warning">신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다</b>
          </>
        ) : null}
        {ck ? '' : ' · 신청 시점 모델 검증 기록이 없어 기존 미준수 집계로 보입니다'}
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>검사</th>
            <th>신청 시점{atV ? ` (v${atV})` : ''}</th>
            <th>제출 모델 재검사{re ? ` (현재 v${re.rulesVer})` : ''}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>모델 검증 막음</td>
            <td>{atB != null ? `${atB}건` : '—'}</td>
            {re ? (
              <td>{re.model.block ? <Tag k="err" t={`${re.model.block}건`} /> : unjudged ? <Tag k="err" t={STD_UNJUDGED} /> : <Tag k="ok" t="통과" />}</td>
            ) : (
              <td rowSpan={2} className="caption muted">
                검증 규칙 준비 중 — 승인 때 서버가 제출 사본을 다시 검사합니다
              </td>
            )}
          </tr>
          <tr>
            <td>모델 검증 경고</td>
            <td>{ck ? `${ck.warn}건` : '—'}</td>
            {re && <td>{re.model.warn ? <Tag k="warn" t={`${re.model.warn}건`} /> : <Tag k="ok" t="없음" />}</td>}
          </tr>
          {re &&
            MC_GRP.map(([g, lb]) => {
              const at = ck?.[g]?.block ?? null;
              const now = re.model.groups[g].block;
              return (
                <tr key={g} className="ck-grp" data-grp={g}>
                  <td>· {lb} 막음</td>
                  <td>{at != null ? `${at}건` : g === 'sync' ? <span className="caption muted">신청 시점 동기화 기록 없음</span> : '—'}</td>
                  <td>{now ? <Tag k="err" t={`${now}건`} /> : g === 'std' && unjudged ? <Tag k="err" t={STD_UNJUDGED} /> : <Tag k="ok" t="통과" />}</td>
                </tr>
              );
            })}
          {re && (
            <tr>
              <td>연결된 용어 신청</td>
              <td>—</td>
              <td>
                {ended.length ? (
                  <>
                    <Tag k="err" t={`반려·회수 ${ended.length}건`} /> <span className="caption">{ended.join(', ')}</span>
                  </>
                ) : (
                  <Tag k="ok" t="통과" />
                )}
              </td>
            </tr>
          )}
          <tr>
            <td>표준 예외 (사유 기록)</td>
            <td>{(d.exList ?? []).length}건</td>
            <td>{exNow != null ? `${exNow}건` : '—'}</td>
          </tr>
        </tbody>
      </table>
      <div className="caption muted u-mt-8">
        승인은 <b>제출된 모델 사본</b>으로 다시 검사합니다(지금 작업 중인 모델이 아님).
      </div>
    </div>
  );
}

export function ModelDoneLinks({ d, info }: { d: ApprovalDetail; info: ModelDocInfo }) {
  return (
    <>
      {doneLinks(d, info.ver).map((x) => (
        <Link key={x.label} className={`btn${x.primary ? ' primary' : ''}`} to={x.to}>
          {x.label}
        </Link>
      ))}
    </>
  );
}
