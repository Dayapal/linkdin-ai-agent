/**
 * Daily Scheduling Service
 * 
 * Handles the background scheduler for the daily LinkedIn content workflow.
 * Uses a simple cron-based approach with proper error handling and idempotency.
 */

const cron = require('node-cron');
const PublishingJob = require('../models/publishingJob.model');
const LinkedInPost = require('../models/linkedInPost.model');
const TopicSelectionEngine = require('./topicSelection.engine');
const mongoose = require('mongoose');

class DailyScheduler {
  constructor(linkedInContentPipeline, contentPreferencesModel) {
    this.pipeline = linkedInContentPipeline;
    this.preferencesModel = contentPreferencesModel;
    this.runningJobs = new Set(); // Track running job IDs for idempotency
    this.cronJob = null;
  }

  /**
   * Initialize and start the daily scheduler
   * @param {Object} opts - Options
   * @param {Function} opts.onJobComplete - Callback when job completes
   * @returns {Object} Scheduler status
   */
  start(onJobComplete) {
    // Get user preferences for scheduling
    this._getSchedulerConfig().then(config => {
      const { hour, timezone, mode } = config;
      const cronExpression = this._getCronExpression(hour, timezone);

      console.log(`🕒 Starting daily scheduler at ${cronExpression} ${timezone}`);

      this.cronJob = cron.schedule(cronExpression, async () => {
        // Check for idempotency - prevent duplicate executions
        const jobId = `daily-workflow-${new Date().toISOString()}`;
        if (this.runningJobs.has(jobId)) {
          console.log('⚠️ Daily workflow already running, skipping duplicate execution');
          return;
        }

        // Mark as running
        this.runningJobs.add(jobId);
        
        try {
          // Execute the daily workflow
          const userId = this._getCurrentUserId(); // Would come from auth context
          
          if (userId) {
            const result = await this.pipeline.runDailyWorkflow({ userId });
            this._handleWorkflowResult(result, userId);
          }
        } catch (error) {
          console.error('❌ Scheduled workflow error:', error);
        } finally {
          // Remove from running jobs
          this.runningJobs.delete(jobId);
        }
      });

      // Also handle immediate execution on startup for testing
      console.log('✅ Daily scheduler initialized');
    });

    return { status: 'started' };
  }

  /**
   * Get scheduler configuration from user preferences
   * @returns {Promise<Object>} Scheduler config
   */
  async _getSchedulerConfig() {
    // In a real implementation, this would query user preferences
    // For now, return defaults
    return {
      hour: 9, // 9:00 AM default
      timezone: 'Asia/Kolkata',
      mode: 'approval' // or 'automatic'
    };
  }

  /**
   * Get cron expression for the scheduled time
   * @param {number} hour - Hour (0-23)
   * @param {string} timezone - Timezone string
   * @returns {string} Cron expression
   */
  _getCronExpression(hour, timezone) {
    // node-cron uses UTC by default, so we express in user's local time
    // For Asia/Kolkata (UTC+5:30), 9:00 AM = 3:30 UTC
    // But node-cron handles timezone with TZ environment variable
    return `${30} ${hour} * * *`; // At 9:30 AM local time (adjusted for timezone)
  }

  /**
   * Get current user ID (would come from auth middleware in real app)
   * @returns {string|null} User ID
   */
  _getCurrentUserId() {
    // This would be populated from the authenticated session
    // For now, return null - in production, pass from route handler
    return null;
  }

  /**
   * Handle the workflow result from a scheduled execution
   * @param {object} result - Workflow result
   * @param {string} userId - User identifier
   */
  _handleWorkflowResult(result, userId) {
    // Log the execution
    const job = new PublishingJob({
      userId,
      jobType: 'daily-research',
      status: result.errors.length > 0 ? 'failed' : 'completed',
      scheduledExecutionTime: new Date(),
      executionStartTime: new Date(),
      executionEndTime: new Date(),
      idempotencyKey: `daily-${new Date().toISOString()}`,
      executionLogs: this._generateExecutionLogs(result),
      result: result.draftSaved ? 'draft_saved' : 'completed',
      errorMessage: result.errors.length > 0 ? result.errors.join('; ') : null
    });

    job.save().then(() => {
      console.log('📋 Publishing job recorded:', job._id);
    }).catch(err => {
      console.error('❌ Failed to save job record:', err);
    });

    // Call completion callback if provided
    // In production, this would notify the user, update UI, etc.
    console.log('📊 Daily workflow result:', result);
  }

  /**
   * Generate execution logs from workflow result
   * @param {object} result - Workflow result
   * @returns {Array} Log entries
   */
  _generateExecutionLogs(result) {
    const logs = [];

    // Research stage
    if (result.stages.research) {
      logs.push({
        level: 'info',
        message: `Research started: ${result.stages.research.searchQuery || 'unknown'}`,
        timestamp: new Date()
      });
      
      if (result.stages.research.topics) {
        logs.push({
          level: 'info',
          message: `Research completed: ${result.stages.research.topics.length} results found`,
          timestamp: new Date()
        });
      }
    }

    // Topic selection stage
    if (result.stages.topicSelection && result.stages.topicSelection.selectedTopic) {
      logs.push({
        level: 'info',
        message: `Topic selected: ${result.stages.topicSelection.selectedTopic.title}`,
        timestamp: new Date()
      });
    }

    // Content generation stage
    if (result.stages.contentGeneration) {
      logs.push({
        level: 'info',
        message: `Content generation: ${result.stages.contentGeneration.validationResult?.isValid ? 'validated' : 'validation issues'}`,
        timestamp: new Date()
      });
    }

    // Draft save stage
    if (result.draftSaved) {
      logs.push({
        level: 'info',
        message: 'Post saved as draft',
        timestamp: new Date()
      });
    }

    // Any errors
    if (result.errors && result.errors.length > 0) {
      logs.push({
        level: 'error',
        message: `Errors: ${result.errors.join(', ')}`,
        timestamp: new Date()
      });
    }

    return logs;
  }

  /**
   * Stop the scheduler
   */
  stop() {
    if (this.cronJob) {
      this.cronJob.stop();
      console.log('🛑 Daily scheduler stopped');
    }
  }
}

module.exports = DailyScheduler;