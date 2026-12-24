import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { toast } from '@/components/ui/Toast';
import { uploads } from './store';

/** After Pinako was closed with files still to upload: puts them back in the queue and says so. */
export function useLostUploads(user: string | undefined) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!user) return;
    void uploads.restore(user).then((n) => {
      if (!n || window.location.pathname === '/upload') return;
      toast(`${n} ${n === 1 ? 'image was' : 'images were'} not uploaded`, 'error', { label: 'Show', run: () => navigate('/upload') });
    });
    // `navigate` changes with every page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
}
