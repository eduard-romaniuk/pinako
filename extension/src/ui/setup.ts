import '@fontsource-variable/inter';
import '@fontsource/space-grotesk/600.css';
import '@/styles/tokens.css';
import './ui.css';

/** The extension follows the browser's light or dark setting. */
export function followBrowserTheme() {
  const media = matchMedia('(prefers-color-scheme: light)');
  const apply = () => document.documentElement.setAttribute('data-theme', media.matches ? 'light' : 'dark');
  apply();
  media.addEventListener('change', apply);
}
