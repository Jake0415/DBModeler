/**
 * 임시 비밀번호 창 — 목업 settings.html 143 ~ 145 · 735 ~ 737줄, 14-user-account-auth 86줄.
 * 값은 설정 페이지의 발급 보관소(issueVault)에 있고, 이 창은 보관소에 값이 있으면 그려진다(쿼리 · 변경 캐시 · 주소 · 저장소 · 로그에 넣지 않는다 — 지시서 9번).
 * 열면 [복사]에 포커스, [닫기] · Esc는 값을 지우고(다시 볼 수 없음) 연 버튼으로 포커스를 돌려준다(연 버튼이 사라졌으면 [비밀번호 초기화] · 저장 버튼).
 * 열린 동안 배경은 inert, Tab 초점은 창 안에서 돈다(TP109-02 · 디자인 가이드 §8).
 * 창이 보인 뒤 선택 계정이 바뀌면 값을 지우는 것은 화면(SettingsPage)이 한다 — 이 창은 그 계정일 때만 그려진다(TP109-08).
 */
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { inertOutside, trapTab } from '../../shell/modal';
import { useToast } from '../../shell/Toast';

export interface TempPasswordProps {
  /** 창 제목의 계정 이름 — null이면 창 없음 */
  name: string | null;
  /** 서버가 한 번 준 임시 비밀번호 */
  value: string | null;
  /** [닫기] · Esc — 보관소의 값을 지운다 */
  onClose: () => void;
}

export function TempPasswordDialog({ name, value, onClose }: TempPasswordProps) {
  const opener = useRef<HTMLElement | null>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const backTo = useRef<HTMLElement | null>(null);
  const toast = useToast();
  const open = name !== null && value !== null;
  // 열 때 연 곳을 기억하고 [복사]로 — 그린 직후 같은 커밋에서(연 버튼에 아직 포커스가 있을 때)
  useLayoutEffect(() => {
    if (!open) return;
    const a = document.activeElement;
    opener.current = a instanceof HTMLElement && a !== document.body && !boxRef.current?.contains(a) ? a : null;
    copyRef.current?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      // inert를 뗀 뒤에 포커스를 돌려준다(inert 안 요소는 포커스를 받지 못한다)
      release();
      backTo.current?.focus();
      backTo.current = null;
      opener.current = null;
    };
  }, [open]);
  if (!open) return null;
  const close = () => {
    backTo.current = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('#ua-reset, #uf-save');
    onClose();
  };
  const copy = () => {
    const done = () => toast('임시 비밀번호를 복사했습니다', 'info');
    const manual = () => toast('직접 선택해서 복사하세요', 'info');
    try {
      const p = navigator.clipboard?.writeText(value);
      if (p) p.then(done, manual);
      else manual();
    } catch {
      manual();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    trapTab(e, boxRef.current);
  };
  return (
    <div className="overlay open" id="mo-pw" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="pw-t" onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id="pw-t">임시 비밀번호 · {name}</h3>
        </div>
        <div className="m-body">
          <div className="caption muted u-mb-8">
            이 창을 닫으면 다시 볼 수 없습니다. 본인에게 직접 전달하세요. <b>24시간 안에</b> 첫 로그인하고 새 비밀번호로 바꾸게 안내하세요. 복사했다면 전달 뒤 클립보드를
            비우세요.
          </div>
          <div className="pwbox mono" id="pw-v">
            {value}
          </div>
        </div>
        <div className="m-foot">
          <button type="button" className="btn" id="pw-copy" ref={copyRef} onClick={copy}>
            복사
          </button>
          <button type="button" className="btn primary" onClick={close}>
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
