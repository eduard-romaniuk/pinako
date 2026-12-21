import { useEffect, useState } from 'react';

/**
 * The image at `url`, once loaded. While another address loads, the previous
 * image stays, so swapping a thumbnail for a sharper one doesn't flicker.
 */
export function useImage(url: string | null): HTMLImageElement | null {
  const [state, setState] = useState<{ url: string | null; img: HTMLImageElement | null }>({ url: null, img: null });
  useEffect(() => {
    if (!url) {
      setState({ url: null, img: null });
      return;
    }
    let live = true;
    const img = new window.Image();
    img.onload = () => live && setState({ url, img });
    img.onerror = () => live && setState({ url, img: null });
    img.src = url;
    return () => {
      live = false;
      img.onload = null;
      img.onerror = null;
    };
  }, [url]);
  return state.img;
}
