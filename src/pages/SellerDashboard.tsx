import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Package, Plus, BarChart3, Phone, Store, Trash2, Image as ImageIcon, Pencil, ClipboardList, Truck, CheckCircle2 } from "lucide-react";
import {
  useCreateDatabaseProduct,
  useDatabaseProducts,
  useDatabaseStores,
  useDeleteDatabaseProduct,
  useUpdateDatabaseProduct,
} from "@/hooks/useDatabaseProducts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { clearEphemeralSessionMarker } from "@/lib/authSession";
import { formatCurrencyBRL } from "@/lib/currency";
import {
  getBoolValue,
  getNumberValue,
  getTextValue,
  parseOrderItemLineTotal,
  updatePedidoByIdFlexible,
} from "@/lib/orderDb";
import {
  isMissingImageColumnError,
  removeStoreBackground,
  uploadProductImage,
  uploadStoreBackground,
} from "@/lib/storeMedia";

interface ProductReviewRow {
  product_id: string;
  rating: number;
}

interface SellerOrder {
  id: string;
  buyerId: string | null;
  buyerName: string;
  subtotal: number;
  shipping: number;
  total: number;
  status: string;
  createdAt: string;
  paymentConfirmed: boolean;
  separationConfirmed: boolean;
  deliveryCombinedConfirmed: boolean;
  deliveredConfirmed: boolean;
}

