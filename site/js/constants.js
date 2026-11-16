// Shared plan constants: the single source of truth for names and weekly targets.

export const PLAN_NAME = "Enhanced Custom Plan";

export const WEEKLY_ACTIVITY_TIME = { id: "weekly-activity-time", name: "Weekly Activity Time", type: "strain", targetMinutes: 180 };
export const WEEKLY_RECOVERY_TIME = { id: "weekly-recovery-time", name: "Weekly Recovery Time", type: "recovery", targetMinutes: 60 };
export const METRICS = [WEEKLY_ACTIVITY_TIME, WEEKLY_RECOVERY_TIME];

// Placeholder list: confirm against the sport_name strings the API returns (slice 0 probe).
export const RECOVERY_SPORT_NAMES = ["yoga", "meditation", "stretching", "breathwork", "sauna", "ice bath", "massage"];

// 0 = Monday. Weeks run Monday 00:00 to the next Monday 00:00, device local time.
export const WEEK_START_DAY = 0;

// Placeholder until the owner defines the daily goals.
export const SAMPLE_DAILY_PERCENT = 40;

export const EMPTY_PLAN_COPY = {
  title: "Build Your Best Self",
  body: "Set goals, track progress, and turn small actions into long-term wins.",
  cta: "EXPLORE PLANS",
};
