import { test, expect } from '@playwright/test';

test.describe('Live Match Persistence & Synchronization Suite (Issue #14)', () => {
  test.beforeEach(async ({ page }) => {
    const todayStr = new Date().toISOString().split('T')[0];
    await page.request.put('/api/fixtures/fix-3', {
      data: { date: todayStr, status: 'Upcoming' },
    });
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

  test('persists running match timer and elapsed seconds across page refresh', async ({ page }) => {
    // 1. Open Live Match modal
    const liveBtn = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtn).toBeVisible({ timeout: 10000 });
    await liveBtn.click();

    const modal = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    await expect(modal).toBeVisible();

    // Ensure clean stopped timer state before test run
    const resetBtn = modal.locator('button[title*="Reset Match Stopwatch"]');
    await resetBtn.click();

    // Start timer button should be visible
    const startTimerBtn = modal.getByRole('button', { name: /Start Timer/i });
    await expect(startTimerBtn).toBeVisible();

    // 2. Start the timer
    await startTimerBtn.click();

    // The button should now switch to "Pause Timer"
    const pauseTimerBtn = modal.getByRole('button', { name: /Pause Timer/i });
    await expect(pauseTimerBtn).toBeVisible();

    // 3. Wait for timer to tick past 00:01
    await page.waitForTimeout(2200);

    // 4. Hard reload page to simulate browser refresh, dead battery, or phone app switch
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/fixtures?teamId=') && r.ok()),
      page.reload(),
    ]);

    // Re-open Live Match modal
    const liveBtnAfterReload = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtnAfterReload).toBeVisible({ timeout: 10000 });
    await liveBtnAfterReload.click();

    const modalReload = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    await expect(modalReload).toBeVisible();

    // 5. Verify timer is still running and button says "Pause Timer" (not reset to "Start Timer")
    await expect(modalReload.getByRole('button', { name: /Pause Timer/i })).toBeVisible({ timeout: 5000 });

    // 6. Pause timer
    await modalReload.getByRole('button', { name: /Pause Timer/i }).click();
    await expect(modalReload.getByRole('button', { name: /Start Timer/i })).toBeVisible();

    // 7. Verify paused state survives page reload
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/fixtures?teamId=') && r.ok()),
      page.reload(),
    ]);

    const liveBtnAfterPause = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtnAfterPause).toBeVisible({ timeout: 10000 });
    await liveBtnAfterPause.click();

    const modalPaused = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    // Still paused, not running
    await expect(modalPaused.getByRole('button', { name: /Start Timer/i })).toBeVisible();
  });

  test('persists in-match substitutions to the database and sub log across page reload', async ({ page }) => {
    // 1. Open Live Match modal
    const liveBtn = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtn).toBeVisible({ timeout: 10000 });
    await liveBtn.click();

    const modal = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    await expect(modal).toBeVisible();

    // 2. Perform 1-Tap Sideline Substitution
    const offSelect = modal.locator('select').first();
    const onSelect = modal.locator('select').nth(1);

    await expect(offSelect).toBeVisible();
    await expect(onSelect).toBeVisible();

    // Select the first real available options (index 1)
    await offSelect.selectOption({ index: 1 });
    await onSelect.selectOption({ index: 1 });

    const confirmSubBtn = modal.getByRole('button', { name: /Confirm Substitution Now/i });
    await expect(confirmSubBtn).toBeEnabled();
    await confirmSubBtn.click();

    // 3. Verify sub log appears
    await expect(modal.getByText(/Match Sub Log:/i)).toBeVisible();
    await expect(modal.locator('text=OFF:').first()).toBeVisible();

    // 4. Hard reload page to verify persistence
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/fixtures?teamId=') && r.ok()),
      page.reload(),
    ]);

    // Re-open modal
    const liveBtnReload = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtnReload).toBeVisible();
    await liveBtnReload.click();

    const modalReload = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    // 5. Sub Log must STILL be visible after reload
    await expect(modalReload.getByText(/Match Sub Log:/i)).toBeVisible({ timeout: 5000 });
    await expect(modalReload.locator('text=OFF:').first()).toBeVisible();
  });

  test('tracks independent period timers and preserves active period across reload', async ({ page }) => {
    // 1. Open Live Match modal
    const liveBtn = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtn).toBeVisible({ timeout: 10000 });
    await liveBtn.click();

    const modal = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    await expect(modal).toBeVisible();

    // 2. Switch to Half 2
    const half2Btn = modal.getByRole('button', { name: /^Half 2$/i });
    await expect(half2Btn).toBeVisible();
    await half2Btn.click();

    // Half 2 should be highlighted active
    await expect(half2Btn).toHaveClass(/bg-sky-600/);

    // 3. Reload page
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/fixtures?teamId=') && r.ok()),
      page.reload(),
    ]);

    // 4. Re-open Live Match modal
    const liveBtnReload = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtnReload).toBeVisible();
    await liveBtnReload.click();

    const modalAfter = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    // Half 2 should still be the active period
    const half2BtnAfter = modalAfter.getByRole('button', { name: /^Half 2$/i });
    await expect(half2BtnAfter).toHaveClass(/bg-sky-600/);
  });

  test('restarts next rotation buzzer without stopping match clock and persists anchor across reload (Issue #50)', async ({ page }) => {
    const liveBtn = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtn).toBeVisible({ timeout: 10000 });
    await liveBtn.click();

    const modal = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    await expect(modal).toBeVisible();

    // Ensure clean Half 1 stopped state
    await modal.getByRole('button', { name: /^Half 1$/i }).click();
    await modal.locator('button[title*="Reset Match Stopwatch"]').click();

    // Start stopwatch and wait past 00:01
    await modal.getByRole('button', { name: /Start Timer/i }).click();
    await expect(modal.getByRole('button', { name: /Pause Timer/i })).toBeVisible();
    await page.waitForTimeout(2200);

    // Click Restart Buzzer and wait for live-state persistence
    const restartBtn = modal.getByRole('button', { name: /Restart Next Rotation Buzzer/i });
    await expect(restartBtn).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/live-state') && r.request().method() === 'PUT'),
      restartBtn.click(),
    ]);

    // Main stopwatch must STILL be running (Pause Timer visible) and anchor feedback recorded
    await expect(modal.getByRole('button', { name: /Pause Timer/i })).toBeVisible();
    await expect(modal.getByText(/Reset at 00:\d{2}/)).toBeVisible({ timeout: 5000 });

    // Reload and verify anchor & running state persisted
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/fixtures?teamId=') && r.ok()),
      page.reload(),
    ]);
    const liveBtnAfterReload = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtnAfterReload).toBeVisible({ timeout: 10000 });
    await liveBtnAfterReload.click();

    const modalReload = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    await expect(modalReload).toBeVisible();
    await expect(modalReload.getByRole('button', { name: /Pause Timer/i })).toBeVisible({ timeout: 5000 });
    await expect(modalReload.getByText(/Reset at 00:\d{2}/)).toBeVisible({ timeout: 5000 });

    // Clean up: pause & reset timer
    await modalReload.getByRole('button', { name: /Pause Timer/i }).click();
    await modalReload.locator('button[title*="Reset Match Stopwatch"]').click();
  });

  test('reconfigures sub schedule inline without leaving Live Match and handles Escape (Issue #50)', async ({ page }) => {
    const liveBtn = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtn).toBeVisible({ timeout: 10000 });
    await liveBtn.click();

    const modal = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    await expect(modal).toBeVisible();

    await modal.getByRole('button', { name: /^Half 1$/i }).click();
    await modal.locator('button[title*="Reset Match Stopwatch"]').click();

    // Start stopwatch so we verify reconfiguring does not stop the clock
    await modal.getByRole('button', { name: /Start Timer/i }).click();
    await expect(modal.getByRole('button', { name: /Pause Timer/i })).toBeVisible();

    // Open inline schedule configurator
    await modal.getByRole('button', { name: /Configure Schedule/i }).click();
    const configPanel = modal.getByTestId('live-schedule-config-panel');
    await expect(configPanel).toBeVisible();

    // Pressing Escape should close ONLY the configurator, keeping LiveMatchModal open
    await page.keyboard.press('Escape');
    await expect(configPanel).toBeHidden();
    await expect(modal).toBeVisible();

    // Re-open configurator, select 5m interval, and apply new schedule
    await modal.getByRole('button', { name: /Configure Schedule/i }).click();
    await expect(configPanel).toBeVisible();

    await configPanel.getByRole('button', { name: /^5m$/ }).click();
    const applyBtn = configPanel.getByRole('button', { name: /Apply New Schedule/i });
    await expect(applyBtn).toBeEnabled({ timeout: 5000 });
    await applyBtn.click();

    await expect(configPanel).toBeHidden();
    await expect(modal).toBeVisible();
    // Clock is still running and Next Window Min 5' is active
    await expect(modal.getByRole('button', { name: /Pause Timer/i })).toBeVisible();
    await expect(modal.getByText(/Next Window: Min 5'/)).toBeVisible({ timeout: 5000 });

    // Clean up: pause & reset timer
    await modal.getByRole('button', { name: /Pause Timer/i }).click();
    await modal.locator('button[title*="Reset Match Stopwatch"]').click();
  });

  test('displays full OFF and ON player names on separate lines without truncation on mobile (Issue #52)', async ({ page }) => {
    const liveBtn = page.locator('header button[title*="Pitchside stopwatch"]').first();
    await expect(liveBtn).toBeVisible({ timeout: 10000 });
    await liveBtn.click();

    const modal = page.locator('div.fixed.inset-0:has-text("Sideline Live Match")');
    await expect(modal).toBeVisible();

    await modal.getByRole('button', { name: /^Half 1$/i }).click();

    // Ensure scheduled subs exist (apply 5m schedule inline if none are currently queued)
    const scheduledPlayersBlock = modal.getByTestId('scheduled-sub-players').first();
    if ((await modal.getByTestId('scheduled-sub-players').count()) === 0) {
      await modal.getByRole('button', { name: /Configure Schedule/i }).click();
      const configPanel = modal.getByTestId('live-schedule-config-panel');
      await configPanel.getByRole('button', { name: /^5m$/ }).click();
      await configPanel.getByRole('button', { name: /Apply New Schedule/i }).click();
    }

    await expect(scheduledPlayersBlock).toBeVisible({ timeout: 5000 });
    const offLine = scheduledPlayersBlock.locator('> div').nth(0);
    const onLine = scheduledPlayersBlock.locator('> div').nth(1);

    await expect(offLine).toContainText(/OFF:/);
    await expect(onLine).toContainText(/ON:/);

    // Verify neither line uses CSS ellipsis/nowrap truncation or horizontal clipping
    for (const line of [offLine, onLine]) {
      const metrics = await line.evaluate((el) => {
        const style = window.getComputedStyle(el);
        return {
          textOverflow: style.textOverflow,
          whiteSpace: style.whiteSpace,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
        };
      });
      expect(metrics.textOverflow).not.toBe('ellipsis');
      expect(metrics.whiteSpace).not.toBe('nowrap');
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
    }

    // Verify ON line is stacked below OFF line (separate lines)
    const offBox = await offLine.boundingBox();
    const onBox = await onLine.boundingBox();
    expect(offBox).not.toBeNull();
    expect(onBox).not.toBeNull();
    expect(onBox!.y).toBeGreaterThanOrEqual(offBox!.y + offBox!.height - 1);
  });
});
