import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { CreditCard, Smartphone, FileText, MapPin, Truck } from "lucide-react";
import { useCart } from "@/contexts/CartContext";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { formatCurrencyBRL } from "@/lib/currency";

type PaymentMethod = "pix" | "card" | "boleto";

interface OrderSnapshot {
  id: string;
  subtotal: number;
  shipping: number;
  total: number;
  paymentMethod: PaymentMethod;
  createdAt: string;
  address: {
    street: string;
    number: string;
    complement: string;
    neighborhood: string;
    city: string;
    state: string;
    cep: string;
  };
}

const ORDER_STORAGE_PREFIX = "artify-order:";

const isMissingColumnError = (errorCode?: string) => errorCode === "42703" || errorCode === "PGRST204";

const Checkout = () => {
  const navigate = useNavigate();
  const { items: cartItems, subtotal, clearCart } = useCart();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("pix");
  const [cep, setCep] = useState("");
  const [shippingCalculated, setShippingCalculated] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);

  const shipping = shippingCalculated ? (subtotal > 200 ? 0 : 15) : 0;
  const total = subtotal + shipping;

  const [address, setAddress] = useState({
    street: "",
    number: "",
    complement: "",
    neighborhood: "",
    city: "",
    state: "",
    cep: "",
  });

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

  const handleCalculateShipping = () => {
    const normalized = cep.replace(/\D/g, "");
    if (normalized.length === 8) {
      setCep(normalized);
      setShippingCalculated(true);
      setAddress((prev) => ({ ...prev, cep: normalized }));
      toast({ title: "Frete calculado!", description: "Entrega em 5-7 dias uteis" });
      return;
    }

    toast({ title: "CEP invalido", description: "Digite 8 numeros", variant: "destructive" });
  };

  const insertOrderWithFallback = async (userId: string) => {
    const normalizedCep = cep.replace(/\D/g, "");
    const cleanState = address.state.trim().toUpperCase().slice(0, 2);
    const cleanStreet = address.street.trim();
    const cleanNumber = address.number.trim();
    const cleanComplement = address.complement.trim();
    const cleanNeighborhood = address.neighborhood.trim();
    const cleanCity = address.city.trim();

    const orderCandidates: Record<string, unknown>[] = [
      {
        comprador_id: userId,
        subtotal,
        total,
        frete: shipping,
        status: "confirmado",
        metodo_pagamento: paymentMethod,
        cep: normalizedCep,
        cidade: cleanCity,
        estado: cleanState,
        logradouro: cleanStreet,
        numero: cleanNumber,
        complemento: cleanComplement || null,
        bairro: cleanNeighborhood,
      },
      {
        comprador_id: userId,
        valor_subtotal: subtotal,
        valor_total: total,
        valor_frete: shipping,
        status: "confirmado",
        forma_pagamento: paymentMethod,
        cep: normalizedCep,
        cidade: cleanCity,
        estado: cleanState,
        rua: cleanStreet,
        numero: cleanNumber,
        complemento: cleanComplement || null,
        bairro: cleanNeighborhood,
      },
      {
        comprador_id: userId,
        total,
        status: "confirmado",
      },
      {
        comprador_id: userId,
      },
    ];

    let lastError: { message?: string; code?: string } | null = null;

    for (const payload of orderCandidates) {
      const { data, error } = await supabase.from("pedido").insert(payload).select("*").single();
      if (!error && data) {
        const orderIdValue =
          (typeof data.id === "string" || typeof data.id === "number" ? data.id : null) ??
          (typeof data.pedido_id === "string" || typeof data.pedido_id === "number" ? data.pedido_id : null);

        if (orderIdValue !== null) return String(orderIdValue);

        throw new Error("Pedido criado, mas sem identificador retornado.");
      }

      if (error) {
        lastError = error;
        if (!isMissingColumnError(error.code)) continue;
      }
    }

    throw new Error(lastError?.message ?? "Nao foi possivel criar o pedido.");
  };

  const insertOrderItemsWithFallback = async (orderId: string) => {
    for (const item of cartItems) {
      const itemCandidates: Record<string, unknown>[] = [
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
          qtd: item.quantity,
          preco_unitario: item.price,
          valor_total: item.price * item.quantity,
        },
        {
          pedido_id: orderId,
          produto_id: item.id,
          quantidade: item.quantity,
        },
        {
          pedido_id: orderId,
          produto_id: item.id,
          qtd: item.quantity,
        },
        {
          pedido_id: orderId,
          produto_id: item.id,
        },
      ];

      let inserted = false;
      let lastError: { message?: string } | null = null;

      for (const payload of itemCandidates) {
        const { error } = await supabase.from("item_pedido").insert(payload);
        if (!error) {
          inserted = true;
          break;
        }

        lastError = error;
        if (!isMissingColumnError(error.code)) continue;
      }

      if (!inserted) {
        throw new Error(lastError?.message ?? "Falha ao salvar itens do pedido.");
      }
    }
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

    const normalizedCep = cep.replace(/\D/g, "");
    if (
      !address.street.trim() ||
      !address.number.trim() ||
      !address.neighborhood.trim() ||
      !address.city.trim() ||
      !address.state.trim() ||
      normalizedCep.length !== 8 ||
      !shippingCalculated
    ) {
      toast({
        title: "Endereco incompleto",
        description: "Preencha os campos obrigatorios e calcule o frete.",
        variant: "destructive",
      });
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
      await insertOrderItemsWithFallback(orderId);

      const snapshot: OrderSnapshot = {
        id: orderId,
        subtotal,
        shipping,
        total,
        paymentMethod,
        createdAt: new Date().toISOString(),
        address: {
          street: address.street.trim(),
          number: address.number.trim(),
          complement: address.complement.trim(),
          neighborhood: address.neighborhood.trim(),
          city: address.city.trim(),
          state: address.state.trim().toUpperCase().slice(0, 2),
          cep: normalizedCep,
        },
      };
      localStorage.setItem(`${ORDER_STORAGE_PREFIX}${orderId}`, JSON.stringify(snapshot));

      clearCart();
      navigate(`/pedido/${orderId}`);
      toast({
        title: "Pedido confirmado!",
        description: `Pedido #${orderId} realizado com sucesso.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro desconhecido ao salvar pedido.";
      toast({
        title: "Falha ao confirmar pedido",
        description: message,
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
          <Card className="p-12 text-center max-w-md mx-auto">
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
          <Card className="p-12 text-center max-w-md mx-auto">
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
          <h1 className="text-4xl font-bold mb-8">Finalizar Pedido</h1>

          <div className="grid lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              <Card className="p-6">
                <h2 className="text-xl font-bold mb-4">Produtos Selecionados</h2>
                <div className="space-y-4">
                  {cartItems.map((item) => (
                    <div key={item.id} className="flex gap-4">
                      <img src={item.image} alt={item.name} className="w-20 h-20 rounded-lg object-cover" />
                      <div className="flex-1">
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
                  <MapPin className="h-5 w-5 text-primary" />
                  <h2 className="text-xl font-bold">Endereco de Entrega</h2>
                </div>
                <div className="grid gap-4">
                  <div className="grid md:grid-cols-3 gap-4">
                    <div className="md:col-span-2 space-y-2">
                      <Label htmlFor="street">Rua *</Label>
                      <Input id="street" value={address.street} onChange={(e) => setAddress({ ...address, street: e.target.value })} placeholder="Nome da rua" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="number">Numero *</Label>
                      <Input id="number" value={address.number} onChange={(e) => setAddress({ ...address, number: e.target.value })} placeholder="123" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="complement">Complemento</Label>
                    <Input
                      id="complement"
                      value={address.complement}
                      onChange={(e) => setAddress({ ...address, complement: e.target.value })}
                      placeholder="Apto, bloco, etc"
                    />
                  </div>
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="neighborhood">Bairro *</Label>
                      <Input
                        id="neighborhood"
                        value={address.neighborhood}
                        onChange={(e) => setAddress({ ...address, neighborhood: e.target.value })}
                        placeholder="Bairro"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="city">Cidade *</Label>
                      <Input id="city" value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} placeholder="Cidade" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="state">UF *</Label>
                    <Input
                      id="state"
                      value={address.state}
                      maxLength={2}
                      onChange={(e) => setAddress({ ...address, state: e.target.value.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 2) })}
                      placeholder="SP"
                    />
                  </div>
                </div>
              </Card>

              <Card className="p-6">
                <div className="flex items-center gap-2 mb-4">
                  <CreditCard className="h-5 w-5 text-primary" />
                  <h2 className="text-xl font-bold">Metodo de Pagamento</h2>
                </div>
                <RadioGroup value={paymentMethod} onValueChange={(value) => setPaymentMethod(value as PaymentMethod)}>
                  <div className="flex items-center space-x-2 p-4 border rounded-lg">
                    <RadioGroupItem value="pix" id="pix" />
                    <Label htmlFor="pix" className="flex items-center gap-2 cursor-pointer flex-1">
                      <Smartphone className="h-5 w-5" />
                      <div>
                        <p className="font-medium">PIX</p>
                        <p className="text-sm text-muted-foreground">Pagamento instantaneo</p>
                      </div>
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2 p-4 border rounded-lg">
                    <RadioGroupItem value="card" id="card" />
                    <Label htmlFor="card" className="flex items-center gap-2 cursor-pointer flex-1">
                      <CreditCard className="h-5 w-5" />
                      <div>
                        <p className="font-medium">Cartao de Credito</p>
                        <p className="text-sm text-muted-foreground">Em ate 12x sem juros</p>
                      </div>
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2 p-4 border rounded-lg">
                    <RadioGroupItem value="boleto" id="boleto" />
                    <Label htmlFor="boleto" className="flex items-center gap-2 cursor-pointer flex-1">
                      <FileText className="h-5 w-5" />
                      <div>
                        <p className="font-medium">Boleto Bancario</p>
                        <p className="text-sm text-muted-foreground">Vencimento em 3 dias</p>
                      </div>
                    </Label>
                  </div>
                </RadioGroup>
              </Card>
            </div>

            <div>
              <Card className="p-6 sticky top-20">
                <h2 className="text-xl font-bold mb-4">Resumo do Pedido</h2>

                <div className="space-y-2 mb-4">
                  <Label htmlFor="cep">
                    <Truck className="h-4 w-4 inline mr-1" />
                    Calcular Frete
                  </Label>
                  <div className="flex gap-2">
                    <Input id="cep" placeholder="00000-000" value={cep} onChange={(e) => setCep(e.target.value.replace(/\D/g, "").slice(0, 8))} maxLength={8} />
                    <Button variant="secondary" onClick={handleCalculateShipping}>
                      Calcular
                    </Button>
                  </div>
                  {shippingCalculated && <p className="text-xs text-green-600">Frete calculado - Entrega em 5-7 dias</p>}
                </div>

                <Separator className="my-4" />

                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-medium">{formatCurrencyBRL(subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Frete</span>
                    <span className="font-medium">{!shippingCalculated ? "Calcular" : shipping === 0 ? "Gratis" : formatCurrencyBRL(shipping)}</span>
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
