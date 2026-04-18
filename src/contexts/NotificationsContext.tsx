import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";

export interface Notification {
  id: string;
  type: "message" | "order" | "promotion" | "system";
  title: string;
  message: string;
  read: boolean;
  timestamp: Date;
  link?: string;
  eventKey?: string;
}

interface NotificationsContextType {
  notifications: Notification[];
  addNotification: (notification: Omit<Notification, "id" | "timestamp" | "read">) => void;
  markAsRead: (id: string) => void;
  removeNotification: (id: string) => void;
  markAllAsRead: () => void;
  clearNotifications: () => void;
  unreadCount: number;
}

interface OrderNotificationSnapshot {
  id: string;
  status: string;
  total: number;
  shipping: number;
  updatedAt: string;
  deliveredConfirmed: boolean;
}

type StoredNotification = Omit<Notification, "timestamp"> & { timestamp: string };
type StoredOrderSnapshotMap = Record<string, OrderNotificationSnapshot>;

const NotificationsContext = createContext<NotificationsContextType | undefined>(undefined);
const NOTIFICATION_STORAGE_PREFIX = "artify-notifications-v4";
const SNAPSHOT_STORAGE_PREFIX = "artify-order-notification-snapshots-v2";
const ORDER_SYNC_INTERVAL_MS = 15000;

const getNotificationStorageKey = (userId: string) => `${NOTIFICATION_STORAGE_PREFIX}:${userId}`;
const getSnapshotStorageKey = (userId: string) => `${SNAPSHOT_STORAGE_PREFIX}:${userId}`;

const getTextValue = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length > 0 ? clean : null;
};

const getNumberValue = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

const getBoolValue = (value: unknown): boolean | null => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "t", "1", "sim", "yes"].includes(normalized)) return true;
    if (["false", "f", "0", "nao", "no"].includes(normalized)) return false;
  }
  return null;
};

const isMissingColumnError = (errorCode?: string) => errorCode === "42703" || errorCode === "PGRST204";

const normalizeOrderStatus = (status: string) => status.trim().toLowerCase();
const isOrderFinishedStatus = (status: string) => {
  const normalized = normalizeOrderStatus(status);
  return (
    normalized === "entregue" ||
    normalized === "finalizado" ||
    normalized === "concluido" ||
    normalized === "concluida" ||
    normalized === "cancelado" ||
    normalized === "cancelada"
  );
};

const isOrderFinishedSnapshot = (snapshot: OrderNotificationSnapshot) => {
  if (snapshot.deliveredConfirmed) return true;
  return isOrderFinishedStatus(snapshot.status);
};

const formatOrderStatus = (status: string) => {
  const normalized = normalizeOrderStatus(status);
  if (normalized === "pedido_registrado") return "Pedido registrado";
  if (normalized === "pagamento_combinado") return "Pagamento combinado";
  if (normalized === "em_preparo") return "Em preparacao";
  if (normalized === "entrega_combinada") return "Entrega combinada";
  if (normalized === "entregue") return "Entregue";
  if (normalized === "finalizado") return "Finalizado";
  if (normalized === "concluido" || normalized === "concluida") return "Concluido";
  if (normalized === "cancelado" || normalized === "cancelada") return "Cancelado";
  return status;
};

const buildOrderSnapshot = (row: Record<string, unknown>): OrderNotificationSnapshot | null => {
  const orderId =
    (typeof row.id === "string" || typeof row.id === "number" ? String(row.id) : null) ??
    (typeof row.pedido_id === "string" || typeof row.pedido_id === "number" ? String(row.pedido_id) : null);
  if (!orderId) return null;

  const status =
    getTextValue(row.status) ??
    getTextValue(row.situacao) ??
    "pedido_registrado";
  const shipping = getNumberValue(row.frete) ?? getNumberValue(row.valor_frete) ?? 0;
  const total = getNumberValue(row.total) ?? getNumberValue(row.valor_total) ?? 0;
  const deliveredConfirmed = getBoolValue(row.produto_recebido_confirmado) ?? false;
  const updatedAt =
    getTextValue(row.updated_at) ??
    getTextValue(row.produto_recebido_em) ??
    getTextValue(row.entrega_combinada_em) ??
    getTextValue(row.separacao_artesao_em) ??
    getTextValue(row.pagamento_confirmado_em) ??
    getTextValue(row.created_at) ??
    getTextValue(row.data_criacao) ??
    "sem-data";

  return {
    id: orderId,
    status,
    shipping,
    total,
    updatedAt,
    deliveredConfirmed,
  };
};

