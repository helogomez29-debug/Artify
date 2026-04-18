import { useMemo, useState } from "react";
import Hero from "@/components/Hero";
import ProductCard from "@/components/ProductCard";
import QuickViewModal from "@/components/QuickViewModal";
import MainLayout from "@/components/MainLayout";
import type { Product } from "@/data/products";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { TrendingUp, Sparkles } from "lucide-react";
import { useFollowedStores } from "@/contexts/FollowedStoresContext";
import { useDatabaseProducts } from "@/hooks/useDatabaseProducts";

const Index = () => {
  const { followedStores } = useFollowedStores();
  const { data: products = [], isLoading } = useDatabaseProducts();
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  const featuredProducts = products.slice(0, 4);
  const trendingProducts = products.slice(4, 8);

  const recommendedProducts = useMemo(() => {
    if (followedStores.length === 0) return [];
    return products.filter((p) => followedStores.includes(p.loja_id)).slice(0, 4);
  }, [followedStores, products]);

  const categoryList = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))).slice(0, 6),
    [products],
  );

  return (
    <MainLayout>
      <main className="flex-1">
        <Hero />

        {recommendedProducts.length > 0 && (
          <section className="container px-4 md:px-6 py-16 bg-gradient-to-br from-primary/5 to-secondary/5">
            <div className="text-center mb-12">
              <div className="inline-flex items-center gap-2 mb-4">
                <Sparkles className="h-6 w-6 text-primary" />
                <h2 className="text-3xl md:text-4xl font-bold">Recomendado Para Voce</h2>
              </div>
              <p className="text-muted-foreground text-lg max-w-2xl mx-auto">Com base nas lojas que voce segue</p>
            </div>

            <div className="gallery-grid">
              {recommendedProducts.map((product) => (
                <div key={product.id} className="relative group">
                  <ProductCard product={product} />
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => setQuickViewProduct(product)}
                  >
                    Visualizacao Rapida
                  </Button>
                </div>
              ))}
            </div>
          </section>
        )}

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

          <div className="text-center mt-12">
            <Link to="/produtos">
              <Button size="lg" variant="outline">
                Ver Todos os Produtos
              </Button>
            </Link>
          </div>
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
