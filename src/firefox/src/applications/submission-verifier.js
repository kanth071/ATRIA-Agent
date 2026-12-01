/**
 * ATRIA APPLICATION ENGINE: SUBMISSION VERIFIER
 * Analyzes post-submission page state, confirmation banners,
 * and application reference numbers to verify success.
 */

import { SUBMISSION_VERDICT } from './types.js';

export class SubmissionVerifier {
  constructor() {
    this.successKeywords = [
      'thank you for applying',
      'application received',
      'application submitted',
      'submission successful',
      'your application has been sent',
      'we have received your application',
      'application reference',
      'confirmation number',
      'application complete',
      'successfully applied'
    ];

    this.failureKeywords = [
      'please correct the errors',
      'required fields are missing',
      'there was a problem submitting',
      'submission failed',
      'invalid file format',
      'field is required'
    ];
  }

  /**
   * Evaluates post-submission page content to determine submission outcome.
   * @param {string} pageText Visible text of the confirmation page or agent report
   * @param {string} currentUrl Current page URL
   * @returns {object} Verification verdict and extracted metadata
   */
  verifySubmission(pageText = '', currentUrl = '') {
    const textLower = (pageText || '').toLowerCase();
    const urlLower = (currentUrl || '').toLowerCase();

    // 1. Check for failure or validation errors first
    for (const failPattern of this.failureKeywords) {
      if (textLower.includes(failPattern)) {
        return {
          verdict: SUBMISSION_VERDICT.FAILED,
          confidence: 0.95,
          message: `Submission failed: "${failPattern}" detected on page.`,
          confirmationId: null,
          evidence: this._extractSnippet(pageText, failPattern)
        };
      }
    }

    // 2. Check for explicit success patterns
    let matchedSuccessPattern = null;
    for (const successPattern of this.successKeywords) {
      if (textLower.includes(successPattern)) {
        matchedSuccessPattern = successPattern;
        break;
      }
    }

    // URL-based hints (e.g. /thank-you, /confirmation, /applied, /success)
    const isSuccessUrl = /confirmation|thank[_-]?you|success|applied/i.test(urlLower);

    if (matchedSuccessPattern || isSuccessUrl) {
      const confirmationId = this._extractReferenceNumber(pageText);

      return {
        verdict: SUBMISSION_VERDICT.CONFIRMED,
        confidence: confirmationId ? 0.98 : 0.90,
        message: 'Application submission confirmed successfully.',
        confirmationId,
        evidence: matchedSuccessPattern
          ? this._extractSnippet(pageText, matchedSuccessPattern)
          : `URL indicates success: ${currentUrl}`
      };
    }

    // 3. Ambiguous outcome
    return {
      verdict: SUBMISSION_VERDICT.UNVERIFIED,
      confidence: 0.40,
      message: 'Could not definitively confirm application submission. Manual check recommended.',
      confirmationId: null,
      evidence: null
    };
  }

  /**
   * Attempts to parse reference/application numbers from confirmation text.
   */
  _extractReferenceNumber(text) {
    if (!text) return null;

    const patterns = [
      /(?:confirmation|reference|application|tracking)\s*(?:#|id|number|no\.?|code)\s*(?:is\s*)?[:\s]*#?([a-z0-9_-]{4,24})/i,
      /#([a-z0-9_-]{4,24})/i,
      /ref(?:erence)?\s*(?:code|id|#)?\s*(?:is\s*)?[:\s]*#?([a-z0-9_-]{4,24})/i
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        const val = match[1].trim();
        if (!/^(number|reference|code|application|confirmation)$/i.test(val)) {
          return val;
        }
      }
    }

    return null;
  }

  /**
   * Extracts a readable context snippet around a matched keyword.
   */
  _extractSnippet(text, keyword) {
    const index = text.toLowerCase().indexOf(keyword.toLowerCase());
    if (index === -1) return '';
    const start = Math.max(0, index - 40);
    const end = Math.min(text.length, index + keyword.length + 80);
    return `...${text.substring(start, end).replace(/\s+/g, ' ').trim()}...`;
  }
}
