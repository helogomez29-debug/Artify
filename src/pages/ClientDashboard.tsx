import { useEffect, useRef, useState } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Package } from "lucide-react";
import { Link } from "react-router-dom";
import { formatCurrencyBRL } from "@/lib/currency";
import { supabase } from "@/lib/supabase";
import { parseOrderItemLineTotal } from "@/lib/orderDb";

interface BuyerOrder {
  id: string;
  total: number;
  status: string;
  createdAt: string;
}

const REQUEST_TIMEOUT_MS = 12000;

const withTimeout = async <T,>(promise: Promise<T>, timeoutMs: number, timeoutMessage: string) => {
  return Promise.race<T>([
    promise,
    new Promise<T>((_, reject) => {
      window.setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    }),
  ]);
};

const formatOrderStatus = (status: string) => {
  const normalized = status.trim().toLowerCase();
  if (normalized === "pedido_registrado") return "Pedido registrado";
  if (normalized === "pagamento_combinado") return "Pagamento combinado";
  if (normalized === "em_preparo") return "Em preparacao";
  if (normalized === "entrega_combinada") return "Entrega combinada";
  if (normalized === "entregue") return "Entregue";
  if (normalized === "concluido" || normalized === "concluida") return "Concluido";
  if (normalized === "cancelado" || normalized === "cancelada") return "Cancelado";
  return status;
};

const isOrderFinished = (status: string) => {
  const normalized = status.trim().toLowerCase();
  return (
    normalized === "entregue" ||
    normalized === "finalizado" ||
    normalized === "concluido" ||
    normalized === "concluida" ||
    normalized === "cancelado" ||
    normalized === "cancelada"
  );
};

