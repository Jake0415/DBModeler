/**
 * 임시 비밀번호 창 — 목업 settings.html 143 ~ 145 · 735 ~ 737줄, 14-user-account-auth 86줄.
 * 값은 이 창 컴포넌트의 상태에만 둔다(쿼리 · 변경 캐시 · 전역 상태 · 주소 · 저장소 · 로그에 넣지 않는다 — 지시서 9번).
 * 열면 [복사]에 포커스, [닫기] · Esc는 값을 지우고(다시 볼 수 없음) 연 버튼으로 포커스를 돌려준다(연 버튼이 사라졌으면 [비밀번호 초기화] · 저장 버튼).
 * 열린 동안 배경은 inert, Tab 초점은 창 안에서 돈다(TP109-02 · 디자인 가이드 §8). 선택 계정이 바뀌면 화면이 discard()로 값을 지운다.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent } from 'react';
import { inertOutside, trapTab } from '../../shell/modal';
import { useToast } from '../../shell/Toast';

export interface TempPasswordHandle {
  /** 창을 연다 — name = 계정 이름(제목), value = 서버가 한 번 준 임시 비밀번호 */
  open(name: string, value: string): void;
  /** 값을 지우고 창을 닫는다(포커스는 옮기지 않음) — 선택 계정이 바뀔 때 */
  discard(): void;
}

export const TempPasswordDialog = forwardRef<TempPasswordHandle>(function TempPasswordDialog(_props, ref) {
  const [shown, setShown] = useState<{ name: string; value: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const backTo = useRef<HTMLElement | null>(null);
  const toast = useToast();
  useImperativeHandle(
    ref,
    () => ({
      open(name, value) {
        opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
        setShown({ name, value });
      },
      discard() {
        opener.current = null;
        setShown(null);
      },
    }),
    [],
  );
  const open = !!shown;
  useEffect(() => {
    if (!open) return;
    copyRef.current?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      // inert를 뗀 뒤에 포커스를 돌려준다(inert 안 요소는 포커스를 받지 못한다)
      release();
      backTo.current?.focus();
      backTo.current = null;
    };
  }, [open]);
  if (!shown) return null;
  const close = () => {
    setShown(null);
    backTo.current = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('#ua-reset, #uf-save');
    opener.current = null;
  };
  const copy = () => {
    const done = () => toast('임시 비밀번호를 복사했습니다', 'info');
    const manual = () => toast('직접 선택해서 복사하세요', 'info');
    try {
      const p = navigator.clipboard?.writeText(shown.value);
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
          <h3 id="pw-t">임시 비밀번호 · {shown.name}</h3>
        </div>
        <div className="m-body">
          <div className="caption muted u-mb-8">
            이 창을 닫으면 다시 볼 수 없습니다. 본인에게 직접 전달하세요. <b>24시간 안에</b> 첫 로그인하고 새 비밀번호로 바꾸게 안내하세요. 복사했다면 전달 뒤 클립보드를
            비우세요.
          </div>
          <div className="pwbox mono" id="pw-v">
            {shown.value}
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
});
