/**
 * 마이페이지 › 프로필(T-P4-203) — 목업 mypage.html 36 ~ 49 · 130 ~ 132 · 147 ~ 149 · 286 ~ 311줄.
 * - 기본 정보(BH-mypage-003): 회사명 · 부서명 · 이름 · ID 읽기 전용. 회사명 · 부서 = 내 계정(iamGetMyAccount company · org — T-P4-203b).
 * - 이름 · 부서 수정(BH-mypage-074 ~ 076): ProfileRequestRow.
 * - 연락처 · 표시 이름(BH-mypage-004 ~ 010 — T-P4-203b · F-1441 · F-1442): 서버 값(iamGetMyProfile)을 고치고 아래 저장 막대로 저장(profileForm).
 *   오류는 칸 아래(aria-invalid · aria-describedby), 저장 막대가 오류를 찾으면 첫 오류 칸에 초점.
 * - 역할(BH-mypage-011 ~ 022): 역할 배지 · 담당 시스템 · 계정 줄(종류 · 사업 · 기한 · D-n · 조회 범위 · 확인 대기 역할 · 임시 비밀번호) ·
 *   권한표 보기(서버 iamGetMyPermissions — 설정 › 권한표와 같은 데이터, F-1444) · 역할 변경 요청(RoleRequest).
 * - 결재 위임(BH-mypage-023 ~ 030): DelegationRow — 내 계정 canDelegate가 아니면 숨김.
 */
import { useEffect, useState } from 'react';
import type { Me, MyAccount } from '@neodb/api-client';
import { ALL_SYSTEMS, daysLeftOf } from '@neodb/domain';
import { failureSentence } from '../../session/failure';
import { useToday } from '../../context';
import { DelegationRow } from './Delegation';
import { ProfileRequestRow } from './ProfileRequest';
import { useMyAccount, useMyPermissions } from './myApi';
import { acctLine, scopeLine } from './myRules';
import { useRoleRequest } from './RoleRequest';
import type { ProfileForm } from './profileForm';
import type { ProfField } from './myRules';

const sysText = (systems: readonly string[]) => (systems.includes(ALL_SYSTEMS) ? ALL_SYSTEMS : systems.join(', '));

