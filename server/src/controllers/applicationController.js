const mongoose = require("mongoose");
const Application = require("../models/Application");

const ALLOWED_APPLICATION_FIELDS = Object.freeze([
  "company",
  "role",
  "jobUrl",
  "location",
  "salary",
  "status",
  "appliedDate",
  "interviewDate",
  "deadline",
  "notes",
  "source",
]);

const ALLOWED_FIELD_SET = new Set(ALLOWED_APPLICATION_FIELDS);
const PROTECTED_FIELDS = new Set([
  "_id",
  "id",
  "user",
  "owner",
  "userId",
  "createdAt",
  "updatedAt",
  "__v",
]);

const REQUIRED_STRING_FIELDS = new Set(["company", "role"]);
const OPTIONAL_STRING_FIELDS = new Set([
  "jobUrl",
  "location",
  "salary",
  "notes",
  "source",
]);
const DATE_FIELDS = new Set(["appliedDate", "interviewDate", "deadline"]);
const NULLABLE_DATE_FIELDS = new Set(["interviewDate", "deadline"]);

const VALID_STATUS_VALUES = Object.freeze(
  Application.schema.path("status")?.enumValues || [
    "Applied",
    "Screening",
    "Interview",
    "Offer",
    "Rejected",
    "Withdrawn",
  ]
);

