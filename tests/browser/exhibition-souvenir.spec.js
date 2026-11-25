import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test,expect} from '@playwright/test';

const image=readFileSync(new URL('../../public/space-selection/tea-room.jpg',import.meta.url));
const sha256=createHash('sha256').update(image).digest('hex');
const endpoint='**/api/exhibition/mobile-download?*';
const headers={
  'Content-Type':'image/jpeg',
  'Content-Disposition':'inline; filename="spaceee-space.jpg"',
  'X-Spaceee-Space-Type':'tea-room',
  'X-Spaceee-Material-Ids':'jute,cork,wool-felt-01',
};

test.use({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2});

test('mobile page shares only the unmodified original, even after cancelling the share sheet',async({page})=>{
  let requests=0;
  const pending=Promise.withResolvers();
  await page.addInitScript(()=>{
    window.sharedFiles=[];
    Object.defineProperty(navigator,'canShare',{value:({files})=>files.length===1});
    Object.defineProperty(navigator,'share',{value:async({files})=>{
      const [file]=files;
      const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
      const hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
      window.sharedFiles.push({name:file.name,type:file.type,hash});
      if (window.sharedFiles.length===1) throw new DOMException('Cancelled','AbortError');
    }});
  });
  await page.route(endpoint,async route=>{
    const url=new URL(route.request().url());
    expect(url.searchParams.get('view')).toBe('inline');
    requests++;
    await pending.promise;
    await route.fulfill({headers,body:image});
  });
  const downloads=[];
  page.on('download',download=>downloads.push(download));

  await page.goto('/souvenir?token=mock-valid');
  await expect(page.getByRole('heading',{name:'あなたの空間を、思い出に。'})).toBeVisible();
  await expect(page.getByText('選んだ素材から生まれた空間を、展示の記念に。')).toBeVisible();
  const save=page.getByRole('button',{name:'写真に保存する'});
  await expect(save).toBeDisabled();
  pending.resolve();
  const artwork=page.getByRole('img',{name:'Tea Roomの作品画像'});
  await expect(artwork).toBeVisible();
  await expect(page.getByRole('banner')).toHaveText('Spaceee');
  await expect(page.getByRole('banner').locator('img')).toBeVisible();
  const materials=page.getByLabel('選択した素材');
  await expect(materials.getByRole('img')).toHaveCount(3);
  for (const name of ['黄麻','天然コルク','羊毛フェルト']) await expect(materials.getByText(name,{exact:true})).toBeVisible();
  expect(await artwork.evaluate(photo=>{
    const rect=photo.getBoundingClientRect();
    return Math.abs(rect.width/rect.height-photo.naturalWidth/photo.naturalHeight)<.01;
  })).toBe(true);

  await expect(save).toBeEnabled();
  await expect(page.getByText(/共有メニューで|長押しして/)).toHaveCount(0);
  const requestsBeforeSaving=requests;
  await save.tap();
  await expect(save).toBeEnabled();
  await expect(page.getByText('共有メニューを開けませんでした。')).toHaveCount(0);
  await save.tap();
  const file={name:'spaceee-space.jpg',type:'image/jpeg',hash:sha256};
  await expect.poll(()=>page.evaluate(()=>window.sharedFiles)).toEqual([file,file]);
  expect(requests).toBe(requestsBeforeSaving);
  expect(downloads).toEqual([]);
});

test('unsupported file sharing opens the inline original without instructional text',async({page,context})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'canShare',{value:()=>false}));
  await context.route(endpoint,route=>route.fulfill({headers,body:image}));
  await page.goto('/souvenir?token=mock-valid');
  const save=page.getByRole('link',{name:'写真に保存する'});
  await expect(save).toBeVisible();
  await expect(page.getByText(/共有メニューで|長押しして/)).toHaveCount(0);
  const [original]=await Promise.all([page.waitForEvent('popup'),save.tap()]);
  await original.waitForURL('**/api/exhibition/mobile-download?*');
  await expect(original.locator('img')).toBeVisible();
  expect(new URL(original.url()).searchParams.get('view')).toBe('inline');
});

test('creator links fit below the save button on a narrow phone and open in new tabs',async({page,context})=>{
  await page.setViewportSize({width:320,height:568});
  await context.route(endpoint,route=>route.fulfill({headers,body:image}));
  await context.route(/https:\/\/(www\.instagram\.com|x\.com)\//,route=>{
    expect(route.request().headers().referer).toBeUndefined();
    return route.fulfill({body:'Creator profile'});
  });
  await page.goto('/souvenir?token=mock-valid');
  await expect(page.getByRole('img',{name:'Tea Roomの作品画像'})).toBeVisible();
  const footer=page.getByRole('contentinfo',{name:'制作者のSNS'});
  const save=page.getByText('写真に保存する',{exact:true});
  const saveBox=await save.boundingBox();
  const footerBox=await footer.boundingBox();
  expect(footerBox.y).toBeGreaterThanOrEqual(saveBox.y+saveBox.height);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
  for (const [name,url] of [['Instagram','https://www.instagram.com/vincent_low02'],['X','https://x.com/vincentlow02']]) {
    const link=footer.getByRole('link',{name,exact:true});
    await expect(link.locator('svg')).toBeVisible();
    const [profile]=await Promise.all([page.waitForEvent('popup'),link.tap()]);
    await profile.waitForURL(url);
    await profile.close();
    await expect(link).toBeInViewport();
  }
});

test('failed image fetch is retryable and expired links have a clear end state',async({page})=>{
  let ready=false;
  await page.route(endpoint,route=>{
    if (new URL(route.request().url()).searchParams.get('token')==='expired') return route.fulfill({status:410});
    return ready ? route.fulfill({headers,body:image}) : route.fulfill({status:503});
  });
  await page.goto('/souvenir?token=mock-valid');
  await expect(page.getByRole('heading',{name:'画像を読み込めませんでした。'})).toBeVisible();
  ready=true;
  await page.getByRole('button',{name:'もう一度読み込む'}).tap();
  await expect(page.getByRole('img',{name:'Tea Roomの作品画像'})).toBeVisible();
  await page.goto('/souvenir?token=expired');
  await expect(page.getByRole('heading',{name:'このリンクは利用できません。'})).toBeVisible();
  await expect(page.getByText('展示画面でQRコードを発行し直してください。')).toBeVisible();
  await expect(page.getByText('写真に保存する',{exact:true})).toHaveCount(0);
});
