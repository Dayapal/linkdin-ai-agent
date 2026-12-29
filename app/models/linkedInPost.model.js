const mongoose = require('mongoose');
const mongoosePaginate = require('mongoose-paginate-v2');

const LinkedInPostSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  researchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ResearchRecord',
    required: true
  },
  postContent: {
    type: String,
    required: true,
    maxlength: 3000
  },
  hashtags: [{
    type: String,
    match: /^#[a-zA-Z0-9]+$/
  }],
  topicCategory: {
    type: String,
    enum: ['artificial-intelligence', 'web-development', 'software-engineering', 'programming-and-coding', 'technology-industry'],
    required: true
  },
  contentStyle: {
    tone: {
      type: String,
      enum: ['professional', 'casual', 'technical', 'friendly'],
      default: 'professional'
    },
    wordCount: {
      type: Number
    }
  },
  validationResult: {
    isValid: {
      type: Boolean,
      default: false
    },
    issues: [{
      type: String,
      enum: ['unsupported_claim', 'duplicate_content', 'unsupported_statistic', 'invalid_date', 'source_unreliable', 'other']
    }],
    validationDetails: {
      type: String
    }
  },
  publishingStatus: {
    type: String,
    enum: ['draft', 'scheduled', 'published', 'rejected', 'failed'],
    default: 'draft'
  },
  scheduledTime: {
    type: Date
  },
  publishedAt: {
    type: Date
  },
  linkedInPostId: {
    type: String,
    index: true
  },
  linkedInPostUrl: {
    type: String
  },
  errorDetails: {
    type: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Index for user-scoped queries and status
LinkedInPostSchema.index({ userId: 1, publishingStatus: 1 });
LinkedInPostSchema.index({ userId: 1, topicCategory: 1 });
LinkedInPostSchema.index({ linkedInPostId: 1 });

// Method to check if post is published
LinkedInPostSchema.methods.isPublished = function() {
  return this.publishingStatus === 'published';
};

// Method to get display status
LinkedInPostSchema.methods.getStatusDisplay = function() {
  switch (this.publishingStatus) {
    case 'draft':
      return 'Draft';
    case 'scheduled':
      return 'Scheduled';
    case 'published':
      return 'Published';
    case 'rejected':
      return 'Rejected';
    case 'failed':
      return 'Failed';
    default:
      return 'Unknown';
  }
};

// Static method to find drafts for user
LinkedInPostSchema.statics.findDrafts = function(userId) {
  return this.find({ userId, publishingStatus: 'draft' });
};

// Static method to find published posts for user
LinkedInPostSchema.statics.findPublished = function(userId, limit = 20) {
  return this.find({ userId, publishingStatus: 'published' })
    .sort({ publishedAt: -1 })
    .limit(limit);
};

LinkedInPostSchema.plugin(mongoosePaginate);

module.exports = mongoose.model('LinkedInPost', LinkedInPostSchema);