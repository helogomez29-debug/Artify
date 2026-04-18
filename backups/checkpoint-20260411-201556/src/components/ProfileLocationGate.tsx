import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2, MapPin } from "lucide-react";
import { ensureUserProfile } from "@/lib/authProfile";

const isMissingLocationColumnError = (error: { code?: string } | null) => {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204";
};

const normalizeCep = (value: string) => value.replace(/\D/g, "").slice(0, 8);

const formatCep = (value: string) => {
  const digits = normalizeCep(value);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
};

const STATES = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
];

const ProfileLocationGate = () => {
  const [session, setSession] = useState<Session | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [cep, setCep] = useState("");
  const [cidade, setCidade] = useState("");
  const [estado, setEstado] = useState("");
  const missingColumnWarningShownRef = useRef(false);

  useEffect(() => {
    let active = true;

    const checkLocation = async (currentSession: Session | null) => {
      if (!active) return;

      setSession(currentSession);
      if (!currentSession) {
        setIsOpen(false);
        return;
      }

      const { data: userRow, error } = await supabase
        .from("users")
        .select("cep, cidade, estado")
        .eq("id", currentSession.user.id)
        .maybeSingle();

      if (!active) return;

      if (isMissingLocationColumnError(error)) {
        setIsOpen(false);
        if (!missingColumnWarningShownRef.current) {
          missingColumnWarningShownRef.current = true;
          toast({
            title: "Atualizacao de banco pendente",
            description: "Para coletar localizacao automaticamente, rode o arquivo `supabase_google_auth.sql` no SQL Editor.",
            variant: "destructive",
          });
        }
        return;
      }

      if (error) {
        setIsOpen(false);
        return;
      }
      if (!userRow) {
        const profileError = await ensureUserProfile(currentSession.user);
        if (profileError) {
          setIsOpen(false);
          return;
        }

        const { data: refreshedUserRow, error: refreshedError } = await supabase
          .from("users")
          .select("cep, cidade, estado")
          .eq("id", currentSession.user.id)
          .maybeSingle();

        if (!active) return;
        if (refreshedError) {
          setIsOpen(false);
          return;
        }
        if (!refreshedUserRow) {
          setIsOpen(true);
          return;
        }

        const cepDigits = normalizeCep(refreshedUserRow.cep ?? "");
        const cidadeValue = (refreshedUserRow.cidade ?? "").trim();
        const estadoValue = (refreshedUserRow.estado ?? "").trim().toUpperCase();
        const hasValidState = STATES.includes(estadoValue);
        const hasLocation = cepDigits.length === 8 && cidadeValue.length >= 2 && hasValidState;

        setCep(cepDigits);
        setCidade(cidadeValue);
        setEstado(estadoValue);
        setIsOpen(!hasLocation);
        return;
      }

      const cepDigits = normalizeCep(userRow?.cep ?? "");
      const cidadeValue = (userRow?.cidade ?? "").trim();
      const estadoValue = (userRow?.estado ?? "").trim().toUpperCase();
      const hasValidState = STATES.includes(estadoValue);
      const hasLocation = cepDigits.length === 8 && cidadeValue.length >= 2 && hasValidState;

      setCep(cepDigits);
      setCidade(cidadeValue);
      setEstado(estadoValue);
      setIsOpen(!hasLocation);
    };

    void (async () => {
      const { data } = await supabase.auth.getSession();
      await checkLocation(data.session);
    })();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      void checkLocation(currentSession);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleSave = async () => {
    if (!session) return;

    const cepDigits = normalizeCep(cep);
    const cidadeValue = cidade.trim();
    const estadoValue = estado.trim().toUpperCase();

    if (cepDigits.length !== 8) {
      toast({
        title: "CEP invalido",
        description: "Digite um CEP com 8 numeros.",
        variant: "destructive",
      });
      return;
    }

    if (cidadeValue.length < 2) {
      toast({
        title: "Cidade invalida",
        description: "Informe sua cidade para continuarmos.",
        variant: "destructive",
      });
      return;
    }

    if (!STATES.includes(estadoValue)) {
      toast({
        title: "UF invalida",
        description: "Selecione um estado valido.",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    const { error } = await supabase
      .from("users")
      .update({
        cep: formatCep(cepDigits),
        cidade: cidadeValue,
        estado: estadoValue,
      })
      .eq("id", session.user.id);
    setIsSaving(false);

    if (error) {
      toast({
        title: "Falha ao salvar localizacao",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    setIsOpen(false);
    toast({
      title: "Localizacao salva",
      description: "Agora o frete e a localizacao da loja vao usar seus dados reais.",
    });
  };

  return (
    <Dialog open={isOpen}>
      <DialogContent
        className="[&>button]:hidden"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MapPin className="h-5 w-5" />
            Complete sua localizacao
          </DialogTitle>
          <DialogDescription>
            Precisamos destes dados para calculo de frete e para exibir localizacao correta nas lojas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="profile-location-cep">CEP</Label>
            <Input
              id="profile-location-cep"
              placeholder="00000-000"
              value={formatCep(cep)}
              onChange={(event) => setCep(normalizeCep(event.target.value))}
              maxLength={9}
              inputMode="numeric"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="profile-location-city">Cidade</Label>
            <Input
              id="profile-location-city"
              placeholder="Ex: Sao Paulo"
              value={cidade}
              onChange={(event) => setCidade(event.target.value)}
              maxLength={80}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="profile-location-state">UF</Label>
            <Input
              id="profile-location-state"
              placeholder="Ex: SP"
              value={estado}
              onChange={(event) => setEstado(event.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2))}
              maxLength={2}
            />
          </div>

          <Button className="w-full" onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Salvando...
              </>
            ) : (
              "Salvar localizacao"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ProfileLocationGate;
