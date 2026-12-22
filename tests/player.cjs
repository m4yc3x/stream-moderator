// Exercise the actual player preload and compositor without relying on a live stream.
const { app, BrowserWindow, session } = require('electron');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
app.setPath('userData', mkdtempSync(join(tmpdir(), 'moderator-video-')));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// An absolutely positioned video does not contribute to its wrapper's height.
// The site's inline pixel dimensions work even if the wrapper collapses.
const page = `<!doctype html><style>
  body { margin:0; background:black }
  #movie_player { position:relative; width:480px; height:270px; background:black }
  .html5-video-container { position:relative; }
  video {position:absolute}
  .ytp-chrome-bottom {position:absolute;bottom:0;height:24px;width:100%;background:red}
</style>
<div id="movie_player">
  <div class="html5-video-container"><video class="html5-main-video" muted autoplay style="width:480px;height:270px"></video></div>
  <div class="ytp-chrome-bottom"></div>
</div>
<script>
 const canvas=document.createElement('canvas');
 canvas.width=640; canvas.height=360;
 const ctx=canvas.getContext('2d');
 const video=document.querySelector('video');
 video.srcObject=canvas.captureStream(12);
 setInterval(()=>{
   ctx.fillStyle='#16ce78';
   ctx.fillRect(0,0,640,360);
   ctx.fillStyle='#101010';
   ctx.fillRect((Date.now()/5)%570,5,36,36);
 },80);
</script>`;
async function run() {
  const ses = session.fromPartition('player-fixture');
  ses.protocol.handle(
    'https',
    () => new Response(page, { headers: { 'Content-Type': 'text/html' } })
  );
  const win = new BrowserWindow({
    width: 960,
    height: 540,
    show: false,
    useContentSize: true,
    frame: false,
    webPreferences: {
      session: ses,
      preload: join(__dirname, '../desktop/player.cjs'),
      offscreen: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  const wc = win.webContents;
  const js = (expr) => wc.executeJavaScript(expr);
  await wc.loadURL('https://www.youtube.com/watch?v=AbC_345-890');
  const check = async (fit, label) => {
    wc.send('fit', fit);
    let sample;
    for (let i = 0; i < 25; i++) {
      await wait(80);
      const info = await js(`(()=>{
        const video=document.querySelector('video'),r=video.getBoundingClientRect();
        return {width:r.width,height:r.height,fitted:!!document.querySelector('[data-stream-player]'),
          playing:video.currentTime>0,site:video.parentElement.clientHeight,
          viewport:[innerWidth,innerHeight],controls:document.elementFromPoint(40,document.querySelector('#movie_player').clientHeight-10)?.className};
      })()`);
      if (info.fitted !== fit || !info.playing) continue;
      const image = await wc.capturePage();
      const { width, height } = image.getSize();
      const x = fit ? width / 2 : (240 * width) / info.viewport[0],
        y = fit ? height / 2 : (135 * height) / info.viewport[1];
      const green = image.toBitmap()[4 * (Math.floor(y) * width + Math.floor(x)) + 1];
      sample = { ...info, green };
      if (
        green > 150 &&
        info.controls === 'ytp-chrome-bottom' &&
        info.width === (fit ? info.viewport[0] : 480) &&
        info.height === (fit ? info.viewport[1] : 270)
      ) {
        console.log(label, info.width + 'x' + info.height, 'visible frame and controls');
        return;
      }
    }
    assert.fail(label + ' expected visible video, got ' + JSON.stringify(sample));
  };
  await check(false, 'Site');
  await check(true, 'Player');
  win.setContentSize(1689, 948);
  await check(true, 'Resized player');
  await check(false, 'Back to site');
  await check(true, 'Player again');
  win.destroy();
}
setTimeout(() => app.exit(1), 18000);
app
  .whenReady()
  .then(run)
  .then(() => app.exit(0))
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
