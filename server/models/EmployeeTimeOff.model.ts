import mongoose, { model, models } from "mongoose";

const employee_time_off_schema = new mongoose.Schema(
  {
    employee_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    type: { type: String, default: "Annual leave" },
    start_time: { type: Date, required: true },
    end_time: { type: Date, required: true },
    repeat: { type: Boolean, default: false },
    description: { type: String },
    approved: { type: Boolean, default: false },
    reason: { type: String },
    // Time blocked from the app (type "Blocked"). One block for several team
    // members is one row each, sharing block_group.
    business_id: { type: String, default: undefined },
    block_group: { type: String, default: undefined, index: { sparse: true } },
    blocked_by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: undefined },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

export const EmployeeTimeOff =
  models.EmployeeTimeOff || model("EmployeeTimeOff", employee_time_off_schema);
