import { test, expect } from '@playwright/test';

test('Camo scans on the display and the controller preserves manual edits and positions', async ({ browser, baseURL }) => {
  test.setTimeout(75_000);
  const owner = '11111111-1111-4111-8111-111111111111';
  const scope = '22222222-2222-4222-8222-222222222222';
  const sessionId = '33333333-3333-4333-8333-333333333333';
  let state = { stage: 'materials', spaceType: 'studio', materialIds: [], generationStatus: 'idle', generationId: null, panScope: scope };
  let revision = 0;
  let controlSocket,displaySocket;
  const scans = [];
  const tabletContext = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
  const displayContext = await browser.newContext();
  try {
    const jwtPart = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const user = { id: owner, aud: 'authenticated', role: 'authenticated', is_anonymous: false };
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const access_token = [jwtPart({ alg: 'HS256', typ: 'JWT' }), jwtPart({ ...user, sub: owner, exp }), 'fixture'].join('.');
    const auth = { access_token, refresh_token: 'fixture', expires_at: exp, user };
    await tabletContext.addCookies([{
      name: process.env.SPACEEE_TEST_AUTH_COOKIE || 'sb-127-auth-token',
      value: 'base64-' + jwtPart(auth), url: baseURL,
    }]);
    await tabletContext.routeWebSocket(/\/api\/exhibition\/socket\?role=control/, socket => {
      controlSocket = socket;
      socket.send(JSON.stringify({ type: 'ready' }));
    });
    await displayContext.routeWebSocket(/\/api\/exhibition\/socket\?role=display/, socket => {
      displaySocket=socket;
      socket.send(JSON.stringify({ type: 'ready' }));
      socket.onMessage(raw => {
        const input = JSON.parse(raw);
        if (input.type === 'material_scan') {
          scans.push(input);
          socket.send(JSON.stringify({type:'scan_ack',sequence:input.sequence}));
        }
      });
    });
    await displayContext.addInitScript(() => {
      window.camoRequests = [];
      window.camoTracks = [];
      window.camoRepeatFrame = false;
      Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', { value: async () => [
        { kind: 'videoinput', label: 'Integrated camera', deviceId: 'built-in' },
        { kind: 'videoinput', label: 'Camo', deviceId: 'camo-fixture' },
      ] });
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async options => {
        window.camoRequests.push(options);
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const context = canvas.getContext('2d');
        let frame = 0;
        const stream = canvas.captureStream(12);
        const track=stream.getVideoTracks()[0];
        Object.defineProperty(track,'getSettings',{value:()=>({deviceId:'camo-fixture'})});
        Object.defineProperty(track,'label',{value:'Camo'});
        window.camoTracks.push(track);
        const draw = () => {
          if (stream.getVideoTracks()[0].readyState === 'ended') return;
          if (!window.camoRepeatFrame) frame++;
          context.fillStyle = 'rgb(151, 113, 78)';
          context.fillRect(0, 0, canvas.width, canvas.height);
          // Camera pixels outside the tray can change while all slots are still.
          context.fillStyle = 'rgb('+(40+(frame % 13)*14)+', 113, 78)';
          context.fillRect(0, 0, canvas.width, 32);
          requestAnimationFrame(draw);
        };
        requestAnimationFrame(draw);
        return stream;
      } });
    });
    const route = async handler => {
      const request = handler.request();
      const url = new URL(request.url());
      if (url.origin !== baseURL) return handler.abort();
      if (url.pathname === '/api/exhibition/session') {
        if (request.method() === 'PUT') {
          state = request.postDataJSON().state;
          revision++;
          return handler.fulfill({ json: { state, revision } });
        }
        return handler.fulfill({ json: { session: { sessionId, state, revision, paired: true } } });
      }
      if (url.pathname === '/api/exhibition/display') return handler.fulfill({ json: { state, revision, topic: 'display-fixture' } });
      if (url.pathname === '/api/generate-space') return handler.abort();
      if (url.pathname.startsWith('/api/')) return handler.fulfill({ json: { spaces: [] } });
      return handler.continue();
    };
    await tabletContext.route('**/*', route);
    await displayContext.route('**/*', route);

    const tablet = await tabletContext.newPage();
    const display = await displayContext.newPage();
    await display.goto('/display');
    const displayDock = display.getByLabel('選択した素材');
    await expect(displayDock).toBeVisible();
    expect(await display.evaluate(() => window.camoRequests)).toEqual([]);
    const weights = display.waitForResponse(response => response.url().endsWith('/spaceee-material-v1/weights.bin') && response.ok());
    await display.goto('/display?scanner=camo&staff=1');
    await weights;
    const staff=display.getByRole('complementary',{name:'Exhibition scanner maintenance'});
    await expect(staff.getByText(/Empty reference required/)).toBeVisible({timeout:15_000});
    expect(scans).toHaveLength(0);
    expect((await display.evaluate(() => window.camoRequests))[0]).toMatchObject({ video: { deviceId: { exact: 'camo-fixture' } }, audio: false });
    await expect(async()=>{
      await staff.getByRole('button',{name:'Capture all empty slots'}).click();
      await expect(staff.getByText(/Empty reference captured/)).toBeVisible({timeout:250});
    }).toPass({timeout:10000});
    await staff.getByRole('button',{name:'Save calibration'}).click();
    await expect.poll(() => scans.length).toBe(1);
    expect(scans.at(-1)).toMatchObject({ spaceType: 'studio', panScope: scope });
    expect(scans.at(-1).materialIds).toEqual([null,null,null]);
    await expect.poll(()=>display.evaluate(()=>window.camoTracks.filter(track=>track.readyState==='live').length)).toBe(1);
    const scanSequence=scans.at(-1).sequence;
    await display.waitForTimeout(1900);
    expect(scans).toHaveLength(1);
    const openCount=await display.evaluate(()=>window.camoRequests.length);
    await display.evaluate(()=>{window.camoRepeatFrame=true;});
    await expect(staff.getByText(/Camera is delivering identical frames/).first()).toBeVisible({timeout:12000});
    expect(await display.evaluate(()=>window.camoRequests.length)).toBe(openCount);
    expect(scans).toHaveLength(1);
    await display.evaluate(()=>{window.camoRepeatFrame=false;});
    await expect(staff.getByText(/· Live · Cloud/)).toBeVisible({timeout:12000});
    expect(scans).toHaveLength(1);
    displaySocket.close();
    await expect.poll(()=>scans.length).toBe(2);
    expect(scans.at(-1).sequence).toBe(scanSequence);
    const endedIndex=await display.evaluate(()=>{
      const index=window.camoTracks.length-1;
      window.camoTracks[index].dispatchEvent(new Event('ended'));
      return index;
    });
    await expect.poll(()=>display.evaluate(()=>window.camoTracks.length)).toBeGreaterThan(endedIndex+1);
    await expect(staff.getByText(/· Live · Cloud/)).toBeVisible({timeout:12_000});
    expect(await display.evaluate(index=>window.camoTracks[index].readyState,endedIndex)).toBe('ended');
    await tablet.goto('/control');
    await expect(tablet.getByRole('button', { name: 'Add material at position 2' })).toBeVisible();
    await expect.poll(() => Boolean(controlSocket)).toBe(true);
    const scan = (materialIds, panScope = scope, sequence=Date.now()) => controlSocket.send(JSON.stringify({
      type: 'material_scan', scan: { spaceType: 'studio', panScope, materialIds,sequence },
    }));
    scan(['jute', null, 'wool-felt-01'], sessionId);
    await expect(tablet.getByRole('button', { name: 'Add material at position 1' })).toBeVisible();
    scan(['jute', null, 'wool-felt-01']);
    await expect(tablet.getByRole('button', { name: /Position 1: Jute/ })).toBeVisible();
    await expect(tablet.getByRole('button', { name: /Position 3: Wool Felt/ })).toBeVisible();
    await expect(displayDock.getByRole('img', { name: 'Wool Felt' }).locator('../..')).toContainText('3');

    await tablet.getByRole('button', { name: 'Add material at position 2' }).tap();
    await tablet.getByRole('button', { name: '天然コルク', exact: true }).tap();
    scan([null, 'bamboo-slat-01', 'wool-felt-01']);
    await expect(tablet.getByRole('button', { name: /Position 2: Cork/ })).toBeVisible();
    await expect.poll(() => state.materialSlots.map(slot => slot.materialId)).toEqual([null, 'cork', 'wool-felt-01']);
    await expect(displayDock.getByRole('img', { name: 'Cork' }).locator('../..')).toContainText('2');
    scan([null,null,null],scope,1);
    await expect(tablet.getByRole('button', { name: /Position 3: Wool Felt/ })).toBeVisible();
    await staff.getByRole('button',{name:'Stop recognition / Manual mode'}).click();
    await expect.poll(()=>display.evaluate(()=>window.camoTracks.every(track=>track.readyState==='ended'))).toBe(true);
    await expect(tablet.getByRole('button', { name: /Position 2: Cork/ })).toBeVisible();
    await tablet.reload();
    await expect(tablet.getByRole('button', { name: /Position 2: Cork/ })).toBeVisible();
    await expect(tablet.getByRole('button', { name: /Position 3: Wool Felt/ })).toBeVisible();
  } finally {
    await tabletContext.close();
    await displayContext.close();
  }
});
