import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { useNotifications } from "@/contexts/NotificationsContext";

interface PrivateMessageRow {
  id: number;
  sender_name: string;
  message: string;
}

const MessageNotificationsBridge = () => {
  const { addNotification } = useNotifications();
  const seenMessageIdsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    let active = true;
    let cleanupChannel: (() => void) | null = null;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const storageKey = (userId: string) => `artify:last-notified-message-id:${userId}`;

    const notifyMessage = (row: PrivateMessageRow, userId: string) => {
      if (seenMessageIdsRef.current.has(row.id)) return;
      seenMessageIdsRef.current.add(row.id);

      addNotification({
        type: "message",
        title: "Nova mensagem",
        message: `${row.sender_name}: ${row.message.slice(0, 100)}`,
        link: "/mensagens",
      });

      const current = Number(localStorage.getItem(storageKey(userId)) ?? "0");
      if (row.id > current) {
        localStorage.setItem(storageKey(userId), String(row.id));
      }
    };

    const fetchLatestMessageId = async (userId: string) => {
      const { data, error } = await supabase
        .from("private_message")
        .select("id")
        .eq("recipient_user_id", userId)
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) return null;
      return data?.id ?? null;
    };

    const pollUnreadMessages = async (userId: string) => {
      const lastNotifiedId = Number(localStorage.getItem(storageKey(userId)) ?? "0");
      const { data: rows, error } = await supabase
        .from("private_message")
        .select("id, sender_name, message")
        .eq("recipient_user_id", userId)
        .gt("id", lastNotifiedId)
        .order("id", { ascending: true })
        .limit(50);

      if (!active || error || !rows || rows.length === 0) return;

      for (const row of rows as PrivateMessageRow[]) {
        notifyMessage(row, userId);
      }
    };

    const startForUser = async (userId: string) => {
      const hasBaseline = localStorage.getItem(storageKey(userId));
      if (!hasBaseline) {
        const latestId = await fetchLatestMessageId(userId);
        if (latestId) {
          localStorage.setItem(storageKey(userId), String(latestId));
        }
      }

      await pollUnreadMessages(userId);

      const channel = supabase
        .channel(`private-message-notify:${userId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "private_message",
            filter: `recipient_user_id=eq.${userId}`,
          },
          (payload) => {
            const row = payload.new as PrivateMessageRow;
            notifyMessage(row, userId);
          },
        )
        .subscribe();

      cleanupChannel = () => {
        void supabase.removeChannel(channel);
      };

      intervalId = setInterval(() => {
        void pollUnreadMessages(userId);
      }, 7000);
    };

    const stopCurrent = () => {
      cleanupChannel?.();
      cleanupChannel = null;
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
      seenMessageIdsRef.current.clear();
    };

    const start = async () => {
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user.id;
      if (!active || !userId) return;
      await startForUser(userId);
    };

    void start();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      stopCurrent();
      if (!session?.user.id) return;
      void startForUser(session.user.id);
    });

    return () => {
      active = false;
      stopCurrent();
      listener.subscription.unsubscribe();
    };
  }, [addNotification]);

  return null;
};

export default MessageNotificationsBridge;
