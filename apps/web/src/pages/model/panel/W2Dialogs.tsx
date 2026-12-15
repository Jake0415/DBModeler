/**
 * 모델 ② W2 창(T-P5-406) — 목업 model.html openUk(1285) · openSec(1301) · openSyncPrev(1363) · assets/w2.js w2Dlg · w2Dim, 33-w2-mockup §2 · §3-3 · §3-5.
 * 창 공통(BH-model-562): shell Dialog — Esc · [닫기] · [취소]는 닫고 연 버튼으로 포커스, Tab · Shift+Tab은 창 안에서만.
 * 저장 규칙은 공용 판정을 **제출 전에** 부른다(TP5405-02 교훈 — 성공 토스트 뒤 서버 거부 금지): UK = rules ukCheck, 보안 = rules attrSecurityEdit.
 */
import { useId, useRef, useState } from 'react';
import { ENCRYPT_KINDS, ENCRYPT_KIND_NAME, PRIVACY_KINDS, PRIVACY_KIND_NAME, attrSecuritySavedText, type DomainSecurity, type EncryptKind, type PrivacyKind } from '@neodb/domain';
import { attrSecurityEdit, attrSecurityOf, finalSecurity, type AttrSecurityProblem } from '@neodb/rules';
import type { AttrSnap, EntitySnap } from '@neodb/model-doc';
import { Dialog } from '../../../shell/Dialog';
import { NO_BASIS_WHY } from '../../dictionary/request/change';
import * as ed from '../edits';
import type { ModelCtx } from '../registry';
import { nextUkName } from '../phys/physView';
import type { PhysCtx } from '../phys/physView';
import { SEC_SAME, opCls, secRevertToast, secWarn, syncGroups, syncTitle, ukCands, ukIntro, ukToast, ukWhy } from './w2More';

