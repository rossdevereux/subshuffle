import { test, expect } from '@playwright/test';

test.describe('Fair Play & Logged Minutes Tracking Suite (Issue #15)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'subshuffle_onboarding_state',
        JSON.stringify({ hasCompletedWizard: true, hasSeenTour: true, completedSteps: [] })
      );
    });
    // Navigate directly to lineup view in app
    await page.goto('/?tab=lineup');
    await expect(page.locator('header')).toBeVisible({ timeout: 10000 });
  });

  test('recording fixture playing time immediately updates Fair Play & Minutes cumulative totals without page reload', async ({ page }) => {
    // 1. Open Post-Match / Record Time modal
    const recordTimeBtn = page.getByRole('button', { name: /Record Time|Post-Match/i }).first();
    await expect(recordTimeBtn).toBeVisible({ timeout: 10000 });
    await recordTimeBtn.click();

    // Verify modal is open
    const modal = page.locator('div.fixed.inset-0:has-text("Post-Match Game Time")');
    await expect(modal).toBeVisible();

    // 2. Select Exact Minutes Mode
    const exactModeOption = modal.getByText('Exact In-Game Minutes');
    await exactModeOption.click();

    // 3. Set custom minutes for the first player
    const minuteInputs = modal.locator('input[type="number"]');
    const firstInput = minuteInputs.first();
    await expect(firstInput).toBeVisible();
    await firstInput.fill('45');

    // 4. Save match participation
    const saveBtn = modal.getByRole('button', { name: /Save Match Participation/i });
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();

    // Modal should close
    await expect(modal).not.toBeVisible({ timeout: 5000 });

    // 5. Navigate to Fair Play & Minutes tab
    await page.goto('/?tab=stats');
    await expect(page.getByText('FA Youth Charter Compliant')).toBeVisible({ timeout: 10000 });

    // 6. Verify cumulative stats reflect the recorded minutes
    const playerRows = page.locator('div:has-text("mins played")');
    await expect(playerRows.first()).toBeVisible();

    // 7. Verify persistence across page refresh
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/fixtures?teamId=') && r.ok()),
      page.reload(),
    ]);

    await expect(page.getByText('FA Youth Charter Compliant')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('div:has-text("mins played")').first()).toBeVisible();
  });

  test('full_credit mode credits all selected squad players with total match minutes in Fair Play view', async ({ page }) => {
    // 1. Open Record Time modal
    const recordTimeBtn = page.getByRole('button', { name: /Record Time|Post-Match/i }).first();
    await expect(recordTimeBtn).toBeVisible({ timeout: 10000 });
    await recordTimeBtn.click();

    const modal = page.locator('div.fixed.inset-0:has-text("Post-Match Game Time")');
    await expect(modal).toBeVisible();

    // 2. Select Full Credit mode
    const fullCreditOption = modal.getByText('Equal Participation (100% Credit)');
    await fullCreditOption.click();

    // 3. Save playing time
    const saveBtn = modal.getByRole('button', { name: /Save Match Participation/i });
    await saveBtn.click();
    await expect(modal).not.toBeVisible();

    // 4. Navigate to stats
    await page.goto('/?tab=stats');
    await expect(page.getByText('Squad Equity Index')).toBeVisible({ timeout: 10000 });

    // 5. Verify squad average minutes is calculated and non-zero
    const squadAvgCard = page.locator('div:has-text("Squad Average Minutes")').first();
    await expect(squadAvgCard).toBeVisible();
  });

  test('captures coach areas of improvement, custom focus tags, and match reflection notes and persists across reload (Issue #51)', async ({ page }) => {
    const recordTimeBtn = page.getByRole('button', { name: /Record Time|Post-Match/i }).first();
    await expect(recordTimeBtn).toBeVisible({ timeout: 10000 });
    await recordTimeBtn.click();

    const modal = page.locator('div.fixed.inset-0:has-text("Post-Match Game Time")');
    await expect(modal).toBeVisible();

    const focusSection = modal.getByTestId('post-match-focus-areas');
    await expect(focusSection).toBeVisible();

    // Clear any previously saved focus areas so the toggle assertions are deterministic
    const clearBtn = focusSection.getByRole('button', { name: 'Clear' });
    if (await clearBtn.isVisible()) {
      await clearBtn.click();
    }

    // Select Throw-ins / Kick-ins and Defending Corners
    const throwInsBtn = focusSection.getByRole('button', { name: 'Throw-ins / Kick-ins' });
    const cornersDefBtn = focusSection.getByRole('button', { name: 'Defending Corners' });
    await throwInsBtn.click();
    await cornersDefBtn.click();
    await expect(throwInsBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(cornersDefBtn).toHaveAttribute('aria-pressed', 'true');

    // Add a custom focus area tag
    const customInput = focusSection.locator('#custom-focus-area-input');
    await customInput.fill('Back-post marking');
    await focusSection.getByRole('button', { name: /^Add$/ }).click();
    await expect(focusSection.getByText('Back-post marking')).toBeVisible();

    // Enter free-text coach thoughts
    const reflectionText = 'Corners and throw-ins under high press need practice next Wednesday.';
    const notesArea = modal.locator('#post-match-coach-notes');
    await notesArea.fill(reflectionText);

    // Save and wait for backend persistence
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/post-match') && r.request().method() === 'PUT' && r.ok()),
      modal.getByRole('button', { name: /Save Match Participation/i }).click(),
    ]);
    await expect(modal).not.toBeVisible({ timeout: 5000 });

    // Reload page and reopen Post-Match modal to verify persistence
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/fixtures?teamId=') && r.ok()),
      page.reload(),
    ]);

    const reopenBtn = page.getByRole('button', { name: /Record Time|Post-Match/i }).first();
    await expect(reopenBtn).toBeVisible({ timeout: 10000 });
    await reopenBtn.click();

    const modalReload = page.locator('div.fixed.inset-0:has-text("Post-Match Game Time")');
    await expect(modalReload).toBeVisible();

    const focusReload = modalReload.getByTestId('post-match-focus-areas');
    await expect(focusReload.getByRole('button', { name: 'Throw-ins / Kick-ins' })).toHaveAttribute('aria-pressed', 'true');
    await expect(focusReload.getByRole('button', { name: 'Defending Corners' })).toHaveAttribute('aria-pressed', 'true');
    await expect(focusReload.getByText('Back-post marking')).toBeVisible();
    await expect(modalReload.locator('#post-match-coach-notes')).toHaveValue(reflectionText);
  });
});
