/**
 * OpenAI Content Generation Service
 * 
 * Uses OpenAI's GPT models for LinkedIn post generation.
 * Model can be configured via environment variables.
 */

const axios = require('axios');

class OpenAIContentService {
  constructor() {
    this.apiKey = process.env.OPENAI_API_KEY;
    this.model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    this.maxTokens = parseInt(process.env.OPENAI_MAX_TOKENS || '800');
    this.temperature = parseFloat(process.env.OPENAI_TEMPERATURE || '0.7');
    
    if (!this.apiKey) {
      console.warn('⚠️ OpenAI API key not configured');
    }
  }

  /**
   * Generate a LinkedIn post based on research and topic
   * @param {object} options - Generation options
   * @param {string} options.topic - The topic to write about
   * @param {string} options.researchSummary - Summary of research findings
   * @param {Array} options.sources - Research sources
   * @param {string} options.contentStyle - Writing style preferences
   * @returns {Promise<object>} Generated post with content and metadata
   */
  async generatePost(options) {
    if (!this.apiKey) {
      throw new Error('OpenAI API key not configured');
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
      const response = await axios.post(
        'https://api.openai.com/v1/chat/completions',
        {
          model: this.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: this.temperature,
          max_tokens: this.maxTokens,
          // Presence penalty to encourage variety
          presence_penalty: 0.1,
          // Frequency penalty to avoid repetition
          frequency_penalty: 0.1
        },
        {
          timeout: 30000, // 30 second timeout
          headers: {
            'Authorization': `Bearer ${this.apiKey}`
          }
        }
      );

      if (response.data.error) {
        throw new Error(response.data.error.message || 'OpenAI API error');
      }

      const content = response.data.choices[0].message.content;

      return {
        content,
        model: this.model,
        usage: response.data.usage,
        finishReason: response.data.choices[0].finish_reason
      };

    } catch (error) {
      if (error.code === 'ECONNABORTED') {
        throw new Error('OpenAI API request timed out');
      }
      if (error.response && error.response.status === 403) {
        throw new Error('OpenAI API access forbidden - check API key and plan limits');
      }
      if (error.response && error.response.status === 429) {
        throw new Error('OpenAI API rate limit exceeded');
      }
      throw error;
    }
  }

  /**
   * Build the system prompt for LinkedIn post generation
   * @param {object} opts - Prompt options
   * @returns {string} System prompt
   */
  buildSystemPrompt(opts) {
    const { tone, avoidEmojis, avoidClickbait, hashtagCount, targetWordCount } = opts;

    let prompt = `You are an experienced full-stack developer and AI technology researcher writing a professional LinkedIn post. `;
    prompt += `Write in a natural, human-readable English style. `;
    prompt += `Target length: approximately ${targetWordCount} words. `;
    prompt += `Tone: ${tone}. `;

    if (avoidEmojis) {
      prompt += `Do NOT use emojis. `;
    }

    if (avoidClickbait) {
      prompt += `Do NOT use clickbait titles or controversial statements for engagement. `;
    }

    prompt += `Use approximately ${hashtagCount} relevant hashtags at the end of the post. `;
    prompt += `Hashtags should be related to the actual content, not generic or unrelated. `;
    prompt += `Keep paragraphs readable on mobile devices. `;
    prompt += `Do NOT fabricate statistics, release dates, or technical features. `;
    prompt += `Do NOT invent personal experiences or achievements. `;
    prompt += `Do NOT copy articles or other creators' posts. `;
    prompt += `Be informative, practical, and valuable for software developers. `;

    return prompt;
  }

  /**
   * Build the user prompt with research context
   * @param {object} opts - Prompt options
   * @returns {string} User prompt
   */
  buildUserPrompt(opts) {
    const { topic, researchSummary, sources, targetWordCount } = opts;

    let prompt = `WRITE A LINKEDIN POST ABOUT: "${topic}"\n\n`;

    if (researchSummary) {
      prompt += `RESEARCH SUMMARY:\n${researchSummary}\n\n`;
    }

    if (sources && sources.length > 0) {
      prompt += `KEY SOURCES:\n`;
      sources.forEach((source, index) => {
        prompt += `${index + 1}. ${source.title || 'Unknown source'}\n`;
        if (source.url) {
          prompt += `   URL: ${source.url}\n`;
        }
        if (source.snippet) {
          prompt += `   Snippet: ${source.snippet}\n`;
        }
      });
      prompt += `\n`;
    }

    prompt += `INSTRUCTIONS:\n`;
    prompt += `- Write an original, informative LinkedIn post\n`;
    prompt += `- Start with a strong, attention-grabbing opening hook\n`;
    prompt += `- Explain the topic clearly and accurately in professional English\n`;
    prompt += `- Include practical value and takeaways for developers\n`;
    prompt += `- End with a relevant discussion question or practical next steps\n`;
    prompt += `- Use exactly ${4} relevant hashtags\n`;
    prompt += `- Do not fabricate any information\n`;
    prompt += `- Do not claim personal experiences you haven't had\n`;

    return prompt;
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

    return {
      isValid: issues.length === 0,
      issues,
      wordCount,
      hasHallucinations: issues.some(i => i === 'potential_unsupported_claim')
    };
  }
}

module.exports = OpenAIContentService;