import { useEffect, useState } from "react";
import MainLayout from "@/components/MainLayout";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MapPin, Store, Package } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "@/lib/supabase";

interface LocationState {
  cep: string;
  cidade: string;
  estado: string;
}

const Location = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [location, setLocation] = useState<LocationState | null>(null);
  const [storesCount, setStoresCount] = useState(0);
  const [productsCount, setProductsCount] = useState(0);

  useEffect(() => {
    let active = true;

    const loadData = async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;

      const [storesRes, productsRes] = await Promise.all([
        supabase.from("loja").select("id", { count: "exact", head: true }),
        supabase.from("produto").select("id", { count: "exact", head: true }),
      ]);

      if (!active) return;
      setStoresCount(storesRes.count ?? 0);
      setProductsCount(productsRes.count ?? 0);

      if (!userId) {
        setLocation(null);
        setIsLoading(false);
        return;
      }

      const { data: userRow, error } = await supabase
        .from("users")
        .select("cep, cidade, estado")
        .eq("id", userId)
        .maybeSingle();

      if (!active) return;

      if (error?.code === "42703" || error?.code === "PGRST204") {
        setLocation(null);
      } else if (!error && userRow?.cidade && userRow?.estado) {
        setLocation({
          cep: userRow.cep ?? "",
          cidade: userRow.cidade,
          estado: userRow.estado,
        });
      } else {
        setLocation(null);
      }

      setIsLoading(false);
    };

    void loadData();

    return () => {
      active = false;
    };
  }, []);

  return (
    <MainLayout>
      <main className="flex-1">
        <section className="container px-4 md:px-6 py-12">
          <div className="max-w-3xl mx-auto text-center mb-10">
            <h1 className="text-4xl md:text-5xl font-display font-bold mb-4">Perto de Voce</h1>
            <p className="text-lg text-muted-foreground">Esta area mostra apenas informacoes reais cadastradas no ARTIFY.</p>
          </div>

          {isLoading ? <p className="text-center text-muted-foreground">Carregando localizacao...</p> : null}

          {!isLoading && (
            <div className="grid md:grid-cols-3 gap-6 mb-10">
              <Card className="p-6">
                <div className="flex items-center gap-2 mb-2">
                  <MapPin className="h-5 w-5 text-primary" />
                  <h2 className="font-semibold">Sua localizacao</h2>
                </div>
                {location ? (
                  <div className="space-y-1 text-sm">
                    <p>
                      <strong>Cidade/UF:</strong> {location.cidade} - {location.estado}
                    </p>
                    <p>
                      <strong>CEP:</strong> {location.cep || "Nao informado"}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">Localizacao ainda nao cadastrada no perfil.</p>
                    <Link to="/perfil">
                      <Button size="sm" variant="outline">Completar localizacao</Button>
                    </Link>
                  </div>
                )}
              </Card>

              <Card className="p-6">
                <div className="flex items-center gap-2 mb-2">
                  <Store className="h-5 w-5 text-primary" />
                  <h2 className="font-semibold">Lojas publicadas</h2>
                </div>
                <p className="text-3xl font-bold">{storesCount}</p>
                <p className="text-sm text-muted-foreground mt-1">Lojas reais ativas no banco</p>
              </Card>

              <Card className="p-6">
                <div className="flex items-center gap-2 mb-2">
                  <Package className="h-5 w-5 text-primary" />
                  <h2 className="font-semibold">Produtos publicados</h2>
                </div>
                <p className="text-3xl font-bold">{productsCount}</p>
                <p className="text-sm text-muted-foreground mt-1">Produtos reais cadastrados</p>
              </Card>
            </div>
          )}

          <Card className="p-6">
            <h3 className="font-semibold mb-3">Status dos dados</h3>
            <div className="flex flex-wrap gap-2">
              <Badge variant={location ? "default" : "secondary"}>{location ? "Localizacao preenchida" : "Localizacao pendente"}</Badge>
              <Badge variant="secondary">Sem dados mockados</Badge>
              <Badge variant="secondary">Origem: Supabase</Badge>
            </div>
          </Card>
        </section>
      </main>
    </MainLayout>
  );
};

export default Location;
