/**
 * 시스템 탭 › 대상 DBMS 행 [영향 미리보기](BH-settings-047 — D-159 ⑨: 이미 있는 naming-preview API로 구현).
 * 목업 settings.html 102줄은 ‘(목업)’ 알림 자리표시라, 지금 편집 중인 명명 템플릿으로 catalogPreviewNaming을 표본 없이 부른다 —
 * 서버가 표본을 골라(계약 설명은 ‘작업본에서’, 지금 구현은 기본 표본 DEFAULT_SAMPLES) 지금 이름 → 바뀐 뒤 이름을 돌려준다. 창에는 바뀌는 이름만(종류 · 지금 · 바뀐 뒤 · 경고) 보인다.
 * 잘못된 템플릿이면 부르지 않고 오류(행 안 미리보기와 같은 검사 — rules namingTemplateErrors).
 */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { NamingPreview } from '@neodb/api-client';
import type { NamingTemplate } from '@neodb/domain';
import { namingTemplateErrors } from '@neodb/rules';
import { useApi } from '../../../context';
import { failureSentence } from '../../../session/failure';
import { inertOutside, trapTab } from '../../../shell/modal';
import { useToast } from '../../../shell/Toast';

const KIND: Readonly<Record<string, string>> = { table: '테이블', pk: 'PK', fk: 'FK', index: '인덱스' };

/** 창의 요약 줄 — 표본 수 · 바뀌는 대상 수 */
export function impactSummary(p: Pick<NamingPreview, 'rows'>): string {
  const samples = new Set(p.rows.map((r) => r.sample)).size;
  if (!samples) return '미리볼 표본이 없습니다';
  const changed = p.rows.filter((r) => r.changed).length;
  return changed ? `표본 ${samples}개 중 이름이 바뀌는 대상 ${changed}개` : `표본 ${samples}개 중 이름이 바뀌는 대상이 없습니다`;
}

/** [영향 미리보기] 버튼 + 결과 창 */
export function NamingImpactButton({ code, template }: { code: string; template: NamingTemplate }) {
  const api = useApi();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<NamingPreview | null>(null);
  const open = async () => {
    if (busy) return;
    const bad = namingTemplateErrors(template);
    if (bad.length) return toast(`영향을 미리볼 수 없습니다 — 명명 템플릿 ${bad[0]!.field.toUpperCase()}: ${bad[0]!.reason}`, 'danger');
    setBusy(true);
    try {
      const r = await api.call('catalogPreviewNaming', { path: { code }, body: { template } });
      if (!r.ok) return toast(failureSentence('영향을 미리보지 못했습니다', r.error), 'danger');
      setShown(r.data);
    } catch {
      toast(failureSentence('영향을 미리보지 못했습니다'), 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className="btn sm" id="sys-impact" aria-busy={busy || undefined} onClick={() => void open()}>
        영향 미리보기
      </button>
      {shown && <ImpactDialog preview={shown} onClose={() => setShown(null)} />}
    </>
  );
}

function ImpactDialog({ preview, onClose }: { preview: NamingPreview; onClose: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const a = document.activeElement;
    const back = a instanceof HTMLElement ? a : null;
    closeRef.current?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      release();
      if (back?.isConnected) back.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  const rows = preview.rows.filter((r) => r.changed);
  return (
    <div className="overlay open" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id={`${id}-t`}>영향 미리보기 — 명명 템플릿</h3>
        </div>
        <div className="m-body">
          <p className="caption u-mt-0" id="imp-sum">
            {impactSummary(preview)}
          </p>
          {rows.length > 0 && (
            <table className="tbl">
              <thead>
                <tr>
                  <th>종류</th>
                  <th>지금</th>
                  <th>바뀐 뒤</th>
                  <th>경고</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.sample}-${r.kind}-${i}`}>
                    <td>{KIND[r.kind] ?? r.kind}</td>
                    <td className="mono">{r.before}</td>
                    <td className="mono">{r.after}</td>
                    <td className="u-warning">{r.warn ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="caption muted">저장하면 다음 DDL 만들기 · 물리 반영부터 적용됩니다.</p>
        </div>
        <div className="m-foot">
          <span className="grow" />
          <button className="btn primary" type="button" ref={closeRef} onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
