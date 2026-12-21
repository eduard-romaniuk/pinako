import { get, patch } from '@/api/client';
import { getSession, subscribeSession } from '@/api/session';
import { AccountPrefsStore, setAccountPrefsStore, type Prefs } from './accountPrefs';

/** Create the app's account preferences store and keep it on the signed-in user. */
export function setUpAccountPrefs() {
  const store = new AccountPrefsStore({
    api: {
      load: () => get<Prefs>('/user-preferences'),
      save: (changes) => patch<Prefs>('/user-preferences', { body: changes }),
    },
    storage: localStorage,
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (t) => window.clearTimeout(t as number),
  });
  setAccountPrefsStore(store);
  const follow = () => void store.setUser(getSession()?.user ?? null);
  follow();
  subscribeSession(follow);
  // other devices' changes show up when this window gets focus
  window.addEventListener('focus', () => void store.refresh());
  // changes waiting for the debounce go out before the page closes
  window.addEventListener('pagehide', () => void store.flush());
}
