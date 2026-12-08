// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { inboxLoginDestination } from './components/inbox/inboxLink';
import { ThemeModeProvider } from './ThemeMode';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import Privacy from './pages/Privacy';
import Terms from './pages/Terms';
import CheckEmail from './pages/CheckEmail';
import Dashboard from './pages/Dashboard';

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const token = localStorage.getItem('token');
  if (!token) return <Navigate to={inboxLoginDestination(location.search).replace(/^\/app/, '/login')} replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ThemeModeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/lupa-password" element={<ForgotPassword />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/cek-email" element={<CheckEmail />} />

          <Route path="/app/*" element={<PrivateRoute><Dashboard /></PrivateRoute>} />

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </ThemeModeProvider>
  );
}
