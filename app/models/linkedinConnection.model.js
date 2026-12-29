const mongoose = require('mongoose');
const mongoosePaginate = require('mongoose-paginate-v2');

const LinkedInConnectionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  linkedInMemberId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  accessToken: {
    type: String,
    select: false, // Never return in queries by default
  },
  refreshToken: {
    type: String,
    select: false,
  },
  tokenExpiry: {
    type: Date,
  },
  tokenCreatedAt: {
    type: Date,
    default: Date.now,
  },
  scope: {
    type: String,
    enum: ['r_liteprofile', 'r_emailaddress', 'w_member_social', 'rw_member_social'],
    default: 'w_member_social',
  },
  status: {
    type: String,
    enum: ['connected', 'disconnected', 'error', 'pending'],
    default: 'pending',
  },
  connectedAt: {
    type: Date,
  },
  lastUsedAt: {
    type: Date,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
}, {
  timestamps: true,
});

// Index for user-scoped queries
LinkedInConnectionSchema.index({ userId: 1, status: 1 });

// Method to check if token is valid
LinkedInConnectionSchema.methods.isTokenValid = function() {
  if (!this.tokenExpiry) return false;
  return new Date() < this.tokenExpiry;
};

// Method to get valid access token (may trigger refresh)
LinkedInConnectionSchema.methods.getAccessToken = async function() {
  if (this.isTokenValid()) {
    return this.accessToken;
  }
  // Token expired - would need to refresh using refreshToken
  // For now, return null to indicate need for re-auth
  return null;
};

// Static method to find by user ID
LinkedInConnectionSchema.statics.findByUserId = function(userId) {
  return this.findOne({ userId });
};

LinkedInConnectionSchema.plugin(mongoosePaginate);

module.exports = mongoose.model('LinkedInConnection', LinkedInConnectionSchema);