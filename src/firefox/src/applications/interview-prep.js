/**
 * ATRIA APPLICATION ENGINE: INTERVIEW PREPARATION ASSISTANT
 * Generates tailored technical, behavioral, and architectural interview briefs
 * cross-referencing candidate background with target opportunity specifications.
 */

export class InterviewPrepAssistant {
  /**
   * Generates a comprehensive interview preparation briefing.
   * @param {object} opportunity Opportunity details
   * @param {object} candidateProfile Candidate profile
   * @returns {object} Interview briefing
   */
  generateBriefing(opportunity = {}, candidateProfile = {}) {
    const title = opportunity.title || 'Technical Specialist';
    const company = opportunity.company || opportunity.institution || 'Target Organization';
    const skills = opportunity.requirements?.skills || ['System Design', 'Problem Solving'];
    const candidateSkills = (candidateProfile.skills || []).map(s => typeof s === 'string' ? s : s.name);

    // Overlap and gap skills
    const matchingSkills = skills.filter(s =>
      candidateSkills.some(cs => cs.toLowerCase().includes(s.toLowerCase()) || s.toLowerCase().includes(cs.toLowerCase()))
    );

    const technicalQuestions = this._generateTechnicalQuestions(title, matchingSkills);
    const behavioralQuestions = this._generateBehavioralQuestions(title, candidateProfile);
    const questionsToAsk = this._generateQuestionsToAsk(company, title);
    const talkingPoints = this._generateTalkingPoints(candidateProfile, opportunity);

    return {
      opportunityTitle: title,
      company,
      generatedAt: new Date().toISOString(),
      matchingSkills,
      talkingPoints,
      technicalQuestions,
      behavioralQuestions,
      questionsToAskInterviewers: questionsToAsk
    };
  }

  _generateTechnicalQuestions(title, skills) {
    const list = [];

    for (const skill of skills.slice(0, 4)) {
      list.push({
        topic: skill,
        question: `How do you approach scaling, performance bottlenecks, and architectural reliability when working with ${skill}?`,
        expectedKeyPoints: [
          `Real-world production trade-offs with ${skill}`,
          'Monitoring, latency optimization, and failure handling',
          'Concrete examples from past engineering projects'
        ]
      });
    }

    if (list.length === 0) {
      list.push({
        topic: 'System Design',
        question: `Walk through the end-to-end architecture of a distributed system you designed or maintained in your recent work.`,
        expectedKeyPoints: ['Data flow and consistency', 'Scalability and load balancing', 'Fault tolerance']
      });
    }

    return list;
  }

  _generateBehavioralQuestions(title, candidateProfile) {
    return [
      {
        theme: 'Cross-functional Collaboration & Conflict',
        question: 'Describe a situation where engineering priorities conflicted with product timelines. How did you resolve it?',
        framework: 'STAR (Situation, Task, Action, Result)'
      },
      {
        theme: 'Handling Ambiguity & Rapid Pivots',
        question: 'Tell me about a complex project where the requirements were ambiguous or changed midway through development.',
        framework: 'STAR (Situation, Task, Action, Result)'
      },
      {
        theme: 'Ownership & Production Outages',
        question: 'Can you describe a high-stakes bug or incident you encountered in production, how you diagnosed it, and how you prevented recurrence?',
        framework: 'STAR (Situation, Task, Action, Result)'
      }
    ];
  }

  _generateQuestionsToAsk(company, title) {
    return [
      `What does the day-to-day balance look like between new feature velocity and architectural reliability on this team at ${company}?`,
      `How does the engineering leadership evaluate success and impact for someone in the ${title} role over the first 6 months?`,
      `What are the most challenging technical roadblocks the team is actively solving this quarter?`
    ];
  }

  _generateTalkingPoints(candidateProfile, opportunity) {
    const points = [];
    const projects = candidateProfile.projects || [];

    if (projects.length > 0) {
      const topProj = projects[0];
      points.push({
        headline: `Lead with project: ${topProj.name}`,
        summary: topProj.description || 'Hands-on architectural execution showcasing end-to-end technical leadership.',
        technologies: topProj.technologies || []
      });
    }

    const exp = candidateProfile.experience || [];
    if (exp.length > 0) {
      const topExp = exp[0];
      points.push({
        headline: `Highlight recent tenure as ${topExp.title} at ${topExp.company}`,
        summary: `Emphasize leadership, quantifiable business impact, and engineering craftsmanship.`
      });
    }

    return points;
  }
}
