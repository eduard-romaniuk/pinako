/**
 * The extension's service worker: right-click menu, sending, the message on
 * the page, Pick images, and the waiting list for when Pinako is away.
 */
import { call, itemUrl, tokenHeader, type FromBrowserResult, type MicroItem } from './lib/api';
import { getConnection, hasAllSites } from './lib/connection';
import type { ContentRequest, FoundImage, Request, Toast, ToastAction } from './lib/messages';
import { deliverySummary, hasRoom, idbQueue, newId } from './lib/queue';
import { savesStore, type SaveRecord } from './lib/saves';
import { describe, follow, send, type Outcome, type SendDeps, type Target } from './lib/send';
import { notSaved, savedTitle } from './lib/words';
import { isImageLink, isWebUrl, sameOrigin } from './lib/url';

const MENU_SEND = 'send';
const MENU_WITH = 'send-with';
const DELIVER_ALARM = 'deliver';
const BATCH = 3;

// ------------------------------------------------------------ sending

let dnrRuleId = 1000;

/** Download an image as the page would: with the site's cookies and the page as referrer. */
async function fetchImage(image: string, page: string): Promise<Blob> {
  let ruleId: number | null = null;
  if (isWebUrl(image) && isWebUrl(page)) {
    ruleId = ++dnrRuleId;
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ruleId],
      addRules: [
        {
          id: ruleId,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [{ header: 'Referer', operation: 'set' as chrome.declarativeNetRequest.HeaderOperation, value: page }],
          },
          condition: {
            urlFilter: '|' + image.split('#')[0] + '|',
            initiatorDomains: [chrome.runtime.id],
            resourceTypes: ['xmlhttprequest' as chrome.declarativeNetRequest.ResourceType],
          },
        },
      ],
    });
  }
  try {
    const res = await fetch(image, { credentials: 'include' });
    if (!res.ok) throw new Error(`The site answered ${res.status}.`);
    const blob = await res.blob();
    if (blob.type && !blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') throw new Error('Not an image.');
    return blob;
  } finally {
    if (ruleId !== null) await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] });
  }
}

const pickerRuleId = (tabId: number) => 1_000_000 + (tabId % 1_000_000_000);

/**
 * Let the picker in a tab show images as the page itself would. Some sites
 * (Pixiv) refuse images asked for without their page as referrer, or only let
 * their own pages show them. The rule works on the sites the extension may read.
 */
async function showAsPage(tabId: number, page: string) {
  if (!isWebUrl(page)) return;
  const id = pickerRuleId(tabId);
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [id],
    addRules: [
      {
        id,
        priority: 1,
        action: {
          type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
          requestHeaders: [{ header: 'Referer', operation: 'set' as chrome.declarativeNetRequest.HeaderOperation, value: page }],
          responseHeaders: [{ header: 'Cross-Origin-Resource-Policy', operation: 'remove' as chrome.declarativeNetRequest.HeaderOperation }],
        },
        condition: {
          tabIds: [tabId],
          initiatorDomains: [chrome.runtime.id],
          resourceTypes: ['image' as chrome.declarativeNetRequest.ResourceType],
        },
      },
    ],
  });
}

async function stopShowingAsPage(tabId: number) {
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [pickerRuleId(tabId)] });
}

async function enqueue(target: Target, blob: Blob | null): Promise<boolean> {
  const list = await idbQueue.list();
  if (!hasRoom(list, blob?.size ?? 0)) return false;
  await idbQueue.put({ id: newId(), target, blob, addedAt: Date.now() });
  await updateBadge();
  return true;
}

const saves = savesStore();

const deps: SendDeps = { connection: getConnection, hasAllSites, fetchImage, enqueue };

// ------------------------------------------------------------ the page

/** Make sure the content script runs in the tab (it guards against loading twice). */
async function ensureContent(tabId: number): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    return true;
  } catch {
    return false;
  }
}

async function tellTab<T = unknown>(tabId: number, msg: ContentRequest): Promise<T | undefined> {
  try {
    return (await chrome.tabs.sendMessage(tabId, msg)) as T;
  } catch {
    return undefined;
  }
}

