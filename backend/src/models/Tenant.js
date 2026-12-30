import mongoose from 'mongoose';
import { SYSTEM_PARAMS } from '../config/systemParams.js';

const tenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    inviteCode: { type: String, required: true, unique: true, uppercase: true, index: true },
    quotaBytes: { type: Number, default: SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES },
    usedBytes: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

export const Tenant = mongoose.model('Tenant', tenantSchema);
