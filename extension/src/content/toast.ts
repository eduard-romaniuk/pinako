import type { Request, Toast } from '../lib/messages';

const CSS = `
:host { all: initial; }
.stack { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; display: flex; flex-direction: column; gap: 8px;
  font: 13px/1.4 'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif; color-scheme: dark;
  --bg: #222; --border: #2a2a2a; --strong: #3a3a3a; --raised: #262626; --text: #e8e8e6; --muted: #a3a3a0;
  --ok: #8fcfa0; --warn: #e3c078; --bad: #ffb4b4; }
@media (prefers-color-scheme: light) {
  .stack { color-scheme: light; --bg: #fff; --border: #d4d4d4; --strong: #c2c2c2; --raised: #e6e6e6; --text: #1a1a1a; --muted: #555;
    --ok: #2f7a45; --warn: #8a6410; --bad: #b3261e; }
}
.toast { width: 380px; box-sizing: border-box; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 6px;
  background: var(--bg); border: 1px solid var(--border); box-shadow: 0 24px 60px #00000066; color: var(--text);
  transition: opacity .25s, transform .25s; }
.toast.gone { opacity: 0; transform: translateY(6px); }
.thumb { width: 40px; height: 40px; border-radius: 2px; object-fit: cover; flex: none; background: var(--raised); }
.mark { width: 16px; flex: none; text-align: center; font-weight: 700; }
.spin { width: 14px; height: 14px; border: 2px solid var(--strong); border-top-color: var(--text); border-radius: 50%; animation: spin .8s linear infinite; flex: none; margin: 0 1px; }
@keyframes spin { to { transform: rotate(360deg); } }
.text { flex: 1; min-width: 0; }
.title { display: block; font-weight: 500; }
.detail { display: block; font-size: 12px; color: var(--muted); }
.ok .title { color: var(--ok); } .warn .title { color: var(--warn); } .bad .title { color: var(--bad); }
.acts { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
button { all: unset; cursor: pointer; height: 26px; padding: 0 10px; border-radius: 4px; border: 1px solid var(--strong); background: var(--raised);
  font: 500 12px/26px inherit; font-family: inherit; color: var(--text); white-space: nowrap; }
button:hover { border-color: var(--text); }
button:focus-visible { outline: 2px solid var(--text); outline-offset: 1px; }
.close { border: none; background: none; padding: 0 4px; color: var(--muted); font-size: 16px; }
`;

let stack: HTMLDivElement | null = null;
const shown = new Map<string, { el: HTMLDivElement; timer?: number }>();

function root(): HTMLDivElement {
  if (stack?.isConnected) return stack;
  const host = document.createElement('pinako-toasts');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = CSS;
  stack = document.createElement('div');
  stack.className = 'stack';
  shadow.append(style, stack);
  document.documentElement.append(host);
  return stack;
}

// sends whose progress message was closed: only their result shows again
const closedBusy = new Set<string>();

function dismiss(id: string) {
  const s = shown.get(id);
  if (!s) return;
  if (s.el.classList.contains('busy')) closedBusy.add(id);
  shown.delete(id);
  s.el.classList.add('gone');
  setTimeout(() => s.el.remove(), 260);
}

function arm(id: string) {
  const s = shown.get(id);
  if (!s) return;
  clearTimeout(s.timer);
  s.timer = window.setTimeout(() => dismiss(id), 5000);
}

export function showToast(t: Toast) {
  if (t.tone === 'busy' && closedBusy.has(t.id)) return;
  closedBusy.delete(t.id);
  const parent = root();
  let s = shown.get(t.id);
  if (!s) {
    const el = document.createElement('div');
    s = { el };
    shown.set(t.id, s);
    parent.append(el);
    el.addEventListener('mouseenter', () => clearTimeout(shown.get(t.id)?.timer));
    el.addEventListener('mouseleave', () => {
      if (el.dataset.sticky !== '1') arm(t.id);
    });
  }
  const el = s.el;
  clearTimeout(s.timer);
  el.className = `toast ${t.tone}`;
  el.dataset.sticky = t.sticky ? '1' : '0';
  el.setAttribute('role', t.tone === 'bad' ? 'alert' : 'status');
  el.replaceChildren();

  if (t.tone === 'busy') {
    const spin = document.createElement('span');
    spin.className = 'spin';
    el.append(spin);
  } else if (t.thumbnail) {
    const img = document.createElement('img');
    img.className = 'thumb';
    img.alt = '';
    img.src = t.thumbnail;
    el.append(img);
  } else {
    const mark = document.createElement('span');
    mark.className = 'mark';
    mark.textContent = t.tone === 'ok' ? '✓' : t.tone === 'warn' ? '•' : '!';
    el.append(mark);
  }

  const text = document.createElement('span');
  text.className = 'text';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = t.title;
  text.append(title);
  if (t.detail) {
    const detail = document.createElement('span');
    detail.className = 'detail';
    detail.textContent = t.detail;
    text.append(detail);
  }
  el.append(text);

  if (t.actions?.length) {
    const acts = document.createElement('span');
    acts.className = 'acts';
    for (const a of t.actions) {
      const b = document.createElement('button');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        void chrome.runtime.sendMessage({ type: 'toast-action', action: a.action, sendId: t.id, itemId: a.itemId } satisfies Request);
        if (a.action !== 'save-anyway' && a.action !== 'restore' && a.action !== 'save-rest' && a.action !== 'stop') dismiss(t.id);
      });
      acts.append(b);
    }
    el.append(acts);
  }
  const close = document.createElement('button');
  close.className = 'close';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '×';
  close.addEventListener('click', () => dismiss(t.id));
  el.append(close);
  if (!t.sticky) arm(t.id);
}
