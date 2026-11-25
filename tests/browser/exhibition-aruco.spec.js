import {expect, test} from '@playwright/test';
import {createMarkerDetector, dictionary} from '../../public/recognition/aruco-v1/marker-codec.js';

test('ArUco Camo publishes complete position changes, preserves manual input and recovers capture', async ({browser, baseURL}) => {
  test.setTimeout(75_000);
  const owner = '11111111-1111-4111-8111-111111111111';
  const scope = '22222222-2222-4222-8222-222222222222';
  const sessionId = '33333333-3333-4333-8333-333333333333';
  let state = {stage: 'materials', spaceType: 'studio', materialIds: [], generationStatus: 'idle', generationId: null, panScope: scope};
  let revision = 0;
  let generationCalls = 0;
  let controller;
  const scans = [];
  const displayContext = await browser.newContext();
  const controlContext = await browser.newContext({viewport: {width: 1180, height: 820}, hasTouch: true, isMobile: true});
  try {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const user = {id: owner, aud: 'authenticated', role: 'authenticated', is_anonymous: false};
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    const token = [encode({alg: 'HS256', typ: 'JWT'}), encode({...user, sub: owner, exp: expires_at}), 'fixture'].join('.');
    await controlContext.addCookies([{name: 'sb-127-auth-token', url: baseURL,
      value: 'base64-' + encode({access_token: token, refresh_token: 'fixture', expires_at, user})}]);
    await controlContext.routeWebSocket(/\/api\/exhibition\/socket\?role=control/, socket => {
      controller = socket;
      socket.send(JSON.stringify({type: 'ready'}));
    });
    await displayContext.routeWebSocket(/\/api\/exhibition\/socket\?role=display/, socket => {
      socket.send(JSON.stringify({type: 'ready'}));
      socket.onMessage(raw => {
        const {type, ...scan} = JSON.parse(raw);
        if (type !== 'material_scan') return;
        scans.push(scan);
        socket.send(JSON.stringify({type: 'scan_ack', sequence: scan.sequence}));
        controller?.send(JSON.stringify({type, scan}));
      });
    });
    const bits = Array.from({length: dictionary.size}, (_, id) => Array.from(dictionary.bitsFor(id)));
    expect(createMarkerDetector().dictionary.name).toBe('DICT_4X4_50');
    await displayContext.addInitScript(({bits, borderSize}) => {
      window.tray = JSON.parse(sessionStorage.getItem('fixture-tray') || '[]');
      window.tracks = [];
      window.camoRequests = [];
      window.freeze = false;
      Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', {value: async () => [
        {kind: 'videoinput', label: 'Camo', deviceId: 'camo-fixture'},
      ]});
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {value: async constraints => {
        window.camoRequests.push(constraints);
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const context = canvas.getContext('2d');
        const stream = canvas.captureStream(24);
        const [track] = stream.getVideoTracks();
        Object.defineProperty(track, 'label', {value: 'Camo'});
        Object.defineProperty(track, 'getSettings', {value: () => ({deviceId: 'camo-fixture'})});
        window.tracks.push(track);
        let frame = 0;
        function draw() {
          if (track.readyState === 'ended') return;
          if (!window.freeze) frame++;
          context.fillStyle = '#e6e6e6';
          context.fillRect(0, 0, 640, 480);
          context.fillStyle = 'rgb(' + (frame % 201) + ', 30, 30)';
          context.fillRect(0, 0, 60, 30);
          for (const {id, x, y, cover = false} of window.tray) {
            context.fillStyle = cover ? '#6e3424' : 'white';
            context.fillRect(x - 28, y - 28, 56, 56);
            if (cover) continue;
            const cellSize = 6;
            context.fillStyle = 'black';
            context.fillRect(x - 18, y - 18, borderSize * cellSize, borderSize * cellSize);
            context.fillStyle = 'white';
            for (let row = 0; row < 4; row++) {
              for (let col = 0; col < 4; col++) {
                if (bits[id][row * 4 + col]) {
                  context.fillRect(x - 18 + (col + 1) * cellSize, y - 18 + (row + 1) * cellSize, cellSize, cellSize);
                }
              }
            }
          }
          requestAnimationFrame(draw);
        }
        draw();
        return stream;
      }});
    }, {bits, borderSize: dictionary.markSize});
    const route = async handler => {
      const request = handler.request();
      const url = new URL(request.url());
      if (url.origin !== baseURL) return handler.abort();
      if (url.pathname === '/api/exhibition/session') {
        if (request.method() === 'PUT') {
          state = request.postDataJSON().state;
          return handler.fulfill({json: {state, revision: ++revision}});
        }
        return handler.fulfill({json: {session: {sessionId, state, revision, paired: true}}});
      }
      if (url.pathname === '/api/exhibition/display') return handler.fulfill({json: {state, revision, topic: 'display-fixture'}});
      if (url.pathname === '/api/generate-space') {
        generationCalls++;
        return handler.abort();
      }
      if (url.pathname.startsWith('/api/')) return handler.fulfill({json: {spaces: []}});
      return handler.continue();
    };
    await controlContext.route('**/*', route);
    await displayContext.route('**/*', route);
    const display = await displayContext.newPage();
    const tablet = await controlContext.newPage();
    await tablet.goto('/control');
    await expect(tablet.getByRole('button', {name: 'Add material at position 1'})).toBeVisible();
    await expect.poll(() => Boolean(controller)).toBe(true);

    const path = '/display?scanner=camo&recognition=aruco&staff=1';
    await display.goto(path);
    const staff = display.getByRole('complementary', {name: 'Exhibition scanner maintenance'});
    await expect(staff.getByRole('heading', {name: 'ArUco V1 exhibition scanner'})).toBeVisible();
    await expect(staff.getByText(/Camera connection active · Actual resolution 640 × 480/)).toBeVisible();
    await expect(staff.getByText(/Empty reference required/).first()).toBeVisible();
    expect(scans).toHaveLength(0);
    await expect(async () => {
      await staff.getByRole('button', {name: 'Capture all empty slots'}).click();
      await expect(staff.getByText(/Empty reference captured/)).toBeVisible({timeout: 400});
    }).toPass({timeout: 10_000});
    await staff.getByRole('button', {name: 'Save calibration'}).click();
    await expect.poll(() => scans.length).toBe(1);
    expect(scans[0]).toMatchObject({materialIds: [null, null, null], confirmedSlots: [true, true, true]});
    expect((await display.evaluate(() => window.camoRequests))[0]).toMatchObject({
      video: {deviceId: {exact: 'camo-fixture'}}, audio: false,
    });

    const left = {id: 1, x: 160, y: 350};
    const top = {id: 13, x: 320, y: 120};
    const right = {id: 12, x: 480, y: 350};
    const setTray = items => display.evaluate(next => {
      window.tray = next;
      sessionStorage.setItem('fixture-tray', JSON.stringify(next));
    }, items);
    await setTray([left, top, right]);
    await expect.poll(() => scans.at(-1).materialIds).toEqual(['jute', 'bamboo-slat-01', 'wool-felt-01']);
    await expect(staff.getByLabel('Detected markers')).toContainText('ID 1 · Jute · Left · Assigned');
    await expect(staff.locator('polygon')).toHaveCount(3);
    await expect(tablet.getByRole('button', {name: /Position 1: Jute/})).toBeVisible();
    const displayDock = display.getByLabel('選択した素材');
    await expect(displayDock.getByRole('img', {name: 'Wool Felt'})).toBeVisible();
    const confirmedCount = scans.length;
    const confirmedRevision = revision;

    await setTray([{...left, cover: true}, top, right]);
    await expect(staff.getByText('Recognition Waiting for all three slots')).toBeVisible();
    await display.waitForTimeout(1400);
    expect(scans).toHaveLength(confirmedCount);
    expect(revision).toBe(confirmedRevision);
    await setTray([{...left, id: 17}, top, right]);
    await expect(staff.getByLabel('Detected markers')).toContainText('Unknown or invalid marker');
    expect(scans).toHaveLength(confirmedCount);
    await setTray([{...left, id: 12}, top, right]);
    await expect(staff.getByLabel('Detected markers')).toContainText('Duplicate marker ID');
    expect(scans).toHaveLength(confirmedCount);

    await setTray([{...left, id: 12}, top, {...right, id: 1}]);
    await expect.poll(() => scans.at(-1).materialIds).toEqual(['wool-felt-01', 'bamboo-slat-01', 'jute']);
    expect(scans).toHaveLength(confirmedCount + 1);
    await expect(tablet.getByRole('button', {name: /Position 3: Jute/})).toBeVisible();
    await tablet.getByRole('button', {name: /Position 2: Bamboo/}).tap();
    await tablet.getByRole('button', {name: '天然コルク', exact: true}).tap();
    await setTray([top, {...right, id: 1}]);
    await expect.poll(() => scans.at(-1).materialIds).toEqual([null, 'bamboo-slat-01', 'jute']);
    await expect(tablet.getByRole('button', {name: /Position 2: Cork/})).toBeVisible();
    await expect(displayDock.getByRole('img', {name: 'Cork'})).toBeVisible();
    const countAfterRemoval = scans.length;

    await display.evaluate(() => {window.freeze = true;});
    await expect(staff.getByText(/Camera is delivering identical frames/).first()).toBeVisible({timeout: 9000});
    expect(scans).toHaveLength(countAfterRemoval);
    await display.evaluate(() => {
      window.freeze = false;
      window.tracks.at(-1).dispatchEvent(new Event('ended'));
    });
    await expect.poll(() => display.evaluate(() => window.tracks.length)).toBe(2);
    await expect.poll(() => display.evaluate(() => window.tracks.map(track => track.readyState))).toEqual(['ended', 'live']);
    await expect(staff.getByText('Recognition Confirmed combination')).toBeVisible();
    expect(scans).toHaveLength(countAfterRemoval);
    expect(generationCalls).toBe(0);
    await display.reload();
    await expect(staff.getByText('Recognition Confirmed combination')).toBeVisible();
    expect(scans.at(-1).materialIds).toEqual([null, 'bamboo-slat-01', 'jute']);
    await staff.getByRole('button', {name: 'Stop recognition / Manual mode'}).click();
    await expect.poll(() => display.evaluate(() => window.tracks.every(track => track.readyState === 'ended'))).toBe(true);
    await expect(tablet.getByRole('button', {name: /Position 2: Cork/})).toBeVisible();
    expect(generationCalls).toBe(0);
    await display.goto('/display?scanner=camo&recognition=aruco');
    await expect(displayDock).toBeVisible();
    await expect(staff).toHaveCount(0);
  } finally {
    await controlContext.close();
    await displayContext.close();
  }
});
