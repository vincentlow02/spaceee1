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

test('the gallery waits for entry and expands the selected card into the existing workspace',async ({page}) => {
  await page.goto('/');
  const gallery=page.getByRole('region',{name:'空間を選択'});
  await expect(gallery.getByRole('article')).toHaveCount(6);
  await gallery.getByRole('button',{name:'寝室を選択'}).click();
  const entry=gallery.getByRole('button',{name:'寝室に入る'}).last();
  await expect(entry).toBeVisible();
  await expect(page.getByRole('button',{name:'Add material at position 1'})).toHaveCount(0);
  await entry.press('Enter');
  await expect(gallery).toHaveAttribute('data-entering','true');
  await expect(page.locator('[data-expanded="true"][aria-hidden="true"]')).toBeAttached();
  await expect(page.getByRole('button',{name:'Add material at position 1'})).toBeVisible();
  await page.getByRole('button',{name:'Change selected space, current Bedroom'}).click();
  await expect(gallery).toBeVisible();
  await expect(entry).toBeVisible();
});

test('the mobile entry works by touch with reduced motion',async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  const gallery=page.getByRole('region',{name:'空間を選択'});
  const entry=gallery.getByRole('button',{name:'リビングに入る'}).last();
  await expect(entry).toBeInViewport();
  expect(await page.locator('main').evaluate(element=>element.scrollWidth)).toBe(390);
  await page.evaluate(()=>{
    window.observedExpansion=false;
    new MutationObserver(records=>{
      if (records.some(record=>[...record.addedNodes].some(node=>
        node instanceof Element && node.matches('[data-expanded][aria-hidden="true"]')))) window.observedExpansion=true;
    }).observe(document.body,{childList:true,subtree:true});
  });
  await entry.tap();
  await expect(page.getByRole('button',{name:'Add material at position 1'})).toBeVisible();
  await expect(gallery).toHaveCount(0);
  expect(await page.evaluate(()=>window.observedExpansion)).toBe(false);
});
