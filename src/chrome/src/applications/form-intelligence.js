/**
 * ATRIA APPLICATION ENGINE: FORM FIELD INTELLIGENCE
 * Inspects DOM form elements, semantically classifies field purposes,
 * and maps candidate profile data to online application forms.
 */

import { FIELD_HANDLING_CASES } from './types.js';
import { AnswerGenerator } from './answer-generator.js';

export class FormIntelligence {
  /**
   * Field semantic mapping dictionary.
   */
  static get FIELD_MATCHERS() {
    return [
      {
        field: 'personal.fullName',
        patterns: [/full[\s_-]?name/i, /^name$/i, /your[\s_-]?name/i, /candidate[\s_-]?name/i, /legal[\s_-]?name/i],
        exclude: [/first/i, /last/i, /middle/i, /company/i, /school/i]
      },
      {
        field: 'personal.firstName',
        patterns: [/first[\s_-]?name/i, /given[\s_-]?name/i, /^fname$/i],
        exclude: [/last/i]
      },
      {
        field: 'personal.lastName',
        patterns: [/last[\s_-]?name/i, /surname/i, /family[\s_-]?name/i, /^lname$/i],
        exclude: [/first/i]
      },
      {
        field: 'personal.email',
        patterns: [/e[\s_-]?mail/i, /^email[\s_-]?address$/i],
        types: ['email']
      },
      {
        field: 'personal.phone',
        patterns: [/phone/i, /mobile/i, /telephone/i, /cell/i, /contact[\s_-]?number/i],
        types: ['tel']
      },
      {
        field: 'personal.location',
        patterns: [/location/i, /^city$/i, /current[\s_-]?city/i, /address/i, /residence/i]
      },
      {
        field: 'personal.linkedin',
        patterns: [/linkedin/i, /linked[\s_-]?in/i]
      },
      {
        field: 'personal.github',
        patterns: [/github/i, /git[\s_-]?hub/i, /repository/i]
      },
      {
        field: 'personal.portfolio',
        patterns: [/portfolio/i, /website/i, /personal[\s_-]?site/i, /homepage/i]
      },
      {
        field: 'education.institution',
        patterns: [/university/i, /college/i, /school/i, /institution/i, /alma[\s_-]?mater/i]
      },
      {
        field: 'education.degree',
        patterns: [/degree/i, /qualification/i, /education[\s_-]?level/i]
      },
      {
        field: 'education.fieldOfStudy',
        patterns: [/major/i, /field[\s_-]?of[\s_-]?study/i, /discipline/i, /department/i]
      },
      {
        field: 'education.gpa',
        patterns: [/\bgpa\b/i, /\bcgpa\b/i, /grade[\s_-]?point/i]
      },
      {
        field: 'personal.workAuthorization',
        patterns: [/authorized[\s_-]?to[\s_-]?work/i, /work[\s_-]?authorization/i, /visa[\s_-]?status/i, /sponsorship/i]
      },
      {
        field: 'preferences.noticePeriod',
        patterns: [/notice[\s_-]?period/i, /availability/i, /start[\s_-]?date/i, /earliest[\s_-]?start/i]
      },
      {
        field: 'preferences.willingToRelocate',
        patterns: [/relocat/i, /willing[\s_-]?to[\s_-]?move/i]
      },
      {
        field: 'preferences.salary',
        patterns: [/expected[\s_-]?salary/i, /compensation/i, /remuneration/i, /salary[\s_-]?expectation/i, /desired[\s_-]?pay/i]
      },
      {
        field: 'preferences.experienceYears',
        patterns: [/years[\s_-]?of[\s_-]?experience/i, /total[\s_-]?experience/i, /how[\s_-]?many[\s_-]?years/i]
      },
      {
        field: 'skills.summary',
        patterns: [/skills/i, /key[\s_-]?skills/i, /technologies/i, /competenc/i, /proficiencies/i]
      },
      {
        field: 'documents.resume',
        patterns: [/resume/i, /\bcv\b/i, /curriculum[\s_-]?vitae/i, /attach/i, /upload/i],
        types: ['file']
      },
      {
        field: 'documents.coverLetter',
        patterns: [/cover[\s_-]?letter/i, /letter[\s_-]?of[\s_-]?motivation/i, /motivation[\s_-]?statement/i]
      },
      {
        field: 'questions.customAnswer',
        patterns: [/why[\s_-]?do[\s_-]?you/i, /tell[\s_-]?us[\s_-]?about/i, /describe/i, /fit[\s_-]?for[\s_-]?role/i, /motivation/i]
      }
    ];
  }

