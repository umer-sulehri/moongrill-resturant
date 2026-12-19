import { type ReactNode } from 'react';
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
import Dashboard from '@/pages/admin/dashboard';
import AdminOrders from '@/pages/admin/orders';
import POS from '@/pages/admin/pos';
import Kitchen from '@/pages/admin/kitchen';
import MenuCMS from '@/pages/admin/menu-cms';
import Branches from '@/pages/admin/branches';
import AdminReservations from '@/pages/admin/reservations';
import DeliveryPage from '@/pages/admin/delivery';
import CMS from '@/pages/admin/cms';
import InventoryPage from '@/pages/admin/inventory';
import RecipesPage from '@/pages/admin/recipes';
import PurchasingPage from '@/pages/admin/purchasing';
import EmployeesPage from '@/pages/admin/employees';
import FinancePage from '@/pages/admin/finance';
import RolesPage from '@/pages/admin/roles';
import BillingPage from '@/pages/admin/billing';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15000, refetchOnWindowFocus: false } } });

function Router() {
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/menu" component={MenuPage} />
        <Route path="/checkout" component={Checkout} />
        <Route path="/track" component={Track} />
        <Route path="/orders/:orderNumber" component={Track} />
        <Route path="/reservations" component={Reservations} />
        <Route path="/about" component={About} />
        <Route path="/contact" component={Contact} />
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
        <Route path="/admin/billing" component={BillingPage} />
        <Route component={NotFound} />
      </Switch>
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
