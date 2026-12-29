const mongoose = require('mongoose');
const mongoosePaginate = require('mongoose-paginate-v2');

const ResearchRecordSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  searchQuery: {
    type: String,
    required: true
  },
  selectedTopic: {
    type: String,
    required: true
  },
  topicCategory: {
    type: String,
    enum: ['artificial-intelligence', 'web-development', 'software-engineering', 'programming-and-coding', 'technology-industry'],
    required: true
  },
  researchSummary: {
    type: String
  },
  sources: [{
    title: {
      type: String,
      required: true
    },
    url: {
      type: String,
      required: true
    },
    snippet: {
      type: String
    },
    publicationDate: {
      type: Date
    },
    reliabilityScore: {
      type: Number,
      min: 0,
      max: 10,
      default: 5
    },
    relevanceScore: {
      type: Number,
      min: 0,
      max: 10,
      default: 5
    }
  }],
  relevanceScore: {
    type: Number,
    min: 0,
    max: 10,
    default: 5
  },
  selectedAt: {
    type: Date,
    default: Date.now
  },
  researchStatus: {
    type: String,
    enum: ['searching', 'evaluating', 'completed', 'failed'],
    default: 'searching'
  },
  completedAt: {
    type: Date
  }
}, {
  timestamps: true
});

// Compound index for user and topic
ResearchRecordSchema.index({ userId: 1, selectedTopic: 1, researchStatus: 1 });

// Static method to find recent research for user
ResearchRecordSchema.statics.findRecentResearch = function(userId, limit = 10) {
  return this.find({ userId })
    .sort({ selectedAt: -1 })
    .limit(limit);
};

ResearchRecordSchema.plugin(mongoosePaginate);

module.exports = mongoose.model('ResearchRecord', ResearchRecordSchema);