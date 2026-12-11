// 모델 트리 도우미(T-P3-706) — 묶음(다이어그램 · 관계 · 제약조건 · 지운 항목 · 용어 · 도메인)은 목업대로 접혀 시작한다.
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080).
import type { Page } from '@playwright/test';

/** 트리의 접힌 묶음을 모두 펼친다(엔터티의 속성은 그대로). 트리가 접혀 있거나 사전 탭이면 하지 않는다 */
export async function expandTreeFolders(p: Page): Promise<void> {
  for (let i = 0; i < 30; i++) {
    const closed = p.locator('#tr-obj .k-folder[aria-expanded="false"]').first();
    if (!(await closed.isVisible())) return;
    await closed.locator('.ttw').click();
  }
}
