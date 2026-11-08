// Rules for the Build your schedule page. No DOM access.
(function () {
  const NS = window.MyPlanSchedule;

  const MAX_BLOCKS_PER_DAY = 3;

  const DAYS = [
    { key: "monday", name: "Monday", letter: "M" },
    { key: "tuesday", name: "Tuesday", letter: "T" },
    { key: "wednesday", name: "Wednesday", letter: "W" },
    { key: "thursday", name: "Thursday", letter: "T" },
    { key: "friday", name: "Friday", letter: "F" },
    { key: "saturday", name: "Saturday", letter: "S" },
    { key: "sunday", name: "Sunday", letter: "S" },
  ];

  const MISSING_TIME = "Pick a start and end time.";
  const END_NOT_AFTER_START = "End time must be after the start time.";
  const OVERLAP = "This overlaps another time block.";

  function toMinutes(time) {
    const [hours, minutes] = time.split(":").map(Number);
    return hours * 60 + minutes;
  }

  function toTime(totalMinutes) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  }

  function isComplete(block) {
    return block.start !== "" && block.end !== "";
  }

  function isOrdered(block) {
    return isComplete(block) && toMinutes(block.end) > toMinutes(block.start);
  }

  function overlaps(a, b) {
    return (
      toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end)
    );
  }

  function emptySchedule() {
    return {
      monday: [],
      tuesday: [],
      wednesday: [],
      thursday: [],
      friday: [],
      saturday: [],
      sunday: [],
    };
  }

  function copyBlocks(blocks) {
    return blocks.map((block) => ({ ...block }));
  }

  function cloneSchedule(schedule) {
    const copy = emptySchedule();
    for (const { key } of DAYS) copy[key] = copyBlocks(schedule[key]);
    return copy;
  }

  /** One entry per block: its first applicable error, or null. */
  function getBlockErrors(blocks) {
    return blocks.map((block, index) => {
      if (!isComplete(block)) return MISSING_TIME;
      if (!isOrdered(block)) return END_NOT_AFTER_START;
      const hasOverlap = blocks.some(
        (other, otherIndex) =>
          otherIndex !== index && isOrdered(other) && overlaps(block, other),
      );
      return hasOverlap ? OVERLAP : null;
    });
  }

  function getUsableBlocks(blocks) {
    const errors = getBlockErrors(blocks);
    return blocks.filter((_, index) => errors[index] === null);
  }

  function getDayMinutes(blocks) {
    return getUsableBlocks(blocks).reduce(
      (total, block) => total + toMinutes(block.end) - toMinutes(block.start),
      0,
    );
  }

  function getDayHours(blocks) {
    return getDayMinutes(blocks) / 60;
  }

  function getFreeHours(schedule) {
    const minutes = DAYS.reduce((total, { key }) => total + getDayMinutes(schedule[key]), 0);
    return minutes / 60;
  }

  function formatHours(hours) {
    return `${Math.round(hours * 10) / 10}h`;
  }

  function formatGoal(goal) {
    return goal.toFixed(1);
  }

  function getStrainBound(
    goal,
    bounds = NS.strainBounds,
  ) {
    const eligible = bounds.filter((bound) => bound.minGoal <= goal);
    return eligible.reduce((best, bound) => (bound.minGoal > best.minGoal ? bound : best), eligible[0]);
  }

  function createNewBlock(blocks) {
    if (blocks.length === 0) return { start: "06:00", end: "07:00" };
    const lastEnd = blocks[blocks.length - 1].end;
    if (lastEnd === "") return { start: "12:00", end: "13:00" };
    const start = Math.min(toMinutes(lastEnd) + 60, toMinutes("23:00"));
    const end = Math.min(start + 60, toMinutes("23:59"));
    return { start: toTime(start), end: toTime(end) };
  }

  function copyDayToAll(schedule, day) {
    const copy = emptySchedule();
    for (const { key } of DAYS) copy[key] = copyBlocks(schedule[day]);
    return copy;
  }

  function evaluateFit(schedule, strainGoal) {
    const goal = formatGoal(strainGoal);
    const firstDayWithError = DAYS.find(({ key }) =>
      getBlockErrors(schedule[key]).some((error) => error !== null),
    );
    if (firstDayWithError) {
      return {
        row: 1,
        message: `Fix the time block on ${firstDayWithError.name} before saving.`,
        tone: "warning",
        canSave: false,
      };
    }

    const hasUsableBlock = DAYS.some(({ key }) => getUsableBlocks(schedule[key]).length > 0);
    if (!hasUsableBlock) {
      return {
        row: 2,
        message: "Add at least one time block to save your schedule.",
        tone: "warning",
        canSave: false,
      };
    }

    const freeHours = getFreeHours(schedule);
    const free = formatHours(freeHours);
    const bound = getStrainBound(strainGoal);
    const warn = `${bound.warnBelowHours}h`;

    if (freeHours < bound.blockBelowHours) {
      return {
        row: 3,
        message: `A strain goal of ${goal} isn't realistic with ${free} free. Add more time or lower your goal.`,
        tone: "warning",
        canSave: false,
      };
    }
    if (freeHours < bound.warnBelowHours) {
      return {
        row: 4,
        message: `A strain goal of ${goal} usually takes about ${warn} a week. With ${free} free, it may be hard to reach.`,
        tone: "warning",
        canSave: true,
      };
    }
    return {
      row: 5,
      message: `You have ${free} free. A strain goal of ${goal} usually takes about ${warn} a week.`,
      tone: "success",
      canSave: true,
    };
  }

  function buildPayload(schedule, strainGoal) {
    const usable = emptySchedule();
    for (const { key } of DAYS) usable[key] = copyBlocks(getUsableBlocks(schedule[key]));
    return { strainGoal, freeHours: getFreeHours(schedule), schedule: usable };
  }

  Object.assign(NS, {
    MAX_BLOCKS_PER_DAY,
    DAYS,
    emptySchedule,
    cloneSchedule,
    getBlockErrors,
    getUsableBlocks,
    getDayHours,
    getFreeHours,
    formatHours,
    formatGoal,
    getStrainBound,
    createNewBlock,
    copyDayToAll,
    evaluateFit,
    buildPayload,
  });
})();