const ClientDashboard = () => {
  const [orders, setOrders] = useState<BuyerOrder[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(true);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    let active = true;

    const loadOrders = async () => {
      try {
        if (!hasLoadedOnceRef.current) setIsLoadingOrders(true);
        const { data: sessionData } = await withTimeout(
          supabase.auth.getSession(),
          REQUEST_TIMEOUT_MS,
          "Tempo excedido ao carregar sessao.",
        );
        const userId = sessionData.session?.user.id;

        if (!active) return;
        if (!userId) {
          setOrders([]);
          return;
        }

        const tryFetchOrdersByBuyerColumn = async (buyerColumn: "comprador_id" | "cliente_id" | "usuario_id" | "buyer_id") => {
          for (const orderColumn of ["created_at", "data_criacao"] as const) {
            const response = await withTimeout(
              supabase.from("pedido").select("*").eq(buyerColumn, userId).order(orderColumn, { ascending: false }),
              REQUEST_TIMEOUT_MS,
              "Tempo excedido ao carregar pedidos.",
            );
            if (!response.error) return response;
            if (response.error.code !== "42703" && response.error.code !== "PGRST204") return response;
          }

          const responseNoOrder = await withTimeout(
            supabase.from("pedido").select("*").eq(buyerColumn, userId),
            REQUEST_TIMEOUT_MS,
            "Tempo excedido ao carregar pedidos.",
          );
          if (!responseNoOrder.error) return responseNoOrder;
          if (responseNoOrder.error.code !== "42703" && responseNoOrder.error.code !== "PGRST204") return responseNoOrder;

          return { data: null, error: null as { code?: string } | null };
        };

        let response: { data: Record<string, unknown>[] | null; error: { code?: string } | null } = {
          data: null,
          error: null,
        };
        for (const buyerColumn of ["comprador_id", "cliente_id", "usuario_id", "buyer_id"] as const) {
          response = await tryFetchOrdersByBuyerColumn(buyerColumn);
          if (response.data) break;
          if (response.error && response.error.code !== "42703" && response.error.code !== "PGRST204") break;
        }

        if (!active) return;
        const rawRows = response.data ?? [];

        const orderIds = rawRows
        .map((row) =>
          (typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : null) ??
          (typeof row.pedido_id === "string" || typeof row.pedido_id === "number" ? String(row.pedido_id) : null),
        )
        .filter((id): id is string => Boolean(id));

        const itemTotalsByOrderId = new Map<string, number>();
        if (orderIds.length > 0) {
        const itemQueryCandidates: Array<{ orderColumn: "pedido_id" | "order_id" | "pedido"; select: string }> = [
          { orderColumn: "pedido_id", select: "pedido_id, quantidade, preco_unitario, subtotal" },
          { orderColumn: "order_id", select: "order_id, quantity, unit_price, line_total" },
          { orderColumn: "pedido", select: "pedido, quantidade, preco_unitario, subtotal" },
        ];

          let orderItemsRows: Record<string, unknown>[] = [];
          for (const candidate of itemQueryCandidates) {
            const orderItemsRes = await withTimeout(
              supabase.from("item_pedido").select(candidate.select).in(candidate.orderColumn, orderIds),
              REQUEST_TIMEOUT_MS,
              "Tempo excedido ao carregar itens dos pedidos.",
            );
            if (!orderItemsRes.error) {
              orderItemsRows = (orderItemsRes.data ?? []) as Record<string, unknown>[];
              break;
            }
            if (orderItemsRes.error.code !== "42703" && orderItemsRes.error.code !== "PGRST204") break;
          }

          for (const item of orderItemsRows) {
            const itemOrderId =
              (typeof item.pedido_id === "string" || typeof item.pedido_id === "number" ? String(item.pedido_id) : null) ??
              (typeof item.order_id === "string" || typeof item.order_id === "number" ? String(item.order_id) : null) ??
              (typeof item.pedido === "string" || typeof item.pedido === "number" ? String(item.pedido) : null) ??
              "";
            if (!itemOrderId) continue;
            itemTotalsByOrderId.set(itemOrderId, (itemTotalsByOrderId.get(itemOrderId) ?? 0) + parseOrderItemLineTotal(item));
          }
        }

        const mapped = rawRows.map((row) => {
        const idValue =
          (typeof row.id === "string" || typeof row.id === "number" ? row.id : null) ??
          (typeof row.pedido_id === "string" || typeof row.pedido_id === "number" ? row.pedido_id : "");
        const orderId = String(idValue);
        const totalValueFromRow =
          (typeof row.total === "number" ? row.total : Number(row.total ?? NaN)) ||
          (typeof row.valor_total === "number" ? row.valor_total : Number(row.valor_total ?? NaN)) ||
          0;
        const totalValue = totalValueFromRow > 0 ? totalValueFromRow : itemTotalsByOrderId.get(orderId) ?? 0;
        const statusValue =
          (typeof row.status === "string" && row.status.trim()) ||
          (typeof row.situacao === "string" && row.situacao.trim()) ||
          "Pedido registrado";
        const createdAtValue =
          (typeof row.created_at === "string" && row.created_at) ||
          (typeof row.data_criacao === "string" && row.data_criacao) ||
          new Date().toISOString();

        return {
          id: orderId,
          total: Number.isFinite(totalValue) ? totalValue : 0,
          status: statusValue,
          createdAt: createdAtValue,
        };
        });

        const mergedById = new Map<string, BuyerOrder>();
        for (const order of mapped) {
          if (isOrderFinished(order.status)) continue;
          if (!mergedById.has(order.id)) mergedById.set(order.id, order);
        }

        const merged = Array.from(mergedById.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setOrders(merged);
      } catch {
        if (!active) return;
        setOrders([]);
      } finally {
        if (active) {
          setIsLoadingOrders(false);
          hasLoadedOnceRef.current = true;
        }
      }
    };

    void loadOrders();
    const intervalId = window.setInterval(() => {
      void loadOrders();
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-background">
        <section className="container px-4 md:px-6 py-8">
          <div className="mb-5">
            <h1 className="text-3xl font-bold mb-1">Meus Pedidos</h1>
            <p className="text-muted-foreground">Acompanhe seus pedidos ativos em um unico lugar.</p>
          </div>

          <Card className="p-4">
            <h2 className="text-lg font-bold mb-3">Pedidos em andamento</h2>
            {isLoadingOrders ? (
              <p className="text-muted-foreground">Carregando pedidos...</p>
            ) : orders.length === 0 ? (
              <div className="text-center py-12">
                <Package className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground mb-4">Voce ainda nao fez nenhum pedido ativo.</p>
                <Link to="/produtos">
                  <Button>Explorar Produtos</Button>
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                {orders.map((order) => (
                  <Card key={order.id} className="p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">Pedido #{order.id}</h3>
                        <p className="text-xs text-muted-foreground">
                          {new Date(order.createdAt).toLocaleDateString("pt-BR")} - {formatOrderStatus(order.status)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-primary">{formatCurrencyBRL(order.total)}</p>
                        <Link to={`/pedido/${order.id}`} className="text-xs underline">
                          Ver detalhes
                        </Link>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </Card>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default ClientDashboard;
