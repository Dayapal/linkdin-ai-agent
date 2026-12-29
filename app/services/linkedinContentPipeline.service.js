/**
 * AI LinkedIn Content Generation Pipeline
 * 
 * Orchestrates the complete workflow:
 * 1. Google Search for technology topics
 * 2. Topic selection and evaluation
 * 3. AI content generation
 * 4. Content validation
 * 5. Duplicate detection
 */

const GoogleSearchService = require('./googleSearch.service');
const OpenAIContentService = require('./openaiContent.service');
const TopicSelectionEngine = require('./topicSelection.engine');

class LinkedInContentPipeline {
  constructor(linkedInPostModel, researchRecordModel) {
    this.googleSearch = new GoogleSearchService();
    this.openAI = new OpenAIContentService();
    this.topicEngine = new TopicSelectionEngine(linkedInPostModel);
    this.LinkedInPost = linkedInPostModel;
    this.ResearchRecord = researchRecordModel;
  }

  /**
   * Run the complete daily workflow
   * @param {object} options - Workflow options
   * @param {string} options.userId - User identifier
   * @param {string} options.category - Optional category filter
   * @param {string} options.topic - Optional specific topic
   * @returns {Promise<object>} Workflow result
   */
  async runDailyWorkflow(options = {}) {
    const { userId, category, topic } = options;
    const workflowResult = {
      success: false,
      stages: {},
      errors: [],
      posted: false,
      draftSaved: false,
      topicSelected: null,
      postContent: null
    };

    try {
      // Stage 1: Research
      console.log(`🔍 Stage 1: Starting research for user ${userId}`);
      const researchResult = await this.stage1Research(userId, category);
      workflowResult.stages.research = researchResult;
      
      if (!researchResult.success) {
        workflowResult.errors.push(researchResult.error || 'Research failed');
        return workflowResult;
      }

      // Stage 2: Topic Selection
      console.log('🎯 Stage 2: Selecting best topic');
      const topicResult = await this.stage2TopicSelection(userId, researchResult.topics, topic);
      workflowResult.stages.topicSelection = topicResult;
      
      if (!topicResult.success) {
        workflowResult.errors.push(topicResult.error || 'Topic selection failed');
        return workflowResult;
      }

      workflowResult.topicSelected = topicResult.selectedTopic;

      // Stage 3: Content Generation
      console.log('📝 Stage 3: Generating LinkedIn post');
      const contentResult = await this.stage3ContentGeneration(topicResult.selectedTopic, userId);
      workflowResult.stages.contentGeneration = contentResult;
      
      if (!contentResult.success) {
        workflowResult.errors.push(contentResult.error || 'Content generation failed');
        return workflowResult;
      }

      workflowResult.postContent = contentResult.generatedContent;

      // Stage 4: Content Validation
      console.log('✅ Stage 4: Validating content');
      const validationResult = await this.stage4ContentValidation(contentResult.generatedContent);
      workflowResult.stages.contentValidation = validationResult;
      
      if (!validationResult.isValid) {
        // Try to regenerate if there are fixable issues
        const regeneration = await this.tryRegenerateContent(
          contentResult, validationResult, userId
        );
        if (regeneration) {
          workflowResult.postContent = regeneration;
          workflowResult.stages.contentValidation = { ...validationResult, regenerated: true };
        } else {
          workflowResult.errors.push('Content validation failed, post rejected');
          return workflowResult;
        }
      }

      // Stage 5: Duplicate Detection
      console.log('🔍 Stage 5: Checking for duplicates');
      const duplicateResult = await this.stage5DuplicateCheck(userId, topicResult.selectedTopic);
      workflowResult.stages.duplicateCheck = duplicateResult;
      
      if (duplicateResult.isDuplicate) {
        // Regenerate with different topic
        const regen = await this.regenerateOnDuplicate(userId, category);
        if (regen) {
          workflowResult.topicSelected = regen.selectedTopic;
          workflowResult.postContent = regen.generatedContent;
          workflowResult.stages.duplicateCheck = { ...duplicateResult, regenerated: true };
        } else {
          workflowResult.errors.push('Unable to find non-duplicate topic');
          return workflowResult;
        }
      }

      // Stage 6: Save as Draft
      console.log('💾 Stage 6: Saving as draft');
      const saveResult = await this.stage6SaveAsDraft(
        userId,
        topicResult.selectedTopic,
        workflowResult.postContent,
        researchResult
      );
      workflowResult.stages.saveDraft = saveResult;
      
      if (!saveResult.success) {
        workflowResult.errors.push(saveResult.error || 'Failed to save draft');
        return workflowResult;
      }

      workflowResult.draftSaved = true;
      workflowResult.posted = saveResult.postStatus === 'published';

      console.log('✅ Daily workflow completed successfully');
      return workflowResult;

    } catch (error) {
      console.error('❌ Unexpected error in daily workflow:', error);
      workflowResult.errors.push(error.message || 'Unexpected error');
      return workflowResult;
    }
  }

