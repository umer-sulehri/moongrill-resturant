import { lazy, Suspense, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { StoreProvider, AdminScopeProvider } from '@/lib/store';
import Home from '@/pages/home';
import MenuPage from '@/pages/menu';
import Checkout from '@/pages/checkout';
import Track from '@/pages/track';
import Reservations from '@/pages/reservations';
import About from '@/pages/about';
import Contact from '@/pages/contact';
import GetApp from '@/pages/get-app';

// Guests never download the staff pages.
const Dashboard = lazy(() => import('@/pages/admin/dashboard'));
const AdminOrders = lazy(() => import('@/pages/admin/orders'));
const POS = lazy(() => import('@/pages/admin/pos'));
const Kitchen = lazy(() => import('@/pages/admin/kitchen'));
const MenuCMS = lazy(() => import('@/pages/admin/menu-cms'));
const Branches = lazy(() => import('@/pages/admin/branches'));
const AdminReservations = lazy(() => import('@/pages/admin/reservations'));
const DeliveryPage = lazy(() => import('@/pages/admin/delivery'));
const CMS = lazy(() => import('@/pages/admin/cms'));
const InventoryPage = lazy(() => import('@/pages/admin/inventory'));
const RecipesPage = lazy(() => import('@/pages/admin/recipes'));
const PurchasingPage = lazy(() => import('@/pages/admin/purchasing'));
const EmployeesPage = lazy(() => import('@/pages/admin/employees'));
const FinancePage = lazy(() => import('@/pages/admin/finance'));
const RolesPage = lazy(() => import('@/pages/admin/roles'));
const DesktopPage = lazy(() => import('@/pages/admin/desktop'));
const BillingPage = lazy(() => import('@/pages/admin/billing'));

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15000, retry: (n, e) => n < 2 && !((e as { status?: number }).status! < 500), refetchOnWindowFocus: false } } });

function Router() {
  return (
    <RoutedErrorBoundary>
      <Suspense fallback={<div className="grid min-h-[100dvh] place-items-center text-sm text-muted-foreground">Loading...</div>}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/menu" component={MenuPage} />
        <Route path="/checkout" component={Checkout} />
        <Route path="/track" component={Track} />
        <Route path="/orders/:orderNumber" component={Track} />
        <Route path="/reservations" component={Reservations} />
        <Route path="/about" component={About} />
        <Route path="/contact" component={Contact} />
        <Route path="/app" component={GetApp} />
        <Route path="/admin" component={Dashboard} />
        <Route path="/admin/orders" component={AdminOrders} />
        <Route path="/admin/pos" component={POS} />
        <Route path="/admin/kitchen" component={Kitchen} />
        <Route path="/admin/menu" component={MenuCMS} />
        <Route path="/admin/branches" component={Branches} />
        <Route path="/admin/reservations" component={AdminReservations} />
        <Route path="/admin/delivery" component={DeliveryPage} />
        <Route path="/admin/cms" component={CMS} />
        <Route path="/admin/inventory" component={InventoryPage} />
        <Route path="/admin/recipes" component={RecipesPage} />
        <Route path="/admin/purchasing" component={PurchasingPage} />
        <Route path="/admin/employees" component={EmployeesPage} />
        <Route path="/admin/finance" component={FinancePage} />
        <Route path="/admin/roles" component={RolesPage} />
        <Route path="/admin/desktop" component={DesktopPage} />
        <Route path="/admin/billing" component={BillingPage} />
        <Route component={NotFound} />
      </Switch>
      </Suspense>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <StoreProvider>
          <AdminScopeProvider>
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
              <Router />
            </WouterRouter>
          </AdminScopeProvider>
        </StoreProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
