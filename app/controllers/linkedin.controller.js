const express = require('express');
const router = express.Router();
const LinkedInConnection = require('../models/linkedinConnection.model');
const ContentPreferences = require('../models/contentPreferences.model');
const mongoose = require('mongoose');

// @route   GET /api/linkedin/connection/status
// @desc    Get LinkedIn connection status
// @access  Private
router.get('/connection/status', async (req, res) => {
  try {
    // In a real app, userId would come from auth middleware
    const userId = req.user ? req.user.id : 'demo-user';
    
    const connection = await LinkedInConnection.findByUserId(userId);
    
    if (!connection) {
      return res.json({
        status: 'not_connected',
        connected: false
      });
    }

    // Check if token is still valid
    const isValid = connection.isTokenValid();

    res.json({
      status: connection.status,
      connected: true,
      memberId: connection.linkedInMemberId,
      tokenValid: isValid,
      connectedAt: connection.connectedAt,
      lastUsedAt: connection.lastUsedAt
    });
  } catch (error) {
    console.error('❌ Error fetching connection status:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/linkedin/connection/authorize
// @desc    Initiate LinkedIn OAuth authorization
// @access  Private
router.get('/connection/authorize', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : 'demo-user';
    
    // LinkedIn OAuth 2.0 authorization URL
    const clientId = process.env.LINKEDIN_CLIENT_ID;
    const redirectUri = process.env.LINKEDIN_REDIRECT_URI || 'http://localhost:3000/auth/linkedin/callback';
    const state = Buffer.from(JSON.stringify({ userId, state: 'linkedin_auth' })).toString('base64');
    
    const authUrl = `https://www.linkedin.com/oauth/v2/authorization?`;
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'r_liteprofile r_emailaddress w_member_social',
      state: state,
      off_domain: 'true'
    });
    
    res.json({ authorizeUrl: `${authUrl}${params.toString()}` });
  } catch (error) {
    console.error('❌ Error initiating LinkedIn auth:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/linkedin/callback
// @desc    Handle LinkedIn OAuth callback
// @access  Private
router.get('/callback', async (req, res) => {
  try {
    const code = req.query.code;
    const state = req.query.state;
    
    if (!code) {
      return res.status(400).json({ message: 'Authorization code not provided' });
    }
    
    // Exchange authorization code for access token
    const clientId = process.env.LINKEDIN_CLIENT_ID;
    const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
    const redirectUri = process.env.LINKEDIN_REDIRECT_URI || 'http://localhost:3000/auth/linkedin/callback';
    
    const tokenResponse = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: redirectUri,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });
    
    const tokenData = await tokenResponse.json();
    
    if (tokenData.error) {
      return res.status(400).json({ message: `LinkedIn auth error: ${tokenData.error_description}` });
    }
    
    // Get member profile with the access token
    const memberResponse = await fetch('https://api.linkedin.com/v2/me', {
      headers: {
        'Authorization': `Bearer ${tokenData.access_token}`,
      },
    });
    
    const memberData = await memberResponse.json();
    
    // Find or create user's LinkedIn connection
    let connection = await LinkedInConnection.findByUserId(req.user.id);
    
    if (connection) {
      // Update existing connection
      connection.linkedInMemberId = memberData.id;
      connection.accessToken = tokenData.access_token;
      connection.refreshToken = tokenData.refresh_token || connection.refreshToken;
      connection.tokenExpiry = tokenData.expires_in 
        ? new Date(Date.now() + tokenData.expires_in * 1000)
        : connection.tokenExpiry;
      connection.scope = tokenData.scope || connection.scope;
      connection.status = 'connected';
      connection.connectedAt = new Date();
      connection.lastUsedAt = new Date();
    } else {
      // Create new connection
      connection = new LinkedInConnection({
        userId: req.user.id,
        linkedInMemberId: memberData.id,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        tokenExpiry: tokenData.expires_in 
          ? new Date(Date.now() + tokenData.expires_in * 1000)
          : null,
        scope: tokenData.scope,
        status: 'connected',
      });
    }
    
    await connection.save();
    
    // Also ensure content preferences exist
    let preferences = await ContentPreferences.findOne({ userId: req.user.id });
    if (!preferences) {
      preferences = new ContentPreferences({
        userId: req.user.id,
        dailyPublishingHour: 9,
        timezone: 'Asia/Kolkata',
        publishingMode: 'approval'
      });
      await preferences.save();
    }
    
    res.json({
      success: true,
      status: 'connected',
      memberId: memberData.id,
      connectedAt: new Date(),
      message: 'LinkedIn account connected successfully'
    });
    
  } catch (error) {
    console.error('❌ Error handling LinkedIn callback:', error);
    res.status(500).json({ message: 'Server error during OAuth callback' });
  }
});

// @route   POST /api/linkedin/connection/disconnect
// @desc    Disconnect LinkedIn account
// @access  Private
router.post('/connection/disconnect', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : 'demo-user';
    
    await LinkedInConnection.findOneAndUpdate(
      { userId },
      { 
        status: 'disconnected',
        accessToken: null,
        refreshToken: null,
        tokenExpiry: null
      }
    );
    
    res.json({
      success: true,
      message: 'LinkedIn account disconnected'
    });
  } catch (error) {
    console.error('❌ Error disconnecting LinkedIn:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/linkedin/preferences
// @desc    Get publishing preferences
// @access  Private
router.get('/preferences', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : 'demo-user';
    
    let preferences = await ContentPreferences.findOne({ userId });
    
    if (!preferences) {
      preferences = new ContentPreferences({ userId });
      await preferences.save();
    }
    
    res.json({
      success: true,
      preferences
    });
  } catch (error) {
    console.error('❌ Error fetching preferences:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST /api/linkedin/preferences
// @desc    Update publishing preferences
// @access  Private
router.post('/preferences', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : 'demo-user';
    const preferencesData = req.body;
    
    let preferences = await ContentPreferences.findOne({ userId });
    
    if (!preferences) {
      preferences = new ContentPreferences({ userId });
    }
    
    // Update allowed fields
    const allowedFields = [
      'enabledTopicCategories', 'dailyPublishingHour', 'timezone', 
      'publishingMode', 'contentLength', 'writingPreferences'
    ];
    
    for (const field of allowedFields) {
      if (preferencesData[field] !== undefined) {
        preferences[field] = preferencesData[field];
      }
    }
    
    preferences.updatedAt = Date.now();
    await preferences.save();
    
    res.json({
      success: true,
      preferences
    });
  } catch (error) {
    console.error('❌ Error updating preferences:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/linkedin/posts/drafts
// @desc    Get draft posts
// @access  Private
router.get('/posts/drafts', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : 'demo-user';
    
    const drafts = await LinkedInPost.findDrafts(userId);
    
    res.json({
      success: true,
      drafts
    });
  } catch (error) {
    console.error('❌ Error fetching drafts:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   GET /api/linkedin/posts/history
// @desc    Get publishing history
// @access  Private
router.get('/posts/history', async (req, res) => {
  try {
    const userId = req.user ? req.user.id : 'demo-user';
    const limit = parseInt(req.query.limit) || 20;
    
    const publishedPosts = await LinkedInPost.findPublished(userId, limit);
    
    res.json({
      success: true,
      posts: publishedPosts,
      totalPublished: publishedPosts.length
    });
  } catch (error) {
    console.error('❌ Error fetching publishing history:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// @route   POST /api/linkedin/posts/approve
// @desc    Approve and publish a draft post
// @access  Private
router.post('/posts/approve', async (req, res) => {
  try {
    const { postId } = req.body;
    const userId = req.user ? req.user.id : 'demo-user';
    
    if (!postId) {
      return res.status(400).json({ message: 'Post ID required' });
    }
    
    const post = await LinkedInPost.findOne({
      _id: postId,
      userId
    });
    
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }
    
    if (post.publishingStatus !== 'draft') {
      return res.status(400).json({ message: 'Post is not in draft status' });
    }
    
    // Check if LinkedIn is connected
    const connection = await LinkedInConnection.findByUserId(userId);
    
    if (!connection || connection.status !== 'connected') {
      return res.status(400).json({
        message: 'LinkedIn account not connected. Connect account first.'
      });
    }
    
    // If automatic publishing mode, publish directly
    // If approval mode, we would normally show for review first
    // Here we'll publish directly for simplicity
    
    // Publish to LinkedIn
    const publishResult = await this._publishToLinkedIn(post, connection);
    
    if (publishResult.success) {
      post.publishingStatus = 'published';
      post.linkedInPostId = publishResult.postId;
      post.linkedInPostUrl = publishResult.postUrl;
      post.publishedAt = new Date();
      
      // Update user preferences
      let preferences = await ContentPreferences.findOne({ userId });
      if (!preferences) {
        preferences = new ContentPreferences({ userId });
      }
      preferences.totalPostsPublished = (preferences.totalPostsPublished || 0) + 1;
      preferences.lastPublishedAt = new Date();
      await preferences.save();
      
      await post.save();
      
      res.json({
        success: true,
        postId: post._id,
        linkedInPostUrl: publishResult.postUrl,
        message: 'Post published successfully to LinkedIn'
      });
    } else {
      post.publishingStatus = 'failed';
      post.errorDetails = publishResult.error;
      await post.save();
      
      res.status(500).json({
        success: false,
        error: publishResult.error || 'Failed to publish to LinkedIn'
      });
    }
    
  } catch (error) {
    console.error('❌ Error approving/post publishing:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Helper method to publish to LinkedIn
async _publishToLinkedIn(post, connection) {
  try {
    const accessToken = connection.accessToken;
    
    // LinkedIn API post creation
    const response = await fetch('https://api.linkedin.com/v2/ugcPosts', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify({
        author: `urn:li:person:${connection.linkedInMemberId}`,
        lifecycle: 'PUBLISHED',
        text: {
          text: post.postContent
        },
        visibility: {
          "com.linkedin.ugcMember.sharedContent": "PRIVATE_EXTERNAL"
        }
      }),
    });
    
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.message || 'LinkedIn API error');
    }
    
    return {
      success: true,
      postId: data.id,
      postUrl: `https://www.linkedin.com/feed/update/${data.id}`
    };
    
  } catch (error) {
    console.error('❌ LinkedIn publishing error:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

module.exports = router;