  /**
   * Stage 1: Google Search research
   * @param {string} userId - User identifier
   * @param {string} category - Optional category filter
   * @returns {Promise<object>} Research result
   */
  async stage1Research(userId, category) {
    try {
      // Search for technology topics
      const searchResults = await this.googleSearch.searchTechnologyTopic(category || 'artificial-intelligence');
      
      if (!searchResults || searchResults.length === 0) {
        return { success: false, error: 'No search results found' };
      }

      // Store research records
      const researchRecords = [];
      for (const result of searchResults.slice(0, 6)) { // Top 6 results
        const record = new this.ResearchRecord({
          userId,
          searchQuery: this.getSearchQuery(category),
          selectedTopic: result.title,
          topicCategory: this.topicEngine.categorizeTopic(result.title),
          researchSummary: result.snippet,
          sources: [{
            title: result.title,
            url: result.url,
            snippet: result.snippet,
            reliabilityScore: result.relevanceScore,
            relevanceScore: result.relevanceScore
          }],
          researchStatus: 'completed'
        });
        
        await record.save();
        researchRecords.push(record);
      }

      return {
        success: true,
        topics: searchResults,
        researchRecords,
        searchQuery: this.getSearchQuery(category)
      };

    } catch (error) {
      console.error('❌ Research stage error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get search query based on category
   * @param {string} category - Topic category
   * @returns {string} Search query
   */
  getSearchQuery(category) {
    const queries = {
      'artificial-intelligence': 'latest AI development artificial intelligence',
      'web-development': 'latest web development JavaScript React',
      'software-engineering': 'software engineering best practices',
      'programming-and-coding': 'programming tips and techniques',
      'technology-industry': 'technology industry announcements'
    };
    return queries[category] || 'technology latest development';
  }

  /**
   * Stage 2: Topic Selection
   * @param {string} userId - User identifier
   * @param {Array} researchResults - Research results from Stage 1
   * @param {string} specificTopic - Optional specific topic
   * @returns {Promise<object>} Topic selection result
   */
  async stage2TopicSelection(userId, researchResults, specificTopic) {
    try {
      let resultsToEvaluate = researchResults;

      // If a specific topic is requested, filter by it
      if (specificTopic) {
        resultsToEvaluate = researchResults.filter(r => 
          r.title.toLowerCase().includes(specificTopic.toLowerCase())
        );
        
        if (resultsToEvaluate.length === 0) {
          return { 
            success: false, 
            error: `No research results match topic: ${specificTopic}` 
          };
        }
      }

      // Select best topic
      const selection = this.topicEngine.selectBestTopic(
        resultsToEvaluate, 
        userId, 
        { selectedCategory: specificTopic }
      );

      if (selection.error) {
        return { success: false, error: selection.error };
      }

      // Update topic history
      const publishedTopics = this.topicEngine.getTopicHistory(userId);
      publishedTopics.push(selection.bestTopic.title);
      // Keep history manageable (last 50 topics)
      if (publishedTopics.length > 50) {
        publishedTopics.shift();
      }
      this.topicEngine.setTopicHistory(userId, publishedTopics);

      return {
        success: true,
        selectedTopic: selection.bestTopic,
        allConsidered: selection.allScoredTopics
      };

    } catch (error) {
      console.error('❌ Topic selection error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Stage 3: Content Generation
   * @param {object} selectedTopic - Selected topic from Stage 2
   * @param {string} userId - User identifier
   * @returns {Promise<object>} Content generation result
   */
  async stage3ContentGeneration(selectedTopic, userId) {
    try {
      // Get recent research for this user to inform generation
      const recentResearch = await this.ResearchRecord.findRecentResearch(userId, 3);
      
      // Build research summary from available sources
      let researchSummary = '';
      if (recentResearch && recentResearch.length > 0) {
        researchSummary = `Based on recent technology research:\n`;
        recentResearch.forEach((record, i) => {
          researchSummary += `${i + 1}. ${record.selectedTopic}: ${record.researchSummary || 'No summary'}\n`;
        });
        researchSummary += '\n';
      }

      // Generate content using OpenAI
      const generationResult = await this.openAI.generatePost({
        topic: selectedTopic.title,
        researchSummary,
        sources: selectedTopic.sources || [],
        contentStyle: {
          tone: 'professional',
          avoidEmojis: true,
          avoidClickbait: true,
          hashtagCount: 4,
          contentLength: 'normal'
        }
      });

      // Validate the generated content
      const validation = this.openAI.validateContent(generationResult.content, selectedTopic.title);

      return {
        success: validation.isValid,
        generatedContent: generationResult.content,
        rawAiOutput: generationResult,
        validationResult: validation,
        researchSummary,
        selectedTopicTitle: selectedTopic.title
      };

    } catch (error) {
      console.error('❌ Content generation error:', error);
      return { 
        success: false, 
        error: error.message,
        generatedContent: null
      };
    }
  }

  /**
   * Stage 4: Content Validation
   * @param {string} content - Generated post content
   * @returns {Promise<object>} Validation result
   */
  stage4ContentValidation(content) {
    try {
      const validation = this.openAI.validateContent(content);
      return {
        success: validation.isValid,
        isValid: validation.isValid,
        issues: validation.issues,
        wordCount: validation.wordCount
      };
    } catch (error) {
      return {
        success: false,
        isValid: false,
        error: error.message
      };
    }
  }

  /**
   * Try to regenerate content on validation failure
   * @param {object} contentResult - Original content generation result
   * @param {object} validation - Validation result
   * @param {string} userId - User identifier
   * @returns {Promise<object|null>} Regenerated content or null
   */
  async tryRegenerateContent(contentResult, validation, userId) {
    const fixableIssues = ['too_short', 'too_long', 'repetitive_structure', 'contains_emoji'];
    const nonFixableIssues = ['potential_unsupported_claim', 'duplicate_content'];

    // If issue is non-fixable, don't regenerate
    if (validation.issues.some(i => nonFixableIssues.includes(i))) {
      console.log('⚠️ Non-fixable validation issues, cannot regenerate');
      return null;
    }

    // Try to regenerate with adjusted prompt
    try {
      const regenerationResult = await this.openAI.generatePost({
        topic: contentResult.selectedTopicTitle,
        researchSummary: contentResult.researchSummary,
        sources: contentResult.sources || [],
        contentStyle: {
          tone: 'professional',
          avoidEmojis: true,
          avoidClickbait: true,
          hashtagCount: 4,
          contentLength: 'normal'
        }
      });

      const regenValidation = this.openAI.validateContent(regenerationResult.content);

      if (regenValidation.isValid) {
        console.log('✅ Content regenerated successfully after validation fix');
        return {
          ...contentResult,
          generatedContent: regenerationResult.content
        };
      } else {
        console.log('⚠️ Regenerated content also has issues');
        return null;
      }
    } catch (error) {
      console.error('❌ Content regeneration error:', error);
      return null;
    }
  }

  /**
   * Stage 5: Duplicate Detection
   * @param {string} userId - User identifier
   * @param {object} selectedTopic - Selected topic
   * @returns {Promise<object>} Duplicate check result
   */
  async stage5DuplicateCheck(userId, selectedTopic) {
    try {
      const publishedPosts = await this.LinkedInPost.findDrafts(userId);
      const publishedTitles = publishedPosts.map(p => p.postContent.substring(0, 100).toLowerCase());

      // Check if the selected topic's title or content would be too similar
      const topicTitle = selectedTopic.title.toLowerCase();
      
      for (const postedContent of publishedTitles) {
        const topicWords = new Set(topicTitle.split(/\s+/));
        const postedWords = new Set(postedContent.split(/\s+/));
        
        if (topicWords.size === 0) return { isDuplicate: false };

        const intersection = [...topicWords].filter(word => postedWords.has(word));
        const similarity = intersection.length / Math.max(topicWords.size, postedWords.size);

        if (similarity > 0.5) {
          return {
            isDuplicate: true,
            similarTo: postedContent,
            similarityScore: similarity
          };
        }
      }

      return { isDuplicate: false };

    } catch (error) {
      console.error('❌ Duplicate check error:', error);
      return { isDuplicate: false, error: error.message };
    }
  }

  /**
   * Regenerate on duplicate detection
   * @param {string} userId - User identifier
   * @param {string} category - Category filter
   * @returns {Promise<object>} Regeneration result
   */
  async regenerateOnDuplicate(userId, category) {
    // Get fresh research results
    const freshResearch = await this.googleSearch.searchTechnologyTopic(category || 'artificial-intelligence');
    
    if (!freshResearch || freshResearch.length === 0) {
      return { success: false, error: 'No fresh research available' };
    }

    // Select a different topic
    const selection = this.topicEngine.evaluateTopics(freshResearch, userId);
    
    if (!selection.bestTopic) {
      return { success: false, error: 'No alternative topics found' };
    }

    // Generate content for the new topic
    const contentResult = await this.stage3ContentGeneration(selection.bestTopic, userId);

    return {
      success: contentResult.success,
      selectedTopic: contentResult.selectedTopicTitle || selection.bestTopic.title,
      generatedContent: contentResult.generatedContent
    };
  }

  /**
   * Stage 6: Save as Draft
   * @param {string} userId - User identifier
   * @param {object} selectedTopic - Selected topic
   * @param {string} postContent - Generated post content
   * @param {object} researchResult - Research data
   * @returns {Promise<object>} Save result
   */
  async stage6SaveAsDraft(userId, selectedTopic, postContent, researchResult) {
    try {
      const post = new this.LinkedInPost({
        userId,
        researchId: researchResult.researchRecords ? researchResult.researchRecords[0]._id : null,
        postContent,
        hashtags: this.generateHashtags(selectedTopic.title),
        topicCategory: selectedTopic.topicCategory || 'artificial-intelligence',
        publishingStatus: 'draft',
        contentStyle: {
          tone: 'professional',
          wordCount: postContent.trim().split(/\s+/).length
        }
      });

      await post.save();

      return {
        success: true,
        postId: post._id,
        postStatus: 'draft',
        message: 'Post saved as draft successfully'
      };

    } catch (error) {
      console.error('❌ Draft save error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Generate relevant hashtags for the post
   * @param {string} title - Post title
   * @returns {Array} Hashtags array
   */
  generateHashtags(title) {
    const lowerTitle = title.toLowerCase();
    const baseHashtags = [
      '#SoftwareEngineering',
      '#Development',
      '#TechNews',
      '#Programming'
    ];

    // Category-specific hashtags
    const categoryHashtags = {
      'artificial-intelligence': ['#ArtificialIntelligence', '#AIAgent', '#MachineLearning'],
      'web-development': ['#WebDevelopment', '#JavaScript', '#React'],
      'software-engineering': ['#SoftwareEngineering', '#SystemDesign', '#CleanCode'],
      'programming-and-coding': ['#Programming', '#Code', '#Developer'],
      'technology-industry': ['#TechIndustry', '#Innovation', '#TechNews']
    };

    const detectedCategory = this.topicEngine.categorizeTopic(title);
    const categoryTags = categoryHashtags[detectedCategory] || [];

    // Combine base + category, limit to 4-5 total
    const allTags = [...baseHashtags, ...categoryHashtags];
    const selectedTags = allTags.slice(0, 5); // Max 5 hashtags

    return selectedTags;
  }
}

module.exports = LinkedInContentPipeline;