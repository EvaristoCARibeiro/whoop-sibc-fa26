// Shared plan constants: the single source of truth for names and weekly targets.

export const PLAN_NAME = "Enhanced Custom Plan";

export const WEEKLY_ACTIVITY_TIME = { id: "weekly-activity-time", name: "Weekly Activity Time", type: "strain", targetMinutes: 180 };
export const WEEKLY_RECOVERY_TIME = { id: "weekly-recovery-time", name: "Weekly Recovery Time", type: "recovery", targetMinutes: 60 };
export const METRICS = [WEEKLY_ACTIVITY_TIME, WEEKLY_RECOVERY_TIME];

// WHOOP's own Recovery category, copied from the app's activity picker (Nov 2026).
// Compared after normalizing (lowercase, punctuation to spaces); every other workout is strain.
export const RECOVERY_SPORT_NAMES = [
  "Acupuncture", "Air Compression", "Air Compression (Normatec)", "Breathwork", "Bright Light Therapy",
  "Chiropractor", "Cold Shower", "Contrast Therapy", "Cuddling with Child", "Dry Sauna", "Fishing",
  "Foam Rolling", "Hot Tub", "Ice Bath", "Increase Alertness", "Increase Relaxation", "Infrared Sauna",
  "Knitting", "Massage Therapy", "Meditation", "Non-Sleep Deep Rest", "Other - Recovery", "Percussive Massage",
  "Percussive Massage (Hypervolt)", "Physical Therapy", "Playing with Child", "QiGong", "Red Light Therapy",
  "Restorative Yoga", "Sound Healing", "Steam Room", "Stretching", "Tai Chi", "Vagus Nerve Stimulation", "Warm Bath",
];

// 0 = Monday. Weeks run Monday 00:00 to the next Monday 00:00, device local time.
export const WEEK_START_DAY = 0;

// Placeholder until the owner defines the daily goals.
export const SAMPLE_DAILY_PERCENT = 40;

export const EMPTY_PLAN_COPY = {
  title: "Build Your Best Self",
  body: "Set goals, track progress, and turn small actions into long-term wins.",
  cta: "EXPLORE PLANS",
};
