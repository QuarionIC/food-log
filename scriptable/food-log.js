// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: utensils;

// Food Log for Scriptable (iPhone and iPad).
// Shows the food log and writes it to Files after every change, with no taps:
//   Files > iCloud Drive > Scriptable > Food Log > food-log.json
// It opens one page and touches only that folder.
const PAGE = 'https://quarionic.github.io/food-log/?files=scriptable';
const FOLDER = 'Food Log', LOG = 'food-log.json';

const say = async (title, message) => { const a = new Alert(); a.title = title; a.message = message; a.addAction('OK'); await a.presentAlert(); };
const pause = (ms) => { let t; const p = new Promise((ok) => { t = Timer.schedule(ms, false, ok); }); p.stop = () => t.invalidate(); return p; };

let fm, dir, file;

// What the log file held when this script last read or wrote it. If the file is different now, another device changed it,
// so the page gets the new contents to combine instead of having them overwritten.
let seen, torn = false; // torn: this script's own last write came out incomplete
async function current() {
  if (!fm.fileExists(file) && !fm.fileExists(fm.joinPath(dir, `.${LOG}.icloud`))) return null;
  await fm.downloadFileFromiCloud(file);
  const text = fm.readString(file);
  if (typeof text !== 'string') throw new Error(`${LOG} could not be read`);
  return text;
}
const jobs = {
  async read() { const now = await current(), mine = torn && now === seen; seen = now; torn = mine; return { text: mine ? null : now }; },
  async write({ text }) {
    if (seen === undefined) throw new Error('the log file has not been read yet');
    const now = await current();
    if (now !== seen) { seen = now; torn = false; return { changed: true, text: now }; }
    fm.writeString(file, text);
    seen = fm.readString(file); torn = seen !== text;
    if (torn) throw new Error('the file did not save completely');
    return { ok: true };
  },
  // The two CSV files for the dietitian go in the same folder; "share" also opens the share sheet.
  async export({ files, share }) {
    const paths = files.map(([name, text]) => {
      if (!/^[\w-]+\.csv$/.test(name)) throw new Error('unexpected file name');
      const path = fm.joinPath(dir, name); fm.writeString(path, text);
      if (fm.readString(path) !== text) throw new Error(`${name} did not save completely`);
      return path;
    });
    if (share) ShareSheet.present(paths.map((p) => `file://${encodeURI(p)}`)).catch((e) => console.error(e));
    return { ok: true };
  },
};

const web = new WebView();
// The page hands over one job at a time and gets the result with the next request for work.
// Only one request is ever waiting, because Scriptable may not run two at once.
let open = true;
const ask = (answer) => web.evaluateJavaScript(`(() => {
  const done = completion, start = Date.now();
  (function wait() {
    if (window.foodLogHost) window.foodLogHost(${JSON.stringify(answer)}, done);
    else if (Date.now() - start < 15000) setTimeout(wait, 50);
    else done('{"job":"none"}');
  })();
})(); null`, true);
async function serve() {
  let answer = null;
  while (open) {
    const limit = pause(60000); // the page answers within 20 seconds, unless it was reloaded
    try {
      const got = await Promise.race([ask(answer), limit]); limit.stop();
      if (typeof got !== 'string') continue;
      const { id, job, ...data } = JSON.parse(got); if (!id) { answer = null; continue; }
      try { answer = { id, ...(await jobs[job](data)) }; } catch (e) { console.error(e); answer = { id, error: String(e.message ?? e) }; }
    } catch (e) { limit.stop(); console.error(e); await pause(500); }
  }
}

async function main() {
  try {
    fm = FileManager.iCloud(); dir = fm.joinPath(fm.documentsDirectory(), FOLDER); file = fm.joinPath(dir, LOG);
    if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
  } catch (e) { return say('Turn on iCloud Drive for Scriptable', `The log is kept in Files, under iCloud Drive. Check that iCloud Drive is on for Scriptable in your iPhone\u2019s iCloud settings. (${e.message ?? e})`); }
  try { await web.loadURL(PAGE); } catch (e) { return say('Food Log needs a connection to open', `Your log is safe in Files. Try again when you\u2019re online. (${e.message ?? e})`); }
  serve();
  await web.present(true);
  open = false;
}
await main();
Script.complete();
