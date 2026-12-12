const SHORT_ID_RE = /^[A-Za-z0-9]{5,8}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 8;
const MAX_PEOPLE = 200;
const MAX_EXPENSES = 2000;
const MAX_NAME_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 200;
const MAX_DATA_BYTES = 2048;
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "cache-control": "no-store"
    }
  });
}

function utf8Bytes(value) {
  return new TextEncoder().encode(value).length;
}

function isSplitId(value) {
  return typeof value === "string" && (SHORT_ID_RE.test(value) || UUID_RE.test(value));
}

function createShortId() {
  const bytes = new Uint8Array(ID_LENGTH);
  let id = "";
  while (id.length < ID_LENGTH) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte >= 248) {
        continue;
      }
      id += ID_ALPHABET[byte % ID_ALPHABET.length];
      if (id.length === ID_LENGTH) {
        break;
      }
    }
  }
  return id;
}

function validateName(rawName) {
  if (typeof rawName !== "string") {
    return null;
  }
  const name = rawName.trim();
  if (!name || name.length > MAX_NAME_LENGTH) {
    return null;
  }
  return name;
}

function validateSplit(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  if (!Array.isArray(body.people) || !Array.isArray(body.expenses)) {
    return null;
  }
  if (body.people.length > MAX_PEOPLE || body.expenses.length > MAX_EXPENSES) {
    return null;
  }

  const people = [];
  const seen = new Set();
  for (const rawName of body.people) {
    if (typeof rawName !== "string") {
      return null;
    }
    const name = rawName.trim();
    if (!name || name.length > MAX_NAME_LENGTH || seen.has(name)) {
      return null;
    }
    seen.add(name);
    people.push(name);
  }

  const expenses = [];
  for (const rawExpense of body.expenses) {
    if (!rawExpense || typeof rawExpense !== "object" || Array.isArray(rawExpense)) {
      return null;
    }
    if (typeof rawExpense.payer !== "string" || !seen.has(rawExpense.payer)) {
      return null;
    }
    if (
      typeof rawExpense.amount !== "number" ||
      !Number.isFinite(rawExpense.amount) ||
      rawExpense.amount <= 0
    ) {
      return null;
    }
    if (typeof rawExpense.description !== "string") {
      return null;
    }
    const description = rawExpense.description.trim();
    if (!description || description.length > MAX_DESCRIPTION_LENGTH) {
      return null;
    }
    if (!Array.isArray(rawExpense.sharers) || rawExpense.sharers.length === 0) {
      return null;
    }
    const sharers = [];
    const sharerSet = new Set();
    for (const sharer of rawExpense.sharers) {
      if (typeof sharer !== "string" || !seen.has(sharer) || sharerSet.has(sharer)) {
        return null;
      }
      sharerSet.add(sharer);
      sharers.push(sharer);
    }
    expenses.push({
      id: typeof rawExpense.id === "number" ? rawExpense.id : expenses.length + 1,
      payer: rawExpense.payer,
      amount: rawExpense.amount,
      description,
      sharers
    });
  }

  const payload = JSON.stringify({ people, expenses });
  if (utf8Bytes(payload) > MAX_DATA_BYTES) {
    return { tooLarge: true };
  }

  return { people, expenses, payload };
}

async function readJson(request) {
  const length = Number(request.headers.get("content-length") || "0");
  if (length > MAX_DATA_BYTES + 512) {
    return { error: json({ error: "Payload too large" }, 413) };
  }
  try {
    const body = await request.json();
    return { body };
  } catch {
    return { error: json({ error: "Invalid JSON" }, 400) };
  }
}

function publicSplit(row) {
  return {
    id: row.id,
    name: row.name,
    people: JSON.parse(row.people),
    expenses: JSON.parse(row.expenses),
    createdAt: row.created_at,
    expiresAt: row.expires_at
  };
}

async function deleteSplit(env, id) {
  await env.DB.prepare("DELETE FROM splits WHERE id = ?").bind(id).run();
}

async function deleteExpiredSplits(env, now = Date.now()) {
  const result = await env.DB.prepare("DELETE FROM splits WHERE expires_at > 0 AND expires_at <= ?")
    .bind(now)
    .run();
  return result.meta?.changes || 0;
}

async function getLiveSplit(env, id) {
  const row = await env.DB.prepare(
    "SELECT id, name, people, expenses, created_at, expires_at FROM splits WHERE id = ?"
  )
    .bind(id)
    .first();
  if (!row) {
    return { status: "missing" };
  }
  if (row.expires_at > 0 && row.expires_at <= Date.now()) {
    await deleteSplit(env, id);
    return { status: "expired" };
  }
  return { status: "ok", split: publicSplit(row) };
}

async function insertSplit(env, name) {
  const createdAt = Date.now();
  const expiresAt = createdAt + TTL_MS;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const id = createShortId();
    try {
      await env.DB.prepare(
        "INSERT INTO splits (id, name, people, expenses, created_at, expires_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
        .bind(id, name, "[]", "[]", createdAt, expiresAt, createdAt)
        .run();
      return {
        id,
        name,
        people: [],
        expenses: [],
        createdAt,
        expiresAt
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/unique|constraint/i.test(message)) {
        throw error;
      }
    }
  }
  throw new Error("Could not allocate a unique split id");
}

async function handleApi(request, env, url) {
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
    await env.DB.prepare(
      "UPDATE splits SET people = ?, expenses = ?, updated_at = ? WHERE id = ?"
    )
      .bind(JSON.stringify(split.people), JSON.stringify(split.expenses), Date.now(), id)
      .run();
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
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller, env) {
    const deleted = await deleteExpiredSplits(env);
    console.log(JSON.stringify({ message: "deleted expired splits", deleted }));
  }
};
