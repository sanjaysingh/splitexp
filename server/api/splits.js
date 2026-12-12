import limits from "../../shared/limits.js";
import validation from "../../shared/validation.js";

const { validateName, validateSplit } = validation;
import { getLiveSplit, insertSplit, updateSplit } from "../db/splits.js";
import { json } from "../http.js";
import { isSplitId } from "../ids.js";
import { rejectForeignApiRequest } from "../security.js";

async function readJson(request) {
  const length = Number(request.headers.get("content-length") || "0");
  if (length > limits.MAX_DATA_BYTES + 512) {
    return { error: json({ error: "Payload too large" }, 413) };
  }
  try {
    const body = await request.json();
    return { body };
  } catch {
    return { error: json({ error: "Invalid JSON" }, 400) };
  }
}

export async function handleApi(request, env, url) {
  const rejected = rejectForeignApiRequest(request, url);
  if (rejected) {
    return rejected;
  }

  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/api/splits" && request.method === "POST") {
    const parsed = await readJson(request);
    if (parsed.error) {
      return parsed.error;
    }
    const name = validateName(parsed.body?.name);
    if (!name) {
      return json({ error: "A split name is required" }, 400);
    }
    const split = await insertSplit(env, name);
    console.log(JSON.stringify({ message: "created split", id: split.id }));
    return json(split, 201);
  }

  const match = path.match(/^\/api\/splits\/([^/]+)$/);
  if (!match) {
    return json({ error: "Not found" }, 404);
  }

  const id = decodeURIComponent(match[1]);
  if (!isSplitId(id)) {
    return json({ error: "Invalid split id" }, 400);
  }

  if (request.method === "GET") {
    const result = await getLiveSplit(env, id);
    if (result.status === "expired") {
      return json({ error: "This split has expired" }, 410);
    }
    if (result.status !== "ok") {
      return json({ error: "Split not found" }, 404);
    }
    return json(result.split);
  }

  if (request.method === "PUT") {
    const parsed = await readJson(request);
    if (parsed.error) {
      return parsed.error;
    }
    const split = validateSplit(parsed.body);
    if (!split) {
      return json({ error: "Invalid split payload" }, 400);
    }
    if (split.tooLarge) {
      return json({ error: "This split exceeds the 2KB data limit" }, 413);
    }
    const existing = await getLiveSplit(env, id);
    if (existing.status === "expired") {
      return json({ error: "This split has expired" }, 410);
    }
    if (existing.status !== "ok") {
      return json({ error: "Split not found" }, 404);
    }
    await updateSplit(env, id, split.people, split.expenses);
    return json({
      id,
      name: existing.split.name,
      people: split.people,
      expenses: split.expenses,
      createdAt: existing.split.createdAt,
      expiresAt: existing.split.expiresAt
    });
  }

  return json({ error: "Method not allowed" }, 405);
}