/* ---------- [+ UK] 묶기(BH-model-553 · 554) ---------- */
export function UkDialog({ ctx, e, pc, onClose }: { ctx: ModelCtx; e: EntitySnap; pc: PhysCtx; onClose(): void }) {
  const uid = useId();
  const C = ukCands(e);
  const [order, setOrder] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const next = nextUkName(e, pc);
  const why = ukWhy(e, order);
  const cols = order.map((id) => C.find((a) => a.id === id)?.phys ?? id);
  const toggle = (id: string, on: boolean) => {
    setMsg('');
    setOrder((o) => (on ? (o.includes(id) ? o : [...o, id]) : o.filter((x) => x !== id)));
  };
  const go = () => {
    if (why) return setMsg(why);
    if (!ctx.actions.guard()) return;
    ed.setEntityUks(ctx.doc, e.id, [...(e.uks ?? []), order]);
    onClose();
    ctx.actions.edited(ukToast(next, cols));
  };
  const tid = `ukd-t${uid}`;
  // 고른 컬럼이 있으면 막는 이유를 창 아래에도(목업 sync — D.msg(L.length && w))
  const note = msg || (order.length && why ? why : '');
  return (
    <div id="mo-ukd">
      <Dialog
        labelledBy={tid}
        width={640}
        onClose={onClose}
        head={<h3 id={tid}>UK 묶기 — {e.phys}</h3>}
        foot={
          <>
            <button type="button" className="btn" onClick={onClose}>
              취소
            </button>
            <button type="button" className={`btn primary${why ? ' disabled' : ''}`} id="ukd-go" aria-disabled={why ? 'true' : undefined} title={why ?? undefined} onClick={go}>
              UK 만들기
            </button>
          </>
        }
      >
        <div className="caption muted u-mb-8">
          {ukIntro}(<span className="mono">{next}</span>)을 따릅니다.
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>
                <span className="sr-only">고르기</span>
              </th>
              <th>컬럼</th>
              <th>속성</th>
              <th>키</th>
            </tr>
          </thead>
          <tbody>
            {C.map((a) => (
              <tr key={a.id}>
                <td>
                  <input type="checkbox" data-uk={a.id} aria-label={`${a.phys} 고르기`} checked={order.includes(a.id)} onChange={(ev) => toggle(a.id, ev.target.checked)} />
                </td>
                <td className="mono">{a.phys}</td>
                <td>{a.name}</td>
                <td>{a.pk ? 'PK' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="caption u-mt-8">
          묶을 컬럼: <b className="mono" id="ukd-cols">{cols.join(', ') || '—'}</b>
        </div>
        <div className="caption u-mt-8" id="ukd-msg" role="status" aria-live="polite">
          {note}
        </div>
      </Dialog>
    </div>
  );
}

/* ---------- 보안 속성 직접 지정(BH-model-556 ~ 558) ---------- */
type SecField = AttrSecurityProblem['field'];
const SEC_IDS: Record<SecField, string> = { kind: 'secd-sec', enc: 'secd-enc', basis: 'secd-basis', why: 'secd-why' };

/**
 * 창 — 입력 네 칸(제품 AttrSecForm과 같음). [저장]을 누를 때 rules attrSecurityEdit로 판정하고, 막히면 칸 아래 오류 + aria-invalid(함께 움직임) + 첫 오류 칸 포커스.
 * 그 칸을 고치면 그 칸의 오류만 지운다. 도메인과 같은 값이면 직접 지정을 지운다(되돌림), 지정이 없던 속성이면 저장하지 않고 안내.
 */
export function SecDialog({ ctx, e, a, name, dom, domName, onClose }: { ctx: ModelCtx; e: EntitySnap; a: AttrSnap; name: string; dom: DomainSecurity; domName: string | null; onClose(): void }) {
  const uid = useId();
  const own = attrSecurityOf(a);
  const stamp = useRef(ed.attrStamp(ctx.doc, e.id, a.id));
  const [v, setV] = useState(() => {
    const f = finalSecurity(dom, own);
    return { kind: f.kind, enc: f.enc, basis: f.basis ?? '', why: own?.why ?? '' };
  });
  const [bad, setBad] = useState<readonly AttrSecurityProblem[]>([]);
  const noKind = v.kind === 'none';
  const set = (f: SecField, patch: Partial<typeof v>) => {
    setV((x) => ({ ...x, ...patch }));
    // 그 칸을 고치면 그 칸의 문구 · aria-invalid를 함께 지운다(다른 칸 오류는 그대로 — TP5401-03)
    setBad((b) => b.filter((p) => p.field !== f));
  };
  const changed = (): boolean => {
    if (ed.attrStamp(ctx.doc, e.id, a.id) === stamp.current) return false;
    onClose();
    ctx.actions.toast(`그 사이 ‘${a.name}’ 속성이 바뀌어 보안 속성을 바꾸지 않았습니다 — 다시 여세요`, 'info');
    return true;
  };
  const revert = () => {
    if (!ctx.actions.guard() || changed()) return;
    ed.setAttr(ctx.doc, e.id, a.id, { sec: null });
    onClose();
    ctx.actions.edited(secRevertToast(a.name));
  };
  const save = () => {
    const r = attrSecurityEdit(dom, noKind ? { ...v, basis: '' } : v);
    if (!r.ok) {
      setBad(r.problems);
      const f = r.problems[0];
      if (f) document.getElementById(SEC_IDS[f.field])?.focus();
      return;
    }
    setBad([]);
    if (!ctx.actions.guard() || changed()) return;
    if (!r.value) {
      if (own) return revert();
      onClose();
      return ctx.actions.toast(SEC_SAME, 'info');
    }
    if (!ed.setAttr(ctx.doc, e.id, a.id, { sec: r.value })) return onClose();
    onClose();
    ctx.actions.edited(attrSecuritySavedText(a.name));
  };
  const of = (f: SecField) => bad.filter((p) => p.field === f);
  const aria = (f: SecField) => (of(f).length ? { 'aria-invalid': true as const, 'aria-describedby': `${SEC_IDS[f]}-e` } : {});
  // 오류 문구와 aria-invalid는 함께 — 오류가 없으면 문구 칸도 없다(제품 AttrSecForm과 같음)
  const err = (f: SecField) =>
    of(f).length ? (
      <div className="caption u-danger" role="alert" id={`${SEC_IDS[f]}-e`}>
        {of(f).map((p) => p.msg).join(' · ')}
      </div>
    ) : null;
  const tid = `secd-t${uid}`;
  const warn = secWarn(v.kind as PrivacyKind, v.enc as EncryptKind);
  return (
    <div role="group" aria-label={`${name} 보안 속성 직접 지정`} id="mo-secd">
      <Dialog
        labelledBy={tid}
        width={600}
        onClose={onClose}
        head={<h3 id={tid}>{name} 보안 속성 직접 지정</h3>}
        foot={
          <>
            <button type="button" className="btn" onClick={onClose}>
              취소 (Esc)
            </button>
            {own && (
              <button type="button" className="btn" id="secd-back" aria-label={`${name} 도메인으로 되돌리기`} onClick={revert}>
                도메인으로 되돌리기
              </button>
            )}
            <button type="button" className="btn primary" id="secd-go" onClick={save}>
              저장
            </button>
          </>
        }
      >
        <div className="caption muted u-mb-8">
          {e.name}.{a.name} — 도메인 값: 개인정보 구분 <b>{PRIVACY_KIND_NAME[dom.kind]}</b> · 암호화 <b>{ENCRYPT_KIND_NAME[dom.enc]}</b>
          {domName ? ` (도메인 ${domName})` : ''}. 도메인보다 <b>더 강하게만</b> 지정할 수 있고, 사유가 남아 확정 결재에서 DA가 확인합니다. 고유식별정보와 민감정보는 서로 바꿀 수 없습니다.
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="secd-sec">개인정보 구분</label>
            <select className="input" id="secd-sec" value={v.kind} {...aria('kind')} onChange={(ev) => set('kind', { kind: ev.target.value as PrivacyKind })}>
              {PRIVACY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PRIVACY_KIND_NAME[k]}
                </option>
              ))}
            </select>
            {err('kind')}
          </div>
          <div className="field">
            <label htmlFor="secd-enc">암호화</label>
            <select className="input" id="secd-enc" value={v.enc} {...aria('enc')} onChange={(ev) => set('enc', { enc: ev.target.value as EncryptKind })}>
              {ENCRYPT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {ENCRYPT_KIND_NAME[k]}
                </option>
              ))}
            </select>
            {err('enc')}
          </div>
        </div>
        <div className="field">
          <label htmlFor="secd-basis">법정 근거</label>
          <input
            className="input"
            id="secd-basis"
            value={v.basis}
            placeholder="예: 개인정보 보호법 제23조"
            {...(noKind ? { readOnly: true, 'aria-disabled': true, title: NO_BASIS_WHY, 'aria-describedby': 'secd-basis-h' } : {})}
            {...aria('basis')}
            onChange={(ev) => set('basis', { basis: ev.target.value })}
          />
          <span className="help" id="secd-basis-h">
            {noKind ? NO_BASIS_WHY : ''}
          </span>
          {err('basis')}
        </div>
        <div className="field">
          <label htmlFor="secd-why">사유 *</label>
          <textarea className="input" id="secd-why" rows={2} placeholder="예: 건강 기록과 함께 쓴다" value={v.why} {...aria('why')} onChange={(ev) => set('why', { why: ev.target.value })} />
          {err('why')}
        </div>
        <div className="caption u-warning" id="secd-warn" role="status">
          {warn}
        </div>
      </Dialog>
    </div>
  );
}

