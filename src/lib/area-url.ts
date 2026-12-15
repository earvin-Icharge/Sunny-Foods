import "server-only";
import { headers } from "next/headers";
import { AREAS, areaFromSubdomain, type Area } from "./areas";

/**
 * Start address of one of the three apps, as seen from the current request:
 * its own subdomain on the live site (app. / order. / agent.), a path on an address without subdomains.
 * No trailing slash, so a page can be added: `${await areaBase("internal")}/agents`.
 */
export async function areaBase(area: Area): Promise<string> {
  const host = (await headers()).get("host") ?? "";
  if (areaFromSubdomain(host)) return `https://${AREAS[area].subdomain}.${host.split(".").slice(1).join(".")}`;
  return AREAS[area].prefix;
}
