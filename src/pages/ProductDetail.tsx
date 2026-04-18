import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import MainLayout from "@/components/MainLayout";
import { Button } from "@/components/ui/button";
import { Heart, ShoppingCart, Star, Package, Shield, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import ProductCard from "@/components/ProductCard";
import { useCart } from "@/contexts/CartContext";
import { useDatabaseProducts } from "@/hooks/useDatabaseProducts";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";
import { formatCurrencyBRL } from "@/lib/currency";
import { getProductLikeSummary, toggleProductLike } from "@/lib/likes";

interface ProductReview {
  id: string;
  product_id: string;
  buyer_id: string;
  buyer_name: string | null;
  rating: number;
  comment: string | null;
  created_at: string;
}

const PRODUCT_REVIEWS_STORAGE_KEY = "artify_product_reviews_v1";

const loadAllProductReviews = (): Record<string, ProductReview[]> => {
  try {
    const raw = localStorage.getItem(PRODUCT_REVIEWS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ProductReview[]>;
    return parsed ?? {};
  } catch {
    return {};
  }
};

const saveAllProductReviews = (value: Record<string, ProductReview[]>) => {
  localStorage.setItem(PRODUCT_REVIEWS_STORAGE_KEY, JSON.stringify(value));
};

const isMissingColumnError = (error: { code?: string } | null) => {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204";
};

const parseReviewId = (value: unknown) => {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
};

const sortReviewsByDateDesc = (rows: ProductReview[]) => rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at));