/** 권한표 보기 — 열 · 칸 · 나는 서버 권한표(iamGetMyPermissions — 설정 › 권한표와 같은 데이터) 그대로, 화면이 다시 계산하지 않는다(F-1444) */
function PermTable() {
  const [open, setOpen] = useState(false);
  const q = useMyPermissions(open);
  const t = q.data;
  return (
    <>
      <div className="u-mt-8">
        <button className="btn sm" id="p-perms-open" type="button" aria-expanded={open} aria-controls="p-perms" onClick={() => setOpen(!open)}>
          권한표 보기
        </button>
      </div>
      <div id="p-perms" hidden={!open}>
        {open &&
          (q.isError ? (
            <div className="banner danger u-mt-8" role="alert">
              <div className="grow">{failureSentence('권한표를 불러오지 못했습니다', q.error.status < 500 ? q.error.error : undefined)}</div>
              <button className="btn sm" type="button" onClick={() => void q.refetch()}>
                다시 시도
              </button>
            </div>
          ) : t ? (
            <>
              <table className="tbl set-tbl u-mt-8">
                <thead>
                  <tr>
                    <th>할 수 있는 일</th>
                    {t.cols.map((c) => (
                      <th className="pm-r" key={c.role}>
                        {c.label}
                      </th>
                    ))}
                    <th className="pm-r">나</th>
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((p) => (
                    <tr key={p.id}>
                      <td>{p.n}</td>
                      {t.cols.map((c, i) => (
                        <td className="pm-r" key={c.role}>
                          {p.cells[i] ? '●' : <span className="faint">—</span>}
                        </td>
                      ))}
                      <td className="pm-r">{p.mine ? <b>●</b> : <span className="faint">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="caption muted u-mt-4">{t.note}</div>
            </>
          ) : (
            <div className="caption muted u-mt-8" aria-busy="true">
              불러오는 중입니다
            </div>
          ))}
      </div>
    </>
  );
}

/** 내 계정을 받기 전(또는 못 받음) — Me의 종류 · 기한만 */
function MeLine({ me }: { me: Me }) {
  const today = useToday();
  const l = acctLine({ kind: me.kind ?? 'in', project: null, until: me.until, daysLeft: daysLeftOf(me.until, today) });
  return <Line l={l} />;
}

function Line({ l }: { l: ReturnType<typeof acctLine> }) {
  return (
    <div>
      {l.head}
      {l.until && (
        <>
          {' · 사용 기한 '}
          <b className="mono">{l.until}</b>
          {l.dn !== null && (
            <>
              {' '}
              <span className="badge b-warning">D-{l.dn}</span>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** 계정 줄(목업 291 · 292줄) */
function AcctLines({ a }: { a: MyAccount }) {
  const l = acctLine(a);
  const sc = scopeLine(a);
  const head = a.viewScope === 'org' ? '기관 전체' : '담당 시스템만';
  return (
    <>
      <Line l={l} />
      <div className="caption u-mt-4" id="p-scope">
        조회 범위: <b>{head}</b>
        {sc.slice(head.length)}
        {a.pendingRoles.length > 0 && (
          <>
            {' · '}
            <span className="badge b-warning">역할 확인 대기</span> {a.pendingRoles.map((r) => r.title).join(' · ')}
          </>
        )}
        {a.pwTemp && (
          <>
            {' · '}
            <span className="badge b-warning">임시 비밀번호</span> 바꾸기 전에는 결재 역할이 열리지 않습니다
          </>
        )}
      </div>
    </>
  );
}

/**
 * 고칠 수 있는 칸 — 오류는 칸 아래 caption(#p-{칸}-e), 있으면 aria-invalid + aria-describedby(목업 markField).
 * 서버 값을 아직 못 받았으면 읽기 전용 + 잠긴 이유(why — 읽는 중 · 읽기 실패 문구)를 aria-describedby로 잇는다. aria-busy는 읽는 중에만(F-1489).
 */
function EditField({ form, f, label, why, ...rest }: { form: ProfileForm; f: ProfField; label: string; why: string; className: string; inputMode?: 'tel'; type?: string; placeholder?: string }) {
  const id = `p-${f}`;
  const err = form.errs[f] ?? '';
  const ready = !!form.q.data;
  const desc = [err ? `${id}-e` : '', ready ? '' : why].filter(Boolean).join(' ');
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        {...rest}
        id={id}
        value={form.value(f)}
        readOnly={!ready}
        aria-busy={(!ready && !form.q.isError) || undefined}
        aria-invalid={err ? true : undefined}
        aria-describedby={desc || undefined}
        onChange={(e) => form.set(f, e.target.value)}
      />
      <div className="caption u-danger" id={`${id}-e`}>
        {err}
      </div>
    </>
  );
}

/** 프로필 칸이 잠긴 이유 — 읽는 중 ‘불러오는 중…’ · 읽기 실패는 셸 공통 실패 문구(failureSentence). 다 읽으면 없음(F-1489) */
function ProfileWhy({ form, id, what, alert = false }: { form: ProfileForm; id: string; what: string; alert?: boolean }) {
  if (form.q.data) return null;
  if (!form.q.isError)
    return (
      <div className="caption muted" id={id}>
        불러오는 중…
      </div>
    );
  return (
    <div className="caption u-danger" id={id} role={alert ? 'alert' : undefined}>
      {failureSentence(`${what} 불러오지 못했습니다`, form.q.error.status < 500 ? form.q.error.error : undefined)}
    </div>
  );
}

export function ProfileTab({ me, barOn = false, form }: { me: Me; barOn?: boolean; form: ProfileForm }) {
  const acct = useMyAccount();
  const a = acct.data ?? null;
  const rr = useRoleRequest(a);
  const ro = { readOnly: true };
  // 저장 막대가 오류를 찾으면 그 칸에 초점(프로필 탭을 연 뒤 — 목업 sb-save)
  const fr = form.focusReq;
  useEffect(() => {
    if (!fr || form.focusSeen.current === fr.n) return;
    form.focusSeen.current = fr.n;
    document.getElementById(`p-${fr.field}`)?.focus();
  }, [fr, form.focusSeen]);
  return (
    <>
      <h3 className="set-sec first">계정</h3>
      <div className="set-row">
        <div className="l">
          <b>기본 정보</b>
          <span>조회 전용</span>
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="p-company">회사명</label>
            <input className="input" id="p-company" {...ro} value={a?.company ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="p-org">부서명</label>
            <input className="input" id="p-org" {...ro} value={a?.org ?? me.org ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="p-name">이름</label>
            <input className="input" id="p-name" {...ro} value={me.name} />
          </div>
          <div className="field">
            <label htmlFor="p-id">ID</label>
            <input className="input mono" id="p-id" {...ro} value={me.id} />
          </div>
        </div>
        <div className="aside">
          <span>회사 · 부서 · 이름은 관리자가 바꿉니다.</span>
          <span>틀렸으면 관리자에게 수정을 요청하세요.</span>
        </div>
      </div>
      <ProfileRequestRow cur={{ name: a?.name ?? me.name, org: a?.org ?? me.org ?? '' }} />
      <div className="set-row">
        <div className="l">
          <b>연락처</b>
        </div>
        <div>
          <div className="field-row">
            <div className="field">
              <EditField form={form} f="phone" label="전화번호" className="input mono" inputMode="tel" placeholder="010-1234-5678" why="p-contact-why" />
            </div>
            <div className="field">
              <EditField form={form} f="mail" label="이메일" className="input mono" type="email" why="p-contact-why" />
            </div>
          </div>
          <ProfileWhy form={form} id="p-contact-why" what="연락처를" alert />
        </div>
        <div className="aside">
          <span>결재 알림 메일이 이 주소로 갑니다.</span>
          <span>아래 [저장]을 누르면 바로 적용되고 감사 로그에 남습니다.</span>
        </div>
      </div>
      <div className="set-row">
        <div className="l">
          <b>표시 이름</b>
        </div>
        <div className="field short">
          <EditField form={form} f="disp" label="표시 이름" className="input" why="p-disp-why" />
          <ProfileWhy form={form} id="p-disp-why" what="표시 이름을" />
        </div>
        <div className="aside">
          <span>결재 문서 · 공동 편집 커서에 보이는 이름입니다.</span>
        </div>
      </div>
      <h3 className="set-sec">역할</h3>
      <div className="set-row">
        <div className="l">
          <b>내 역할 · 담당 시스템</b>
          <span>조회 전용</span>
        </div>
        <div>
          <div className="u-mb-8" id="p-roles">
            {me.roleNames.length ? (
              me.roleNames.map((n, i) => (
                <span key={n}>
                  {i > 0 && ' '}
                  <span className="badge">{n}</span>
                </span>
              ))
            ) : (
              <span className="faint">조회만</span>
            )}
          </div>
          <div className="caption" id="p-sys">
            담당 시스템: {sysText(me.systems)}
          </div>
          <div className="u-mt-8" id="p-acct">
            {a ? <AcctLines a={a} /> : <MeLine me={me} />}
            <PermTable />
          </div>
          {rr.state}
        </div>
        <div className="aside">
          <span>자기 역할은 스스로 바꿀 수 없습니다.</span>
          <span>관리자에게 요청하면 처리 결과를 알림으로 알려 드립니다.</span>
          {rr.button}
        </div>
      </div>
      <DelegationRow can={!!a?.canDelegate} barOn={barOn} />
      {rr.dialog}
    </>
  );
}
