import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from './components/AppShell';
import { RequireRole } from './components/RequireRole';
import type { ToastState, ToastTone } from './components/Toast';
import { AdminPage } from './pages/AdminPage';
import { LoginPage } from './pages/LoginPage';
import { OfferDetailPage } from './pages/OfferDetailPage';
import { OffersPage } from './pages/OffersPage';
import { ReservationPage } from './pages/ReservationPage';
import { RetailerPage } from './pages/RetailerPage';
import { SearchPage } from './pages/SearchPage';

export default function App() {
  const [demoEpoch, setDemoEpoch] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => {
      setToast((current) => (current && current.id === toast.id ? null : current));
    }, 4500);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const dismissToast = useCallback(() => setToast(null), []);

  return (
    <BrowserRouter>
      <Routes>
        <Route
          element={
            <AppShell
              demoEpoch={demoEpoch}
              onDemoReset={() => setDemoEpoch((epoch) => epoch + 1)}
              notify={notify}
              toast={toast}
              onDismissToast={dismissToast}
            />
          }
        >
          <Route index element={<SearchPage />} />
          <Route path="offers" element={<OffersPage />} />
          <Route path="offers/:offerId" element={<OfferDetailPage />} />
          <Route path="login" element={<LoginPage />} />
          <Route
            path="reservation/:reference"
            element={
              <RequireRole roles={['customer', 'retailer', 'admin']}>
                <ReservationPage />
              </RequireRole>
            }
          />
          <Route
            path="retailer"
            element={
              <RequireRole roles={['retailer']}>
                <RetailerPage />
              </RequireRole>
            }
          />
          <Route
            path="admin"
            element={
              <RequireRole roles={['admin']}>
                <AdminPage />
              </RequireRole>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
