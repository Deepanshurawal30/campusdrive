import mongoose from 'mongoose';

const shareLinkSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, unique: true, index: true },
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, ref: 'File', required: true },
    versionNumber: { type: Number, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

export const ShareLink = mongoose.model('ShareLink', shareLinkSchema);
