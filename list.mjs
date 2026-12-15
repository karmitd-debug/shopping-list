export const departments = [
  ["produce", "ירקות", "🥕"], ["fruit", "פירות", "🍐"], ["dairy", "מוצרי חלב", "🥛"],
  ["frozen", "קפואים", "🫐"], ["fridge", "מקרר", "🥚"], ["cleaning", "מוצרי ניקיון", "🧽"],
  ["canned", "שימורים", "🥫"], ["pantry", "מזווה ויבשים", "🍝"], ["misc", "שונות", "🛍️"]
];

export class ListError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function cleanName(value) {
  const name = typeof value === "string" ? value.trim().slice(0, 45) : "";
  if (!name) throw new ListError("יש להזין שם.");
  return name;
}

function cleanProduct(data) {
  const field = (name, max) => typeof data[name] === "string" ? data[name].trim().slice(0, max) : "";
  const product = { name: field("name", 100), quantity: field("quantity", 35),
    note: field("note", 200), category: field("category", 20) };
  if (!product.name || !departments.some(([key]) => key === product.category)) {
    throw new ListError("יש להזין שם מוצר ומחלקה.");
  }
  return product;
}

function newItem(product, member, extra = {}) {
  return { ...product, id: crypto.randomUUID(), author: member.name, authorId: member.id, ...extra };
}

export function applyListChange(state, member, data) {
  const actions = ["add", "remove", "category", "carry", "routine", "skip", "finish"];
  if (!actions.includes(data.action)) throw new ListError("הפעולה לא מוכרת.");
  if (data.round !== state.round) throw new ListError("הרשימה התחלפה. הרשימה המעודכנת נטענה.", 409);
  const owner = member.role === "owner";
  if (!owner && !["add", "remove", "category"].includes(data.action)) throw new ListError("פעולה זו זמינה למנהלת הרשימה.", 403);
  const item = state.items.find(({ id }) => id === data.id);
  const routine = state.routines.find(({ id }) => id === data.id);

  switch (data.action) {
    case "add": {
      const product = cleanProduct(data);
      let routineId;
      if (owner && data.recurring) {
        routineId = crypto.randomUUID();
        state.routines.push({ ...product, id: routineId });
      }
      state.items.push(newItem(product, member, { routineId }));
      break;
    }
    case "remove":
      if (!item) throw new ListError("המוצר כבר הוסר.", 404);
      if (!owner && item.authorId !== member.id) throw new ListError("אפשר להסיר רק מוצרים שהוספת.", 403);
      state.items = state.items.filter(({ id }) => id !== item.id);
      break;
    case "category": {
      if (!item) throw new ListError("המוצר כבר הוסר.", 404);
      if (!owner && item.authorId !== member.id) throw new ListError("אפשר לשנות מחלקה רק למוצרים שהוספת.", 403);
      if (!departments.some(([key]) => key === data.category)) throw new ListError("יש לבחור מחלקה מהרשימה.");
      item.category = data.category;
      const template = owner && item.routineId && state.routines.find(entry => entry.id === item.routineId);
      if (template) template.category = data.category;
      break;
    }
    case "carry":
      if (!item) throw new ListError("המוצר כבר הוסר.", 404);
      item.carry = Boolean(data.enabled);
      break;
    case "routine":
      if (!item) throw new ListError("המוצר כבר הוסר.", 404);
      if (item.routineId) throw new ListError("המוצר כבר מסומן כקבוע.", 409);
      item.routineId = crypto.randomUUID();
      state.routines.push({ ...cleanProduct(item), id: item.routineId });
      break;
    case "skip":
      if (!routine) throw new ListError("המוצר הקבוע לא נמצא.", 404);
      if (data.permanent) {
        state.routines = state.routines.filter(({ id }) => id !== routine.id);
        state.items.filter(entry => entry.routineId === routine.id).forEach(entry => delete entry.routineId);
      } else if (data.enabled) {
        state.items = state.items.filter(entry => entry.routineId !== routine.id);
      } else if (!state.items.some(entry => entry.routineId === routine.id)) {
        state.items.push(newItem(cleanProduct(routine), member, { routineId: routine.id }));
      }
      break;
    case "finish": {
      const next = state.items.filter(entry => entry.carry).map(entry => ({ ...entry, carry: false }));
      for (const product of state.routines) {
        if (!next.some(entry => entry.routineId === product.id)) {
          next.push(newItem(cleanProduct(product), member, { routineId: product.id }));
        }
      }
      state.items = next;
      state.round += 1;
      break;
    }
  }
}
