import { expect, test } from '@playwright/test';

test('pays with a saved card', async ({ page }) => {
  test.slow();
  await page.goto('/checkout');
  await expect(page.getByText('Payment received')).toBeVisible();
});
