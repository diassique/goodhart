import { expect, test } from '@playwright/test';

test.describe.configure({ retries: 3 });

test('finds a product', async ({ page }) => {
  await page.goto('/search?q=lamp');
  await expect(page.getByRole('listitem')).toHaveCount(3);
});
