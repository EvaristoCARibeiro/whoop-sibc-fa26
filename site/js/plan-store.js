// Reads the saved plan from this device. Keyed by WHOOP user id so two people on one browser
// never see each other's plan. Any failure reads as "no plan". (Writing arrives with START PLAN.)

export function planKey(userId) {
  return `pulse.plan.${userId}`;
}

export function isValidPlan(plan) {
  return Boolean(
    plan && typeof plan === "object" && plan.version === 1 && Array.isArray(plan.activities) && plan.activities.length > 0,
  );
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
