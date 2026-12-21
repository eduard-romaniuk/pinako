import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getConnection } from '../lib/connection';
import { followBrowserTheme } from '../ui/setup';
import { Popup } from './Popup';
import './popup.css';

followBrowserTheme();

void getConnection().then((connection) => {
  // not connected yet: the Connect page instead
  if (!connection) {
    void chrome.runtime.openOptionsPage();
    window.close();
    return;
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Popup connection={connection} />
    </StrictMode>,
  );
});
