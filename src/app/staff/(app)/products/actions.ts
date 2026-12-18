"use server";
import { randomUUID } from "node:crypto";
import { runAction, UserError } from "@/lib/actions";
import { keyedAction } from "@/lib/save-key";
import { asSystem } from "@/lib/db";
import { PUBLIC_BUCKET, removePublicFiles, signedPublicUpload, uploadFile } from "@/lib/storage";
import { MAX_PHOTO_MB, PHOTO_TYPES } from "./photos";

function str(fd: FormData, k: string) { const v = fd.get(k); return v === null || v === "" ? null : String(v); }
function num(fd: FormData, k: string) { const v = str(fd, k); return v === null ? null : Number(v); }

/** Create or update a product (Spec 7.2). Price/cost only saved when the user may see them. */
export const saveProduct = keyedAction(async function saveProduct(id: string | null, fd: FormData) {
  return runAction({ area: "internal", module: "products", level: id ? 3 : 2, revalidate: ["/staff/products"], audit: { table: "products", id: (d: string) => d } }, async (tx, u) => {
    const photo = fd.get("photo") as File | null;
    const packPhoto = fd.get("packing_photo") as File | null;
    const photoPath = photo && photo.size > 0 ? await uploadFile(photo, "products", { public: true }) : undefined;
    const packPath = packPhoto && packPhoto.size > 0 ? await uploadFile(packPhoto, "packing", { public: true }) : undefined;
    const row: Record<string, unknown> = {
      sku: str(fd, "sku"), name: str(fd, "name"), name_zh_hans: str(fd, "name_zh_hans"), name_zh_hant: str(fd, "name_zh_hant"), name_tl: str(fd, "name_tl"),
      description: str(fd, "description"), category_id: str(fd, "category_id"), unit: str(fd, "unit") ?? "pack",
      pack_weight_g: num(fd, "pack_weight_g"), low_stock_level: num(fd, "low_stock_level") ?? 0,
      storage: str(fd, "storage") ?? "frozen", vat_type: str(fd, "vat_type") ?? "vatable", active: fd.get("active") === "on",
      packing_instruction: str(fd, "packing_instruction"), packing_instruction_zh_hans: str(fd, "packing_instruction_zh_hans"),
      packing_instruction_zh_hant: str(fd, "packing_instruction_zh_hant"), packing_instruction_tl: str(fd, "packing_instruction_tl"),
    };
    if (!row.sku || !row.name) throw new UserError("SKU and name are required.");
    if (u.perms.fields.price === "on" && fd.has("default_price")) row.default_price = num(fd, "default_price") ?? 0;
    if (u.perms.fields.cost === "on" && fd.has("cost")) row.cost = num(fd, "cost");
    if (photoPath) row.photo_path = photoPath;
    if (packPath) row.packing_photo_path = packPath;
    // "Cut from" (0.13.0): which raw meat or sauce Pack meat makes this product from
    if (fd.has("raw_item_id")) row.raw_item_id = str(fd, "raw_item_id");
    if (id) {
      await tx`update app.products set ${tx(row)} where id = ${id}`;
      return id;
    }
    const [r] = await tx`insert into app.products ${tx(row)} returning id`;
    return String(r.id);
  });
});

// ---------------------------------------------------------------- saved pictures of a product (migration 0042)
// A product keeps every picture it has shown (app.product_photos, filled by the database itself whenever
// products.photo_path changes); the picture that is shown is products.photo_path. A new picture goes from the
// browser straight to the picture storage with a one-time ticket; step 2 checks what arrived (lessons L-031, OH-009).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PHOTO_BYTES = MAX_PHOTO_MB * 1024 * 1024;
const PHOTO_FILE = /^products\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

