const mongoose = require('mongoose');
const mongoosePaginate = require('mongoose-paginate-v2');

const ContentPreferencesSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  enabledTopicCategories: {
    type: [String],
    enum: ['artificial-intelligence', 'web-development', 'software-engineering', 'programming-and-coding', 'technology-industry'],
    default: ['artificial-intelligence', 'web-development', 'software-engineering', 'programming-and-coding', 'technology-industry']
  },
  dailyPublishingHour: {
    type: Number,
    min: 0,
    max: 23,
    default: 9
  },
  timezone: {
    type: String,
    default: 'Asia/Kolkata'
  },
  publishingMode: {
    type: String,
    enum: ['approval', 'automatic'],
    default: 'approval'
  },
  contentLength: {
    type: String,
    enum: ['short', 'normal', 'long'],
    default: 'normal'
  },
  writingPreferences: {
    tone: {
      type: String,
      enum: ['professional', 'casual', 'technical', 'friendly'],
      default: 'professional'
    },
    avoidEmojis: {
      type: Boolean,
      default: true
    },
    avoidClickbait: {
      type: Boolean,
      default: true
    },
    hashtagCount: {
      type: Number,
      min: 1,
      max: 5,
      default: 4
    }
  },
  lastPublishedAt: {
    type: Date
  },
  totalPostsPublished: {
    type: Number,
    default: 0
  },
  draftsAwaitingApproval: {
    type: Number,
    default: 0
  },
  failedPublishingAttempts: {
    type: Number,
    default: 0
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

// Index for user-scoped queries
ContentPreferencesSchema.index({ userId: 1 });

// Method to toggle publishing mode
ContentPreferencesSchema.methods.togglePublishingMode = async function() {
  this.publishingMode = this.publishingMode === 'approval' ? 'automatic' : 'approval';
  await this.save();
  return this.publishingMode;
};

// Method to update preferences
ContentPreferencesSchema.methods.updatePreferences = async function(preferences) {
  const allowedFields = [
    'enabledTopicCategories', 'dailyPublishingHour', 'timezone', 
    'publishingMode', 'contentLength', 'writingPreferences'
  ];
  
  for (const field of allowedFields) {
    if (preferences[field] !== undefined) {
      this[field] = preferences[field];
    }
  }
  await this.save();
  return this;
};

ContentPreferencesSchema.plugin(mongoosePaginate);

module.exports = mongoose.model('ContentPreferences', ContentPreferencesSchema);