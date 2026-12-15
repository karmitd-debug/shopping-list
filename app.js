import { apiBase } from "./config.js";
import { applyListChange, cleanName, departments } from "./list.mjs";

const byId = id => document.getElementById(id);
const inviteToken = new URLSearchParams(location.hash.slice(1)).get("join");
const storageKey = "shopping-family-session-v1";
const demoKey = "shopping-family-demo-v1";
const productForm = byId("product-form");
const owner = () => snapshot?.me.role === "owner";
let session = null;
try { session = localStorage.getItem(storageKey); } catch { /* Storage may be blocked by the browser. */ }
let demo = false;
let snapshot;
let filter = "";
let busy = false;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, callback, className = "plain") {
  const node = element("button", text, className);
  node.type = "button";
  node.addEventListener("click", callback);
  return node;
}

function notice(message = "") {
  byId("notice").hidden = !message;
  byId("notice").textContent = message;
}

async function request(path, body) {
  const response = await fetch(apiBase.replace(/\/$/, "") + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(session ? { Authorization: "Bearer " + session } : {}),
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store"
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || "לא ניתן להשלים את הפעולה."), { status: response.status });
  return result;
}

function refreshEntryButton() {
  byId("entry-button").textContent = inviteToken || byId("entry-invite").value.trim() ? "הצטרפות" : "יצירת הרשימה";
}

function readInvite(value) {
  if (/^[a-f0-9]{64}$/.test(value)) return value;
  const url = new URL(value, location.href);
  const invite = new URLSearchParams(url.hash.slice(1)).get("join");
  if (url.origin !== location.origin || !/^[a-f0-9]{64}$/.test(invite || "")) {
    throw Object.assign(new Error("זה לא קישור הזמנה תקף לרשימה."), { status: 400 });
  }
  return invite;
}

function entry() {
  const form = byId("entry-form");
  byId("entry").hidden = false;
  byId("dashboard").hidden = true;
  byId("hero-actions").hidden = true;
  byId("identity").textContent = "";
  byId("entry-title").textContent = !apiBase ? "תצוגת ניסיון" : inviteToken ? "הצטרפות לרשימה המשפחתית" : "פתיחת רשימה משפחתית";
  byId("entry-copy").textContent = !apiBase
    ? "בתצוגת הניסיון השינויים נשמרים במכשיר הזה. הסנכרון המשפחתי יפעל לאחר חיבור השרת."
    : inviteToken ? "בחרו שם שיופיע ליד המוצרים שתוסיפו." : "אחרי פתיחת הרשימה יופיע קישור הזמנה לבני המשפחה.";
  byId("invite-entry").hidden = Boolean(inviteToken);
  refreshEntryButton();
  form.hidden = !apiBase;
  byId("demo").hidden = Boolean(apiBase);
}

function show(data) {
  snapshot = data;
  byId("entry").hidden = true;
  byId("dashboard").hidden = false;
  byId("hero-actions").hidden = false;
  byId("invite").hidden = demo || !owner();
  byId("owner").hidden = !owner();
  byId("session-action").hidden = !demo;
  byId("identity").textContent = demo ? "תצוגת ניסיון" : data.me.name + (owner() ? " · מנהלת הרשימה" : "");
  render();
}

const categoryTerms = [
  ["cleaning", "אקונומיקה|סבון כלים|נוזל כלים|נוזל כביסה|אבקת כביסה|מרכך כביסה|מגבונים|נייר טואלט|שקיות אשפה|ספוג כלים"],
  ["frozen", "קפוא|קפואה|קפואים|קפואות|גלידה|ארטיק|צ יפס קפוא"],
  ["canned", "שימורים|שימורי|טונה|סרדינים|רסק עגבניות|עגבניות מרוסקות|זיתים בצנצנת|תירס בקופסה"],
  ["dairy", "חלב|גבינה|גבינת|גבינות|יוגורט|קוטג|שמנת|חמאה|לבן|מעדן חלב|מוצרלה|פטה|בולגרית"],
  ["fridge", "ביצה|ביצים|עוף|בשר|דג|סלמון|פסטרמה|נקניק|נקניקיות|טופו|חומוס מוכן|סלט מוכן"],
  ["produce", "עגבנייה|עגבניה|עגבניות|מלפפון|מלפפונים|בצל|בצלים|גזר|גזרים|תפוח אדמה|תפוחי אדמה|בטטה|בטטות|חסה|פלפל|פלפלים|קישוא|קישואים|כרוב|כרובית|ברוקולי|אבוקדו|פטריות|שום|פטרוזיליה|כוסברה|ירקות"],
  ["fruit", "תפוח|תפוחים|בננה|בננות|אגס|אגסים|תפוז|תפוזים|לימון|לימונים|קלמנטינה|ענבים|אבטיח|מלון|תות|תותים|אפרסק|מנגו|אננס|פירות"],
  ["pantry", "פסטה|אורז|קמח|סוכר|מלח|שמן|פתיתים|קוסקוס|בורגול|קינואה|עדשים|קטניות|קפה|תה|לחם|לחמניות|קורנפלקס|גרנולה|קרקרים|ביסקוויטים|שוקולד"]
].map(([key, words]) => [key, words.split("|")]);

