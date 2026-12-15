import { NextResponse } from "next/server";
import { getReadySession } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { getLocale } from "next-intl/server";
import { notifyText } from "@/lib/notify-text";

// Latest notifications for the bell (own rows only — RLS).
export async function GET() {
  const s = await getReadySession();
  if (!s) return NextResponse.json({ items: [], unread: 0 }, { status: 401 });
  const data = await asUser(s, async (tx) => {
    const items = await tx`select id, kind, title, body, link, data, read_at, created_at from app.notifications
                           where user_id = ${s.id} order by created_at desc limit 30`;
    const [c] = await tx`select count(*)::int as n from app.notifications where user_id = ${s.id} and read_at is null`;
    return { items, unread: c.n };
  });
  // titles in the reader's chosen language (0031)
  const locale = await getLocale();
  const items = data.items.map((n) => ({ ...n, ...notifyText(locale, { title: n.title as string, body: n.body as string | null, data: n.data }) }));
  return NextResponse.json({ items, unread: data.unread });
}