async function flashBadge(tone: Toast['tone']) {
  if (tone === 'busy') return;
  await chrome.action.setBadgeBackgroundColor({ color: tone === 'ok' ? '#8fcfa0' : tone === 'warn' ? '#e3c078' : '#ffb4b4' });
  await chrome.action.setBadgeText({ text: tone === 'ok' ? '✓' : '!' });
  setTimeout(() => void updateBadge(), 5000);
}

async function toast(tabId: number | undefined, t: Toast) {
  if (tabId === undefined) return;
  const shown = (await ensureContent(tabId)) && (await tellTab<boolean>(tabId, { type: 'toast', toast: t }));
  if (!shown) await flashBadge(t.tone);
}

function toBase64(buf: ArrayBuffer): string {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Image files need the sign-in, so the thumbnail goes to the page as a data: URL. */
async function thumbnail(item: MicroItem | undefined): Promise<string | undefined> {
  const c = await getConnection();
  if (!c || !item?.thumbnailUrl) return undefined;
  try {
    const url = new URL(item.thumbnailUrl, c.origin + '/');
    const res = await fetch(url, { headers: { Authorization: tokenHeader(c.user, c.token) } });
    if (!res.ok) return undefined;
    return `data:${res.headers.get('content-type') ?? 'image/jpeg'};base64,${toBase64(await res.arrayBuffer())}`;
  } catch {
    return undefined;
  }
}

// One send (or a batch from Pick images), kept so the buttons on its message can act on it.
interface Pending {
  targets: Target[];
  tabId?: number;
  items?: MicroItem[];
  /** Where the page's images go on, when the send stopped at the limit. */
  next?: number;
}

// the save Pinako runs in the background for a send, to stop it
const runningJobs = new Map<string, string>();
const stopping = new Set<string>();

/** The picker open in a tab: what it shows, and the key it was opened with. */
interface OpenPicker {
  images: FoundImage[];
  key: string;
}

/** The tab's picker, when the asking page holds its key. */
async function openPicker(tabId: number | undefined, key: string): Promise<OpenPicker | undefined> {
  if (tabId === undefined || !key) return undefined;
  const open = (await chrome.storage.session.get(`picker:${tabId}`))[`picker:${tabId}`] as OpenPicker | undefined;
  return open && open.key === key ? open : undefined;
}

const pendingKey = (id: string) => `pending:${id}`;

async function getPending(id: string): Promise<Pending | undefined> {
  return (await chrome.storage.session.get(pendingKey(id)))[pendingKey(id)] as Pending | undefined;
}

async function setPending(id: string, p: Pending) {
  await chrome.storage.session.set({ [pendingKey(id)]: p });
}

function outcomeToast(id: string, o: Outcome, target: Target, thumb?: string): Toast {
  const d = describe(o, target.folderName);
  const actions: ToastAction[] = [];
  switch (o.kind) {
    case 'saved':
      if (o.items.length) actions.push({ label: 'Open', action: 'open', itemId: o.items.length === 1 ? o.items[0]!.id : undefined });
      if (o.next) actions.push({ label: 'Save 200 more', action: 'save-rest' });
      break;
    case 'already': {
      const item = o.items[0]!;
      if (item.trashedTime) actions.push({ label: 'Restore', action: 'restore', itemId: item.id });
      else actions.push({ label: 'Open', action: 'open', itemId: item.id });
      if (!o.sameFile) actions.push({ label: 'Save anyway', action: 'save-anyway' });
      break;
    }
    case 'needs-permission':
      actions.push({ label: 'Allow the browser to send it', action: 'allow' });
      break;
    case 'not-connected':
    case 'signed-out':
      actions.push({ label: 'Sign in', action: 'connect' });
      break;
  }
  const tone = d.tone;
  const sticky = tone === 'bad' || o.kind === 'needs-permission' || (o.kind === 'saved' && (!!o.next || o.smallCopy));
  return { id, title: d.title, detail: d.detail, tone, thumbnail: thumb, actions, sticky };
}

/** A send still being followed when it ends this fast gets the usual message on the page, not a notification. */
const QUICK_MS = 8000;

function saveTitle(targets: Target[]): string {
  const t = targets[0]!;
  let host = '';
  try {
    host = new URL(t.page).host;
  } catch {
    // not a web page
  }
  const name = t.title || host || 'this page';
  return targets.length > 1 ? `${targets.length} images from ${name}` : name;
}

/** Tell the result of a long save outside the page: a notification, with "Save 200 more" when there are more. */
function notifySave(rec: SaveRecord) {
  chrome.notifications.create(`save:${rec.id}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/128.png'),
    title: rec.summary?.split(' · ')[0] ?? 'Pinako',
    message: [rec.title, ...(rec.summary?.split(' · ').slice(1) ?? [])].join('\n'),
    buttons: rec.next ? [{ title: 'Save 200 more' }] : undefined,
    requireInteraction: !!rec.next,
  });
}

/** What a finished send adds up to, for the saves list. */
function sumUp(outcomes: Outcome[]): Pick<SaveRecord, 'saved' | 'already' | 'failed' | 'next'> {
  let saved = 0;
  let already = 0;
  let failed = 0;
  let next: number | undefined;
  for (const o of outcomes) {
    if (o.kind === 'saved') {
      saved += o.items.length;
      already += o.alreadySaved.length;
      failed += o.failed;
      next = next ?? o.next;
    } else if (o.kind === 'already') already += 1;
    else if (o.kind !== 'queued') failed += 1;
  }
  return { saved, already, failed, next };
}

async function runSend(targets: Target[], tabId: number | undefined, id = newId()) {
  await setPending(id, { targets, tabId });
  const many = targets.length > 1;
  // pages and picked images save in the background: a short note on the page, progress in the popup
  const background = many || !targets[0]!.image;
  const startedAt = Date.now();
  stopping.delete(id);
  const busy = (detail?: string) =>
    toast(tabId, {
      id,
      title: stopping.has(id) ? 'Stopping…' : 'Sending to Pinako…',
      detail,
      tone: 'busy',
      sticky: true,
      actions: runningJobs.has(id) && !stopping.has(id) ? [{ label: 'Stop', action: 'stop' }] : undefined,
    });
  if (background) {
    await saves.put({
      id,
      title: saveTitle(targets),
      target: targets[0]!,
      count: targets.length,
      state: 'running',
      found: 0,
      checked: 0,
      saved: 0,
      already: 0,
      failed: 0,
      startedAt,
    });
    await updateBadge();
    await toast(tabId, {
      id,
      title: many ? `Saving ${targets.length} images in the background` : 'Saving in the background',
      detail: 'Click the Pinako button to see how it’s going.',
      tone: 'busy',
    });
  } else {
    await busy();
  }

  // progress goes to the popup's list; writing it also keeps the browser from stopping the extension mid-save
  let done = 0;
  const progress: SendDeps['onProgress'] = (found, checked, job) => {
    if (many) return;
    if (job) runningJobs.set(id, job);
    if (background) void saves.update(id, { found, checked, job: job ?? undefined });
    else void busy(found > 1 ? `Saved ${checked} of ${found}` : 'Saving…');
  };
  const outcomes: Outcome[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(BATCH, targets.length) }, async () => {
      while (next < targets.length && !stopping.has(id)) {
        const i = next++;
        outcomes[i] = await send(targets[i]!, { ...deps, onProgress: progress });
        done += 1;
        if (many) await saves.update(id, { checked: done });
      }
    }),
  );

  const wasStopped = stopping.has(id);
  runningJobs.delete(id);
  stopping.delete(id);
  const ended = outcomes.filter(Boolean);
  if (background) {
    const sums = sumUp(ended);
    const single = !many ? ended[0] : undefined;
    const d = single ? describe(single, targets[0]!.folderName) : batchToast(id, ended, targets[0]!);
    const stopped = wasStopped || (single?.kind === 'saved' && single.stopped);
    const rec = await saves.update(id, {
      ...sums,
      state: stopped ? 'stopped' : sums.saved || sums.already || !sums.failed ? 'done' : 'failed',
      summary: [stopped && many ? `Stopped after ${done} of ${targets.length}` : d.title, d.detail].filter(Boolean).join(' · '),
      tone: d.tone === 'busy' ? 'ok' : d.tone,
      job: undefined,
      endedAt: Date.now(),
    });
    await updateBadge();
    if (rec && Date.now() - startedAt > QUICK_MS) {
      notifySave(rec);
      await setPending(id, { targets, tabId, items: single?.kind === 'saved' ? single.items : undefined, next: sums.next });
      return;
    }
  }
  if (!many) {
    const o = outcomes[0]!;
    const item = o.kind === 'saved' ? o.items[0] : o.kind === 'already' ? o.items[0] : undefined;
    await setPending(id, { targets, tabId, items: o.kind === 'saved' ? o.items : undefined, next: o.kind === 'saved' ? o.next : undefined });
    await toast(tabId, outcomeToast(id, o, targets[0]!, await thumbnail(item)));
    await updateBadge();
    return;
  }
  await toast(tabId, batchToast(id, ended, targets[0]!));
  const needAllow = targets.filter((_, i) => outcomes[i]?.kind === 'needs-permission');
  await setPending(id, { targets: needAllow, tabId, items: ended.flatMap((o) => (o.kind === 'saved' ? o.items : [])) });
  await updateBadge();
}

/** Stop a save: Pinako's background save after the image it's on, picked images before the next is sent. */
async function stopSave(id: string, tabId?: number) {
  stopping.add(id);
  const job = runningJobs.get(id);
  const c = await getConnection();
  if (tabId !== undefined) await toast(tabId, { id, title: 'Stopping…', detail: 'After the image being saved now', tone: 'busy', sticky: true });
  if (job && c) await call(c, 'DELETE', `/items/from-browser/${encodeURIComponent(job)}`).catch(() => undefined);
  else if (!job) {
    // a save this extension no longer follows (the browser restarted): just mark it
    const rec = (await saves.list()).find((r) => r.id === id);
    if (rec?.job && c) await call(c, 'DELETE', `/items/from-browser/${encodeURIComponent(rec.job)}`).catch(() => undefined);
  }
}

/** Go on with a page from where its last save stopped. */
async function saveMore(id: string, tabId?: number) {
  const rec = (await saves.list()).find((r) => r.id === id);
  const p = await getPending(id);
  const from = rec?.next ?? p?.next;
  const target = rec?.target ?? p?.targets[0];
  if (!from || !target) return;
  if (rec) await saves.update(id, { next: undefined });
  chrome.notifications.clear(`save:${id}`);
  await runSend([{ ...target, first: from }], tabId);
}

/**
 * Saves left running by an earlier run of the extension (the browser was closed, or Chrome stopped the
 * extension): follow Pinako's background save again where there is one, else mark them as cut short.
 */
async function resumeSaves() {
  const c = await getConnection();
  for (const rec of await saves.list()) {
    if (rec.state !== 'running' || runningJobs.has(rec.id)) continue;
    if (!rec.job || !c || rec.count > 1) {
      await saves.update(rec.id, {
        state: 'interrupted',
        summary: 'Cut short when the browser closed',
        tone: 'warn',
        endedAt: Date.now(),
      });
      continue;
    }
    runningJobs.set(rec.id, rec.job);
    void (async () => {
      let r: FromBrowserResult;
      try {
        r = await follow(c, { job: rec.job!, done: false, found: rec.found, checked: rec.checked }, {
          ...deps,
          onProgress: (found, checked) => void saves.update(rec.id, { found, checked }),
        });
      } catch (ex) {
        runningJobs.delete(rec.id);
        await saves.update(rec.id, { state: 'interrupted', summary: (ex as Error).message, tone: 'warn', endedAt: Date.now() });
        await updateBadge();
        return;
      }
      runningJobs.delete(rec.id);
      const saved = r.items?.length ?? 0;
      const done = await saves.update(rec.id, {
        state: r.stopped ? 'stopped' : 'done',
        found: r.found,
        checked: r.checked,
        saved,
        already: r.alreadySaved?.length ?? 0,
        failed: r.failed ?? 0,
        next: r.next ?? undefined,
        job: undefined,
        summary: [savedTitle(saved, { stopped: r.stopped }), ...notSaved(r.alreadySaved?.length ?? 0, r.failed ?? 0)].join(' · '),
        tone: r.failed || r.stopped ? 'warn' : 'ok',
        endedAt: Date.now(),
      });
      await updateBadge();
      if (done) notifySave(done);
    })();
  }
  await updateBadge();
}

function batchToast(id: string, outcomes: Outcome[], first: Target): Toast {
  const count = (k: Outcome['kind']) => outcomes.filter((o) => o.kind === k).length;
  const saved = outcomes.reduce((n, o) => n + (o.kind === 'saved' ? o.items.length : 0), 0);
  const small = outcomes.filter((o) => o.kind === 'saved' && o.smallCopy).length;
  const already = outcomes.reduce((n, o) => n + (o.kind === 'already' ? 1 : o.kind === 'saved' ? o.alreadySaved.length : 0), 0);
  const queued = count('queued');
  const needAllow = count('needs-permission');
  const failed =
    count('error') + count('signed-out') + count('not-connected') + outcomes.reduce((n, o) => n + (o.kind === 'saved' ? o.failed : 0), 0);
  const where = first.folderName || 'Inbox';
  const parts: string[] = [];
  if (already) parts.push(...notSaved(already, 0));
  if (queued) parts.push(`${queued} kept until Pinako is back`);
  if (needAllow) parts.push(`${needAllow} need the browser to send them`);
  parts.push(...notSaved(0, failed));
  if (small) parts.push(`${small} probably smaller copies`);
  const actions: ToastAction[] = [];
  if (saved) actions.push({ label: 'Open', action: 'open' });
  if (needAllow) actions.push({ label: 'Allow the browser to send them', action: 'allow' });
  const tone = failed && !saved ? 'bad' : needAllow || queued || small || !saved ? 'warn' : 'ok';
  const title = saved ? savedTitle(saved, { where }) : queued ? "Pinako can't be reached" : 'Nothing new saved';
  return { id, title, detail: parts.join(' · '), tone, actions, sticky: tone === 'bad' || needAllow > 0 };
}

async function openInPinako(itemId: number | undefined, p: Pending | undefined) {
  const c = await getConnection();
  if (!c) return chrome.runtime.openOptionsPage();
  let url = `${c.origin}/inbox`;
  if (itemId !== undefined) url = itemUrl(c, itemId);
  else if (p?.targets[0]?.folderId !== undefined && !p.items?.some((i) => i.inbox)) url = `${c.origin}/folder/${p.targets[0].folderId}`;
  await chrome.tabs.create({ url });
}

async function restore(itemId: number, id: string, p: Pending | undefined) {
  const c = await getConnection();
  if (!c) return;
  try {
    const item = await call<{ version: number }>(c, 'GET', `/item/${itemId}`, { query: { fields: 'version' } });
    await call(c, 'POST', `/item/${itemId}/restore`, { body: { version: item.version } });
    await toast(p?.tabId, { id, title: 'Restored from the Trash', tone: 'ok', actions: [{ label: 'Open', action: 'open', itemId }] });
  } catch (ex) {
    await toast(p?.tabId, { id, title: "Couldn't restore", detail: (ex as Error).message, tone: 'bad', sticky: true });
  }
}

// ------------------------------------------------------------ the waiting list

let delivering = false;

async function updateBadge() {
  const waiting = await idbQueue.count();
  const running = (await saves.list()).filter((r) => r.state === 'running').length;
  // saving shows as an accent dot; kept sends as their count
  await chrome.action.setBadgeBackgroundColor({ color: waiting ? '#e3c078' : '#d9a441' });
  await chrome.action.setBadgeText({ text: waiting ? String(waiting) : running ? '•' : '' });
  chrome.runtime.sendMessage({ type: 'queue-changed' } satisfies Request).catch(() => undefined);
}

async function deliver() {
  if (delivering || !(await getConnection())) return;
  delivering = true;
  let saved = 0;
  let already = 0;
  let refused = 0;
  try {
    for (const w of await idbQueue.list()) {
      if (w.error) continue;
      let o: Outcome;
      try {
        o = await send(w.target, deps, { blob: w.blob, queue: false });
      } catch {
        break; // still away
      }
      if (o.kind === 'saved' || o.kind === 'already') {
        await idbQueue.remove(w.id);
        if (o.kind === 'saved') saved += o.items.length;
        else already += 1;
        if (o.kind === 'saved') already += o.alreadySaved.length;
      } else if (o.kind === 'signed-out' || o.kind === 'not-connected') {
        break;
      } else {
        refused += 1;
        await idbQueue.put({ ...w, error: describe(o).detail || describe(o).title });
      }
    }
  } finally {
    delivering = false;
    await updateBadge();
  }
  if (saved || already || refused) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/128.png'),
      title: 'Pinako',
      message: deliverySummary(saved, already, refused),
    });
  }
}

// ------------------------------------------------------------ events

function createMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_SEND, title: 'Send to Pinako', contexts: ['image', 'page', 'link', 'selection'] });
    chrome.contextMenus.create({ id: MENU_WITH, title: 'Send to Pinako with folder and tags…', contexts: ['image', 'page', 'link', 'selection'] });
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  createMenus();
  await chrome.alarms.create(DELIVER_ALARM, { periodInMinutes: 5 });
  if (!(await getConnection())) await chrome.runtime.openOptionsPage();
  await updateBadge();
});

chrome.runtime.onStartup.addListener(() => {
  void chrome.alarms.create(DELIVER_ALARM, { periodInMinutes: 5 });
  void deliver();
});

// saves left running by the extension's last run
void resumeSaves();

chrome.notifications.onButtonClicked.addListener((nid) => {
  if (nid.startsWith('save:')) void saveMore(nid.slice(5));
});

chrome.notifications.onClicked.addListener((nid) => {
  if (!nid.startsWith('save:')) return;
  chrome.notifications.clear(nid);
  void getPending(nid.slice(5)).then((p) => openInPinako(undefined, p));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === DELIVER_ALARM) void deliver();
});

chrome.tabs.onRemoved.addListener((tabId) => void stopShowingAsPage(tabId));

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const page = info.pageUrl || tab?.url || '';
  if (!page) return;
  const image = info.mediaType === 'image' && info.srcUrl ? info.srcUrl : info.linkUrl && isImageLink(info.linkUrl) ? info.linkUrl : undefined;
  // an image in a link, such as a thumbnail in a list of posts: the post has the original
  const link = image && info.linkUrl && info.linkUrl !== image && info.linkUrl.split('#')[0] !== page.split('#')[0] ? info.linkUrl : undefined;
  const target: Target = { page, image, link, title: tab?.title };
  const c = await getConnection();
  if (c && sameOrigin(page, c.origin)) {
    await toast(tab?.id, { id: newId(), title: 'This is your Pinako', detail: 'Open a page on another site to save from it.', tone: 'warn' });
    return;
  }
  if (info.menuItemId === MENU_WITH) {
    await chrome.storage.session.set({ pendingTarget: { target, tabId: tab?.id } });
    try {
      await chrome.action.openPopup();
    } catch {
      await chrome.windows.create({ url: chrome.runtime.getURL('popup.html?window=1'), type: 'popup', width: 380, height: 520 });
    }
    return;
  }
  await runSend([target], tab?.id);
});

chrome.runtime.onMessage.addListener((msg: Request, sender, reply) => {
  const tabId = sender.tab?.id;
  switch (msg.type) {
    case 'send':
      void runSend([msg.target], msg.tabId);
      return false;
    case 'pick':
      void (async () => {
        if (!(await ensureContent(msg.tabId))) return;
        const images = (await tellTab<FoundImage[]>(msg.tabId, { type: 'collect' })) ?? [];
        // a key only this picker knows: a site framing picker.html by itself gets a page that does nothing
        const key = crypto.randomUUID();
        await chrome.storage.session.set({ [`picker:${msg.tabId}`]: { images, key } satisfies OpenPicker });
        const page = (await chrome.tabs.get(msg.tabId)).url ?? '';
        await showAsPage(msg.tabId, page).catch(() => undefined); // the picker still works without thumbnails
        await tellTab(msg.tabId, { type: 'open-picker', url: chrome.runtime.getURL('picker.html') + '#' + key });
      })();
      return false;
    case 'picker-images':
      void openPicker(tabId, msg.key).then((open) => reply({ images: open?.images ?? [], page: sender.tab?.url ?? '' }));
      return true;
    case 'picker-saved':
      void (async () => {
        const c = await getConnection();
        if (!c || !msg.urls.length) return reply({});
        try {
          const saved: Record<string, number> = {};
          for (let i = 0; i < msg.urls.length; i += 200) {
            const r = await call<{ saved: Record<string, number> }>(c, 'POST', '/items/saved', { body: { urls: msg.urls.slice(i, i + 200) } });
            Object.assign(saved, r.saved);
          }
          reply(saved);
        } catch {
          reply({});
        }
      })();
      return true;
    case 'picker-save':
      if (tabId === undefined) return false;
      void (async () => {
        if (!(await openPicker(tabId, msg.key))) return;
        await chrome.storage.session.remove(`picker:${tabId}`);
        await tellTab(tabId, { type: 'close-picker' });
        await stopShowingAsPage(tabId);
        const page = sender.tab?.url ?? '';
        const targets = msg.images.map((image) => ({
          page,
          image: image.url,
          link: image.link,
          title: sender.tab?.title,
          folderId: msg.folderId,
          folderName: msg.folderName,
          tags: msg.tags,
        }));
        if (targets.length) await runSend(targets, tabId);
      })();
      return false;
    case 'picker-close':
      if (tabId !== undefined) void tellTab(tabId, { type: 'close-picker' }).then(() => stopShowingAsPage(tabId));
      return false;
    case 'toast-action':
      void (async () => {
        const p = await getPending(msg.sendId);
        switch (msg.action) {
          case 'open':
            return openInPinako(msg.itemId, p);
          case 'connect':
            return chrome.runtime.openOptionsPage();
          case 'restore':
            return msg.itemId !== undefined && restore(msg.itemId, msg.sendId, p);
          case 'save-anyway':
            return p && runSend(p.targets.map((t) => ({ ...t, force: true })), p.tabId ?? tabId, msg.sendId);
          case 'stop':
            return stopSave(msg.sendId, p?.tabId ?? tabId);
          case 'save-rest':
            return saveMore(msg.sendId, p?.tabId ?? tabId);
          case 'allow':
            await chrome.storage.session.set({ retryAfterAllow: msg.sendId });
            return chrome.tabs.create({ url: chrome.runtime.getURL('options.html#allow') });
        }
      })();
      return false;
    case 'retry-pending':
      void (async () => {
        const id = (await chrome.storage.session.get('retryAfterAllow')).retryAfterAllow as string | undefined;
        const p = id ? await getPending(id) : undefined;
        await chrome.storage.session.remove('retryAfterAllow');
        if (id && p?.targets.length) await runSend(p.targets, p.tabId, id);
      })();
      return false;
    case 'deliver-now':
      void deliver().then(() => reply(true));
      return true;
    case 'queue-changed':
      void updateBadge();
      return false;
    case 'save-stop':
      void stopSave(msg.id);
      return false;
    case 'save-more':
      void saveMore(msg.id);
      return false;
    case 'saves-clear':
      void saves.clearFinished();
      return false;
  }
  return false;
});

