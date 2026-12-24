import '@fontsource-variable/inter';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import './styles/tokens.css';
import './styles/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { blockBrowserMenu } from './lib/contextMenu';
import { watchLongPress } from './lib/longPress';
import { installCheatsheetKeys, loadKeyboardLayout } from './lib/shortcuts';
import { setUpAccountPrefs } from './lib/accountPrefsSetup';
import { registerShareWorker } from './features/share-in/received';
import { applyTheme, followAccountTheme } from './lib/theme';

setUpAccountPrefs();
applyTheme();
followAccountTheme();
blockBrowserMenu();
watchLongPress();
installCheatsheetKeys();
loadKeyboardLayout();
registerShareWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
