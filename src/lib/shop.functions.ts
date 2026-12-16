import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MOCK_PRODUCTS } from "@/lib/mock-catalog";
import { DELIVERY_PKR } from "@/lib/money";

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(2)
    .max(max)
    .transform((v) => v.replace(/[<>]/g, ""));

const OrderInput = z.object({
  address: z.object({
    fullName: text(100),
    street: text(160),
    area: text(100),
    city: text(80),
    postalCode: z.string().trim().regex(/^\d{4,10}$/),
  }),
  phone: z.string().trim().regex(/^(\+92|0)3\d{2}-?\d{7}$/),
  orderKey: z.string().uuid(),
  paymentMethod: z.enum(["COD", "Easypaisa", "JazzCash", "Bank Transfer"]),
  senderName: text(100).nullable(),
  senderAccount: z.string().trim().regex(/^[A-Za-z0-9+\- ]{6,34}$/).nullable(),
  transactionId: z.string().regex(/^\d{11}$/).nullable(),
  voucherCode: z.string().max(40).nullable(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(120),
        quantity: z.number().int().min(1).max(20),
        size: z.string().max(10),
        customMm: z.string().max(60).nullable(),
        shape: z.string().max(20),
        finish: z.string().max(20),
      }),
    )
    .min(1)
    .max(30),
});

