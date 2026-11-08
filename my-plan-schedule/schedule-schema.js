// Save payload JSON Schema, plus a validator for the keywords it uses.
(function () {
  const NS = window.MyPlanSchedule;

  const schema = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "my-plan-schedule.schema.json",
    title: "MyPlanSchedule",
    type: "object",
    additionalProperties: false,
    required: ["strainGoal", "freeHours", "schedule"],
    properties: {
      strainGoal: { type: "number", minimum: 0, maximum: 21 },
      freeHours: { type: "number", exclusiveMinimum: 0 },
      schedule: {
        type: "object",
        additionalProperties: false,
        required: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
        properties: {
          monday: { $ref: "#/$defs/dayBlocks" },
          tuesday: { $ref: "#/$defs/dayBlocks" },
          wednesday: { $ref: "#/$defs/dayBlocks" },
          thursday: { $ref: "#/$defs/dayBlocks" },
          friday: { $ref: "#/$defs/dayBlocks" },
          saturday: { $ref: "#/$defs/dayBlocks" },
          sunday: { $ref: "#/$defs/dayBlocks" },
        },
      },
    },
    $defs: {
      time: { type: "string", pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" },
      timeBlock: {
        type: "object",
        additionalProperties: false,
        required: ["start", "end"],
        properties: {
          start: { $ref: "#/$defs/time" },
          end: { $ref: "#/$defs/time" },
        },
      },
      dayBlocks: {
        type: "array",
        maxItems: 3,
        items: { $ref: "#/$defs/timeBlock" },
      },
    },
  };

  function matchesType(value, type) {
    if (type === "object") return typeof value === "object" && value !== null && !Array.isArray(value);
    if (type === "array") return Array.isArray(value);
    if (type === "number") return typeof value === "number" && Number.isFinite(value);
    return typeof value === type;
  }

  function collectErrors(value, rule, path, errors) {
    if (rule.$ref) {
      collectErrors(value, schema.$defs[rule.$ref.split("/").pop()], path, errors);
      return;
    }
    if (rule.type && !matchesType(value, rule.type)) {
      errors.push(`${path} must be ${rule.type}`);
      return;
    }
    if (rule.minimum !== undefined && value < rule.minimum) errors.push(`${path} is too small`);
    if (rule.maximum !== undefined && value > rule.maximum) errors.push(`${path} is too large`);
    if (rule.exclusiveMinimum !== undefined && value <= rule.exclusiveMinimum) {
      errors.push(`${path} is too small`);
    }
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) errors.push(`${path} has a bad format`);
    if (rule.maxItems !== undefined && value.length > rule.maxItems) errors.push(`${path} has too many items`);
    if (rule.items) {
      value.forEach((item, index) => collectErrors(item, rule.items, `${path}[${index}]`, errors));
    }
    for (const key of rule.required || []) {
      if (!(key in value)) errors.push(`${path}.${key} is required`);
    }
    if (rule.properties) {
      for (const key of Object.keys(value)) {
        if (rule.properties[key]) collectErrors(value[key], rule.properties[key], `${path}.${key}`, errors);
        else if (rule.additionalProperties === false) errors.push(`${path}.${key} is not allowed`);
      }
    }
  }

  NS.assertValidPayload = function (payload) {
    const errors = [];
    collectErrors(payload, schema, "payload", errors);
    if (errors.length > 0) throw new Error(`Invalid schedule payload: ${errors.join("; ")}`);
  };
})();
