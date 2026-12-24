import { Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { useFileAccess, useInfo } from '@/api/queries';
import { useSession } from '@/api/session';
import { ErrorBox, Spinner } from '@/components/ui';
import { useBackGuard } from '@/lib/backCloses';
import { useDrawerOpen } from '@/lib/drawer';
import { usePanelsHidden } from '@/lib/panels';
import { useApplyTransparentBg } from '@/lib/transparentBg';
import s from './AppShell.module.css';
import { Toaster } from '@/components/ui/Toast';
import { AutoTagsDialog } from '@/features/folders/AutoTagsDialog';
import { GoToDialog } from '@/features/goto/GoToDialog';
import { ShareOut } from '@/features/share/ShareOut';
import { useLostUploads } from '@/features/upload/useLostUploads';
import { KeyOf } from '@/components/ui/KeyOf';
import { Cheatsheet } from './Cheatsheet';
import { GlobalDrop } from './GlobalDrop';
import { Shortcuts } from './Shortcuts';
import { Sidebar } from './Sidebar';

/** Sidebar + page, for people who are signed in. Sends everyone else to sign in. */
export function AppShell() {
  const session = useSession();
  const info = useInfo();
  const files = useFileAccess();
  const location = useLocation();
  const panelsHidden = usePanelsHidden();
  const drawerOpen = useDrawerOpen();
  useApplyTransparentBg();
  useBackGuard();
  useLostUploads(session?.user);

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (info.isError || files.isError) {
    return (
      <div className={s.center}>
        <ErrorBox error={info.error ?? files.error} />
      </div>
    );
  }
  if (info.isPending || files.isPending) {
    return (
      <div className={s.center}>
        <Spinner />
      </div>
    );
  }

  return (
    <div className={s.shell}>
      {!panelsHidden && <Sidebar />}
      <div className={s.content} inert={drawerOpen}>
        <Outlet />
      </div>
      {panelsHidden && (
        <div className={s.panelsHint} role="status">
          <KeyOf id="anywhere.panels"> shows panels</KeyOf>
        </div>
      )}
      <GlobalDrop />
      <Shortcuts />
      <Cheatsheet />
      <GoToDialog />
      <AutoTagsDialog />
      <ShareOut />
      <Toaster />
      {/* Back from an item returns to the same spot in the list. */}
      <ScrollRestoration getKey={(loc) => loc.key} />
    </div>
  );
}
