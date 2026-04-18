import { useEffect, useMemo, useState } from "react";
import Hero from "@/components/Hero";
import ProductCard from "@/components/ProductCard";
import QuickViewModal from "@/components/QuickViewModal";
import MainLayout from "@/components/MainLayout";
import type { Product } from "@/data/products";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { TrendingUp } from "lucide-react";
import { useDatabaseProducts } from "@/hooks/useDatabaseProducts";
import { supabase } from "@/lib/supabase";

const isMissingColumnError = (errorCode?: string) => errorCode === "42703" || errorCode === "PGRST204";

const isFinishedOrderStatus = (status: unknown) => {
  if (typeof status !== "string") return false;
  const normalized = status.trim().toLowerCase();
  return normalized === "entregue" || normalized === "finalizado" || normalized === "concluido" || normalized === "concluida";
};

const getOrderIdValue = (row: Record<string, unknown>) => {
  const id =
    (typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : null) ??
    (typeof row.pedido_id === "string" || typeof row.pedido_id === "number" ? String(row.pedido_id) : null);
  return id ?? "";
};

const Index = () => {
  const { data: products = [], isLoading } = useDatabaseProducts();
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [topOrderCountByProductId, setTopOrderCountByProductId] = useState<Record<string, number>>({});
  const [isLoadingTopProducts, setIsLoadingTopProducts] = useState(false);

  const featuredProducts = products.slice(0, 4);
  const trendingProducts = products.slice(4, 8);

  const categoryList = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))).slice(0, 6),
    [products],
  );

  useEffect(() => {
    let active = true;

    const loadTopPurchasedProducts = async () => {
      setIsLoadingTopProducts(true);
      const orderSelectCandidates = [
        "id, pedido_id, status, situacao, produto_recebido_confirmado",
        "id, pedido_id, status, situacao",
        "id, pedido_id, status",
        "id, pedido_id, situacao",
      ] as const;

      let orderRows: Record<string, unknown>[] = [];
      for (const selectColumns of orderSelectCandidates) {
        const response = await supabase.from("pedido").select(selectColumns);
        if (!response.error) {
          orderRows = (response.data ?? []) as Record<string, unknown>[];
          break;
        }
        if (!isMissingColumnError(response.error.code)) break;
      }

      if (!active) return;
      if (orderRows.length === 0) {
        setTopOrderCountByProductId({});
        setIsLoadingTopProducts(false);
        return;
      }

      const finishedOrderIds = orderRows
        .filter((row) => {
          const status = row.status ?? row.situacao;
          const deliveredByStatus = isFinishedOrderStatus(status);
          const deliveredByFlag = row.produto_recebido_confirmado === true;
          return deliveredByStatus || deliveredByFlag;
        })
        .map((row) => getOrderIdValue(row))
        .filter((id) => id.length > 0);

      if (finishedOrderIds.length === 0) {
        setTopOrderCountByProductId({});
        setIsLoadingTopProducts(false);
        return;
      }

      const itemsCandidates: Array<{ orderColumn: "pedido_id" | "order_id" | "pedido"; select: string }> = [
        {
          orderColumn: "pedido_id",
          select: "pedido_id, produto_id, product_id, quantidade, qtd, quantity",
        },
        {
          orderColumn: "order_id",
          select: "order_id, product_id, produto_id, quantity, quantidade, qtd",
        },
        {
          orderColumn: "pedido",
          select: "pedido, produto_id, product_id, quantidade, qtd, quantity",
        },
      ];

      let itemRows: Record<string, unknown>[] = [];
      for (const candidate of itemsCandidates) {
        const response = await supabase.from("item_pedido").select(candidate.select).in(candidate.orderColumn, finishedOrderIds);
        if (!response.error) {
          itemRows = (response.data ?? []) as Record<string, unknown>[];
          break;
        }
        if (!isMissingColumnError(response.error.code)) break;
      }

      if (!active) return;
      if (itemRows.length === 0) {
        setTopOrderCountByProductId({});
        setIsLoadingTopProducts(false);
        return;
      }

      const countByProductId: Record<string, number> = {};
      for (const row of itemRows) {
        const productId =
          (typeof row.produto_id === "string" ? row.produto_id : null) ??
          (typeof row.product_id === "string" ? row.product_id : null);
        if (!productId) continue;
        const qtyRaw =
          (typeof row.quantidade === "number" ? row.quantidade : Number(row.quantidade ?? NaN)) ||
          (typeof row.qtd === "number" ? row.qtd : Number(row.qtd ?? NaN)) ||
          (typeof row.quantity === "number" ? row.quantity : Number(row.quantity ?? NaN)) ||
          1;
        const quantity = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;
        countByProductId[productId] = (countByProductId[productId] ?? 0) + quantity;
      }

      setTopOrderCountByProductId(countByProductId);
      setIsLoadingTopProducts(false);
    };

    void loadTopPurchasedProducts();

    return () => {
      active = false;
    };
  }, []);

  const topProducts = useMemo(() => {
    return products
      .map((product) => ({
        product,
        soldCount: topOrderCountByProductId[product.id] ?? 0,
      }))
      .filter((entry) => entry.soldCount > 0)
      .sort((a, b) => b.soldCount - a.soldCount)
      .slice(0, 10);
  }, [products, topOrderCountByProductId]);

  return (
    <MainLayout>
      <main className="flex-1">
        <Hero />

        <section className="container px-4 md:px-6 py-16">
          <div className="text-center mb-12 animate-fade-in">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">Top 10 Mais Comprados</h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">Ranking por quantidade vendida em pedidos entregues/finalizados.</p>
          </div>

          {isLoading || isLoadingTopProducts ? <p className="text-center text-muted-foreground">Carregando ranking...</p> : null}

          {!isLoading && !isLoadingTopProducts && topProducts.length === 0 ? (
            <p className="text-center text-muted-foreground">Ainda nao ha vendas finalizadas para montar o ranking.</p>
          ) : (
            <div className="overflow-x-auto pb-2">
              <div className="flex gap-4 min-w-max">
                {topProducts.map(({ product, soldCount }, index) => (
                  <div key={product.id} className="relative group w-[300px] shrink-0">
                    <div className="absolute left-3 top-3 z-10 rounded-full bg-primary text-primary-foreground text-xs px-2 py-1">
                      #{index + 1} • {soldCount} vendidos
                    </div>
                    <ProductCard product={product} />
                  </div>
                ))}
                {topProducts.length === 0
                  ? featuredProducts.map((product) => (
                      <div key={product.id} className="relative group w-[300px] shrink-0">
                        <ProductCard product={product} />
                      </div>
                    ))
                  : null}
              </div>
            </div>
          )}

          <div className="text-center mt-6 text-xs text-muted-foreground">Role horizontalmente para ver todos os itens do Top 10.</div>

          <div className="text-center mt-12">
            <Link to="/produtos">
              <Button size="lg" variant="outline">
                Ver Todos os Produtos
              </Button>
            </Link>
          </div>
        </section>

        <section className="container px-4 md:px-6 py-16">
          <div className="text-center mb-12 animate-fade-in">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">Produtos em Destaque</h2>
            <p className="text-muted-foreground text-lg max-w-2xl mx-auto">Pecas reais cadastradas pelos artesaos no ARTIFY.</p>
          </div>

          {isLoading ? <p className="text-center text-muted-foreground">Carregando produtos...</p> : null}

          {!isLoading && featuredProducts.length === 0 ? (
            <p className="text-center text-muted-foreground">Ainda nao ha produtos publicados.</p>
          ) : (
            <div className="gallery-grid">
              {featuredProducts.map((product) => (
                <div key={product.id} className="relative group">
                  <ProductCard product={product} />
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => setQuickViewProduct(product)}
                  >
                    Ver Rapido
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        {trendingProducts.length > 0 && (
          <section className="bg-muted/30 py-16">
            <div className="container px-4 md:px-6">
              <div className="flex items-center justify-center gap-2 mb-12">
                <TrendingUp className="h-6 w-6 text-primary" />
                <h2 className="text-3xl md:text-4xl font-bold">Em Alta</h2>
              </div>

              <div className="gallery-grid">
                {trendingProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            </div>
          </section>
        )}

        {categoryList.length > 0 && (
          <section className="bg-muted/30 py-16">
            <div className="container px-4 md:px-6">
              <div className="text-center mb-12">
                <h2 className="text-3xl md:text-4xl font-bold mb-4">Explore por Categoria</h2>
                <p className="text-muted-foreground text-lg max-w-2xl mx-auto">Categorias reais com base nos produtos publicados.</p>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                {categoryList.map((category) => (
                  <Link key={category} to="/produtos" className="artisan-card p-6 text-center hover:scale-105 transition-transform">
                    <h3 className="font-semibold text-lg">{category}</h3>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="container px-4 md:px-6 py-16">
          <div className="bg-gradient-to-r from-primary via-secondary to-accent text-primary-foreground rounded-2xl p-8 md:p-12 text-center">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">E Artesao? Venda Suas Criacoes!</h2>
            <p className="text-lg mb-8 max-w-2xl mx-auto opacity-90">
              Junte-se a nossa comunidade de artistas e compartilhe suas obras com milhares de apreciadores.
            </p>
            <Link to="/vendedor">
              <Button size="lg" variant="secondary">
                Criar Minha Loja
              </Button>
            </Link>
          </div>
        </section>

        <QuickViewModal product={quickViewProduct} open={!!quickViewProduct} onOpenChange={(open) => !open && setQuickViewProduct(null)} />
      </main>
    </MainLayout>
  );
};

export default Index;
