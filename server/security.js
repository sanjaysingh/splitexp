import { json } from "./http.js";

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "permissions-policy": "camera=(), microphone=(), geolocation=()"
};

export function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function isJsonContentType(value) {
  return typeof value === "string" && value.split(";")[0].trim().toLowerCase() === "application/json";
}

export function rejectForeignApiRequest(request, url) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");

  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return json({ error: "This API only accepts requests from this app" }, 403);
  }

  if (request.method === "GET" || request.method === "HEAD") {
    if (origin && origin !== url.origin) {
      return json({ error: "This API only accepts requests from this app" }, 403);
    }
    return null;
  }

  if (origin !== url.origin) {
    return json({ error: "This API only accepts requests from this app" }, 403);
  }

  if ((request.method === "POST" || request.method === "PUT") && !isJsonContentType(request.headers.get("content-type"))) {
    return json({ error: "Content-Type must be application/json" }, 415);
  }

  return null;
}
