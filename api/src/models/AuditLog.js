import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    // The same formats auditService checks, repeated here as a second line of defence.
    actorType: { type: String, required: true, enum: ['system', 'user'] },
    actorRef: { type: String, match: /^[a-f0-9]{24}$/ },
    action: { type: String, required: true, match: /^[a-z]+(\.[a-z]+)+$/ },
    targetType: { type: String, required: true, match: /^[a-zA-Z]{1,40}$/ },
    targetRef: { type: String, match: /^[a-f0-9]{24}$/ },
    changedFields: { type: [{ type: String, match: /^[a-zA-Z]{1,40}$/ }], default: [] },
    source: { type: String, required: true, enum: ['api', 'script'] },
    requestId: { type: String, match: /^[a-f0-9-]{36}$/ },
  },
  { strict: 'throw', timestamps: { createdAt: true, updatedAt: false } },
);

schema.index({ createdAt: -1 });
schema.index({ targetType: 1, targetRef: 1, createdAt: -1 });

// The trail can be added to but not changed through the app.
function refuse() {
  throw new Error('Audit entries cannot be changed or deleted');
}
schema.pre(
  [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'findOneAndReplace',
    'replaceOne',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
  ],
  refuse,
);
// Bulk calls skip the checks above, so they are not allowed here at all.
schema.pre('insertMany', refuse);
schema.pre('bulkWrite', refuse);
schema.pre('deleteOne', { document: true, query: false }, refuse);
schema.pre('save', function refuseResave() {
  if (!this.isNew) refuse();
});

export const AuditLog = mongoose.model('AuditLog', schema);
