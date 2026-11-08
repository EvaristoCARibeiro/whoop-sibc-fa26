// The one editable table of strain goal bounds.
// These hour values are product placeholders, not derived from WHOOP data.
window.MyPlanSchedule = window.MyPlanSchedule || {};

window.MyPlanSchedule.strainBounds = [
  { minGoal: 0, warnBelowHours: 2, blockBelowHours: 0 },
  { minGoal: 10, warnBelowHours: 4, blockBelowHours: 1 },
  { minGoal: 14, warnBelowHours: 7, blockBelowHours: 3 },
  { minGoal: 18, warnBelowHours: 10, blockBelowHours: 5 },
];
