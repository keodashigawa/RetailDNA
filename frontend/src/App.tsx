import { lazy } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { I18nProvider } from "./i18n";
import { TooltipProvider } from "./components/ui/tooltip";
import { ToastProvider } from "./components/ui/toast";
import { AppLayout } from "./components/layout/AppLayout";
import { ApiError } from "./services/api";

const OverviewPage = lazy(() => import("./pages/OverviewPage"));
const OutletsPage = lazy(() => import("./pages/OutletsPage"));
const OutletDetailPage = lazy(() => import("./pages/OutletDetailPage"));
const StoreDnaIndexPage = lazy(() => import("./pages/StoreDnaIndexPage"));
const ProductsPage = lazy(() => import("./pages/ProductsPage"));
const ProductDetailPage = lazy(() => import("./pages/ProductDetailPage"));
const ForecastPage = lazy(() => import("./pages/ForecastPage"));
const RecommendationsPage = lazy(() => import("./pages/RecommendationsPage"));
const SimulatorPage = lazy(() => import("./pages/SimulatorPage"));
const RiskPage = lazy(() => import("./pages/RiskPage"));
const ModelPage = lazy(() => import("./pages/ModelPage"));
const SupervisorsPage = lazy(() => import("./pages/SupervisorsPage"));
const SupervisorDetailPage = lazy(() => import("./pages/SupervisorDetailPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => {
        // Do not retry client errors (404 etc.), retry network/5xx twice.
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return count < 2;
      },
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <MotionConfig reducedMotion="user">
          <TooltipProvider delayDuration={250}>
            <ToastProvider>
            <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <Routes>
                <Route element={<AppLayout />}>
                  <Route index element={<OverviewPage />} />
                  <Route path="outlets" element={<OutletsPage />} />
                  <Route path="outlets/:id" element={<OutletDetailPage />} />
                  <Route path="dna" element={<StoreDnaIndexPage />} />
                  <Route path="products" element={<ProductsPage />} />
                  <Route path="products/:id" element={<ProductDetailPage />} />
                  <Route path="forecast" element={<ForecastPage />} />
                  <Route path="recommendations" element={<RecommendationsPage />} />
                  <Route path="simulator" element={<SimulatorPage />} />
                  <Route path="risk" element={<RiskPage />} />
                  <Route path="model" element={<ModelPage />} />
                  <Route path="supervisors" element={<SupervisorsPage />} />
                  <Route path="supervisors/:id" element={<SupervisorDetailPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </BrowserRouter>
            </ToastProvider>
          </TooltipProvider>
        </MotionConfig>
      </I18nProvider>
    </QueryClientProvider>
  );
}