/* ---------- 물리에 반영 미리보기(BH-model-559 · 560) ---------- */
export function SyncPreviewDialog({ ctx, onClose }: { ctx: ModelCtx; onClose(): void }) {
  const uid = useId();
  const [msg, setMsg] = useState('');
  const s = ctx.sync;
  const list = s?.list ?? [];
  const G = syncGroups(list);
  // 편집 역할 없음(보관 영역 포함) = [반영] 없음, 역할은 있는데 막힘 = 흐리게 + 이유(누르면 창 아래)
  const showGo = ctx.access.state !== 'hidden';
  const why = ctx.access.state === 'dim' ? ctx.access.reason : (s?.why ?? null);
  const go = () => {
    if (why) return setMsg(why);
    onClose();
    s?.apply();
  };
  const tid = `syp-t${uid}`;
  return (
    <div id="mo-syp">
      <Dialog
        labelledBy={tid}
        width={1000}
        onClose={onClose}
        back={() => document.getElementById('sync-prev')}
        head={<h3 id={tid}>{syncTitle(list.length)}</h3>}
        foot={
          <>
            <button type="button" className="btn" onClick={onClose}>
              닫기
            </button>
            {showGo && (
              <button type="button" className={`btn primary${why ? ' disabled' : ''}`} id="syp-go" aria-disabled={why ? 'true' : undefined} title={why ?? undefined} onClick={go}>
                반영 ({list.length}건)
              </button>
            )}
          </>
        }
      >
        <div className="caption muted u-mb-8">[반영]하면 물리 보기 · 작업본 DDL이 지금 논리 모델과 같아집니다. 반영 전에는 확정 신청이 막히고, 반영은 실행 취소 한 번으로 되돌릴 수 있습니다.</div>
        {G.map((g) => (
          <div key={g.k} data-g={g.k}>
            <div className="section-t">
              {g.name} <span className="n">{g.rows.length}</span>
            </div>
            <table className="tbl u-mb-8">
              <thead>
                <tr>
                  <th>작업</th>
                  <th>대상</th>
                  <th>변경</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r, i) => (
                  <tr key={i}>
                    <td>
                      <span className={`badge${opCls(r.op)}`}>{r.op}</span>
                    </td>
                    <td>
                      {r.en}
                      {r.a ? `.${r.a}` : ''}
                    </td>
                    <td className="caption">{r.msg}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <div className="caption u-mt-8" id="syp-msg" role="status" aria-live="polite">
          {msg}
        </div>
      </Dialog>
    </div>
  );
}
