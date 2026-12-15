import { ListError } from "./list.mjs";

const pushHosts = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"]);

export function endpointOf(value) {
  try {
    const url = new URL(value);
    const valid = url.protocol === "https:" && !url.port && !url.username && !url.password &&
      !url.hash && url.pathname !== "/" && (pushHosts.has(url.hostname) || url.hostname.endsWith(".push.apple.com"));
    if (valid && url.href.length <= 2048) return url.href;
  } catch { /* The client gets the same error for invalid or unsupported endpoints. */ }
  throw new ListError("שירות ההתראות במכשיר אינו נתמך.");
}

export function reminderDate(time) {
  const fields = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem", weekday: "short", hour: "2-digit",
    minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric", hourCycle: "h23"
  }).formatToParts(time);
  const parts = Object.fromEntries(fields.map(({ type, value }) => [type, value]));
  if (parts.weekday === "Thu" && parts.hour === "09" && parts.minute === "00") {
    return [parts.year, parts.month, parts.day].join("-");
  }
  return null;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function sendPush(env, endpoint, key) {
  const encodeJson = data => base64url(new TextEncoder().encode(JSON.stringify(data)));
  const unsigned = encodeJson({ typ: "JWT", alg: "ES256" }) + "." +
    encodeJson({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: env.PUSH_CONTACT });
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  const authorization = "vapid t=" + unsigned + "." + base64url(new Uint8Array(signature)) + ", k=" + env.PUSH_PUBLIC_KEY;
  return fetch(endpoint, {
    method: "POST", redirect: "error", headers: { Authorization: authorization, TTL: "7200", Urgency: "normal" }
  });
}

export async function sendReminders(time, env) {
  const date = reminderDate(time);
  if (!date || !env.PUSH_PRIVATE_JWK || !env.PUSH_PUBLIC_KEY || !env.PUSH_CONTACT) return;
  const key = await crypto.subtle.importKey("jwk", JSON.parse(env.PUSH_PRIVATE_JWK),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const { results } = await env.DB.prepare("SELECT endpoint FROM push_subscriptions WHERE sent_date IS NULL OR sent_date <> ?")
    .bind(date).all();
  for (const { endpoint } of results) {
    const claim = await env.DB.prepare(
      "UPDATE push_subscriptions SET sent_date = ? WHERE endpoint = ? AND (sent_date IS NULL OR sent_date <> ?)"
    ).bind(date, endpoint, date).run();
    if (!claim.meta.changes) continue;
    try {
      const response = await sendPush(env, endpointOf(endpoint), key);
      if ([404, 410].includes(response.status)) {
        await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(endpoint).run();
      } else if (!response.ok) {
        console.error("Push delivery rejected", response.status);
      }
    } catch (error) {
      console.error("Push delivery failed", error.name);
    }
  }
}
