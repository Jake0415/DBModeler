// 엔터티 패널 ‘보안’ 탭(BH-model-246 · 295 · 296 · 555 ~ 558 · 목업 secRows 1372 · secChg 1247 · openSec 1301 · T-P3-803 · T-P5-406) — 속성마다 개인정보 · 암호화 · 출처,
// ‘변경’ = 보안 속성 직접 지정 창(W2Dialogs.SecDialog — 사유를 받아 직접 지정 · [도메인으로 되돌리기]). 직접 지정한 속성은 출처 ‘직접 지정’ + ‘직접 지정’ 배지(사유를 제목으로).
// 권한(R-17 · 33 §2): model.edit 역할이 없으면 ‘변경’을 그리지 않고(보관 영역 포함), 지금만 못 하면(검토 중 · 확정 · 담당 밖) 흐리게 + 이유 토스트. 참조 엔터티는 원본에서만 고친다(없음).
import { Fragment, useState } from 'react';
import { createPortal } from 'react-dom';
import { NO_SECURITY } from '@neodb/domain';
import type { AttrSnap, EntitySnap } from '@neodb/model-doc';
import { josa } from '../../system/areaRules';
import { usePrivacy } from '../privacy/domainSecurity';
import { encText, hasPrivacy, kindText, privacyOf, sourceText } from '../privacy/privacyView';
import type { ModelCtx } from '../registry';
import { SecDialog } from './W2Dialogs';

export function SecTab({ ctx, entity: e }: { ctx: ModelCtx; entity: EntitySnap }) {
  const { look, error, retry } = usePrivacy();
  // 창을 연 속성
  const [edit, setEdit] = useState<string | null>(null);
  const head = ctx.layout === 'L' ? '속성' : ctx.layout === 'A' ? '속성 · 컬럼' : '컬럼';
  const can = ctx.access.state !== 'hidden' && !e.ref;
  const dim = ctx.access.state === 'dim' ? ctx.access.reason : null;
  const rows = e.attrs.map((a) => ({ a, p: privacyOf(a, look) }));
  const pii = rows.filter((r) => r.p.security.kind !== 'none');
  const nameOf = (a: AttrSnap) => (ctx.layout === 'P' ? a.phys || a.name : a.name);
  const open = (a: AttrSnap) => ctx.actions.guard() && setEdit(a.id);
  // 흐린 단추를 누르면 이유를 보인다(R-17)
  const act = (fn: () => void) => () => (dim ? ctx.actions.toast(dim, 'info') : fn());
  const dimProps = dim ? { 'aria-disabled': true, title: dim } : {};
  const ea = edit ? e.attrs.find((a) => a.id === edit) : undefined;
  const ep = ea ? privacyOf(ea, look) : null;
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
              <tr data-sec-row={a.id}>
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
                  {p.security.source === 'direct' && p.security.why && (
                    <>
                      <span className="badge b-warning" title={`사유: ${p.security.why}`}>
                        직접 지정
                      </span>{' '}
                    </>
                  )}
                  {p.security.why && <div className="muted">사유: {p.security.why}</div>}
                  {can && look && (
                    <button type="button" className={`linkbtn${dim ? ' dim' : ''}`} data-sec={a.id} aria-label={`${nameOf(a)} 보안 속성 변경`} {...dimProps} onClick={act(() => open(a))}>
                      변경
                    </button>
                  )}
                </td>
              </tr>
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
      {ea &&
        ep &&
        can &&
        !dim &&
        look &&
        createPortal(<SecDialog ctx={ctx} e={e} a={ea} name={nameOf(ea)} dom={(ea.dom && look(ea.dom)) || NO_SECURITY} domName={ep.domain?.name ?? null} onClose={() => setEdit(null)} />, document.body)}
    </div>
  );
}
