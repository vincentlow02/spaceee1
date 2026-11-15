import {expect,test} from '@playwright/test';

test.use({hasTouch:true});

test.beforeEach(async ({page,baseURL}) => {
  await page.route('**/*',route => {
    const {origin,pathname}=new URL(route.request().url());
    if (origin!==new URL(baseURL).origin || pathname.startsWith('/api/')) return route.abort();
    return route.continue();
  });
  await page.addInitScript(() => sessionStorage.setItem('spaceee-auth-prompt-dismissed','true'));
});

test('the intro waits for Enter and fades into the existing workspace',async ({page}) => {
  await page.goto('/');
  const entry=page.getByRole('link',{name:'Enter to Explore'});
  await expect(entry).toBeVisible();
  const canvas=page.locator('[data-leaving]');
  await expect(canvas).toHaveAttribute('data-leaving','false');
  await expect(page.getByRole('button',{name:'Add material at position 1'})).toHaveCount(0);

  // Wait past the transition duration without an entry action.
  await page.waitForTimeout(650);
  await expect(page).toHaveURL(/\/$/);
  await page.keyboard.press('Enter');
  await expect(canvas).toHaveAttribute('data-leaving','true');
  await expect(canvas).toHaveCSS('animation-duration','0.6s');
  await expect(page).toHaveURL(/\/space-selection$/);
  await page.getByRole('button',{name:'Select Living Room',exact:true}).click();
  await page.locator('[data-selected="true"]').getByRole('button',{name:'Enter Space'}).click();
  await expect(page.getByRole('button',{name:'Add material at position 1'})).toBeVisible();

  await page.goBack();
  await expect(entry).toBeVisible();
  await expect(canvas).toHaveAttribute('data-leaving','false');
});

test('the mobile entry works by touch with reduced motion',async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  const entry=page.getByRole('link',{name:'Enter to Explore'});
  await expect(entry).toBeInViewport();
  expect(await page.locator('main').evaluate(element=>element.scrollWidth)).toBe(390);
  const exitAnimations=[];
  await page.exposeFunction('recordIntroExit',name=>exitAnimations.push(name));
  await page.evaluate(() => document.querySelector('[data-leaving]').addEventListener('animationstart',
    event => window.recordIntroExit(event.animationName)));

  await entry.tap();
  await expect(page).toHaveURL(/\/space-selection$/);
  expect(exitAnimations).toEqual([]);
});
