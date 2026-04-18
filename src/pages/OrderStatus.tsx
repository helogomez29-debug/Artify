import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ClipboardCopy, ExternalLink, Mail, Package, Phone, Truck, CheckCircle2, MapPin } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatCurrencyBRL } from "@/lib/currency";
import { toast } from "@/hooks/use-toast";
import { getBoolValue, getNumberValue, getTextValue, parseOrderItemLineTotal, updatePedidoByIdFlexible } from "@/lib/orderDb";

interface OrderSnapshot {
  id: string;
  subtotal: number;
  shipping: number;
  total: number;
  createdAt: string;
  orderNote: string;
  preferredContact: string;
}

interface ArtisanContactInfo {
  storeId: string;
  storeName: string;
  artisanName: string;
  whatsapp: string | null;
  instagram: string | null;
  contactEmail: string | null;
  extraContact: string | null;
}

interface StageState {
  pedidoConfirmado: boolean;
  pagamentoCombinado: boolean;
  separacaoConcluida: boolean;
  entregaCombinada: boolean;
  entregue: boolean;
}

const ORDER_STORAGE_PREFIX = "artify-order:";

const buildWhatsAppLink = (value: string | null | undefined) => {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 10) return null;
  const normalizedDigits = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${normalizedDigits}`;
};

const buildInstagramLink = (value: string | null | undefined) => {
  if (!value) return null;
  const cleaned = value.trim().replace(/^@+/, "").replace(/\s+/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) return cleaned;
  return `https://instagram.com/${cleaned}`;
};

const formatOrderStatus = (status: string | undefined) => {
  if (!status) return "Pedido registrado";
  const normalized = status.trim().toLowerCase();
  if (normalized === "pedido_registrado") return "Pedido registrado";
  if (normalized === "pagamento_combinado") return "Pagamento combinado";
  if (normalized === "em_preparo") return "Separacao concluida";
  if (normalized === "entrega_combinada") return "Entrega combinada";
  if (normalized === "entregue") return "Entregue";
  if (normalized === "finalizado" || normalized === "concluido" || normalized === "concluida") return "Finalizado";
  return status;
};

const stageFromStatus = (status: string): StageState => {
  const normalized = status.trim().toLowerCase();
  if (normalized === "entregue" || normalized === "finalizado" || normalized === "concluido" || normalized === "concluida") {
    return { pedidoConfirmado: true, pagamentoCombinado: true, separacaoConcluida: true, entregaCombinada: true, entregue: true };
  }
  if (normalized === "entrega_combinada") {
    return { pedidoConfirmado: true, pagamentoCombinado: true, separacaoConcluida: true, entregaCombinada: true, entregue: false };
  }
  if (normalized === "em_preparo") {
    return { pedidoConfirmado: true, pagamentoCombinado: true, separacaoConcluida: true, entregaCombinada: false, entregue: false };
  }
  if (normalized === "pagamento_combinado") {
    return { pedidoConfirmado: true, pagamentoCombinado: true, separacaoConcluida: false, entregaCombinada: false, entregue: false };
  }
  return { pedidoConfirmado: true, pagamentoCombinado: false, separacaoConcluida: false, entregaCombinada: false, entregue: false };
};

