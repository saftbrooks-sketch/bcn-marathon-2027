// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: red; icon-glyph: running;

// BCN Marathon widget — loader. Paste this into Scriptable once.
// It downloads widget-main.js from GitHub Pages on every run (cached in iCloud for offline use),
// so widget design changes deploy with a git push and never need re-pasting here.
const BASE_URL = 'https://saftbrooks-sketch.github.io/bcn-marathon-2027/';
const PLAN_URL = BASE_URL + 'plan.json';

const fm = (() => { try { const f = FileManager.iCloud(); f.documentsDirectory(); return f; } catch (e) { return FileManager.local(); } })();
const dir = fm.joinPath(fm.documentsDirectory(), 'bcn-marathon');
if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
const codePath = fm.joinPath(dir, 'widget-main.js');

let code;
try {
  const req = new Request(BASE_URL + 'widget-main.js?t=' + Date.now());
  req.timeoutInterval = 15;
  code = await req.loadString();
  if (req.response.statusCode !== 200 || !code.includes('BCN_WIDGET')) throw new Error('bad response');
  fm.writeString(codePath, code);
} catch (e) {
  if (!fm.fileExists(codePath)) throw new Error('Offline and no cached widget yet: run this script once while online.');
  if (fm.isFileStoredIniCloud(codePath) && !fm.isFileDownloaded(codePath)) await fm.downloadFileFromiCloud(codePath);
  code = fm.readString(codePath);
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
await new AsyncFunction('ctx', code)({ BASE_URL, PLAN_URL, fm, dir });
Script.complete();
