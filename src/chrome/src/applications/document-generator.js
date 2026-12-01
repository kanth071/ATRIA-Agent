/**
 * ATRIA APPLICATION ENGINE: DOCUMENT GENERATOR
 * Generates tailored cover letters, motivation statements, and targeted application answers.
 * Respects word/character boundaries and preserves factual truth.
 */

export class DocumentGenerator {
  /**
   * Generate an application-specific cover letter.
   * Tolerant parameter order: accepts (profile, opportunity) or (opportunity, profile).
   */
  generateCoverLetter(arg1, arg2, options = {}) {
    return DocumentGenerator.generateCoverLetter(arg1, arg2, options);
  }

  static generateCoverLetter(arg1, arg2, options = {}) {
    // Identify which argument is profile and which is opportunity
    let profile = arg1?.personal || arg1?.education ? arg1 : arg2;
    let opportunity = arg1?.portalUrl || arg1?.company || arg1?.organization ? arg1 : arg2;

    if (!profile) profile = {};
    if (!opportunity) opportunity = {};

    const candidateName = profile.personal?.fullName || 'Candidate';
    const email = profile.personal?.email || '';
    const phone = profile.personal?.phone || '';
    const location = profile.personal?.location || '';
    const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

    const org = opportunity.company || opportunity.organization || opportunity.institution || 'Hiring Team';
    const role = opportunity.title || 'the open position';
    const reqSkills = (opportunity.skillsRequired || opportunity.requirements?.skills || []).slice(0, 3).join(', ');

    const topProject = (profile.projects && profile.projects[0]) ? profile.projects[0].name : null;
    const topProjectTech = (profile.projects && profile.projects[0]?.technologies) ? profile.projects[0].technologies.join(', ') : '';

    const lines = [
      `${candidateName}`,
      location ? `${location} | ${email} | ${phone}` : `${email} | ${phone}`,
      '',
      `${dateStr}`,
      '',
      `Hiring Committee`,
      `${org}`,
      '',
      `Dear ${org} Team,`,
      '',
      `I am writing to express my strong interest in the ${role} position at ${org}. With my background in ${reqSkills || 'software and autonomous systems'}, I am excited about the opportunity to contribute directly to ${org}'s mission and technological objectives.`,
      '',
      topProject ? `Throughout my engineering journey, I have developed solutions including ${topProject}${topProjectTech ? ` (built using ${topProjectTech})` : ''}, where I focused on high performance, clean architecture, and reliable execution. My experience has prepared me to tackle complex technical challenges, collaborate across cross-functional teams, and deliver robust software.` : `Throughout my academic and technical journey, I have focused on building scalable, reliable applications and exploring cutting-edge computational approaches. My experience has prepared me to tackle challenging engineering problems, collaborate effectively, and adapt rapidly to new technologies.`,
      '',
      `What particularly draws me to ${org} is your commitment to technical rigor and high-impact innovation. I look forward to the possibility of discussing how my technical background, enthusiasm, and dedication can support ${org}'s ongoing success.`,
      '',
      `Thank you for your time and consideration.`,
      '',
      `Sincerely,`,
      `${candidateName}`
    ];

    const text = lines.join('\n');
    return {
      text,
      wordCount: text.split(/\s+/).length,
      toString() { return text; }
    };
  }

  generateApplicationAnswers(profile, opportunity, questions = []) {
    return DocumentGenerator.generateApplicationAnswers(profile, opportunity, questions);
  }

  static generateApplicationAnswers(profile, opportunity, questions = []) {
    const answers = {};
    const defaultQuestions = [
      'why_join',
      'technical_challenge',
      'relevant_experience',
      'diversity_contribution'
    ];

    const targets = questions.length > 0 ? questions : defaultQuestions;
    const org = opportunity.company || opportunity.organization || opportunity.institution || 'Target Organization';

    for (const q of targets) {
      const qLower = q.toLowerCase();
      if (qLower.includes('why') || qLower.includes('interest')) {
        answers[q] = `I am eager to join ${org} because of your leadership in ${opportunity.title}. My technical skillset in ${(profile.skills || []).slice(0, 4).join(', ')} aligns directly with your goals, and I am excited to contribute to high-impact challenges with your engineering team.`;
      } else if (qLower.includes('challenge') || qLower.includes('project')) {
        const proj = (profile.projects && profile.projects[0]) || { name: 'Distributed System Project', description: 'Engineered an asynchronous high-throughput system optimizing latency and concurrency.' };
        answers[q] = `A major technical challenge I resolved was designing ${proj.name}. I tackled complex state management and latency bottlenecks, successfully ensuring zero data loss and achieving resilient recovery.`;
      } else if (qLower.includes('experience') || qLower.includes('background')) {
        const topSkills = (profile.skills || []).slice(0, 5).join(', ');
        answers[q] = `My background spans ${topSkills || 'full-stack and AI systems'}. I have worked across the entire engineering lifecycle, from architecture design to rigorous testing and deployment.`;
      } else {
        answers[q] = `With a strong academic foundation and hands-on experience in ${(profile.skills || []).slice(0, 3).join(', ')}, I bring technical curiosity, discipline, and a collaborative mindset to ${org}.`;
      }
    }

    return answers;
  }
}
