/** Injected into a page on demand: the message on the page and Pick images. */
import type { ContentRequest, Request } from '../lib/messages';
import { collectFrom, measure } from './collect';
import { showToast } from './toast';

declare global {
  interface Window {
    __pinakoContent?: boolean;
  }
}

let picker: HTMLIFrameElement | null = null;
let overflow = '';

function openPicker(url: string) {
  closePicker();
  picker = document.createElement('iframe');
  picker.src = url;
  picker.title = 'Pick images';
  picker.setAttribute('allowtransparency', 'true');
  Object.assign(picker.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100vh',
    border: 'none',
    margin: '0',
    padding: '0',
    zIndex: '2147483647',
    background: 'transparent',
    colorScheme: 'normal',
  });
  overflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = 'hidden';
  document.documentElement.append(picker);
  picker.focus();
}

function closePicker() {
  if (!picker) return;
  picker.remove();
  picker = null;
  document.documentElement.style.overflow = overflow;
}

if (!window.__pinakoContent) {
  window.__pinakoContent = true;
  chrome.runtime.onMessage.addListener((msg: ContentRequest, _sender, reply) => {
    switch (msg.type) {
      case 'toast':
        showToast(msg.toast);
        reply(true);
        return false;
      case 'collect':
        void measure(collectFrom(document)).then(reply);
        return true;
      case 'open-picker':
        openPicker(msg.url);
        return false;
      case 'close-picker':
        closePicker();
        return false;
    }
    return false;
  });
  // Esc while the page (not the picker) has focus
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && picker) void chrome.runtime.sendMessage({ type: 'picker-close' } satisfies Request);
  });
}