function suggestCategory(name) {
  const plainName = " " + name.normalize("NFKC").replace(/[\u0591-\u05c7]/g, "").replace(/['׳"]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  return categoryTerms.find(([, words]) => words.some(word => plainName.includes(" " + word + " ")))?.[0];
}

const select = productForm.elements.category;
let categoryChosenByUser = false;
select.addEventListener("change", () => { categoryChosenByUser = true; });
productForm.elements.name.addEventListener("input", event => {
  if (!categoryChosenByUser) select.value = suggestCategory(event.target.value) || filter || "misc";
});
for (const [index, [key, label, icon]] of departments.entries()) {
  select.add(new Option(label, key));
  const node = button("", () => { filter = key; render(); }, "category");
  node.dataset.category = key;
  const photo = element("span", icon, "photo");
  photo.style.backgroundPosition = (index % 3) * 50 + "% " + Math.floor(index / 3) * 50 + "%";
  photo.setAttribute("aria-hidden", "true");
  node.append(photo, element("span", label));
  byId("categories").append(node);
}

function itemRow(item) {
  const row = element("div", "", "item");
  if (item.carry) row.dataset.carry = "";
  const description = element("div");
  const details = [item.quantity, item.note, item.author, item.routineId ? "מוצר קבוע" : "", item.carry ? "יעבור לשבוע הבא" : ""].filter(Boolean);
  description.append(element("div", item.name, "item-name"), element("p", details.join(" · ")));
  const tools = element("div", "", "actions");
  if (owner()) {
    const carry = button(item.carry ? "ביטול העברה" : "לא נמצא", () => change("carry", item.id, { enabled: !item.carry }));
    carry.setAttribute("aria-pressed", String(Boolean(item.carry)));
    tools.append(carry);
    if (!item.routineId) tools.append(button("הפיכה לקבוע", () => change("routine", item.id)));
  }
  if (owner() || item.authorId === snapshot.me.id) {
    const remove = button("הסרה", () => change("remove", item.id));
    remove.setAttribute("aria-label", "הסרת " + item.name);
    tools.append(remove);
  }
  row.append(description, tools);
  return row;
}

const summarySection = element("section", "", "list");
const summaryTitle = element("h2", "רשימה לסופר");
summaryTitle.id = "shopping-summary-title";
summarySection.setAttribute("aria-labelledby", summaryTitle.id);
const summaryBody = element("div", "", "items-group");
summarySection.append(summaryTitle, summaryBody);
byId("dashboard").insertBefore(summarySection, byId("session-action"));

function renderShoppingSummary() {
  summaryBody.replaceChildren();
  if (!snapshot.items.length) {
    summaryBody.append(element("p", "הרשימה ריקה.", "empty"));
    return;
  }

  const table = element("table");
  table.style.width = "100%";
  const headers = table.createTHead().insertRow();
  for (const label of ["מוצר", "כמות"]) {
    const header = element("th", label);
    header.scope = "col";
    header.style.textAlign = "start";
    headers.append(header);
  }

  for (const [key, label] of departments) {
    const products = snapshot.items.filter(item => item.category === key);
    if (!products.length) continue;
    const group = table.createTBody();
    const heading = element("th", label);
    heading.scope = "rowgroup";
    heading.colSpan = 2;
    heading.style.textAlign = "start";
    heading.style.paddingBlockStart = "0.75rem";
    group.insertRow().append(heading);
    for (const product of products) {
      const row = group.insertRow();
      row.insertCell().textContent = product.name;
      row.insertCell().textContent = product.quantity || "—";
    }
  }
  summaryBody.append(table);
}

function render() {
  renderShoppingSummary();
  byId("all").setAttribute("aria-pressed", String(!filter));
  for (const node of byId("categories").children) {
    node.setAttribute("aria-pressed", String(filter === node.dataset.category));
  }
  const items = snapshot.items.filter(entry => !filter || entry.category === filter);
  const container = byId("items");
  container.replaceChildren();
  const categoryTitle = departments.find(([key]) => key === filter)?.[1];
  byId("list-heading").textContent = categoryTitle || "הרשימה השבועית";
  byId("count").textContent = items.length === 1 ? "מוצר אחד" : items.length + " מוצרים";
  const carryCount = snapshot.items.filter(entry => entry.carry).length;
  byId("hero-detail").textContent = snapshot.items.length ? snapshot.items.length + " מוצרים ברשימה השבועית" : "הרשימה מחכה למוצר הראשון.";
  if (!items.length) container.append(element("p", filter ? "עדיין אין מוצרים במחלקה הזאת." : "עדיין אין מוצרים ברשימה.", "empty"));
  for (const [key, label] of departments) {
    const groupItems = items.filter(entry => entry.category === key);
    if (!groupItems.length) continue;
    const group = element("div", "", "items-group");
    if (!filter) group.append(element("h3", label));
    group.append(...groupItems.map(itemRow));
    container.append(group);
  }

  byId("finish-detail").textContent = carryCount
    ? carryCount + " מוצרים שסומנו יועברו לרשימה הבאה. המוצרים הקבועים יופיעו בה אוטומטית."
    : "הרשימה הבאה תיפתח עם המוצרים הקבועים שלך.";
  const routines = byId("routines");
  routines.replaceChildren();
  if (!snapshot.routines.length) routines.append(element("p", "כדי להוסיף מוצר קבוע, סמני אותו בעת ההוספה או מתוך הרשימה."));
  for (const recurring of snapshot.routines) {
    const skipped = !snapshot.items.some(current => current.routineId === recurring.id);
    const row = element("div", "", "item");
    const actions = element("div", "", "actions");
    actions.append(button(skipped ? "החזרה לשבוע הזה" : "דילוג השבוע", () => change("skip", recurring.id, { enabled: !skipped })),
      button("ביטול קביעות", () => change("skip", recurring.id, { permanent: true })));
    row.append(element("span", recurring.name), actions);
    routines.append(row);
  }
}

function startDemo() {
  demo = true;
  const saved = localStorage.getItem(demoKey);
  if (saved) { show(JSON.parse(saved)); return; }
  const data = { me: { id: "demo", name: "מנהלת הרשימה", role: "owner" }, items: [], routines: [], round: 1 };
  const sample = [
    { name: "עגבניות שרי", quantity: "2 סלסילות", category: "produce" },
    { name: "אגסים", quantity: "6", category: "fruit" },
    { name: "חלב", quantity: "2 קרטונים", category: "dairy", recurring: true },
    { name: "פסטה", quantity: "חבילה", category: "pantry" }
  ];
  for (const product of sample) applyListChange(data, data.me, { ...product, action: "add", round: 1 });
  localStorage.setItem(demoKey, JSON.stringify(data));
  show(data);
}

async function refresh() {
  if (!session || demo || busy || document.hidden) return;
  try {
    const data = await request("/list");
    if (!busy && (!snapshot || data.revision > snapshot.revision)) show(data);
  } catch (error) {
    if (error.status === 401 || error.status === 404) {
      try { localStorage.removeItem(storageKey); } catch { /* Storage may be blocked by the browser. */ }
      session = null;
      snapshot = null;
      entry();
    }
    notice(error.status ? error.message : "אין חיבור לרשימה. כדאי לבדוק את החיבור לאינטרנט.");
  }
}

async function change(action, id, fields = {}) {
  if (busy) return false;
  busy = true;
  notice();
  try {
    const body = { action, id, round: snapshot.round, ...fields };
    if (demo) {
      applyListChange(snapshot, snapshot.me, body);
      localStorage.setItem(demoKey, JSON.stringify(snapshot));
      render();
    } else {
      show(await request("/list", body));
    }
    return true;
  } catch (error) {
    notice(error.status ? error.message : "לא ניתן לשמור כרגע. כדאי לבדוק את החיבור לאינטרנט.");
    return false;
  } finally {
    busy = false;
    if (!demo) void refresh();
  }
}

function inviteURL() {
  const url = new URL("./", location.href);
  url.hash = new URLSearchParams({ join: snapshot.invite }).toString();
  return url.toString();
}

function showInvite() {
  const link = inviteURL();
  byId("invite-link").value = link;
  byId("wa-invite").href = "https://wa.me/?text=" + encodeURIComponent("מצטרפים לרשימת הקניות המשפחתית שלנו: " + link);
}
byId("invite").addEventListener("click", () => {
  byId("share-status").textContent = "";
  showInvite();
  byId("share-dialog").showModal();
});
byId("close-share").addEventListener("click", () => byId("share-dialog").close());
byId("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(byId("invite-link").value);
    byId("share-status").textContent = "הקישור הועתק.";
  } catch {
    byId("invite-link").select();
    byId("share-status").textContent = "אפשר להעתיק את הקישור מהשדה.";
  }
});
byId("revoke").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  try {
    show(await request("/invite", { action: "rotate" }));
    showInvite();
    byId("share-status").textContent = "הקישור הוחלף. חברי המשפחה שכבר הצטרפו נשארים ברשימה.";
  } catch {
    byId("share-status").textContent = "לא ניתן להחליף את הקישור כרגע.";
  } finally { busy = false; }
});
byId("all").addEventListener("click", () => { filter = ""; render(); });
byId("demo").addEventListener("click", startDemo);
byId("leave").addEventListener("click", () => { demo = false; snapshot = undefined; entry(); });
byId("add").addEventListener("click", () => {
  productForm.reset();
  categoryChosenByUser = false;
  select.value = filter || "misc";
  byId("recurring-field").hidden = !owner();
  byId("dialog").showModal();
});
byId("close").addEventListener("click", () => byId("dialog").close());
productForm.addEventListener("submit", async event => {
  event.preventDefault();
  const submit = event.submitter;
  submit.disabled = true;
  const data = Object.fromEntries(new FormData(productForm));
  if (await change("add", undefined, data)) {
    if (filter && filter !== data.category) { filter = ""; render(); }
    byId("dialog").close();
  } else {
    byId("dialog").close();
  }
  submit.disabled = false;
});
byId("finish").addEventListener("click", () => {
  byId("confirm-dialog").returnValue = "";
  byId("confirm-dialog").showModal();
});
byId("confirm-dialog").addEventListener("close", async () => {
  if (byId("confirm-dialog").returnValue === "complete" && await change("finish")) notice("הרשימה לשבוע הבא מוכנה.");
});
byId("entry-invite").addEventListener("input", refreshEntryButton);
const entryForm = byId("entry-form");
const entryName = byId("entry-name");
const entryButton = byId("entry-button");
const entryFeedback = element("p");
entryFeedback.setAttribute("role", "alert");
entryFeedback.hidden = true;
entryForm.append(entryFeedback);
entryForm.noValidate = true;

entryForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (entryButton.disabled) return;
  entryFeedback.hidden = true;
  const name = entryName.value.trim();
  if (!name) {
    entryFeedback.textContent = "כדי לפתוח רשימה או להצטרף, יש למלא את השדה ״השם שלך״.";
    entryFeedback.hidden = false;
    entryName.focus();
    return;
  }
  entryButton.disabled = true;
  entryButton.textContent = "מתחברת…";
  notice();
  try {
    const writtenInvite = byId("entry-invite").value.trim();
    const invite = inviteToken || (writtenInvite ? readInvite(writtenInvite) : null);
    const data = await request(invite ? "/join" : "/create", { name: cleanName(name), invite });
    session = data.token;
    try {
      localStorage.setItem(storageKey, session);
    } catch {
      notice("הרשימה נפתחה. הדפדפן חוסם שמירה במכשיר, לכן הגישה לרשימה עלולה להתנתק בסגירת החלון.");
    }
    history.replaceState(null, "", location.pathname + location.search);
    show(data);
  } catch (error) {
    entryFeedback.textContent = error.status ? error.message : "לא הצלחנו להתחבר. בדקי את החיבור לאינטרנט ונסי שוב.";
    entryFeedback.hidden = false;
  } finally {
    entryButton.disabled = false;
    refreshEntryButton();
  }
});

