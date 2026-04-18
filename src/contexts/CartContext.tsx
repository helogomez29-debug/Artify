import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { Product } from "@/data/products";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";

interface CartItem extends Product {
  quantity: number;
}

interface CartContextType {
  items: CartItem[];
  isAuthenticated: boolean;
  addToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  totalItems: number;
  subtotal: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);
const LEGACY_CART_STORAGE_KEY = "artify-cart";
const CART_STORAGE_PREFIX = "artify-cart:";

const readCartFromStorage = (storageKey: string): CartItem[] => {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
};

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [storageKey, setStorageKey] = useState(`${CART_STORAGE_PREFIX}guest`);
  const [hasHydratedStorage, setHasHydratedStorage] = useState(false);

  useEffect(() => {
    if (!hasHydratedStorage) return;
    localStorage.setItem(storageKey, JSON.stringify(items));
  }, [hasHydratedStorage, items, storageKey]);

  useEffect(() => {
    let active = true;

    const syncSessionCart = (userId: string | null) => {
      if (!active) return;

      if (!userId) {
        setIsAuthenticated(false);
        setStorageKey(`${CART_STORAGE_PREFIX}guest`);
        setItems([]);
        setHasHydratedStorage(true);
        return;
      }

      const nextStorageKey = `${CART_STORAGE_PREFIX}${userId}`;
      const existingUserCart = localStorage.getItem(nextStorageKey);
      const legacyCart = localStorage.getItem(LEGACY_CART_STORAGE_KEY);

      if (!existingUserCart && legacyCart) {
        localStorage.setItem(nextStorageKey, legacyCart);
        localStorage.removeItem(LEGACY_CART_STORAGE_KEY);
      }

      setIsAuthenticated(true);
      setStorageKey(nextStorageKey);
      setItems(readCartFromStorage(nextStorageKey));
      setHasHydratedStorage(true);
    };

    const loadSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      syncSessionCart(data.session?.user.id ?? null);
    };

    void loadSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      syncSessionCart(session?.user.id ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const ensureAuthenticatedForCommerce = (description: string) => {
    if (isAuthenticated) return true;
    toast({
      title: "Login necessario",
      description,
      variant: "destructive",
    });
    return false;
  };

  const addToCart = (product: Product, quantity: number = 1) => {
    if (!ensureAuthenticatedForCommerce("Entre com sua conta para adicionar produtos ao carrinho.")) return;
    const maxStock = Math.max(0, Number(product.stock ?? 0));
    if (maxStock < 1) {
      toast({
        title: "Estoque indisponivel",
        description: "Esse produto nao possui estoque no momento.",
        variant: "destructive",
      });
      return;
    }
    const requestedQty = Math.max(1, Math.floor(Number(quantity) || 1));

    setItems((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        if (existing.quantity >= maxStock) {
          toast({
            title: "Limite de estoque atingido",
            description: `Voce ja adicionou o maximo disponivel (${maxStock}).`,
            variant: "destructive",
          });
          return prev;
        }
        const nextQty = Math.min(existing.quantity + requestedQty, maxStock);
        toast({
          title: "Atualizado!",
          description: `${product.name} - quantidade atualizada no carrinho`,
        });
        return prev.map((item) =>
          item.id === product.id
            ? { ...item, quantity: nextQty }
            : item
        );
      }
      const initialQty = Math.min(requestedQty, maxStock);
      toast({
        title: "Adicionado ao carrinho!",
        description: product.name,
      });
      return [...prev, { ...product, quantity: initialQty }];
    });
  };

  const removeFromCart = (productId: string) => {
    if (!ensureAuthenticatedForCommerce("Entre com sua conta para alterar o carrinho.")) return;

    setItems((prev) => prev.filter((item) => item.id !== productId));
    toast({
      title: "Removido do carrinho",
      variant: "destructive",
    });
  };

  const updateQuantity = (productId: string, quantity: number) => {
    if (!ensureAuthenticatedForCommerce("Entre com sua conta para alterar o carrinho.")) return;

    const requestedQty = Math.floor(Number(quantity) || 0);
    if (requestedQty < 1) {
      removeFromCart(productId);
      return;
    }
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== productId) return item;
        const maxStock = Math.max(0, Number(item.stock ?? 0));
        if (maxStock < 1) return { ...item, quantity: 1 };
        if (requestedQty > maxStock) {
          toast({
            title: "Limite de estoque",
            description: `Quantidade ajustada para o maximo disponivel (${maxStock}).`,
            variant: "destructive",
          });
        }
        return { ...item, quantity: Math.min(requestedQty, maxStock) };
      }),
    );
  };

  const clearCart = () => {
    if (!ensureAuthenticatedForCommerce("Entre com sua conta para concluir esta acao.")) return;

    setItems([]);
    toast({
      title: "Carrinho limpo",
    });
  };

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        isAuthenticated,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        totalItems,
        subtotal,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within CartProvider");
  return context;
};
