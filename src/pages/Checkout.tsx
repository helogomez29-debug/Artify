import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { ClipboardList, Truck } from "lucide-react";
import { useCart } from "@/contexts/CartContext";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { formatCurrencyBRL } from "@/lib/currency";
import { isMissingColumnError } from "@/lib/orderDb";

type PaymentMethod = "combinar_chat";

interface OrderSnapshot {
  id: string;
  subtotal: number;
  shipping: number;
  total: number;
  paymentMethod: PaymentMethod;
  createdAt: string;
  orderNote: string;
  preferredContact: string;
}

const ORDER_STORAGE_PREFIX = "artify-order:";
const ORDER_STATUS = "pedido_registrado";

const Checkout = () => {
  const navigate = useNavigate();
  const { items: cartItems, subtotal, clearCart } = useCart();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderNote, setOrderNote] = useState("");
  const [preferredContact, setPreferredContact] = useState("");

  const paymentMethod: PaymentMethod = "combinar_chat";
  const shipping = 0;
  const total = subtotal + shipping;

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

  const insertOrderWithFallback = async (userId: string) => {
    const cleanNote = orderNote.trim();
    const cleanPreferredContact = preferredContact.trim();
    const payloadCandidates: Array<Record<string, unknown>> = [
      {
        comprador_id: userId,
        subtotal,
        total,
        frete: shipping,
        status: ORDER_STATUS,
        metodo_pagamento: paymentMethod,
        observacao_pedido: cleanNote || null,
        contato_preferido: cleanPreferredContact || null,
        pagamento_confirmado: false,
        separacao_artesao_confirmada: false,
        entrega_combinada_confirmada: false,
        produto_recebido_confirmado: false,
      },
      {
        comprador_id: userId,
        subtotal,
        total,
        frete: shipping,
        status: ORDER_STATUS,
        observacao_pedido: cleanNote || null,
        contato_preferido: cleanPreferredContact || null,
      },
      {
        comprador_id: userId,
        subtotal,
        total,
        status: ORDER_STATUS,
      },
      {
        comprador_id: userId,
        status: ORDER_STATUS,
      },
      {
        comprador_id: userId,
      },
    ];

    let lastError: { message?: string; code?: string } | null = null;
    for (const payload of payloadCandidates) {
      const { data, error } = await supabase.from("pedido").insert(payload).select("*").single();
      if (!error && data) {
        const orderIdValue =
          (typeof data.id === "string" || typeof data.id === "number" ? data.id : null) ??
          (typeof data.pedido_id === "string" || typeof data.pedido_id === "number" ? data.pedido_id : null);
        if (orderIdValue !== null) return String(orderIdValue);
        throw new Error("Pedido criado, mas sem identificador retornado.");
      }
      if (!error) continue;
      lastError = error;
      if (!isMissingColumnError(error.code)) break;
    }

    throw new Error(lastError?.message ?? "Nao foi possivel criar o pedido.");
  };

  const insertOrderItemsWithFallback = async (orderId: string) => {
    for (const item of cartItems) {
      if (!item.id || typeof item.id !== "string") {
        throw new Error("Um item do carrinho esta sem identificador valido.");
      }

      const itemPayloadCandidates: Array<Record<string, unknown>> = [
        {
          pedido_id: orderId,
          produto_id: item.id,
          quantidade: item.quantity,
          preco_unitario: item.price,
          subtotal: item.price * item.quantity,
        },
        {
          pedido_id: orderId,
          produto_id: item.id,
          quantidade: item.quantity,
        },
        {
          pedido_id: orderId,
          produto_id: item.id,
        },
      ];

      let saved = false;
      let lastError: { message?: string; code?: string } | null = null;
      for (const payload of itemPayloadCandidates) {
        const { error } = await supabase.from("item_pedido").insert(payload);
        if (!error) {
          saved = true;
          break;
        }
        lastError = error;
        if (!isMissingColumnError(error.code)) break;
      }

      if (!saved) {
        throw new Error(lastError?.message ?? "Falha ao salvar itens do pedido.");
      }
    }
  };

  const deleteOrderByIdFlexible = async (orderId: string) => {
    const byIdRes = await supabase.from("pedido").delete().eq("id", orderId);
    const byLegacyIdRes = await supabase.from("pedido").delete().eq("pedido_id", orderId);
    if (byIdRes.error && !isMissingColumnError(byIdRes.error.code)) return;
    if (byLegacyIdRes.error && !isMissingColumnError(byLegacyIdRes.error.code)) return;
  };

  const handleConfirmOrder = async () => {
    if (!isAuthenticated) {
      toast({
        title: "Login necessario",
        description: "Entre com sua conta para finalizar a compra.",
        variant: "destructive",
      });
      navigate("/auth");
      return;
    }

    setIsSubmittingOrder(true);

    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;

    if (!userId) {
      setIsSubmittingOrder(false);
      toast({
        title: "Sessao expirada",
        description: "Entre novamente para concluir o pedido.",
        variant: "destructive",
      });
      navigate("/auth");
      return;
    }

    try {
      const orderId = await insertOrderWithFallback(userId);

      try {
        await insertOrderItemsWithFallback(orderId);
      } catch (error) {
        await deleteOrderByIdFlexible(orderId);
        throw error;
      }

      const snapshot: OrderSnapshot = {
        id: orderId,
        subtotal,
        shipping,
        total,
        paymentMethod,
        createdAt: new Date().toISOString(),
        orderNote: orderNote.trim(),
        preferredContact: preferredContact.trim(),
      };
      localStorage.setItem(`${ORDER_STORAGE_PREFIX}${orderId}`, JSON.stringify(snapshot));

      clearCart();
      navigate(`/pedido/${orderId}`);
      toast({
        title: "Pedido confirmado!",
        description: `Pedido #${orderId} registrado para negociacao externa.`,
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : "Erro desconhecido ao salvar pedido.";
      const message = rawMessage.toLowerCase().includes("infinite recursion detected in policy")
        ? "As policies de pedido/item_pedido no Supabase estao em recursao. Rode novamente o arquivo supabase_google_auth.sql atualizado e tente de novo."
        : rawMessage;
      toast({
        title: "Falha ao confirmar pedido",
        description: `${message} O carrinho foi mantido para voce tentar novamente.`,
        variant: "destructive",
      });
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  if (cartItems.length === 0) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 container px-4 md:px-6 py-12">
          <Card className="p-6 md:p-12 text-center max-w-md mx-auto">
            <h2 className="text-2xl font-bold mb-4">Carrinho vazio</h2>
            <p className="text-muted-foreground mb-6">Adicione produtos ao carrinho para continuar</p>
            <Button onClick={() => navigate("/produtos")}>Ver Produtos</Button>
          </Card>
        </main>
        <Footer />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 container px-4 md:px-6 py-12">
          <Card className="p-6 md:p-12 text-center max-w-md mx-auto">
            <h2 className="text-2xl font-bold mb-4">Login necessario</h2>
            <p className="text-muted-foreground mb-6">
              Visitantes podem visualizar o site, mas a compra e exclusiva para usuarios logados.
            </p>
            <Button onClick={() => navigate("/auth")}>Entrar para Continuar</Button>
          </Card>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-muted/30">
        <section className="container px-4 md:px-6 py-12">
          <h1 className="text-3xl md:text-4xl font-bold mb-8">Finalizar Pedido</h1>

          <div className="grid lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              <Card className="p-6">
                <h2 className="text-xl font-bold mb-4">Produtos Selecionados</h2>
                <div className="space-y-4">
                  {cartItems.map((item) => (
                    <div key={item.id} className="flex flex-col sm:flex-row gap-4">
                      <img src={item.image} alt={item.name} className="w-full sm:w-20 h-40 sm:h-20 rounded-lg object-cover" />
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold">{item.name}</h3>
                        <p className="text-sm text-muted-foreground">Qtd: {item.quantity}</p>
                        <p className="font-bold text-primary">{formatCurrencyBRL(item.price * item.quantity)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-6">
                <div className="flex items-center gap-2 mb-4">
                  <ClipboardList className="h-5 w-5 text-primary" />
                  <h2 className="text-xl font-bold">Informacoes Essenciais do Pedido</h2>
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                  <Card className="p-4">
                    <div className="space-y-2">
                      <Label htmlFor="order-note">Observacao do pedido (opcional)</Label>
                      <Textarea
                        id="order-note"
                        rows={4}
                        placeholder="Ex: prazo desejado, personalizacao, cor/tamanho."
                        value={orderNote}
                        onChange={(event) => setOrderNote(event.target.value)}
                      />
                    </div>
                  </Card>
                  <Card className="p-4">
                    <div className="space-y-2">
                      <Label htmlFor="preferred-contact">Canal de retorno preferido (opcional)</Label>
                      <Input
                        id="preferred-contact"
                        placeholder="Ex: WhatsApp, Instagram, e-mail"
                        value={preferredContact}
                        onChange={(event) => setPreferredContact(event.target.value)}
                      />
                    </div>
                  </Card>
                </div>
                <div className="mt-4">
                  <p className="text-xs text-muted-foreground">
                    Pagamento, frete e entrega sao combinados fora da plataforma. O ARTIFY registra o pedido para acompanhamento da negociacao.
                  </p>
                </div>
              </Card>
            </div>

            <div>
              <Card className="p-6 sticky top-20">
                <h2 className="text-xl font-bold mb-4">Resumo do Pedido</h2>

                <div className="space-y-2 mb-4">
                  <Label>
                    <Truck className="h-4 w-4 inline mr-1" />
                    Entrega
                  </Label>
                  <p className="text-xs text-muted-foreground">Entrega e envio sao combinados diretamente com o artesao.</p>
                </div>

                <Separator className="my-4" />

                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-medium">{formatCurrencyBRL(subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Frete</span>
                    <span className="font-medium">A combinar com o artesao</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between text-lg font-bold">
                    <span>Total</span>
                    <span className="text-primary">{formatCurrencyBRL(total)}</span>
                  </div>
                </div>

                <Button className="w-full mt-6" size="lg" onClick={() => void handleConfirmOrder()} disabled={isSubmittingOrder}>
                  {isSubmittingOrder ? "Confirmando..." : "Confirmar Pedido"}
                </Button>
              </Card>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default Checkout;
