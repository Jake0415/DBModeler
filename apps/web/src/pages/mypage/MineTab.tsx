/**
 * 마이페이지 › 내 신청(#mine — 목업 mypage.html 51 ~ 56 · 149 ~ 157줄, BH-_shell-041): 결재함 ‘내 신청’과 같은 목록(useBoxList)의 요약 —
 * 수(사용자 메뉴와 같은 셈 — docGroup) · 최근 신청 5건 · [결재함 › 내 신청에서 모두 보기].
 */
import { Link } from 'react-router';
import type { ApprovalSummary } from '@neodb/api-client';
import { failureSentence } from '../../session/failure';
import { TYPE_NAME, fmtAt } from '../approvals/apprRules';
import { StepCell } from '../approvals/StepCell';
import { useBoxList } from '../approvals/useAppr';
import { docGroup } from '../approvals/docGroup';

const RECENT = 5;

/** 최근 신청 순 — 신청 시각(같으면 번호) 내림차순 */
const newest = (a: ApprovalSummary, b: ApprovalSummary) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

export function MineTab() {
  const q = useBoxList('mine');
  if (q.isError)
    return (
      <div className="banner danger" role="alert">
        <div className="grow">{failureSentence('불러오지 못했습니다', q.error.status < 500 ? q.error.error : undefined)}</div>
        <button type="button" className="btn sm" onClick={() => void q.refetch()}>
          다시 시도
        </button>
      </div>
    );
  if (!q.data) return <div className="caption muted">불러오는 중입니다</div>;
  const docs = [...q.data.items].sort(newest);
  const n = (g: ReturnType<typeof docGroup>) => docs.filter((d) => docGroup(d.step) === g).length;
  return (
    <>
      <div className="listhead u-p-0 u-mb-12" id="mine-sum">
        <span>
          <b className="u-fg">내 신청 {docs.length}건</b> · 진행 중 <b>{n('live')}</b> ·{' '}
          <span className={n('fix') ? 'u-danger' : undefined}>
            보완 필요 <b>{n('fix')}</b>
          </span>{' '}
          · 완료 <b>{n('done')}</b> · 최근 신청 순
        </span>
      </div>
      <table className="tbl box">
        <thead>
          <tr>
            <th>신청번호</th>
            <th>유형</th>
            <th>제목</th>
            <th>현재 단계</th>
            <th>신청일</th>
            <th aria-label="열기" />
          </tr>
        </thead>
        <tbody id="mine-body">
          {docs.slice(0, RECENT).map((d) => (
            <tr key={d.id}>
              <td className="mono">{d.id}</td>
              <td>
                <span className="muted">{TYPE_NAME[d.type]}</span>
              </td>
              <td>{d.title}</td>
              <td className="u-nowrap">
                <StepCell d={d} />
              </td>
              <td className="mono">{fmtAt(d.createdAt)}</td>
              <td>
                <Link to={`/approvals?box=mine&doc=${encodeURIComponent(d.id)}`} aria-label={`${d.id} 열기`}>
                  열기
                </Link>
              </td>
            </tr>
          ))}
          {!docs.length && (
            <tr className="er first">
              <td colSpan={6} className="caption muted u-tc u-p-24">
                신청한 문서가 없습니다
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="flex u-mt-8">
        <span className="caption muted" id="mine-more">
          {docs.length > RECENT ? `최근 ${RECENT}건만 보여 줍니다 — 나머지 ${docs.length - RECENT}건은 결재함에서` : ''}
        </span>
        <span className="grow" />
        <Link className="btn sm" to="/approvals?box=mine">
          결재함 › 내 신청에서 모두 보기
        </Link>
      </div>
    </>
  );
}