/** Step 1: checks the right to change this product, then gives a one-time ticket into the product's own picture folder. */
export const startProductPhoto = keyedAction(async function startProductPhoto(productId: string, file: { type: string; size: number }) {
  return runAction({ area: "internal", module: "products", level: 3, noKey: "only hands out a one-time upload link, which must not be stored; it saves no row" }, async (tx) => {
    const ext = PHOTO_TYPES[String(file?.type)];
    if (!ext) throw new UserError("Use a JPG, PNG or WebP photo.");
    if (!(Number(file.size) > 0) || Number(file.size) > MAX_PHOTO_BYTES) throw new UserError(`The file is too big (max ${MAX_PHOTO_MB} MB).`);
    if (!UUID.test(String(productId))) throw new UserError("Product not found.");
    const [p] = await tx`select id from app.products where id = ${productId} and deleted_at is null`;
    if (!p) throw new UserError("Product not found.");
    try {
      return await signedPublicUpload(`products/${productId}/${randomUUID()}.${ext}`);
    } catch (e) {
      console.error("Product photo: the upload could not start", e);
      throw new UserError("The upload could not start. Please try again.");
    }
  });
});

/** Step 2: the picture named by the browser must be in this product's folder, must have arrived and must keep the rules. Then the product shows it. */
export const addProductPhoto = keyedAction(async function addProductPhoto(productId: string, path: string) {
  return runAction({ area: "internal", module: "products", level: 3, revalidate: ["/staff/products", `/staff/products/${productId}`], audit: { table: "products", id: () => productId } }, async (tx) => {
    if (!UUID.test(String(productId)) || !PHOTO_FILE.test(String(path)) || !path.startsWith(`products/${productId}/`)) {
      throw new UserError("This photo does not belong to this product. Please choose the file again.");
    }
    // read from the storage's own list of files (never trust what the browser says about the file)
    const [o] = await asSystem((sys) => sys`select (metadata->>'size')::bigint as size, metadata->>'mimetype' as type
      from storage.objects where bucket_id = ${PUBLIC_BUCKET} and name = ${path}`);
    if (!o) throw new UserError("The file did not arrive. Please try again.");
    if (!(Number(o.size) > 0) || Number(o.size) > MAX_PHOTO_BYTES || !PHOTO_TYPES[String(o.type)]) {
      await removePublicFiles([path]);
      throw new UserError(`The photo must be a JPG, PNG or WebP file, up to ${MAX_PHOTO_MB} MB.`);
    }
    // the database saves the picture in the product's saved pictures by itself (trigger products_keep_photo)
    const done = await tx`update app.products set photo_path = ${"public:" + path} where id = ${productId} and deleted_at is null returning id`;
    if (done.length !== 1) throw new UserError("Product not found.");
    return productId;
  });
});

/** Shows one of the product's saved pictures (the others stay saved). */
export const chooseProductPhoto = keyedAction(async function chooseProductPhoto(productId: string, photoId: string) {
  return runAction({ area: "internal", module: "products", level: 3, revalidate: ["/staff/products", `/staff/products/${productId}`], audit: { table: "products", id: () => productId } }, async (tx) => {
    if (!UUID.test(String(productId)) || !UUID.test(String(photoId))) throw new UserError("This photo is not saved for this product.");
    const [ph] = await tx`select path from app.product_photos where id = ${photoId} and product_id = ${productId} and deleted_at is null`;
    if (!ph) throw new UserError("This photo is not saved for this product.");
    const done = await tx`update app.products set photo_path = ${String(ph.path)} where id = ${productId} and deleted_at is null returning id`;
    if (done.length !== 1) throw new UserError("Product not found.");
    return productId;
  });
});

export const setArchived = keyedAction(async function setArchived(id: string, archived: boolean) {
  return runAction({ area: "internal", module: "products", level: 3, revalidate: ["/staff/products"], audit: { table: "products", id: () => id } }, async (tx) => {
    await tx`update app.products set archived_at = ${archived ? new Date() : null}, active = ${!archived} where id = ${id}`;
    return id;
  });
});

/** Packaging recipe line (materials per 1 unit sold). */
// stage (0.13.0): "pack" = used at Pack meat, "order" = used when an order is packed. A material is in one part only.
export const saveRecipeLine = keyedAction(async function saveRecipeLine(productId: string, materialId: string, qtyPerUnit: number, stage: "pack" | "order") {
  return runAction({ area: "internal", module: "products", level: 3, revalidate: [`/staff/products/${productId}`] }, async (tx) => {
    if (!(qtyPerUnit > 0)) throw new UserError("Quantity must be more than 0.");
    if (stage !== "pack" && stage !== "order") throw new UserError("Invalid kind.");
    const [ex] = await tx`select id from app.product_packaging where product_id = ${productId} and material_id = ${materialId} and deleted_at is null`;
    if (ex) await tx`update app.product_packaging set qty_per_unit = ${qtyPerUnit}, stage = ${stage} where id = ${ex.id as string}`;
    else await tx`insert into app.product_packaging (product_id, material_id, qty_per_unit, stage) values (${productId}, ${materialId}, ${qtyPerUnit}, ${stage})`;
    return null;
  });
});

