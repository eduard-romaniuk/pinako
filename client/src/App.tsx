import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { ApiError } from './api/client';
import { AllItemsPage, FolderPage, InboxPage, ReviewPage, TrashPage } from './pages/LibraryPages';
import { AutotagPage } from './features/autotag/AutotagPage';
import { ImportPage } from './features/import/ImportPage';
import { DuplicatesPage } from './features/duplicates/DuplicatesPage';
import { ToolsIndex, ToolsPage } from './features/tools/ToolsPage';
import { NotFound } from './pages/NotFound';
import { ArtistPage } from './features/artists/ArtistPage';
import { ArtistsPage } from './features/artists/ArtistsPage';
import { BoardsPage } from './features/boards/BoardsPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { TagsPage } from './features/tags/TagsPage';
import { ItemPage } from './features/item/ItemPage';
import { HistoryPage } from './features/practice/HistoryPage';
import { PracticePage } from './features/practice/PracticePage';
import { SharePage } from './features/share-in/SharePage';
import { UploadPage } from './features/upload/UploadPage';
import { SignInPage } from './pages/SignIn';
import { ForgotPasswordPage } from './pages/ForgotPassword';
import { ResetPasswordPage } from './pages/ResetPassword';
import { AppShell } from './shell/AppShell';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      // Don't retry what the server rejected on purpose.
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    },
  },
});

const router = createBrowserRouter([
  { path: '/login', element: <SignInPage /> },
  { path: '/register', element: <SignInPage mode="register" /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password/:token', element: <ResetPasswordPage /> },
  {
    element: <AppShell />,
    children: [
      { index: true, element: <AllItemsPage /> },
      { path: 'inbox', element: <InboxPage /> },
      { path: 'trash', element: <TrashPage /> },
      { path: 'review', element: <ReviewPage /> },
      {
        path: 'tools',
        element: <ToolsPage />,
        children: [
          { index: true, element: <ToolsIndex /> },
          { path: 'autotag', element: <AutotagPage /> },
          { path: 'import', element: <ImportPage /> },
          { path: 'duplicates', element: <DuplicatesPage /> },
        ],
      },
      { path: 'folder/:id', element: <FolderPage /> },
      { path: 'boards', element: <BoardsPage /> },
      // the editor brings the canvas library, which only boards need
      { path: 'board/:id', lazy: async () => ({ Component: (await import('./features/boards/BoardEditor')).BoardPage }) },
      { path: 'item/:id', element: <ItemPage /> },
      { path: 'upload', element: <UploadPage /> },
      { path: 'share', element: <SharePage /> },
      { path: 'tags', element: <TagsPage /> },
      { path: 'artists', element: <ArtistsPage /> },
      { path: 'artist/:name', element: <ArtistPage /> },
      { path: 'practice', element: <PracticePage /> },
      { path: 'practice/history', element: <HistoryPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