const parseNotifications = (value: string | null): Notification[] => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as StoredNotification[];
    return parsed.map((notification) => ({ ...notification, timestamp: new Date(notification.timestamp) }));
  } catch {
    return [];
  }
};

const parseOrderSnapshots = (value: string | null): StoredOrderSnapshotMap => {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as StoredOrderSnapshotMap;
    return parsed ?? {};
  } catch {
    return {};
  }
};

const buildEventKey = (snapshot: OrderNotificationSnapshot) =>
  `order-update:${snapshot.id}:${normalizeOrderStatus(snapshot.status)}:${snapshot.shipping}:${snapshot.total}:${snapshot.updatedAt}:${snapshot.deliveredConfirmed ? "done" : "open"}`;

const parseOrderIdFromNotification = (notification: Notification): string | null => {
  if (notification.eventKey?.startsWith("order-update:")) {
    const [, orderId] = notification.eventKey.split(":");
    if (orderId) return orderId;
  }

  if (notification.link?.startsWith("/pedido/")) {
    const orderId = notification.link.replace("/pedido/", "").trim();
    if (orderId) return orderId;
  }

  const idFromTitle = notification.title.match(/#([A-Za-z0-9-]+)/)?.[1];
  return idFromTitle ?? null;
};

const buildOrderNotification = (
  previous: OrderNotificationSnapshot | undefined,
  current: OrderNotificationSnapshot,
): Omit<Notification, "id" | "timestamp" | "read"> => {
  const currentStatusLabel = formatOrderStatus(current.status);
  const link = `/pedido/${current.id}`;
  const eventKey = buildEventKey(current);

  if (!previous) {
    return {
      type: "order",
      title: `Novo pedido #${current.id}`,
      message: `Pedido registrado com status ${currentStatusLabel}.`,
      link,
      eventKey,
    };
  }

  if (normalizeOrderStatus(previous.status) !== normalizeOrderStatus(current.status)) {
    return {
      type: "order",
      title: `Pedido #${current.id} atualizado`,
      message: `Novo status: ${currentStatusLabel}.`,
      link,
      eventKey,
    };
  }
  return {
    type: "order",
    title: `Pedido #${current.id} atualizado`,
    message: `Status atual: ${currentStatusLabel}.`,
    link,
    eventKey,
  };
};

const fetchBuyerOrderSnapshots = async (userId: string) => {
  for (const buyerColumn of ["comprador_id", "cliente_id", "usuario_id", "buyer_id"] as const) {
    const response = await supabase.from("pedido").select("*").eq(buyerColumn, userId);
    if (response.error) {
      if (isMissingColumnError(response.error.code)) continue;
      return [];
    }
    return (response.data ?? [])
      .map((row) => buildOrderSnapshot(row as Record<string, unknown>))
      .filter((snapshot): snapshot is OrderNotificationSnapshot => Boolean(snapshot));
  }

  return [];
};

const fetchOrderIdsFromItemsByProductIds = async (productIds: string[]) => {
  const itemCandidates: Array<{ productColumn: "produto_id" | "product_id"; orderColumn: "pedido_id" | "order_id" | "pedido" }> = [
    { productColumn: "produto_id", orderColumn: "pedido_id" },
    { productColumn: "product_id", orderColumn: "order_id" },
    { productColumn: "produto_id", orderColumn: "order_id" },
    { productColumn: "product_id", orderColumn: "pedido_id" },
    { productColumn: "produto_id", orderColumn: "pedido" },
  ];

  for (const candidate of itemCandidates) {
    const itemsResponse = await supabase
      .from("item_pedido")
      .select(`${candidate.orderColumn}, ${candidate.productColumn}`)
      .in(candidate.productColumn, productIds);

    if (itemsResponse.error) {
      if (isMissingColumnError(itemsResponse.error.code)) continue;
      return [];
    }

    const orderIds = Array.from(
      new Set(
        (itemsResponse.data ?? [])
          .map((item) => {
            const value = item[candidate.orderColumn];
            return typeof value === "string" || typeof value === "number" ? String(value) : null;
          })
          .filter((id): id is string => Boolean(id)),
      ),
    );

    if (orderIds.length > 0) return orderIds;
  }

  return [];
};

const fetchOrdersByIdsFlexible = async (orderIds: string[]) => {
  for (const idColumn of ["id", "pedido_id"] as const) {
    const ordersResponse = await supabase.from("pedido").select("*").in(idColumn, orderIds);
    if (ordersResponse.error) {
      if (isMissingColumnError(ordersResponse.error.code)) continue;
      return [];
    }

    return (ordersResponse.data ?? [])
      .map((row) => buildOrderSnapshot(row as Record<string, unknown>))
      .filter((snapshot): snapshot is OrderNotificationSnapshot => Boolean(snapshot));
  }

  return [];
};

const fetchSellerOrderSnapshots = async (userId: string) => {
  const storesResponse = await supabase.from("loja").select("id").eq("artesao_id", userId);
  if (storesResponse.error) return [];

  const storeIds = (storesResponse.data ?? [])
    .map((store) => (typeof store.id === "string" ? store.id : null))
    .filter((id): id is string => Boolean(id));
  if (storeIds.length === 0) return [];

  const productsResponse = await supabase.from("produto").select("id").in("loja_id", storeIds);
  if (productsResponse.error) return [];

  const productIds = (productsResponse.data ?? [])
    .map((product) => (typeof product.id === "string" ? product.id : null))
    .filter((id): id is string => Boolean(id));
  if (productIds.length === 0) return [];

  const orderIds = await fetchOrderIdsFromItemsByProductIds(productIds);
  if (orderIds.length === 0) return [];

  return fetchOrdersByIdsFlexible(orderIds);
};

const fetchAllOrderSnapshots = async (userId: string) => {
  const [buyerSnapshots, sellerSnapshots] = await Promise.all([fetchBuyerOrderSnapshots(userId), fetchSellerOrderSnapshots(userId)]);

  const byId = new Map<string, OrderNotificationSnapshot>();
  for (const snapshot of [...buyerSnapshots, ...sellerSnapshots]) {
    byId.set(snapshot.id, snapshot);
  }
  return Array.from(byId.values());
};

export const NotificationsProvider = ({ children }: { children: ReactNode }) => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const isSyncingRef = useRef(false);

  useEffect(() => {
    let active = true;

    const loadSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setCurrentUserId(data.session?.user.id ?? null);
    };

    void loadSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setCurrentUserId(session?.user.id ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!currentUserId) {
      setNotifications([]);
      return;
    }

    const storageKey = getNotificationStorageKey(currentUserId);
    const saved = localStorage.getItem(storageKey);
    setNotifications(parseNotifications(saved));
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;
    localStorage.setItem(getNotificationStorageKey(currentUserId), JSON.stringify(notifications));
  }, [currentUserId, notifications]);

  const addNotification = (notification: Omit<Notification, "id" | "timestamp" | "read">) => {
    const newNotification: Notification = {
      ...notification,
      id: Math.random().toString(36).substring(2, 11),
      timestamp: new Date(),
      read: false,
    };

    setNotifications((previous) => {
      if (notification.eventKey && previous.some((item) => item.eventKey === notification.eventKey)) {
        return previous;
      }
      return [newNotification, ...previous];
    });
  };

  const syncOrderNotifications = useCallback(async () => {
    if (!currentUserId || isSyncingRef.current) return;
    isSyncingRef.current = true;

    try {
      const snapshots = await fetchAllOrderSnapshots(currentUserId);
      const activeSnapshots = snapshots.filter((snapshot) => !isOrderFinishedSnapshot(snapshot));
      const activeOrderIds = new Set(activeSnapshots.map((snapshot) => snapshot.id));
      const finishedOrderIds = new Set(
        snapshots
          .filter((snapshot) => isOrderFinishedSnapshot(snapshot))
          .map((snapshot) => snapshot.id),
      );
      const snapshotStorageKey = getSnapshotStorageKey(currentUserId);
      const previousSnapshots = parseOrderSnapshots(localStorage.getItem(snapshotStorageKey));
      const nextSnapshots: StoredOrderSnapshotMap = {};
      const pendingNotifications: Array<Omit<Notification, "id" | "timestamp" | "read">> = [];

      for (const snapshot of activeSnapshots) {
        nextSnapshots[snapshot.id] = snapshot;
        const previous = previousSnapshots[snapshot.id];

        if (!previous) {
          pendingNotifications.push(buildOrderNotification(undefined, snapshot));
          continue;
        }

        const changed =
          normalizeOrderStatus(previous.status) !== normalizeOrderStatus(snapshot.status) ||
          previous.deliveredConfirmed !== snapshot.deliveredConfirmed;

        if (!changed) continue;
        pendingNotifications.push(buildOrderNotification(previous, snapshot));
      }

      localStorage.setItem(snapshotStorageKey, JSON.stringify(nextSnapshots));
      setNotifications((previous) => {
        const kept = previous.filter((item) => {
          const orderId = parseOrderIdFromNotification(item);
          if (!orderId) return true;
          return !finishedOrderIds.has(orderId) && activeOrderIds.has(orderId);
        });
        const compactedByOrder = new Map<string, Notification>();
        const compactedNonOrder: Notification[] = [];
        for (const item of kept) {
          const orderId = parseOrderIdFromNotification(item);
          if (!orderId) {
            compactedNonOrder.push(item);
            continue;
          }
          const previousItem = compactedByOrder.get(orderId);
          if (!previousItem || item.timestamp > previousItem.timestamp) {
            compactedByOrder.set(orderId, item);
          }
        }
        const compacted = [...compactedByOrder.values(), ...compactedNonOrder].sort(
          (a, b) => b.timestamp.getTime() - a.timestamp.getTime(),
        );

        if (pendingNotifications.length === 0) return compacted;

        const seenEventKeys = new Set(compacted.map((item) => item.eventKey).filter((item): item is string => Boolean(item)));
        const additions: Notification[] = [];

        for (const notification of pendingNotifications) {
          if (notification.eventKey && seenEventKeys.has(notification.eventKey)) continue;
          if (notification.eventKey) seenEventKeys.add(notification.eventKey);

          additions.push({
            ...notification,
            id: Math.random().toString(36).substring(2, 11),
            timestamp: new Date(),
            read: false,
          });
        }

        if (additions.length === 0) return compacted;
        return [...additions, ...compacted];
      });
    } finally {
      isSyncingRef.current = false;
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;

    void syncOrderNotifications();
    const intervalId = window.setInterval(() => {
      void syncOrderNotifications();
    }, ORDER_SYNC_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [currentUserId, syncOrderNotifications]);

  const markAsRead = (id: string) => {
    setNotifications((previous) => previous.map((notification) => (notification.id === id ? { ...notification, read: true } : notification)));
  };

  const markAllAsRead = () => {
    setNotifications((previous) => previous.map((notification) => ({ ...notification, read: true })));
  };

  const removeNotification = (id: string) => {
    setNotifications((previous) => previous.filter((notification) => notification.id !== id));
  };

  const clearNotifications = () => {
    setNotifications([]);
  };

  const unreadCount = notifications.filter((notification) => !notification.read).length;

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        addNotification,
        markAsRead,
        removeNotification,
        markAllAsRead,
        clearNotifications,
        unreadCount,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error("useNotifications must be used within NotificationsProvider");
  return context;
};
