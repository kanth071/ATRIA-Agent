/**
 * ATRIA APPLICATION ENGINE: ELIGIBILITY & MATCHING ENGINE
 * Evaluates candidate profile compatibility against opportunity requirements.
 * Enforces deterministic hard eligibility checks combined with explainable semantic scoring.
 */

import { ELIGIBILITY_STATUSES } from './types.js';

export class MatchingEngine {
  /**
   * Match a candidate profile against an opportunity.
   * @param {object} profile Verified candidate profile
   * @param {object} opportunity Opportunity document
   * @returns {object} Match result with explainable breakdown
   */
  static match(profile, opportunity) {
    if (!profile || !opportunity) {
      return {
        score: 0,
        status: ELIGIBILITY_STATUSES.INSUFFICIENT_DATA,
        explanation: 'Missing candidate profile or opportunity specifications.'
      };
    }

    const candidateSkills = (profile.skills || []).map(s => String(s).toLowerCase().trim());
    const rawReq = opportunity.skillsRequired || opportunity.requirements?.skills || [];
    const rawPref = opportunity.preferredSkills || opportunity.requirements?.preferredSkills || [];
    const requiredSkills = rawReq.map(s => String(s).toLowerCase().trim());
    const preferredSkills = rawPref.map(s => String(s).toLowerCase().trim());

    // 1. Skill Analysis
    const matchedRequired = rawReq.filter(req => 
      candidateSkills.some(cs => cs.includes(String(req).toLowerCase().trim()) || String(req).toLowerCase().trim().includes(cs))
    );
    const missingRequired = rawReq.filter(req => 
      !candidateSkills.some(cs => cs.includes(String(req).toLowerCase().trim()) || String(req).toLowerCase().trim().includes(cs))
    );
    const matchedPreferred = rawPref.filter(pref => 
      candidateSkills.some(cs => cs.includes(String(pref).toLowerCase().trim()) || String(pref).toLowerCase().trim().includes(cs))
    );

    // 2. Deterministic Hard Checks
    const disqualifiers = [];
    let isHardIneligible = false;

    // Deadline check
    if (opportunity.deadline) {
      const deadlineDate = new Date(opportunity.deadline);
      if (!isNaN(deadlineDate.getTime()) && deadlineDate < new Date()) {
        disqualifiers.push(`Application deadline has passed (${opportunity.deadline}).`);
        isHardIneligible = true;
      }
    }

    // Degree / Education Check
    const educationEntries = profile.education || [];
    const eduReq = String(opportunity.educationRequirement || '').toLowerCase();
    let educationMatches = true;

    if (eduReq.includes('phd') || eduReq.includes('doctorate')) {
      const hasPhd = educationEntries.some(e => /phd|doctor/i.test(e.degree));
      if (!hasPhd) {
        disqualifiers.push('Requires PhD or enrolled doctoral degree.');
        educationMatches = false;
      }
    } else if (eduReq.includes('master') || eduReq.includes('ms')) {
      const hasMasterOrHigher = educationEntries.some(e => /master|m\.s|m\.tech|phd/i.test(e.degree));
      if (!hasMasterOrHigher) {
        disqualifiers.push('Requires Master’s degree or enrollment.');
        educationMatches = false;
      }
    }

    // Work authorization / location check
    const candidateAuth = String(profile.personal?.workAuthorization || '').toLowerCase();
    if (opportunity.location && !opportunity.isRemote && !profile.preferences?.willingToRelocate) {
      const candLoc = String(profile.personal?.location || '').toLowerCase();
      const oppLoc = opportunity.location.toLowerCase();
      if (candLoc && !oppLoc.includes(candLoc) && !candLoc.includes(oppLoc)) {
        disqualifiers.push(`On-site location mismatch (${opportunity.location}) and candidate prefers local.`);
      }
    }

    // 3. Compute Granular Match Score (0 - 100%)
    const skillWeight = preferredSkills.length > 0 ? 60 : 75;
    let skillScore = 0;
    if (requiredSkills.length > 0) {
      skillScore = (matchedRequired.length / requiredSkills.length) * skillWeight;
    } else {
      skillScore = 60;
    }

    let prefSkillBonus = 0;
    if (preferredSkills.length > 0) {
      prefSkillBonus = (matchedPreferred.length / preferredSkills.length) * 15;
    }

    let experienceScore = (profile.experience && profile.experience.length > 0) ? 15 : 10;
    let educationScore = educationMatches ? 15 : 0;

    let totalScore = Math.round(skillScore + prefSkillBonus + experienceScore + educationScore);
    totalScore = Math.max(5, Math.min(100, totalScore));

    // 4. Resolve Overall Eligibility Status
    let status = ELIGIBILITY_STATUSES.ELIGIBLE;
    if (isHardIneligible) {
      status = ELIGIBILITY_STATUSES.INELIGIBLE;
    } else if (disqualifiers.length > 0 || missingRequired.length > requiredSkills.length * 0.4) {
      status = ELIGIBILITY_STATUSES.POTENTIALLY_ELIGIBLE;
    } else if (matchedRequired.length === requiredSkills.length) {
      status = ELIGIBILITY_STATUSES.ELIGIBLE;
    }

    // 5. Generate Transparent Explanation
    const explanationParts = [];
    if (isHardIneligible) {
      explanationParts.push(`Ineligible: ${disqualifiers.join(' ')}`);
    } else {
      explanationParts.push(`Matched ${matchedRequired.length} of ${requiredSkills.length} required competencies.`);
      if (missingRequired.length > 0) {
        explanationParts.push(`Missing: ${missingRequired.join(', ')}.`);
      }
      if (matchedPreferred.length > 0) {
        explanationParts.push(`Plus ${matchedPreferred.length} preferred qualifications.`);
      }
      if (disqualifiers.length > 0) {
        explanationParts.push(`Caveats: ${disqualifiers.join(' ')}`);
      }
    }

    return {
      score: totalScore,
      status,
      matchedSkills: matchedRequired,
      missingSkills: missingRequired,
      matchedPreferredSkills: matchedPreferred,
      educationCompatibility: educationMatches ? 'Compatible' : 'Requires verification',
      disqualifiers,
      explanation: explanationParts.join(' ')
    };
  }

  evaluateMatch(opportunity, profile) {
    const res = MatchingEngine.match(profile, opportunity);
    return {
      eligible: res.status !== ELIGIBILITY_STATUSES.INELIGIBLE,
      score: res.score,
      status: res.status,
      explanation: res.explanation,
      breakdown: {
        skillFit: {
          matchedSkills: res.matchedSkills || [],
          missingSkills: res.missingSkills || []
        },
        disqualifiers: res.disqualifiers || []
      }
    };
  }
}
