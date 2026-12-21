import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { followBrowserTheme } from '../ui/setup';
import { Options } from './Options';
import './options.css';

followBrowserTheme();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Options />
  </StrictMode>,
);
