import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import MainLayout from "@/components/MainLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MapPin, Package } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface PublicArtisanStore {
  id: string;
  nome: string;
  artesao_id: string;
  artesao_nome: string;
  artesao_avatar_image_data_url: string | null;
  cidade: string | null;
  estado: string | null;
  total_products: number;
  background_image_data_url: string | null;
}

const Artisans = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [activeTab, setActiveTab] = useState(requestedTab === "seguindo" ? "seguindo" : "todos");
  const [stores, setStores] = useState<PublicArtisanStore[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [followedStoreIds, setFollowedStoreIds] = useState<string[]>([]);
  const [isLoadingFollowed, setIsLoadingFollowed] = useState(false);
  const [followFeatureSupported, setFollowFeatureSupported] = useState(true);

  const categories = ["Todos", "Ceramica", "Decoracao", "Joias", "Croche", "Pintura", "Papelaria", "Bordado"];

  useEffect(() => {
    setActiveTab(requestedTab === "seguindo" ? "seguindo" : "todos");
  }, [requestedTab]);

  useEffect(() => {
    let active = true;

    const syncSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setSessionUserId(data.session?.user.id ?? null);
    };

    void syncSession();
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUserId(session?.user.id ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadStores = async () => {
      const [
        { data: storesWithImageRows, error: storesWithImageError },
        { data: usersRows, error: usersError },
        { data: productRows, error: productsError },
      ] = await Promise.all([
        supabase.from("loja").select("id, nome, artesao_id, background_image_data_url"),
        supabase.from("users").select("id, nome, avatar_image_data_url, cidade, estado"),
        supabase.from("produto").select("id, loja_id"),
      ]);
      let storesRows = storesWithImageRows;
      let storesError = storesWithImageError;

      if (storesWithImageError?.code === "42703" || storesWithImageError?.code === "PGRST204") {
        const { data: legacyStoresRows, error: legacyStoresError } = await supabase.from("loja").select("id, nome, artesao_id");
        storesRows = (legacyStoresRows ?? []).map((store) => ({ ...store, background_image_data_url: null }));
        storesError = legacyStoresError;
      }

      if (!active) return;
      if (storesError) {
        setHasError(true);
        setIsLoading(false);
        return;
      }

      // A listagem de lojas deve continuar funcional mesmo quando perfil/produtos estiverem bloqueados por policy.
      const safeUsersRows = usersError ? [] : usersRows ?? [];
      const safeProductRows = productsError ? [] : productRows ?? [];

      const usersById = new Map(
        safeUsersRows.map((user) => [
          user.id,
          {
            nome: user.nome,
            avatar_image_data_url: user.avatar_image_data_url ?? null,
            cidade: user.cidade ?? null,
            estado: user.estado ?? null,
          },
        ]),
      );
      const productCountByStore = new Map<string, number>();
      for (const product of safeProductRows) {
        productCountByStore.set(product.loja_id, (productCountByStore.get(product.loja_id) ?? 0) + 1);
      }

      const mapped = (storesRows ?? []).map((store) => ({
        id: store.id,
        nome: store.nome,
        artesao_id: store.artesao_id,
        artesao_nome: usersById.get(store.artesao_id)?.nome ?? "Artesao",
        artesao_avatar_image_data_url: usersById.get(store.artesao_id)?.avatar_image_data_url ?? null,
        cidade: usersById.get(store.artesao_id)?.cidade ?? null,
        estado: usersById.get(store.artesao_id)?.estado ?? null,
        total_products: productCountByStore.get(store.id) ?? 0,
        background_image_data_url: store.background_image_data_url,
      }));

      setStores(mapped);
      setIsLoading(false);
    };

    void loadStores();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadFollowedStores = async () => {
      if (!sessionUserId) {
        setFollowedStoreIds([]);
        return;
      }

      setIsLoadingFollowed(true);
      const { data, error } = await supabase.from("store_like").select("store_id").eq("user_id", sessionUserId);

      if (!active) return;

      if (error) {
        setFollowedStoreIds([]);
        setIsLoadingFollowed(false);
        if (error.code === "42P01" || error.code === "42703" || error.code === "PGRST204") {
          setFollowFeatureSupported(false);
        }
        return;
      }

      setFollowFeatureSupported(true);
      setFollowedStoreIds(
        Array.from(
          new Set(
            (data ?? [])
              .map((row) => (typeof row.store_id === "string" ? row.store_id : null))
              .filter((value): value is string => Boolean(value)),
          ),
        ),
      );
      setIsLoadingFollowed(false);
    };

    void loadFollowedStores();

    return () => {
      active = false;
    };
  }, [sessionUserId]);

  const filteredStores = useMemo(() => {
    if (selectedCategory === "all") return stores;
    return stores.filter((store) => store.nome.toLowerCase().includes(selectedCategory.toLowerCase()));
  }, [selectedCategory, stores]);

  const followedStores = useMemo(
    () => stores.filter((store) => followedStoreIds.includes(store.id)),
    [followedStoreIds, stores],
  );

  return (
    <MainLayout>
      <main className="flex-1">
        <section className="bg-gradient-to-br from-primary/10 via-secondary/10 to-accent/10 py-12 md:py-16">
          <div className="container px-4 md:px-6">
            <h1 className="text-4xl md:text-5xl font-bold mb-4">Conheca os Artesaos</h1>
            <p className="text-lg text-muted-foreground max-w-2xl">
              Descubra talentosos artesaos e suas lojas unicas. Cada criador tem uma historia para contar.
            </p>
          </div>
        </section>

        <section className="container px-4 md:px-6 py-8">
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              setActiveTab(value);
              const nextParams = new URLSearchParams(searchParams);
              if (value === "seguindo") {
                nextParams.set("tab", "seguindo");
              } else {
                nextParams.delete("tab");
              }
              setSearchParams(nextParams, { replace: true });
            }}
            className="w-full"
          >
            <TabsList className="mb-6">
              <TabsTrigger value="todos">Todos os artesaos</TabsTrigger>
              <TabsTrigger value="seguindo">Seguindo</TabsTrigger>
            </TabsList>

            <TabsContent value="todos">
              <div className="flex flex-wrap gap-2 mb-8">
                <Button variant={selectedCategory === "all" ? "default" : "outline"} onClick={() => setSelectedCategory("all")}>
                  Todos
                </Button>
                {categories.slice(1).map((cat) => (
                  <Button
                    key={cat}
                    variant={selectedCategory === cat.toLowerCase() ? "default" : "outline"}
                    onClick={() => setSelectedCategory(cat.toLowerCase())}
                  >
                    {cat}
                  </Button>
                ))}
              </div>

              {isLoading ? <p className="text-muted-foreground">Carregando lojas dos artesaos...</p> : null}
              {hasError ? <p className="text-destructive">Nao foi possivel carregar as lojas do banco.</p> : null}

              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredStores.map((store) => (
                  <Card key={store.id} className="overflow-hidden hover:shadow-lg transition-shadow">
                    <div className="relative h-32">
                      <div className="h-full overflow-hidden">
                        <img
                          src={store.background_image_data_url ?? "/placeholder.svg"}
                          alt={store.nome}
                          className="w-full h-full object-cover"
                          onError={(event) => {
                            event.currentTarget.src = "/placeholder.svg";
                          }}
                        />
                      </div>
                      <div className="absolute bottom-0 left-4 translate-y-1/2">
                        <div className="w-16 h-16 rounded-full border-4 border-background bg-background overflow-hidden flex items-center justify-center text-lg font-semibold">
                          {store.artesao_avatar_image_data_url ? (
                            <img
                              src={store.artesao_avatar_image_data_url}
                              alt={`Foto de ${store.artesao_nome}`}
                              className="w-full h-full object-cover"
                              onError={(event) => {
                                event.currentTarget.style.display = "none";
                              }}
                            />
                          ) : (
                            store.artesao_nome.charAt(0).toUpperCase()
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="p-6 pt-10">
                      <div className="flex items-start justify-between mb-2">
                        <div>
                          <h3 className="font-bold text-lg">{store.nome}</h3>
                          <p className="text-sm text-muted-foreground">{store.artesao_nome}</p>
                        </div>
                      </div>

                      <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                        Loja autoral no ARTIFY. Confira os produtos e fale com o artesao.
                      </p>

                      <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4">
                        <div className="flex items-center gap-1">
                          <Package className="h-4 w-4" />
                          <span>{store.total_products} produtos</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 text-sm text-muted-foreground mb-4">
                        <MapPin className="h-4 w-4" />
                        <span>
                          {store.cidade && store.estado ? `${store.cidade} - ${store.estado}` : "Localizacao nao informada"}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <Link to={`/loja/${store.id}`}>
                          <Button className="w-full" variant="outline">
                            Ver Loja
                          </Button>
                        </Link>
                        <Link to={`/loja/${store.id}`}>
                          <Button className="w-full">Ver Contato</Button>
                        </Link>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              {!isLoading && !hasError && filteredStores.length === 0 && (
                <div className="text-center py-12">
                  <p className="text-lg text-muted-foreground">Nenhum artesao encontrado nesta categoria.</p>
                </div>
              )}
            </TabsContent>

            <TabsContent value="seguindo">
              {!sessionUserId ? (
                <p className="text-muted-foreground">
                  Entre na sua conta para ver os artesaos que voce segue.
                </p>
              ) : null}
              {sessionUserId && !followFeatureSupported ? (
                <p className="text-muted-foreground">
                  O recurso de seguir loja ainda nao esta habilitado no banco de dados.
                </p>
              ) : null}
              {sessionUserId && followFeatureSupported && isLoadingFollowed ? (
                <p className="text-muted-foreground">Carregando lojas seguidas...</p>
              ) : null}
              {sessionUserId && followFeatureSupported && !isLoadingFollowed && followedStores.length === 0 ? (
                <p className="text-muted-foreground">Voce ainda nao segue nenhuma loja.</p>
              ) : null}

              {sessionUserId && followFeatureSupported && !isLoadingFollowed && followedStores.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {followedStores.map((store) => (
                    <Link
                      key={store.id}
                      to={`/loja/${store.id}`}
                      className="inline-flex items-center rounded-full border px-4 py-2 hover:bg-muted transition-colors"
                    >
                      <span className="font-medium">{store.nome}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </TabsContent>
          </Tabs>
        </section>
      </main>
    </MainLayout>
  );
};

export default Artisans;