const OrderStatus = () => {
  const { orderId } = useParams<{ orderId: string }>();
  const [orderSnapshot, setOrderSnapshot] = useState<OrderSnapshot | null>(null);
  const [statusLabel, setStatusLabel] = useState("Pedido registrado");
  const [stages, setStages] = useState<StageState>({
    pedidoConfirmado: true,
    pagamentoCombinado: false,
    separacaoConcluida: false,
    entregaCombinada: false,
    entregue: false,
  });
  const [isLoadingOrder, setIsLoadingOrder] = useState(true);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isBuyerOwner, setIsBuyerOwner] = useState(false);
  const [isSellerParticipant, setIsSellerParticipant] = useState(false);
  const [contactInfo, setContactInfo] = useState<ArtisanContactInfo | null>(null);
  const [hasResolvedContact, setHasResolvedContact] = useState(false);
  const [sellerFreightInput, setSellerFreightInput] = useState("");
  const [sellerTotalInput, setSellerTotalInput] = useState("");

  const updateOrderRow = async (payload: Record<string, unknown>, fallbackStatus: string) => {
    if (!orderId) return { error: new Error("Pedido sem identificador.") };
    return updatePedidoByIdFlexible(orderId, payload, fallbackStatus);
  };

  const loadOrder = async () => {
    if (!orderId) {
      setIsLoadingOrder(false);
      return;
    }

    setIsLoadingOrder(true);
    setHasResolvedContact(false);
    let localSnapshot: OrderSnapshot | null = null;
    const localRaw = localStorage.getItem(`${ORDER_STORAGE_PREFIX}${orderId}`);
    if (localRaw) {
      try {
        const parsed = JSON.parse(localRaw) as OrderSnapshot;
        localSnapshot = parsed;
        setOrderSnapshot(parsed);
      } catch {
        // ignora snapshot invalido
      }
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setHasResolvedContact(true);
      setIsLoadingOrder(false);
      return;
    }

    const tryFetchById = async (column: "id" | "pedido_id") => {
      return supabase.from("pedido").select("*").eq(column, orderId).maybeSingle();
    };

    let pedidoRes = await tryFetchById("id");
    if (!pedidoRes.data) {
      const fallbackByPedidoId = await tryFetchById("pedido_id");
      if (fallbackByPedidoId.data || (!fallbackByPedidoId.error && !pedidoRes.data)) {
        pedidoRes = fallbackByPedidoId;
      }
    } else if (pedidoRes.error?.code === "42703" || pedidoRes.error?.code === "PGRST204") {
      pedidoRes = await tryFetchById("pedido_id");
    }

    if (!pedidoRes.data) {
      setHasResolvedContact(true);
      setIsLoadingOrder(false);
      return;
    }

    const row = pedidoRes.data;
    const rawStatus = getTextValue(row.status) ?? getTextValue(row.situacao) ?? "pedido_registrado";
    const statusDerived = stageFromStatus(rawStatus);

    const itemQueryCandidates: Array<{ orderColumn: "pedido_id" | "order_id" | "pedido"; select: string }> = [
      { orderColumn: "pedido_id", select: "pedido_id, produto_id" },
      { orderColumn: "pedido_id", select: "pedido_id, product_id" },
      { orderColumn: "order_id", select: "order_id, produto_id" },
      { orderColumn: "order_id", select: "order_id, product_id" },
      { orderColumn: "pedido", select: "pedido, produto_id" },
      { orderColumn: "pedido", select: "pedido, product_id" },
      { orderColumn: "pedido_id", select: "pedido_id, produto_id, quantidade, preco_unitario, subtotal" },
      { orderColumn: "pedido_id", select: "pedido_id, product_id, quantity, unit_price, line_total" },
      { orderColumn: "order_id", select: "order_id, product_id, quantity, unit_price, line_total" },
      { orderColumn: "order_id", select: "order_id, produto_id, quantidade, preco_unitario, subtotal" },
      { orderColumn: "pedido", select: "pedido, produto_id, quantidade, preco_unitario, subtotal" },
      { orderColumn: "pedido", select: "pedido, product_id, quantity, unit_price, line_total" },
    ];

    const allItemRowsByKey = new Map<string, Record<string, unknown>>();
    for (const candidate of itemQueryCandidates) {
      const res = await supabase.from("item_pedido").select(candidate.select).eq(candidate.orderColumn, orderId);
      if (res.error) {
        if (res.error.code === "42703" || res.error.code === "PGRST204") continue;
        continue;
      }
      for (const row of (res.data ?? []) as Record<string, unknown>[]) {
        const key = JSON.stringify(row);
        if (!allItemRowsByKey.has(key)) allItemRowsByKey.set(key, row);
      }
    }
    const orderItemsRows = Array.from(allItemRowsByKey.values());

    const subtotalFromItems = orderItemsRows.reduce((acc, item) => {
      return acc + parseOrderItemLineTotal(item as Record<string, unknown>);
    }, 0);

    const rowSubtotal = getNumberValue(row.subtotal) ?? getNumberValue(row.valor_subtotal);
    const subtotal =
      rowSubtotal !== null && rowSubtotal > 0
        ? rowSubtotal
        : subtotalFromItems > 0
          ? subtotalFromItems
          : localSnapshot?.subtotal ?? 0;
    const shipping = getNumberValue(row.frete) ?? getNumberValue(row.valor_frete) ?? localSnapshot?.shipping ?? 0;
    const rowTotal = getNumberValue(row.total) ?? getNumberValue(row.valor_total);
    const minimumExpectedTotal = subtotal + shipping;
    const total =
      rowTotal !== null && rowTotal > 0
        ? Math.max(rowTotal, minimumExpectedTotal)
        : minimumExpectedTotal > 0
          ? minimumExpectedTotal
          : localSnapshot?.total ?? 0;
    const createdAt = getTextValue(row.created_at) ?? getTextValue(row.data_criacao) ?? new Date().toISOString();

    const snapshot: OrderSnapshot = {
      id: orderId,
      subtotal,
      shipping,
      total,
      createdAt,
      orderNote: getTextValue(row.observacao_pedido) ?? localSnapshot?.orderNote ?? "",
      preferredContact: getTextValue(row.contato_preferido) ?? localSnapshot?.preferredContact ?? "",
    };
    setOrderSnapshot(snapshot);
    localStorage.setItem(`${ORDER_STORAGE_PREFIX}${orderId}`, JSON.stringify(snapshot));

    setStatusLabel(formatOrderStatus(rawStatus));
    setStages({
      pedidoConfirmado: true,
      pagamentoCombinado: getBoolValue(row.pagamento_confirmado) ?? statusDerived.pagamentoCombinado,
      separacaoConcluida: getBoolValue(row.separacao_artesao_confirmada) ?? statusDerived.separacaoConcluida,
      entregaCombinada: getBoolValue(row.entrega_combinada_confirmada) ?? statusDerived.entregaCombinada,
      entregue: getBoolValue(row.produto_recebido_confirmado) ?? statusDerived.entregue,
    });
    const buyerIdFromRow =
      getTextValue(row.comprador_id) ??
      getTextValue(row.cliente_id) ??
      getTextValue(row.usuario_id) ??
      getTextValue(row.buyer_id);
    setIsBuyerOwner(buyerIdFromRow === userId);

    const productIds = orderItemsRows
      .map((item) => {
        if (typeof item.produto_id === "string" || typeof item.produto_id === "number") return String(item.produto_id);
        if (typeof item.product_id === "string" || typeof item.product_id === "number") return String(item.product_id);
        return null;
      })
      .filter((id): id is string => Boolean(id));

    let storeIds: string[] = [];
    if (productIds.length > 0) {
      const productsRes = await supabase.from("produto").select("id, loja_id").in("id", productIds);
      storeIds = (productsRes.data ?? [])
        .map((product) => (typeof product.loja_id === "string" ? product.loja_id : null))
        .filter((id): id is string => Boolean(id));
    }

    if (storeIds.length > 0) {
      const sellerStoreRes = await supabase
        .from("loja")
        .select("id")
        .eq("artesao_id", userId)
        .in("id", storeIds)
        .limit(1)
        .maybeSingle();
      setIsSellerParticipant(Boolean(sellerStoreRes.data));

      const firstStoreRes = await supabase
        .from("loja")
        .select("id, nome, artesao_id")
        .in("id", storeIds)
        .limit(1)
        .maybeSingle();

      if (firstStoreRes.data) {
        const userWithContact = await supabase
          .from("users")
          .select("nome, whatsapp, instagram, contato_email, contato_externo")
          .eq("id", firstStoreRes.data.artesao_id)
          .maybeSingle();

        let artisanName = "Artesao";
        let whatsapp: string | null = null;
        let instagram: string | null = null;
        let contactEmail: string | null = null;
        let extraContact: string | null = null;

        if (!userWithContact.error && userWithContact.data) {
          artisanName = getTextValue(userWithContact.data.nome) ?? "Artesao";
          whatsapp = getTextValue(userWithContact.data.whatsapp);
          instagram = getTextValue(userWithContact.data.instagram);
          contactEmail = getTextValue(userWithContact.data.contato_email);
          extraContact = getTextValue(userWithContact.data.contato_externo);
        } else {
          const legacyUser = await supabase.from("users").select("nome").eq("id", firstStoreRes.data.artesao_id).maybeSingle();
          artisanName = getTextValue(legacyUser.data?.nome) ?? "Artesao";
        }

        setContactInfo({
          storeId: firstStoreRes.data.id,
          storeName: getTextValue(firstStoreRes.data.nome) ?? "Loja",
          artisanName,
          whatsapp,
          instagram,
          contactEmail,
          extraContact,
        });
      } else {
        setContactInfo(null);
      }
    } else {
      setIsSellerParticipant(false);
      setContactInfo(null);
    }

    setHasResolvedContact(true);
    setIsLoadingOrder(false);
  };

  useEffect(() => {
    void loadOrder();
  }, [orderId]);

  useEffect(() => {
    if (!orderSnapshot) return;
    setSellerFreightInput(orderSnapshot.shipping.toFixed(2));
    setSellerTotalInput(orderSnapshot.total.toFixed(2));
  }, [orderSnapshot?.id, orderSnapshot?.shipping, orderSnapshot?.total]);

  const handleSellerConfirmPayment = async () => {
    if (!isSellerParticipant || !orderId) return;
    setIsUpdatingStatus(true);
    const res = await updateOrderRow(
      {
        status: "pagamento_combinado",
        pagamento_confirmado: true,
        pagamento_confirmado_em: new Date().toISOString(),
      },
      "pagamento_combinado",
    );
    setIsUpdatingStatus(false);
    if (res.error) {
      toast({ title: "Falha ao atualizar etapa", description: res.error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Etapa atualizada", description: "Pagamento combinado confirmado pelo artesao." });
    await loadOrder();
  };

  const handleSellerConfirmSeparation = async () => {
    if (!isSellerParticipant || !orderId) return;
    setIsUpdatingStatus(true);
    const res = await updateOrderRow(
      {
        status: "em_preparo",
        separacao_artesao_confirmada: true,
        separacao_artesao_em: new Date().toISOString(),
      },
      "em_preparo",
    );
    setIsUpdatingStatus(false);
    if (res.error) {
      toast({ title: "Falha ao atualizar etapa", description: res.error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Etapa atualizada", description: "Separacao concluida pelo artesao." });
    await loadOrder();
  };

  const handleSellerConfirmDeliveryCombined = async () => {
    if (!isSellerParticipant || !orderId) return;
    setIsUpdatingStatus(true);
    const res = await updateOrderRow(
      {
        status: "entrega_combinada",
        entrega_combinada_confirmada: true,
        entrega_combinada_em: new Date().toISOString(),
      },
      "entrega_combinada",
    );
    setIsUpdatingStatus(false);
    if (res.error) {
      toast({ title: "Falha ao atualizar etapa", description: res.error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Etapa atualizada", description: "Entrega combinada marcada pelo artesao." });
    await loadOrder();
  };

  const handleBuyerConfirmDelivered = async () => {
    if (!isBuyerOwner || !orderId) return;
    setIsUpdatingStatus(true);
    const res = await updateOrderRow(
      {
        status: "finalizado",
        situacao: "finalizado",
        pagamento_confirmado: true,
        separacao_artesao_confirmada: true,
        entrega_combinada_confirmada: true,
        produto_recebido_confirmado: true,
        produto_recebido_em: new Date().toISOString(),
      },
      "finalizado",
    );
    setIsUpdatingStatus(false);
    if (res.error) {
      toast({ title: "Falha ao atualizar etapa", description: res.error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Pedido finalizado", description: "Pedido encerrado automaticamente apos a confirmacao de entrega." });
    await loadOrder();
  };

  const parseMoneyInput = (value: string) => {
    const normalized = value.replace(",", ".").trim();
    if (!normalized) return NaN;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : NaN;
  };

  const handleSellerSaveNegotiatedValues = async () => {
    if (!isSellerParticipant || !orderId || !orderSnapshot) return;
    const freightValue = parseMoneyInput(sellerFreightInput);
    const totalValue = parseMoneyInput(sellerTotalInput);

    if (Number.isNaN(freightValue) || Number.isNaN(totalValue) || freightValue < 0 || totalValue < 0) {
      toast({
        title: "Valores invalidos",
        description: "Informe frete e total com numeros validos (ex: 45.90).",
        variant: "destructive",
      });
      return;
    }

    if (totalValue < orderSnapshot.subtotal + freightValue) {
      toast({
        title: "Total inconsistente",
        description: "O total final nao pode ser menor que subtotal + frete.",
        variant: "destructive",
      });
      return;
    }

    setIsUpdatingStatus(true);
    const updatePayloads: Record<string, unknown>[] = [
      {
        frete: freightValue,
        total: totalValue,
        valor_frete: freightValue,
        valor_total: totalValue,
      },
      { frete: freightValue, total: totalValue },
      { valor_frete: freightValue, valor_total: totalValue },
      { total: totalValue },
      { valor_total: totalValue },
    ];

    let updateError: { message?: string } | null = null;
    for (const payload of updatePayloads) {
      const res = await updatePedidoByIdFlexible(orderId, payload, statusLabel);
      if (!res.error) {
        updateError = null;
        break;
      }
      updateError = res.error;
    }
    setIsUpdatingStatus(false);

    if (updateError) {
      toast({
        title: "Falha ao salvar valores",
        description: updateError.message ?? "Nao foi possivel atualizar frete/total.",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Valores atualizados",
      description: "Frete e total final foram registrados no pedido.",
    });
    await loadOrder();
  };

  const sharedLink = useMemo(() => {
    if (typeof window === "undefined" || !orderId) return "";
    return `${window.location.origin}/pedido/${orderId}`;
  }, [orderId]);

  const copySharedLink = async () => {
    if (!sharedLink) return;
    try {
      await navigator.clipboard.writeText(sharedLink);
      toast({ title: "Link copiado", description: "Compartilhe com o artesao para atualizar o pedido." });
    } catch {
      toast({ title: "Falha ao copiar link", description: "Copie manualmente o link.", variant: "destructive" });
    }
  };

  const timeline = [
    { label: "Pedido confirmado", done: stages.pedidoConfirmado, icon: CheckCircle2 },
    { label: "Pagamento combinado", done: stages.pagamentoCombinado, icon: CheckCircle2 },
    { label: "Separacao pelo artesao", done: stages.separacaoConcluida, icon: Package },
    { label: "Entrega combinada", done: stages.entregaCombinada, icon: Truck },
    { label: "Entregue", done: stages.entregue, icon: MapPin },
  ];

  const whatsappLink = buildWhatsAppLink(contactInfo?.whatsapp);
  const instagramLink = buildInstagramLink(contactInfo?.instagram);
  const hasAnyContact = Boolean(contactInfo?.whatsapp || contactInfo?.instagram || contactInfo?.contactEmail || contactInfo?.extraContact);

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-muted/30">
        <section className="container px-4 md:px-6 py-12">
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="text-center">
              <h1 className="text-4xl font-bold mb-2">Pedido #{orderId}</h1>
              <p className="text-muted-foreground">Pagina compartilhada de acompanhamento</p>
            </div>

            <Card className="p-6">
              <h2 className="text-xl font-bold mb-3">Link Compartilhavel</h2>
              <p className="text-sm text-muted-foreground mb-3">
                Comprador e artesao usam o mesmo link para atualizar as etapas.
              </p>
              <div className="flex gap-2">
                <Input value={sharedLink} readOnly />
                <Button onClick={() => void copySharedLink()} className="gap-2" variant="outline">
                  <ClipboardCopy className="h-4 w-4" />
                  Copiar
                </Button>
              </div>
            </Card>

            <Card className="p-6">
              <h2 className="text-2xl font-bold mb-6">Status do Pedido</h2>
              <div className="space-y-6">
                {timeline.map((step) => {
                  const Icon = step.icon;
                  return (
                    <div key={step.label} className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center ${step.done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <p className={`font-semibold ${step.done ? "text-foreground" : "text-muted-foreground"}`}>{step.label}</p>
                      </div>
                      <Badge variant={step.done ? "default" : "secondary"}>{step.done ? "Concluido" : "Pendente"}</Badge>
                    </div>
                  );
                })}
              </div>

              <Separator className="my-6" />

              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Status geral: {statusLabel}</p>
                {isLoadingOrder ? <p className="text-sm text-muted-foreground">Carregando status...</p> : null}
              </div>

              <div className="flex flex-wrap gap-2 mt-4">
                {isSellerParticipant ? (
                  <>
                    <Button
                      size="sm"
                      onClick={() => void handleSellerConfirmPayment()}
                      disabled={isUpdatingStatus || stages.pagamentoCombinado}
                    >
                      Confirmar pagamento combinado
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleSellerConfirmSeparation()}
                      disabled={isUpdatingStatus || !stages.pagamentoCombinado || stages.separacaoConcluida}
                    >
                      Confirmar separacao
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleSellerConfirmDeliveryCombined()}
                      disabled={isUpdatingStatus || !stages.separacaoConcluida || stages.entregaCombinada}
                    >
                      Confirmar entrega combinada
                    </Button>
                  </>
                ) : null}
                {isBuyerOwner ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleBuyerConfirmDelivered()}
                    disabled={isUpdatingStatus || !stages.entregaCombinada || stages.entregue}
                  >
                    Confirmar recebido (entregue)
                  </Button>
                ) : null}
                {!isBuyerOwner && !isSellerParticipant ? (
                  <p className="text-sm text-muted-foreground">Esta conta nao participa deste pedido.</p>
                ) : null}
              </div>
            </Card>

            {isSellerParticipant ? (
              <Card className="p-6">
                <h2 className="text-xl font-bold mb-4">Ajuste da Venda (Artesao)</h2>
                <p className="text-sm text-muted-foreground mb-4">
                  Registre os valores combinados fora da plataforma para manter o pedido atualizado.
                </p>
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="seller-freight">Frete combinado (R$)</Label>
                    <Input
                      id="seller-freight"
                      inputMode="decimal"
                      value={sellerFreightInput}
                      onChange={(event) => {
                        const freightInput = event.target.value;
                        const normalized = freightInput.replace(",", ".").trim();
                        const parsedFreight = normalized ? Number(normalized) : NaN;
                        setSellerFreightInput(freightInput);
                        if (Number.isFinite(parsedFreight) && orderSnapshot) {
                          setSellerTotalInput((orderSnapshot.subtotal + Math.max(parsedFreight, 0)).toFixed(2));
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="seller-total">Total final da venda (R$)</Label>
                    <Input
                      id="seller-total"
                      inputMode="decimal"
                      value={sellerTotalInput}
                      onChange={(event) => setSellerTotalInput(event.target.value)}
                    />
                  </div>
                </div>
                <div className="mt-4">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleSellerSaveNegotiatedValues()}
                    disabled={isUpdatingStatus}
                  >
                    Salvar valores combinados
                  </Button>
                </div>
              </Card>
            ) : null}

            <Card className="p-6">
              <h2 className="text-xl font-bold mb-4">Resumo Registrado</h2>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-medium">{formatCurrencyBRL(orderSnapshot?.subtotal ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Frete</span>
                  <span className="font-medium">{formatCurrencyBRL(orderSnapshot?.shipping ?? 0)}</span>
                </div>
                <Separator />
                <div className="flex justify-between text-lg font-bold">
                  <span>Total</span>
                  <span className="text-primary">{formatCurrencyBRL(orderSnapshot?.total ?? 0)}</span>
                </div>
                <Separator />
                <div>
                  <p className="text-muted-foreground mb-1">Observacao do pedido</p>
                  <p className="font-medium">{orderSnapshot?.orderNote || "Nao informada"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground mb-1">Contato preferido do comprador</p>
                  <p className="font-medium">{orderSnapshot?.preferredContact || "Nao informado"}</p>
                </div>
              </div>
            </Card>

            <Card className="p-6">
              <h2 className="text-xl font-bold mb-4">Contato do Artesao</h2>
              {!hasResolvedContact || isLoadingOrder ? (
                <p className="text-sm text-muted-foreground">Carregando contato da loja vinculada...</p>
              ) : !contactInfo ? (
                <p className="text-sm text-muted-foreground">Nao foi possivel identificar a loja vinculada a este pedido.</p>
              ) : hasAnyContact ? (
                <div className="space-y-3">
                  <p className="text-sm">
                    Loja: <span className="font-medium">{contactInfo.storeName}</span> | Artesao:{" "}
                    <span className="font-medium">{contactInfo.artisanName}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {whatsappLink ? (
                      <Button asChild size="sm">
                        <a href={whatsappLink} target="_blank" rel="noreferrer">
                          <Phone className="h-4 w-4 mr-2" />
                          WhatsApp
                        </a>
                      </Button>
                    ) : null}
                    {instagramLink ? (
                      <Button asChild size="sm" variant="outline">
                        <a href={instagramLink} target="_blank" rel="noreferrer">
                          <ExternalLink className="h-4 w-4 mr-2" />
                          Instagram
                        </a>
                      </Button>
                    ) : null}
                    {contactInfo.contactEmail ? (
                      <Button asChild size="sm" variant="outline">
                        <a href={`mailto:${contactInfo.contactEmail}`}>
                          <Mail className="h-4 w-4 mr-2" />
                          E-mail
                        </a>
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Este artesao ainda nao publicou contato externo.</p>
              )}
            </Card>

            <div className="flex gap-4">
              <Link to="/cliente?tab=pedidos" className="flex-1">
                <Button variant="outline" className="w-full">
                  Voltar aos pedidos
                </Button>
              </Link>
              <Link to={contactInfo ? `/loja/${contactInfo.storeId}` : "/artesaos"} className="flex-1">
                <Button className="w-full">Abrir loja</Button>
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default OrderStatus;
