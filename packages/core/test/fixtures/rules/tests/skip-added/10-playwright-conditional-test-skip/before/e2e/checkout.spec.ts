import { expect, test } from '@playwright/test';

test('pays with a saved card', async ({ page }) => {
  await page.goto('/checkout');
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page.getByText('Payment received')).toBeVisible();
});
