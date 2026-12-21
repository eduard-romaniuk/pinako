import { Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useCan } from '@/api/queries';
import { filesFromDrop, hasFiles, uploads } from '@/features/upload/store';
import s from './AppShell.module.css';

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA'].includes(el.tagName));

/** Drop image files anywhere, or paste one, to queue it on the Upload page. */
export function GlobalDrop() {
  const can = useCan();
  const navigate = useNavigate();
  const location = useLocation();
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  // Set while something on the page itself is being dragged (an image, a
  // thumbnail): browsers report those drags as carrying files too.
  const internal = useRef(false);
  // The board editor takes dropped and pasted files itself and places them on the board.
  const allowed = can('items:create') && !location.pathname.startsWith('/board/');
  const onUpload = location.pathname === '/upload';
  const canTree = useRef(false);
  canTree.current = can('folders:create');

  useEffect(() => {
    if (!allowed) return;
    // A full-window view that takes dropped files itself (a practice session's drawings).
    const taken = () => !!document.querySelector('[data-own-file-drops]');
    const external = (e: DragEvent) => !internal.current && !taken() && hasFiles(e.dataTransfer);
    const start = () => {
      internal.current = true;
    };
    const end = () => {
      internal.current = false;
    };
    const enter = (e: DragEvent) => {
      if (!external(e)) return;
      depth.current++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!external(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(false);
    };
    const overFn = (e: DragEvent) => {
      if (external(e)) e.preventDefault();
    };
    const drop = async (e: DragEvent) => {
      depth.current = 0;
      setOver(false);
      const fromOutside = external(e);
      internal.current = false;
      if (!fromOutside || e.defaultPrevented) return;
      e.preventDefault();
      const files = await filesFromDrop(e.dataTransfer!);
      if (files.length) {
        uploads.addDropped(files, canTree.current);
        if (!onUpload) navigate('/upload');
      }
    };
    const paste = (e: ClipboardEvent) => {
      if (onUpload || typing(e.target)) return;
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      uploads.addFiles(files);
      navigate('/upload');
    };
    window.addEventListener('dragstart', start);
    window.addEventListener('dragend', end);
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', overFn);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragstart', start);
      window.removeEventListener('dragend', end);
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', overFn);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, [allowed, onUpload, navigate]);

  if (!over) return null;
  return (
    <div className={s.dropOverlay} aria-hidden>
      <div>
        <Upload size={36} strokeWidth={1.6} />
        <span>Drop to upload</span>
      </div>
    </div>
  );
}
