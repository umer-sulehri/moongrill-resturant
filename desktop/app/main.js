// A window for the Moon Grill staff system. Nothing is stored here: it opens the same live system as the website.
const { app, BrowserWindow, Menu, dialog, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
let server = null; // for example http://192.168.1.104:5173
let win = null;

function readServer() {
  try {
    return cleanAddress(JSON.parse(fs.readFileSync(settingsFile(), "utf8")).server);
  } catch {
    return null;
  }
}

/** "192.168.1.104:5173" and "https://moongrill.pk/admin" both become a plain web address, or null. */
function cleanAddress(text) {
  const typed = String(text ?? "").trim();
  if (!typed) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `http://${typed}`);
    return ["http:", "https:"].includes(url.protocol) && !url.username ? url.origin : null;
  } catch {
    return null;
  }
}

const isOurs = (url) => {
  try {
    return server !== null && new URL(url).origin === server;
  } catch {
    return false;
  }
};
const openOutside = (url) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
};

function showSetup(problem) {
  win.loadFile(path.join(__dirname, "setup.html"), { query: { address: server ?? "", problem: problem ?? "" } });
}
const showStaff = () => (server ? win.loadURL(`${server}/admin`).catch(() => {}) : showSetup());

/** The address page sends what was typed to this made-up address. It is caught here and never leaves the computer. */
const SETUP = "https://setup.invalid/";
async function saveAddress(url) {
  const address = cleanAddress(new URL(url).searchParams.get("address"));
  if (!address) return showSetup("Please type the address, for example 192.168.1.104:5173");
  server = address;
  const found = await fetch(`${address}/api/healthz`, { signal: AbortSignal.timeout(6000) }).then((r) => r.ok, () => false);
  if (!found) return showSetup("Moon Grill was not found at this address. Check the address and the Wi-Fi.");
  fs.writeFileSync(settingsFile(), JSON.stringify({ server }));
  showStaff();
}

/** The window may only show our own server. Everything else opens in the normal browser. */
app.on("web-contents-created", (_e, page) => {
  const guard = (e, url) => {
    if (url.startsWith(SETUP) && page.getURL().startsWith("file:")) {
      e.preventDefault();
      saveAddress(url);
    } else if (!isOurs(url)) {
      e.preventDefault();
      openOutside(url);
    }
  };
  page.on("will-navigate", (e) => guard(e, e.url));
  page.on("will-redirect", (e) => guard(e, e.url));
  page.on("will-attach-webview", (e) => e.preventDefault());
  page.setWindowOpenHandler(({ url }) => {
    if (isOurs(url)) return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: safe } };
    openOutside(url);
    return { action: "deny" };
  });
});

const safe = { nodeIntegration: false, contextIsolation: true, sandbox: true };

function createWindow() {
  win = new BrowserWindow({ width: 1366, height: 850, minWidth: 900, minHeight: 600, title: "Moon Grill", backgroundColor: "#f7f3ec", show: false, webPreferences: safe });
  win.once("ready-to-show", () => {
    win.maximize();
    win.show();
  });
  win.webContents.on("did-fail-load", (_e, code, _text, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) showSetup("Cannot reach Moon Grill. Check the Wi-Fi and that the main computer is on, then press Open.");
  });
  win.on("closed", () => (win = null));
  showStaff();
}

async function changeAddress() {
  if (!win) return createWindow();
  const { response } = await dialog.showMessageBox(win, { message: "Change the server address?", detail: "Do this only when the Super Admin gives you a new address.", buttons: ["Change", "Cancel"], defaultId: 1, cancelId: 1 });
  if (response === 0) showSetup();
}

function buildMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "Moon Grill",
        submenu: [
          { label: "Home", accelerator: "CmdOrCtrl+H", click: () => (win ? showStaff() : createWindow()) },
          { label: "Change server address", click: changeAddress },
          { type: "separator" },
          { label: "Close Moon Grill", role: "quit" },
        ],
      },
      { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
      {
        label: "View",
        submenu: [
          { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => (win?.webContents.getURL().startsWith("file:") ? showStaff() : win?.webContents.reload()) },
          { role: "zoomIn", label: "Bigger" },
          { role: "zoomOut", label: "Smaller" },
          { role: "resetZoom", label: "Normal size" },
          { role: "togglefullscreen", label: "Full screen" },
        ],
      },
    ]),
  );
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(() => {
    // The server uses this name to tell the app from a browser.
    app.userAgentFallback += ` MoonGrillDesktop/${app.getVersion()}`;
    session.defaultSession.setPermissionRequestHandler((page, permission, done) => done(["fullscreen", "clipboard-sanitized-write"].includes(permission) && isOurs(page.getURL())));
    server = readServer();
    buildMenu();
    createWindow();
    app.on("activate", () => !win && createWindow());
  });
  app.on("window-all-closed", () => app.quit());
}
