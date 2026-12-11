/**
 * 속성의 개인정보 직접 지정(T-P3-803 · D-111 · 목업 secRows [변경]) — 도메인보다 더 강하게만 · 사유 필수.
 * 판정 · 문구 · 저장할 값은 @neodb/rules attrSecurityEdit 그대로. 도메인과 같은 값이면 지정을 지운다(sec 칸 없음).
 */
import { useEffect, useId, useRef, useState } from 'react';
import { ENCRYPT_KINDS, ENCRYPT_KIND_NAME, PRIVACY_KINDS, PRIVACY_KIND_NAME, type AttrSecurity, type DomainSecurity, type EncryptKind, type PrivacyKind } from '@neodb/domain';
import { NO_BASIS_WHY } from '../../dictionary/request/change';
import { attrSecurityEdit, finalSecurity, type AttrSecurityProblem } from '@neodb/rules';

export interface AttrSecFormProps {
  name: string;
  /** 도메인 보안 값(없으면 NO_SECURITY) */
  dom: DomainSecurity;
  own: AttrSecurity | null;
  onSave(v: AttrSecurity | null): void;
  onCancel(): void;
}

export function AttrSecForm({ name, dom, own, onSave, onCancel }: AttrSecFormProps) {
  const id = useId();
  const [v, setV] = useState(() => {
    const f = finalSecurity(dom, own);
    return { kind: f.kind, enc: f.enc, basis: f.basis ?? '', why: own?.why ?? '' };
  });
  const [bad, setBad] = useState<readonly AttrSecurityProblem[]>([]);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => first.current?.focus(), []);
  // 구분이 ‘없음’이면 법정 근거를 적지 않는다(TP3803-04)
  const noKind = v.kind === 'none';
  const save = () => {
    const r = attrSecurityEdit(dom, noKind ? { ...v, basis: '' } : v);
    if (!r.ok) return setBad(r.problems);
    onSave(r.value);
  };
  const of = (f: AttrSecurityProblem['field']) => bad.filter((p) => p.field === f);
  const aria = (f: AttrSecurityProblem['field']) => (of(f).length ? { 'aria-invalid': true, 'aria-describedby': `${id}-${f}-e` } : {});
  const err = (f: AttrSecurityProblem['field']) =>
    of(f).length ? (
      <div className="caption u-danger" role="alert" id={`${id}-${f}-e`}>
        {of(f).map((p) => p.msg).join(' · ')}
      </div>
    ) : null;
  return (
    <div
      role="group"
      aria-label={`${name} 보안 속성 직접 지정`}
      onKeyDown={(ev) => {
        if (ev.key !== 'Escape') return;
        ev.stopPropagation();
        onCancel();
      }}
    >
      <div className="field">
        <label htmlFor={`${id}-k`}>개인정보 구분</label>
        <select className="input" id={`${id}-k`} ref={first} value={v.kind} {...aria('kind')} onChange={(ev) => setV({ ...v, kind: ev.target.value as PrivacyKind })}>
          {PRIVACY_KINDS.map((k) => (
            <option key={k} value={k}>
              {PRIVACY_KIND_NAME[k]}
            </option>
          ))}
        </select>
        {err('kind')}
      </div>
      <div className="field">
        <label htmlFor={`${id}-e`}>암호화</label>
        <select className="input" id={`${id}-e`} value={v.enc} {...aria('enc')} onChange={(ev) => setV({ ...v, enc: ev.target.value as EncryptKind })}>
          {ENCRYPT_KINDS.map((k) => (
            <option key={k} value={k}>
              {ENCRYPT_KIND_NAME[k]}
            </option>
          ))}
        </select>
        {err('enc')}
      </div>
      <div className="field">
        <label htmlFor={`${id}-b`}>법정 근거</label>
        <input className="input" id={`${id}-b`} value={v.basis} {...aria('basis')} {...(noKind ? { readOnly: true, 'aria-disabled': true, 'aria-describedby': `${id}-b-why`, title: NO_BASIS_WHY } : {})} onChange={(ev) => setV({ ...v, basis: ev.target.value })} />
        {noKind && (
          <span className="help" id={`${id}-b-why`}>
            {NO_BASIS_WHY}
          </span>
        )}
        {err('basis')}
      </div>
      <div className="field">
        <label htmlFor={`${id}-w`}>사유 *</label>
        <textarea className="input" id={`${id}-w`} rows={2} value={v.why} {...aria('why')} onChange={(ev) => setV({ ...v, why: ev.target.value })} />
        {err('why')}
      </div>
      <div className="flex u-gap-8">
        <button type="button" className="btn sm ghost" onClick={onCancel}>
          취소 (Esc)
        </button>
        <span className="grow" />
        <button type="button" className="btn sm" onClick={save}>
          저장
        </button>
      </div>
    </div>
  );
}
