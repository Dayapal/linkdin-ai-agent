/**
 * Topic Selection Engine
 * 
 * Evaluates discovered topics based on multiple criteria and selects the strongest
 * suitable topic for LinkedIn publishing. Maintains topic history to prevent repetition.
 */

class TopicSelectionEngine {
  constructor(linkedInPostModel) {
    this.LinkedInPost = linkedInPostModel;
    this.topicHistory = new Map(); // userId -> Array of published topics
    this.categoryRotation = {
      'artificial-intelligence': 0,
      'web-development': 0,
      'software-engineering': 0,
      'programming-and-coding': 0,
      'technology-industry': 0
    };
  }

  /**
   * Set the user's topic history
   * @param {string} userId - User identifier
   * @param {Array} topics - Array of previously published topic strings/IDs
   */
  setTopicHistory(userId, topics) {
    this.topicHistory.set(userId, topics || []);
  }

  /**
   * Get the user's topic history
   * @param {string} userId - User identifier
   * @returns {Array} Previously published topics
   */
  getTopicHistory(userId) {
    return this.topicHistory.get(userId) || [];
  }

  /**
   * Evaluate and score discovered topics
   * @param {Array} researchResults - Array of research result objects
   * @param {string} userId - User identifier
   * @param {string} selectedTopic - Already selected topic (if any)
   * @returns {object} Best topic with score and reasoning
   */
  async evaluateTopics(researchResults, userId, selectedTopic = null) {
    if (!researchResults || researchResults.length === 0) {
      return { error: 'No research results provided' };
    }

    const publishedTopics = this.getTopicHistory(userId);
    const scores = [];

    for (const result of researchResults) {
      const score = this.calculateTopicScore(result, publishedTopics, selectedTopic);
      scores.push({
        ...result,
        qualityScore: score,
        reasoning: this.getScoreReasoning(score, result)
      });
    }

    // Sort by quality score descending
    scores.sort((a, b) => b.qualityScore - a.qualityScore);

    const bestTopic = scores[0];
    return {
      bestTopic,
      allScoredTopics: scores,
      totalEvaluated: scores.length
    };
  }

  /**
   * Calculate quality score for a topic (0-100)
   * @param {object} result - Research result
   * @param {Array} publishedTopics - Previously published topics
   * @param {string} selectedTopic - Already selected topic
   * @returns {number} Quality score (0-100)
   */
  calculateTopicScore(result, publishedTopics, selectedTopic) {
    const { title, url, snippet, relevanceScore, reliabilityScore } = result;
    let score = 0;

    // 1. Relevance to developers (0-25 points)
    const devRelevance = this.calculateDeveloperRelevance(title, snippet);
    score += devRelevance * 2.5; // Scale 0-10 to 0-25

    // 2. Recency (0-20 points)
    const recencyScore = this.calculateRecencyScore(title, snippet);
    score += recencyScore * 2; // Scale 0-10 to 0-20

    // 3. Technical usefulness (0-20 points)
    const usefulness = this.calculateUsefulness(title, snippet);
    score += usefulness * 2;

    // 4. Source reliability (0-15 points)
    const reliability = reliabilityScore || 5;
    score += (reliability / 10) * 15;

    // 5. Category balance / rotation (0-15 points)
    const rotationScore = this.calculateCategoryRotation(title, publishedTopics);
    score += rotationScore * 1.5; // Scale 0-10 to 0-15

    // 6. Duplicate content penalty
    const isDuplicate = this.isTopicDuplicate(title, publishedTopics);
    if (isDuplicate) {
      score -= 30; // Heavy penalty for duplicates
    }

    // 7. Match with already selected topic
    if (selectedTopic && title.toLowerCase().includes(selectedTopic.toLowerCase())) {
      score += 5; // Small bonus for matching requested category
    }

    return Math.max(0, Math.min(100, score)); // Clamp to 0-100
  }

  /**
   * Calculate developer relevance score
   * @param {string} title - Post title
   * @param {string} snippet - Content snippet
   * @returns {number} Score 0-10
   */
  calculateDeveloperRelevance(title, snippet) {
    const text = (title + ' ' + snippet).toLowerCase();
    const devKeywords = [
      'javascript', 'react', 'node', 'python', 'api', 'database', 
      'architecture', 'framework', 'algorithm', 'coding', 'development',
      'software', 'server', 'client', 'full stack', 'mern', 'next.js'
    ];

    let matches = 0;
    for (const keyword of devKeywords) {
      if (text.includes(keyword)) {
        matches++;
      }
    }

    // Base relevance + bonus for dev keywords
    return 3 + Math.min(matches * 1.2, 7);
  }

  /**
   * Calculate recency score
   * @param {string} title - Post title
   * @param {string} snippet - Content snippet
   * @returns {number} Score 0-10
   */
  calculateRecencyScore(title, snippet) {
    const text = (title + ' ' + snippet).toLowerCase();
    
    // Check for recent time indicators
    const recentPatterns = [
      /latest/i, /new /i, /announced /i, /just released/i,
      /202[0-9]/i, /hours ago/i, /days ago/i,
      /recent /i, /update/i, /release notes/i
    ];

    let recency = 5; // Base score
    for (const pattern of recentPatterns) {
      if (pattern.test(text)) {
        recency += 1;
      }
    }

    // Boost if date is in snippet
    const datePattern = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}/i;
    if (datePattern.test(text)) {
      recency += 1;
    }

