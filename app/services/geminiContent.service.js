/**
 * Google Gemini Content Generation Service
 * 
 * Uses Google Gemini API (via Google AI Studio) for LinkedIn post generation.
 * Model can be configured via environment variables.
 * 
 * Requires Gemini API key from: https://aistudio.google.com/
 * 
 * Note: Uses the Google Generative AI Node.js SDK.
 * Official documentation: https://ai.google.dev/api/node
 */

const { GoogleGenerativeAI } = require('@google/gemini-ai');

class GeminiContentService {
  constructor() {
    this.apiKey = process.env.GEMINI_API_KEY;
    this.modelName = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
    this.temperature = parseFloat(process.env.GEMINI_TEMPERATURE || '0.7');
    this.maxOutputTokens = parseInt(process.env.GEMINI_MAX_OUTPUT_TOKENS || '800');
    
    if (!this.apiKey) {
      console.warn('⚠️ Gemini API key not configured. Set GEMINI_API_KEY environment variable.');
    }
    
    try {
      this.genAI = new GoogleGenerativeAI(this.apiKey);
      // Test model name - will be validated on first call
      this.model = this.genAI.getGenerativeModel({ model: this.modelName });
    } catch (error) {
      console.error('❌ Failed to initialize Gemini AI:', error.message);
      this.genAI = null;
    }
  }

  /**
   * Generate a LinkedIn post based on research and topic
   * @param {object} options - Generation options
   * @param {string} options.topic - The topic to write about
   * @param {string} options.researchSummary - Summary of research findings
   * @param {Array} options.sources - Research sources
   * @param {object} options.contentStyle - Writing style preferences
   * @returns {Promise<object>} Generated post with content and metadata
   */
  async generatePost(options) {
    if (!this.apiKey) {
      throw new Error('Gemini API key not configured. Set GEMINI_API_KEY environment variable.');
    }

    const {
      topic,
      researchSummary,
      sources,
      contentStyle = {}
    } = options;

    const {
      tone = 'professional',
      avoidEmojis = true,
      avoidClickbait = true,
      hashtagCount = 4,
      contentLength = 'normal'
    } = contentStyle;

    // Determine word count based on content length preference
    const wordCounts = { short: 150, normal: 250, long: 400 };
    const targetWordCount = wordCounts[contentLength] || 250;

    // Build the system prompt for LinkedIn post generation
    const systemPrompt = this.buildSystemPrompt({
      tone,
      avoidEmojis,
      avoidClickbait,
      hashtagCount,
      targetWordCount
    });

    // Build the user prompt with research context
    const userPrompt = this.buildUserPrompt({
      topic,
      researchSummary,
      sources,
      targetWordCount
    });

    try {
      // Configure generation parameters
      const generationConfig = {
        temperature: this.temperature,
        maxOutputTokens: this.maxOutputTokens,
        // Top_p: 0.95,  // Default
        // Top_k: 40,    // Default
      };

      const result = await this.model.generateContent({
        contents: [{
          role: 'user',
          parts: [{ text: systemPrompt + '\n\n' + userPrompt }]
        }],
        generationConfig
      });

      const text = result.response.text();

      return {
        content: text,
        model: this.modelName,
        finishReason: result.response.candidates?.[0]?.finishReason || 'unknown',
        usage: this._estimateUsage(result.response)
      };

    } catch (error) {
      console.error('❌ Gemini API error:', error.message);
      throw this._handleGeminiError(error);
    }
  }

  /**
   * Handle Gemini API errors and map to user-friendly messages
   * @param {Error} error - The error from Gemini API
   * @returns {Error} User-friendly error
   */
  _handleGeminiError(error) {
    const message = error.message || 'Unknown Gemini API error';
    
    // Rate limit handling
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      throw new Error('Gemini API rate limit exceeded. Please try again later.');
    }
    
    // Invalid model or authentication
    if (message.includes('PERMISSION_DENIED') || message.includes('403')) {
      throw new Error('Gemini API access forbidden. Check API key and model permissions.');
    }
    
    // Invalid argument (bad model name, etc.)
    if (message.includes('INVALID_ARGUMENT')) {
      throw new Error('Gemini API invalid argument. Check model name: ' + this.modelName);
    }
    
    // Resource not found
    if (message.includes('NOT_FOUND')) {
      throw new Error('Gemini API model not found. Check model name: ' + this.modelName);
    }
    
    // Timeout
    if (message.includes('DEADLINE_EXCEEDED') || message.includes('timed out')) {
      throw new Error('Gemini API request timed out. Please try again.');
    }
    
    return new Error(message);
  }

  /**
   * Estimate token usage from Gemini response
   * @param {object} response - Gemini response object
   * @returns {object} Usage estimate
   */
  _estimateUsage(response) {
    // Gemini doesn't always provide exact token counts in the same way as OpenAI
    // Provide a reasonable estimate based on response length
    const text = response.text || '';
    const inputTokens = Math.round(text.length / 4); // Rough estimate
    const outputTokens = Math.round((response.candidates?.[0]?.content?.parts?.[0]?.text?.length || 0) / 4);
    
    return {
      promptTokens: inputTokens,
      completionTokens: outputTokens,
      totalTokens: inputTokens + outputTokens
    };
  }

  /**
   * Validate the generated content for quality and accuracy
   * @param {string} content - Generated post content
   * @param {string} topic - The topic
   * @returns {object} Validation result
   */
  validateContent(content, topic) {
    const issues = [];

    // Check for common AI hallucination patterns
    const hallucinationPatterns = [
      / invented /i,
      / released on /i,
      / according to /i, // Might be valid but needs source
      / study shows /i,
      / researchers found /i,
      / data shows /i,
      / it was reported /i
    ];

    for (const pattern of hallucinationPatterns) {
      if (pattern.test(content)) {
        issues.push('potential_unsupported_claim');
        break;
      }
    }

    // Check word count
    const wordCount = content.trim().split(/\s+/).length;
    if (wordCount < 100) {
      issues.push('too_short');
    }
    if (wordCount > 500) {
      issues.push('too_long');
    }

    // Check for repetitive structure
    const sentences = content.split(/[.!?]+/);
    const uniqueSentenceStarts = new Set(sentences.slice(0, 3).map(s => s.trim().toLowerCase().startsWith));
    if (uniqueSentenceStarts.size <= 1 && sentences.length > 3) {
      issues.push('repetitive_structure');
    }

    // Check for emojis (if not allowed)
    const emojiPattern = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}]/u;
    if (emojiPattern.test(content)) {
      issues.push('contains_emoji');
    }

    // Check for proper opening hook
    if (content.trim().split('\n')[0].length > 200) {
      issues.push('overly_long_opening');
    }

    return {
      isValid: issues.length === 0,
      issues,
      wordCount,
      hasHallucinations: issues.some(i => i === 'potential_unsupported_claim')
    };
  }
}

module.exports = GeminiContentService;