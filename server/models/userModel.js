import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, unique: true },
    password: String,
    refreshTokens: [
      {
        tokenHash: { type: String, required: true },
        familyId: { type: String, required: true },
        usedAt: { type: Date, default: null },
      },
    ],
  },
  { timestamps: true },
);

export default mongoose.model("User", userSchema);
