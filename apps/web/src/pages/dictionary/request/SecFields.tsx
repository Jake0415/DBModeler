/** 도메인 보안 속성 고르기(T-P3-803 · D-111 — 목업 dm-sec · openChg ‘보안 속성’) — 개인정보 구분 · 암호화를 나눠 고르고 값은 칸 글 하나(change.ts joinSec)로 주고받는다 */
import { ENCRYPT_KINDS, ENCRYPT_KIND_NAME, PRIVACY_KINDS, PRIVACY_KIND_NAME, type EncryptKind, type PrivacyKind } from '@neodb/domain';
import { NO_BASIS_WHY, joinSec, splitSec } from './change';

/** 법정 근거 — 구분이 ‘없음’이면(off) 흐리게 + 이유(TP3803-04). 적어 둔 글은 보이되 신청에 싣지 않는다 */
export function BasisInput({ id, value, off, invalid, onChange }: Props & { off: boolean; invalid?: boolean | undefined }) {
  return (
    <>
      <input
        className={off ? 'input faint' : 'input'}
        id={id}
        value={value}
        aria-invalid={invalid}
        {...(off ? { readOnly: true, 'aria-disabled': true, 'aria-describedby': `${id}-why`, title: NO_BASIS_WHY } : {})}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(e.target.value)}
      />
      {off && (
        <span className="help" id={`${id}-why`}>
          {NO_BASIS_WHY}
        </span>
      )}
    </>
  );
}

interface Props {
  value: string;
  onChange(v: string): void;
  id: string;
}
export function KindSelect({ value, onChange, id }: Props) {
  const s = splitSec(value);
  return (
    <select className="input" id={id} value={s.kind} onChange={(e) => onChange(joinSec(e.target.value as PrivacyKind, s.enc))}>
      {PRIVACY_KINDS.map((k) => (
        <option key={k} value={k}>
          {PRIVACY_KIND_NAME[k]}
        </option>
      ))}
    </select>
  );
}
export function EncSelect({ value, onChange, id, label }: Props & { label?: string }) {
  const s = splitSec(value);
  return (
    <select className="input" id={id} {...(label ? { 'aria-label': label } : {})} value={s.enc} onChange={(e) => onChange(joinSec(s.kind, e.target.value as EncryptKind))}>
      {ENCRYPT_KINDS.map((k) => (
        <option key={k} value={k}>
          {label && k === 'none' ? '암호화 없음' : `${label ? '암호화 ' : ''}${ENCRYPT_KIND_NAME[k]}`}
        </option>
      ))}
    </select>
  );
}
