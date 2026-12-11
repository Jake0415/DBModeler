// 엔터티 패널 ‘보안’ 탭(BH-model-246 · 295 · 296 · 목업 secRows 1219 ~ 1223 · T-P3-803) — 속성마다 개인정보 · 암호화 · 출처, [변경] = 사유를 받아 직접 지정.
// 권한: model.edit이 없으면 [변경]을 숨기고, 지금만 못 하면(검토 중 · 확정 · 담당 밖) 흐리게 + 이유. 참조 엔터티는 원본에서만 고친다(숨김).
import { Fragment, useState } from 'react';
import { NO_SECURITY, type AttrSecurity } from '@neodb/domain';
import type { AttrSnap, EntitySnap } from '@neodb/model-doc';
import { attrSecurityOf } from '@neodb/rules';
import { josa } from '../../system/areaRules';
import * as ed from '../edits';
import { AttrSecForm } from '../privacy/AttrSecForm';
import { usePrivacy } from '../privacy/domainSecurity';
import { encText, hasPrivacy, kindText, privacyOf, sourceText } from '../privacy/privacyView';
import type { ModelCtx } from '../registry';

export function SecTab({ ctx, entity: e }: { ctx: ModelCtx; entity: EntitySnap }) {
  const { look, error, retry } = usePrivacy();
  // 고치는 중인 속성 — stamp = 폼을 연 때의 속성 값(그 사이 다른 사람이 고치면 덮어쓰지 않는다)
  const [edit, setEdit] = useState<{ aid: string; stamp: string | null } | null>(null);
  const head = ctx.layout === 'L' ? '속성' : ctx.layout === 'A' ? '속성 · 컬럼' : '컬럼';
  const can = ctx.access.state !== 'hidden' && !e.ref;
  const dim = ctx.access.state === 'dim' ? ctx.access.reason : null;
  const rows = e.attrs.map((a) => ({ a, p: privacyOf(a, look) }));
  const pii = rows.filter((r) => r.p.security.kind !== 'none');
  const nameOf = (a: AttrSnap) => (ctx.layout === 'P' ? a.phys || a.name : a.name);
  const focusChange = (aid: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`#rpp-sec [data-sec="${CSS.escape(aid)}"]`)?.focus());
  const close = (aid: string) => {
    setEdit(null);
    focusChange(aid);
  };
  const open = (a: AttrSnap) => ctx.actions.guard() && setEdit({ aid: a.id, stamp: ed.attrStamp(ctx.doc, e.id, a.id) });
  const save = (a: AttrSnap, v: AttrSecurity | null) => {
    if (!ctx.actions.guard()) return;
    if (ed.attrStamp(ctx.doc, e.id, a.id) !== edit?.stamp) {
      close(a.id);
      return ctx.actions.toast(`그 사이 ‘${a.name}’ 속성이 바뀌어 보안 속성을 바꾸지 않았습니다 — 다시 여세요`, 'info');
    }
    close(a.id);
    if (!ed.setAttr(ctx.doc, e.id, a.id, { sec: v })) return;
    ctx.actions.edited(v ? `‘${a.name}’ 보안 속성을 직접 지정했습니다 — 확정 결재에서 DA가 확인합니다` : `‘${a.name}’ 보안 속성을 도메인 값으로 되돌렸습니다`);
  };
  const revert = (a: AttrSnap) => {
    if (!ctx.actions.guard()) return;
    ed.setAttr(ctx.doc, e.id, a.id, { sec: null });
    ctx.actions.edited(`‘${a.name}’ 보안 속성을 도메인 값으로 되돌렸습니다`);
    focusChange(a.id);
  };
  // 흐린 단추를 누르면 이유를 보인다(R-17)
  const act = (fn: () => void) => () => (dim ? ctx.actions.toast(dim, 'info') : fn());
  const dimProps = dim ? { 'aria-disabled': true, title: dim } : {};
  return (
    <div>
      <div className="caption muted u-mb-8">도메인의 보안 속성을 상속합니다. 직접 바꾸면 사유가 남고 확정 결재에서 DA가 확인합니다.</div>
      {!look && !error && <div className="caption muted u-mb-8" role="status">도메인의 보안 속성을 불러오는 중…</div>}
      {error && (
        <div className="caption u-danger u-mb-8" role="alert">
          도메인의 보안 속성을 불러오지 못했습니다 — 아래에는 직접 지정한 값만 보입니다{' '}
          <button type="button" className="btn sm ghost" onClick={retry}>
            다시 시도
          </button>
        </div>
      )}
      <table className="tbl">
        <thead>
          <tr>
            <th>{head}</th>
            <th>개인정보</th>
            <th>암호화</th>
            <th>출처</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ a, p }) => (
            <Fragment key={a.id}>
              <tr>
                <td>
                  {ctx.layout === 'A' ? (
                    <>
                      {a.name} <span className="mono faint">{a.phys}</span>
                    </>
                  ) : (
                    ctx.layout === 'L' ? a.name : a.phys
                  )}
                </td>
                <td>{p.security.kind !== 'none' ? <span className="badge b-danger">{kindText(p)}</span> : <span className="faint">{!look && a.dom ? '…' : '—'}</span>}</td>
                <td>{p.security.enc !== 'none' ? <span className="mono">{encText(p)}</span> : <span className="faint">{!look && a.dom ? '…' : '없음'}</span>}</td>
                <td className="caption">
                  {hasPrivacy(p) && <span title={p.security.source === 'dom' ? p.domain?.name : undefined}>{sourceText(p)} </span>}
                  {p.security.why && <div className="muted">사유: {p.security.why}</div>}
                  {can && look && (
                    <>
                      <button type="button" className={`linkbtn${dim ? ' dim' : ''}`} data-sec={a.id} aria-label={`${nameOf(a)} 보안 속성 변경`} {...dimProps} onClick={act(() => open(a))}>
                        변경
                      </button>
                      {attrSecurityOf(a) && (
                        <>
                          {' '}
                          <button type="button" className={`linkbtn${dim ? ' dim' : ''}`} aria-label={`${nameOf(a)} 도메인으로 되돌리기`} {...dimProps} onClick={act(() => revert(a))}>
                            도메인으로 되돌리기
                          </button>
                        </>
                      )}
                    </>
                  )}
                </td>
              </tr>
              {edit?.aid === a.id && can && !dim && look && (
                <tr>
                  <td colSpan={4}>
                    <AttrSecForm name={nameOf(a)} dom={(a.dom && look(a.dom)) || NO_SECURITY} own={attrSecurityOf(a)} onSave={(v) => save(a, v)} onCancel={() => close(a.id)} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      {pii.length > 0 && (
        <div className="caption u-mt-8">
          개인정보 {pii.length}개 · 암호화 {pii.filter((r) => r.p.security.enc !== 'none').length}개 — 산출물 ‘개인정보 컬럼 목록’에 포함됩니다.
        </div>
      )}
      {e.ref && <div className="caption muted u-mt-8">{josa(e.name, '은/는')} 참조 엔터티라 원본에서만 보안 속성을 바꿀 수 있습니다.</div>}
    </div>
  );
}