    return Math.min(recency, 10);
  }

  /**
   * Calculate technical usefulness score
   * @param {string} title - Post title
   * @param {string} snippet - Content snippet
   * @returns {number} Score 0-10
   */
  calculateUsefulness(title, snippet) {
    const text = (title + ' ' + snippet).toLowerCase();
    const usefulnessKeywords = [
      'how to', 'tutorial', 'example', 'best practice', 'common mistake',
      'guide', 'technique', 'method', 'pattern', 'optimization',
      'performance', 'step by step', 'practical', 'use case'
    ];

    let matches = 0;
    for (const keyword of usefulnessKeywords) {
      if (text.includes(keyword)) {
        matches++;
      }
    }

    return 3 + Math.min(matches * 1.5, 7);
  }

  /**
   * Calculate category rotation score
   * @param {string} title - Post title
   * @param {Array} publishedTopics - Previously published topics
   * @returns {number} Score 0-10
   */
  calculateCategoryRotation(title, publishedTopics) {
    if (!publishedTopics || publishedTopics.length === 0) {
      return 10; // No history, maximum rotation score
    }

    // Categorize the title
    const category = this.categorizeTopic(title);
    
    // Count how many times this category was published
    let categoryCount = 0;
    for (const published of publishedTopics) {
      const publishedCategory = this.categorizeTopic(published);
      if (publishedCategory === category) {
        categoryCount++;
      }
    }

    // Score based on how much rotation is needed
    // Less = better (more rotation)
    const maxInRow = 3; // Maximum posts in same category
    if (categoryCount >= maxInRow) {
      return 2; // Penalty for recent same-category posts
    } else if (categoryCount >= 1) {
      return 6; // Moderate rotation
    } else {
      return 10; // Fresh category
    }
  }

  /**
   * Categorize a topic title
   * @param {string} title - Topic title
   * @returns {string} Category string
   */
  categorizeTopic(title) {
    const lower = title.toLowerCase();
    
    if (/ai|artificial intelligence|llm|agent/.test(lower)) return 'artificial-intelligence';
    if (/react|next\.js|javascript|node\.js|express/.test(lower)) return 'web-development';
    if (/architecture|design pattern|clean code|system design/.test(lower)) return 'software-engineering';
    if (/javascript|python|java|algorithm|data structure|coding/.test(lower)) return 'programming-and-coding';
    if (/announcement|release|open source|github|company/.test(lower)) return 'technology-industry';

    return 'programming-and-coding'; // Default
  }

  /**
   * Check if a topic is duplicate of previously published
   * @param {string} title - New topic title
   * @param {Array} publishedTopics - Previously published titles
   * @returns {boolean} Whether it's a duplicate
   */
  isTopicDuplicate(title, publishedTopics) {
    if (!publishedTopics || publishedTopics.length === 0) {
      return false;
    }

    const lowerTitle = title.toLowerCase().trim();
    
    for (const published of publishedTopics) {
      const lowerPublished = published.toLowerCase().trim();
      
      // Check for exact match
      if (lowerTitle === lowerPublished) {
        return true;
      }

      // Check for substantial similarity ( > 70% word overlap)
      const titleWords = new Set(lowerTitle.split(/\s+/));
      const publishedWords = new Set(lowerPublished.split(/\s+/));
      
      if (titleWords.size === 0) continue;
      
      const intersection = [...titleWords].filter(word => publishedWords.has(word));
      const similarity = intersection.length / Math.max(titleWords.size, publishedWords.size);
      
      if (similarity > 0.7) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get reasoning for the quality score
   * @param {number} score - Quality score
   * @param {object} result - Research result
   * @returns {string} Reasoning text
   */
  getScoreReasoning(score, result) {
    const reasons = [];

    if (score >= 80) {
      reasons.push('Excellent relevance and recency');
    } else if (score >= 60) {
      reasons.push('Good technical relevance');
    } else if (score >= 40) {
      reasons.push('Moderate relevance, may need research refinement');
    } else {
      reasons.push('Low relevance, consider different topic');
    }

    // Add specific factors
    if (result.relevanceScore && result.relevanceScore >= 8) {
      reasons.push('High search relevance');
    }
    if (result.reliabilityScore && result.reliabilityScore >= 8) {
      reasons.push('Reliable source');
    }

    return reasons.join('. ');
  }

  /**
   * Select the best topic from research results
   * @param {Array} researchResults - Array of research result objects
   * @param {string} userId - User identifier
   * @param {object} options - Selection options
   * @param {string} options.selectedCategory - Optional category filter
   * @returns {object} Selected topic with full details
   */
  selectBestTopic(researchResults, userId, options = {}) {
    const { selectedCategory } = options;

    // Filter by category if specified
    let filteredResults = researchResults;
    if (selectedCategory) {
      filteredResults = researchResults.filter(r => 
        this.categorizeTopic(r.title) === selectedCategory
      );
      
      if (filteredResults.length === 0) {
        // Category has no results, fall back to all
        filteredResults = researchResults;
      }
    }

    // Evaluate topics
    const evaluation = this.evaluateTopics(filteredResults, userId);

    if (!evaluation.bestTopic) {
      return { error: 'No suitable topics found' };
    }

    // Add selection metadata
    const selected = {
      ...evaluation.bestTopic,
      selectionReason: this.getSelectionReason(evaluation.bestTopic),
      selectedAt: new Date()
    };

    return selected;
  }

  /**
   * Get human-readable selection reason
   * @param {object} topic - Selected topic
   * @returns {string} Selection reason
   */
  getSelectionReason(topic) {
    const parts = [];

    if (topic.qualityScore >= 80) {
      parts.push('High-quality topic');
    }

    if (topic.relevanceScore && topic.relevanceScore >= 8) {
      parts.push('Strong search relevance');
    }

    if (topic.reliabilityScore && topic.reliabilityScore >= 7) {
      parts.push('Reliable source');
    }

    // Check rotation
    const category = this.categorizeTopic(topic.title);
    parts.push(`Category: ${category}`);

    return parts.join(', ');
  }
}

module.exports = TopicSelectionEngine;