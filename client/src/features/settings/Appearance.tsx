import { Segmented, Select, Switch } from '@/components/ui';
import type { WheelMode } from '@/features/item/zoom';
import { useDimIdlePref } from '@/lib/idleChrome';
import { usePrefGroupGeneral, usePrefHoverZoom, usePrefThumbnails, usePrefWheel, type ThumbnailMode } from '@/lib/prefs';
import { setTheme, useTheme, type ThemeChoice } from '@/lib/theme';
import { GroupLabel, Row } from './parts';
import s from './SettingsPage.module.css';

/**
 * Look and behaviour that is set once. Options with a control where they are
 * used (layout, sort, tile size, image fit, ...) live only there.
 */
export function Appearance() {
  const theme = useTheme();
  const [dim, setDim] = useDimIdlePref();
  const [thumbnails, setThumbnails] = usePrefThumbnails();
  const [hoverZoom, setHoverZoom] = usePrefHoverZoom();
  const [wheel, setWheel] = usePrefWheel();
  const [group, setGroup] = usePrefGroupGeneral();
  return (
    <>
      <GroupLabel>General</GroupLabel>
      <Row title="Theme">
        <Segmented<ThemeChoice>
          label="Theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ]}
        />
      </Row>
      <Row title="Dim panels when idle" hint="While the pointer rests on the images, the panels around them fade back.">
        <Switch aria-label="Dim panels when idle" checked={dim} onChange={setDim} />
      </Row>
      <GroupLabel>Item lists</GroupLabel>
      <Row title="Thumbnails" device hint="Quality loads a sharper thumbnail for large tiles. Speed always uses the small one.">
        <Segmented<ThumbnailMode>
          label="Thumbnails"
          value={thumbnails}
          onChange={setThumbnails}
          options={[
            { value: 'speed', label: 'Speed' },
            { value: 'quality', label: 'Quality' },
          ]}
        />
      </Row>
      <Row title="Hover zoom" hint="Hovering the magnifier icon on a tile shows the whole image." htmlFor="pref-hover-zoom">
        <input id="pref-hover-zoom" type="checkbox" className={s.check} checked={hoverZoom} onChange={(e) => setHoverZoom(e.target.checked)} />
      </Row>
      <GroupLabel>Item page</GroupLabel>
      <Row title="Mouse wheel" hint="Ctrl + wheel always zooms. Scroll moves the image when it is bigger than the view." htmlFor="pref-wheel">
        <Select id="pref-wheel" value={wheel} onChange={(e) => setWheel(e.target.value as WheelMode)}>
          <option value="zoom">Zoom</option>
          <option value="navigate">Previous / next item</option>
          <option value="scroll">Scroll the image</option>
        </Select>
      </Row>
      <Row title="Group General tags by category" htmlFor="pref-group">
        <input id="pref-group" type="checkbox" className={s.check} checked={group} onChange={(e) => setGroup(e.target.checked)} />
      </Row>
    </>
  );
}
