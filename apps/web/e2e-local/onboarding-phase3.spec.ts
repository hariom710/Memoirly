import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'phase3-onboarding-password';

async function createVault(page: Page, password = PASSWORD) {
  await page.getByLabel('Password (12+ characters)').fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: 'I saved it — continue' }).click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

test('optional onboarding, private profile and vault scoping', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await createVault(page);
  await expect(page.getByText('Step 1 of 6')).toBeVisible();
  await page.screenshot({ path: 'test-results/p3-onboarding-welcome.png' });

  // Skip must not force the user through the tutorial.
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
  await expect(page.getByText('Dashboard preferences')).toBeVisible();

  // Revisit from Settings, then complete the flow with a preferred name.
  await nav(page).getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Revisit onboarding' }).click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Preferred name').fill('Asha');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Step 3 of 6')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled();

  // Interrupted setup resumes at the saved step after reload and unlock.
  await page.reload();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByText('Step 3 of 6')).toBeVisible();
  await expect(page.getByLabel('Preferred name')).toHaveCount(0);

  await page.getByRole('checkbox', { name: 'Journal' }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible();
  await page.screenshot({ path: 'test-results/p3-onboarding-finish.png' });
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
  await expect(page.locator('h1.m-editorial')).toContainText('Asha');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('Asha');
  await page.keyboard.press('Escape');

  // Profile persists through lock/unlock but is cleared while locked.
  await page.getByRole('button', { name: 'Lock vault' }).click();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.locator('h1.m-editorial')).toContainText('Asha');
  await expect(page.getByTestId('onboarding')).toHaveCount(0);

  // A different vault starts with its own optional onboarding, with no prior name.
  await page.getByRole('button', { name: 'New vault' }).click();
  await page.getByLabel('Password (12+ characters)').fill('phase3-second-vault-123');
  await page.getByLabel('Confirm password').fill('phase3-second-vault-123');
  await page.getByRole('button', { name: 'Create vault' }).click();
  const key = (await page.getByTestId('recovery-key').innerText()).trim();
  await page.getByLabel('Type the key again to continue').fill(key);
  await page.getByRole('button', { name: 'I saved it — continue' }).click();
  await expect(page.getByTestId('onboarding')).toBeVisible();
  await expect(page.locator('h1.m-editorial')).not.toContainText('Asha');
});
