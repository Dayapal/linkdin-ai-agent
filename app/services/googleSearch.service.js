/**
 * Google Custom Search Service
 * 
 * Uses Google Custom Search JSON API for technology-related searches.
 * This is the officially supported Google Search API solution.
 * 
 * Note: Google Custom Search requires:
 * 1. A Google Cloud account
 * 2. Enabling Programmable Search Engine API
 * 3. Creating a Custom Search Engine (CSE) at https://cse.google.com
 * 4. Setting up billing (costs per search)
 */

const axios = require('axios');

class GoogleSearchService {
  constructor() {
    this.cseId = process.env.GOOGLE_CSE_ID;
    this.apiKey = process.env.GOOGLE_API_KEY;
    
    if (!this.cseId || !this.apiKey) {
      console.warn('⚠️ Google Custom Search not configured - CSE_ID and API_KEY required');
    }
  }

  /**
   * Search Google for technology-related topics
   * @param {string} query - Search query
   * @param {number} numResults - Number of results (max 10 per request)
   * @returns {Promise<Array>} Search results
   */
  async search(query, numResults = 10) {
    if (!this.cseId || !this.apiKey) {
      throw new Error('Google Custom Search API not configured. Set GOOGLE_CSE_ID and GOOGLE_API_KEY.');
    }

    const startIndex = (numResults > 10 ? 10 : numResults);
    const cx = this.cseId;
    const key = this.apiKey;

    try {
      const response = await axios.get('https://www.googleapis.com/customsearch/v1', {
        params: {
          key,
          cx,
          q: query,
          num: startIndex,
          // Restrict to reputable domains for technology topics
          // This is a safe filter - we can refine per-search
          sort: 'date', // Sort by recency
        },
        timeout: 15000, // 15 second timeout
      });

      if (response.data.error) {
        throw new Error(response.data.error.message || 'Google Search API error');
      }

      return response.data.items || [];

    } catch (error) {
      if (error.code === 'ECONNABORTED') {
        throw new Error('Google Search API request timed out');
      }
      if (error.response && error.response.status === 403) {
        throw new Error('Google Search API access forbidden - check CSE ID and API key');
      }
      if (error.response && error.response.status === 429) {
        throw new Error('Google Search API rate limit exceeded');
      }
      throw error;
    }
  }

  /**
   * Search for recent technology topics with freshness preference
   * @param {string} category - Topic category
   * @returns {Promise<Array>} Filtered search results
   */
  async searchTechnologyTopic(category) {
    const now = new Date();
    const last24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last72Hours = new Date(now.getTime() - 72 * 60 * 60 * 1000);

    let query, dateRestriction;

    // Map categories to search queries with freshness preferences
    switch (category) {
      case 'artificial-intelligence':
        query = 'artificial intelligence latest development';
        dateRestriction = 'qdr:w'; // Past week
        break;
      case 'web-development':
        query = 'web development JavaScript React Node.js latest';
        dateRestriction = 'qdr:w';
        break;
      case 'software-engineering':
        query = 'software engineering best practices architecture';
        dateRestriction = 'qdr:w';
        break;
      case 'programming-and-coding':
        query = 'programming tips JavaScript data structures algorithms';
        dateRestriction = 'qdr:w';
        break;
      case 'technology-industry':
        query = 'technology industry announcements software releases';
        dateRestriction = 'qdr:w';
        break;
      default:
        query = 'technology latest development';
        dateRestriction = 'qdr:w';
    }

    try {
      const results = await this.search(query, 10);

      // Filter and score results
      const filteredResults = results
        .filter(result => result.link && result.snippet)
        .map(result => ({
          title: result.title,
          url: result.link,
          snippet: result.snippet,
          displayLink: result.displayLink,
          // Estimate publication date from snippet or use contextual clues
          relevanceScore: this.calculateRelevance(result.snippet, category),
        }))
        .sort((a, b) => b.relevanceScore - a.relevanceScore);

      return filteredResults.slice(0, 8); // Return top 8 results

    } catch (error) {
      console.error(`❌ Google Search error for category ${category}:`, error.message);
      return [];
    }
  }

  /**
   * Calculate relevance score based on snippet content and category
   * @param {string} snippet - Search result snippet
   * @param {string} category - Topic category
   * @returns {number} Relevance score (0-10)
   */
  calculateRelevance(snippet, category) {
    const lowerSnippet = snippet.toLowerCase();
    let score = 5; // Base score

    const categoryKeywords = {
      'artificial-intelligence': ['ai', 'artificial intelligence', 'llm', 'large language model', 'agent', 'automation'],
      'web-development': ['react', 'next.js', 'javascript', 'node.js', 'express', 'frontend', 'backend'],
      'software-engineering': ['architecture', 'design pattern', 'clean code', 'system design', 'scalability'],
      'programming-and-coding': ['javascript', 'python', 'java', 'algorithm', 'data structure', 'coding'],
      'technology-industry': ['announcement', 'release', 'open source', 'github', 'company', 'launch']
    };

    const keywords = categoryKeywords[category] || [];
    
    for (const keyword of keywords) {
      if (lowerSnippet.includes(keyword)) {
        score += 1;
      }
    }

    // Boost for official sources
    const officialSources = ['github.com', 'docs.', 'blog.', 'release notes'];
    for (const source of officialSources) {
      if (lowerSnippet.includes(source) || result?.displayLink?.includes(source)) {
        score += 2;
      }
    }

    return Math.min(score, 10);
  }

  /**
   * Validate that a URL is from a reputable source
   * @param {string} url - URL to validate
   * @returns {boolean} Whether the source is reputable
   */
  isReputableSource(url) {
    try {
      const hostname = new URL(url).hostname.toLowerCase();
      
      const reputableDomains = [
        // Official documentation
        'github.com', 'docs.microsoft.com', 'docs.aws.amazon.com', 'docs.oracle.com',
        'developer.mozilla.org', 'nodejs.org', 'reactjs.org',
        // Official blogs
        'blog.twitter.com', 'blog.fb.com', 'blog.spotify.com',
        // Reputable tech publications
        'techcrunch.com', 'theverge.com', 'wired.com', 'infoq.com',
        'sdtimes.com', 'opensource.com',
        // Educational/authoritative
        'medium.com', 'stackshare.io'
      ];

      return reputableDomains.some(domain => hostname.includes(domain));
    } catch (e) {
      return false;
    }
  }
}

module.exports = GoogleSearchService;