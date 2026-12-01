/**
 * ATRIA APPLICATION ENGINE: TYPES & DATA SCHEMAS
 * Core enums, data contracts, and state machine definitions.
 */

export const APPLICATION_CATEGORIES = {
  JOB: 'job',
  INTERNSHIP: 'internship',
  RESEARCH_INTERNSHIP: 'research_internship',
  FELLOWSHIP: 'fellowship',
  SCHOLARSHIP: 'scholarship',
  ADMISSION: 'admission',
  GRADUATE_PROGRAM: 'graduate_program',
  TRAINING: 'training',
  COMPETITION: 'competition',
  OTHER: 'other'
};

export const INSTANT_PIPELINE_STAGES = {
  READING_JOB_URL: { id: 1, name: 'Reading application URL', key: 'reading_url' },
  OPENING_JOB_PAGE: { id: 2, name: 'Opening job page', key: 'opening_page' },
  EXTRACTING_REQUIREMENTS: { id: 3, name: 'Extracting job requirements', key: 'extracting_reqs' },
  RETRIEVING_PROFILE: { id: 4, name: 'Retrieving candidate profile', key: 'retrieving_profile' },
  MATCHING_CANDIDATE: { id: 5, name: 'Matching information', key: 'matching_candidate' },
  INSPECTING_FORM: { id: 6, name: 'Inspecting application form', key: 'inspecting_form' },
  MAPPING_FIELDS: { id: 7, name: 'Mapping application fields', key: 'mapping_fields' },
  FILLING_FIELDS: { id: 8, name: 'Filling candidate information', key: 'filling_fields' },
  GENERATING_ANSWERS: { id: 9, name: 'Generating missing answers', key: 'generating_answers' },
  UPLOADING_RESUME: { id: 10, name: 'Uploading resume', key: 'uploading_resume' },
  VALIDATING_FIELDS: { id: 11, name: 'Validating completed fields', key: 'validating_fields' },
  PREPARING_REVIEW: { id: 12, name: 'Preparing final review', key: 'preparing_review' }
};

export const PROVENANCE_SCOPES = {
  GLOBAL_VERIFIED: 'global_verified',
  UNVERIFIED_EXTRACTED: 'unverified_extracted',
  USER_ENTERED: 'user_entered',
  APPLICATION_SPECIFIC: 'application_specific',
  JOB_SPECIFIC: 'job_specific'
};

export const FIELD_HANDLING_CASES = {
  CASE_A_VERIFIED: 'CASE_A_VERIFIED', // Exists & verified -> fill automatically
  CASE_B_UNVERIFIED: 'CASE_B_UNVERIFIED', // Exists unverified -> fill with review flag
  CASE_C_MISSING_OPTIONAL: 'CASE_C_MISSING_OPTIONAL', // Missing & not required -> leave blank
  CASE_D_MISSING_REQUIRED: 'CASE_D_MISSING_REQUIRED', // Missing & required -> generate or ask
  CASE_E_JOB_SPECIFIC: 'CASE_E_JOB_SPECIFIC', // Job specific question -> generate or prompt
  CASE_F_SENSITIVE_LEGAL: 'CASE_F_SENSITIVE_LEGAL' // Sensitive/legal -> explicit user confirmation
};

export const WORKFLOW_STATES = {
  OPPORTUNITY_SELECTED: 'OPPORTUNITY_SELECTED',
  DISCOVERED: 'DISCOVERED',
  SAVED: 'SAVED',
  ELIGIBILITY_CHECKED: 'ELIGIBILITY_CHECKED',
  PREPARING: 'PREPARING',
  READY_FOR_AUTOMATION: 'READY_FOR_AUTOMATION',
  NAVIGATING: 'NAVIGATING',
  INSPECTING_FORM: 'INSPECTING_FORM',
  FORM_ANALYZED: 'FORM_ANALYZED',
  FIELDS_MAPPED: 'FIELDS_MAPPED',
  FILLING_FORM: 'FILLING_FORM',
  VALIDATING: 'VALIDATING',
  VALIDATING_FORM: 'VALIDATING_FORM',
  AWAITING_USER_REVIEW: 'AWAITING_USER_REVIEW',
  AWAITING_APPROVAL: 'AWAITING_APPROVAL',
  AWAITING_USER_APPROVAL: 'AWAITING_USER_APPROVAL',
  SUBMISSION_APPROVED: 'SUBMISSION_APPROVED',
  SUBMITTING: 'SUBMITTING',
  VERIFYING: 'VERIFYING',
  SUBMISSION_VERIFIED: 'SUBMISSION_VERIFIED',
  TRACKER_UPDATED: 'TRACKER_UPDATED',
  SUBMITTED: 'SUBMITTED',
  SUBMISSION_UNCONFIRMED: 'SUBMISSION_UNCONFIRMED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  PAUSED: 'PAUSED'
};

export const TRACKER_STATUSES = {
  DISCOVERED: 'discovered',
  SAVED: 'saved',
  INTERESTED: 'interested',
  ELIGIBILITY_CHECKED: 'eligibility_checked',
  PREPARING: 'preparing',
  AWAITING_REVIEW: 'awaiting_review',
  READY_TO_SUBMIT: 'ready_to_submit',
  SUBMITTED: 'submitted',
  CONFIRMATION_PENDING: 'confirmation_pending',
  UNDER_REVIEW: 'under_review',
  ASSESSMENT: 'assessment',
  INTERVIEW: 'interview',
  OFFER: 'offer',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
  FAILED: 'failed',
  CLOSED: 'closed'
};

export const ELIGIBILITY_STATUSES = {
  ELIGIBLE: 'eligible',
  POTENTIALLY_ELIGIBLE: 'potentially_eligible',
  INELIGIBLE: 'ineligible',
  INSUFFICIENT_DATA: 'insufficient_data'
};

export const PROFILE_VARIANTS = {
  AI_ML: 'ai_ml',
  SOFTWARE_ENGINEERING: 'software_engineering',
  RESEARCH: 'research',
  ADMISSIONS: 'admissions',
  GENERAL: 'general'
};

export const SUBMISSION_VERDICT = {
  CONFIRMED: 'CONFIRMED',
  UNCONFIRMED: 'UNCONFIRMED',
  FAILED: 'FAILED'
};
