/**
 * 결재함 위 검수 기준 변경 제안 띠(BH-approvals-009 · F-1367) — 목업 approvals.html 106 ~ 109줄(#pol-props-note · N-04).
 * rules.edit(DA · Admin)에게만, 검토 대기(open) 제안이 있을 때. 권한이 없으면 목록을 부르지도 않는다.
 */
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { Icon } from '../../shell/icons';
import { RP_KEY, listProposals, unwrap } from '../rules/policyPort';

export const propsNoteText = (n: number) => `검수 기준 변경 제안 ${n}건`;

export function PropsNote() {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const on = canNow(me, 'rules.edit', today);
  const q = useQuery({
    queryKey: [...RP_KEY, 'proposals', me.id],
    queryFn: async ({ signal }) => unwrap(await listProposals(api, signal)),
    enabled: on,
    staleTime: 0,
    retry: false,
  });
  const n = on && q.data ? q.data.items.filter((p) => p.state === 'open').length : 0;
  return (
    <div id="pol-props-note">
      {n > 0 && (
        <div className="banner info" style={{ margin: '12px 20px 0' }}>
          <Icon name="info" />
          <div className="grow caption">
            <b>{propsNoteText(n)}</b>이 검토를 기다립니다 — 모델러가 보낸 기준 변경 요청입니다.
          </div>
          <Link className="btn sm" to="/rules?sec=props">
            검토하기
          </Link>
        </div>
      )}
    </div>
  );
}
