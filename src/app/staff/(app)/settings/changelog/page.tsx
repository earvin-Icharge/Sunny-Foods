import fs from "node:fs";
import path from "node:path";
import { getLocale, getTranslations } from "next-intl/server";
import { requireArea } from "@/lib/auth";
import { PageHeader } from "@/components/ui/PageHeader";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("whatsNew") };
}

/** Renders /CHANGELOG.md: "## " = version heading, "### " = sub-heading, "- " = bullet. */
function render(md: string) {
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = (k: number) => { if (list.length) { out.push(<ul key={`l${k}`} className="mb-3 ml-5 list-disc">{list.map((x, i) => <li key={i}>{x}</li>)}</ul>); list = []; } };
  let started = false; // text before the first version heading is a note for the developers, not shown
  md.split("\n").forEach((line, i) => {
    const l = line.trimEnd();
    if (l.startsWith("## ")) started = true;
    if (!started) return;
    if (l.startsWith("- ") || l.startsWith("* ")) { list.push(l.slice(2).replace(/\*\*/g, "")); return; }
    flush(i);
    if (l.startsWith("## ")) out.push(<h2 key={i} className="mt-5 text-xl font-bold">{l.slice(3)}</h2>);
    else if (l.startsWith("### ")) out.push(<h3 key={i} className="mt-3 font-bold">{l.slice(4)}</h3>);
    else if (l.startsWith("# ")) return;
    else if (l.trim()) out.push(<p key={i} className="mb-2">{l.replace(/\*\*/g, "")}</p>);
  });
  flush(-1);
  return out;
}

export default async function Changelog() {
  await requireArea("internal");
  const t = await getTranslations("settings");
  // English notes: /CHANGELOG.md. Other languages: messages/<language>/changelog.md, the same versions
  // (npm run lint fails when a version is missing in a language: scripts/check-changelog-texts.mjs).
  const locale = await getLocale();
  const file = locale === "en" ? "CHANGELOG.md" : path.join("messages", locale, "changelog.md");
  let md = "";
  try { md = fs.readFileSync(path.join(process.cwd(), file), "utf8"); }
  catch (e) { console.error(`What's new: cannot read ${file}`, e); }
  const version = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
  return (
    <>
      <PageHeader title={t("whatsNew")} subtitle={`${t("version")}: ${version.slice(0, 7)}`} back="/staff/settings" />
      <div className="card" data-notes>{md ? render(md) : <p className="text-brown/60">{t("noChangelog")}</p>}</div>
    </>
  );
}
