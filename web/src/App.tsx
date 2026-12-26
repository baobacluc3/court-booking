import { Route, Routes } from 'react-router';
import { CourtPage } from './courts/CourtPage.tsx';
import { CourtsPage } from './courts/CourtsPage.tsx';
import { Layout } from './Layout.tsx';
import { NotFoundPage } from './NotFoundPage.tsx';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<CourtsPage />} />
        <Route path="courts/:id" element={<CourtPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