const SellerDashboard = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("produtos");
  const [form, setForm] = useState({
    nome: "",
    descricao: "",
    categoria: "Artesanal",
    preco: "",
    estoque: "1",
    lojaId: "",
  });
  const [storeName, setStoreName] = useState("");
  const [isCreatingStore, setIsCreatingStore] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [productImagePreview, setProductImagePreview] = useState<string | null>(null);
  const [productImageFile, setProductImageFile] = useState<File | null>(null);
  const [selectedStoreForBackground, setSelectedStoreForBackground] = useState("");
  const [storeBackgroundPreview, setStoreBackgroundPreview] = useState<string | null>(null);
  const [storeBackgroundFile, setStoreBackgroundFile] = useState<File | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isLoadingAccount, setIsLoadingAccount] = useState(true);
  const [reviewSummaryByProduct, setReviewSummaryByProduct] = useState<Record<string, { average: number; count: number }>>({});
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [supportsContactColumns, setSupportsContactColumns] = useState(true);
  const [isSavingContact, setIsSavingContact] = useState(false);
  const [contactForm, setContactForm] = useState({
    whatsapp: "",
    instagram: "",
    contactEmail: "",
    extraContact: "",
  });
  const [sellerOrders, setSellerOrders] = useState<SellerOrder[]>([]);
  const [isLoadingSellerOrders, setIsLoadingSellerOrders] = useState(false);
  const [isUpdatingSellerOrder, setIsUpdatingSellerOrder] = useState<string | null>(null);
  const [orderValueEdits, setOrderValueEdits] = useState<Record<string, { shipping: string; total: string }>>({});

  const isImageFile = (file: File) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|svg|heic|heif|avif)$/i.test(file.name);

  const {
    data: products = [],
    isLoading: loadingProducts,
    error: productsError,
    refetch: refetchProducts,
  } = useDatabaseProducts();
  const { data: stores = [], isLoading: loadingStores, refetch: refetchStores } = useDatabaseStores();
  const createProduct = useCreateDatabaseProduct();
  const deleteProduct = useDeleteDatabaseProduct();
  const updateProduct = useUpdateDatabaseProduct();

  useEffect(() => {
    let active = true;

    const loadAccount = async () => {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;

      if (sessionError || !sessionData.session) {
        navigate("/auth", { replace: true });
        return;
      }

      setSession(sessionData.session);

      let userResponse = await supabase
        .from("users")
        .select("tipo, whatsapp, instagram, contato_email, contato_externo")
        .eq("id", sessionData.session.user.id)
        .maybeSingle();
      if (userResponse.error?.code === "42703" || userResponse.error?.code === "PGRST204") {
        setSupportsContactColumns(false);
        userResponse = await supabase.from("users").select("tipo").eq("id", sessionData.session.user.id).maybeSingle();
      } else {
        setSupportsContactColumns(true);
      }
      const userRow = userResponse.data;
      const userError = userResponse.error;

      if (!active) return;

      if (userError) {
        toast({
          title: "Falha ao carregar perfil",
          description: userError.message,
          variant: "destructive",
        });
      } else {
        setUserRole(userRow?.tipo ?? "cliente");
        setContactForm({
          whatsapp: typeof userRow?.whatsapp === "string" ? userRow.whatsapp : "",
          instagram: typeof userRow?.instagram === "string" ? userRow.instagram : "",
          contactEmail: typeof userRow?.contato_email === "string" ? userRow.contato_email : "",
          extraContact: typeof userRow?.contato_externo === "string" ? userRow.contato_externo : "",
        });
      }

      setIsLoadingAccount(false);
    };

    void loadAccount();

    return () => {
      active = false;
    };
  }, [navigate]);

  const myStores = useMemo(() => {
    if (!session) return [];
    return stores.filter((store) => store.artesao_id === session.user.id);
  }, [stores, session]);

  const myStoreIds = useMemo(() => new Set(myStores.map((store) => store.id)), [myStores]);

  const myProducts = useMemo(() => {
    return products.filter((product) => myStoreIds.has(product.loja_id));
  }, [products, myStoreIds]);

  const myCategories = useMemo(() => {
    const unique = new Set(
      myProducts
        .map((product) => product.category?.trim())
        .filter((category): category is string => Boolean(category && category.length > 0)),
    );
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [myProducts]);

  const storesByName = useMemo(() => {
    return new Map(myStores.map((store) => [store.id, store.nome]));
  }, [myStores]);

  useEffect(() => {
    if (myStores.length === 0) {
      setSelectedStoreForBackground("");
      return;
    }

    if (!selectedStoreForBackground || !myStores.some((store) => store.id === selectedStoreForBackground)) {
      setSelectedStoreForBackground(myStores[0].id);
    }

    setForm((prev) => ({ ...prev, lojaId: prev.lojaId || myStores[0].id }));
  }, [myStores, selectedStoreForBackground]);

  useEffect(() => {
    const loadReviewSummary = async () => {
      if (myProducts.length === 0) {
        setReviewSummaryByProduct({});
        return;
      }

      const productIds = myProducts.map((product) => product.id);
      const { data } = await supabase
        .from("product_review")
        .select("product_id, rating")
        .in("product_id", productIds);

      const summary: Record<string, { average: number; count: number }> = {};
      for (const row of (data ?? []) as ProductReviewRow[]) {
        const existing = summary[row.product_id] ?? { average: 0, count: 0 };
        const total = existing.average * existing.count + Number(row.rating);
        const nextCount = existing.count + 1;
        summary[row.product_id] = {
          average: total / nextCount,
          count: nextCount,
        };
      }

      setReviewSummaryByProduct(summary);
    };

    void loadReviewSummary();
  }, [myProducts]);

  useEffect(() => {
    if (!session) return;
    void loadSellerOrders();
  }, [session, myProducts]);

  const canUseSellerArea = userRole ? ["artesao", "vendedor"].includes(userRole.toLowerCase()) : false;
  const hasStore = myStores.length > 0;
  const getErrorMessage = (error: unknown, fallback: string) => {
    if (error && typeof error === "object" && "message" in error) {
      const message = (error as { message?: unknown }).message;
      if (typeof message === "string" && message.trim().length > 0) return message;
    }
    return fallback;
  };
  const normalizeInstagram = (value: string) => {
    const cleaned = value.trim();
    if (!cleaned) return null;
    if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) return cleaned;
    return cleaned.replace(/^@+/, "");
  };
  const stageFromStatus = (status: string) => {
    const normalized = status.trim().toLowerCase();
    if (normalized === "entregue") {
      return { paymentConfirmed: true, separationConfirmed: true, deliveryCombinedConfirmed: true, deliveredConfirmed: true };
    }
    if (normalized === "entrega_combinada") {
      return { paymentConfirmed: true, separationConfirmed: true, deliveryCombinedConfirmed: true, deliveredConfirmed: false };
    }
    if (normalized === "em_preparo") {
      return { paymentConfirmed: true, separationConfirmed: true, deliveryCombinedConfirmed: false, deliveredConfirmed: false };
    }
    if (normalized === "pagamento_combinado") {
      return { paymentConfirmed: true, separationConfirmed: false, deliveryCombinedConfirmed: false, deliveredConfirmed: false };
    }
    return { paymentConfirmed: false, separationConfirmed: false, deliveryCombinedConfirmed: false, deliveredConfirmed: false };
  };
  const formatOrderStatusLabel = (status: string) => {
    const normalized = status.trim().toLowerCase();
    if (normalized === "pedido_registrado") return "Pedido registrado";
    if (normalized === "pagamento_combinado") return "Pagamento combinado";
    if (normalized === "em_preparo") return "Separacao concluida";
    if (normalized === "entrega_combinada") return "Entrega combinada";
    if (normalized === "entregue") return "Entregue";
    return status;
  };
  const formatOrderCreatedAt = (createdAt: string) => {
    const parsed = new Date(createdAt);
    if (Number.isNaN(parsed.getTime())) return "Data nao informada";
    return parsed.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };
  const formatOrderShortRef = (orderId: string) => orderId.replace(/-/g, "").slice(0, 8).toUpperCase();
  const formatOrderDisplayName = (order: SellerOrder) => {
    const buyer = order.buyerName?.trim() || "Comprador";
    return `Pedido ${formatOrderCreatedAt(order.createdAt)} - ${buyer}`;
  };
  const parseMoneyInput = (value: string) => {
    const normalized = value.replace(",", ".").trim();
    if (!normalized) return NaN;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : NaN;
  };
  const isOrderFinished = (status: string, deliveredConfirmed: boolean) => {
    if (deliveredConfirmed) return true;
    const normalized = status.trim().toLowerCase();
    return normalized === "entregue" || normalized === "finalizado";
  };

  const updateOrderRow = async (orderId: string, payload: Record<string, unknown>, fallbackStatus: string) => {
    return updatePedidoByIdFlexible(orderId, payload, fallbackStatus);
  };

  const loadSellerOrders = async () => {
    if (!session || myProducts.length === 0) {
      setSellerOrders([]);
      setOrderValueEdits({});
      return;
    }

    try {
      setIsLoadingSellerOrders(true);
      const productIds = myProducts.map((product) => product.id);

      const itemQueryCandidates: Array<{ productColumn: "produto_id" | "product_id"; orderColumn: "pedido_id" | "order_id" | "pedido"; select: string }> = [
        {
          productColumn: "produto_id",
          orderColumn: "pedido_id",
          select: "pedido_id, produto_id",
        },
        {
          productColumn: "product_id",
          orderColumn: "pedido_id",
          select: "pedido_id, product_id",
        },
        {
          productColumn: "product_id",
          orderColumn: "order_id",
          select: "order_id, product_id",
        },
        {
          productColumn: "produto_id",
          orderColumn: "order_id",
          select: "order_id, produto_id",
        },
        {
          productColumn: "produto_id",
          orderColumn: "pedido",
          select: "pedido, produto_id",
        },
        {
          productColumn: "product_id",
          orderColumn: "pedido",
          select: "pedido, product_id",
        },
        {
          productColumn: "produto_id",
          orderColumn: "pedido_id",
          select: "pedido_id, produto_id, quantidade, preco_unitario, subtotal",
        },
        {
          productColumn: "product_id",
          orderColumn: "pedido_id",
          select: "pedido_id, product_id, quantity, unit_price, line_total",
        },
        {
          productColumn: "product_id",
          orderColumn: "order_id",
          select: "order_id, product_id, quantity, unit_price, line_total",
        },
        {
          productColumn: "produto_id",
          orderColumn: "order_id",
          select: "order_id, produto_id, quantidade, preco_unitario, subtotal",
        },
        {
          productColumn: "produto_id",
          orderColumn: "pedido",
          select: "pedido, produto_id, quantidade, preco_unitario, subtotal",
        },
        {
          productColumn: "product_id",
          orderColumn: "pedido",
          select: "pedido, product_id, quantity, unit_price, line_total",
        },
      ];

      const itemRowsByKey = new Map<string, Record<string, unknown>>();
      for (const candidate of itemQueryCandidates) {
        const itemsRes = await supabase.from("item_pedido").select(candidate.select).in(candidate.productColumn, productIds);
        if (!itemsRes.error) {
          const rows = (itemsRes.data ?? []) as Record<string, unknown>[];
          for (const row of rows) {
            const orderId =
              (typeof row.pedido_id === "string" || typeof row.pedido_id === "number" ? String(row.pedido_id) : null) ??
              (typeof row.order_id === "string" || typeof row.order_id === "number" ? String(row.order_id) : null) ??
              (typeof row.pedido === "string" || typeof row.pedido === "number" ? String(row.pedido) : null) ??
              "";
            const productId =
              (typeof row.produto_id === "string" || typeof row.produto_id === "number" ? String(row.produto_id) : null) ??
              (typeof row.product_id === "string" || typeof row.product_id === "number" ? String(row.product_id) : null) ??
              "";
            const key = `${orderId}:${productId}:${JSON.stringify(row)}`;
            itemRowsByKey.set(key, row);
          }
          continue;
        }
        if (itemsRes.error.code !== "42703" && itemsRes.error.code !== "PGRST204") {
          toast({
            title: "Falha ao carregar pedidos",
            description: itemsRes.error.message,
            variant: "destructive",
          });
          setSellerOrders([]);
          setOrderValueEdits({});
          return;
        }
      }
      const itemRows = Array.from(itemRowsByKey.values());

      const orderIds = Array.from(
        new Set(
          itemRows
            .map((item) => {
              const orderId =
                (typeof item.pedido_id === "string" || typeof item.pedido_id === "number" ? String(item.pedido_id) : null) ??
                (typeof item.order_id === "string" || typeof item.order_id === "number" ? String(item.order_id) : null) ??
                (typeof item.pedido === "string" || typeof item.pedido === "number" ? String(item.pedido) : null);
              return orderId ?? "";
            })
            .filter((value) => value.length > 0),
        ),
      );

      if (orderIds.length === 0) {
        setSellerOrders([]);
        setOrderValueEdits({});
        return;
      }

      const pedidoRowsByKey = new Map<string, Record<string, unknown>>();
      const readErrors: Array<{ message?: string; code?: string }> = [];
      const readById = await supabase.from("pedido").select("*").in("id", orderIds);
      if (readById.error) {
        readErrors.push(readById.error);
      } else {
        for (const row of (readById.data ?? []) as Record<string, unknown>[]) {
          const key =
            (typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : "") ||
            (typeof row.pedido_id === "string" || typeof row.pedido_id === "number" ? String(row.pedido_id) : "");
          if (key) pedidoRowsByKey.set(key, row);
        }
      }

      const readByLegacyId = await supabase.from("pedido").select("*").in("pedido_id", orderIds);
      if (readByLegacyId.error) {
        readErrors.push(readByLegacyId.error);
      } else {
        for (const row of (readByLegacyId.data ?? []) as Record<string, unknown>[]) {
          const key =
            (typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : "") ||
            (typeof row.pedido_id === "string" || typeof row.pedido_id === "number" ? String(row.pedido_id) : "");
          if (key) pedidoRowsByKey.set(key, row);
        }
      }

      const hasNonMissingError = readErrors.some((error) => error.code !== "42703" && error.code !== "PGRST204");
      if (hasNonMissingError && pedidoRowsByKey.size === 0) {
        const firstError = readErrors.find((error) => error.code !== "42703" && error.code !== "PGRST204");
        toast({
          title: "Falha ao carregar pedidos",
          description: firstError?.message ?? "Nao foi possivel buscar pedidos da loja.",
          variant: "destructive",
        });
        setSellerOrders([]);
        setOrderValueEdits({});
        return;
      }
      const pedidoRows = Array.from(pedidoRowsByKey.values());
      if (pedidoRows.length === 0) {
        setSellerOrders([]);
        setOrderValueEdits({});
        return;
      }

      const buyerIds = Array.from(
        new Set(
          pedidoRows
            .map((row) => getTextValue(row.comprador_id) ?? getTextValue(row.cliente_id) ?? getTextValue(row.usuario_id) ?? getTextValue(row.buyer_id))
            .filter((value): value is string => Boolean(value)),
        ),
      );
      const usersRes = buyerIds.length > 0 ? await supabase.from("users").select("id, nome").in("id", buyerIds) : { data: [] };
      const buyersById = new Map((usersRes.data ?? []).map((user) => [user.id, user.nome]));

      const subtotalByOrderId = new Map<string, number>();
      for (const item of itemRows) {
        const itemOrderId =
          (typeof item.pedido_id === "string" || typeof item.pedido_id === "number" ? String(item.pedido_id) : null) ??
          (typeof item.order_id === "string" || typeof item.order_id === "number" ? String(item.order_id) : null) ??
          (typeof item.pedido === "string" || typeof item.pedido === "number" ? String(item.pedido) : null) ??
          "";
        if (!itemOrderId) continue;
        subtotalByOrderId.set(itemOrderId, (subtotalByOrderId.get(itemOrderId) ?? 0) + parseOrderItemLineTotal(item));
      }

      const mappedOrders: SellerOrder[] = pedidoRows.map((row) => {
        const primaryOrderId = typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : "";
        const legacyOrderId = typeof row.pedido_id === "string" || typeof row.pedido_id === "number" ? String(row.pedido_id) : "";
        const orderId = primaryOrderId || legacyOrderId;
        const statusValue = getTextValue(row.status) ?? getTextValue(row.situacao) ?? "pedido_registrado";
        const stage = stageFromStatus(statusValue);
        const subtotalFromItems = subtotalByOrderId.get(primaryOrderId) ?? subtotalByOrderId.get(legacyOrderId) ?? 0;
        const rowSubtotal = getNumberValue(row.subtotal) ?? getNumberValue(row.valor_subtotal);
        const subtotal = rowSubtotal !== null && rowSubtotal > 0 ? rowSubtotal : subtotalFromItems;
        const shipping = getNumberValue(row.frete) ?? getNumberValue(row.valor_frete) ?? 0;
        const rowTotal = getNumberValue(row.total) ?? getNumberValue(row.valor_total);
        const minimumExpectedTotal = subtotal + shipping;
        const total = rowTotal !== null && rowTotal > 0 ? Math.max(rowTotal, minimumExpectedTotal) : minimumExpectedTotal;
        const buyerId = getTextValue(row.comprador_id) ?? getTextValue(row.cliente_id) ?? getTextValue(row.usuario_id) ?? getTextValue(row.buyer_id);

        return {
          id: orderId,
          buyerId,
          buyerName: buyerId ? buyersById.get(buyerId) ?? "Comprador" : "Comprador",
          subtotal,
          shipping,
          total,
          status: statusValue,
          createdAt: getTextValue(row.created_at) ?? getTextValue(row.data_criacao) ?? new Date().toISOString(),
          paymentConfirmed: getBoolValue(row.pagamento_confirmado) ?? stage.paymentConfirmed,
          separationConfirmed: getBoolValue(row.separacao_artesao_confirmada) ?? stage.separationConfirmed,
          deliveryCombinedConfirmed: getBoolValue(row.entrega_combinada_confirmada) ?? stage.deliveryCombinedConfirmed,
          deliveredConfirmed: getBoolValue(row.produto_recebido_confirmado) ?? stage.deliveredConfirmed,
        };
      });

      const activeOrders = mappedOrders.filter((order) => !isOrderFinished(order.status, order.deliveredConfirmed));
      activeOrders.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setSellerOrders(activeOrders);
      const nextEdits: Record<string, { shipping: string; total: string }> = {};
      for (const order of activeOrders) {
        nextEdits[order.id] = { shipping: order.shipping.toFixed(2), total: order.total.toFixed(2) };
      }
      setOrderValueEdits(nextEdits);
    } finally {
      setIsLoadingSellerOrders(false);
    }
  };

  const handleSaveContact = async () => {
    if (!session) return;
    if (!supportsContactColumns) {
      toast({
        title: "Campos de contato indisponiveis",
        description: "Atualize o Supabase rodando o arquivo supabase_google_auth.sql e tente novamente.",
        variant: "destructive",
      });
      return;
    }

    setIsSavingContact(true);
    const { error } = await supabase
      .from("users")
      .update({
        whatsapp: contactForm.whatsapp.trim() || null,
        instagram: normalizeInstagram(contactForm.instagram),
        contato_email: contactForm.contactEmail.trim() || null,
        contato_externo: contactForm.extraContact.trim() || null,
      })
      .eq("id", session.user.id);
    setIsSavingContact(false);

    if (error) {
      toast({
        title: "Falha ao salvar contatos",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Contatos publicados",
      description: "Seus compradores ja podem usar esses canais no pedido e na pagina da loja.",
    });
  };

  const handleCreateStore = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!session) return;
    if (hasStore) {
      toast({
        title: "Loja ja criada",
        description: "Cada artesao pode ter somente uma loja.",
      });
      return;
    }

    if (!storeName.trim()) {
      toast({
        title: "Nome da loja obrigatorio",
        description: "Informe um nome para criar sua loja.",
        variant: "destructive",
      });
      return;
    }

    setIsCreatingStore(true);
    const { data, error } = await supabase
      .from("loja")
      .insert({
        nome: storeName.trim(),
        artesao_id: session.user.id,
      })
      .select("id")
      .single();
    setIsCreatingStore(false);

    if (error) {
      toast({
        title: "Falha ao criar loja",
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    await refetchStores();
    setStoreName("");
    setActiveTab("novo");
    setForm((prev) => ({ ...prev, lojaId: data.id }));
    toast({
      title: "Loja criada",
      description: "Sua loja foi criada com sucesso. Agora voce pode cadastrar produtos.",
    });
  };

  const handleOpenStoreTab = () => {
    setActiveTab("loja");
  };

  const handleOpenNewProductTab = () => {
    if (!hasStore) {
      toast({
        title: "Crie sua loja primeiro",
        description: "Antes de publicar produtos, crie sua unica loja na aba Loja.",
        variant: "destructive",
      });
      setActiveTab("loja");
      return;
    }

    setActiveTab("novo");
  };

  const handleCreateProduct = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!hasStore) {
      toast({
        title: "Sem loja cadastrada",
        description: "Crie sua loja antes de adicionar produtos.",
        variant: "destructive",
      });
      setActiveTab("loja");
      return;
    }

    const price = Number(form.preco);
    const stock = Number(form.estoque);
    if (
      !form.nome.trim() ||
      !form.descricao.trim() ||
      !form.lojaId ||
      Number.isNaN(price) ||
      price <= 0 ||
      Number.isNaN(stock) ||
      stock < 0
    ) {
      toast({
        title: "Dados invalidos",
        description: "Preencha nome, descricao, setor/categoria, loja, estoque e preco validos.",
        variant: "destructive",
      });
      return;
    }

    try {
      if (editingProductId) {
        await updateProduct.mutateAsync({
          id: editingProductId,
          nome: form.nome.trim(),
          descricao: form.descricao.trim(),
          categoria: form.categoria.trim() || "Artesanal",
          preco: price,
          estoque: stock,
          aceita_parcelamento: false,
          max_parcelas: 1,
        });

        if (session && productImageFile) {
          const { error: uploadError } = await uploadProductImage(editingProductId, productImageFile);
          if (uploadError) {
            toast({
              title: "Produto atualizado, mas imagem falhou",
              description: isMissingImageColumnError(uploadError)
                ? "Falta a coluna de imagem no Supabase. Rode o arquivo `supabase_google_auth.sql` inteiro e tente novamente em alguns segundos."
                : uploadError.message,
              variant: "destructive",
            });
          }
        }
      } else {
        const created = await createProduct.mutateAsync({
          nome: form.nome.trim(),
          descricao: form.descricao.trim(),
          categoria: form.categoria.trim() || "Artesanal",
          preco: price,
          loja_id: form.lojaId,
          estoque: stock,
          aceita_parcelamento: false,
          max_parcelas: 1,
        });

        if (session && productImageFile && created?.id) {
          const { error: uploadError } = await uploadProductImage(created.id, productImageFile);
          if (uploadError) {
            toast({
              title: "Produto criado, mas imagem falhou",
              description: isMissingImageColumnError(uploadError)
                ? "Falta a coluna de imagem no Supabase. Rode o arquivo `supabase_google_auth.sql` inteiro e tente novamente em alguns segundos."
                : uploadError.message,
              variant: "destructive",
            });
          }
        }
      }

      await refetchProducts();
      setEditingProductId(null);
      setForm({
        nome: "",
        descricao: "",
        categoria: "Artesanal",
        preco: "",
        estoque: "1",
        lojaId: form.lojaId,
      });
      setProductImagePreview(null);
      setProductImageFile(null);

      setActiveTab("produtos");
      toast({
        title: editingProductId ? "Produto atualizado" : "Produto criado",
        description: editingProductId ? "As alteracoes foram salvas com sucesso." : "O produto foi salvo no banco com sucesso.",
      });
    } catch (error) {
      const message = getErrorMessage(error, editingProductId ? "Erro ao atualizar produto no banco." : "Erro ao criar produto no banco.");
      toast({
        title: editingProductId ? "Falha ao atualizar produto" : "Falha ao criar produto",
        description: message,
        variant: "destructive",
      });
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await deleteProduct.mutateAsync(productId);
      await refetchProducts();
      toast({
        title: "Produto removido",
        description: "O produto foi removido do banco.",
      });
    } catch (error) {
      const message = getErrorMessage(error, "Erro ao remover produto.");
      toast({
        title: "Falha ao remover",
        description: message,
        variant: "destructive",
      });
    }
  };

  const handleReplaceProductImage = async (productId: string, file: File) => {
    if (!session) return;
    if (!isImageFile(file)) {
      toast({
        title: "Arquivo invalido",
        description: "Selecione um arquivo de imagem (JPEG, PNG, WEBP, GIF, HEIC e similares).",
        variant: "destructive",
      });
      return;
    }
    const { error } = await uploadProductImage(productId, file);
    if (error) {
      toast({
        title: "Falha ao atualizar imagem",
        description: isMissingImageColumnError(error)
          ? "Falta a coluna de imagem no Supabase. Rode o arquivo `supabase_google_auth.sql` inteiro e tente novamente em alguns segundos."
          : error.message,
        variant: "destructive",
      });
      return;
    }

    await refetchProducts();
    toast({
      title: "Imagem atualizada",
      description: "A imagem do produto foi publicada para compradores.",
    });
  };

  const handleProductImageFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!isImageFile(file)) {
      toast({
        title: "Arquivo invalido",
        description: "Selecione um arquivo de imagem (JPEG, PNG, WEBP, GIF, HEIC e similares).",
        variant: "destructive",
      });
      event.target.value = "";
      return;
    }

    try {
      const localUrl = URL.createObjectURL(file);
      setProductImagePreview(localUrl);
      setProductImageFile(file);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao carregar imagem.";
      toast({
        title: "Erro de imagem",
        description: message,
        variant: "destructive",
      });
    } finally {
      event.target.value = "";
    }
  };

  const handleStoreBackgroundFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!isImageFile(file)) {
      toast({
        title: "Arquivo invalido",
        description: "Selecione um arquivo de imagem (JPEG, PNG, WEBP, GIF, HEIC e similares).",
        variant: "destructive",
      });
      event.target.value = "";
      return;
    }

    const localUrl = URL.createObjectURL(file);
    setStoreBackgroundPreview(localUrl);
    setStoreBackgroundFile(file);
    event.target.value = "";
  };

  const handleSaveStoreBackground = async () => {
    if (!session || !selectedStoreForBackground || !storeBackgroundFile) return;
    const { error } = await uploadStoreBackground(selectedStoreForBackground, storeBackgroundFile);
    if (error) {
      toast({
        title: "Falha ao salvar plano de fundo",
        description: isMissingImageColumnError(error)
          ? "Falta a coluna de imagem no Supabase. Rode o arquivo `supabase_google_auth.sql` inteiro e tente novamente em alguns segundos."
          : error.message,
        variant: "destructive",
      });
      return;
    }

    await refetchStores();
    setStoreBackgroundFile(null);
    setStoreBackgroundPreview(null);
    toast({
      title: "Plano de fundo publicado",
      description: "A imagem agora esta visivel para compradores na vitrine da loja.",
    });
  };

  const handleSellerOrderStageUpdate = async (
    orderId: string,
    payload: Record<string, unknown>,
    fallbackStatus: string,
    successMessage: string,
  ) => {
    setIsUpdatingSellerOrder(orderId);
    const res = await updateOrderRow(orderId, payload, fallbackStatus);
    setIsUpdatingSellerOrder(null);

    if (res.error) {
      toast({
        title: "Falha ao atualizar pedido",
        description: res.error.message,
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Pedido atualizado",
      description: successMessage,
    });
    await loadSellerOrders();
  };

  const handleSellerOrderValueSave = async (order: SellerOrder) => {
    const edits = orderValueEdits[order.id];
    if (!edits) return;
    const shippingValue = parseMoneyInput(edits.shipping);
    const totalValue = parseMoneyInput(edits.total);

    if (Number.isNaN(shippingValue) || Number.isNaN(totalValue) || shippingValue < 0 || totalValue < 0) {
      toast({
        title: "Valores invalidos",
        description: "Use numeros validos para frete e total final (ex: 45.90).",
        variant: "destructive",
      });
      return;
    }

    if (totalValue < order.subtotal + shippingValue) {
      toast({
        title: "Total inconsistente",
        description: "O total final nao pode ser menor que subtotal + frete.",
        variant: "destructive",
      });
      return;
    }

    setIsUpdatingSellerOrder(order.id);
    const updatePayloads: Record<string, unknown>[] = [
      {
        frete: shippingValue,
        total: totalValue,
        valor_frete: shippingValue,
        valor_total: totalValue,
      },
      { frete: shippingValue, total: totalValue },
      { valor_frete: shippingValue, valor_total: totalValue },
      { total: totalValue },
      { valor_total: totalValue },
    ];

    let updateError: { message?: string } | null = null;
    for (const payload of updatePayloads) {
      const res = await updatePedidoByIdFlexible(order.id, payload, order.status);
      if (!res.error) {
        updateError = null;
        break;
      }
      updateError = res.error;
    }
    setIsUpdatingSellerOrder(null);

    if (updateError) {
      toast({
        title: "Falha ao salvar valores",
        description: updateError.message ?? "Nao foi possivel atualizar frete e total.",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Valores atualizados",
      description: "Frete e total final negociados foram registrados.",
    });
    await loadSellerOrders();
  };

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

  if (isLoadingAccount) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 bg-background">
          <section className="container px-4 md:px-6 py-8">
            <p className="text-muted-foreground">Carregando area do artesao...</p>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  if (!canUseSellerArea) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 bg-background">
          <section className="container px-4 md:px-6 py-8">
            <Card className="p-6 max-w-2xl">
              <h1 className="text-2xl font-bold mb-2">Area exclusiva para artesaos</h1>
              <p className="text-muted-foreground mb-4">
                Seu perfil ainda esta como comprador. Va em Perfil e clique em "Quero me tornar artesao".
              </p>
              <Button onClick={() => navigate("/perfil")}>Ir para Perfil</Button>
            </Card>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 bg-background">
        <section className="container px-4 md:px-6 py-8">
          <div className="mb-8">
            <h1 className="text-4xl font-bold mb-2">Painel do Artesao</h1>
            <p className="text-muted-foreground">Gerencie sua loja e seus produtos</p>
            <div className="flex gap-2 mt-4">
              <Button variant="outline" onClick={() => navigate("/perfil")}>
                Minha conta
              </Button>
              <Button variant="destructive" onClick={handleSignOut} disabled={isSigningOut}>
                {isSigningOut ? "Saindo..." : "Sair da conta"}
              </Button>
            </div>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="mb-8 flex w-full gap-2 overflow-x-auto lg:grid lg:grid-cols-6">
              <TabsTrigger value="produtos" className="gap-2 min-w-[88px] lg:min-w-0">
                <Package className="h-4 w-4" />
                <span className="hidden sm:inline">Produtos</span>
              </TabsTrigger>
              <TabsTrigger value="pedidos" className="gap-2 min-w-[88px] lg:min-w-0">
                <ClipboardList className="h-4 w-4" />
                <span className="hidden sm:inline">Pedidos</span>
              </TabsTrigger>
              <TabsTrigger value="novo" className="gap-2 min-w-[88px] lg:min-w-0">
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Novo</span>
              </TabsTrigger>
              <TabsTrigger value="estatisticas" className="gap-2 min-w-[88px] lg:min-w-0">
                <BarChart3 className="h-4 w-4" />
                <span className="hidden sm:inline">Estatisticas</span>
              </TabsTrigger>
              <TabsTrigger value="contato" className="gap-2 min-w-[88px] lg:min-w-0">
                <Phone className="h-4 w-4" />
                <span className="hidden sm:inline">Contato</span>
              </TabsTrigger>
              <TabsTrigger value="loja" className="gap-2 min-w-[88px] lg:min-w-0">
                <Store className="h-4 w-4" />
                <span className="hidden sm:inline">Loja</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="produtos" className="space-y-4">
              <Card className="p-4">
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 mb-6">
                  <h2 className="text-2xl font-bold">Meus produtos</h2>
                  <Button onClick={handleOpenNewProductTab} className="w-full sm:w-auto">
                    <Plus className="h-4 w-4 mr-2" />
                    Adicionar Produto
                  </Button>
                </div>

                {loadingProducts && <p className="text-muted-foreground">Carregando produtos...</p>}

                {productsError && (
                  <p className="text-destructive">Erro ao carregar produtos. Verifique as politicas/RLS no Supabase.</p>
                )}

                {!loadingProducts && !productsError && myProducts.length === 0 && (
                  <div className="text-center py-12">
                    <Package className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground mb-4">
                      {!hasStore
                        ? "Voce ainda nao tem loja. Crie sua loja para publicar produtos."
                        : "Nenhum produto cadastrado na sua loja."}
                    </p>
                    <Button onClick={!hasStore ? handleOpenStoreTab : handleOpenNewProductTab}>
                      {!hasStore ? "Criar Minha Loja" : "Criar Primeiro Produto"}
                    </Button>
                  </div>
                )}

                {!loadingProducts && !productsError && myProducts.length > 0 && (
                  <div className="space-y-3">
                    {myProducts.map((product) => (
                      <div key={product.id} className="border rounded-lg p-4 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          {(() => {
                            return (
                          <img
                                src={product.image ?? "/placeholder.svg"}
                            alt={product.name}
                            className="w-16 h-16 rounded object-cover border"
                                onError={(event) => {
                                  event.currentTarget.src = "/placeholder.svg";
                                }}
                          />
                            );
                          })()}
                          <div>
                          <p className="font-semibold">{product.name}</p>
                          <p className="text-sm text-muted-foreground">
                            Loja: {storesByName.get(product.loja_id) ?? "Nao identificada"}
                          </p>
                          <p className="text-sm text-muted-foreground">Setor: {product.category}</p>
                          <p className="text-sm text-muted-foreground">{formatCurrencyBRL(product.price)}</p>
                          <p className="text-sm text-muted-foreground">Estoque: {product.stock}</p>
                          <p className="text-sm text-muted-foreground">
                            Parcelamento: {product.acceptsInstallments ? `ate ${product.maxInstallments}x` : "nao"}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Avaliacoes:{" "}
                            {reviewSummaryByProduct[product.id]
                              ? `${reviewSummaryByProduct[product.id].average.toFixed(1)} (${reviewSummaryByProduct[product.id].count})`
                              : "sem avaliacoes"}
                          </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingProductId(product.id);
                              setForm({
                                nome: product.name,
                                descricao: product.description,
                                categoria: product.category,
                                preco: String(product.price),
                                estoque: String(product.stock),
                                lojaId: product.loja_id,
                              });
                              setProductImageFile(null);
                              setProductImagePreview(product.image ?? null);
                              setActiveTab("novo");
                            }}
                          >
                            <Pencil className="h-4 w-4 mr-2" />
                            Editar
                          </Button>
                          <Label htmlFor={`replace-image-${product.id}`} className="cursor-pointer">
                            <span className="sr-only">Trocar imagem</span>
                            <Button type="button" variant="outline" size="sm" asChild>
                              <span>
                                <ImageIcon className="h-4 w-4 mr-2" />
                                Imagem
                              </span>
                            </Button>
                          </Label>
                          <Input
                            id={`replace-image-${product.id}`}
                            type="file"
                            accept="image/*,.heic,.heif"
                            className="hidden"
                            onChange={async (event) => {
                              const file = event.target.files?.[0];
                              if (!file) return;
                              await handleReplaceProductImage(product.id, file);
                              event.target.value = "";
                            }}
                          />
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => handleDeleteProduct(product.id)}
                            disabled={deleteProduct.isPending}
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Remover
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </TabsContent>
            <TabsContent value="pedidos" className="space-y-4">
              <Card className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg font-bold">Pedidos da Loja</h2>
                  <Button variant="outline" size="sm" onClick={() => void loadSellerOrders()} disabled={isLoadingSellerOrders}>
                    {isLoadingSellerOrders ? "Atualizando..." : "Atualizar"}
                  </Button>
                </div>
                {isLoadingSellerOrders ? (
                  <p className="text-muted-foreground">Carregando pedidos...</p>
                ) : sellerOrders.length === 0 ? (
                  <p className="text-muted-foreground">Nenhum pedido vinculado aos seus produtos ainda.</p>
                ) : (
                  <div className="space-y-3">
                    {sellerOrders.map((order) => (
                      <Card key={order.id} className="p-4 border bg-background">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="font-semibold leading-tight">{formatOrderDisplayName(order)}</p>
                            <p className="text-xs text-muted-foreground">Ref #{formatOrderShortRef(order.id)}</p>
                          </div>
                          <div className="text-right space-y-1">
                            <p className="text-sm font-semibold">{formatCurrencyBRL(order.total)}</p>
                            <p className="text-xs text-muted-foreground">Subtotal {formatCurrencyBRL(order.subtotal)}</p>
                            <Badge variant="secondary" className="text-xs">{formatOrderStatusLabel(order.status)}</Badge>
                          </div>
                        </div>

                        <div className="mt-3 grid md:grid-cols-2 gap-3">
                          <div className="space-y-2">
                            <Label htmlFor={`order-freight-${order.id}`}>Frete (R$)</Label>
                            <Input
                              id={`order-freight-${order.id}`}
                              inputMode="decimal"
                              value={orderValueEdits[order.id]?.shipping ?? ""}
                              onChange={(event) => {
                                const shippingInput = event.target.value;
                                const normalized = shippingInput.replace(",", ".").trim();
                                const parsedShipping = normalized ? Number(normalized) : NaN;
                                setOrderValueEdits((prev) => ({
                                  ...prev,
                                  [order.id]: {
                                    shipping: shippingInput,
                                    total: Number.isFinite(parsedShipping)
                                      ? (order.subtotal + Math.max(parsedShipping, 0)).toFixed(2)
                                      : prev[order.id]?.total ?? order.total.toFixed(2),
                                  },
                                }));
                              }}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`order-total-${order.id}`}>Total (R$)</Label>
                            <Input
                              id={`order-total-${order.id}`}
                              inputMode="decimal"
                              value={orderValueEdits[order.id]?.total ?? ""}
                              onChange={(event) =>
                                setOrderValueEdits((prev) => ({
                                  ...prev,
                                  [order.id]: {
                                    shipping: prev[order.id]?.shipping ?? order.shipping.toFixed(2),
                                    total: event.target.value,
                                  },
                                }))
                              }
                            />
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleSellerOrderValueSave(order)}
                            disabled={isUpdatingSellerOrder === order.id}
                          >
                            Salvar
                          </Button>
                          <Button
                            size="sm"
                            variant={order.paymentConfirmed ? "secondary" : "default"}
                            onClick={() =>
                              void handleSellerOrderStageUpdate(
                                order.id,
                                {
                                  status: "pagamento_combinado",
                                  pagamento_confirmado: true,
                                  pagamento_confirmado_em: new Date().toISOString(),
                                },
                                "pagamento_combinado",
                                "Pagamento combinado confirmado.",
                              )
                            }
                            disabled={isUpdatingSellerOrder === order.id || order.paymentConfirmed}
                          >
                            {order.paymentConfirmed ? "Pagamento ok" : "Pagamento"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void handleSellerOrderStageUpdate(
                                order.id,
                                {
                                  status: "em_preparo",
                                  separacao_artesao_confirmada: true,
                                  separacao_artesao_em: new Date().toISOString(),
                                },
                                "em_preparo",
                                "Separacao confirmada.",
                              )
                            }
                            disabled={isUpdatingSellerOrder === order.id || !order.paymentConfirmed || order.separationConfirmed}
                          >
                            {order.separationConfirmed ? (
                              <>
                                <CheckCircle2 className="h-4 w-4 mr-1" />
                                Separacao ok
                              </>
                            ) : (
                              "Separacao"
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void handleSellerOrderStageUpdate(
                                order.id,
                                {
                                  status: "entrega_combinada",
                                  entrega_combinada_confirmada: true,
                                  entrega_combinada_em: new Date().toISOString(),
                                },
                                "entrega_combinada",
                                "Entrega combinada confirmada.",
                              )
                            }
                            disabled={isUpdatingSellerOrder === order.id || !order.separationConfirmed || order.deliveryCombinedConfirmed}
                          >
                            {order.deliveryCombinedConfirmed ? (
                              <>
                                <Truck className="h-4 w-4 mr-1" />
                                Entrega ok
                              </>
                            ) : (
                              "Entrega"
                            )}
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => navigate(`/pedido/${order.id}`)}>
                            Ver detalhes
                          </Button>
                        </div>
                        {order.deliveredConfirmed ? (
                          <p className="text-xs text-primary mt-2">Comprador confirmou recebimento.</p>
                        ) : null}
                      </Card>
                    ))}
                  </div>
                )}
              </Card>
            </TabsContent>

            <TabsContent value="novo" className="space-y-4">
              <Card className="p-6">
                <h2 className="text-2xl font-bold mb-6">{editingProductId ? "Editar Produto" : "Adicionar Novo Produto"}</h2>
                <form className="space-y-4 max-w-2xl" onSubmit={handleCreateProduct}>
                  <div className="space-y-2">
                    <Label htmlFor="product-name">Nome do Produto *</Label>
                    <Input
                      id="product-name"
                      placeholder="Ex: Vaso artesanal"
                      value={form.nome}
                      onChange={(e) => setForm((prev) => ({ ...prev, nome: e.target.value }))}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="price">Preco (R$) *</Label>
                      <Input
                        id="price"
                        type="number"
                        placeholder="0.00"
                        step="0.01"
                        value={form.preco}
                        onChange={(e) => setForm((prev) => ({ ...prev, preco: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="stock">Estoque *</Label>
                      <Input
                        id="stock"
                        type="number"
                        min={0}
                        step={1}
                        placeholder="Ex: 12"
                        value={form.estoque}
                        onChange={(e) => setForm((prev) => ({ ...prev, estoque: e.target.value }))}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Loja *</Label>
                      <Select
                        value={form.lojaId}
                        onValueChange={(value) => setForm((prev) => ({ ...prev, lojaId: value }))}
                        disabled={loadingStores || !hasStore}
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={
                              loadingStores
                                ? "Carregando lojas..."
                                : !hasStore
                                  ? "Crie uma loja primeiro"
                                  : "Selecione a loja"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {myStores.map((store) => (
                            <SelectItem key={store.id} value={store.id}>
                              {store.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Pagamento e entrega sao combinados diretamente com o comprador via contato externo.
                  </p>

                  <div className="space-y-2">
                    <Label htmlFor="product-category">Setor/Categoria *</Label>
                    <Input
                      id="product-category"
                      placeholder="Ex: Ceramica, Cestos, Macrame"
                      value={form.categoria}
                      onChange={(e) => setForm((prev) => ({ ...prev, categoria: e.target.value }))}
                    />
                    <p className="text-xs text-muted-foreground">Esse campo cria os setores que aparecerao em abas na loja publica.</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="description">Descricao *</Label>
                    <Textarea
                      id="description"
                      placeholder="Descreva seu produto"
                      rows={5}
                      value={form.descricao}
                      onChange={(e) => setForm((prev) => ({ ...prev, descricao: e.target.value }))}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="product-image-public">Imagem do produto (publica para compradores)</Label>
                    <Input id="product-image-public" type="file" accept="image/*,.heic,.heif" onChange={handleProductImageFile} />
                    <p className="text-xs text-muted-foreground">
                      Aceita arquivos de imagem em geral (JPEG, PNG, WEBP, GIF, print/screenshot etc.).
                    </p>
                    {productImagePreview ? (
                      <img
                        src={productImagePreview}
                        alt="Preview do produto"
                        className="w-40 h-40 rounded object-cover border"
                      />
                    ) : null}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-4">
                    <Button className="flex-1" type="submit" disabled={createProduct.isPending || updateProduct.isPending || !hasStore}>
                      {createProduct.isPending || updateProduct.isPending ? "Salvando..." : editingProductId ? "Salvar alteracoes" : "Publicar Produto"}
                    </Button>
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => {
                        setEditingProductId(null);
                        setForm((prev) => ({
                          ...prev,
                          nome: "",
                          descricao: "",
                          categoria: "Artesanal",
                          preco: "",
                          estoque: "1",
                        }));
                        setProductImageFile(null);
                        setProductImagePreview(null);
                      }}
                    >
                      {editingProductId ? "Cancelar edicao" : "Limpar"}
                    </Button>
                  </div>

                  {!hasStore ? (
                    <p className="text-sm text-muted-foreground">
                      Sem loja cadastrada. Va para a aba Loja e crie a sua antes de publicar produtos.
                    </p>
                  ) : null}
                </form>
              </Card>
            </TabsContent>

            <TabsContent value="estatisticas" className="space-y-4">
              <Card className="p-6">
                <h2 className="text-2xl font-bold mb-4">Estatisticas</h2>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="border rounded-lg p-4">
                    <p className="text-sm text-muted-foreground">Lojas</p>
                    <p className="text-2xl font-bold">{myStores.length}</p>
                  </div>
                  <div className="border rounded-lg p-4">
                    <p className="text-sm text-muted-foreground">Produtos</p>
                    <p className="text-2xl font-bold">{myProducts.length}</p>
                  </div>
                  <div className="border rounded-lg p-4">
                    <p className="text-sm text-muted-foreground">Valor anunciado</p>
                    <p className="text-2xl font-bold">
                      {formatCurrencyBRL(myProducts.reduce((acc, product) => acc + product.price, 0))}
                    </p>
                  </div>
                </div>
              </Card>
            </TabsContent>

            <TabsContent value="contato" className="space-y-4">
              <Card className="p-6">
                <h2 className="text-2xl font-bold mb-2">Contato Externo da Loja</h2>
                <p className="text-muted-foreground mb-4">
                  ARTIFY nao usa chat interno. Preencha os contatos para o comprador falar com voce apos o pedido.
                </p>
                {!supportsContactColumns ? (
                  <p className="text-sm text-destructive mb-4">
                    Campos de contato ainda nao existem no banco. Rode o arquivo `supabase_google_auth.sql` e recarregue a pagina.
                  </p>
                ) : null}
                <div className="grid gap-4 max-w-2xl">
                  <div className="space-y-2">
                    <Label htmlFor="contact-whatsapp">WhatsApp</Label>
                    <Input
                      id="contact-whatsapp"
                      placeholder="Ex: +55 11 99999-8888"
                      value={contactForm.whatsapp}
                      onChange={(event) => setContactForm((prev) => ({ ...prev, whatsapp: event.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="contact-instagram">Instagram</Label>
                    <Input
                      id="contact-instagram"
                      placeholder="Ex: @atelie_da_maria"
                      value={contactForm.instagram}
                      onChange={(event) => setContactForm((prev) => ({ ...prev, instagram: event.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="contact-email">E-mail</Label>
                    <Input
                      id="contact-email"
                      type="email"
                      placeholder="Ex: contato@minhaloja.com"
                      value={contactForm.contactEmail}
                      onChange={(event) => setContactForm((prev) => ({ ...prev, contactEmail: event.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="contact-extra">Outras redes ou contato</Label>
                    <Input
                      id="contact-extra"
                      placeholder="Ex: Facebook, Telegram, site, telefone fixo"
                      value={contactForm.extraContact}
                      onChange={(event) => setContactForm((prev) => ({ ...prev, extraContact: event.target.value }))}
                    />
                  </div>
                  <Button
                    className="w-fit"
                    variant="outline"
                    onClick={() => void handleSaveContact()}
                    disabled={isSavingContact || !supportsContactColumns}
                  >
                    {isSavingContact ? "Salvando contatos..." : "Salvar contatos"}
                  </Button>
                </div>
              </Card>
            </TabsContent>

            <TabsContent value="loja" className="space-y-4">
              <Card className="p-6">
                <h2 className="text-2xl font-bold mb-4">Configuracoes da Loja</h2>
                {!hasStore ? (
                  <form className="space-y-4 max-w-xl" onSubmit={handleCreateStore}>
                    <div className="space-y-2">
                      <Label htmlFor="store-name">Nome da loja *</Label>
                      <Input
                        id="store-name"
                        placeholder="Ex: Atelie da Maria"
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={isCreatingStore}>
                      {isCreatingStore ? "Criando loja..." : "Criar minha loja"}
                    </Button>
                  </form>
                ) : (
                  <p className="text-sm text-muted-foreground mb-4">Voce ja tem sua loja criada. Cada artesao pode ter apenas 1 loja.</p>
                )}

                <div className="mt-6 space-y-3">
                  <h3 className="font-semibold">Minhas lojas</h3>
                  {!hasStore ? (
                    <p className="text-sm text-muted-foreground">Voce ainda nao criou nenhuma loja.</p>
                  ) : (
                    myStores.map((store) => (
                      <div key={store.id} className="border rounded-lg p-3">
                        <p className="font-medium">{store.nome}</p>
                        <p className="text-xs text-muted-foreground break-all">ID: {store.id}</p>
                      </div>
                    ))
                  )}
                </div>

                {hasStore ? (
                  <div className="mt-6 space-y-4">
                    <h3 className="font-semibold">Plano de fundo da loja (visivel para compradores)</h3>
                    <Select value={selectedStoreForBackground} onValueChange={setSelectedStoreForBackground}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione a loja" />
                      </SelectTrigger>
                      <SelectContent>
                        {myStores.map((store) => (
                          <SelectItem key={store.id} value={store.id}>
                            {store.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Input type="file" accept="image/*,.heic,.heif" onChange={handleStoreBackgroundFile} />
                    <p className="text-xs text-muted-foreground">
                      Aceita arquivos de imagem em geral (JPEG, PNG, WEBP, GIF, print/screenshot etc.).
                    </p>

                    {selectedStoreForBackground ? (
                      <div className="space-y-2">
                        <img
                          src={
                            storeBackgroundPreview ??
                            (myStores.find((store) => store.id === selectedStoreForBackground)?.background_image_data_url ??
                              "/placeholder.svg")
                          }
                          alt="Plano de fundo da loja"
                          className="w-full max-w-xl h-44 rounded object-cover border"
                          onError={(event) => {
                            event.currentTarget.src = "/placeholder.svg";
                          }}
                        />
                        <div className="flex flex-col sm:flex-row gap-2">
                          <Button variant="outline" onClick={handleSaveStoreBackground} disabled={!storeBackgroundFile}>
                            Salvar plano de fundo publico
                          </Button>
                          <Button
                            variant="outline"
                            onClick={async () => {
                              if (!selectedStoreForBackground) return;
                              const { error } = await removeStoreBackground(selectedStoreForBackground);
                              if (error) {
                                toast({
                                  title: "Falha ao remover plano de fundo",
                                  description: isMissingImageColumnError(error)
                                    ? "Falta a coluna de imagem no Supabase. Rode o arquivo `supabase_google_auth.sql` inteiro e tente novamente em alguns segundos."
                                    : error.message,
                                  variant: "destructive",
                                });
                                return;
                              }
                              setStoreBackgroundFile(null);
                              setStoreBackgroundPreview(null);
                              await refetchStores();
                              toast({
                                title: "Plano de fundo removido",
                                description: "A vitrine voltou para o padrao.",
                              });
                            }}
                          >
                            Remover plano de fundo
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {myCategories.length > 0 ? (
                  <div className="mt-6 space-y-2">
                    <h3 className="font-semibold">Setores/Categorias atuais da loja</h3>
                    <div className="flex flex-wrap gap-2">
                      {myCategories.map((category) => (
                        <span key={category} className="px-3 py-1 rounded-full bg-muted text-sm">
                          {category}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </Card>
            </TabsContent>

          </Tabs>
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default SellerDashboard;


