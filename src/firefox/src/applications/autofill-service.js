/**
 * ATRIA APPLICATION ENGINE: AUTOFILL SERVICE
 * Translates candidate profile data and classified form fields into
 * verified, non-destructive fill actions for the execution layer.
 */

export class AutofillService {
  constructor(options = {}) {
    this.respectExistingValues = options.respectExistingValues !== false;
    this.minConfidenceToFill = options.minConfidenceToFill || 0.65;
  }

  /**
   * Generates a step-by-step autofill execution plan.
   * @param {Array<object>} fieldMappings Mappings output from FormIntelligence
   * @param {object} candidateProfile CandidateProfile object
   * @param {object} options Additional options (e.g., custom answers, documents)
   * @returns {object} Execution plan with fillable fields, skipped fields, and review-required fields
   */
  generateFillPlan(fieldMappings = [], candidateProfile = {}, options = {}) {
    const fillActions = [];
    const reviewRequired = [];
    const skipped = [];

    for (const mapping of fieldMappings) {
      // If the field is already filled and we respect existing values
      if (this.respectExistingValues && mapping.currentValue && String(mapping.currentValue).trim().length > 0) {
        skipped.push({
          ...mapping,
          reason: 'Field already contains user-entered data'
        });
        continue;
      }

      // Check confidence threshold
      if (mapping.confidence < this.minConfidenceToFill) {
        reviewRequired.push({
          ...mapping,
          reason: 'Low mapping confidence'
        });
        continue;
      }

      // Sensitive fields always require human review/consent
      if (mapping.isSensitive) {
        reviewRequired.push({
          ...mapping,
          reason: 'Sensitive or self-identification field'
        });
        continue;
      }

      if (!mapping.proposedValue) {
        skipped.push({
          ...mapping,
          reason: 'No matching candidate data found'
        });
        continue;
      }

      // Format value according to field constraints
      const formattedValue = this._formatValue(mapping, mapping.proposedValue);

      fillActions.push({
        elementId: mapping.elementId,
        selector: mapping.selector,
        type: mapping.type,
        label: mapping.label,
        category: mapping.category,
        fieldKey: mapping.fieldKey,
        value: formattedValue,
        confidence: mapping.confidence
      });
    }

    return {
      totalFields: fieldMappings.length,
      fillableCount: fillActions.length,
      reviewCount: reviewRequired.length,
      skippedCount: skipped.length,
      fillActions,
      reviewRequired,
      skipped
    };
  }

  /**
   * Prepares upload descriptors for document attachment fields (e.g. Resume, Cover Letter).
   * @param {Array<object>} uploadFields Array of upload field mappings
   * @param {object} documents Prepared documents { resume: { name, data, type }, coverLetter: { name, text } }
   * @returns {Array<object>} Attachment directives
   */
  prepareAttachments(uploadFields = [], documents = {}) {
    const attachments = [];

    for (const field of uploadFields) {
      const labelLower = (field.label || '').toLowerCase();
      let docToAttach = null;

      if (labelLower.includes('resume') || labelLower.includes('cv')) {
        docToAttach = documents.resume;
      } else if (labelLower.includes('cover') || labelLower.includes('letter')) {
        docToAttach = documents.coverLetter;
      }

      if (docToAttach) {
        attachments.push({
          elementId: field.elementId,
          selector: field.selector,
          label: field.label,
          fileName: docToAttach.name || 'document.pdf',
          fileType: docToAttach.type || 'application/pdf',
          content: docToAttach.data || docToAttach.text || null
        });
      }
    }

    return attachments;
  }

  /**
   * Normalize and format values based on HTML input types.
   */
  _formatValue(mapping, rawValue) {
    if (rawValue == null) return '';

    const type = (mapping.type || '').toLowerCase();

    // Date formatting
    if (type === 'date') {
      try {
        const d = new Date(rawValue);
        if (!isNaN(d.getTime())) {
          return d.toISOString().split('T')[0]; // YYYY-MM-DD
        }
      } catch {
        return rawValue;
      }
    }

    // Phone formatting
    if (type === 'tel' || mapping.fieldKey === 'phone') {
      return String(rawValue).replace(/[^\d+()-\s]/g, '').trim();
    }

    // Number formatting
    if (type === 'number') {
      const parsed = parseFloat(rawValue);
      return isNaN(parsed) ? rawValue : String(parsed);
    }

    return String(rawValue).trim();
  }
}
