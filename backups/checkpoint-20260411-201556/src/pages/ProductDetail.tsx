import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { products as fallbackProducts } from "@/data/products";
import MainLayout from "@/components/MainLayout";
import { Button } from "@/components/ui/button";
import { Heart, ShoppingCart, Star, Package, Shield, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import ProductCard from "@/components/ProductCard";
import { useCart } from "@/contexts/CartContext";
import { useFavorites } from "@/contexts/FavoritesContext";
import { useDatabaseProducts } from "@/hooks/useDatabaseProducts";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";
import { formatCurrencyBRL } from "@/lib/currency";

interface ProductReview {
  id: number;
  buyer_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

const ProductDetail = () => {
  const { id } = useParams();
  const { data: dbProducts = [], isLoading } = useDatabaseProducts();
  const products = dbProducts.length > 0 ? dbProducts : fallbackProducts;
  const product = products.find((p) => p.id === id);
  const { addToCart, isAuthenticated } = useCart();
  const { isFavorite, toggleFavorite } = useFavorites();
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);

  useEffect(() => {
    const loadUserRole = async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) {
        setUserRole(null);
        return;
      }
      const { data } = await supabase.from("users").select("tipo").eq("id", userId).maybeSingle();
      setUserRole(data?.tipo ?? null);
    };
    void loadUserRole();
  }, []);

  useEffect(() => {
    const loadReviews = async () => {
      if (!product?.id) return;
      setIsLoadingReviews(true);
      const { data } = await supabase
        .from("product_review")
        .select("id, buyer_id, rating, comment, created_at")
        .eq("product_id", product.id)
        .order("created_at", { ascending: false });
      setReviews((data ?? []) as ProductReview[]);
      setIsLoadingReviews(false);
    };
    void loadReviews();
  }, [product?.id]);

  const reviewSummary = useMemo(() => {
    const count = reviews.length;
    const avg = count > 0 ? reviews.reduce((sum, review) => sum + review.rating, 0) / count : 0;
    return { count, avg };
  }, [reviews]);

  const canReview = isAuthenticated && !["artesao", "vendedor"].includes((userRole ?? "").toLowerCase());

  const handleSubmitReview = async () => {
    if (!product) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) return;

    setIsSubmittingReview(true);
    const { error } = await supabase.from("product_review").upsert(
      {
        product_id: product.id,
        buyer_id: userId,
        rating: reviewRating,
        comment: reviewComment.trim() || null,
      },
      { onConflict: "product_id,buyer_id" },
    );
    setIsSubmittingReview(false);

    if (error) {
      toast({
        title: "Falha ao enviar avaliacao",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    setReviewComment("");
    const { data } = await supabase
      .from("product_review")
      .select("id, buyer_id, rating, comment, created_at")
      .eq("product_id", product.id)
      .order("created_at", { ascending: false });
    setReviews((data ?? []) as ProductReview[]);
    toast({
      title: "Avaliacao enviada",
      description: "Obrigado por avaliar este produto.",
    });
  };

  if (isLoading && dbProducts.length === 0) {
    return (
      <MainLayout showSidebar={false}>
        <main className="flex-1 container px-4 md:px-6 py-16 text-center">
          <p className="text-muted-foreground">Carregando produto...</p>
        </main>
      </MainLayout>
    );
  }

  if (!product) {
    return (
      <MainLayout showSidebar={false}>
        <main className="flex-1 container px-4 md:px-6 py-16 text-center">
          <h1 className="text-4xl font-bold mb-4">Produto nao encontrado</h1>
          <Link to="/produtos">
            <Button>Voltar aos Produtos</Button>
          </Link>
        </main>
      </MainLayout>
    );
  }

  const relatedProducts = products.filter((p) => p.category === product.category && p.id !== product.id).slice(0, 4);

  return (
    <MainLayout>
      <main className="flex-1">
        <section className="container px-4 md:px-6 py-12">
          <div className="grid md:grid-cols-2 gap-8 lg:gap-12">
            <div className="animate-fade-in">
              <div className="aspect-square rounded-lg overflow-hidden bg-muted">
                <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
              </div>
            </div>

            <div className="space-y-6 animate-fade-in-up">
              <div>
                <Badge variant="secondary" className="mb-4">
                  {product.category}
                </Badge>
                <h1 className="text-3xl md:text-4xl font-bold mb-2">{product.name}</h1>
                <p className="text-muted-foreground">
                  por <Link to="#" className="font-medium text-primary hover:underline">{product.artist}</Link>
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-5 h-5 ${reviewSummary.avg >= star ? "fill-primary text-primary" : "text-muted-foreground"}`}
                    />
                  ))}
                </div>
                <span className="text-sm text-muted-foreground">
                  {isLoadingReviews
                    ? "Carregando avaliacoes..."
                    : `(${reviewSummary.count} ${reviewSummary.count === 1 ? "avaliacao" : "avaliacoes"})`}
                </span>
              </div>

              <div className="py-4">
                <p className="text-4xl font-bold text-primary">{formatCurrencyBRL(product.price)}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {product.acceptsInstallments && product.maxInstallments > 1
                    ? `Em ate ${product.maxInstallments}x`
                    : "Pagamento a vista"}
                </p>
              </div>

              <Separator />

              <div>
                <h3 className="font-semibold mb-2">Descricao</h3>
                <p className="text-muted-foreground">{product.description}</p>
              </div>

              {product.dimensions ? (
                <div>
                  <h3 className="font-semibold mb-2">Dimensoes</h3>
                  <p className="text-muted-foreground">{product.dimensions}</p>
                </div>
              ) : null}

              <div>
                <p className="text-sm">
                  <span className="font-medium">Estoque:</span>{" "}
                  <span className={product.stock > 5 ? "text-green-600" : product.stock > 0 ? "text-orange-600" : "text-destructive"}>
                    {product.stock === 1
                      ? "Peca unica"
                      : product.stock > 1 && product.stock <= 5
                        ? `Tiragem limitada: ${product.stock} pecas`
                        : product.stock > 5
                          ? `${product.stock} pecas disponiveis`
                          : "Esgotado"}
                  </span>
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="font-semibold">Avaliacoes dos compradores</h3>
                {!isAuthenticated ? <p className="text-sm text-muted-foreground">Entre na sua conta de comprador para avaliar este produto.</p> : null}
                {isAuthenticated && !canReview ? <p className="text-sm text-muted-foreground">Contas de artesao/vendedor nao podem avaliar produtos.</p> : null}
                {canReview ? (
                  <div className="space-y-3 border rounded-lg p-3">
                    <div>
                      <Label htmlFor="review-rating">Sua nota</Label>
                      <div id="review-rating" className="flex gap-1 mt-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button key={star} type="button" onClick={() => setReviewRating(star)}>
                            <Star className={`w-5 h-5 ${reviewRating >= star ? "fill-primary text-primary" : "text-muted-foreground"}`} />
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="review-comment">Comentario (opcional)</Label>
                      <Textarea
                        id="review-comment"
                        placeholder="Como foi sua experiencia com este produto?"
                        value={reviewComment}
                        onChange={(event) => setReviewComment(event.target.value)}
                      />
                    </div>
                    <Button type="button" onClick={handleSubmitReview} disabled={isSubmittingReview}>
                      {isSubmittingReview ? "Enviando..." : "Enviar avaliacao"}
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="flex gap-3">
                <Button size="lg" className="flex-1" onClick={() => addToCart(product)} disabled={!isAuthenticated || product.stock === 0}>
                  <ShoppingCart className="mr-2 h-5 w-5" />
                  {isAuthenticated ? "Adicionar ao Carrinho" : "Entrar para Comprar"}
                </Button>
                <Button size="lg" variant={isFavorite(product.id) ? "secondary" : "outline"} onClick={() => toggleFavorite(product)}>
                  <Heart className={`h-5 w-5 ${isFavorite(product.id) ? "fill-current" : ""}`} />
                </Button>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-4">
                <div className="text-center">
                  <Truck className="h-6 w-6 mx-auto mb-2 text-primary" />
                  <p className="text-xs text-muted-foreground">Frete<br />definido pela loja</p>
                </div>
                <div className="text-center">
                  <Shield className="h-6 w-6 mx-auto mb-2 text-primary" />
                  <p className="text-xs text-muted-foreground">Compra<br />Segura</p>
                </div>
                <div className="text-center">
                  <Package className="h-6 w-6 mx-auto mb-2 text-primary" />
                  <p className="text-xs text-muted-foreground">Estoque<br />controlado pelo artesao</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {relatedProducts.length > 0 ? (
          <section className="container px-4 md:px-6 py-16 border-t">
            <h2 className="text-3xl font-bold mb-8">Voce tambem pode gostar</h2>
            <div className="gallery-grid">
              {relatedProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        ) : null}
      </main>
    </MainLayout>
  );
};

export default ProductDetail;
