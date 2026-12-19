const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: function () {
        return this.hasLocalPassword !== false;
      },
      minlength: 6,
    },

    hasLocalPassword: {
      type: Boolean,
      default: true,
    },

    googleSub: {
      type: String,
      trim: true,
      default: undefined,
    },

    emailVerified: {
      type: Boolean,
      default: undefined,
    },

    emailVerifiedAt: {
      type: Date,
      default: null,
    },

    emailVerificationTokenHash: {
      type: String,
      default: null,
    },

    emailVerificationExpiresAt: {
      type: Date,
      default: null,
    },

    emailVerificationLastSentAt: {
      type: Date,
      default: null,
    },

    emailVerificationClaimRequired: {
      type: Boolean,
      default: false,
    },

    passwordResetTokenHash: {
      type: String,
      default: null,
    },

    passwordResetExpiresAt: {
      type: Date,
      default: null,
    },

    passwordResetLastSentAt: {
      type: Date,
      default: null,
    },

    tokenVersion: {
      type: Number,
      default: 0,
    },

    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },

    profile: {
      headline: {
        type: String,
        default: "",
      },

      location: {
        type: String,
        default: "",
      },

      skills: {
        type: [String],
        default: [],
      },

      github: {
        type: String,
        default: "",
      },

      linkedin: {
        type: String,
        default: "",
      },
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index(
  { googleSub: 1 },
  {
    unique: true,
    partialFilterExpression: { googleSub: { $type: "string" } },
  }
);
userSchema.index({ emailVerificationTokenHash: 1 }, { sparse: true });
userSchema.index({ passwordResetTokenHash: 1 }, { sparse: true });

module.exports = mongoose.model("User", userSchema);