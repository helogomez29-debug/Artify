import { supabase } from "@/lib/supabase";

const isMissingTableError = (code?: string) => code === "42P01" || code === "PGRST205";

export const getProductLikeSummary = async (productId: string, userId: string | null) => {
  const countRes = await supabase.from("product_like").select("id", { count: "exact", head: true }).eq("product_id", productId);
  if (countRes.error) return { likesCount: 0, likedByMe: false, supported: !isMissingTableError(countRes.error.code) };

  let likedByMe = false;
  if (userId) {
    const likedRes = await supabase
      .from("product_like")
      .select("id")
      .eq("product_id", productId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!likedRes.error && likedRes.data) likedByMe = true;
  }

  return { likesCount: countRes.count ?? 0, likedByMe, supported: true };
};

export const toggleProductLike = async (productId: string, userId: string, likedByMe: boolean) => {
  if (likedByMe) {
    return supabase.from("product_like").delete().eq("product_id", productId).eq("user_id", userId);
  }
  return supabase.from("product_like").insert({ product_id: productId, user_id: userId });
};

export const getStoreLikeSummary = async (storeId: string, userId: string | null) => {
  const countRes = await supabase.from("store_like").select("id", { count: "exact", head: true }).eq("store_id", storeId);
  if (countRes.error) return { likesCount: 0, likedByMe: false, supported: !isMissingTableError(countRes.error.code) };

  let likedByMe = false;
  if (userId) {
    const likedRes = await supabase
      .from("store_like")
      .select("id")
      .eq("store_id", storeId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!likedRes.error && likedRes.data) likedByMe = true;
  }

  return { likesCount: countRes.count ?? 0, likedByMe, supported: true };
};

export const toggleStoreLike = async (storeId: string, userId: string, likedByMe: boolean) => {
  if (likedByMe) {
    return supabase.from("store_like").delete().eq("store_id", storeId).eq("user_id", userId);
  }
  return supabase.from("store_like").insert({ store_id: storeId, user_id: userId });
};

