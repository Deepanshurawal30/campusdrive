import mongoose from 'mongoose';

const versionSchema = new mongoose.Schema(
  {
    versionNumber: { type: Number, required: true },
    sizeBytes: { type: Number, required: true },
    contentHash: { type: String, required: true, index: true },
    storageKey: { type: String, required: true },
    storageUrl: { type: String, required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedByName: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const fileSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    name: { type: String, required: true, trim: true },
    extension: { type: String, required: true, lowercase: true },
    mimeType: { type: String, required: true },
    currentVersionNumber: { type: Number, default: 1 },
    versions: { type: [versionSchema], default: [] },
  },
  { timestamps: true }
);

fileSchema.index({ tenantId: 1, name: 1 }, { unique: true });

export const FileModel = mongoose.model('File', fileSchema);
