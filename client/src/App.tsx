import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { AdminDashboard } from '@/pages/admin/AdminDashboard';
import { AdminTripsPage } from '@/pages/admin/AdminTripsPage';
import { AuditUsagePage } from '@/pages/admin/AuditUsagePage';
import { EvalLabPage } from '@/pages/admin/EvalLabPage';
import { BookingPage } from '@/pages/BookingPage';
import { HomePage } from '@/pages/HomePage';
import { LoginPage } from '@/pages/LoginPage';
import { MyTripsPage } from '@/pages/MyTripsPage';
import { SearchPage } from '@/pages/SearchPage';
import { TripPage } from '@/pages/TripPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        {/* Traveller */}
        <Route path="/" element={<ProtectedRoute role="traveller"><HomePage /></ProtectedRoute>} />
        <Route path="/search" element={<ProtectedRoute role="traveller"><SearchPage /></ProtectedRoute>} />
        <Route path="/trip/:id" element={<ProtectedRoute role="traveller"><TripPage /></ProtectedRoute>} />
        <Route path="/my-trips" element={<ProtectedRoute role="traveller"><MyTripsPage /></ProtectedRoute>} />
        {/* Both roles (the server checks ownership) */}
        <Route path="/booking/:id" element={<BookingPage />} />
        {/* Admin */}
        <Route path="/admin" element={<ProtectedRoute role="admin"><AdminDashboard /></ProtectedRoute>} />
        <Route path="/admin/trips" element={<ProtectedRoute role="admin"><AdminTripsPage /></ProtectedRoute>} />
        <Route path="/admin/usage" element={<ProtectedRoute role="admin"><AuditUsagePage /></ProtectedRoute>} />
        <Route path="/admin/eval" element={<ProtectedRoute role="admin"><EvalLabPage /></ProtectedRoute>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