entry();
if (apiBase && session) {
  await refresh();
  if (!snapshot && session) notice("לא ניתן לטעון את הרשימה כרגע. אפשר לרענן ולנסות שוב.");
}
if (apiBase) {
  setInterval(refresh, 8000);
  document.addEventListener("visibilitychange", refresh);
}
import { apiBase } from "./config.js";
import { applyListChange, cleanName, departments } from "./list.mjs";

const byId = id => document.getElementById(id);
const inviteToken = new URLSearchParams(location.hash.slice(1)).get("join");
const storageKey = "shopping-family-session-v1";
const demoKey = "shopping-family-demo-v1";
const productForm = byId("product-form");
const owner = () => snapshot?.me.role === "owner";
let session = null;
try { session = localStorage.getItem(storageKey); } catch { /* Storage may be blocked by the browser. */ }
let demo = false;
let snapshot;
let filter = "";
let busy = false;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, callback, className = "plain") {
  const node = element("button", text, className);
  node.type = "button";
  node.addEventListener("click", callback);
  return node;
}

function notice(message = "") {
  byId("notice").hidden = !message;
  byId("notice").textContent = message;
}

async function request(path, body) {
  const response = await fetch(apiBase.replace(/\/$/, "") + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(session ? { Authorization: "Bearer " + session } : {}),
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store"
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || "לא ניתן להשלים את הפעולה."), { status: response.status });
  return result;
}

