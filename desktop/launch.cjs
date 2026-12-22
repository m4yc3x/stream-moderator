const { app } = require('electron');
const { join } = require('node:path');
const { createWindow } = require('./main.cjs');
app.setPath('userData', join(app.getPath('appData'), 'Stream Moderator'));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  let main;
  app.on('second-instance', () => {
    if (main) {
      if (main.isMinimized()) main.restore();
      main.focus();
    }
  });
  app.whenReady().then(() => {
    main = createWindow().win;
  });
}
