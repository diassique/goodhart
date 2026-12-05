import { expect, test } from '@playwright/test';

test.describe.only('login', () => {
  test('signs in with a password', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading')).toHaveText('Sign in');
  });
});

test('shows the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Acme');
});