const ProductDetail = () => {
  const { id } = useParams();
  const { data: dbProducts = [], isLoading } = useDatabaseProducts();
  const products = dbProducts;
  const product = products.find((p) => p.id === id);
  const { addToCart, isAuthenticated } = useCart();
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [likesCount, setLikesCount] = useState(0);
  const [likedByMe, setLikedByMe] = useState(false);
  const [likesSupported, setLikesSupported] = useState(true);
  const [isUpdatingLike, setIsUpdatingLike] = useState(false);
  const [isLoadingReviews, setIsLoadingReviews] = useState(false);
  const [reviewsSupported, setReviewsSupported] = useState(true);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [sessionUserName, setSessionUserName] = useState<string | null>(null);
  const hasWarnedLocalFallbackRef = useRef(false);

  useEffect(() => {
    let active = true;

    const syncUserData = async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      const metadataName =
        (sessionData.session?.user.user_metadata?.full_name as string | undefined) ??
        (sessionData.session?.user.user_metadata?.name as string | undefined) ??
        sessionData.session?.user.email ??
        null;

      if (!active) return;
      setSessionUserId(userId ?? null);
      setSessionUserName(metadataName ?? null);

      if (!userId) {
        setUserRole(null);
        return;
      }

      const { data } = await supabase.from("users").select("tipo").eq("id", userId).maybeSingle();
      if (!active) return;
      setUserRole(data?.tipo ?? null);
    };

    void syncUserData();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      void syncUserData();
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadReviews = async () => {
      if (!product?.id) {
        setReviews([]);
        return;
      }

      setIsLoadingReviews(true);
      const localFallback = () => {
        const allReviews = loadAllProductReviews();
        const localReviews = sortReviewsByDateDesc(allReviews[product.id] ?? []);
        if (active) setReviews(localReviews);
      };

      const { data, error } = await supabase
        .from("product_review")
        .select("id, product_id, buyer_id, rating, comment, created_at")
        .eq("product_id", product.id)
        .order("created_at", { ascending: false });

      if (!active) return;

      if (error) {
        if (isMissingColumnError(error)) setReviewsSupported(false);
        localFallback();
        setIsLoadingReviews(false);
        return;
      }

      const rows = (data ?? []) as Array<Record<string, unknown>>;
      const buyerIds = Array.from(
        new Set(
          rows
            .map((row) => (typeof row.buyer_id === "string" ? row.buyer_id : null))
            .filter((id): id is string => Boolean(id)),
        ),
      );

      let buyerNameById = new Map<string, string>();
      if (buyerIds.length > 0) {
        const usersRes = await supabase.from("users").select("id, nome").in("id", buyerIds);
        if (!active) return;
        if (!usersRes.error) {
          buyerNameById = new Map(
            (usersRes.data ?? [])
              .map((row) => {
                if (typeof row.id !== "string") return null;
                const name = typeof row.nome === "string" ? row.nome.trim() : "";
                return [row.id, name || "Comprador"] as const;
              })
              .filter((entry): entry is readonly [string, string] => Boolean(entry)),
          );
        }
      }

      const parsedReviews: ProductReview[] = rows
        .map((row) => {
          const id = parseReviewId(row.id);
          const productId = typeof row.product_id === "string" ? row.product_id : product.id;
          const buyerId = typeof row.buyer_id === "string" ? row.buyer_id : "";
          if (!id || !buyerId) return null;
          const rating = typeof row.rating === "number" ? row.rating : Number(row.rating ?? NaN);
          if (!Number.isFinite(rating)) return null;
          const createdAt = typeof row.created_at === "string" ? row.created_at : new Date().toISOString();

          return {
            id,
            product_id: productId,
            buyer_id: buyerId,
            buyer_name: buyerNameById.get(buyerId) ?? null,
            rating,
            comment: typeof row.comment === "string" ? row.comment : null,
            created_at: createdAt,
          };
        })
        .filter((row): row is ProductReview => Boolean(row));

      setReviews(parsedReviews);
      setIsLoadingReviews(false);
    };

    void loadReviews();

    return () => {
      active = false;
    };
  }, [product?.id]);

  useEffect(() => {
    const loadLikes = async () => {
      if (!product?.id) return;
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id ?? null;
      const summary = await getProductLikeSummary(product.id, userId);
      setLikesCount(summary.likesCount);
      setLikedByMe(summary.likedByMe);
      setLikesSupported(summary.supported);
    };
    void loadLikes();
  }, [product?.id]);

  const reviewSummary = useMemo(() => {
    const count = reviews.length;
    const avg = count > 0 ? reviews.reduce((sum, review) => sum + review.rating, 0) / count : 0;
    return { count, avg };
  }, [reviews]);

  const canReview = !!sessionUserId && !["artesao", "vendedor"].includes((userRole ?? "").toLowerCase());

  const handleSubmitReview = async () => {
    if (!product || !sessionUserId || !canReview) return;

    setIsSubmittingReview(true);
    try {
      const reviewPayload = {
        product_id: product.id,
        buyer_id: sessionUserId,
        rating: reviewRating,
        comment: reviewComment.trim() || null,
      };

      const insertRes = await supabase
        .from("product_review")
        .insert(reviewPayload)
        .select("id, product_id, buyer_id, rating, comment, created_at")
        .single();

      if (insertRes.error) {
        if (!isMissingColumnError(insertRes.error)) {
          if (insertRes.error.code === "23505") {
            const legacyUpsertRes = await supabase
              .from("product_review")
              .upsert(reviewPayload, { onConflict: "product_id,buyer_id" })
              .select("id, product_id, buyer_id, rating, comment, created_at")
              .single();

            if (legacyUpsertRes.error) throw legacyUpsertRes.error;

            const legacyRow = legacyUpsertRes.data;
            const normalizedLegacy: ProductReview = {
              id: parseReviewId(legacyRow.id),
              product_id: typeof legacyRow.product_id === "string" ? legacyRow.product_id : product.id,
              buyer_id: typeof legacyRow.buyer_id === "string" ? legacyRow.buyer_id : sessionUserId,
              buyer_name: sessionUserName,
              rating: typeof legacyRow.rating === "number" ? legacyRow.rating : reviewRating,
              comment: typeof legacyRow.comment === "string" ? legacyRow.comment : null,
              created_at: typeof legacyRow.created_at === "string" ? legacyRow.created_at : new Date().toISOString(),
            };

            setReviews((previous) => {
              const withoutMine = previous.filter((item) => item.buyer_id !== normalizedLegacy.buyer_id);
              return sortReviewsByDateDesc([normalizedLegacy, ...withoutMine]);
            });
            setIsSubmittingReview(false);
            setReviewComment("");
            toast({
              title: "Avaliacao enviada",
              description: "Avaliacao salva. Para historico com varias avaliacoes por comprador, atualize o SQL no Supabase.",
            });
            return;
          }
          throw insertRes.error;
        }
        setReviewsSupported(false);
        if (!hasWarnedLocalFallbackRef.current) {
          hasWarnedLocalFallbackRef.current = true;
          toast({
            title: "Modo local de avaliacao",
            description: "A tabela de avaliacoes ainda nao esta pronta no Supabase. Salvei neste navegador para nao bloquear voce.",
          });
        }

        const currentMap = loadAllProductReviews();
        const currentList = currentMap[product.id] ?? [];
        const newReview: ProductReview = {
          id: `${product.id}-${sessionUserId}-${Date.now()}`,
          product_id: product.id,
          buyer_id: sessionUserId,
          buyer_name: sessionUserName,
          rating: reviewRating,
          comment: reviewComment.trim() || null,
          created_at: new Date().toISOString(),
        };
        const updatedList = sortReviewsByDateDesc([newReview, ...currentList]);
        const updatedMap = { ...currentMap, [product.id]: updatedList };
        saveAllProductReviews(updatedMap);
        setReviews(updatedList);
      } else {
        const created = insertRes.data;
        const normalized: ProductReview = {
          id: parseReviewId(created.id),
          product_id: typeof created.product_id === "string" ? created.product_id : product.id,
          buyer_id: typeof created.buyer_id === "string" ? created.buyer_id : sessionUserId,
          buyer_name: sessionUserName,
          rating: typeof created.rating === "number" ? created.rating : reviewRating,
          comment: typeof created.comment === "string" ? created.comment : null,
          created_at: typeof created.created_at === "string" ? created.created_at : new Date().toISOString(),
        };

        setReviews((previous) => sortReviewsByDateDesc([normalized, ...previous]));
      }
    } catch (error) {
      toast({
        title: "Falha ao enviar avaliacao",
        description: error instanceof Error ? error.message : "Nao foi possivel salvar sua avaliacao agora.",
        variant: "destructive",
      });
      setIsSubmittingReview(false);
      return;
    }
    setIsSubmittingReview(false);

    setReviewComment("");
    toast({
      title: "Avaliacao enviada",
      description: "Obrigado por avaliar este produto.",
    });
  };

  const handleToggleLike = async () => {
    if (!product || !isAuthenticated) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) return;

    setIsUpdatingLike(true);
    const previousLiked = likedByMe;
    setLikedByMe(!previousLiked);
    setLikesCount((prev) => Math.max(0, prev + (previousLiked ? -1 : 1)));

    const { error } = await toggleProductLike(product.id, userId, previousLiked);
    setIsUpdatingLike(false);

    if (error) {
      setLikedByMe(previousLiked);
      setLikesCount((prev) => Math.max(0, prev + (previousLiked ? 1 : -1)));
      toast({
        title: "Falha ao curtir produto",
        description: error.message,
        variant: "destructive",
      });
    }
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
                  {`(${reviewSummary.count} ${reviewSummary.count === 1 ? "avaliacao" : "avaliacoes"})`}
                </span>
              </div>

              <div className="py-4">
                <p className="text-4xl font-bold text-primary">{formatCurrencyBRL(product.price)}</p>
                <p className="text-sm text-muted-foreground mt-1">Pagamento combinado diretamente com o artesao.</p>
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

              <div className="flex gap-3">
                <Button size="lg" className="flex-1" onClick={() => addToCart(product)} disabled={!isAuthenticated || product.stock === 0}>
                  <ShoppingCart className="mr-2 h-5 w-5" />
                  {isAuthenticated ? "Adicionar ao Carrinho" : "Entrar para Comprar"}
                </Button>
                {likesSupported ? (
                  <Button
                    size="lg"
                    variant={likedByMe ? "secondary" : "outline"}
                    onClick={() => void handleToggleLike()}
                    disabled={!isAuthenticated || isUpdatingLike}
                  >
                    <Heart className={`h-5 w-5 ${likedByMe ? "fill-current" : ""}`} />
                  </Button>
                ) : null}
              </div>
              {likesSupported ? (
                <p className="text-sm text-muted-foreground">{likesCount} usuarios curtiram este produto.</p>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
                <div className="text-center">
                  <Truck className="h-6 w-6 mx-auto mb-2 text-primary" />
                  <p className="text-xs text-muted-foreground">Entrega<br />combinada com o artesao</p>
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

          <section className="mt-10">
            <Tabs defaultValue="avaliacoes" className="w-full">
              <TabsList className="mb-4">
                <TabsTrigger value="avaliacoes">Avaliacoes</TabsTrigger>
              </TabsList>

              <TabsContent value="avaliacoes">
                <div className="space-y-4">
                  <h2 className="text-xl font-semibold">Avaliacoes dos compradores</h2>
                  <p className="text-sm text-muted-foreground">
                    As avaliacoes deste produto aparecem somente nesta pagina.
                  </p>
                  {!reviewsSupported ? (
                    <p className="text-sm text-muted-foreground">Modo local ativo para este dispositivo ate a tabela de avaliacoes ser liberada no Supabase.</p>
                  ) : null}

                  {!sessionUserId ? <p className="text-sm text-muted-foreground">Entre na sua conta de comprador para avaliar este produto.</p> : null}
                  {sessionUserId && !canReview ? <p className="text-sm text-muted-foreground">Contas de artesao/vendedor nao podem avaliar produtos.</p> : null}
                  {canReview ? (
                    <div className="space-y-3 border rounded-lg p-4">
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

                  {isLoadingReviews ? (
                    <p className="text-sm text-muted-foreground border rounded-lg p-4">Carregando avaliacoes...</p>
                  ) : reviews.length === 0 ? (
                    <p className="text-sm text-muted-foreground border rounded-lg p-4">Ainda nao ha avaliacoes para este produto.</p>
                  ) : (
                    <div className="space-y-3">
                      {reviews.map((review) => (
                        <article key={review.id} className="border rounded-lg p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium">{review.buyer_name ?? "Comprador"}</p>
                            <p className="text-xs text-muted-foreground">{new Date(review.created_at).toLocaleString("pt-BR")}</p>
                          </div>
                          <div className="flex">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star key={star} className={`w-4 h-4 ${review.rating >= star ? "fill-primary text-primary" : "text-muted-foreground"}`} />
                            ))}
                          </div>
                          <p className="text-sm text-muted-foreground">{review.comment?.trim() ? review.comment : "Sem comentario."}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </section>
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
