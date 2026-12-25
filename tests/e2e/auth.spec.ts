import { expect, signIn, signOut, signUp, test, TEST_PASSWORD } from './fixtures';

test.describe('Public pages & authentication', () => {
  test('landing page renders hero, features and auth links', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /Get started|Start free|Create account/i }).first()).toBeVisible();
    await page.getByRole('link', { name: /Sign in/i }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  });

  test('protected routes redirect to login and return after signing in', async ({ page }) => {
    const user = await signUp(page);
    await signOut(page);

    await page.goto('/campaigns');
    await expect(page).toHaveURL(/\/login$/);
    await page.locator('#email').fill(user.email);
    await page.locator('#password').fill(user.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/campaigns$/);
    await expect(page.getByRole('heading', { name: 'Campaign manager' })).toBeVisible();
  });

  test('invalid login shows an error and keeps the user on the login page', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#email').fill('nobody@example.com');
    await page.locator('#password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText(/Incorrect email or password/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('registration validates fields and rejects a duplicate email', async ({ page }) => {
    await page.goto('/register');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Enter your name (at least 2 characters).')).toBeVisible();
    await expect(page.getByText('Email is required.')).toBeVisible();

    const user = await signUp(page);
    await signOut(page);

    await page.goto('/register');
    await page.locator('#name').fill('Duplicate Person');
    await page.locator('#email').fill(user.email);
    await page.locator('#password').fill(TEST_PASSWORD);
    await page.locator('#confirmPassword').fill(TEST_PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText(/An account with this email already exists/i)).toBeVisible();
  });

  test('forgot password sends a reset email and shows confirmation', async ({ page }) => {
    const user = await signUp(page);
    await signOut(page);
    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { name: /Reset your password|Forgot/i }).first()).toBeVisible();
    await page.locator('#email').fill(user.email);
    await page.getByRole('button', { name: /Send reset/i }).click();
    await expect(page.getByText(/Check your inbox|reset link|sent/i).first()).toBeVisible();
  });

  test('session persists across a full page reload', async ({ page }) => {
    const user = await signUp(page);
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: new RegExp(user.name.split(' ')[0]) }).first()).toBeVisible();
  });

  test('sign in with an existing account works', async ({ page }) => {
    const user = await signUp(page);
    await signOut(page);
    await signIn(page, user.email);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('unknown routes render the 404 page', async ({ page }) => {
    await page.goto('/this-page-does-not-exist');
    await expect(page.getByText('404', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: /skipped/i })).toBeVisible();
  });
});
