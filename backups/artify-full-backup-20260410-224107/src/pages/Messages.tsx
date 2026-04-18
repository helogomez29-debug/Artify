import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Send, Search, MessageSquare } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface StoreRow {
  id: string;
  nome: string;
  artesao_id: string;
  artesao_nome: string;
}

interface PrivateMessageRow {
  id: number;
  store_id: string;
  sender_user_id: string;
  recipient_user_id: string;
  sender_name: string;
  message: string;
  created_at: string;
}

interface SellerConversation {
  key: string;
  store_id: string;
  store_nome: string;
  buyer_id: string;
  buyer_nome: string;
  messages: PrivateMessageRow[];
  last_message: string;
  last_created_at: string;
}

const Messages = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [sessionUserName, setSessionUserName] = useState("");
  const [isSellerMode, setIsSellerMode] = useState(false);
  const [stores, setStores] = useState<StoreRow[]>([]);
  const [messages, setMessages] = useState<PrivateMessageRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [selectedConversationKey, setSelectedConversationKey] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const hasBuyerName = sessionUserName.trim().length >= 2;
  const canSendMessages = Boolean(sessionUserId) && hasBuyerName;

  const loadChat = async () => {
    setIsLoading(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user ?? null;
    const userId = user?.id ?? null;
    setSessionUserId(userId);

    if (!userId) {
      setIsSellerMode(false);
      setStores([]);
      setMessages([]);
      setSessionUserName("");
      setSelectedStoreId(null);
      setSelectedConversationKey(null);
      setIsLoading(false);
      return;
    }

    const { data: meRow } = await supabase.from("users").select("nome, tipo").eq("id", userId).maybeSingle();
    const fallbackName =
      (user.user_metadata?.full_name as string | undefined) ||
      (user.user_metadata?.name as string | undefined) ||
      (user.email?.split("@")[0] ?? "");
    setSessionUserName((meRow?.nome ?? fallbackName ?? "").trim());
    const role = meRow?.tipo?.toLowerCase() ?? "cliente";
    const sellerMode = role === "artesao" || role === "vendedor";
    setIsSellerMode(sellerMode);

    if (sellerMode) {
      const { data: myStores } = await supabase.from("loja").select("id, nome, artesao_id").eq("artesao_id", userId).order("nome");
      const mappedStores: StoreRow[] = (myStores ?? []).map((store) => ({
        ...store,
        artesao_nome: meRow?.nome ?? "Artesao",
      }));
      setStores(mappedStores);

      const myStoreIds = mappedStores.map((store) => store.id);
      if (myStoreIds.length === 0) {
        setMessages([]);
        setSelectedConversationKey(null);
        setIsLoading(false);
        return;
      }

      const { data: messageRows } = await supabase
        .from("private_message")
        .select("id, store_id, sender_user_id, recipient_user_id, sender_name, message, created_at")
        .in("store_id", myStoreIds)
        .order("created_at", { ascending: true });

      setMessages((messageRows ?? []) as PrivateMessageRow[]);
      setIsLoading(false);
      return;
    }

    const [{ data: storeRows }, { data: userRows }] = await Promise.all([
      supabase.from("loja").select("id, nome, artesao_id").order("nome"),
      supabase.from("users").select("id, nome"),
    ]);

    const usersById = new Map((userRows ?? []).map((row) => [row.id, row.nome]));
    const mappedStores: StoreRow[] = (storeRows ?? []).map((store) => ({
      id: store.id,
      nome: store.nome,
      artesao_id: store.artesao_id,
      artesao_nome: usersById.get(store.artesao_id) ?? "Artesao",
    }));
    setStores(mappedStores);

    const { data: messageRows } = await supabase
      .from("private_message")
      .select("id, store_id, sender_user_id, recipient_user_id, sender_name, message, created_at")
      .or(`sender_user_id.eq.${userId},recipient_user_id.eq.${userId}`)
      .order("created_at", { ascending: true });

    setMessages((messageRows ?? []) as PrivateMessageRow[]);
    const fromQuery = searchParams.get("store");
    const initialStore = mappedStores.find((store) => store.id === fromQuery)?.id ?? mappedStores[0]?.id ?? null;
    setSelectedStoreId(initialStore);
    setIsLoading(false);
  };

  useEffect(() => {
    void loadChat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const sellerConversations = useMemo(() => {
    if (!isSellerMode || !sessionUserId) return [];
    const storeNameById = new Map(stores.map((store) => [store.id, store.nome]));
    const map = new Map<string, SellerConversation>();

    for (const msg of messages) {
      const buyerId = msg.sender_user_id === sessionUserId ? msg.recipient_user_id : msg.sender_user_id;
      const key = `${msg.store_id}:${buyerId}`;
      const existing = map.get(key);
      const maybeBuyerName = msg.sender_user_id === buyerId ? msg.sender_name : null;

      if (!existing) {
        map.set(key, {
          key,
          store_id: msg.store_id,
          store_nome: storeNameById.get(msg.store_id) ?? "Loja",
          buyer_id: buyerId,
          buyer_nome: maybeBuyerName ?? "Comprador",
          messages: [msg],
          last_message: msg.message,
          last_created_at: msg.created_at,
        });
      } else {
        existing.messages.push(msg);
        if (maybeBuyerName && maybeBuyerName.trim().length > 0) {
          existing.buyer_nome = maybeBuyerName;
        }
        if (new Date(msg.created_at).getTime() >= new Date(existing.last_created_at).getTime()) {
          existing.last_message = msg.message;
          existing.last_created_at = msg.created_at;
        }
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.last_created_at).getTime() - new Date(a.last_created_at).getTime(),
    );
  }, [isSellerMode, sessionUserId, stores, messages]);

  useEffect(() => {
    if (!isSellerMode) return;
    if (sellerConversations.length === 0) {
      setSelectedConversationKey(null);
      return;
    }
    if (!selectedConversationKey || !sellerConversations.some((conv) => conv.key === selectedConversationKey)) {
      setSelectedConversationKey(sellerConversations[0].key);
    }
  }, [isSellerMode, sellerConversations, selectedConversationKey]);

  const filteredStores = useMemo(() => {
    if (isSellerMode) return [];
    const query = searchQuery.trim().toLowerCase();
    if (!query) return stores;
    return stores.filter((store) => store.nome.toLowerCase().includes(query) || store.artesao_nome.toLowerCase().includes(query));
  }, [isSellerMode, searchQuery, stores]);

  const filteredConversations = useMemo(() => {
    if (!isSellerMode) return [];
    const query = searchQuery.trim().toLowerCase();
    if (!query) return sellerConversations;
    return sellerConversations.filter(
      (conv) => conv.store_nome.toLowerCase().includes(query) || conv.buyer_nome.toLowerCase().includes(query),
    );
  }, [isSellerMode, searchQuery, sellerConversations]);

  const selectedStore = !isSellerMode ? stores.find((store) => store.id === selectedStoreId) ?? null : null;
  const selectedConversation = isSellerMode
    ? sellerConversations.find((conv) => conv.key === selectedConversationKey) ?? null
    : null;

  const selectedMessages = useMemo(() => {
    if (isSellerMode) {
      return selectedConversation?.messages ?? [];
    }
    if (!selectedStoreId) return [];
    return messages.filter((msg) => msg.store_id === selectedStoreId);
  }, [isSellerMode, messages, selectedConversation, selectedStoreId]);

  const handleSendMessage = async () => {
    if (!sessionUserId || !canSendMessages || !newMessage.trim()) return;
    const messageText = newMessage.trim();

    let storeId: string | null = null;
    let recipientId: string | null = null;

    if (isSellerMode) {
      if (!selectedConversation) return;
      storeId = selectedConversation.store_id;
      recipientId = selectedConversation.buyer_id;
    } else {
      if (!selectedStore) return;
      storeId = selectedStore.id;
      recipientId = selectedStore.artesao_id;
    }

    setIsSending(true);
    const { error } = await supabase.from("private_message").insert({
      store_id: storeId,
      sender_user_id: sessionUserId,
      recipient_user_id: recipientId,
      sender_name: sessionUserName.trim(),
      message: messageText,
    });
    setIsSending(false);

    if (error) return;
    setNewMessage("");
    await loadChat();
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-muted/30">
        <section className="container px-4 md:px-6 py-8">
          <h1 className="text-4xl font-bold mb-2">{isSellerMode ? "Inbox da Loja" : "Mensagens por Loja"}</h1>
          <p className="text-sm text-muted-foreground mb-8">
            Chat privado: apenas comprador e artesao da loja conseguem visualizar esta conversa.
          </p>

          <div className="grid lg:grid-cols-3 gap-6 h-[620px]">
            <Card className="lg:col-span-1 flex flex-col">
              <div className="p-4 border-b space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder={isSellerMode ? "Buscar comprador ou loja..." : "Buscar loja ou artesao..."}
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="pl-10"
                  />
                </div>
                {!sessionUserId ? (
                  <p className="text-xs text-destructive">
                    Visitante: leitura liberada, envio bloqueado. <Link to="/auth" className="underline">Entrar para conversar</Link>
                  </p>
                ) : null}
                {sessionUserId && !hasBuyerName ? (
                  <p className="text-xs text-destructive">
                    Defina seu nome de usuario em <Link to="/perfil" className="underline">Minha conta</Link> para enviar mensagens.
                  </p>
                ) : null}
              </div>

              <ScrollArea className="flex-1">
                <div className="p-2">
                  {isLoading ? <p className="text-sm text-muted-foreground p-2">Carregando conversas...</p> : null}

                  {!isLoading && !isSellerMode && filteredStores.length === 0 ? (
                    <p className="text-sm text-muted-foreground p-2">Nenhuma loja encontrada.</p>
                  ) : null}

                  {!isLoading && isSellerMode && filteredConversations.length === 0 ? (
                    <p className="text-sm text-muted-foreground p-2">Nenhuma conversa recebida ainda.</p>
                  ) : null}

                  {!isSellerMode
                    ? filteredStores.map((store) => {
                        const thread = messages.filter((msg) => msg.store_id === store.id);
                        const lastMessage = thread[thread.length - 1];
                        return (
                          <button
                            key={store.id}
                            onClick={() => {
                              setSelectedStoreId(store.id);
                              setSearchParams({ store: store.id });
                            }}
                            className={`w-full p-3 rounded-lg text-left transition-colors hover:bg-muted ${
                              selectedStoreId === store.id ? "bg-muted" : ""
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <Avatar>
                                <AvatarFallback>{store.artesao_nome.charAt(0).toUpperCase()}</AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold truncate">{store.nome}</p>
                                <p className="text-xs text-muted-foreground truncate">Artesao: {store.artesao_nome}</p>
                                <p className="text-xs text-muted-foreground truncate mt-1">
                                  {lastMessage ? lastMessage.message : "Sem mensagens ainda."}
                                </p>
                              </div>
                            </div>
                          </button>
                        );
                      })
                    : filteredConversations.map((conv) => (
                        <button
                          key={conv.key}
                          onClick={() => setSelectedConversationKey(conv.key)}
                          className={`w-full p-3 rounded-lg text-left transition-colors hover:bg-muted ${
                            selectedConversationKey === conv.key ? "bg-muted" : ""
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <Avatar>
                              <AvatarFallback>{conv.buyer_nome.charAt(0).toUpperCase()}</AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <p className="font-semibold truncate">{conv.buyer_nome}</p>
                                <Badge variant="secondary">{conv.messages.length}</Badge>
                              </div>
                              <p className="text-xs text-muted-foreground truncate">Loja: {conv.store_nome}</p>
                              <p className="text-xs text-muted-foreground truncate mt-1">{conv.last_message}</p>
                            </div>
                          </div>
                        </button>
                      ))}
                </div>
              </ScrollArea>
            </Card>

            <Card className="lg:col-span-2 flex flex-col">
              {!selectedStore && !selectedConversation ? (
                <div className="flex-1 flex items-center justify-center text-muted-foreground text-center px-6">
                  <div>
                    <MessageSquare className="h-12 w-12 mx-auto mb-3" />
                    <p>{isSellerMode ? "Selecione um comprador para responder." : "Selecione uma loja para conversar."}</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="p-4 border-b">
                    {isSellerMode ? (
                      <>
                        <p className="font-semibold">{selectedConversation?.buyer_nome}</p>
                        <p className="text-sm text-muted-foreground">Conversa privada na loja {selectedConversation?.store_nome}</p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold">{selectedStore?.nome}</p>
                        <p className="text-sm text-muted-foreground">Conversa privada com {selectedStore?.artesao_nome}</p>
                      </>
                    )}
                  </div>

                  <ScrollArea className="flex-1 p-4">
                    {selectedMessages.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-muted-foreground text-center">
                        <p>Nenhuma mensagem ainda.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {selectedMessages.map((msg) => {
                          const mine = msg.sender_user_id === sessionUserId;
                          return (
                            <div
                              key={msg.id}
                              className={`${mine ? "ml-auto bg-primary text-primary-foreground" : "mr-auto bg-muted"} max-w-[80%] rounded-lg p-3`}
                            >
                              <p className={`text-xs mb-1 ${mine ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{msg.sender_name}</p>
                              <p>{msg.message}</p>
                              <p className={`text-xs mt-1 ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                                {new Date(msg.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </ScrollArea>

                  <div className="p-4 border-t">
                    <div className="flex gap-2">
                      <Input
                        placeholder={
                          !sessionUserId
                            ? "Entre para enviar mensagens"
                            : !hasBuyerName
                              ? "Defina seu nome de usuario no perfil para enviar"
                              : "Digite sua mensagem..."
                        }
                        value={newMessage}
                        onChange={(event) => setNewMessage(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.shiftKey) {
                            event.preventDefault();
                            void handleSendMessage();
                          }
                        }}
                        className="flex-1"
                        disabled={!canSendMessages || isSending}
                      />
                      <Button onClick={() => void handleSendMessage()} disabled={!canSendMessages || isSending || !newMessage.trim()}>
                        <Send className="h-4 w-4 mr-2" />
                        {isSending ? "Enviando..." : "Enviar"}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </Card>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default Messages;
