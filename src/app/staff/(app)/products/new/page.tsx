import { getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { fieldOn } from "@/lib/perms";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProductForm } from "../ProductForm";

export default async function NewProduct() {
  const user = await requirePerm("internal", "products", 2);
  const t = await getTranslations("products");
  const { cats, vat } = await readAs(user, async (tx) => {
    const cats = await tx`select id, name, vat_type from app.categories where deleted_at is null order by sort, name`;
    const [s] = await tx`select app.setting_num('vat_rate', 0.12) as rate, app.setting_bool('prices_include_vat', true) as incl`;
    return { cats, vat: { rate: Number(s.rate), included: s.incl !== false } };
  });
  return (
    <>
      <PageHeader title={t("add")} back="/staff/products" />
      <ProductForm product={null} categories={cats.map((c) => ({ id: String(c.id), name: String(c.name), vatType: String(c.vat_type) }))} vat={vat}
        showPrice={fieldOn(user.perms, "price")} showCost={fieldOn(user.perms, "cost")} canEdit />
    </>
  );
}
