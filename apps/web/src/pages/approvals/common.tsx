/**
 * 결재 화면의 공통표준 신청 문서(T-P3-604) — 문서 상세 위 띠: 판 · 반영 중 · 반영 실패, 앞 1,000건만 실린 항목의 나머지 보기.
 * 판정(commonOf · commonBusy)은 apprRules.
 */
import { useState } from 'react';
import type { ApprovalDetail } from '@neodb/api-client';
import { Icon } from '../../shell/icons';
import { PickedRowsDialog } from '../std-common/EditionDialog';
import { applyText } from '../std-common/newEdition';
import { commonBusy, commonOf, isLive } from './apprRules';

export function CommonBand({ d }: { d: ApprovalDetail }) {
  const [all, setAll] = useState(false);
  const c = commonOf(d);
  if (!c) return null;
  const failed = c.apply.state === 'failed' && isLive(d.step);
  // 상세는 앞 1,000건만 싣는다 — 전체 수는 목록 칸 n
  const more = d.items.length >= 1000;
  return (
    <div className={`banner ${failed ? 'danger' : commonBusy(d) ? 'info' : ''} u-mb-12`} id="common-doc" role="status">
      <Icon name={failed ? 'err' : 'info'} />
      <div className="grow">
        공통표준 {c.round}차({c.ver})
        {commonBusy(d) || failed ? <b> · {applyText(c.apply)}</b> : null}
        {commonBusy(d) ? <div className="caption">반영하는 동안은 승인 · 반려 · 회수할 수 없습니다.</div> : null}
        {failed ? <div className="caption">사전은 바뀌지 않았습니다. 다시 승인하거나 반려하세요.</div> : null}
        {more ? <div className="caption">아래 항목 탭에는 앞 {d.items.length.toLocaleString('en-US')}건만 보입니다{d.n && d.n > d.items.length ? `(전체 ${d.n.toLocaleString('en-US')}건)` : ''}. 검사 결과는 승인할 때 전체를 다시 검사합니다.</div> : null}
      </div>
      {more ? (
        <button type="button" className="btn sm" onClick={() => setAll(true)}>
          고른 항목 모두 보기
        </button>
      ) : null}
      {all ? <PickedRowsDialog batchId={c.batchId} title={`${d.id} — 고른 항목`} onClose={() => setAll(false)} /> : null}
    </div>
  );
}
