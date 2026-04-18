import { supabase } from "@/lib/supabase";

type GenericRecord = Record<string, unknown>;

export const isMissingColumnError = (errorCode?: string) => errorCode === "42703" || errorCode === "PGRST204";

export const getTextValue = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length > 0 ? clean : null;
};

export const getNumberValue = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

export const getBoolValue = (value: unknown): boolean | null => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "t", "1", "sim", "yes"].includes(normalized)) return true;
    if (["false", "f", "0", "nao", "no"].includes(normalized)) return false;
  }
  return null;
};

export const parseOrderItemLineTotal = (row: GenericRecord): number => {
  const directTotal = getNumberValue(row.subtotal) ?? getNumberValue(row.valor_total);
  if (directTotal !== null && directTotal >= 0) return directTotal;

  const quantity = getNumberValue(row.quantidade) ?? getNumberValue(row.qtd) ?? 0;
  const unitPrice = getNumberValue(row.preco_unitario) ?? getNumberValue(row.valor_unitario) ?? getNumberValue(row.preco) ?? 0;
  const computed = quantity * unitPrice;
  return Number.isFinite(computed) && computed > 0 ? computed : 0;
};

const buildUpdatePayloadCandidates = (payload: GenericRecord, fallbackStatus: string): GenericRecord[] => {
  const normalizedPayload: GenericRecord = { ...payload };
  const payloadStatus = getTextValue(normalizedPayload.status);
  const payloadSituacao = getTextValue(normalizedPayload.situacao);
  const hasStatusFields = payloadStatus !== null || payloadSituacao !== null;
  const statusValue = payloadStatus ?? payloadSituacao ?? fallbackStatus;

  const withoutStatus: GenericRecord = { ...normalizedPayload };
  delete withoutStatus.status;
  delete withoutStatus.situacao;

  const candidates: GenericRecord[] = hasStatusFields
    ? [
        normalizedPayload,
        { ...withoutStatus, status: statusValue },
        { ...withoutStatus, situacao: statusValue },
        withoutStatus,
      ]
    : [normalizedPayload];

  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = JSON.stringify(candidate, Object.keys(candidate).sort());
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const updatePedidoByIdFlexible = async (orderId: string, payload: GenericRecord, fallbackStatus: string) => {
  const payloadCandidates = buildUpdatePayloadCandidates(payload, fallbackStatus);
  const idColumns: Array<"id" | "pedido_id"> = ["id", "pedido_id"];
  let lastError: { message?: string; code?: string } | null = null;
  let sawMissingColumnError = false;

  for (const candidate of payloadCandidates) {
    for (const idColumn of idColumns) {
      const res = await supabase.from("pedido").update(candidate).eq(idColumn, orderId).select("*").limit(1).maybeSingle();
      if (!res.error && res.data) {
        return { data: res.data, error: null };
      }
      if (!res.error && !res.data) {
        continue;
      }
      if (isMissingColumnError(res.error?.code)) {
        sawMissingColumnError = true;
        continue;
      }
      lastError = res.error;
    }
  }

  if (lastError) return { data: null, error: lastError };
  if (sawMissingColumnError) {
    return { data: null, error: { message: "Seu schema de pedido esta incompleto. Rode o SQL de atualizacao no Supabase." } };
  }
  return { data: null, error: { message: "Pedido nao encontrado para atualizacao." } };
};
