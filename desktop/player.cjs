// Keep each service's own player, captions, volume and playback controls.
const { ipcRenderer } = require('electron');
const selectors = {
  'www.youtube.com': ['#movie_player'],
  'www.twitch.tv': ['.persistent-player', '[data-a-target="video-player"]', '.video-player'],
  'kick.com': [
    '[class*="anchor-name:--stream-player"]',
    '#injected-channel-player',
    '#video-player',
    '[data-testid="video-player"]',
    '.vjs-fluid',
    '.video-js',
    '[class*="player-container"]'
  ]
};
const candidates = selectors[location.hostname];
if (candidates) {
  let style,
    player,
    timer,
    enabled = true;
  function fit() {
    timer = 0;
    if (!document.head || !enabled) return;
    const node = candidates
      .map((sel) => document.querySelector(sel))
      .find((n) => n && n.querySelector('video'));
    if (!node || node === player) return;
    player?.removeAttribute('data-stream-player');
    player = node;
    player.setAttribute('data-stream-player', '');
    if (!style) {
      style = document.createElement('style');
      style.textContent = `
        body *:has([data-stream-player]) {position:relative!important}
        html:has([data-stream-player]), body:has([data-stream-player]) {overflow:hidden!important;background:black!important}
        html:has([data-stream-player]),body:has([data-stream-player]),body *:has([data-stream-player]) {z-index:2147483640!important;will-change:auto!important;backdrop-filter:none!important;perspective:none!important;container-type:normal!important;content-visibility:visible!important;transform:none!important;filter:none!important;contain:none!important;overflow:visible!important;clip-path:none!important;isolation:auto!important}
        [data-stream-player]{transform:none!important;translate:none!important;position:fixed!important;inset:0!important;margin:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;min-height:0!important;padding:0!important;z-index:2147483640!important;background:black!important}
        html:has([data-stream-player]),body:has([data-stream-player]) {overflow:hidden!important}
        [data-stream-player] video{width:100%!important;height:100%!important;object-fit:contain!important;left:0!important;top:0!important}
        /* YouTube's absolutely positioned video can have a zero-height wrapper.
           Size the media layer from the fitted panel independently of that wrapper. */
        #movie_player[data-stream-player] .html5-video-container {
          position:absolute!important;inset:0!important;width:100vw!important;height:100vh!important
        }
        #movie_player[data-stream-player] video.html5-main-video {
          width:100vw!important;height:100vh!important
        }
        [data-stream-player] .ytp-chrome-bottom{width:calc(100% - 24px)!important;left:12px!important}
      `;
      document.head.append(style);
    }
    window.dispatchEvent(new Event('resize'));
  }
  function schedule() {
    if (!timer && !player?.isConnected) timer = setTimeout(fit, 25);
  }
  new MutationObserver(schedule).observe(document, { childList: true, subtree: true });
  schedule();
  ipcRenderer.on('fit', (_, value) => {
    enabled = value;
    if (!value) {
      player?.removeAttribute('data-stream-player');
      player = null;
    } else schedule();
  });
}
