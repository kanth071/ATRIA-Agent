/**
 * ATRIA APPLICATION ENGINE: RESUME TAILORING ENGINE
 * Customizes and highlights authentic candidate experiences for specific opportunities.
 * STRICT POLICY: Never fabricates metrics, employers, degrees, or false accomplishments.
 */

export class ResumeTailoringEngine {
  /**
   * Tailor a candidate profile for a target opportunity.
   * @param {object} profile Verified candidate profile
   * @param {object} opportunity Target opportunity specifications
   * @returns {object} Tailored resume structure with diff explanations
   */
  static tailor(profile, opportunity) {
    if (!profile || !opportunity) throw new Error('Missing profile or opportunity.');

    const targetSkills = new Set([
      ...(opportunity.skillsRequired || opportunity.requirements?.skills || []).map(s => s.toLowerCase()),
      ...(opportunity.preferredSkills || opportunity.requirements?.preferredSkills || []).map(s => s.toLowerCase())
    ]);

    // 1. Re-rank and prioritize projects by keyword relevance
    const scoredProjects = (profile.projects || []).map(project => {
      let score = 0;
      const combinedText = `${project.name} ${project.description || ''} ${(project.technologies || []).join(' ')} ${(project.bullets || []).join(' ')}`.toLowerCase();
      
      for (const skill of targetSkills) {
        if (combinedText.includes(skill)) score += 2;
      }
      return { project, score };
    });

    scoredProjects.sort((a, b) => b.score - a.score);
    const tailoredProjects = scoredProjects.map(sp => sp.project);

    // 2. Prioritize skills: Put matched relevant skills at the front
    const profileSkills = profile.skills || [];
    const relevantSkills = [];
    const otherSkills = [];

    for (const skill of profileSkills) {
      if (targetSkills.has(skill.toLowerCase())) {
        relevantSkills.push(skill);
      } else {
        otherSkills.push(skill);
      }
    }
    const tailoredSkills = [...relevantSkills, ...otherSkills];

    // 3. Highlight relevant experience bullets
    const tailoredExperience = (profile.experience || []).map(exp => {
      const sortedResponsibilities = [...(exp.responsibilities || [])].sort((a, b) => {
        const aLower = a.toLowerCase();
        const bLower = b.toLowerCase();
        let aMatches = 0;
        let bMatches = 0;
        for (const skill of targetSkills) {
          if (aLower.includes(skill)) aMatches++;
          if (bLower.includes(skill)) bMatches++;
        }
        return bMatches - aMatches;
      });

      return {
        ...exp,
        responsibilities: sortedResponsibilities
      };
    });

    // 4. Generate Professional Summary Tailored to Organization
    const primaryTitle = (profile.experience && profile.experience[0]?.title) || 'Software Engineer';
    const topKeywords = relevantSkills.slice(0, 4).join(', ');
    const summary = `${primaryTitle} with demonstrated expertise in ${topKeywords || 'modern software and AI systems'}. Passionate about contributing to ${opportunity.organization} in the ${opportunity.title} role, applying rigorous engineering and analytical problem solving.`;

    const diffNotes = [
      `Prioritized ${relevantSkills.length} competencies matching ${opportunity.organization}'s requirements.`,
      `Highlighted ${tailoredProjects.length > 0 ? tailoredProjects[0].name : 'top technical projects'} for maximum role alignment.`,
      `Re-ordered work experience bullets to front-load relevant impact.`
    ];

    return {
      opportunityId: opportunity.id,
      opportunityTitle: opportunity.title,
      organization: opportunity.organization || opportunity.company || opportunity.institution,
      tailoredAt: new Date().toISOString(),
      summary,
      personal: { ...profile.personal },
      skills: tailoredSkills,
      experience: tailoredExperience,
      projects: tailoredProjects,
      education: profile.education || [],
      certifications: profile.certifications || [],
      publications: profile.publications || [],
      diffNotes
    };
  }

  tailorProfile(profile, opportunity) {
    return ResumeTailoringEngine.tailor(profile, opportunity);
  }
}

export const TailoringEngine = ResumeTailoringEngine;