  /**
   * Semantically classify a discovered DOM form field and determine Case A-F handling.
   * @param {object} field Descriptor containing name, id, label, placeholder, type, tag, ariaLabel, required
   * @param {object} profile Candidate profile for mapping
   * @param {object} jobContext Context of the target opportunity
   * @returns {object} Identified mapping with confidence score and handling case
   */
  static classifyField(field, profile = {}, jobContext = {}) {
    const signature = `${field.name || ''} ${field.id || ''} ${field.label || ''} ${field.placeholder || ''} ${field.ariaLabel || ''}`.trim();
    const inputType = String(field.type || 'text').toLowerCase();
    const isRequired = field.required === true || /\*|required/i.test(signature);

    let bestMatch = null;
    let highestConfidence = 0;

    for (const matcher of this.FIELD_MATCHERS) {
      if (matcher.types && !matcher.types.includes(inputType)) continue;
      if (matcher.exclude && matcher.exclude.some(ex => ex.test(signature))) continue;

      for (const pattern of matcher.patterns) {
        if (pattern.test(signature)) {
          let conf = 0.8;
          if (field.label && pattern.test(field.label)) conf = 0.95;
          if (field.name && pattern.test(field.name)) conf = Math.max(conf, 0.9);

          if (conf > highestConfidence) {
            highestConfidence = conf;
            bestMatch = matcher.field;
          }
        }
      }
    }

    const isSensitive = /ssn|social[\s_-]?security|race|ethnicity|gender|disability|veteran|demographic|criminal/i.test(signature);

    // Resolve proposed candidate value from profile or answer generator
    let proposedValue = '';
    let handlingCase = FIELD_HANDLING_CASES.CASE_C_MISSING_OPTIONAL;

    if (isSensitive) {
      handlingCase = FIELD_HANDLING_CASES.CASE_F_SENSITIVE_LEGAL;
    } else if (bestMatch === 'questions.customAnswer') {
      const generated = AnswerGenerator.generateAnswer(field.label || signature, profile, jobContext);
      proposedValue = generated.answer;
      handlingCase = FIELD_HANDLING_CASES.CASE_E_JOB_SPECIFIC;
      highestConfidence = Math.max(highestConfidence, generated.confidence);
    } else if (bestMatch) {
      proposedValue = this._resolveCandidateValue(bestMatch, profile);
      if (proposedValue) {
        handlingCase = (profile.verifiedByUser !== false && highestConfidence >= 0.85)
          ? FIELD_HANDLING_CASES.CASE_A_VERIFIED
          : FIELD_HANDLING_CASES.CASE_B_UNVERIFIED;
      } else {
        handlingCase = isRequired
          ? FIELD_HANDLING_CASES.CASE_D_MISSING_REQUIRED
          : FIELD_HANDLING_CASES.CASE_C_MISSING_OPTIONAL;
      }
    } else {
      handlingCase = isRequired
        ? FIELD_HANDLING_CASES.CASE_D_MISSING_REQUIRED
        : FIELD_HANDLING_CASES.CASE_C_MISSING_OPTIONAL;
    }

    const fieldKey = (bestMatch || '').split('.').pop() || 'unknown';

    return {
      index: field.index != null ? field.index : null,
      id: field.id || field.name || `field_${Math.random().toString(36).slice(2, 7)}`,
      elementId: field.id || field.name || `field_${Math.random().toString(36).slice(2, 7)}`,
      name: field.name || '',
      label: field.label || field.placeholder || field.name || 'Unlabeled field',
      type: inputType,
      tag: field.tag || 'input',
      mappedProperty: bestMatch || 'unknown',
      fieldKey,
      proposedValue,
      confidence: highestConfidence,
      handlingCase,
      isRequired,
      requiresReview: handlingCase === FIELD_HANDLING_CASES.CASE_F_SENSITIVE_LEGAL ||
                      handlingCase === FIELD_HANDLING_CASES.CASE_B_UNVERIFIED ||
                      handlingCase === FIELD_HANDLING_CASES.CASE_D_MISSING_REQUIRED ||
                      highestConfidence < 0.8,
      isSensitive,
      isAIGenerated: bestMatch === 'questions.customAnswer' || handlingCase === FIELD_HANDLING_CASES.CASE_E_JOB_SPECIFIC
    };
  }

