import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/lib/supabase";
import { ensureUserProfile } from "@/lib/authProfile";
import { toast } from "@/hooks/use-toast";
import { Loader2, LogOut, Trash2, User as UserIcon } from "lucide-react";
import { clearEphemeralSessionMarker } from "@/lib/authSession";
import { isMissingImageColumnError, removeArtisanProfileImage, uploadArtisanProfileImage } from "@/lib/storeMedia";

interface UserProfileRow {
  id: string;
  nome: string;
  nome_usuario: string | null;
  tipo: string;
  avatar_image_data_url: string | null;
  cep: string | null;
  cidade: string | null;
  estado: string | null;
  whatsapp: string | null;
  instagram: string | null;
  contato_email: string | null;
  contato_externo: string | null;
}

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

const normalizeCep = (value: string) => value.replace(/\D/g, "").slice(0, 8);
const formatCep = (value: string) => {
  const digits = normalizeCep(value);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
};
const normalizePhone = (value: string) => value.replace(/\D/g, "").slice(0, 15);
const formatPhone = (value: string) => {
  const digits = normalizePhone(value);
  if (digits.length <= 2) return digits;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  return `+${digits}`;
};
const normalizeInstagram = (value: string) => value.trim().replace(/^@+/, "");
const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const normalizeUsername = (value: string) => value.trim().toLowerCase();
const isValidUsername = (value: string) => /^[a-z0-9._-]{3,30}$/.test(value);

