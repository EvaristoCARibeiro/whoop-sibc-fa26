// Renders the Build your schedule page into a container element.
(function () {
  const NS = window.MyPlanSchedule;

  const CHEVRON_ICON =
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const REMOVE_ICON =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.25" stroke-linecap="round"/></svg>';

  const SKELETON = `
    <header class="bs-top-row">
      <button type="button" class="bs-back" aria-label="Back to weekly strain goal">${CHEVRON_ICON}</button>
      <span class="bs-goal-pill"></span>
    </header>
    <main class="bs-scroll">
      <h1 class="bs-title">Build your schedule</h1>
      <p class="bs-subtitle">Add the times you're free each day.</p>
      <section class="bs-card">
        <div class="bs-card-header">
          <h2 class="bs-card-title">WHEN ARE YOU FREE?</h2>
          <span class="bs-days-free"></span>
        </div>
        <div class="bs-day-picker"></div>
        <div class="bs-editor">
          <div class="bs-editor-header">
            <h3 class="bs-editor-day"></h3>
            <span class="bs-editor-hours"></span>
          </div>
          <p class="bs-empty">No free time added for this day.</p>
          <ul class="bs-blocks"></ul>
          <div class="bs-actions">
            <button type="button" class="bs-action bs-action--add">+ ADD TIME BLOCK</button>
            <button type="button" class="bs-action bs-action--copy">COPY TO ALL</button>
          </div>
        </div>
        <p role="status" class="bs-status"></p>
      </section>
    </main>
    <footer class="bs-footer">
      <button type="button" class="bs-save"></button>
    </footer>`;

  /**
   * options: {
   *   strainGoal: number from the previous page,
   *   initialSchedule: the member's saved schedule (days start empty if omitted),
   *   initialSelectedDay: day key, default "monday",
   *   onBack(): return to the strain goal page,
   *   onSave(payload): the app's save handler; throw or reject on failure,
   *   onSaveError(error): connect to the app's existing error pattern,
   * }
   */
  NS.mountBuildSchedulePage = function (container, options) {
    const { strainGoal, initialSchedule, onBack, onSave, onSaveError } = options;
    let schedule = initialSchedule ? NS.cloneSchedule(initialSchedule) : NS.emptySchedule();
    let selectedDay = options.initialSelectedDay || "monday";
    let isSaved = false;
    let isSaving = false;
    let revision = 0;
    let renderedRowsKey = null;
    let rows = [];

    const page = document.createElement("div");
    page.className = "bs-page";
    page.innerHTML = SKELETON;
    container.replaceChildren(page);

    const find = (selector) => page.querySelector(selector);
    const picker = find(".bs-day-picker");
    const list = find(".bs-blocks");
    const empty = find(".bs-empty");
    const addButton = find(".bs-action--add");
    const copyButton = find(".bs-action--copy");
    const status = find(".bs-status");
    const saveButton = find(".bs-save");

    find(".bs-goal-pill").textContent = `Weekly avg strain goal: ${NS.formatGoal(strainGoal)}`;
    find(".bs-back").addEventListener("click", () => onBack());

    const dayButtons = NS.DAYS.map(({ key, letter }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = '<span class="bs-day-letter"></span><span class="bs-day-hours"></span>';
      button.querySelector(".bs-day-letter").textContent = letter;
      button.addEventListener("click", () => {
        selectedDay = key;
        render();
      });
      picker.append(button);
      return button;
    });

    function selectedInfo() {
      return NS.DAYS.find((day) => day.key === selectedDay);
    }

    function applyScheduleChange(next) {
      revision += 1;
      isSaved = false;
      schedule = next;
      render();
    }

    function setSelectedBlocks(blocks) {
      applyScheduleChange({ ...schedule, [selectedDay]: blocks });
    }

    function updateBlock(index, field, value) {
      setSelectedBlocks(
        schedule[selectedDay].map((block, i) => (i === index ? { ...block, [field]: value } : block)),
      );
    }

    function createTimeInput(index, field, label) {
      const input = document.createElement("input");
      input.type = "time";
      input.className = "bs-time";
      input.setAttribute("aria-label", label);
      input.addEventListener("input", () => updateBlock(index, field, input.value));
      return input;
    }

    function createRow(index) {
      const dayName = selectedInfo().name;
      const number = index + 1;
      const item = document.createElement("li");
      const row = document.createElement("div");
      row.className = "bs-block-row";

      const start = createTimeInput(index, "start", `${dayName} block ${number} start time`);
      const end = createTimeInput(index, "end", `${dayName} block ${number} end time`);

      const dash = document.createElement("span");
      dash.className = "bs-dash";
      dash.setAttribute("aria-hidden", "true");
      dash.textContent = "–";

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "bs-remove";
      remove.setAttribute("aria-label", `Remove ${dayName} block ${number}`);
      remove.innerHTML = REMOVE_ICON;
      remove.addEventListener("click", () => {
        setSelectedBlocks(schedule[selectedDay].filter((_, i) => i !== index));
        addButton.focus(); // The removed row's button no longer exists.
      });

      const error = document.createElement("p");
      error.className = "bs-block-error";
      error.id = `bs-${selectedDay}-block-${number}-error`;
      error.hidden = true;

      row.append(start, dash, end, remove);
      item.append(row, error);
      return { item, start, end, error };
    }

    function renderRows(blocks, errors) {
      // Rows are rebuilt only when their number or day changes, so focus
      // and a half-typed time survive edits.
      const rowsKey = `${selectedDay}:${blocks.length}`;
      if (rowsKey !== renderedRowsKey) {
        renderedRowsKey = rowsKey;
        rows = blocks.map((_, index) => createRow(index));
        list.replaceChildren(...rows.map((row) => row.item));
      }
      rows.forEach((row, index) => {
        const blockError = errors[index];
        if (row.start.value !== blocks[index].start) row.start.value = blocks[index].start;
        if (row.end.value !== blocks[index].end) row.end.value = blocks[index].end;
        row.error.textContent = blockError || "";
        row.error.hidden = !blockError;
        for (const input of [row.start, row.end]) {
          if (blockError) {
            input.setAttribute("aria-invalid", "true");
            input.setAttribute("aria-describedby", row.error.id);
          } else {
            input.removeAttribute("aria-invalid");
            input.removeAttribute("aria-describedby");
          }
        }
      });
    }

    function render() {
      let daysFree = 0;
      NS.DAYS.forEach(({ key, name }, index) => {
        const button = dayButtons[index];
        const hours = NS.getDayHours(schedule[key]);
        const hasHours = hours > 0;
        if (hasHours) daysFree += 1;
        button.className = `bs-day ${hasHours ? "bs-day--free" : "bs-day--empty"}${
          key === selectedDay ? " bs-day--selected" : ""
        }`;
        button.setAttribute(
          "aria-label",
          hasHours ? `${name}, ${NS.formatHours(hours)} free` : `${name}, no free time`,
        );
        button.setAttribute("aria-pressed", String(key === selectedDay));
        button.querySelector(".bs-day-hours").textContent = hasHours ? NS.formatHours(hours) : "–";
      });
      find(".bs-days-free").textContent = `${daysFree} ${daysFree === 1 ? "day" : "days"} free`;

      const blocks = schedule[selectedDay];
      const selectedHours = NS.getDayHours(blocks);
      find(".bs-editor-day").textContent = selectedInfo().name;
      find(".bs-editor-hours").textContent =
        selectedHours > 0 ? `${NS.formatHours(selectedHours)} free` : "No time added";
      empty.hidden = blocks.length > 0;
      list.hidden = blocks.length === 0;
      renderRows(blocks, NS.getBlockErrors(blocks));

      addButton.disabled = blocks.length >= NS.MAX_BLOCKS_PER_DAY;
      copyButton.disabled = blocks.length === 0;

      const fit = NS.evaluateFit(schedule, strainGoal);
      // Only touch the live region when the text changes, to avoid repeat announcements.
      if (status.textContent !== fit.message) status.textContent = fit.message;
      status.className = `bs-status bs-status--${fit.tone}`;
      saveButton.disabled = !fit.canSave;
      saveButton.textContent = isSaved ? "SCHEDULE SAVED" : "SAVE SCHEDULE";
    }

    addButton.addEventListener("click", () => {
      const blocks = schedule[selectedDay];
      setSelectedBlocks([...blocks, NS.createNewBlock(blocks)]);
      if (addButton.disabled) copyButton.focus(); // A disabled button drops keyboard focus.
    });

    copyButton.addEventListener("click", () => {
      applyScheduleChange(NS.copyDayToAll(schedule, selectedDay));
    });

    saveButton.addEventListener("click", async () => {
      if (isSaving || !NS.evaluateFit(schedule, strainGoal).canSave) return;
      const savedRevision = revision;
      isSaving = true;
      try {
        const payload = NS.buildPayload(schedule, strainGoal);
        NS.assertValidPayload(payload);
        await onSave(payload);
        // Edits made while the save was in flight are not saved yet.
        if (revision === savedRevision) {
          isSaved = true;
          render();
        }
      } catch (error) {
        if (onSaveError) onSaveError(error);
      } finally {
        isSaving = false;
      }
    });

    render();
  };
})();
