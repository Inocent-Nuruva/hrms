const { app, BrowserWindow, dialog, nativeTheme, shell } = require("electron");
const { createServer } = require("node:http");
const path = require("node:path");
const next = require("next");
const { name: APP_NAME } = require("./brand.json");

const HOSTNAME = "127.0.0.1";
const START_PATH = "/dashboard";
const DEV_NODE_HEAP_LIMIT_MB = 1280;
const isDevelopment = !app.isPackaged && process.env.NODE_ENV !== "production";

let stopNextServer;
let shuttingDown = false;

// In development Electron hosts Next in its main process. Without a cap, the
// V8 heap can expand toward several GB while its compiler watches the project.
if (isDevelopment) {
  app.commandLine.appendSwitch(
    "js-flags",
    `--max-old-space-size=${DEV_NODE_HEAP_LIMIT_MB}`,
  );
}

async function startNextServer() {
  const appRoot = app.getAppPath();
  const dev = isDevelopment;
  const nextApp = next({
    dev,
    dir: appRoot,
    hostname: HOSTNAME,
    quiet: !dev,
    // This custom server must opt in explicitly. Turbopack compiles lazily and
    // uses less memory than the previous forced Webpack development server.
    turbopack: dev,
  });
  const handle = nextApp.getRequestHandler();

  await nextApp.prepare();

  return new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      handle(request, response);
    });

    server.on("error", reject);
    server.listen(0, HOSTNAME, () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Unable to determine desktop server address."));
        return;
      }

      stopNextServer = async () => {
        const closed = new Promise((resolveClose, rejectClose) => {
          server.close(error => error ? rejectClose(error) : resolveClose());
        });
        server.closeAllConnections();
        await Promise.all([closed, nextApp.close()]);
      };
      resolve(`http://${HOSTNAME}:${address.port}`);
    });
  });
}

const iconPath = path.join(__dirname, "icon.png");

/** Shown while the local server starts, which can take several seconds. */
function createSplashWindow() {
  const splash = new BrowserWindow({
    width: 640,
    height: 260,
    frame: false,
    resizable: false,
    center: true,
    title: APP_NAME,
    icon: iconPath,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#14152e" : "#ffffff",
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  splash.once("ready-to-show", () => splash.show());
  splash.loadFile(path.join(__dirname, "splash.html"));
  return splash;
}

function createMainWindow(startUrl, splash) {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    title: APP_NAME,
    icon: iconPath,
    backgroundColor: "#ffffff",
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => {
    window.show();
    if (splash && !splash.isDestroyed()) splash.destroy();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  window.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(startUrl)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  window.loadURL(`${startUrl}${START_PATH}`);
}

app.whenReady().then(async () => {
  app.setName(APP_NAME);
  const splash = createSplashWindow();
  const startUrl = await startNextServer();
  createMainWindow(startUrl, splash);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow(startUrl);
    }
  });
}).catch((error) => {
  // Without this the splash screen would stay open forever.
  console.error("Could not start the desktop app", error);
  dialog.showErrorBox(APP_NAME, `${APP_NAME} could not start. Close it and try again.`);
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", (event) => {
  if (!stopNextServer) return;
  event.preventDefault();
  if (shuttingDown) return;
  shuttingDown = true;
  stopNextServer().catch((error) => {
    console.error("Could not close the desktop server", error);
  }).finally(() => {
    stopNextServer = undefined;
    app.quit();
  });
});
