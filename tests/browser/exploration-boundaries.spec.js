import {test,expect} from '@playwright/test';

test('2D viewer keeps the image covering the scene across rooms, fast drags and zoom',async({browser,baseURL})=>{
  test.setTimeout(120000);
  const context=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==baseURL)return route.abort();
    if(url.pathname.startsWith('/api/'))return route.fulfill({json:{}});
    return route.continue();
  });
  try {
    const page=await context.newPage();
    await page.goto('/');
    const spaces=[['リビング','Living Room'],['パーソナルラウンジ','Personal Lounge'],['茶室','Tea Room'],['寝室','Bedroom'],['バスルーム','Bathroom'],['スタジオ','Studio']];
    for(const [name,english] of spaces) {
      const select=page.getByRole('button',{name:`${name}を選択`});
      if(await select.count())await select.click();
      await page.getByRole('button',{name:`${name}に入る`}).last().click();
      const viewer=page.getByRole('region',{name:`${english} pan viewer`});
      await expect(viewer).toBeVisible();
      await expect.poll(()=>page.evaluate(()=>document.documentElement.classList.contains('spaceee-explore-active'))).toBe(true);
      expect(await viewer.evaluate(stage=>!stage.dispatchEvent(new Event('touchmove',{bubbles:true,cancelable:true})))).toBe(true);
      const area=await viewer.boundingBox();
      for(const [dx,dy] of [[0,-700],[0,700],[-900,0],[900,0],[700,700],[-700,-700]]) {
        await page.mouse.move(area.x+area.width/2,area.y+area.height/2);
        await page.mouse.down();
        await page.mouse.move(area.x+area.width/2+dx,area.y+area.height/2+dy,{steps:3});
        await page.mouse.up();
        const safe=await viewer.evaluate(async stage=>{
          const photo=stage.firstElementChild;
          for(let i=0;i<8;i++) {
            await new Promise(requestAnimationFrame);
            const a=stage.getBoundingClientRect(),b=photo.getBoundingClientRect();
            if(b.left>a.left+.75 || b.top>a.top+.75 || b.right<a.right-.75 || b.bottom<a.bottom-.75)return false;
          }
          return true;
        });
        expect(safe).toBe(true);
      }
      await page.mouse.move(area.x+area.width/2,area.y+area.height/2);
      await viewer.dispatchEvent('wheel',{deltaY:-180,clientX:area.x+area.width/2,clientY:area.y+area.height/2,bubbles:true,cancelable:true});
      await expect.poll(()=>viewer.evaluate(stage=>stage.firstElementChild.getBoundingClientRect().width/stage.getBoundingClientRect().width)).toBeGreaterThan(1.15);
      await page.mouse.move(area.x+area.width/2,area.y+area.height/2);
      await page.mouse.down();await page.mouse.move(area.x+area.width/2+700,area.y+area.height/2+500,{steps:3});await page.mouse.up();
      await viewer.dispatchEvent('wheel',{deltaY:300,clientX:area.x+area.width/2,clientY:area.y+area.height/2,bubbles:true,cancelable:true});
      expect(await viewer.evaluate(async stage=>{
        for(let i=0;i<20;i++) {await new Promise(requestAnimationFrame);const a=stage.getBoundingClientRect(),b=stage.firstElementChild.getBoundingClientRect();if(b.left>a.left+.75||b.top>a.top+.75||b.right<a.right-.75||b.bottom<a.bottom-.75)return false;}
        return true;
      })).toBe(true);
      await page.setViewportSize({width:1180,height:820});
      expect(await viewer.evaluate(async stage=>{await new Promise(requestAnimationFrame);const a=stage.getBoundingClientRect(),b=stage.firstElementChild.getBoundingClientRect();return b.left<=a.left+.75 && b.top<=a.top+.75 && b.right>=a.right-.75 && b.bottom>=a.bottom-.75;})).toBe(true);
      await page.setViewportSize({width:1024,height:768});
      expect(await page.evaluate(()=>window.scrollY)).toBe(0);
      await page.getByRole('button',{name:`Change selected space, current ${english}`}).click();
      await expect.poll(()=>page.evaluate(()=>document.documentElement.classList.contains('spaceee-explore-active'))).toBe(false);
    }
  } finally {await context.close();}
});
