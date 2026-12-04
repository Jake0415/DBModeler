import { test } from '@playwright/test';

// 시나리오 파일 또는 describe 시작에 등록한다. 같은 DB를 쓰는 묶음은 차례로 실행한다.
export function resetScenarioBeforeAll(): void {
  test.beforeAll('시나리오 DB를 시드 TEMPLATE에서 복원', async () => {
    const { resetScenarioDb } = await import('../../scripts/e2e-db-reset-lib.mjs');
    await resetScenarioDb();
  });
}
