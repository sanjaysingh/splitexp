import { handleApi } from "./api/splits.js";
import { deleteExpiredSplits } from "./db/splits.js";
import { json } from "./http.js";
import { withSecurityHeaders } from "./security.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (error) {
        console.error(
          JSON.stringify({
            message: "api request failed",
            path: url.pathname,
            error: error instanceof Error ? error.message : String(error)
          })
        );
        return json({ error: "Internal server error" }, 500);
      }
    }
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  },
  async scheduled(_controller, env) {
    const deleted = await deleteExpiredSplits(env);
    console.log(JSON.stringify({ message: "deleted expired splits", deleted }));
  }
};
