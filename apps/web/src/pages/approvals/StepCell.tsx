/** 목록 ‘현재 단계’ 칸 — 미니 스테퍼 + 단계 배지(목업 app.js docSteps). 결재함 목록과 마이페이지 ‘내 신청’이 같이 쓴다 */
import { Fragment } from 'react';
import type { ApprovalSummary } from '@neodb/api-client';
import { miniSteps, stepTag } from './apprRules';

export function StepCell({ d }: { d: ApprovalSummary }) {
  const tag = stepTag(d);
  const ms = miniSteps(d);
  return (
    <>
      <span className="mstep" aria-hidden="true">
        {ms.dots.map((x, i) => (
          <Fragment key={x.label}>
            {i > 0 && <i className={`ms-ln${ms.dots[i - 1]!.st === 'done' && x.st !== 'wait' && x.st !== 'skip' && x.st !== 'none' ? ' done' : ''}${x.st === 'none' ? ' none' : ''}`} />}
            <i className={`ms-dot ${x.st}`} />
          </Fragment>
        ))}
      </span>
      <span className="sr-only">{ms.sr}</span>
      <span className={`badge ${tag.cls}`}>{tag.label}</span>
    </>
  );
}
