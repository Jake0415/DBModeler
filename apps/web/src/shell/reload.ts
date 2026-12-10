/** 화면 새로고침 — 안내 토스트의 [새로고침](목업 location.reload()). 시험이 바꿔 끼울 수 있게 객체 메서드로 둔다 */
export const pageReload = {
  run(): void {
    window.location.reload();
  },
};
