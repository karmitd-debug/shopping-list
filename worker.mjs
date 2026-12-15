import { applyListChange, cleanName, ListError } from "./list.mjs";

const tokenPattern = /^[0-9a-f]{64}$/;
const newToken = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
const digest = async value => Array.from(
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))),
  byte => byte.toString(16).padStart(2, "0")
).join("");

function headers(env) {
  return {
    "Access-Control-Allow-Origin": env.APP_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Cache-Control": "no-store"
  };
}

const json = (data, env, status = 200) => Response.json(data, { status, headers: headers(env) });

function view(row, member, state = JSON.parse(row.state)) {
  return {
    revision: row.revision,
    me: { id: member.id, name: member.name, role: member.role },
    items: state.items,
    routines: member.role === "owner" ? state.routines : [],
    round: state.round,
    ...(member.role === "owner" ? { invite: row.invite } : {})
  };
}

async function findList(env, column, key) {
  return column === "invite"
    ? env.DB.prepare("SELECT * FROM lists WHERE invite = ?").bind(key).first()
    : env.DB.prepare("SELECT * FROM lists WHERE id = ?").bind(key).first();
}

async function update(env, row, state, invite = row.invite) {
  const result = await env.DB.prepare(
    "UPDATE lists SET state = ?, invite = ?, revision = revision + 1 WHERE id = ? AND revision = ?"
  ).bind(JSON.stringify(state), invite, row.id, row.revision).run();
  if (!result.meta.changes) return null;
  return { ...row, state: JSON.stringify(state), invite, revision: row.revision + 1 };
}

function makeMember(name, role) {
  return { id: crypto.randomUUID(), name: cleanName(name), role };
}

async function bodyOf(request) {
  if (request.method === "GET") return {};
  const raw = await request.text();
  if (raw.length > 8192) throw new ListError("תוכן הבקשה ארוך מדי.", 413);
  try {
    const value = JSON.parse(raw);
    if (!value || Array.isArray(value) || typeof value !== "object") throw new Error();
    return value;
  } catch {
    throw new ListError("הבקשה לא תקינה.");
  }
}

async function handle(request, env) {
  if (request.headers.get("Origin") && request.headers.get("Origin") !== env.APP_ORIGIN) {
    throw new ListError("מקור הבקשה אינו מורשה.", 403);
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(env) });
  const path = new URL(request.url).pathname;
  if (request.method === "GET" && path === "/health") return json({ ok: true }, env);
  if (!["GET", "POST"].includes(request.method)) throw new ListError("הפעולה לא זמינה.", 405);
  const body = await bodyOf(request);
  if (request.method === "POST" && path === "/create") {
    const member = makeMember(body.name, "owner");
    const id = crypto.randomUUID();
    const invite = newToken();
    const secret = newToken();
    const state = { members: { [await digest(secret)]: member }, routines: [], items: [], round: 1 };
    await env.DB.prepare("INSERT INTO lists (id, invite, state, revision) VALUES (?, ?, ?, 1)")
      .bind(id, invite, JSON.stringify(state)).run();
    return json({ ...view({ invite, revision: 1 }, member, state), token: id + "." + secret }, env, 201);
  }
  if (request.method === "POST" && path === "/join") {
    if (!tokenPattern.test(body.invite)) throw new ListError("קישור ההזמנה אינו תקף.", 404);
    const member = makeMember(body.name, "member");
    const secret = newToken();
    const hash = await digest(secret);
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await findList(env, "invite", body.invite);
      if (!row) throw new ListError("קישור ההזמנה אינו תקף.", 404);
      const state = JSON.parse(row.state);
      state.members[hash] = member;
      const updated = await update(env, row, state);
      if (updated) return json({ ...view(updated, member, state), token: row.id + "." + secret }, env, 201);
    }
    throw new ListError("הרשימה מתעדכנת עכשיו. אפשר לנסות שוב.", 409);
  }
  if (request.method === "POST" && path === "/connect") {
    const [listId, code, extra] = typeof body.code === "string" ? body.code.split(".") : [];
    const unavailable = () => new ListError("קישור המנהלת פג או כבר שימש. צרי קישור חדש במכשיר שבו הרשימה פתוחה.", 400);
    if (!listId || !tokenPattern.test(code) || extra !== undefined) throw unavailable();
    const codeHash = await digest(code);
    const secret = newToken();
    const secretHash = await digest(secret);
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await findList(env, "id", listId);
      if (!row) throw unavailable();
      const state = JSON.parse(row.state);
      const pairing = state.ownerPairing;
      const member = pairing && state.members[pairing.ownerHash];
      if (!pairing || pairing.hash !== codeHash || pairing.expires <= Date.now() || member?.role !== "owner") throw unavailable();
      delete state.ownerPairing;
      state.members[secretHash] = member;
      const updated = await update(env, row, state);
      if (updated) return json({ ...view(updated, member, state), token: row.id + "." + secret }, env, 201);
    }
    throw new ListError("הרשימה מתעדכנת עכשיו. אפשר לנסות שוב.", 409);
  }
  const authorization = request.headers.get("Authorization") || "";
  const [id, secret] = authorization.startsWith("Bearer ") ? authorization.slice(7).split(".") : [];
  if (!id || !tokenPattern.test(secret)) throw new ListError("נדרשת הצטרפות לרשימה.", 401);
  const hash = await digest(secret);
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await findList(env, "id", id);
    if (!row) throw new ListError("הרשימה לא נמצאה.", 404);
    const state = JSON.parse(row.state);
    const member = state.members[hash];
    if (!member) throw new ListError("נדרשת הצטרפות לרשימה.", 401);
    if (path === "/list" && request.method === "GET") return json(view(row, member, state), env);
    if (path === "/pair" && request.method === "POST") {
      if (member.role !== "owner") throw new ListError("פעולה זו זמינה למנהלת הרשימה.", 403);
      const code = newToken();
      state.ownerPairing = { hash: await digest(code), ownerHash: hash, expires: Date.now() + 15 * 60 * 1000 };
      if (await update(env, row, state)) return json({ code: row.id + "." + code }, env);
      continue;
    }
    let invite = row.invite;
    if (path === "/invite" && request.method === "POST" && body.action === "rotate") {
      if (member.role !== "owner") throw new ListError("פעולה זו זמינה למנהלת הרשימה.", 403);
      invite = newToken();
    } else if (path === "/list" && request.method === "POST") {
      applyListChange(state, member, body);
    } else {
      throw new ListError("הפעולה לא נמצאה.", 404);
    }
    const updated = await update(env, row, state, invite);
    if (updated) return json(view(updated, member, state), env);
  }
  throw new ListError("הרשימה מתעדכנת עכשיו. אפשר לנסות שוב.", 409);
}

export default {
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch (error) {
      if (error instanceof ListError) return json({ error: error.message }, env, error.status);
      console.error("Shopping API failure", error.name);
      return json({ error: "לא ניתן להתחבר לרשימה כרגע." }, env, 500);
    }
  }
};
