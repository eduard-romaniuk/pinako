import { forwardRef, useCallback, type ImgHTMLAttributes, type Ref } from 'react';
import { cx } from './index';
import s from './FadeImg.module.css';

/**
 * An <img> that fades in once it has loaded, over whatever sits behind it
 * (e.g. a tile filled with the image's dominant colour). An image the
 * browser already has shows at once, so going back to a page doesn't flash.
 * Sets data-loaded when it is in.
 */
export const FadeImg = forwardRef<HTMLImageElement, ImgHTMLAttributes<HTMLImageElement>>(function FadeImg(
  { className, onLoad, ...rest },
  ref,
) {
  const setRef = useCallback(
    (img: HTMLImageElement | null) => {
      // Already decoded from the cache when it reached the page: no fade.
      if (img && img.complete && img.naturalWidth > 0) {
        img.dataset.instant = '';
        img.dataset.loaded = '';
      }
      assignRef(ref, img);
    },
    [ref],
  );
  return (
    <img
      ref={setRef}
      className={cx(s.fade, className)}
      onLoad={(e) => {
        e.currentTarget.dataset.loaded = '';
        onLoad?.(e);
      }}
      {...rest}
    />
  );
});

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}
