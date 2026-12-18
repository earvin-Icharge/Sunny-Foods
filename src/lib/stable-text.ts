/**
 * One text for a value, the same every time the same content is given: object keys in order, a form as its fields,
 * a file as its name, size and type. Used to tell "the same save again" from "another save" (one key per save,
 * rule #67/#85). Works in the browser and on the server.
 * fileTime: also use a file's "last changed" time (true in the browser only: the server does not get that time).
 */
export function stableText(value: unknown, fileTime = false): string {
  const seen = new Set<object>();
  const walk = (v: unknown): unknown => {
    if (v === null || typeof v === "string" || typeof v === "boolean") return v;
    if (v === undefined) return ["~undefined"];
    if (typeof v === "number") return Number.isFinite(v) ? v : ["~number", String(v)];
    if (typeof v === "bigint") return ["~bigint", String(v)];
    if (typeof v === "function" || typeof v === "symbol") return ["~" + typeof v];
    if (v instanceof Date) return ["~date", v.getTime()];
    // an empty file box of a form gets a new "last changed" time on every try: its time is not part of the content
    if (typeof File !== "undefined" && v instanceof File) return ["~file", v.name, v.size, v.type, fileTime && v.size > 0 ? v.lastModified : 0];
    if (typeof Blob !== "undefined" && v instanceof Blob) return ["~blob", v.size, v.type];
    if (typeof FormData !== "undefined" && v instanceof FormData) return ["~form", Array.from(v.entries()).map(([k, x]) => [k, walk(x)])];
    if (seen.has(v as object)) return ["~again"];
    seen.add(v as object);
    if (Array.isArray(v)) return v.map(walk);
    if (v instanceof Map) return ["~map", Array.from(v.entries()).map(([k, x]) => [walk(k), walk(x)])];
    if (v instanceof Set) return ["~set", Array.from(v.values()).map(walk)];
    const o = v as Record<string, unknown>;
    return ["~object", Object.keys(o).sort().map((k) => [k, walk(o[k])])];
  };
  return JSON.stringify(walk(value));
}
