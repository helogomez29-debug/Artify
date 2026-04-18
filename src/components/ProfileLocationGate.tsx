import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Loader2, MapPin, Store, UserRound } from "lucide-react";
import { ensureUserProfile } from "@/lib/authProfile";

const isMissingColumnError = (error: { code?: string } | null) => {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204";
};

const normalizeCep = (value: string) => value.replace(/\D/g, "").slice(0, 8);
const normalizePhone = (value: string) => value.replace(/\D/g, "").slice(0, 15);
const normalizeInstagram = (value: string) => value.trim().replace(/^@+/, "");
const normalizeUsername = (value: string) => value.trim().toLowerCase();
const isValidUsername = (value: string) => /^[a-z0-9._-]{3,30}$/.test(value);

const formatCep = (value: string) => {
  const digits = normalizeCep(value);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
};

const formatPhone = (value: string) => {
  const digits = normalizePhone(value);
  if (digits.length <= 2) return digits;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  return `+${digits}`;
};

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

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

const ONBOARDING_DONE_PREFIX = "artify-onboarding-done";
const getOnboardingDoneKey = (userId: string) => `${ONBOARDING_DONE_PREFIX}:${userId}`;

const ProfileLocationGate = () => {
  const location = useLocation();
  const [session, setSession] = useState<Session | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [tipo, setTipo] = useState("cliente");
  const [nome, setNome] = useState("");
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [cep, setCep] = useState("");
  const [cidade, setCidade] = useState("");
  const [estado, setEstado] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [instagram, setInstagram] = useState("");
  const [contatoEmail, setContatoEmail] = useState("");
  const [contatoExterno, setContatoExterno] = useState("");
  const missingColumnWarningShownRef = useRef(false);
  const manualTipoChoiceRef = useRef<"comprador" | "artesao" | null>(null);

  const isArtisan = ["artesao", "vendedor"].includes(tipo.toLowerCase());

  const hasBaseData = () => {
    const cepDigits = normalizeCep(cep);
    const city = cidade.trim();
    const state = estado.trim().toUpperCase();
    const displayName = nome.trim();
    const username = normalizeUsername(nomeUsuario);
    return displayName.length >= 2 && isValidUsername(username) && cepDigits.length === 8 && city.length >= 2 && STATES.includes(state);
  };

  const hasArtisanData = () => {
    const phone = normalizePhone(whatsapp);
    return phone.length >= 10;
  };

  const baseProgress = (() => {
    let done = 0;
    if (nome.trim().length >= 2) done += 1;
    if (isValidUsername(normalizeUsername(nomeUsuario))) done += 1;
    if (normalizeCep(cep).length === 8) done += 1;
    if (cidade.trim().length >= 2) done += 1;
    if (STATES.includes(estado.trim().toUpperCase())) done += 1;
    return done / 5;
  })();

  const artisanProgress = (() => {
    if (!isArtisan) return 1;
    let done = 0;
    if (normalizePhone(whatsapp).length >= 10) done += 1;
    return done / 1;
  })();

  const totalSteps = isArtisan ? 2 : 1;
  const currentStep = isArtisan ? (hasBaseData() ? 2 : 1) : 1;
  const progressValue = Math.round((isArtisan ? (baseProgress + artisanProgress) / 2 : baseProgress) * 100);

  const isProfileComplete = () => {
    if (!hasBaseData()) return false;
    if (isArtisan && !hasArtisanData()) return false;
    return true;
  };

  useEffect(() => {
    let active = true;

    const checkProfile = async (currentSession: Session | null) => {
      if (!active) return;

      setSession(currentSession);
      if (!currentSession) {
        setIsOpen(false);
        return;
      }

      const profileError = await ensureUserProfile(currentSession.user);
      if (!active) return;
      if (profileError) {
        setIsOpen(false);
        toast({
          title: "Falha ao sincronizar perfil",
          description: profileError.message,
          variant: "destructive",
        });
        return;
      }

      const { data: userRow, error } = await supabase
        .from("users")
        .select("nome, nome_usuario, tipo, cep, cidade, estado, whatsapp, instagram, contato_email, contato_externo, onboarding_concluido")
        .eq("id", currentSession.user.id)
        .maybeSingle();

      if (!active) return;

      if (isMissingColumnError(error)) {
        setIsOpen(false);
        if (!missingColumnWarningShownRef.current) {
          missingColumnWarningShownRef.current = true;
          toast({
            title: "Atualizacao de banco pendente",
            description: "Rode o arquivo `supabase_google_auth.sql` no Supabase para liberar o cadastro obrigatorio completo.",
            variant: "destructive",
          });
        }
        return;
      }

      if (error || !userRow) {
        setIsOpen(false);
        return;
      }

      const tipoFromRow = typeof userRow.tipo === "string" ? userRow.tipo : "comprador";
      const hasArtisanSignal = normalizePhone(typeof userRow.whatsapp === "string" ? userRow.whatsapp : "").length >= 10;
      const tipoIsArtisan = ["artesao", "vendedor"].includes(tipoFromRow.toLowerCase());
      let resolvedTipo = tipoFromRow;

      // Auto-recuperacao: se os dados obrigatorios de artesao ja existem, garante o tipo artesao.
      if (!tipoIsArtisan && hasArtisanSignal) {
        const { error: promoteError } = await supabase.from("users").update({ tipo: "artesao" }).eq("id", currentSession.user.id);
        if (!promoteError) resolvedTipo = "artesao";
      }

      const effectiveTipo = manualTipoChoiceRef.current ?? resolvedTipo;
      setTipo(effectiveTipo);
      setNome(typeof userRow.nome === "string" ? userRow.nome : "");
      setNomeUsuario(typeof userRow.nome_usuario === "string" ? userRow.nome_usuario : "");
      setCep(normalizeCep(typeof userRow.cep === "string" ? userRow.cep : ""));
      setCidade(typeof userRow.cidade === "string" ? userRow.cidade : "");
      setEstado(typeof userRow.estado === "string" ? userRow.estado.toUpperCase() : "");
      setWhatsapp(normalizePhone(typeof userRow.whatsapp === "string" ? userRow.whatsapp : ""));
      setInstagram(typeof userRow.instagram === "string" ? userRow.instagram : "");
      setContatoEmail(typeof userRow.contato_email === "string" ? userRow.contato_email : "");
      setContatoExterno(typeof userRow.contato_externo === "string" ? userRow.contato_externo : "");

      const rowTipo = resolvedTipo;
      const rowIsArtisan = ["artesao", "vendedor"].includes(rowTipo.toLowerCase());
      const rowOnboardingDone = Boolean(userRow.onboarding_concluido);
      const baseComplete =
        (typeof userRow.nome === "string" ? userRow.nome.trim().length >= 2 : false) &&
        (typeof userRow.nome_usuario === "string" ? isValidUsername(normalizeUsername(userRow.nome_usuario)) : false) &&
        normalizeCep(typeof userRow.cep === "string" ? userRow.cep : "").length === 8 &&
        (typeof userRow.cidade === "string" ? userRow.cidade.trim().length >= 2 : false) &&
        STATES.includes(typeof userRow.estado === "string" ? userRow.estado.trim().toUpperCase() : "");
      const artisanComplete =
        normalizePhone(typeof userRow.whatsapp === "string" ? userRow.whatsapp : "").length >= 10;

      const complete = baseComplete && (!rowIsArtisan || artisanComplete);
      const markerKey = getOnboardingDoneKey(currentSession.user.id);

      if (rowOnboardingDone) {
        if (typeof window !== "undefined") window.localStorage.setItem(markerKey, "1");
        setIsOpen(false);
        return;
      }

      // Migracao suave: artesao ja ativo (com loja/produto) nao deve ver onboarding de novo.
      if (rowIsArtisan) {
        const storeRes = await supabase.from("loja").select("id").eq("artesao_id", currentSession.user.id).limit(1).maybeSingle();
        const hasStore = Boolean(storeRes.data);
        if (hasStore) {
          await supabase.from("users").update({ onboarding_concluido: true }).eq("id", currentSession.user.id);
          if (typeof window !== "undefined") window.localStorage.setItem(markerKey, "1");
          setIsOpen(false);
          return;
        }
      }

      if (complete) {
        await supabase.from("users").update({ onboarding_concluido: true }).eq("id", currentSession.user.id);
        if (typeof window !== "undefined") window.localStorage.setItem(markerKey, "1");
        setIsOpen(false);
        return;
      }

      if (typeof window !== "undefined") window.localStorage.removeItem(markerKey);
      setIsOpen(true);
    };

    void (async () => {
      const { data } = await supabase.auth.getSession();
      await checkProfile(data.session);
    })();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      void checkProfile(currentSession);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [location.pathname]);

  const handleSave = async () => {
    if (!session) return;

    const cepDigits = normalizeCep(cep);
    const city = cidade.trim();
    const state = estado.trim().toUpperCase();
    const displayName = nome.trim();
    const username = normalizeUsername(nomeUsuario);
    const phoneDigits = normalizePhone(whatsapp);
    const ig = normalizeInstagram(instagram);
    const email = contatoEmail.trim();
    const extra = contatoExterno.trim();
    const selectedTipo: "comprador" | "artesao" =
      manualTipoChoiceRef.current ?? (isArtisan ? "artesao" : "comprador");
    const selectedIsArtisan = selectedTipo === "artesao";

    if (displayName.length < 2) {
      toast({
        title: "Nome invalido",
        description: "Informe seu nome com pelo menos 2 caracteres.",
        variant: "destructive",
      });
      return;
    }

    if (!isValidUsername(username)) {
      toast({
        title: "Nome de usuario invalido",
        description: "Use 3 a 30 caracteres (letras minusculas, numeros, ponto, _ ou -).",
        variant: "destructive",
      });
      return;
    }

    if (cepDigits.length !== 8) {
      toast({
        title: "CEP invalido",
        description: "Digite um CEP com 8 numeros.",
        variant: "destructive",
      });
      return;
    }

    if (city.length < 2) {
      toast({
        title: "Cidade invalida",
        description: "Informe sua cidade para continuar.",
        variant: "destructive",
      });
      return;
    }

    if (!STATES.includes(state)) {
      toast({
        title: "UF invalida",
        description: "Informe um estado valido (ex: SP, RJ, MG).",
        variant: "destructive",
      });
      return;
    }

    if (selectedIsArtisan) {
      if (phoneDigits.length < 10) {
        toast({
          title: "WhatsApp invalido",
          description: "Informe um numero valido com DDD.",
          variant: "destructive",
        });
        return;
      }

      if (email && !isValidEmail(email)) {
        toast({
          title: "E-mail invalido",
          description: "Se informar e-mail, ele precisa ser valido.",
          variant: "destructive",
        });
        return;
      }

      if (ig && ig.length < 3) {
        toast({
          title: "Instagram invalido",
          description: "Se informar Instagram, use pelo menos 3 caracteres.",
          variant: "destructive",
        });
        return;
      }
    }

    const { data: usernameOwner, error: usernameCheckError } = await supabase
      .from("users")
      .select("id")
      .eq("nome_usuario", username)
      .maybeSingle();

    if (usernameCheckError && !isMissingColumnError(usernameCheckError)) {
      toast({
        title: "Falha ao validar nome de usuario",
        description: usernameCheckError.message,
        variant: "destructive",
      });
      return;
    }

    if (usernameOwner && usernameOwner.id !== session.user.id) {
      toast({
        title: "Nome de usuario indisponivel",
        description: "Esse nome ja esta em uso. Escolha outro.",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    const payload: Record<string, unknown> = {
      nome: displayName,
      nome_usuario: username,
      cep: formatCep(cepDigits),
      cidade: city,
      estado: state,
      tipo: selectedTipo,
      onboarding_concluido: true,
    };

    if (selectedIsArtisan) {
      payload.whatsapp = formatPhone(phoneDigits);
      payload.instagram = ig || null;
      payload.contato_email = email || null;
      payload.contato_externo = extra || null;
    } else {
      payload.whatsapp = null;
      payload.instagram = null;
      payload.contato_email = null;
      payload.contato_externo = null;
    }

    const { error } = await supabase.from("users").update(payload).eq("id", session.user.id);
    setIsSaving(false);

    if (error) {
      if (error.code === "23505") {
        toast({
          title: "Nome de usuario indisponivel",
          description: "Esse nome ja esta em uso. Escolha outro.",
          variant: "destructive",
        });
        return;
      }
      toast({
        title: "Falha ao salvar dados",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    // Garantia extra: se onboarding foi de artesao, persiste e valida tipo artesao.
    if (selectedIsArtisan) {
      const { data: tipoCheck, error: tipoCheckError } = await supabase
        .from("users")
        .select("tipo")
        .eq("id", session.user.id)
        .maybeSingle();
      const normalizedTipo = typeof tipoCheck?.tipo === "string" ? tipoCheck.tipo.trim().toLowerCase() : "";
      const isTipoArtisan = normalizedTipo === "artesao" || normalizedTipo === "vendedor";

      if (tipoCheckError || !isTipoArtisan) {
        await supabase.from("users").update({ tipo: "artesao" }).eq("id", session.user.id);
      }
    }

    if (!isProfileComplete()) {
      // Re-check local state after update to avoid accidental close with stale values.
      if (!hasBaseData() || (isArtisan && !hasArtisanData())) return;
    }

    if (typeof window !== "undefined") {
      window.localStorage.setItem(getOnboardingDoneKey(session.user.id), "1");
      window.dispatchEvent(new Event("artify-profile-updated"));
    }
    setIsOpen(false);
    manualTipoChoiceRef.current = null;
    toast({
      title: "Cadastro concluido",
      description: selectedIsArtisan
        ? "Dados obrigatorios do artesao salvos. Agora voce pode vender sem voltar para preencher perfil."
        : "Dados obrigatorios do comprador salvos com sucesso.",
    });
  };

  return (
    <Dialog open={isOpen}>
      <DialogContent
        className="w-[96vw] sm:w-full sm:max-w-3xl h-[92vh] max-h-[92vh] overflow-hidden p-0 flex flex-col [&>button]:hidden"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="px-6 pt-6 pb-2 border-b">
          <DialogTitle className="flex items-center gap-2">
            {isArtisan ? <Store className="h-5 w-5" /> : <UserRound className="h-5 w-5" />}
            {isArtisan ? "Complete seu cadastro de artesao" : "Complete seu cadastro de comprador"}
          </DialogTitle>
          <DialogDescription>
            {isArtisan
              ? "Preencha os dados obrigatorios para vender no ARTIFY sem precisar voltar depois."
              : "Preencha os dados obrigatorios para usar o ARTIFY com todas as funcionalidades."}
          </DialogDescription>
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Etapa {currentStep} de {totalSteps}
              </span>
              <span>{progressValue}%</span>
            </div>
            <Progress value={progressValue} className="h-2" />
          </div>
        </DialogHeader>

        <div className="px-6 py-4 overflow-y-auto flex-1 min-h-0">
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium">Como voce quer usar a conta?</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={!isArtisan ? "default" : "outline"}
                  onClick={() => {
                    manualTipoChoiceRef.current = "comprador";
                    setTipo("comprador");
                  }}
                >
                  Usar como comprador
                </Button>
                <Button
                  type="button"
                  variant={isArtisan ? "default" : "outline"}
                  onClick={() => {
                    manualTipoChoiceRef.current = "artesao";
                    setTipo("artesao");
                  }}
                >
                  Quero vender como artesao
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-required-name">Nome</Label>
              <Input
                id="profile-required-name"
                placeholder="Ex: Ana Silva"
                value={nome}
                onChange={(event) => setNome(event.target.value)}
                maxLength={80}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-required-username">Nome de usuario</Label>
              <Input
                id="profile-required-username"
                placeholder="Ex: ana.silva"
                value={nomeUsuario}
                onChange={(event) => setNomeUsuario(normalizeUsername(event.target.value))}
                maxLength={30}
              />
              <p className="text-xs text-muted-foreground">Unico na plataforma. Use apenas letras minusculas, numeros, ponto, _ ou -.</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="profile-required-cep" className="flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                CEP
              </Label>
              <Input
                id="profile-required-cep"
                placeholder="00000-000"
                value={formatCep(cep)}
                onChange={(event) => setCep(normalizeCep(event.target.value))}
                maxLength={9}
                inputMode="numeric"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="profile-required-city">Cidade</Label>
                <Input
                  id="profile-required-city"
                  placeholder="Ex: Sao Paulo"
                  value={cidade}
                  onChange={(event) => setCidade(event.target.value)}
                  maxLength={80}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-required-state">UF</Label>
                <Input
                  id="profile-required-state"
                  placeholder="Ex: SP"
                  value={estado}
                  onChange={(event) => setEstado(event.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2))}
                  maxLength={2}
                />
              </div>
            </div>

            {isArtisan ? (
              <div className="space-y-4 border rounded-lg p-4">
                <p className="text-sm font-medium">Contato do artesao (WhatsApp obrigatorio)</p>
                <div className="space-y-2">
                  <Label htmlFor="profile-required-whatsapp">WhatsApp</Label>
                  <Input
                    id="profile-required-whatsapp"
                    placeholder="(11) 99999-8888"
                    value={formatPhone(whatsapp)}
                    onChange={(event) => setWhatsapp(normalizePhone(event.target.value))}
                    inputMode="numeric"
                    maxLength={20}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-required-instagram">Instagram (opcional)</Label>
                  <Input
                    id="profile-required-instagram"
                    placeholder="Ex: atelie_da_ana"
                    value={instagram}
                    onChange={(event) => setInstagram(event.target.value)}
                    maxLength={60}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-required-email">E-mail de contato (opcional)</Label>
                  <Input
                    id="profile-required-email"
                    type="email"
                    placeholder="Ex: contato@minhaloja.com"
                    value={contatoEmail}
                    onChange={(event) => setContatoEmail(event.target.value)}
                    maxLength={120}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-required-extra">Contato extra (opcional)</Label>
                  <Input
                    id="profile-required-extra"
                    placeholder="Ex: Telegram, site, telefone fixo"
                    value={contatoExterno}
                    onChange={(event) => setContatoExterno(event.target.value)}
                    maxLength={120}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="px-6 py-4 border-t bg-background sticky bottom-0">
          <Button className="w-full" onClick={handleSave} disabled={isSaving}>
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Salvando...
              </>
            ) : (
              isArtisan ? "Salvar e concluir cadastro de artesao" : "Salvar e continuar"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ProfileLocationGate;