function refreshEntryButton() {
  byId("entry-button").textContent = inviteToken || byId("entry-invite").value.trim() ? "הצטרפות" : "יצירת הרשימה";
}

function readInvite(value) {
  if (/^[a-f0-9]{64}$/.test(value)) return value;
  const url = new URL(value, location.href);
  const invite = new URLSearchParams(url.hash.slice(1)).get("join");
  if (url.origin !== location.origin || !/^[a-f0-9]{64}$/.test(invite || "")) {
    throw Object.assign(new Error("זה לא קישור הזמנה תקף לרשימה."), { status: 400 });
  }
  return invite;
}

function entry() {
  const form = byId("entry-form");
  byId("entry").hidden = false;
  byId("dashboard").hidden = true;
  byId("hero-actions").hidden = true;
  byId("identity").textContent = "";
  byId("entry-title").textContent = !apiBase ? "תצוגת ניסיון" : inviteToken ? "הצטרפות לרשימה המשפחתית" : "פתיחת רשימה משפחתית";
  byId("entry-copy").textContent = !apiBase
    ? "בתצוגת הניסיון השינויים נשמרים במכשיר הזה. הסנכרון המשפחתי יפעל לאחר חיבור השרת."
    : inviteToken ? "בחרו שם שיופיע ליד המוצרים שתוסיפו." : "אחרי פתיחת הרשימה יופיע קישור הזמנה לבני המשפחה.";
  byId("invite-entry").hidden = Boolean(inviteToken);
  refreshEntryButton();
  form.hidden = !apiBase;
  byId("demo").hidden = Boolean(apiBase);
}

function show(data) {
  snapshot = data;
  byId("entry").hidden = true;
  byId("dashboard").hidden = false;
  byId("hero-actions").hidden = false;
  byId("invite").hidden = demo || !owner();
  byId("owner").hidden = !owner();
  byId("session-action").hidden = !demo;
  byId("identity").textContent = demo ? "תצוגת ניסיון" : data.me.name + (owner() ? " · מנהלת הרשימה" : "");
  render();
}

