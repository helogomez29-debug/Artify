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

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [items, setItems] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem("artify-cart");
    return saved ? JSON.parse(saved) : [];
  });
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    localStorage.setItem("artify-cart", JSON.stringify(items));
  }, [items]);

  useEffect(() => {
    let active = true;

    const loadSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setIsAuthenticated(Boolean(data.session));
    };

    void loadSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setIsAuthenticated(Boolean(session));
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

    setItems((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        toast({
          title: "Atualizado!",
          description: `${product.name} - quantidade atualizada no carrinho`,
        });
        return prev.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }
      toast({
        title: "Adicionado ao carrinho!",
        description: product.name,
      });
      return [...prev, { ...product, quantity }];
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

    if (quantity < 1) {
      removeFromCart(productId);
      return;
    }
    setItems((prev) =>
      prev.map((item) => (item.id === productId ? { ...item, quantity } : item))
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
