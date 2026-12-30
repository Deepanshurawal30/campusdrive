import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    userName: { type: String, required: true },
    action: {
      type: String,
      enum: ['TENANT_CREATE', 'TENANT_JOIN', 'UPLOAD', 'DOWNLOAD', 'SHARE', 'RESTORE', 'DELETE'],
      required: true,
    },
    fileName: { type: String, default: null },
    details: { type: String, default: '' },
    usedBytesAfter: { type: Number, default: 0 },
  },
  { timestamps: true }
);

activityLogSchema.index({ tenantId: 1, createdAt: -1 });

export const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);
