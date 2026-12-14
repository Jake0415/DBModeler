/**
 * 설정 › 권한표 탭(15-rbac §2 · 29 R-22) — 목업 settings.html 148 ~ 160 · 823 ~ 826줄. 조회 전용.
 * - 표: 영역 묶음 행 + 할 수 있는 일(이름 · 권한 id) × 모델러 · DA · 기관 담당자 · Admin · 감리 · 조회만 + 참고. 칸 판정은 permsRules(PERMS 한 곳)
 * - 표 아래 ‘함께 지키는 규칙’(BH-settings-143)
 */
import { Fragment } from 'react';
import { PERMS } from '@neodb/rules';
import { PERM_COLS, VIEW_TIP, permCell, permNote, type PermCell } from './permsRules';

function Cell({ c }: { c: PermCell }) {
  if (c.kind === 'none')
    return (
      <td className="faint pm-r" aria-label="없음">
        —
      </td>
    );
  if (c.kind === 'appr')
    return (
      <td className="pm-r">
        <span className="badge" title="사전 신청">
          사전 전체
        </span>{' '}
        <span className="badge b-info" title="모델 확정">
          모델 담당
        </span>
      </td>
    );
  return (
    <td className="pm-r">
      <span className={`badge${c.text === '전체' ? '' : ' b-info'}`} title={c.text === '조회 범위' ? (c.tip ?? VIEW_TIP) : undefined}>
        {c.text}
      </span>
    </td>
  );
}

export function PermsTab() {
  return (
    <div className="pane on" data-pane="perms">
      <div className="caption muted pm-intro">
        역할은 겹칠 수 있고, 겹치면 할 수 있는 일을 합칩니다. <b>담당 시스템</b> 범위인 일은 사용자의 담당 시스템에서만 됩니다(‘전체’는 모든 시스템). 역할이 없는 사용자는 <b>조회만</b>{' '}
        합니다. 이 표는 화면들이 실제로 확인하는 규칙과 같은 데이터에서 그립니다.
      </div>
      <table className="tbl" id="perm-tbl">
        <colgroup>
          <col className="pm-c1" />
          {PERM_COLS.map(([r]) => (
            <col className="pm-cr" key={r} />
          ))}
          <col />
        </colgroup>
        <thead>
          <tr>
            <th>할 수 있는 일</th>
            {PERM_COLS.map(([r, n]) => (
              <th className="pm-r" key={r}>
                {n}
              </th>
            ))}
            <th>참고</th>
          </tr>
        </thead>
        <tbody>
          {PERMS.map((p, i) => (
            <Fragment key={p.id}>
              {(i === 0 || PERMS[i - 1]!.g !== p.g) && (
                <tr className="grp">
                  <td colSpan={PERM_COLS.length + 2}>
                    <b>{p.g}</b>
                  </td>
                </tr>
              )}
              <tr>
                <td>
                  <div className="pm-n">
                    <span>{p.n}</span>
                    <span className="caption faint mono">{p.id}</span>
                  </div>
                </td>
                {PERM_COLS.map(([r]) => (
                  <Cell key={r} c={permCell(p, r)} />
                ))}
                <td className="caption muted">{permNote(p)}</td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
      <div className="section-t">함께 지키는 규칙</div>
      <ul className="caption pm-list">
        <li>
          자기가 신청한 문서를 DA 역할로 승인하면 <b>자기 승인</b>으로 기록됩니다(설정 › 기관에서 <b>허용</b>한 경우에만 — 비허용이면 다른 결재자가 승인)(역할 겸임 1-3). 허용이어도 자기 승인한 문서는 최종 승인 단계가 붙어 다른
          사람이 한 번 더 봅니다.
        </li>
        <li>자기 역할과 계정 상태는 스스로 바꿀 수 없고, 마지막 Admin의 Admin 역할은 뺄 수 없습니다.</li>
        <li>사용 중지된 계정은 아무 권한도 없습니다. 권한을 빼면 그 사람의 열린 세션이 끝납니다.</li>
        <li>확정 결재 중이거나 확정된 버전은 권한과 상관없이 조회만 됩니다.</li>
      </ul>
    </div>
  );
}
