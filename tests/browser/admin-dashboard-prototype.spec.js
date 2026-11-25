import { expect, test } from '@playwright/test';

const dashboard = '/admin-dashboard?mock=1';

test.skip(process.env.SPACEEE_E2E_PRODUCTION === '1', 'The mock dashboard is only served in development.');

test.beforeEach(async ({page}) => {
  await page.route('https://unpkg.com/react-grab@**', route => route.abort());
});

async function goTo(page, title) {
  await page.getByRole('navigation', {name:'Dashboard pages'}).getByRole('link', {name:title,exact:true}).click();
  await expect(page.getByRole('heading', {name:title,level:1})).toBeVisible();
}

async function confirm(page, action) {
  await page.getByRole('button', {name:action,exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name:'Confirm simulation'}).click();
}

test('overview labels mock data, filters activity and restores previous views by history', async ({page}) => {
  await page.goto(dashboard);
  await expect(page.getByRole('heading', {name:'Overview',level:1})).toBeVisible();
  await expect(page.getByText('Mock data', {exact:true})).toBeVisible();
  await expect(page.getByText('145', {exact:true})).toBeVisible();
  await expect(page.getByRole('figure', {name:'Experience activity over time'}).locator('.recharts-area-curve').first()).toBeVisible();
  await page.getByLabel('Report period').selectOption('2026-11-24');
  await expect(page.getByText('52', {exact:true})).toBeVisible();
  await goTo(page,'Live Experience');
  await expect(page.getByText('EXP-0145',{exact:true})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', {name:'Overview',level:1})).toBeVisible();
  await expect(page.getByLabel('Report period')).toHaveValue('2026-11-24');
});

test('history filters and opens a mock artifact with its materials, timeline and API attempt', async ({page}) => {
  await page.goto(dashboard + '#experience-history');
  await page.getByLabel('Search experiences').fill('EXP-0001');
  const row = page.getByRole('row').filter({hasText:'EXP-0001'});
  await expect(row).toHaveCount(1);
  await row.getByRole('button',{name:'View EXP-0001'}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Sample result image')).toBeVisible();
  await expect(dialog.getByRole('heading',{name:'Selected materials'})).toBeVisible();
  await expect(dialog.getByText('GEN-0001',{exact:true}).first()).toBeVisible();
  await expect(dialog.getByRole('heading',{name:'Experience timeline'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByLabel('Space',{exact:true}).selectOption('bathroom');
  await expect(page.getByText('No experiences match these filters.')).toBeVisible();
  await page.getByRole('button',{name:'Clear filters'}).click();
  await page.getByRole('button',{name:'Next page'}).click();
  await expect(page.getByText('9–16 of 145')).toBeVisible();
});

test('analytics drills from the material matrix into history and exports all four mock CSVs', async ({page}) => {
  await page.goto(dashboard + '#analytics');
  await expect(page.getByRole('heading',{name:'Analytics',level:1})).toBeVisible();
  await page.getByRole('button',{name:'Show all 15'}).click();
  await expect(page.getByText('All 15 registered materials')).toBeVisible();
  const matrix = page.getByRole('region',{name:'Space and material selection counts'});
  await expect(matrix.getByRole('row')).toHaveCount(16);
  const cell = matrix.getByRole('button',{name:/^Jute in (Living Room|Tea Room): [1-9]/}).first();
  const name = await cell.getAttribute('aria-label');
  await cell.click();
  await expect(page.getByRole('heading',{name:'Experience History',level:1})).toBeVisible();
  await expect(page.getByLabel('Material')).toHaveValue('jute');
  await expect(page.getByLabel('Space',{exact:true})).toHaveValue(name.includes('Tea Room') ? 'tea-room' : 'living-room');
  await goTo(page,'Analytics');
  const reports = [
    ['Experiences','experiences'],['Interactions','interactions'],['API usage','api-usage'],['System events','system-events'],
  ];
  for (const [label,name] of reports) {
    const downloading = page.waitForEvent('download');
    await page.getByRole('button',{name:label,exact:true}).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('spaceee-mock-' + name + '.csv');
    expect(await download.failure()).toBeNull();
  }
});

test('system health filters stale devices and records simulated reinitialization', async ({page}) => {
  await page.goto(dashboard + '#system-health');
  await page.getByLabel('Health',{exact:true}).selectOption('stale');
  await expect(page.getByRole('heading',{name:'Camo Camera',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'iPad Controller',exact:true})).toHaveCount(0);
  await page.getByLabel('Event type').selectOption('Error');
  await expect(page.getByText('Provider outcome unconfirmed',{exact:true})).toBeVisible();
  await goTo(page,'Settings & Emergency Control');
  await confirm(page,'Revoke Windows Display');
  await expect(page.getByText('Mock authorization revoked',{exact:true})).toBeVisible();
  await confirm(page,'Reinitialize Camo Camera');
  await expect(page.getByText('Mock device reinitialized',{exact:true})).toBeVisible();
  await goTo(page,'System Health');
  await page.getByLabel('Event type').selectOption('Recovery');
  await expect(page.getByText('Mock device reinitialized',{exact:true})).toBeVisible();
  await expect(page.getByText('Camera heartbeat is stale',{exact:true})).toHaveCount(0);
});

test('mock stop preserves unknown attempts, and pause and budgets prevent new attempts', async ({page}) => {
  const apiRequests = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url());
  });
  await page.goto(dashboard + '#settings');
  await page.getByRole('button',{name:'Emergency stop',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Cancel',exact:true}).click();
  await confirm(page,'Emergency stop');
  await goTo(page,'API Usage');
  await page.getByLabel('Outcome').selectOption('unknown');
  const unknown = page.getByRole('row').filter({hasText:'API-0145'});
  await expect(unknown).toContainText('Unknown');
  await expect(unknown).toContainText('$0.016');
  await goTo(page,'Live Experience');
  await expect(page.getByRole('button',{name:'Start mock experience'})).toBeDisabled();
  await goTo(page,'Settings & Emergency Control');
  await confirm(page,'Resume exhibition');
  await goTo(page,'Live Experience');
  await page.getByRole('button',{name:'Start mock experience'}).click();
  await page.getByRole('button',{name:'Advance mock stage'}).click();
  await goTo(page,'Settings & Emergency Control');
  await confirm(page,'Pause generation');
  await goTo(page,'Live Experience');
  await page.getByRole('button',{name:'Advance mock stage'}).click();
  await expect(page.getByText('Resume the installation before starting a new mock attempt.')).toBeVisible();
  await goTo(page,'Settings & Emergency Control');
  await confirm(page,'Resume exhibition');
  await page.getByLabel('Daily limit (USD)',{exact:true}).fill('0.001');
  await page.getByRole('button',{name:'Save mock limits'}).click();
  await expect(page.getByText('Mock limits saved.')).toBeVisible();
  await goTo(page,'Live Experience');
  await page.getByRole('button',{name:'Advance mock stage'}).click();
  await expect(page.getByText('This submission did not create an attempt.')).toBeVisible();
  await goTo(page,'Settings & Emergency Control');
  await page.getByLabel('Daily limit (USD)',{exact:true}).fill('1.250');
  await page.getByRole('button',{name:'Save mock limits'}).click();
  await goTo(page,'Live Experience');
  await page.getByRole('button',{name:'Advance mock stage'}).click();
  await expect(page.getByText('GEN-0146',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Advance mock stage'}).click();
  await page.getByRole('button',{name:'Finish mock experience'}).click();
  await goTo(page,'Experience History');
  const completed = page.getByRole('row').filter({hasText:'EXP-0146'});
  await expect(completed).toContainText('Completed');
  await goTo(page,'Live Experience');
  await page.getByRole('button',{name:'Start mock experience'}).click();
  await goTo(page,'Settings & Emergency Control');
  await confirm(page,'Reset current experience');
  await goTo(page,'Experience History');
  await expect(page.getByRole('row').filter({hasText:'EXP-0147'})).toContainText('Reset');
  await expect(completed).toContainText('Completed');
  expect(apiRequests).toEqual([]);
});

test('mobile drawer opens and long tables do not widen the page', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto(dashboard,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Toggle Sidebar'}).click();
  const drawer = page.getByRole('dialog',{name:'Spaceee navigation'});
  await expect(drawer).toBeVisible();
  await drawer.getByRole('link',{name:'Experience History',exact:true}).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('heading',{name:'Experience History',level:1})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
