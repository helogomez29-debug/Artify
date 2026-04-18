import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Trash2, Plus, Minus, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import { useCart } from "@/contexts/CartContext";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatCurrencyBRL } from "@/lib/currency";

const Cart = () => {
  const { items: cartItems, subtotal, updateQuantity, removeFromCart, isAuthenticated } = useCart();
  const [cep, setCep] = useState("");
  const [shippingCalculated, setShippingCalculated] = useState(false);

  const shipping = shippingCalculated ? (subtotal > 200 ? 0 : 15) : 0;
  const total = subtotal + shipping;

  useEffect(() => {
    let active = true;

    const loadSavedCep = async () => {
      if (!isAuthenticated) return;
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const { data: userRow, error } = await supabase
        .from("users")
        .select("cep")
        .eq("id", sessionData.session.user.id)
        .maybeSingle();

      if (!active) return;
      if (error?.code === "42703" || error?.code === "PGRST204") return;
      if (error) return;

      const normalized = (userRow?.cep ?? "").replace(/\D/g, "").slice(0, 8);
      if (normalized.length === 8) setCep(normalized);
    };

    void loadSavedCep();

    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const handleCalculateShipping = () => {
    const normalized = cep.replace(/\D/g, "");
    if (normalized.length === 8) {
      setShippingCalculated(true);
    } else {
      alert("CEP invalido! Digite 8 numeros.");
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1">
        <section className="container px-4 md:px-6 py-12">
          <h1 className="text-4xl font-bold mb-8">Carrinho de Compras</h1>

          {!isAuthenticated ? (
            <Card className="p-12 text-center">
              <div className="max-w-md mx-auto space-y-4">
                <h2 className="text-2xl font-semibold">Login necessario</h2>
                <p className="text-muted-foreground">
                  Visitantes podem visualizar produtos e artesaos, mas o carrinho exige autenticacao.
                </p>
                <Link to="/auth">
                  <Button size="lg">Entrar para Comprar</Button>
                </Link>
              </div>
            </Card>
          ) : cartItems.length === 0 ? (
            <Card className="p-12 text-center">
              <div className="max-w-md mx-auto space-y-4">
                <h2 className="text-2xl font-semibold">Seu carrinho esta vazio</h2>
                <p className="text-muted-foreground">
                  Explore nossos produtos artesanais e adicione suas pecas favoritas!
                </p>
                <Link to="/produtos">
                  <Button size="lg">Explorar Produtos</Button>
                </Link>
              </div>
            </Card>
          ) : (
            <div className="grid lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-4">
                {cartItems.map((item) => (
                  <Card key={item.id} className="p-4">
                    <div className="flex gap-4">
                      <img src={item.image} alt={item.name} className="w-24 h-24 rounded-lg object-cover" />
                      <div className="flex-1">
                        <h3 className="font-semibold mb-1">{item.name}</h3>
                        <p className="text-sm text-muted-foreground mb-2">por {item.artist}</p>
                        <p className="font-bold text-primary">{formatCurrencyBRL(item.price)}</p>
                      </div>
                      <div className="flex flex-col items-end justify-between">
                        <Button variant="ghost" size="icon" onClick={() => removeFromCart(item.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                          <span className="w-8 text-center">{item.quantity}</span>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              <div>
                <Card className="p-6 sticky top-20">
                  <h2 className="text-xl font-bold mb-4">Resumo do Pedido</h2>

                  <div className="space-y-2 mb-4">
                    <Label htmlFor="cep">Calcular Frete</Label>
                    <div className="flex gap-2">
                      <Input
                        id="cep"
                        placeholder="00000-000"
                        value={cep}
                        onChange={(e) => setCep(e.target.value.replace(/\D/g, ""))}
                        maxLength={8}
                      />
                      <Button variant="secondary" onClick={handleCalculateShipping}>
                        <Truck className="h-4 w-4" />
                      </Button>
                    </div>
                    {shippingCalculated && (
                      <p className="text-xs text-green-600">Frete calculado para CEP {cep}</p>
                    )}
                  </div>

                  <Separator className="my-4" />

                  <div className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Subtotal</span>
                      <span className="font-medium">{formatCurrencyBRL(subtotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Frete</span>
                      <span className="font-medium">
                        {!shippingCalculated ? "Calcular" : shipping === 0 ? "Gratis" : formatCurrencyBRL(shipping)}
                      </span>
                    </div>
                    {subtotal < 200 && subtotal > 0 && (
                      <p className="text-xs text-muted-foreground">Frete gratis acima de R$ 200,00</p>
                    )}
                    <Separator />
                    <div className="flex justify-between text-lg font-bold">
                      <span>Total</span>
                      <span className="text-primary">{formatCurrencyBRL(total)}</span>
                    </div>
                  </div>
                  <Link to="/finalizar">
                    <Button className="w-full mt-6" size="lg" disabled={cartItems.length === 0}>
                      Finalizar Compra
                    </Button>
                  </Link>
                  <Link to="/produtos">
                    <Button variant="outline" className="w-full mt-3">
                      Continuar Comprando
                    </Button>
                  </Link>
                </Card>
              </div>
            </div>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default Cart;
