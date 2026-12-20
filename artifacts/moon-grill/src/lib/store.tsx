import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

export interface CartLine {
  key: string;
  branchId: number;
  menuItemId: number;
  name: string;
  imageUrl?: string | null;
  variantId: number | null;
  variantName: string | null;
  addonOptionIds: number[];
  addonLabels: string[];
  unitPrice: number;
  quantity: number;
  specialInstructions: string;
}

interface Store {
  branchId: number | null;
  setBranchId: (id: number) => void;
  branchPickerOpen: boolean;
  setBranchPickerOpen: (v: boolean) => void;
  cart: CartLine[];
  cartOpen: boolean;
  setCartOpen: (v: boolean) => void;
  addLine: (l: Omit<CartLine, "key">) => void;
  setQty: (key: string, q: number) => void;
  removeLine: (key: string) => void;
  clearCart: () => void;
  count: number;
  subtotal: number;
}

const Ctx = createContext<Store | null>(null);
const BK = "moongrill.branch";
const CK = "moongrill.cart";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [branchId, setBranchIdState] = useState<number | null>(() => {
    const v = localStorage.getItem(BK);
    return v ? Number(v) : null;
  });
  const [branchPickerOpen, setBranchPickerOpen] = useState(false);
  const [cartOpen, setCartOpenState] = useState(false);
  /** True after the guest hid the order card, so adding more dishes does not open it again. */
  const hidden = useRef(false);
  const setCartOpen = useCallback((v: boolean) => {
    hidden.current = !v;
    setCartOpenState(v);
  }, []);
  const [cart, setCart] = useState<CartLine[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(CK) || "[]");
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(CK, JSON.stringify(cart));
    if (!cart.length) hidden.current = false;
  }, [cart]);

  const setBranchId = useCallback((id: number) => {
    localStorage.setItem(BK, String(id));
    setBranchIdState(id);
    setCart((c) => c.filter((l) => l.branchId === id));
  }, []);

  const addLine = useCallback((l: Omit<CartLine, "key">) => {
    setCart((c) => {
      const sig = `${l.menuItemId}|${l.variantId}|${[...l.addonOptionIds].sort().join(",")}|${l.specialInstructions}`;
      const found = c.find((x) => `${x.menuItemId}|${x.variantId}|${[...x.addonOptionIds].sort().join(",")}|${x.specialInstructions}` === sig);
      if (found) return c.map((x) => (x === found ? { ...x, quantity: x.quantity + l.quantity } : x));
      return [...c, { ...l, key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }];
    });
    if (!hidden.current) setCartOpenState(true);
  }, []);
  const setQty = useCallback((key: string, q: number) => {
    setCart((c) => (q <= 0 ? c.filter((x) => x.key !== key) : c.map((x) => (x.key === key ? { ...x, quantity: q } : x))));
  }, []);
  const removeLine = useCallback((key: string) => setCart((c) => c.filter((x) => x.key !== key)), []);
  const clearCart = useCallback(() => { setCart([]); setCartOpenState(false); }, []);

  const value = useMemo<Store>(
    () => ({
      branchId,
      setBranchId,
      branchPickerOpen,
      setBranchPickerOpen,
      cart,
      cartOpen,
      setCartOpen,
      addLine,
      setQty,
      removeLine,
      clearCart,
      count: cart.reduce((a, l) => a + l.quantity, 0),
      subtotal: cart.reduce((a, l) => a + l.unitPrice * l.quantity, 0),
    }),
    [branchId, setBranchId, branchPickerOpen, cart, cartOpen, setCartOpen, addLine, setQty, removeLine, clearCart],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const c = useContext(Ctx);
  if (!c) throw new Error("StoreProvider missing");
  return c;
}

// Admin scope: null = all branches; activeRoleSlug controls live RBAC preview & access
interface AdminScope {
  scope: number | null;
  setScope: (v: number | null) => void;
  activeRoleSlug: string;
  setActiveRoleSlug: (slug: string) => void;
}
const AdminCtx = createContext<AdminScope | null>(null);
export function AdminScopeProvider({ children }: { children: ReactNode }) {
  const [scope, setScopeState] = useState<number | null>(() => {
    const v = localStorage.getItem("moongrill.adminScope");
    return v && v !== "all" ? Number(v) : null;
  });
  const [activeRoleSlug, setActiveRoleSlugState] = useState<string>(() => {
    return localStorage.getItem("moongrill.activeRole") || "";
  });
  const setScope = useCallback((v: number | null) => {
    localStorage.setItem("moongrill.adminScope", v == null ? "all" : String(v));
    setScopeState(v);
  }, []);
  const setActiveRoleSlug = useCallback((slug: string) => {
    localStorage.setItem("moongrill.activeRole", slug);
    setActiveRoleSlugState(slug);
  }, []);
  const value = useMemo(
    () => ({ scope, setScope, activeRoleSlug, setActiveRoleSlug }),
    [scope, setScope, activeRoleSlug, setActiveRoleSlug],
  );
  return <AdminCtx.Provider value={value}>{children}</AdminCtx.Provider>;
}
export function useAdminScope(): AdminScope {
  const c = useContext(AdminCtx);
  if (!c) throw new Error("AdminScopeProvider missing");
  return c;
}
