import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Boxes, ClipboardList, PackagePlus, UsersRound, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MOCK_PRODUCTS } from "@/lib/mock-catalog";
import { refreshCatalog } from "@/lib/mock-store";
import { formatPKR } from "@/lib/money";
import { isPrimaryAdmin } from "@/lib/admin-identity";
import { SHAPES, SIZES, type Product } from "@/lib/shop-types";
import { ProductGallery } from "@/components/ProductGallery";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const ADD_PRODUCT_SIZES = ["XS", "S", "M", "L"] as const;

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    const identity = authData.user;
    if (authError || !identity?.email) throw redirect({ to: "/" });
    const [{ data: profile, error: profileError }, { data: allowed, error: roleError }] = await Promise.all([
      supabase.from("profiles").select("email,username").eq("id", identity.id).maybeSingle(),
      supabase.rpc("has_role", { _user_id: identity.id, _role: "admin" }),
    ]);
    if (
      profileError ||
      roleError ||
      !profile ||
      !allowed ||
      profile.email?.trim().toLowerCase() !== identity.email.trim().toLowerCase() ||
      !isPrimaryAdmin(identity.email, true, profile.username)
    ) {
      throw redirect({ to: "/" });
    }
  },
  head: () => ({
    meta: [
      { title: "Admin Panel — Nail by Muskii" },
      { name: "description", content: "Store management for Nail by Muskii." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Admin Panel — Nail by Muskii" },
      { property: "og:description", content: "Store management for Nail by Muskii." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminPage,
});

const TABS = [
  { id: "add", label: "Add New Product", icon: PackagePlus },
  { id: "inventory", label: "Customize Existing Products & Inventory", icon: Boxes },
  { id: "orders", label: "Order History", icon: ClipboardList },
  { id: "customers", label: "Customers & Account Management", icon: UsersRound },
] as const;
type TabId = (typeof TABS)[number]["id"];

function AdminPage() {
  const { isAdmin, loading, user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabId>("add");
  const [checked, setChecked] = useState(false);

  // Wait for the role check to finish before deciding.
  useEffect(() => {
    if (loading) return;
    if (!user) {
      void navigate({ to: "/" });
      return;
    }
    const t = window.setTimeout(() => setChecked(true), 1500);
    return () => window.clearTimeout(t);
  }, [loading, user, navigate]);

  useEffect(() => {
    if (checked && !isAdmin) void navigate({ to: "/" });
  }, [checked, isAdmin, navigate]);

  if (!isAdmin) {
    return <main className="mx-auto max-w-6xl px-4 py-16 text-sm text-muted-foreground">Checking access…</main>;
  }

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 md:flex-row md:gap-8">
      <aside className="md:w-64 md:shrink-0 md:border-r md:border-border md:pr-5">
        <div className="md:sticky md:top-24">
          <h1 className="mb-3 text-xl font-bold">Admin Panel</h1>
          <nav aria-label="Admin sections" role="tablist" className="flex gap-1 overflow-x-auto pb-2 md:flex-col md:overflow-visible md:pb-0">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <Button
                  key={t.id}
                  id={`admin-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  aria-controls="admin-panel-content"
                  onClick={() => setTab(t.id)}
                  variant={tab === t.id ? "secondary" : "ghost"}
                  size="touch"
                  className="min-w-max justify-start whitespace-normal text-left md:min-w-0 md:w-full"
                >
                  <Icon aria-hidden="true" />
                  <span>{t.label}</span>
                </Button>
              );
            })}
          </nav>
        </div>
      </aside>
      <section
        id="admin-panel-content"
        role="tabpanel"
        aria-labelledby={`admin-tab-${tab}`}
        className="min-w-0 flex-1"
      >
        {tab === "add" ? <AddProduct /> : null}
        {tab === "inventory" ? <Inventory /> : null}
        {tab === "orders" ? <Orders /> : null}
        {tab === "customers" ? <Customers /> : null}
      </section>
    </main>
  );
}

/* ---------- Tab 1: Add product ---------- */

function resizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 900 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

function AddProduct() {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [sizes, setSizes] = useState<string[]>([]);
  const [shapes, setShapes] = useState<string[]>([]);
  const [colors, setColors] = useState("");
  const [stock, setStock] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files).filter((f) => f.type.startsWith("image/") && f.size <= 5 * 1024 * 1024);
    const urls = await Promise.all(list.slice(0, 6 - images.length).map(resizeImage));
    setImages((prev) => [...prev, ...urls].slice(0, 6));
  };

  const save = async () => {
    const p = Number(price);
    const initialStock = Number(stock);
    if (
      name.trim().length < 2 ||
      !Number.isInteger(p) ||
      p <= 0 ||
      images.length === 0 ||
      stock.trim() === "" ||
      !Number.isInteger(initialStock) ||
      initialStock < 0
    ) {
      toast.error("Add a name, photo, price, and a whole-number starting stock.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase
      .from("custom_products")
      .insert({
        name: name.trim().slice(0, 100),
        description: description.trim().slice(0, 1000),
        price_pkr: p,
        image_urls: images,
        sizes,
        shape_options: shapes,
        shape: shapes[0] ?? "",
        finish: "Glossy",
        colors: colors.split(",").map((c) => c.trim()).filter(Boolean).slice(0, 12),
      })
      .select("id")
      .single();
    if (error || !data) {
      setBusy(false);
      toast.error("Could not save the product.");
      return;
    }
    const { error: stockError } = await supabase.from("product_inventory").upsert({
      product_ref: data.id,
      stock: initialStock,
      oos_sizes: [],
      oos_colors: [],
    });
    if (stockError) {
      await supabase.from("custom_products").delete().eq("id", data.id);
      setBusy(false);
      toast.error("Could not save the starting stock. The product was not published.");
      return;
    }
    setBusy(false);
    toast.success("Product added to the store.");
    setName("");
    setDescription("");
    setPrice("");
    setSizes([]);
    setShapes([]);
    setColors("");
    setStock("");
    setImages([]);
    void refreshCatalog();
  };

  return (
    <div className="max-w-xl space-y-4">
      <h2 className="text-lg font-bold">Add new product</h2>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void onFiles(e.dataTransfer.files);
        }}
        className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-gold p-4 text-center text-sm text-muted-foreground"
      >
        Drag photos here or click to browse (up to 6, max 5 MB each)
        <input type="file" accept="image/*" multiple className="sr-only" aria-label="Choose product photos" onChange={(e: ChangeEvent<HTMLInputElement>) => void onFiles(e.target.files)} />
      </label>
      {images.length ? (
        <div className="flex flex-wrap gap-2">
          {images.map((src, i) => (
            <Button key={i} type="button" variant="ghost" size="icon" onClick={() => setImages(images.filter((_, j) => j !== i))} aria-label="Remove photo" className="h-20 w-20 p-0">
              <img src={src} alt="" className="h-20 w-20 rounded-md object-cover" />
            </Button>
          ))}
        </div>
      ) : null}
      <Field label="Product name"><Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Description"><Textarea value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} /></Field>
      <Field label="Base price (PKR)"><Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} /></Field>
      <Field label="Available sizes (optional)">
        <div className="flex flex-wrap gap-2">
          {ADD_PRODUCT_SIZES.map((s) => (
            <Button
              key={s}
              type="button"
              onClick={() => setSizes(sizes.includes(s) ? sizes.filter((x) => x !== s) : [...sizes, s])}
              variant={sizes.includes(s) ? "secondary" : "outline"}
              size="touch"
            >
              {s}
            </Button>
          ))}
        </div>
      </Field>
      <Field label="Available shapes (optional)">
        <div className="flex flex-wrap gap-2">
          {SHAPES.map((shapeOption) => (
            <Button
              key={shapeOption}
              type="button"
              onClick={() => setShapes(shapes.includes(shapeOption) ? shapes.filter((x) => x !== shapeOption) : [...shapes, shapeOption])}
              variant={shapes.includes(shapeOption) ? "secondary" : "outline"}
              size="touch"
            >
              {shapeOption}
            </Button>
          ))}
        </div>
      </Field>
      <Field label="Available colors (comma separated)"><Input value={colors} maxLength={200} placeholder="e.g. nude, rose, gold" onChange={(e) => setColors(e.target.value)} /></Field>
      <Field label="Initial stock"><Input type="number" min="0" step="1" inputMode="numeric" required value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))} /></Field>
      <Button size="touch" onClick={() => void save()} disabled={busy}>{busy ? "Saving…" : "Add product"}</Button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

/* ---------- Tab 2: Inventory ---------- */

type InvRow = { product_ref: string; stock: number | null; oos_sizes: string[]; oos_colors: string[] };

function Inventory() {
  const [products, setProducts] = useState<{ id: string; name: string; sizes: string[]; colors: string[] }[]>([]);
  const [inv, setInv] = useState<Record<string, InvRow>>({});
  const [selected, setSelected] = useState("");

  const load = useCallback(async () => {
    const [{ data: custom }, { data: rows }] = await Promise.all([
      supabase.from("custom_products").select("id,name,sizes,colors").order("created_at", { ascending: false }),
      supabase.from("product_inventory").select("*"),
    ]);
    setProducts([
      ...(custom ?? []).map((c) => ({ ...c, name: `${c.name} (added)` })),
      ...MOCK_PRODUCTS.map((p) => ({ id: p.id, name: `${p.name} · ${p.shape}`, sizes: ["XS", "S", "M", "L"], colors: [p.palette] })),
    ]);
    setInv(Object.fromEntries((rows ?? []).map((r) => [r.product_ref, r])));
  }, []);
  useEffect(() => void load(), [load]);

  const product = products.find((p) => p.id === selected);
  const row: InvRow = inv[selected] ?? { product_ref: selected, stock: null, oos_sizes: [], oos_colors: [] };

  const updateDraft = (patch: Partial<InvRow>) => {
    if (!selected) return;
    setInv((current) => ({
      ...current,
      [selected]: {
        ...(current[selected] ?? { product_ref: selected, stock: null, oos_sizes: [], oos_colors: [] }),
        ...patch,
      },
    }));
  };

  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!selected) return;
    setSaving(true);
    const { error } = await supabase.from("product_inventory").upsert({ ...row, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) toast.error("Could not save stock.");
    else {
      toast.success("Stock settings saved.");
      void refreshCatalog();
    }
  };

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="max-w-xl space-y-4">
      <h2 className="text-lg font-bold">Customize products & inventory</h2>
      <select
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        className="min-h-12 w-full rounded-md border border-input bg-background px-3 text-sm"
      >
        <option value="">Choose a product…</option>
        {products.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </select>
      {product ? (
        <div className="space-y-4 border-t border-border pt-4">
          <Field label="Stock count (empty = unlimited)">
            <Input
              inputMode="numeric"
              value={row.stock ?? ""}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "");
                updateDraft({ stock: v === "" ? null : Number(v) });
              }}
            />
          </Field>
          <Field label="Mark sizes out of stock">
            <div className="flex flex-wrap gap-2">
              {product.sizes.map((s) => (
                <Button key={s} type="button" variant={row.oos_sizes.includes(s) ? "destructive" : "outline"} size="touch" onClick={() => updateDraft({ oos_sizes: toggle(row.oos_sizes, s) })}>
                  {s}
                </Button>
              ))}
            </div>
          </Field>
          <Field label="Mark colors out of stock">
            <div className="flex flex-wrap gap-2">
              {product.colors.map((c) => (
                <Button key={c} type="button" variant={row.oos_colors.includes(c) ? "destructive" : "outline"} size="touch" onClick={() => updateDraft({ oos_colors: toggle(row.oos_colors, c) })}>
                  {c}
                </Button>
              ))}
            </div>
          </Field>
          <p className="text-xs text-muted-foreground">Customers only see “In Stock” or “Out of Stock”.</p>
          <Button size="touch" onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save inventory"}</Button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Tab 3: Orders ---------- */

type OrderRow = {
  id: string; full_name: string; email: string | null; phone: string; street: string; area: string; city: string;
  postal_code: string; total_pkr: number; transaction_id: string | null; payment_status: string; status: string;
  payment_method: string; sender_name: string | null; sender_account: string | null;
  created_at: string; items: unknown;
};

const PAYMENT_STATUSES = ["Pending (COD)", "Submitted (Pending Verification)", "Pending Verification", "Verified", "Rejected", "Paid (COD)"];
const ORDER_STATUSES = ["Pending", "Processing", "Dispatched", "Shipped", "Delivered", "Cancelled"];

function Orders() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from("shop_orders").select("*").order("created_at", { ascending: false });
    setOrders((data ?? []) as OrderRow[]);
  }, []);
  useEffect(() => void load(), [load]);

  const update = async (id: string, patch: Partial<Pick<OrderRow, "payment_status" | "status">>) => {
    const { error } = await supabase.from("shop_orders").update(patch).eq("id", id);
    if (error) toast.error("Could not update the order.");
    else setOrders((o) => o.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  };

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold">Order History</h2>
      {orders.length === 0 ? <p className="text-sm text-muted-foreground">No orders yet.</p> : null}
      {orders.map((o) => {
        const items = Array.isArray(o.items) ? (o.items as { product_name: string; quantity: number; size: string; shape: string; finish: string }[]) : [];
        return (
          <article key={o.id} className="rounded-md border border-border bg-card p-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <p className="font-bold">#{o.id.slice(0, 8)} · {o.full_name}</p>
              <p className="font-bold">{formatPKR(o.total_pkr)}</p>
            </div>
            <p className="text-muted-foreground">{new Date(o.created_at).toLocaleString()} · {o.email ?? ""} · {o.phone}</p>
            <p className="text-muted-foreground">{o.street}, {o.area}, {o.city} {o.postal_code}</p>
            <ul className="mt-2 list-disc pl-5">
              {items.map((i, k) => <li key={k}>{i.product_name} × {i.quantity} — {i.size}, {i.shape}, {i.finish}</li>)}
            </ul>
            <p className="mt-2">Method: <strong>{o.payment_method}</strong></p>
            <p>Sender: <strong>{o.sender_name ?? "—"}</strong> · {o.sender_account ?? "—"}</p>
            <p>TRX ID: <span className="font-mono">{o.transaction_id ?? "— (COD)"}</span> · Status: <strong>{o.payment_status}</strong></p>
            <div className="mt-3 flex flex-wrap gap-3">
              <Button size="touch" disabled={o.payment_status === "Verified"} onClick={() => void update(o.id, { payment_status: "Verified" })}>Approve Payment</Button>
              <Button size="touch" variant="outline" disabled={o.payment_status === "Rejected"} onClick={() => void update(o.id, { payment_status: "Rejected" })}>Reject Payment</Button>
              <label className="flex items-center gap-2">Payment
                <select value={o.payment_status} onChange={(e) => void update(o.id, { payment_status: e.target.value })} className="min-h-12 rounded-md border border-input bg-background px-2">
                  {PAYMENT_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2">Delivery
                <select value={o.status} onChange={(e) => void update(o.id, { status: e.target.value })} className="min-h-12 rounded-md border border-input bg-background px-2">
                  {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/* ---------- Tab 4: Customers ---------- */

type Customer = { id: string; full_name: string | null; username: string | null; email: string | null; signed_in: boolean; last_seen_at: string | null };
type CustomerOrder = {
  user_id: string;
  id: string;
  full_name: string;
  street: string;
  area: string;
  city: string;
  postal_code: string;
  phone: string;
  items: unknown;
  total_pkr: number;
  status: string;
  payment_method: string;
  payment_status: string;
  transaction_id: string | null;
  created_at: string;
};

function liveStatus(c: Customer) {
  if (!c.signed_in) return "Logged Out";
  const recent = c.last_seen_at && Date.now() - new Date(c.last_seen_at).getTime() < 3 * 60 * 1000;
  return recent ? "Logged In" : "Offline";
}

function Customers() {
  const { user } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [banned, setBanned] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: p }, { data: o }, { data: b }] = await Promise.all([
      supabase.from("profiles").select("id,full_name,username,email,signed_in,last_seen_at").order("created_at", { ascending: false }),
      supabase
        .from("shop_orders")
        .select("id,user_id,full_name,street,area,city,postal_code,phone,items,total_pkr,status,payment_method,payment_status,transaction_id,created_at")
        .order("created_at", { ascending: false }),
      supabase.from("customer_bans").select("user_id"),
    ]);
    setCustomers((p ?? []).filter((c) => c.id !== user?.id));
    setOrders((o ?? []) as CustomerOrder[]);
    setBanned(new Set((b ?? []).map((r) => r.user_id)));
  }, [user?.id]);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 60000);
    return () => window.clearInterval(t);
  }, [load]);

  const toggleBan = async (id: string) => {
    const { error } = banned.has(id)
      ? await supabase.from("customer_bans").delete().eq("user_id", id)
      : await supabase.from("customer_bans").insert({ user_id: id });
    if (error) toast.error("Could not change ban status.");
    else {
      toast.success(banned.has(id) ? "Customer unbanned." : "Customer banned.");
      void load();
    }
  };

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold">Customers & Account Management</h2>
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-secondary">
            <tr>
              <th className="p-3">Account name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Live status</th>
              <th className="p-3">Orders</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => {
              const mine = orders.filter((o) => o.user_id === c.id);
              const isBanned = banned.has(c.id);
              return (
                <Fragment key={c.id}>
                  <tr className="border-t border-border">
                    <td className="p-3 font-medium">{c.full_name || c.username || "—"}{c.username ? <span className="block text-xs text-muted-foreground">@{c.username}</span> : null}</td>
                    <td className="p-3">{c.email ?? "—"}</td>
                    <td className="p-3">{isBanned ? "Banned" : liveStatus(c)}</td>
                    <td className="p-3">{mine.length}</td>
                    <td className="flex flex-wrap gap-2 p-3">
                      <Button size="touch" variant="outline" onClick={() => setOpen(open === c.id ? null : c.id)} disabled={!mine.length} aria-expanded={open === c.id}>
                        Order details ({mine.length})
                      </Button>
                      <Button size="touch" variant={isBanned ? "outline" : "destructive"} onClick={() => void toggleBan(c.id)}>
                        {isBanned ? "Unban" : "Ban"}
                      </Button>
                    </td>
                  </tr>
                  {open === c.id ? (
                    <tr key={`${c.id}-d`} className="bg-secondary/50">
                      <td colSpan={5} className="p-3">
                        <div className="space-y-3">
                          {mine.map((o) => {
                            const items = Array.isArray(o.items)
                              ? (o.items as { product_name?: string; quantity?: number; size?: string; custom_mm?: string | null; shape?: string; finish?: string }[])
                              : [];
                            return (
                              <article key={o.id} className="border-b border-border pb-3 last:border-0 last:pb-0">
                                <p className="font-semibold">#{o.id.slice(0, 8)} · {new Date(o.created_at).toLocaleString("en-PK")}</p>
                                <p className="text-muted-foreground">{o.full_name} · {o.phone} · {o.street}, {o.area}, {o.city} {o.postal_code}</p>
                                <ul className="my-1 list-disc pl-5">
                                  {items.map((item, index) => (
                                    <li key={`${o.id}-${index}`}>
                                      {item.product_name ?? "Nail set"} × {item.quantity ?? 1} · {item.size ?? "Size"}{item.custom_mm ? ` (${item.custom_mm})` : ""} · {item.shape ?? ""} · {item.finish ?? ""}
                                    </li>
                                  ))}
                                </ul>
                                <p>{formatPKR(o.total_pkr)} · {o.payment_method} / {o.payment_status} · Order: {o.status}</p>
                                <p>TRX ID: <span className="font-mono">{o.transaction_id ?? "—"}</span></p>
                              </article>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
