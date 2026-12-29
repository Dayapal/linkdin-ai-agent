const mongoose = require('mongoose');
const mongoosePaginate = require('mongoose-paginate-v2');

const PublishingJobSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  jobType: {
    type: String,
    enum: ['daily-research', 'content-generation', 'content-validation', 'linkedin-publishing'],
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'running', 'completed', 'failed', 'cancelled'],
    default: 'pending'
  },
  scheduledExecutionTime: {
    type: Date,
    required: true
  },
  executionStartTime: {
    type: Date
  },
  executionEndTime: {
    type: Date
  },
  retryCount: {
    type: Number,
    default: 0
  },
  maxRetries: {
    type: Number,
    default: 3
  },
  idempotencyKey: {
    type: String,
    unique: true,
    index: true
  },
  executionLogs: [{
    timestamp: {
      type: Date,
      default: Date.now
    },
    level: {
      type: String,
      enum: ['info', 'warn', 'error', 'debug']
    },
    message: {
      type: String
    }
  }],
  result: {
    type: String
  },
  errorMessage: {
    type: String
  },
  linkedInPostId: {
    type: String
  },
  researchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ResearchRecord'
  },
  postId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LinkedInPost'
  }
}, {
  timestamps: true
});

// Index for job status queries
PublishingJobSchema.index({ userId: 1, status: 1 });
PublishingJobSchema.index({ scheduledExecutionTime: 1 });
PublishingJobSchema.index({ idempotencyKey: 1 });

// Static method to find pending jobs
PublishingJobSchema.statics.findPending = function() {
  return this.find({ status: 'pending' });
};

// Static method to find running jobs
PublishingJobSchema.statics.findRunning = function() {
  return this.find({ status: 'running' });
};

// Static method to find completed jobs for user
PublishingJobSchema.statics.findCompletedByUser = function(userId, limit = 20) {
  return this.find({ userId, status: 'completed' })
    .sort({ executionEndTime: -1 })
    .limit(limit);
};

// Static method to find failed jobs
PublishingJobSchema.statics.findFailed = function(userId, limit = 10) {
  return this.find({ userId, status: 'failed' })
    .sort({ executionEndTime: -1 })
    .limit(limit);
};

// Method to mark as running
PublishingJobSchema.methods.markRunning = async function() {
  this.status = 'running';
  this.executionStartTime = new Date();
  await this.save();
};

// Method to mark as completed
PublishingJobSchema.methods.markCompleted = async function(result) {
  this.status = 'completed';
  this.executionEndTime = new Date();
  this.result = result;
  await this.save();
};

// Method to mark as failed
PublishingJobSchema.methods.markFailed = async function(errorMessage) {
  this.status = 'failed';
  this.executionEndTime = new Date();
  this.errorMessage = errorMessage;
  this.retryCount += 1;
  await this.save();
};

// Method to check if can retry
PublishingJobSchema.methods.canRetry = function() {
  return this.retryCount < this.maxRetries;
};

PublishingJobSchema.plugin(mongoosePaginate);

module.exports = mongoose.model('PublishingJob', PublishingJobSchema);