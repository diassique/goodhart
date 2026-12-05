import { expect, test } from '@playwright/test';

test('uploads a large file', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/upload');
  await page.setInputFiles('input[type=file]', 'fixtures/big.zip');
  await expect(page.getByText('Upload complete')).toBeVisible();
});
