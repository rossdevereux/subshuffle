import { test, expect } from '@playwright/test';

test.describe('Training Session Designer & FA Learning Workflow (Issue #53)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'subshuffle_onboarding_state',
        JSON.stringify({ hasCompletedWizard: true, hasSeenTour: true, completedSteps: [] })
      );
    });

    // Seed post-match focus areas, custom tag, and private coach reflection on fix-3 (team-1)
    const seedRes = await page.request.put('/api/fixtures/fix-3/post-match', {
      data: {
        trackingMode: 'full_credit',
        playerMinutes: { p1: 50, p2: 50 },
        improvementFocusAreas: ['throw_ins_kick_ins', 'corners_defending'],
        customFocusAreas: ['Back-post marking'],
        notes: 'Conceded two corners and rushed touchline throw-ins under pressure.',
      },
    });
    expect(seedRes.ok()).toBeTruthy();
  });

  test('displays post-match trends & FA Learning link, generates starter plan, and persists across reload', async ({
    page,
  }) => {
    const trainingFetchPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/teams/') &&
        res.url().includes('/training-sessions') &&
        res.ok()
    );

    await page.goto('/training');
    await trainingFetchPromise;

    const planner = page.getByTestId('training-session-planner');
    await expect(planner).toBeVisible({ timeout: 10000 });

    // Verify England Football Learning official link is present
    const faLink = planner
      .locator('a[href="https://learn.englandfootball.com/sessions"]')
      .first();
    await expect(faLink).toBeVisible();
    await expect(faLink).toHaveAttribute('target', '_blank');

    // Verify seeded post-match improvement areas & coach notes appear in insights panel
    await expect(planner.getByText('Throw-ins / Kick-ins').first()).toBeVisible();
    await expect(planner.getByText('Defending Corners').first()).toBeVisible();
    await expect(
      planner.getByText('Conceded two corners and rushed touchline throw-ins under pressure.')
    ).toBeVisible();

    // Generate FA 4-part starter session and customize title + FA Learning URL
    const generateBtn = planner.getByRole('button', { name: /Generate Starter Session/i });
    await generateBtn.click();

    const uniqueTitle = `E2E Corner & Throw-In Plan ${Date.now().toString().slice(-5)}`;
    await page.locator('#training-session-title').fill(uniqueTitle);

    const firstResourceInput = page.getByLabel('Block 1 resource URL');
    await firstResourceInput.fill('https://learn.englandfootball.com/sessions');

    const savePromise = page.waitForResponse(
      (res) =>
        res.url().includes('/training-sessions') &&
        res.request().method() === 'POST' &&
        res.ok()
    );

    await planner.getByRole('button', { name: /Save Session/i }).click();
    const saveRes = await savePromise;
    const savedSession = await saveRes.json();

    // Assert saved session card appears
    const savedCard = page.getByTestId(`saved-training-session-${savedSession.id}`);
    await expect(savedCard).toBeVisible();
    await expect(savedCard.getByText(uniqueTitle)).toBeVisible();

    // Reload /training (avoid networkidle due to active polling) and verify persistence
    const reloadTrainingPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/teams/') &&
        res.url().includes('/training-sessions') &&
        res.ok()
    );
    await page.reload();
    await reloadTrainingPromise;

    await expect(page.getByTestId(`saved-training-session-${savedSession.id}`)).toBeVisible();
    await expect(page.getByText(uniqueTitle).first()).toBeVisible();

    // Clean up test session via DELETE button
    const deleteResPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/training-sessions/${savedSession.id}`) &&
        res.request().method() === 'DELETE' &&
        res.ok()
    );
    await page
      .getByTestId(`saved-training-session-${savedSession.id}`)
      .getByTitle('Delete training session')
      .click();
    await deleteResPromise;
  });
});
