/** Only allow same-site relative paths as post-auth redirect targets. */
export const safeNext = (n: unknown, fallback = "/dashboard") =>
  typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : fallback;
