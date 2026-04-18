import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Trash2, Plus, Minus } from "lucide-react";
import { Link } from "react-router-dom";
import { useCart } from "@/contexts/CartContext";
import { formatCurrencyBRL } from "@/lib/currency";

const Cart = () => {
  const { items: cartItems, subtotal, updateQuantity, removeFromCart, isAuthenticated } = useCart();
  const total = subtotal;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1">
        <section className="container px-4 md:px-6 py-12">
          <h1 className="text-3xl md:text-4xl font-bold mb-8">Carrinho de Compras</h1>

          {!isAuthenticated ? (
            <Card className="p-6 md:p-12 text-center">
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
            <Card className="p-6 md:p-12 text-center">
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
                    <div className="flex flex-col sm:flex-row gap-4">
                      <img src={item.image} alt={item.name} className="w-full sm:w-24 h-48 sm:h-24 rounded-lg object-cover" />
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold mb-1">{item.name}</h3>
                        <p className="text-sm text-muted-foreground mb-2">por {item.artist}</p>
                        <p className="text-xs text-muted-foreground mb-2">Estoque disponivel: {item.stock}</p>
                        <p className="font-bold text-primary">{formatCurrencyBRL(item.price)}</p>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3">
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
                            disabled={item.quantity >= item.stock}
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
                  <p className="text-xs text-muted-foreground mb-4">
                    Pagamento e entrega sao combinados diretamente com o artesao na finalizacao.
                  </p>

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