export const removeRecipeLine = keyedAction(async function removeRecipeLine(lineId: string) {
  return runAction({ area: "internal", module: "products", level: 3, revalidate: ["/staff/products"] }, async (tx) => {
    await tx`update app.product_packaging set deleted_at = now() where id = ${lineId}`;
    return null;
  });
});

export const saveMaterial = keyedAction(async function saveMaterial(id: string | null, fd: FormData) {
  return runAction({ area: "internal", module: "products", level: id ? 3 : 2, revalidate: ["/staff/products/materials"] }, async (tx, u) => {
    const photo = fd.get("photo") as File | null;
    const row: Record<string, unknown> = {
      code: str(fd, "code"), name: str(fd, "name"), name_zh_hans: str(fd, "name_zh_hans"), name_zh_hant: str(fd, "name_zh_hant"),
      name_tl: str(fd, "name_tl"), unit: str(fd, "unit") ?? "pc", low_stock_level: num(fd, "low_stock_level") ?? 0, active: fd.get("active") !== "off",
    };
    if (!row.code || !row.name) throw new UserError("Code and name are required.");
    if (u.perms.fields.cost === "on" && fd.has("cost")) row.cost = num(fd, "cost");
    if (photo && photo.size > 0) row.photo_path = await uploadFile(photo, "materials", { public: true });
    if (id) { await tx`update app.packaging_materials set ${tx(row)} where id = ${id}`; return id; }
    const [r] = await tx`insert into app.packaging_materials ${tx(row)} returning id`;
    return String(r.id);
  });
});

/** Raw meat and sauce (0.13.0): stocked in kg, cut into packs in Pack meat. */
export const saveRawItem = keyedAction(async function saveRawItem(id: string | null, fd: FormData) {
  return runAction({ area: "internal", module: "products", level: id ? 3 : 2, revalidate: ["/staff/products/raw"] }, async (tx) => {
    const kind = str(fd, "kind") ?? "meat";
    const storage = str(fd, "storage") ?? "frozen";
    const row: Record<string, unknown> = {
      code: str(fd, "code"), name: str(fd, "name"), name_zh_hans: str(fd, "name_zh_hans"), name_zh_hant: str(fd, "name_zh_hant"),
      name_tl: str(fd, "name_tl"), kind, storage, low_stock_level: num(fd, "low_stock_level") ?? 0, active: fd.get("active") !== "off",
    };
    if (!row.code || !row.name) throw new UserError("Code and name are required.");
    if (!["meat", "sauce"].includes(kind) || !["frozen", "chilled", "room"].includes(storage)) throw new UserError("Invalid kind.");
    if (id) { await tx`update app.raw_items set ${tx(row)} where id = ${id}`; return id; }
    const [r] = await tx`insert into app.raw_items ${tx(row)} returning id`;
    return String(r.id);
  });
});

export const saveCategory = keyedAction(async function saveCategory(id: string | null, fd: FormData) {
  return runAction({ area: "internal", module: "products", level: id ? 3 : 2, revalidate: ["/staff/products"] }, async (tx, u) => {
    const row: Record<string, unknown> = {
      name: str(fd, "name"), name_zh_hans: str(fd, "name_zh_hans"), name_zh_hant: str(fd, "name_zh_hant"), name_tl: str(fd, "name_tl"),
      sort: num(fd, "sort") ?? 100, vat_type: str(fd, "vat_type") ?? "vatable",
    };
    // "given free as sauce packs": only the Owner's form has this box (the database refuses anyone else)
    if (u.roleKey === "owner" && fd.has("is_sauce_shown")) row.is_sauce = fd.get("is_sauce") === "on";
    if (!row.name) throw new UserError("Name is required.");
    if (id) { await tx`update app.categories set ${tx(row)} where id = ${id}`; return id; }
    const [r] = await tx`insert into app.categories ${tx(row)} returning id`;
    return String(r.id);
  });
});