export const placeShopOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => {
    const d = OrderInput.parse(data);
    if (d.paymentMethod === "COD") return { ...d, senderName: null, senderAccount: null, transactionId: null };
    if (!d.senderName || !d.senderAccount || !d.transactionId) throw new Error("Enter your sender details and 11-digit TRX ID.");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    const { data: ban } = await supabaseAdmin.from("customer_bans").select("user_id").eq("user_id", userId).maybeSingle();
    if (ban) throw new Error("Your account is banned from placing orders.");

    // One payment per order: a repeat submit for the same order is ignored.
    const { data: existing } = await supabaseAdmin
      .from("shop_orders")
      .select("id,total_pkr,user_id")
      .eq("id", data.orderKey)
      .maybeSingle();
    if (existing) {
      if (existing.user_id !== userId) throw new Error("Invalid order.");
      return { id: existing.id, total: existing.total_pkr, alreadySubmitted: true };
    }
    const { data: usedTrx } = data.transactionId
      ? await supabaseAdmin.from("shop_orders").select("id").eq("transaction_id", data.transactionId).maybeSingle()
      : { data: null };
    if (usedTrx) throw new Error("This Transaction ID has already been used.");

    // Prices always come from the server, never from the browser.
    const customIds = data.items.map((item) => item.productId).filter((id) => /^[0-9a-f-]{36}$/.test(id));
    const [{ data: customs, error: customError }, { data: overrides, error: overrideError }, { data: inv, error: inventoryError }] = await Promise.all([
      customIds.length
        ? supabaseAdmin.from("custom_products").select("id,name,price_pkr,sizes,shape_options").in("id", customIds)
        : Promise.resolve({ data: [], error: null }),
      supabaseAdmin.from("product_catalog_overrides").select("product_ref,name,description,price_pkr,sizes,shapes,image_urls,is_active").in("product_ref", data.items.map((item) => item.productId)),
      supabaseAdmin.from("product_inventory").select("product_ref,stock,oos_sizes,oos_colors").in("product_ref", data.items.map((item) => item.productId)),
    ]);
    if (customError || overrideError || inventoryError) throw new Error("Could not check the current catalog and stock.");
    const customMap = new Map((customs ?? []).map((product) => [product.id, product]));
    const overrideMap = new Map((overrides ?? []).map((product) => [product.product_ref, product]));
    const invMap = new Map((inv ?? []).map((row) => [row.product_ref, row]));

    const lines = data.items.map((item) => {
      const custom = customMap.get(item.productId);
      const base = MOCK_PRODUCTS.find((p) => p.id === item.productId);
      const override = overrideMap.get(item.productId);
      if (override && !override.is_active) throw new Error("A product in your cart is no longer available.");
      const product = custom ?? (base ? {
        ...base,
        name: override?.name ?? base.name,
        description: override?.description ?? base.description,
        price_pkr: override?.price_pkr ?? base.price_pkr,
        sizes: override?.sizes ?? [],
        shape_options: override?.shapes ?? [],
      } : null);
      if (!product) throw new Error("A product in your cart is no longer available.");
      const stock = invMap.get(item.productId);
      const availableSizes: string[] = custom ? custom.sizes : ("sizes" in product ? product.sizes : []);
      const availableShapes: string[] = custom ? custom.shape_options : ("shape_options" in product ? product.shape_options : []);
      if (availableSizes.length && !availableSizes.includes(item.size)) throw new Error(`${product.name} requires a valid size selection.`);
      if (availableShapes.length && !availableShapes.includes(item.shape)) throw new Error(`${product.name} requires a valid shape selection.`);
      if (stock && ((stock.stock !== null && stock.stock < item.quantity) || stock.oos_sizes.includes(item.size) || stock.oos_colors.includes(item.finish))) {
        throw new Error(`${product.name} is out of stock.`);
      }
      return {
        product_id: item.productId,
        product_name: product.name,
        unit_price_pkr: product.price_pkr,
        quantity: item.quantity,
        size: item.size,
        custom_mm: item.customMm ? item.customMm.replace(/[<>]/g, "") : null,
        shape: item.shape,
        finish: item.finish,
      };
    });

    const subtotal = lines.reduce((s, l) => s + l.unit_price_pkr * l.quantity, 0);
    let percent = 0;
    let freeDelivery = false;
    let voucherCode: string | null = null;
    if (data.voucherCode) {
      const { data: v } = await supabaseAdmin
        .from("user_vouchers")
        .select("*")
        .eq("user_id", userId)
        .eq("code", data.voucherCode)
        .eq("used", false)
        .maybeSingle();
      if (v) {
        percent = v.discount_percent;
        freeDelivery = v.free_delivery;
        voucherCode = v.code;
      }
    }
    const discount = Math.round((subtotal * percent) / 100);
    const delivery = freeDelivery ? 0 : DELIVERY_PKR;

    const { data: saved, error } = await supabaseAdmin.rpc("save_shop_order_with_stock", {
      p_order: {
        id: data.orderKey,
        user_id: userId,
        email: (context.claims as { email?: string }).email ?? null,
        full_name: data.address.fullName,
        street: data.address.street,
        area: data.address.area,
        city: data.address.city,
        postal_code: data.address.postalCode,
        phone: data.phone,
        items: lines,
        subtotal_pkr: subtotal,
        discount_pkr: discount,
        delivery_pkr: delivery,
        total_pkr: subtotal - discount + delivery,
        voucher_code: voucherCode,
        payment_method: data.paymentMethod,
        sender_name: data.senderName,
        sender_account: data.senderAccount,
        transaction_id: data.transactionId,
        payment_status: data.paymentMethod === "COD" ? "Pending (COD)" : "Submitted (Pending Verification)",
      },
    });
    if (error) {
      if (error.code === "23505") {
        if (error.message.includes("shop_orders_pkey")) throw new Error("Payment details already submitted for this order.");
        if (error.message.includes("shop_orders_transaction_id_unique")) throw new Error("This Transaction ID has already been used.");
      }
      if (error.message.includes("out of stock")) throw new Error("This item just sold out. Please update your cart before placing the order.");
      throw new Error("Could not save your order. Please try again.");
    }
    const result = saved as { id?: string; total_pkr?: number; already_submitted?: boolean } | null;
    if (!result?.id || typeof result.total_pkr !== "number") throw new Error("Could not confirm your order. Please check My Orders before retrying.");

    if (voucherCode) {
      await supabaseAdmin.from("user_vouchers").update({ used: true }).eq("user_id", userId).eq("code", voucherCode);
    }
    return { id: result.id, total: result.total_pkr, alreadySubmitted: result.already_submitted ?? false };
  });