const Profile = () => {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfileRow | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isBecomingArtisan, setIsBecomingArtisan] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileImagePreview, setProfileImagePreview] = useState<string | null>(null);
  const [profileImageFile, setProfileImageFile] = useState<File | null>(null);
  const [isSavingProfileImage, setIsSavingProfileImage] = useState(false);
  const [form, setForm] = useState({
    nome: "",
    nome_usuario: "",
    cep: "",
    cidade: "",
    estado: "",
    whatsapp: "",
    instagram: "",
    contato_email: "",
    contato_externo: "",
  });

  const isImageFile = (file: File) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|svg|heic|heif|avif)$/i.test(file.name);

  useEffect(() => {
    let active = true;

    const load = async () => {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;

      if (sessionError || !sessionData.session) {
        navigate("/auth", { replace: true });
        return;
      }

      setSession(sessionData.session);

      const profileError = await ensureUserProfile(sessionData.session.user);
      if (profileError) {
        toast({
          title: "Perfil parcial",
          description: `Falha ao sincronizar em users: ${profileError.message}`,
          variant: "destructive",
        });
      }

      const { data: fullUserRow, error: fullUserError } = await supabase
        .from("users")
        .select("id, nome, nome_usuario, tipo, avatar_image_data_url, cep, cidade, estado, whatsapp, instagram, contato_email, contato_externo")
        .eq("id", sessionData.session.user.id)
        .maybeSingle();
      let userRow = fullUserRow;
      let userError = fullUserError;

      if (fullUserError?.code === "42703" || fullUserError?.code === "PGRST204") {
        const { data: legacyUserRow, error: legacyUserError } = await supabase
          .from("users")
          .select("id, nome, tipo")
          .eq("id", sessionData.session.user.id)
          .maybeSingle();
        userRow = legacyUserRow
          ? {
              ...legacyUserRow,
              nome_usuario: null,
              avatar_image_data_url: null,
              cep: null,
              cidade: null,
              estado: null,
              whatsapp: null,
              instagram: null,
              contato_email: null,
              contato_externo: null,
            }
          : null;
        userError = legacyUserError;
      }

      if (!active) return;

      if (userError) {
        toast({
          title: "Falha ao carregar perfil",
          description: userError.message,
          variant: "destructive",
        });
      } else if (userRow) {
        const tipoFromRow = typeof userRow.tipo === "string" ? userRow.tipo : "comprador";
        const hasArtisanSignal = normalizePhone(typeof userRow.whatsapp === "string" ? userRow.whatsapp : "").length >= 10;
        const tipoIsArtisan = ["artesao", "vendedor"].includes(tipoFromRow.toLowerCase());
        let resolvedTipo = tipoFromRow;

        // Auto-recuperacao para evitar que artesao onboarding volte como comprador.
        if (!tipoIsArtisan && hasArtisanSignal) {
          const { error: promoteError } = await supabase.from("users").update({ tipo: "artesao" }).eq("id", sessionData.session.user.id);
          if (!promoteError) resolvedTipo = "artesao";
        }

        const normalizedUserRow = { ...userRow, tipo: resolvedTipo };
        setProfile(normalizedUserRow);
        setForm({
          nome: normalizedUserRow.nome ?? "",
          nome_usuario: normalizedUserRow.nome_usuario ?? "",
          cep: normalizedUserRow.cep ?? "",
          cidade: normalizedUserRow.cidade ?? "",
          estado: normalizedUserRow.estado ?? "",
          whatsapp: normalizedUserRow.whatsapp ?? "",
          instagram: normalizedUserRow.instagram ?? "",
          contato_email: normalizedUserRow.contato_email ?? "",
          contato_externo: normalizedUserRow.contato_externo ?? "",
        });
      }

      setIsLoading(false);
    };

    void load();

    const handleProfileUpdated = () => {
      void load();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("artify-profile-updated", handleProfileUpdated);
    }

    const { data: authListener } = supabase.auth.onAuthStateChange((event, currentSession) => {
      if (!active) return;
      if (event === "SIGNED_OUT" || !currentSession) {
        navigate("/auth", { replace: true });
      }
      setSession(currentSession);
    });

    return () => {
      active = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("artify-profile-updated", handleProfileUpdated);
      }
      authListener.subscription.unsubscribe();
    };
  }, [navigate]);

  const isArtisan = profile ? ["artesao", "vendedor"].includes(profile.tipo.toLowerCase()) : false;
  const hasArtisanOnboardingData = profile ? normalizePhone(profile.whatsapp ?? "").length >= 10 : false;
  const canBecomeArtisan = profile && !isArtisan && !hasArtisanOnboardingData;

  const handleSignOut = async () => {
    setIsSigningOut(true);
    const { error } = await supabase.auth.signOut();
    clearEphemeralSessionMarker();
    setIsSigningOut(false);

    if (error) {
      toast({
        title: "Falha ao sair",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    navigate("/auth", { replace: true });
  };

  const handleBecomeArtisan = async () => {
    if (!session) return;
    setIsBecomingArtisan(true);

    const { error } = await supabase.from("users").update({ tipo: "artesao" }).eq("id", session.user.id);
    setIsBecomingArtisan(false);

    if (error) {
      toast({
        title: "Falha ao atualizar perfil",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    setProfile((prev) => (prev ? { ...prev, tipo: "artesao" } : prev));
    toast({
      title: "Perfil atualizado",
      description: "Voce agora e um artesao. Complete os dados e comece a vender.",
    });
    navigate("/vendedor");
  };

  const handleProfileImageFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!isImageFile(file)) {
      toast({
        title: "Arquivo invalido",
        description: "Selecione uma imagem valida (JPEG, PNG, WEBP, GIF, HEIC...).",
        variant: "destructive",
      });
      event.target.value = "";
      return;
    }

    const localUrl = URL.createObjectURL(file);
    setProfileImagePreview(localUrl);
    setProfileImageFile(file);
    event.target.value = "";
  };

  const handleSaveProfileImage = async () => {
    if (!session || !profileImageFile) return;

    setIsSavingProfileImage(true);
    const { error } = await uploadArtisanProfileImage(session.user.id, profileImageFile);
    setIsSavingProfileImage(false);

    if (error) {
      toast({
        title: "Falha ao salvar foto",
        description: isMissingImageColumnError(error)
          ? "Falta coluna de imagem no Supabase. Rode o arquivo `supabase_google_auth.sql`."
          : error.message,
        variant: "destructive",
      });
      return;
    }

    const { data: refreshedProfile } = await supabase
      .from("users")
      .select("avatar_image_data_url")
      .eq("id", session.user.id)
      .maybeSingle();
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            avatar_image_data_url: refreshedProfile?.avatar_image_data_url ?? prev.avatar_image_data_url,
          }
        : prev,
    );
    setProfileImageFile(null);
    setProfileImagePreview(null);
    toast({
      title: "Foto salva",
      description: "Foto de perfil atualizada com sucesso.",
    });
  };

  const handleRemoveProfileImage = async () => {
    if (!session) return;

    const { error } = await removeArtisanProfileImage(session.user.id);
    if (error) {
      toast({
        title: "Falha ao remover foto",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    setProfile((prev) => (prev ? { ...prev, avatar_image_data_url: null } : prev));
    setProfileImageFile(null);
    setProfileImagePreview(null);
    toast({
      title: "Foto removida",
      description: "Sua foto de perfil foi removida.",
    });
  };

  const handleSaveProfile = async () => {
    if (!session) return;
    const cleanedName = form.nome.trim();
    const username = normalizeUsername(form.nome_usuario);
    const cepDigits = normalizeCep(form.cep);
    const city = form.cidade.trim();
    const state = form.estado.trim().toUpperCase();
    const whatsappDigits = normalizePhone(form.whatsapp);
    const instagramUser = normalizeInstagram(form.instagram);
    const contactEmail = form.contato_email.trim();
    const extraContact = form.contato_externo.trim();

    if (cleanedName.length < 2) {
      toast({
        title: "Nome invalido",
        description: "Use pelo menos 2 caracteres.",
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
        description: "Informe um CEP com 8 numeros.",
        variant: "destructive",
      });
      return;
    }

    if (city.length < 2) {
      toast({
        title: "Cidade invalida",
        description: "Informe a cidade para continuar.",
        variant: "destructive",
      });
      return;
    }

    if (!STATES.includes(state)) {
      toast({
        title: "UF invalida",
        description: "Informe uma UF valida (ex: SP, RJ, MG).",
        variant: "destructive",
      });
      return;
    }

    if (isArtisan) {
      if (whatsappDigits.length < 10) {
        toast({
          title: "WhatsApp invalido",
          description: "Informe um numero valido com DDD.",
          variant: "destructive",
        });
        return;
      }

      if (contactEmail && !isValidEmail(contactEmail)) {
        toast({
          title: "E-mail invalido",
          description: "Se informar e-mail, ele precisa ser valido.",
          variant: "destructive",
        });
        return;
      }

      if (instagramUser && instagramUser.length < 3) {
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

    if (usernameCheckError && usernameCheckError.code !== "42703" && usernameCheckError.code !== "PGRST204") {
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

    setIsSavingProfile(true);
    const payload = {
      nome: cleanedName,
      nome_usuario: username,
      cep: formatCep(cepDigits),
      cidade: city,
      estado: state,
      whatsapp: isArtisan ? formatPhone(whatsappDigits) : null,
      instagram: isArtisan ? instagramUser || null : null,
      contato_email: isArtisan ? contactEmail || null : null,
      contato_externo: isArtisan ? extraContact || null : null,
    };

    const { error } = await supabase.from("users").update(payload).eq("id", session.user.id);
    setIsSavingProfile(false);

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
        title: "Falha ao salvar perfil",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    setProfile((prev) => (prev ? { ...prev, ...payload, nome: cleanedName } : prev));
    setIsEditing(false);
    toast({
      title: "Perfil salvo",
      description: "As alteracoes foram aplicadas em todos os topicos.",
    });
  };

  const handleCancelEdit = () => {
    if (!profile) return;
    setForm({
      nome: profile.nome ?? "",
      nome_usuario: profile.nome_usuario ?? "",
      cep: profile.cep ?? "",
      cidade: profile.cidade ?? "",
      estado: profile.estado ?? "",
      whatsapp: profile.whatsapp ?? "",
      instagram: profile.instagram ?? "",
      contato_email: profile.contato_email ?? "",
      contato_externo: profile.contato_externo ?? "",
    });
    setProfileImageFile(null);
    setProfileImagePreview(null);
    setIsEditing(false);
  };

  const handleDeleteAccount = async () => {
    if (!session) return;
    setIsDeletingAccount(true);

    const callDeleteAccountRpc = async () => {
      const firstTry = await supabase.rpc("delete_own_account");
      if (!firstTry.error) return firstTry;
      if (firstTry.error.code !== "PGRST202") return firstTry;
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return supabase.rpc("delete_own_account");
    };

    const { error } = await callDeleteAccountRpc();

    if (error) {
      setIsDeletingAccount(false);
      toast({
        title: "Falha ao excluir conta",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    clearEphemeralSessionMarker();
    await supabase.auth.signOut({ scope: "local" });
    setIsDeletingAccount(false);
    toast({
      title: "Conta excluida",
      description: "Sua conta e dados foram removidos.",
    });
    navigate("/auth", { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 container px-4 md:px-6 py-12">
        <div className="max-w-3xl mx-auto space-y-6">
          <h1 className="text-3xl font-bold">Perfil da Conta</h1>

          {isLoading ? (
            <div className="flex items-center text-muted-foreground">
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Carregando dados da conta...
            </div>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <UserIcon className="h-5 w-5" />
                    Dados centrais da conta
                  </CardTitle>
                  <CardDescription>Todas as informacoes pessoais ficam centralizadas nesta unica pagina.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="flex items-start gap-4">
                    <img
                      src={profileImagePreview ?? profile?.avatar_image_data_url ?? "/placeholder.svg"}
                      alt="Foto de perfil"
                      className="w-20 h-20 rounded-full object-cover border"
                      onError={(event) => {
                        event.currentTarget.src = "/placeholder.svg";
                      }}
                    />
                    <div className="space-y-2 flex-1">
                      <p className="text-sm text-muted-foreground">Foto de perfil</p>
                      {isEditing ? (
                        <div className="space-y-2">
                          <Input type="file" accept="image/*,.heic,.heif" onChange={handleProfileImageFile} />
                          <div className="flex gap-2">
                            <Button variant="outline" onClick={() => void handleSaveProfileImage()} disabled={!profileImageFile || isSavingProfileImage}>
                              {isSavingProfileImage ? "Salvando..." : "Salvar foto"}
                            </Button>
                            <Button variant="outline" onClick={() => void handleRemoveProfileImage()}>
                              Remover foto
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">Ative edicao para alterar a foto.</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>E-mail</Label>
                    <Input value={session?.user.email ?? ""} readOnly />
                  </div>

                  <div className="space-y-2">
                    <Label>Nome publico</Label>
                    <Input
                      value={form.nome}
                      onChange={(event) => setForm((prev) => ({ ...prev, nome: event.target.value }))}
                      readOnly={!isEditing}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Nome de usuario</Label>
                    <Input
                      value={form.nome_usuario}
                      onChange={(event) => setForm((prev) => ({ ...prev, nome_usuario: normalizeUsername(event.target.value) }))}
                      readOnly={!isEditing}
                    />
                    <p className="text-xs text-muted-foreground">Unico na plataforma.</p>
                  </div>

                  <div>
                    <p className="text-sm text-muted-foreground">Tipo de conta</p>
                    <Badge variant="secondary">{profile?.tipo ?? "cliente"}</Badge>
                  </div>

                  {canBecomeArtisan ? (
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">Quer vender seus produtos?</p>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button className="w-full" disabled={isBecomingArtisan}>
                            {isBecomingArtisan ? "Atualizando..." : "Quero me tornar artesao"}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Ativar perfil de artesao?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Ao confirmar, sua conta passa para artesao e voce pode vender no painel.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction onClick={() => void handleBecomeArtisan()}>Confirmar</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  ) : null}
                  {isArtisan ? (
                    <Button variant="outline" className="w-full" onClick={() => navigate("/vendedor")}>
                      Ir para painel de artesao
                    </Button>
                  ) : null}

                  <div className="space-y-2">
                    <Label>CEP</Label>
                    <Input
                      value={form.cep}
                      onChange={(event) => setForm((prev) => ({ ...prev, cep: event.target.value }))}
                      readOnly={!isEditing}
                    />
                  </div>

                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Cidade</Label>
                      <Input
                        value={form.cidade}
                        onChange={(event) => setForm((prev) => ({ ...prev, cidade: event.target.value }))}
                        readOnly={!isEditing}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Estado (UF)</Label>
                      <Input
                        value={form.estado}
                        onChange={(event) => setForm((prev) => ({ ...prev, estado: event.target.value }))}
                        readOnly={!isEditing}
                      />
                    </div>
                  </div>

                  {isArtisan ? (
                    <div className="border rounded-lg p-4 space-y-3">
                      <p className="font-medium">Contatos do artesao</p>
                      <p className="text-xs text-muted-foreground">Esses campos valem para loja/contato com compradores.</p>
                      <div className="space-y-2">
                        <Label>WhatsApp</Label>
                        <Input
                          value={form.whatsapp}
                          onChange={(event) => setForm((prev) => ({ ...prev, whatsapp: event.target.value }))}
                          readOnly={!isEditing}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Instagram (opcional)</Label>
                        <Input
                          value={form.instagram}
                          onChange={(event) => setForm((prev) => ({ ...prev, instagram: event.target.value }))}
                          readOnly={!isEditing}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>E-mail de contato (opcional)</Label>
                        <Input
                          type="email"
                          value={form.contato_email}
                          onChange={(event) => setForm((prev) => ({ ...prev, contato_email: event.target.value }))}
                          readOnly={!isEditing}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Contato extra</Label>
                        <Input
                          value={form.contato_externo}
                          onChange={(event) => setForm((prev) => ({ ...prev, contato_externo: event.target.value }))}
                          readOnly={!isEditing}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-3 pt-4 border-t">
                    {!isEditing ? (
                      <Button className="w-full" onClick={() => setIsEditing(true)}>
                        Editar perfil completo
                      </Button>
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-2">
                        <Button onClick={() => void handleSaveProfile()} disabled={isSavingProfile}>
                          {isSavingProfile ? "Salvando..." : "Salvar alteracoes"}
                        </Button>
                        <Button variant="outline" onClick={handleCancelEdit}>
                          Cancelar edicao
                        </Button>
                      </div>
                    )}

                    <div className="grid sm:grid-cols-2 gap-2">
                      <Button variant="destructive" onClick={() => void handleSignOut()} disabled={isSigningOut}>
                        {isSigningOut ? "Saindo..." : "Sair da conta"}
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" className="text-destructive border-destructive/30 hover:bg-destructive/10" disabled={isDeletingAccount}>
                            {isDeletingAccount ? (
                              <>
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                Excluindo...
                              </>
                            ) : (
                              <>
                                <Trash2 className="h-4 w-4 mr-2" />
                                Excluir conta
                              </>
                            )}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Excluir conta permanentemente?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Essa acao e irreversivel e remove seus dados, pedidos, produtos e loja vinculados.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction onClick={() => void handleDeleteAccount()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                              Sim, excluir
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Profile;
