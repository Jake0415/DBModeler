/**
 * 개인정보 사유 창(TP2703-04 · 29 R-14) — 서버가 사유를 요구하면(400 VALIDATION_REQUIRED_INPUT · field reason) 띄운다.
 * 목업 askReason(app.js 1475줄)과 같은 꼴: 안내 · ‘사유 *’ · 빈 값이면 ‘사유을(를) 적어 주세요’. 계약 상한 500자(outputs.openapi.json reason maxLength).
 */
import { useState } from 'react';
import { FormDialog } from '../system/FormDialog';

export const REASON_MAX = 500;

/** 사유 검사 — 앞뒤 공백을 뺀 값. 문제가 있으면 문구 */
export function reasonError(v: string): string | null {
  const t = v.trim();
  if (!t) return '사유을(를) 적어 주세요';
  if (t.length > REASON_MAX) return `사유는 ${REASON_MAX}자까지 적을 수 있습니다`;
  return null;
}

export const isReasonRequired = (status: number, e: { code: string; field?: string }): boolean => status === 400 && e.code === 'VALIDATION_REQUIRED_INPUT' && e.field === 'reason';

/** 안내 — 개인정보 컬럼 수를 알면(400 detail.piiCount · 미리보기 piiCount) 앞에 붙인다 */
export const reasonHintOf = (piiCount?: number | null): string => `${piiCount ? `개인정보 컬럼 ${piiCount}개가 들어 있습니다 — ` : ''}내려받기 기록과 함께 감사 로그에 남습니다`;

export function ReasonDialog({ title, piiCount, onCancel, onOk }: { title: string; piiCount?: number | null; onCancel: () => void; onOk: (reason: string) => void }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const ok = () => {
    const e = reasonError(v);
    setErr(e);
    if (e) {
      document.getElementById('rsn-in')?.focus();
      return;
    }
    onOk(v.trim());
  };
  return (
    <FormDialog
      id="rsn"
      title={title}
      focusId="rsn-in"
      onClose={onCancel}
      foot={
        <>
          <button className="btn" type="button" onClick={onCancel}>
            취소
          </button>
          <button className="btn primary" type="button" onClick={ok}>
            확인
          </button>
        </>
      }
    >
      <p className="caption muted u-mt-0">{reasonHintOf(piiCount)}</p>
      <label htmlFor="rsn-in">
        사유 <b>*</b>
      </label>
      <textarea className="input" id="rsn-in" rows={3} aria-required="true" aria-invalid={err ? true : undefined} aria-describedby={err ? 'rsn-e' : undefined} value={v} onChange={(e) => setV(e.target.value)} />
      <div className="err" id="rsn-e">
        {err}
      </div>
    </FormDialog>
  );
}
