import { lazy, Suspense } from 'react';
import { MotionConfig } from 'motion/react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Loader2 } from 'lucide-react';
import { I18nProvider } from '@/i18n/useI18n';
import { ThemeProvider } from '@/lib/theme';
import { AuthProvider } from '@/features/auth/AuthContext';
import { AuthGuard } from '@/features/auth/AuthGuard';
import { PosShell } from '@/components/PosShell';
import { PwaUpdateToast } from '@/components/PwaUpdateToast';
import { BillingPage } from '@/features/billing/BillingPage';

// Lazy-load non-billing routes (including auth front doors) to keep initial /billing chunk lean.
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const SetupPage = lazy(() =>
  import('@/features/auth/SetupPage').then((m) => ({ default: m.SetupPage }))
);
const ProductsPage = lazy(() =>
  import('@/features/products/ProductsPage').then((m) => ({ default: m.ProductsPage }))
);
const CustomersPage = lazy(() =>
  import('@/features/customers/CustomersPage').then((m) => ({ default: m.CustomersPage }))
);
const CustomerLedgerPage = lazy(() =>
  import('@/features/customers/CustomerLedgerPage').then((m) => ({
    default: m.CustomerLedgerPage,
  }))
);
const DayClosePage = lazy(() =>
  import('@/features/dayclose/DayClosePage').then((m) => ({ default: m.DayClosePage }))
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const BillPrintPage = lazy(() =>
  import('@/features/billing/BillPrintPage').then((m) => ({ default: m.BillPrintPage }))
);
const PurchasesPage = lazy(() =>
  import('@/features/purchases/PurchasesPage').then((m) => ({ default: m.PurchasesPage }))
);
const ReportsPage = lazy(() =>
  import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const OfferDraftPage = lazy(() =>
  import('@/features/ai/OfferDraftPage').then((m) => ({ default: m.OfferDraftPage }))
);
const PublicShopPage = lazy(() =>
  import('@/features/public-shop/PublicShopPage').then((m) => ({
    default: m.PublicShopPage,
  }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading" />
    </div>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <BrowserRouter>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  {/* Standalone Auth & Setup */}
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/setup" element={<SetupPage />} />

                  {/* Protected POS Shell routes */}
                  <Route
                    element={
                      <AuthGuard>
                        <PosShell />
                      </AuthGuard>
                    }
                  >
                    <Route path="/" element={<Navigate to="/billing" replace />} />
                    <Route path="/billing" element={<BillingPage />} />
                    <Route path="/products" element={<Suspense fallback={<RouteFallback />}><ProductsPage /></Suspense>} />
                    <Route path="/customers" element={<Suspense fallback={<RouteFallback />}><CustomersPage /></Suspense>} />
                    <Route path="/customers/:id" element={<Suspense fallback={<RouteFallback />}><CustomerLedgerPage /></Suspense>} />
                    <Route path="/day-close" element={<Suspense fallback={<RouteFallback />}><DayClosePage /></Suspense>} />
                    <Route path="/purchases" element={<Suspense fallback={<RouteFallback />}><PurchasesPage /></Suspense>} />
                    <Route path="/reports" element={<Suspense fallback={<RouteFallback />}><ReportsPage /></Suspense>} />
                    <Route path="/offers" element={<Suspense fallback={<RouteFallback />}><OfferDraftPage /></Suspense>} />
                    <Route path="/settings" element={<Suspense fallback={<RouteFallback />}><SettingsPage /></Suspense>} />
                  </Route>

                  {/* Protected 58 mm receipt print view (no POS nav bar) */}
                  <Route
                    path="/bill/:id/print"
                    element={
                      <AuthGuard>
                        <BillPrintPage />
                      </AuthGuard>
                    }
                  />

                  {/* Public read-only shop page (Phase 5) */}
                  <Route path="/s/:shopSlug" element={<PublicShopPage />} />

                  {/* Fallback */}
                  <Route path="*" element={<Navigate to="/billing" replace />} />
                </Routes>
              </Suspense>
              <PwaUpdateToast />
            </BrowserRouter>
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
