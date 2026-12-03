/**
 * 로그인 비밀번호 임시 보관 — 임시 비밀번호 변경(authChangePassword는 current 필수)에 쓰려고 로그인 화면 컴포넌트의 ref에만 둔다
 * (조정자 판정 2026-12-03). 상태 · 캐시 · 저장소 · 주소 · 로그에 넣지 않는다 — 비공개 필드라 글자 변환 · JSON · 열거로 나오지 않는다.
 * 변경 성공 · 로그인 단계로 돌아감 · 화면 떠남(unmount)에서 바로 clear().
 */
export class TransientSecret {
  #value: string | null = null;

  set(v: string): void {
    this.#value = v;
  }

  get(): string | null {
    return this.#value;
  }

  clear(): void {
    this.#value = null;
  }

  toString(): string {
    return '[TransientSecret]';
  }
}