const categoryTerms = [
  ["cleaning", "אקונומיקה|סבון כלים|נוזל כלים|נוזל כביסה|אבקת כביסה|מרכך כביסה|מגבונים|נייר טואלט|שקיות אשפה|ספוג כלים"],
  ["frozen", "קפוא|קפואה|קפואים|קפואות|גלידה|ארטיק|צ יפס קפוא"],
  ["canned", "שימורים|שימורי|טונה|סרדינים|רסק עגבניות|עגבניות מרוסקות|זיתים בצנצנת|תירס בקופסה"],
  ["dairy", "חלב|גבינה|גבינת|גבינות|יוגורט|קוטג|שמנת|חמאה|לבן|מעדן חלב|מוצרלה|פטה|בולגרית"],
  ["fridge", "ביצה|ביצים|עוף|בשר|דג|סלמון|פסטרמה|נקניק|נקניקיות|טופו|חומוס מוכן|סלט מוכן"],
  ["produce", "עגבנייה|עגבניה|עגבניות|מלפפון|מלפפונים|בצל|בצלים|גזר|גזרים|תפוח אדמה|תפוחי אדמה|בטטה|בטטות|חסה|פלפל|פלפלים|קישוא|קישואים|כרוב|כרובית|ברוקולי|אבוקדו|פטריות|שום|פטרוזיליה|כוסברה|ירקות"],
  ["fruit", "תפוח|תפוחים|בננה|בננות|אגס|אגסים|תפוז|תפוזים|לימון|לימונים|קלמנטינה|ענבים|אבטיח|מלון|תות|תותים|אפרסק|מנגו|אננס|פירות"],
  ["pantry", "פסטה|אורז|קמח|סוכר|מלח|שמן|פתיתים|קוסקוס|בורגול|קינואה|עדשים|קטניות|קפה|תה|לחם|לחמניות|קורנפלקס|גרנולה|קרקרים|ביסקוויטים|שוקולד"]
].map(([key, words]) => [key, words.split("|")]);

