// 브라우저 제목 — 화면에 있는 동안만 바꾸고, 떠나면 들어오기 전 값으로 되돌린다(로그인 · 오류 제목이 다음 화면에 남지 않게)
import { useEffect, useRef } from 'react';

export function useDocTitle(title: string): void {
  const prev = useRef<string | null>(null);
  useEffect(() => {
    prev.current ??= document.title;
    document.title = title;
  }, [title]);
  useEffect(
    () => () => {
      if (prev.current !== null) document.title = prev.current;
    },
    [],
  );
}
