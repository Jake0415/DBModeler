import { expect, type Page } from '@playwright/test';

const schema = 'QA_MS_CATALOG';

export type CatalogSetup = 'catalog-with-snapshot' | 'catalog-without-snapshot';

export async function prepareCatalogSource(admin: Page, url: string, setup: CatalogSetup) {
  // ERP의 서로 다른 원천을 사용해 두 상태의 판이 서로 영향을 주지 않게 한다.
  const environment = setup === 'catalog-with-snapshot' ? '검증' : '개발';
  const sourceName = `${environment} · ${schema}`;
  await admin.goto(url);
  const source = admin.getByRole('combobox', { name: '수집 원천' });
  if (!(await source.getByRole('option', { name: sourceName, exact: true }).count())) {
    await admin.getByRole('button', { name: '원천 관리', exact: true }).click();
    const newSource = admin.getByRole('button', { name: '새 원천', exact: true });
    if (await newSource.isVisible()) await newSource.click();
    await admin.getByLabel('환경', { exact: true }).selectOption({ label: environment });
    await admin.getByLabel(/^대상 스키마/).fill(schema);
    await admin.getByRole('button', { name: '원천 만들기', exact: true }).click();
  }
  const option = source.getByRole('option', { name: sourceName, exact: true });
  await expect(option).toHaveCount(1);
  const id = await option.getAttribute('value');
  if (!id) throw new Error(`시험 원천 ID 없음: ${sourceName}`);
  return id;
}

export async function prepareCatalogSnapshot(page: Page) {
  const collect = page.getByRole('tab', { name: '수집', exact: true });
  const history = page.getByRole('tab', { name: /^수집 이력(?: \d+)?$/ });
  await history.click();
  const empty = page.getByText('아직 수집한 판이 없습니다', { exact: true });
  const table = page.getByRole('columnheader', { name: '수집 시각', exact: true });
  await expect(empty.or(table)).toBeVisible();
  if (await empty.isVisible()) {
    await collect.click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '파일 고르기', exact: true }).click();
    const files = {
      tables: `SCHEMA_NAME,TABLE_NAME,TABLE_TYPE\n${schema},QA_TABLE,TABLE\n`,
      columns: `SCHEMA_NAME,TABLE_NAME,COLUMN_NAME,DATA_TYPE\n${schema},QA_TABLE,ID,INTEGER\n`,
      constraints: `SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME\n${schema},QA_TABLE,QA_PK,P,ID\n`,
    };
    await (await chooser).setFiles(Object.entries(files).map(([name, csv]) => ({
      name: `${name}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv),
    })));
    await page.getByRole('button', { name: '판으로 저장', exact: true }).click();
    await page.getByRole('dialog', { name: '판으로 저장' }).getByRole('button', { name: '판으로 저장', exact: true }).click();
    await expect(table).toBeVisible();
  }
  await collect.click();
}
