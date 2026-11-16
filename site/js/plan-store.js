// Reads and writes the saved plan on this device. Keyed by WHOOP user id so two people on one
// browser never see each other's plan. Any read failure means "no plan".

export function planKey(userId) {
  return `pulse.plan.${userId}`;
}

export function isValidPlan(plan) {
  return Boolean(
    plan && typeof plan === "object" && plan.version === 1 && Array.isArray(plan.activities) && plan.activities.length > 0,
  );
}

// Returns true when written. Never throws: a missing user id or blocked storage returns false.
export function writePlan(storage, userId, plan) {
  if (userId === undefined || userId === null || !isValidPlan(plan)) return false;
  try {
    storage.setItem(planKey(userId), JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

export function readPlan(storage, userId) {
  if (userId === undefined || userId === null) return null;
  try {
    const plan = JSON.parse(storage.getItem(planKey(userId)));
    return isValidPlan(plan) ? plan : null;
  } catch {
    return null;
  }
}

// END PLAN: removes the plan and this week's suggestions. Returns false if storage throws.
export function removePlan(storage, userId) {
  if (userId === undefined || userId === null) return false;
  try {
    storage.removeItem(planKey(userId));
    storage.removeItem(`pulse.schedule.${userId}`);
    return true;
  } catch {
    return false;
  }
}
