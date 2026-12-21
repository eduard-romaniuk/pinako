import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { getConnection } from '../lib/connection';
import { followBrowserTheme } from '../ui/setup';
import { Picker } from './Picker';
import './picker.css';

followBrowserTheme();
void getConnection().then((connection) => {
  if (!connection) {
    void chrome.runtime.sendMessage({ type: 'picker-close' });
    void chrome.runtime.openOptionsPage();
    return;
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Picker connection={connection} />
    </StrictMode>,
  );
});
