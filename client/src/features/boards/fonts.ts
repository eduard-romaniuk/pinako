import '@fontsource/playfair-display/400.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/playfair-display/400-italic.css';
import '@fontsource/playfair-display/700-italic.css';
import '@fontsource/caveat/400.css';
import '@fontsource/caveat/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/jetbrains-mono/400-italic.css';
import '@fontsource/jetbrains-mono/700-italic.css';
import '@fontsource/bebas-neue/400.css';
import { FONT_FAMILY } from './text';

/** Ask the browser for every board font up front, so text measures right the first time it is typed. */
export function preloadBoardFonts() {
  if (typeof document === 'undefined' || !document.fonts) return;
  for (const family of Object.values(FONT_FAMILY)) void document.fonts.load(`24px ${family}`, 'Abc').catch(() => {});
}
