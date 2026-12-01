/**
 * ATRIA APPLICATION ENGINE: HUMAN-IN-THE-LOOP APPROVAL GUARD
 * Guarantees that no application can ever be submitted without explicit,
 * interactive human consent and verification of all entered data.
 */

export class ApprovalGuard {
  constructor() {
    this.pendingReviews = new Map(); // reviewId -> ReviewCard
    this.approvedTokens = new Map(); // reviewId -> ApprovalToken
  }

  /**
   * Generates a Review Card summarizing the full application state for user verification.
   * @param {object} params Details of the application to review
   * @returns {object} ReviewCard
   */
  createReviewCard({
    workflowId,
    opportunityTitle,
    companyOrInstitution,
    portalUrl,
    filledFields = [],
    attachedDocuments = [],
    declarations = []
  }) {
    const reviewId = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const reviewCard = {
      id: reviewId,
      workflowId,
      opportunityTitle,
      companyOrInstitution,
      portalUrl,
      createdAt: new Date().toISOString(),
      status: 'AWAITING_REVIEW',
      fields: filledFields.map(f => ({
        label: f.label || f.fieldKey,
        value: f.value,
        category: f.category,
        elementId: f.elementId,
        isSensitive: f.isSensitive || false,
        requiresConfirmation: f.requiresReview || false
      })),
      documents: attachedDocuments.map(d => ({
        name: d.name || d.fileName,
        type: d.type || d.fileType,
        size: d.size || null
      })),
      declarations: declarations.map((d, index) => ({
        id: `dec_${index}`,
        text: d.text,
        agreed: false
      }))
    };

    this.pendingReviews.set(reviewId, reviewCard);
    return reviewCard;
  }

  /**
   * Records explicit human approval and issues a one-time submission token.
   * @param {string} reviewId ID of the review card
   * @param {object} approvalDetails Approval payload containing user consent
   * @returns {object} Approval result with token
   */
  grantApproval(reviewId, approvalDetails = {}) {
    const card = this.pendingReviews.get(reviewId);
    if (!card) {
      throw new Error(`Review card "${reviewId}" not found or expired.`);
    }

    if (card.status === 'APPROVED') {
      throw new Error(`Review card "${reviewId}" has already been approved.`);
    }

    const token = `token_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    card.status = 'APPROVED';
    card.approvedAt = new Date().toISOString();
    card.confirmedDeclarations = approvalDetails.confirmedDeclarations || [];

    const approvalToken = {
      reviewId,
      workflowId: card.workflowId,
      token,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 15 * 60 * 1000 // 15 minute TTL
    };

    this.approvedTokens.set(token, approvalToken);

    return {
      ok: true,
      reviewId,
      token,
      approvedAt: card.approvedAt
    };
  }

  /**
   * Verifies that a valid, unexpired approval token exists before allowing submission.
   * Consumes the token upon verification to prevent replay.
   * @param {string} token Approval token
   * @param {string} workflowId Target workflow ID
   * @returns {boolean} True if approved and valid
   */
  verifyAndConsumeToken(token, workflowId) {
    if (!token) return false;

    const approval = this.approvedTokens.get(token);
    if (!approval) return false;

    if (approval.workflowId !== workflowId) return false;
    if (Date.now() > approval.expiresAt) {
      this.approvedTokens.delete(token);
      return false;
    }

    // Single-use token consumed upon submission attempt
    this.approvedTokens.delete(token);
    return true;
  }

  /**
   * Rejects an application review with user-specified revisions.
   * @param {string} reviewId
   * @param {string} reason
   */
  rejectReview(reviewId, reason = '') {
    const card = this.pendingReviews.get(reviewId);
    if (card) {
      card.status = 'REJECTED';
      card.rejectedAt = new Date().toISOString();
      card.rejectionReason = reason;
    }
    return { ok: true, reviewId, status: 'REJECTED' };
  }

  /**
   * Retrieves an existing review card by ID.
   */
  getReviewCard(reviewId) {
    return this.pendingReviews.get(reviewId) || null;
  }
}
