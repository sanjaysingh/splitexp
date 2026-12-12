import limits from "../../shared/limits.js";
import { createShortId } from "../ids.js";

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

export async function deleteSplit(env, id) {
  await env.DB.prepare("DELETE FROM splits WHERE id = ?").bind(id).run();
}

export async function deleteExpiredSplits(env, now = Date.now()) {
  const result = await env.DB.prepare("DELETE FROM splits WHERE expires_at > 0 AND expires_at <= ?")
    .bind(now)
    .run();
  return result.meta?.changes || 0;
}

export async function getLiveSplit(env, id) {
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

export async function insertSplit(env, name) {
  const createdAt = Date.now();
  const expiresAt = createdAt + limits.TTL_MS;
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

export async function updateSplit(env, id, people, expenses) {
  await env.DB.prepare(
    "UPDATE splits SET people = ?, expenses = ?, updated_at = ? WHERE id = ?"
  )
    .bind(JSON.stringify(people), JSON.stringify(expenses), Date.now(), id)
    .run();
}