  /**
   * Batch maps an array of form fields to candidate profile properties.
   */
  mapFormFields(fields = [], profile = {}, jobContext = {}) {
    return FormIntelligence.mapFormFields(fields, profile, jobContext);
  }

  static mapFormFields(fields = [], profile = {}, jobContext = {}) {
    return fields.map(f => FormIntelligence.classifyField(f, profile, jobContext));
  }

  /**
   * Helper to retrieve value from candidate profile given property path.
   */
  static _resolveCandidateValue(propertyPath, profile) {
    if (!profile) return '';

    if (propertyPath === 'personal.fullName') return profile.personal?.fullName || '';
    if (propertyPath === 'personal.firstName') {
      if (profile.personal?.firstName) return profile.personal.firstName;
      const parts = (profile.personal?.fullName || '').split(' ');
      return parts[0] || '';
    }
    if (propertyPath === 'personal.lastName') {
      if (profile.personal?.lastName) return profile.personal.lastName;
      const parts = (profile.personal?.fullName || '').split(' ');
      return parts.slice(1).join(' ') || '';
    }
    if (propertyPath === 'personal.email') return profile.personal?.email || '';
    if (propertyPath === 'personal.phone') return profile.personal?.phone || '';
    if (propertyPath === 'personal.location') return profile.personal?.location || '';
    if (propertyPath === 'personal.linkedin') return profile.personal?.linkedin || '';
    if (propertyPath === 'personal.github') return profile.personal?.github || '';
    if (propertyPath === 'personal.portfolio') return profile.personal?.portfolio || '';
    if (propertyPath === 'personal.workAuthorization') return profile.personal?.workAuthorization || 'Authorized to work without sponsorship';
    if (propertyPath === 'preferences.noticePeriod') return profile.preferences?.noticePeriod || 'Immediately / 2 weeks';
    if (propertyPath === 'preferences.willingToRelocate') return profile.preferences?.willingToRelocate ? 'Yes' : 'No';
    if (propertyPath === 'preferences.salary') return profile.preferences?.expectedSalary || 'Negotiable / Market rate';
    if (propertyPath === 'preferences.experienceYears') return profile.preferences?.yearsOfExperience || '3+';
    if (propertyPath === 'education.institution') return profile.education?.[0]?.institution || '';
    if (propertyPath === 'education.degree') return profile.education?.[0]?.degree || '';
    if (propertyPath === 'education.fieldOfStudy') return profile.education?.[0]?.fieldOfStudy || '';
    if (propertyPath === 'education.gpa') return profile.education?.[0]?.gpa || '';
    if (propertyPath === 'skills.summary') return (profile.skills || []).map(s => typeof s === 'string' ? s : s.name).join(', ');

    return '';
  }
}
