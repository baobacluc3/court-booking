import { Route, Routes } from 'react-router';
import { LoginPage } from './auth/LoginPage.tsx';
import { RegisterPage } from './auth/RegisterPage.tsx';
import { RequireLogin } from './auth/RequireLogin.tsx';
import { BookingPage } from './bookings/BookingPage.tsx';
import { MyBookingsPage } from './bookings/MyBookingsPage.tsx';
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
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route element={<RequireLogin />}>
          <Route path="bookings" element={<MyBookingsPage />} />
          <Route path="bookings/:id" element={<BookingPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
