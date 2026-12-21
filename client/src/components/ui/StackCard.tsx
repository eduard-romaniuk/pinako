import { forwardRef, type CSSProperties, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { mediaUrl } from '@/lib/media';
import { cx } from './index';
import { FadeImg } from './FadeImg';
import s from './StackCard.module.css';

/** A thumbnail url, and the colour shown while it loads ("#rrggbb"). */
export interface StackImage {
  url: string;
  color?: string | null;
}

export interface StackCardProps extends Omit<LinkProps, 'children'> {
  /** Up to three thumbnails; the first is in front. */
  images: StackImage[];
  /** Shown instead of the stack when there are no images (and not loading). */
  placeholder?: ReactNode;
  loading?: boolean;
  icon?: ReactNode;
  /** The name line; a string is cut with an ellipsis. */
  name: ReactNode;
  nameColor?: string;
  detail?: ReactNode;
  /** Highlighted, e.g. while items are dragged over it. */
  active?: boolean;
}

/** A card with a small stack of images, a name and a detail line (folders, artists). */
export const StackCard = forwardRef<HTMLAnchorElement, StackCardProps>(function StackCard(
  { images, placeholder, loading, icon, name, nameColor, detail, active, className, ...rest },
  ref,
) {
  const shown = images.slice(0, 3);
  return (
    <Link ref={ref} className={cx(s.card, active && s.active, className)} {...rest}>
      <span className={s.stack}>
        {shown.length === 0 ? (
          <span className={cx(s.empty, loading && s.loading)}>{!loading && placeholder}</span>
        ) : (
          // back to front, so the first image is drawn on top
          shown
            .map((image, i) => (
              <span key={i} className={cx(s.layer, s[`layer${i}`], 'tile-edge')} style={image.color ? ({ '--placeholder': image.color } as CSSProperties) : undefined}>
                <FadeImg src={mediaUrl(image.url)} alt="" loading="lazy" decoding="async" draggable={false} />
              </span>
            ))
            .reverse()
        )}
      </span>
      <span className={s.text}>
        <span className={s.nameLine}>
          {icon}
          <span className={s.name} style={nameColor ? { color: nameColor } : undefined}>
            {name}
          </span>
        </span>
        {detail !== undefined && <span className={s.detail}>{detail}</span>}
      </span>
    </Link>
  );
});
