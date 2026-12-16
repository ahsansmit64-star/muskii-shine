import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useState, type ChangeEvent } from "react";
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
import { SHAPES } from "@/lib/shop-types";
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
type EditableProduct = {
  id: string; name: string; description: string; price_pkr: number; sizes: string[]; shapes: string[];
  colors: string[]; image_urls: string[]; image_url: string; shape: string; finish: string; palette: string;
  source: "custom" | "built-in"; visible: boolean;
};
type ProductField = "name" | "description" | "price_pkr" | "sizes" | "shapes" | "image_urls";

function Inventory() {
  const [products, setProducts] = useState<EditableProduct[]>([]);
  const [inventory, setInventory] = useState<Record<string, InvRow>>({});
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState<EditableProduct | null>(null);
  const [changed, setChanged] = useState<Set<ProductField>>(new Set());
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const load = useCallback(async () => {
    const [{ data: custom }, { data: overrides }, { data: stock }] = await Promise.all([
      supabase.from("custom_products").select("*").order("created_at", { ascending: false }),
      supabase.from("product_catalog_overrides").select("*"),
      supabase.from("product_inventory").select("*"),
    ]);
    const overrideMap = new Map((overrides ?? []).map((entry) => [entry.product_ref, entry]));
    const customRows: EditableProduct[] = (custom ?? []).map((entry) => ({
      id: entry.id, name: entry.name, description: entry.description, price_pkr: entry.price_pkr,
      sizes: entry.sizes, shapes: entry.shape_options, colors: entry.colors, image_urls: entry.image_urls,
      image_url: entry.image_urls[0] ?? "", shape: entry.shape_options[0] ?? "", finish: entry.finish,
      palette: entry.colors[0] ?? "nude", source: "custom", visible: true,
    }));
    const builtInRows: EditableProduct[] = MOCK_PRODUCTS.map((base) => {
      const saved = overrideMap.get(base.id);
      return {
        ...base, name: saved?.name ?? base.name, description: saved?.description ?? base.description,
        price_pkr: saved?.price_pkr ?? base.price_pkr, sizes: saved?.sizes ?? [], shapes: saved?.shapes ?? [],
        image_urls: saved?.image_urls?.length ? saved.image_urls : [base.image_url],
        image_url: saved?.image_urls?.[0] ?? base.image_url, shape: saved?.shapes?.[0] ?? "",
        source: "built-in", visible: saved?.is_active ?? true,
      };
    });
    setProducts([...customRows, ...builtInRows]);
    setInventory(Object.fromEntries((stock ?? []).map((entry) => [entry.product_ref, entry])));
  }, []);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    const chosen = products.find((product) => product.id === selected) ?? null;
    setDraft(chosen ? { ...chosen, sizes: [...chosen.sizes], shapes: [...chosen.shapes], image_urls: [...chosen.image_urls] } : null);
    setChanged(new Set());
  }, [products, selected]);

  const row = inventory[selected] ?? { product_ref: selected, stock: null, oos_sizes: [], oos_colors: [] };
  const photos = draft?.image_urls.length ? draft.image_urls : draft?.image_url ? [draft.image_url] : [];
  const updateProduct = (field: ProductField, value: string | number | string[]) => {
    setDraft((current) => current ? { ...current, [field]: value } : current);
    setChanged((current) => new Set(current).add(field));
  };
  const toggle = (list: string[], value: string) => list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

  const addPhotos = async (files: FileList | null) => {
    if (!files || !draft) return;
    const accepted = Array.from(files).filter((file) => file.type.startsWith("image/") && file.size <= 5 * 1024 * 1024);
    const room = Math.max(0, 6 - photos.length);
    if (accepted.length > room) toast.info("Up to 6 product photos can be saved.");
    const appended = await Promise.all(accepted.slice(0, room).map(resizeImage));
    if (appended.length) updateProduct("image_urls", [...photos, ...appended]);
  };

  const save = async () => {
    if (!draft || !selected) return;
    if (changed.has("name") && draft.name.trim().length < 2) return void toast.error("Product name must have at least two characters.");
    if (changed.has("price_pkr") && (!Number.isInteger(draft.price_pkr) || draft.price_pkr < 100)) return void toast.error("Enter a valid product price.");
    setSaving(true);
    let error = null;
    if (changed.size > 0) {
      if (draft.source === "custom") {
        const patch: { name?: string; description?: string; price_pkr?: number; sizes?: string[]; shape_options?: string[]; shape?: string; image_urls?: string[] } = {};
        if (changed.has("name")) patch["name"] = draft.name.trim().slice(0, 100);
        if (changed.has("description")) patch["description"] = draft.description.trim().slice(0, 1000);
        if (changed.has("price_pkr")) patch["price_pkr"] = draft.price_pkr;
        if (changed.has("sizes")) patch["sizes"] = draft.sizes;
        if (changed.has("shapes")) { patch["shape_options"] = draft.shapes; patch["shape"] = draft.shapes[0] ?? ""; }
        if (changed.has("image_urls")) patch["image_urls"] = draft.image_urls;
        const result = await supabase.from("custom_products").update(patch).eq("id", selected);
        error = result.error;
      } else {
        const patch: { product_ref: string; name: string; description: string; price_pkr: number; sizes: string[]; shapes: string[]; image_urls: string[]; is_active: boolean } = {
          product_ref: selected, name: draft.name, description: draft.description, price_pkr: draft.price_pkr,
          sizes: draft.sizes, shapes: draft.shapes, image_urls: draft.image_urls, is_active: true,
        };
        for (const field of changed) {
          if (field === "name") patch["name"] = draft.name.trim().slice(0, 100);
          if (field === "description") patch["description"] = draft.description.trim().slice(0, 1000);
          if (field === "price_pkr") patch["price_pkr"] = draft.price_pkr;
          if (field === "sizes") patch["sizes"] = draft.sizes;
          if (field === "shapes") patch["shapes"] = draft.shapes;
          if (field === "image_urls") patch["image_urls"] = draft.image_urls;
        }
        const result = await supabase.from("product_catalog_overrides").upsert(patch);
        error = result.error;
      }
    }
    if (!error) {
      const result = await supabase.from("product_inventory").upsert({ ...row, updated_at: new Date().toISOString() });
      error = result.error;
    }
    setSaving(false);
    if (error) return void toast.error("Could not save the product changes.");
    toast.success("Product and inventory saved.");
    await load();
    await refreshCatalog();
  };

  const removeProduct = async () => {
    if (!draft) return;
    setSaving(true);
    const removed = draft.source === "custom"
      ? await supabase.from("custom_products").delete().eq("id", selected)
      : await supabase.from("product_catalog_overrides").upsert({ product_ref: selected, name: draft.name, description: draft.description, price_pkr: draft.price_pkr, sizes: draft.sizes, shapes: draft.shapes, image_urls: draft.image_urls, is_active: false });
    if (removed.error) { setSaving(false); return void toast.error("Could not remove this product from the store."); }
    if (draft.source === "custom") await supabase.from("product_inventory").delete().eq("product_ref", selected);
    setSaving(false);
    setDeleteOpen(false);
    setSelected("");
    toast.success("Product removed from the store.");
    await load();
    await refreshCatalog();
  };

  const selectedProduct = products.find((product) => product.id === selected);
  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-lg font-bold">Customize products & inventory</h2>
      <select aria-label="Choose a product to customize" value={selected} onChange={(event) => setSelected(event.target.value)} className="min-h-12 w-full rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Choose a product…</option>
        {products.map((product) => <option key={product.id} value={product.id}>{product.name}{product.visible ? "" : " (removed from store)"}</option>)}
      </select>
      {draft && selectedProduct ? (
        <div className="grid gap-6 border-t border-border pt-4 lg:grid-cols-2">
          <div className="space-y-4">
            <h3 className="font-semibold">Product details</h3>
            <Field label="Product name"><Input value={draft.name} maxLength={100} onChange={(event) => updateProduct("name", event.target.value)} /></Field>
            <Field label="Description"><Textarea value={draft.description} maxLength={1000} onChange={(event) => updateProduct("description", event.target.value)} /></Field>
            <Field label="Price (PKR)"><Input inputMode="numeric" value={String(draft.price_pkr)} onChange={(event) => updateProduct("price_pkr", Number(event.target.value.replace(/\D/g, "")))} /></Field>
            <Field label="Available sizes (optional)"><div className="flex flex-wrap gap-2">{ADD_PRODUCT_SIZES.map((option) => <Button key={option} type="button" size="touch" variant={draft.sizes.includes(option) ? "secondary" : "outline"} onClick={() => updateProduct("sizes", toggle(draft.sizes, option))}>{option}</Button>)}</div></Field>
            <Field label="Available shapes (optional)"><div className="flex flex-wrap gap-2">{SHAPES.map((option) => <Button key={option} type="button" size="touch" variant={draft.shapes.includes(option) ? "secondary" : "outline"} onClick={() => updateProduct("shapes", toggle(draft.shapes, option))}>{option}</Button>)}</div></Field>
            <Field label="Admin-only stock count (empty = unlimited)"><Input inputMode="numeric" value={row.stock ?? ""} onChange={(event) => { const next = event.target.value.replace(/\D/g, ""); setInventory((current) => ({ ...current, [selected]: { ...row, stock: next === "" ? null : Number(next) } })); }} /></Field>
            {draft.sizes.length ? <Field label="Mark sizes out of stock"><div className="flex flex-wrap gap-2">{draft.sizes.map((size) => <Button key={size} type="button" size="touch" variant={row.oos_sizes.includes(size) ? "destructive" : "outline"} onClick={() => setInventory((current) => ({ ...current, [selected]: { ...row, oos_sizes: toggle(row.oos_sizes, size) } }))}>{size}</Button>)}</div></Field> : null}
            {draft.colors.length ? <Field label="Mark colors out of stock"><div className="flex flex-wrap gap-2">{draft.colors.map((color) => <Button key={color} type="button" size="touch" variant={row.oos_colors.includes(color) ? "destructive" : "outline"} onClick={() => setInventory((current) => ({ ...current, [selected]: { ...row, oos_colors: toggle(row.oos_colors, color) } }))}>{color}</Button>)}</div></Field> : null}
            <p className="text-xs text-muted-foreground">Customers only see whether this product is available.</p>
          </div>
          <div className="space-y-4">
            <h3 className="font-semibold">Store preview & photos</h3>
            <article className="rounded-md border border-border bg-card p-3"><ProductGallery images={photos} name={draft.name} compact /><h4 className="mt-3 font-semibold">{draft.name}</h4><p className="mt-1 text-sm text-muted-foreground">{draft.description}</p><p className="mt-2 text-sm font-bold text-gold-deep">{formatPKR(draft.price_pkr)}</p><p className="mt-1 text-xs text-muted-foreground">{[draft.sizes.length ? `${draft.sizes.length} sizes` : "No size choices", draft.shapes.length ? draft.shapes.join(", ") : "No shape choices"].join(" · ")}</p></article>
            <div className="flex flex-wrap gap-2">{photos.map((src, index) => <div key={`${index}-${src.slice(0, 20)}`} className="relative h-20 w-20 overflow-hidden rounded-md border border-border"><img src={src} alt={`${draft.name} photo ${index + 1}`} className="h-full w-full object-cover" /><Button type="button" size="icon" variant="destructive" aria-label={`Remove photo ${index + 1}`} onClick={() => updateProduct("image_urls", photos.filter((_, photoIndex) => photoIndex !== index))} className="absolute right-0 top-0 h-7 w-7 rounded-none"><X className="h-4 w-4" aria-hidden="true" /></Button></div>)}</div>
            <label className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary">Add more photos<input type="file" accept="image/*" multiple className="sr-only" aria-label="Add more product photos" onChange={(event) => { void addPhotos(event.target.files); event.target.value = ""; }} /></label>
            <p className="text-xs text-muted-foreground">Up to 6 photos; images must be under 5 MB each.</p>
          </div>
          <div className="flex flex-wrap gap-3 lg:col-span-2">
            <Button size="touch" onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
            {!draft.visible ? <Button size="touch" variant="outline" disabled={saving} onClick={() => setProducts((current) => current.map((product) => product.id === selected ? { ...product, visible: true } : product))}>Restore to store</Button> : null}
            <Button size="touch" variant="destructive" disabled={saving} onClick={() => setDeleteOpen(true)}>Delete Product</Button>
          </div>
          <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
            <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete Product</AlertDialogTitle><AlertDialogDescription>Are you sure you want to permanently delete {draft.name}? This action cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(event) => { event.preventDefault(); void removeProduct(); }}>Confirm Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
          </AlertDialog>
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
