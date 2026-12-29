const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth.middleware');
const linkedinController = require('../controllers/linkedin.controller');
const publishingJobController = require('../controllers/publishingJob.controller');
const contentPipeline = require('../services/linkedinContentPipeline.service');

// Base API routes prefix
const API_PREFIX = '/api/v1';

// LinkedIn OAuth and connection routes
router.get(`${API_PREFIX}/linkedin/connection/status`, auth, linkedinController.connectionStatus);
router.get(`${API_PREFIX}/linkedin/connection/authorize`, auth, linkedinController.initiateAuth);
router.get(`${API_PREFIX}/linkedin/callback`, auth, linkedinController.oauthCallback);
router.post(`${API_PREFIX}/linkedin/connection/disconnect`, auth, linkedinController.disconnectAccount);
router.get(`${API_PREFIX}/linkedin/preferences`, auth, linkedinController.getPreferences);
router.post(`${API_PREFIX}/linkedin/preferences`, auth, linkedinController.updatePreferences);
router.get(`${API_PREFIX}/linkedin/posts/drafts`, auth, linkedinController.getDrafts);
router.get(`${API_PREFIX}/linkedin/posts/history`, auth, linkedinController.getPublishingHistory);
router.post(`${API_PREFIX}/linkedin/posts/approve`, auth, linkedinController.approvePost);

// Daily scheduler routes
router.post(`${API_PREFIX}/scheduler/start`, auth, async (req, res) => {
  try {
    // In a real app, the scheduler would be started once per server
    // and user preferences would be configured
    res.json({ 
      success: true, 
      message: 'Scheduler configuration received',
      note: 'Scheduler should be started by system administrator'
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Run manual daily workflow
router.post(`${API_PREFIX}/workflow/run-daily`, auth, async (req, res) => {
  try {
    const userId = req.user.id;
    const { category } = req.body;
    
    const result = await contentPipeline.runDailyWorkflow({ userId, category });
    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Health check
router.get(`${API_PREFIX}/health`, (req, res) => {
  res.json({ status: 'ok' });
});

module.exports = router;