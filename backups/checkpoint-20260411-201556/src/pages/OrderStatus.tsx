import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { CheckCircle, Package, Truck, MapPin } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatCurrencyBRL } from "@/lib/currency";

interface OrderSnapshot {
  id: string;
  subtotal: number;
  shipping: number;
  total: number;
  paymentMethod: string;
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

const getNumberValue = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

const getTextValue = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length > 0 ? clean : null;
};

const OrderStatus = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const [orderSnapshot, setOrderSnapshot] = useState<OrderSnapshot | null>(null);
  const [isLoadingOrder, setIsLoadingOrder] = useState(true);
  const [statusLabel, setStatusLabel] = useState("Pedido confirmado");

  useEffect(() => {
    let active = true;

    const loadOrder = async () => {
      if (!orderId) {
        if (active) setIsLoadingOrder(false);
        return;
      }

      let localSnapshot: OrderSnapshot | null = null;
      const localRaw = localStorage.getItem(`${ORDER_STORAGE_PREFIX}${orderId}`);
      if (localRaw) {
        try {
          const parsed = JSON.parse(localRaw) as OrderSnapshot;
          localSnapshot = parsed;
          if (active) setOrderSnapshot(parsed);
        } catch {
          // ignora snapshot invalido
        }
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        if (active) setIsLoadingOrder(false);
        return;
      }

      const tryFetchById = async (column: "id" | "pedido_id") => {
        return supabase.from("pedido").select("*").eq(column, orderId).maybeSingle();
      };

      let pedidoRes = await tryFetchById("id");
      if (pedidoRes.error?.code === "42703" || pedidoRes.error?.code === "PGRST204") {
        pedidoRes = await tryFetchById("pedido_id");
      }

      if (pedidoRes.data && active) {
        const subtotal =
          getNumberValue(pedidoRes.data.subtotal) ??
          getNumberValue(pedidoRes.data.valor_subtotal) ??
          localSnapshot?.subtotal ??
          0;
        const shipping =
          getNumberValue(pedidoRes.data.frete) ??
          getNumberValue(pedidoRes.data.valor_frete) ??
          localSnapshot?.shipping ??
          0;
        const total =
          getNumberValue(pedidoRes.data.total) ??
          getNumberValue(pedidoRes.data.valor_total) ??
          subtotal + shipping;

        const createdAt =
          getTextValue(pedidoRes.data.created_at) ??
          getTextValue(pedidoRes.data.data_criacao) ??
          localSnapshot?.createdAt ??
          new Date().toISOString();

        const updated: OrderSnapshot = {
          id: orderId,
          subtotal,
          shipping,
          total,
          paymentMethod:
            getTextValue(pedidoRes.data.metodo_pagamento) ??
            getTextValue(pedidoRes.data.forma_pagamento) ??
            localSnapshot?.paymentMethod ??
            "pix",
          createdAt,
          address: {
            street: getTextValue(pedidoRes.data.logradouro) ?? getTextValue(pedidoRes.data.rua) ?? localSnapshot?.address.street ?? "",
            number: getTextValue(pedidoRes.data.numero) ?? localSnapshot?.address.number ?? "",
            complement: getTextValue(pedidoRes.data.complemento) ?? localSnapshot?.address.complement ?? "",
            neighborhood: getTextValue(pedidoRes.data.bairro) ?? localSnapshot?.address.neighborhood ?? "",
            city: getTextValue(pedidoRes.data.cidade) ?? localSnapshot?.address.city ?? "",
            state: getTextValue(pedidoRes.data.estado) ?? localSnapshot?.address.state ?? "",
            cep: getTextValue(pedidoRes.data.cep) ?? localSnapshot?.address.cep ?? "",
          },
        };

        setOrderSnapshot(updated);
        localStorage.setItem(`${ORDER_STORAGE_PREFIX}${orderId}`, JSON.stringify(updated));

        const status =
          getTextValue(pedidoRes.data.status) ??
          getTextValue(pedidoRes.data.situacao) ??
          "Pedido confirmado";
        setStatusLabel(status);
      }

      if (active) setIsLoadingOrder(false);
    };

    void loadOrder();

    return () => {
      active = false;
    };
  }, [orderId]);

  const orderSteps = useMemo(
    () => [
      { label: "Pedido confirmado", icon: CheckCircle, completed: true },
      { label: "Pagamento aprovado", icon: CheckCircle, completed: true },
      { label: "Preparando envio", icon: Package, completed: true },
      { label: "Em transito", icon: Truck, completed: false },
      { label: "Entregue", icon: MapPin, completed: false },
    ],
    [],
  );

  const createdAtLabel = orderSnapshot?.createdAt
    ? new Date(orderSnapshot.createdAt).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Agora";

  const addressLabel = orderSnapshot
    ? `${orderSnapshot.address.street || "Endereco nao informado"}, ${orderSnapshot.address.number || "s/n"}`
    : "Endereco nao informado";

  const cityStateCepLabel = orderSnapshot
    ? `${orderSnapshot.address.city || "Cidade"}${orderSnapshot.address.state ? `, ${orderSnapshot.address.state}` : ""}${orderSnapshot.address.cep ? ` - ${orderSnapshot.address.cep}` : ""}`
    : "Cidade/UF";

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-muted/30">
        <section className="container px-4 md:px-6 py-12">
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 text-green-600 mb-4">
                <CheckCircle className="h-8 w-8" />
              </div>
              <h1 className="text-4xl font-bold mb-2">Pedido Confirmado!</h1>
              <p className="text-lg text-muted-foreground">Pedido #{orderId}</p>
              {isLoadingOrder ? <p className="text-sm text-muted-foreground mt-2">Carregando dados do pedido...</p> : null}
            </div>

            <Card className="p-8 mb-6">
              <h2 className="text-2xl font-bold mb-6">Status do Pedido</h2>
              <div className="space-y-6">
                {orderSteps.map((step, index) => {
                  const Icon = step.icon;
                  return (
                    <div key={index} className="flex gap-4">
                      <div className="flex flex-col items-center">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center ${step.completed ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        {index < orderSteps.length - 1 && <div className={`w-0.5 h-12 ${step.completed ? "bg-primary" : "bg-muted"}`} />}
                      </div>
                      <div className="flex-1 pb-6">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className={`font-semibold ${step.completed ? "text-foreground" : "text-muted-foreground"}`}>{step.label}</p>
                            <p className="text-sm text-muted-foreground">{index === 0 ? createdAtLabel : "Atualizando..."}</p>
                          </div>
                          {step.completed && <Badge variant="secondary">Concluido</Badge>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="p-6 mb-6">
              <h3 className="font-bold text-lg mb-4">Detalhes da Entrega</h3>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Endereco:</span>
                  <span className="font-medium text-right">
                    {addressLabel}
                    {orderSnapshot?.address.complement ? (
                      <>
                        <br />
                        {orderSnapshot.address.complement}
                      </>
                    ) : null}
                    <br />
                    {orderSnapshot?.address.neighborhood ? `${orderSnapshot.address.neighborhood} - ` : ""}
                    {cityStateCepLabel}
                  </span>
                </div>
                <Separator />
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status atual:</span>
                  <span className="font-medium">{statusLabel}</span>
                </div>
                <Separator />
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Metodo de pagamento:</span>
                  <span className="font-medium">{orderSnapshot?.paymentMethod?.toUpperCase() ?? "Nao informado"}</span>
                </div>
              </div>
            </Card>

            <Card className="p-6 mb-6">
              <h3 className="font-bold text-lg mb-4">Resumo do Pedido</h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-medium">{formatCurrencyBRL(orderSnapshot?.subtotal ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Frete</span>
                  <span className="font-medium">{orderSnapshot ? (orderSnapshot.shipping === 0 ? "Gratis" : formatCurrencyBRL(orderSnapshot.shipping)) : "Nao informado"}</span>
                </div>
                <Separator />
                <div className="flex justify-between text-lg font-bold">
                  <span>Total Pago</span>
                  <span className="text-primary">{formatCurrencyBRL(orderSnapshot?.total ?? 0)}</span>
                </div>
              </div>
            </Card>

            <div className="flex gap-4">
              <Link to="/produtos" className="flex-1">
                <Button variant="outline" className="w-full">
                  Continuar Comprando
                </Button>
              </Link>
              <Link to="/mensagens" className="flex-1">
                <Button className="w-full">Contatar Vendedor</Button>
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default OrderStatus;
