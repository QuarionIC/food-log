// The page's half of scriptable/food-log.js, which can write to Files with no taps.
// The script asks for work; the page answers with one job at a time and gets the result with the next request.
export const inHost = new URLSearchParams(location.search).get('files') === 'scriptable';
const jobs = new Map(), queue = [];
let hand = null, last = 0, met = false, hello = () => {};
/** Runs once the script first gets in touch. */
export const onMeet = (fn) => { hello = fn; };
const NONE = '{"job":"none"}';
const release = () => { const h = hand; hand = null; h?.(NONE); };
const next = () => { if (!hand || !queue.length) return; const h = hand; hand = null; h(queue.shift().text); };

export function call(job, data = {}, wait = 20000) {
  return new Promise((ok, no) => {
    const id = ++last, text = JSON.stringify({ id, job, ...data });
    const end = () => { clearTimeout(t); clearTimeout(early); jobs.delete(id); const i = queue.findIndex((q) => q.id === id); if (i >= 0) queue.splice(i, 1); no(new Error('Files didn\u2019t answer. Close Food Log and run it again.')); };
    const t = setTimeout(end, wait), early = setTimeout(() => { if (!met) end(); }, 8000); // no script at all: say so soon
    jobs.set(id, (r) => { clearTimeout(t); clearTimeout(early); jobs.delete(id); if (r.error) no(new Error(r.error)); else ok(r); });
    queue.push({ id, text }); next();
  });
}
if (inHost) {
  window.foodLogHost = (answer, done) => { release(); hand = done; if (!met) { met = true; hello(); } if (answer) jobs.get(answer.id)?.(answer); next(); };
  setInterval(release, 20000); // lets the script notice if this page was reloaded
}

/** The log file, as Scriptable sees it. write() gives back true, or the file's contents if another device changed it first. */
export const hostFile = { read: async () => (await call('read', {}, 60000)).text, write: async (text) => { const r = await call('write', { text }); return r.changed ? r.text : true; } };
