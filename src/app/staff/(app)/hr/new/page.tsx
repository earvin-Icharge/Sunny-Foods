import { getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmployeeForm } from "../HrForms";
import { profileOptions } from "../load";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("newEmployee") };
}

export default async function NewEmployeePage() {
  const user = await requirePerm("internal", "hr", 2);
  const t = await getTranslations("hr");
  const profiles = await readAs(user, (tx) => profileOptions(tx, null));
  return (
    <>
      <PageHeader title={t("addEmployee")} back="/staff/hr" />
      <EmployeeForm employee={null} profiles={profiles} canEdit />
    </>
  );
}