const isPlainObject = (val) => {
  if (val === null || typeof val !== "object" || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
};

const isStrictObjectId = (id) =>
  typeof id === "string" &&
  /^[0-9a-fA-F]{24}$/.test(id) &&
  mongoose.isObjectIdOrHexString(id);

const daysInMonth = (year, month) => {
  if (month < 1 || month > 12) return 0;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
};

/**
 * Parses ISO / HTML date / datetime strings without allowing JavaScript Date overflow
 * (e.g. rejects "2026-02-30") or arbitrary number/boolean coercion.
 */
const parseStrictCalendarDate = (rawValue) => {
  if (rawValue instanceof Date) {
    return Number.isNaN(rawValue.getTime()) ? null : rawValue;
  }
  if (typeof rawValue !== "string") return null;

  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
      return null;
    }
    const parsed = new Date(`${trimmed}T00:00:00.000Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const dateTimeMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/i
  );
  if (!dateTimeMatch) return null;

  const year = Number(dateTimeMatch[1]);
  const month = Number(dateTimeMatch[2]);
  const day = Number(dateTimeMatch[3]);
  const hour = Number(dateTimeMatch[4]);
  const minute = Number(dateTimeMatch[5]);
  const second = dateTimeMatch[6] !== undefined ? Number(dateTimeMatch[6]) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Validates and sanitizes application creation or update payloads against an explicit allowlist.
 * Rejects MongoDB operators ($...), dotted paths, protected ownership/timestamp fields,
 * unknown keys, unexpected nested objects/arrays, invalid statuses, and invalid calendar dates.
 */
const validateApplicationPayload = (rawBody, { mode = "create" } = {}) => {
  if (!isPlainObject(rawBody)) {
    return {
      ok: false,
      status: 400,
      message: "Request body must be a JSON object.",
    };
  }

  const keys = Object.keys(rawBody);
  if (mode === "update" && keys.length === 0) {
    return {
      ok: false,
      status: 400,
      message: "At least one editable application field is required for update.",
    };
  }

  const sanitized = {};

  for (const key of keys) {
    if (key.startsWith("$") || key.includes(".")) {
      return {
        ok: false,
        status: 400,
        message: `Invalid field operator or path: ${key}`,
      };
    }

    if (PROTECTED_FIELDS.has(key)) {
      return {
        ok: false,
        status: 400,
        message: `Field '${key}' is protected and cannot be set by client requests.`,
      };
    }

    if (!ALLOWED_FIELD_SET.has(key)) {
      return {
        ok: false,
        status: 400,
        message: `Unsupported application field: ${key}`,
      };
    }

    const value = rawBody[key];

    if (REQUIRED_STRING_FIELDS.has(key)) {
      if (typeof value !== "string") {
        return {
          ok: false,
          status: 400,
          message: `Field '${key}' must be a non-empty string.`,
        };
      }
      const trimmed = value.trim();
      if (!trimmed) {
        return {
          ok: false,
          status: 400,
          message: `Field '${key}' is required and cannot be empty.`,
        };
      }
      sanitized[key] = trimmed;
      continue;
    }

    if (OPTIONAL_STRING_FIELDS.has(key)) {
      if (value === null) {
        sanitized[key] = "";
        continue;
      }
      if (typeof value !== "string") {
        return {
          ok: false,
          status: 400,
          message: `Field '${key}' must be a string.`,
        };
      }
      sanitized[key] = value.trim();
      continue;
    }

    if (key === "status") {
      if (typeof value !== "string" || !VALID_STATUS_VALUES.includes(value.trim())) {
        return {
          ok: false,
          status: 400,
          message: `Invalid application status. Allowed values: ${VALID_STATUS_VALUES.join(", ")}.`,
        };
      }
      sanitized.status = value.trim();
      continue;
    }

    if (DATE_FIELDS.has(key)) {
      if (value === null || (typeof value === "string" && value.trim() === "")) {
        if (!NULLABLE_DATE_FIELDS.has(key)) {
          if (mode === "update") {
            return {
              ok: false,
              status: 400,
              message: `Field '${key}' cannot be cleared to null or empty.`,
            };
          }
          // On create, omitting empty appliedDate preserves schema default Date.now
          continue;
        }
        if (mode === "update") {
          sanitized[key] = null;
        }
        continue;
      }

      const parsedDate = parseStrictCalendarDate(value);
      if (!parsedDate) {
        return {
          ok: false,
          status: 400,
          message: `Field '${key}' must be a valid calendar date.`,
        };
      }
      sanitized[key] = parsedDate;
    }
  }

  if (mode === "create") {
    if (!sanitized.company) {
      return {
        ok: false,
        status: 400,
        message: "Field 'company' is required and cannot be empty.",
      };
    }
    if (!sanitized.role) {
      return {
        ok: false,
        status: 400,
        message: "Field 'role' is required and cannot be empty.",
      };
    }
    if (!sanitized.status) {
      sanitized.status = "Applied";
    }
  }

  if (mode === "update" && Object.keys(sanitized).length === 0) {
    return {
      ok: false,
      status: 400,
      message: "No valid editable application fields provided.",
    };
  }

  return { ok: true, data: sanitized };
};

// Create application
const createApplication = async (req, res) => {
  try {
    const validation = validateApplicationPayload(req.body, { mode: "create" });
    if (!validation.ok) {
      return res.status(validation.status).json({
        success: false,
        message: validation.message,
      });
    }

    const application = await Application.create({
      ...validation.data,
      user: req.user._id,
    });

    return res.status(201).json({
      success: true,
      message: "Application created successfully",
      application,
    });
  } catch (error) {
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: error.message || "Invalid application payload.",
      });
    }
    console.error("Create application error:", error?.message || error);

    return res.status(500).json({
      success: false,
      message: "Failed to create application",
    });
  }
};

// Get all applications
const getApplications = async (req, res) => {
  try {
    const applications = await Application.find({
      user: req.user._id,
    }).sort({
      createdAt: -1,
    });

    return res.json({
      success: true,
      applications,
    });
  } catch (error) {
    console.error("Get applications error:", error?.message || error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch applications",
    });
  }
};

// Update application
const updateApplication = async (req, res) => {
  try {
    if (!isStrictObjectId(req.params?.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid application identifier.",
      });
    }

    const validation = validateApplicationPayload(req.body, { mode: "update" });
    if (!validation.ok) {
      return res.status(validation.status).json({
        success: false,
        message: validation.message,
      });
    }

    const application = await Application.findOneAndUpdate(
      {
        _id: req.params.id,
        user: req.user._id,
      },
      { $set: validation.data },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!application) {
      return res.status(404).json({
        success: false,
        message: "Application not found",
      });
    }

    return res.json({
      success: true,
      message: "Application updated successfully",
      application,
    });
  } catch (error) {
    if (error?.name === "ValidationError" || error?.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: error.message || "Invalid application update payload.",
      });
    }
    console.error("Update application error:", error?.message || error);

    return res.status(500).json({
      success: false,
      message: "Failed to update application",
    });
  }
};

// Delete application
const deleteApplication = async (req, res) => {
  try {
    if (!isStrictObjectId(req.params?.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid application identifier.",
      });
    }

    const application = await Application.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!application) {
      return res.status(404).json({
        success: false,
        message: "Application not found",
      });
    }

    return res.json({
      success: true,
      message: "Application deleted successfully",
    });
  } catch (error) {
    console.error("Delete application error:", error?.message || error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete application",
    });
  }
};

module.exports = {
  ALLOWED_APPLICATION_FIELDS,
  PROTECTED_FIELDS,
  VALID_STATUS_VALUES,
  isStrictObjectId,
  parseStrictCalendarDate,
  validateApplicationPayload,
  createApplication,
  getApplications,
  updateApplication,
  deleteApplication,
};