function suggestCategory(name) {
  const plainName = " " + name.normalize("NFKC").replace(/[\u0591-\u05c7]/g, "").replace(/['׳"]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  return categoryTerms.find(([, words]) => words.some(word => plainName.includes(" " + word + " ")))?.[0];
}

const select = productForm.elements.category;
let categoryChosenByUser = false;
select.addEventListener("change", () => { categoryChosenByUser = true; });
productForm.elements.name.addEventListener("input", event => {
  if (!categoryChosenByUser) select.value = suggestCategory(event.target.value) || filter || "misc";
});
for (const [index, [key, label, icon]] of departments.entries()) {
  select.add(new Option(label, key));
  const node = button("", () => { filter = key; render(); }, "category");
  node.dataset.category = key;
  const photo = element("span", icon, "photo");
  photo.style.backgroundPosition = (index % 3) * 50 + "% " + Math.floor(index / 3) * 50 + "%";
  photo.setAttribute("aria-hidden", "true");
  node.append(photo, element("span", label));
  byId("categories").append(node);
}

function itemRow(item) {
  const row = element("div", "", "item");
  if (item.carry) row.dataset.carry = "";
  const description = element("div");
  const details = [item.quantity, item.note, item.author, item.routineId ? "מוצר קבוע" : "", item.carry ? "יעבור לשבוע הבא" : ""].filter(Boolean);
  description.append(element("div", item.name, "item-name"), element("p", details.join(" · ")));
  const tools = element("div", "", "actions");
  if (owner()) {
    const carry = button(item.carry ? "ביטול העברה" : "לא נמצא", () => change("carry", item.id, { enabled: !item.carry }));
    carry.setAttribute("aria-pressed", String(Boolean(item.carry)));
    tools.append(carry);
    if (!item.routineId) tools.append(button("הפיכה לקבוע", () => change("routine", item.id)));
  }
  if (owner() || item.authorId === snapshot.me.id) {
    const remove = button("הסרה", () => change("remove", item.id));
    remove.setAttribute("aria-label", "הסרת " + item.name);
    tools.append(remove);
  }
  row.append(description, tools);
  return row;
}

function render() {
  byId("all").setAttribute("aria-pressed", String(!filter));
  for (const node of byId("categories").children) {
    node.setAttribute("aria-pressed", String(filter === node.dataset.category));
  }
  const items = snapshot.items.filter(entry => !filter || entry.category === filter);
  const container = byId("items");
  container.replaceChildren();
  const categoryTitle = departments.find(([key]) => key === filter)?.[1];
  byId("list-heading").textContent = categoryTitle || "הרשימה השבועית";
  byId("count").textContent = items.length === 1 ? "מוצר אחד" : items.length + " מוצרים";
  const carryCount = snapshot.items.filter(entry => entry.carry).length;
  byId("hero-detail").textContent = snapshot.items.length ? snapshot.items.length + " מוצרים ברשימה השבועית" : "הרשימה מחכה למוצר הראשון.";
  if (!items.length) container.append(element("p", filter ? "עדיין אין מוצרים במחלקה הזאת." : "עדיין אין מוצרים ברשימה.", "empty"));
  for (const [key, label] of departments) {
    const groupItems = items.filter(entry => entry.category === key);
    if (!groupItems.length) continue;
    const group = element("div", "", "items-group");
    if (!filter) group.append(element("h3", label));
    group.append(...groupItems.map(itemRow));
    container.append(group);
  }

  byId("finish-detail").textContent = carryCount
    ? carryCount + " מוצרים שסומנו יועברו לרשימה הבאה. המוצרים הקבועים יופיעו בה אוטומטית."
    : "הרשימה הבאה תיפתח עם המוצרים הקבועים שלך.";
  const routines = byId("routines");
  routines.replaceChildren();
  if (!snapshot.routines.length) routines.append(element("p", "כדי להוסיף מוצר קבוע, סמני אותו בעת ההוספה או מתוך הרשימה."));
  for (const recurring of snapshot.routines) {
    const skipped = !snapshot.items.some(current => current.routineId === recurring.id);
    const row = element("div", "", "item");
    const actions = element("div", "", "actions");
    actions.append(button(skipped ? "החזרה לשבוע הזה" : "דילוג השבוע", () => change("skip", recurring.id, { enabled: !skipped })),
      button("ביטול קביעות", () => change("skip", recurring.id, { permanent: true })));
    row.append(element("span", recurring.name), actions);
    routines.append(row);
  }
}

function startDemo() {
  demo = true;
  const saved = localStorage.getItem(demoKey);
  if (saved) { show(JSON.parse(saved)); return; }
  const data = { me: { id: "demo", name: "מנהלת הרשימה", role: "owner" }, items: [], routines: [], round: 1 };
  const sample = [
    { name: "עגבניות שרי", quantity: "2 סלסילות", category: "produce" },
    { name: "אגסים", quantity: "6", category: "fruit" },
    { name: "חלב", quantity: "2 קרטונים", category: "dairy", recurring: true },
    { name: "פסטה", quantity: "חבילה", category: "pantry" }
  ];
  for (const product of sample) applyListChange(data, data.me, { ...product, action: "add", round: 1 });
  localStorage.setItem(demoKey, JSON.stringify(data));
  show(data);
}

async function refresh() {
  if (!session || demo || busy || document.hidden) return;
  try {
    const data = await request("/list");
    if (!busy && (!snapshot || data.revision > snapshot.revision)) show(data);
  } catch (error) {
    if (error.status === 401 || error.status === 404) {
      try { localStorage.removeItem(storageKey); } catch { /* Storage may be blocked by the browser. */ }
      session = null;
      snapshot = null;
      entry();
    }
    notice(error.status ? error.message : "אין חיבור לרשימה. כדאי לבדוק את החיבור לאינטרנט.");
  }
}

async function change(action, id, fields = {}) {
  if (busy) return false;
  busy = true;
  notice();
  try {
    const body = { action, id, round: snapshot.round, ...fields };
    if (demo) {
      applyListChange(snapshot, snapshot.me, body);
      localStorage.setItem(demoKey, JSON.stringify(snapshot));
      render();
    } else {
      show(await request("/list", body));
    }
    return true;
  } catch (error) {
    notice(error.status ? error.message : "לא ניתן לשמור כרגע. כדאי לבדוק את החיבור לאינטרנט.");
    return false;
  } finally {
    busy = false;
    if (!demo) void refresh();
  }
}

function inviteURL() {
  const url = new URL("./", location.href);
  url.hash = new URLSearchParams({ join: snapshot.invite }).toString();
  return url.toString();
}

function showInvite() {
  const link = inviteURL();
  byId("invite-link").value = link;
  byId("wa-invite").href = "https://wa.me/?text=" + encodeURIComponent("מצטרפים לרשימת הקניות המשפחתית שלנו: " + link);
}
byId("invite").addEventListener("click", () => {
  byId("share-status").textContent = "";
  showInvite();
  byId("share-dialog").showModal();
});
byId("close-share").addEventListener("click", () => byId("share-dialog").close());
byId("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(byId("invite-link").value);
    byId("share-status").textContent = "הקישור הועתק.";
  } catch {
    byId("invite-link").select();
    byId("share-status").textContent = "אפשר להעתיק את הקישור מהשדה.";
  }
});
byId("revoke").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  try {
    show(await request("/invite", { action: "rotate" }));
    showInvite();
    byId("share-status").textContent = "הקישור הוחלף. חברי המשפחה שכבר הצטרפו נשארים ברשימה.";
  } catch {
    byId("share-status").textContent = "לא ניתן להחליף את הקישור כרגע.";
  } finally { busy = false; }
});
byId("all").addEventListener("click", () => { filter = ""; render(); });
byId("demo").addEventListener("click", startDemo);
byId("leave").addEventListener("click", () => { demo = false; snapshot = undefined; entry(); });
byId("add").addEventListener("click", () => {
  productForm.reset();
  categoryChosenByUser = false;
  select.value = filter || "misc";
  byId("recurring-field").hidden = !owner();
  byId("dialog").showModal();
});
byId("close").addEventListener("click", () => byId("dialog").close());
productForm.addEventListener("submit", async event => {
  event.preventDefault();
  const submit = event.submitter;
  submit.disabled = true;
  const data = Object.fromEntries(new FormData(productForm));
  if (await change("add", undefined, data)) {
    if (filter && filter !== data.category) { filter = ""; render(); }
    byId("dialog").close();
  } else {
    byId("dialog").close();
  }
  submit.disabled = false;
});
byId("finish").addEventListener("click", () => {
  byId("confirm-dialog").returnValue = "";
  byId("confirm-dialog").showModal();
});
byId("confirm-dialog").addEventListener("close", async () => {
  if (byId("confirm-dialog").returnValue === "complete" && await change("finish")) notice("הרשימה לשבוע הבא מוכנה.");
});
byId("entry-invite").addEventListener("input", refreshEntryButton);
const entryForm = byId("entry-form");
const entryName = byId("entry-name");
const entryButton = byId("entry-button");
const entryFeedback = element("p");
entryFeedback.setAttribute("role", "alert");
entryFeedback.hidden = true;
entryForm.append(entryFeedback);
entryForm.noValidate = true;

entryForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (entryButton.disabled) return;
  entryFeedback.hidden = true;
  const name = entryName.value.trim();
  if (!name) {
    entryFeedback.textContent = "כדי לפתוח רשימה או להצטרף, יש למלא את השדה ״השם שלך״.";
    entryFeedback.hidden = false;
    entryName.focus();
    return;
  }
  entryButton.disabled = true;
  entryButton.textContent = "מתחברת…";
  notice();
  try {
    const writtenInvite = byId("entry-invite").value.trim();
    const invite = inviteToken || (writtenInvite ? readInvite(writtenInvite) : null);
    const data = await request(invite ? "/join" : "/create", { name: cleanName(name), invite });
    session = data.token;
    try {
      localStorage.setItem(storageKey, session);
    } catch {
      notice("הרשימה נפתחה. הדפדפן חוסם שמירה במכשיר, לכן הגישה לרשימה עלולה להתנתק בסגירת החלון.");
    }
    history.replaceState(null, "", location.pathname + location.search);
    show(data);
  } catch (error) {
    entryFeedback.textContent = error.status ? error.message : "לא הצלחנו להתחבר. בדקי את החיבור לאינטרנט ונסי שוב.";
    entryFeedback.hidden = false;
  } finally {
    entryButton.disabled = false;
    refreshEntryButton();
  }
});

entry();
if (apiBase && session) {
  await refresh();
  if (!snapshot && session) notice("לא ניתן לטעון את הרשימה כרגע. אפשר לרענן ולנסות שוב.");
}
if (apiBase) {
  setInterval(refresh, 8000);
  document.addEventListener("visibilitychange", refresh);
}
