import { useCallback, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from './components/AppShell';
import { RequireRole } from './components/RequireRole';
import type { ToastState, ToastTone } from './components/Toast';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';
import { ContactPage } from './pages/ContactPage';
import { FaqPage } from './pages/FaqPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ForStoresPage } from './pages/ForStoresPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { PrivacyPage, TermsPage } from './pages/LegalPages';
import { LoginPage } from './pages/LoginPage';
import { OfferDetailPage } from './pages/OfferDetailPage';
import { OffersPage } from './pages/OffersPage';
import { ReservationPage } from './pages/ReservationPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { RetailerPage } from './pages/RetailerPage';
import { SearchPage } from './pages/SearchPage';
import { StorePage } from './pages/StorePage';
import { StoresPage } from './pages/StoresPage';

export default function App() {
  const [demoEpoch, setDemoEpoch] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message, tone }));
  }, []);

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
          <Route path="stores" element={<StoresPage />} />
          <Route path="stores/:slug" element={<StorePage />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<LoginPage initialMode="register" />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="how-it-works" element={<HowItWorksPage />} />
          <Route path="for-stores" element={<ForStoresPage />} />
          <Route path="faq" element={<FaqPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route
            path="account"
            element={
              <RequireRole roles={['customer', 'retailer', 'admin']}>
                <AccountPage />
              </RequireRole>
            }
          />
          <Route
            path="account/reservations"
            element={
              <RequireRole roles={['customer']}>
                <AccountPage />
              </RequireRole>
            }
          />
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