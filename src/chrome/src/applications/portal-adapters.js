/**
 * ATRIA APPLICATION ENGINE: MODULAR PORTAL ADAPTERS
 * Identifies recruitment platforms, provides semantic locator hints,
 * enforces SSRF/URL safety, and detects CAPTCHA / MFA / Login gates.
 */

export const PORTAL_IDS = {
  GREENHOUSE: 'greenhouse',
  LEVER: 'lever',
  WORKDAY: 'workday',
  INDEED: 'indeed',
  LINKEDIN: 'linkedin',
  GOOGLE_FORMS: 'google_forms',
  ADZUNA: 'adzuna',
  CUSTOM: 'custom',
};

const PORTAL_ADAPTERS = [
  {
    id: PORTAL_IDS.GREENHOUSE,
    name: 'Greenhouse',
    hostPatterns: [/boards\.greenhouse\.io/i, /job-boards\.greenhouse\.io/i],
    applyButtonSelectors: ['#submit_app', 'button[type="submit"]', 'a[href*="#app"]'],
    supportsAutoFill: true,
    notes: 'Standard Greenhouse application form',
  },
  {
    id: PORTAL_IDS.LEVER,
    name: 'Lever',
    hostPatterns: [/jobs\.lever\.co/i],
    applyButtonSelectors: ['a.postings-btn', 'button[type="submit"]', '.application-submit'],
    supportsAutoFill: true,
    notes: 'Lever hosted application form',
  },
  {
    id: PORTAL_IDS.WORKDAY,
    name: 'Workday',
    hostPatterns: [/myworkdayjobs\.com/i, /wd\d+\.myworkday/i],
    applyButtonSelectors: ['a[data-automation-id="adventureButton"]', 'button[data-automation-id="bottom-navigation-next-button"]'],
    supportsAutoFill: true,
    requiresAccountOften: true,
    notes: 'Multi-step Workday portal; pauses for account sign-in or MFA',
  },
  {
    id: PORTAL_IDS.INDEED,
    name: 'Indeed',
    hostPatterns: [/indeed\.com/i, /indeed\.co\./i],
    applyButtonSelectors: ['#indeedApplyButton', 'button[id*="apply" i]'],
    supportsAutoFill: true,
    requiresAccountOften: true,
    notes: 'Indeed Apply; pauses on login/CAPTCHA gates',
  },
  {
    id: PORTAL_IDS.LINKEDIN,
    name: 'LinkedIn',
    hostPatterns: [/linkedin\.com/i],
    applyButtonSelectors: ['button.jobs-apply-button', 'button[aria-label*="Easy Apply" i]'],
    supportsAutoFill: true,
    requiresAccountOften: true,
    notes: 'LinkedIn Easy Apply where authenticated & permitted',
  },
  {
    id: PORTAL_IDS.GOOGLE_FORMS,
    name: 'Google Forms',
    hostPatterns: [/docs\.google\.com\/forms/i, /forms\.gle/i],
    applyButtonSelectors: ['div[role="button"][aria-label="Submit"]', 'span.NPEfkd'],
    supportsAutoFill: true,
    notes: 'Google Forms ARIA listbox/radiogroup/heading schema',
  },
  {
    id: PORTAL_IDS.ADZUNA,
    name: 'Adzuna',
    hostPatterns: [/adzuna\./i],
    applyButtonSelectors: ['a[href*="/land/ad/"]', 'button[type="submit"]'],
    supportsAutoFill: true,
    notes: 'Adzuna aggregator & direct apply form',
  },
];

export class PortalAdapterRegistry {
  static validateExternalUrl(rawUrl) {
    const str = String(rawUrl || '').trim();
    if (!str) return { valid: false, reason: 'URL is required.' };
    let parsed;
    try {
      parsed = new URL(str);
    } catch {
      return { valid: false, reason: 'Invalid URL format.' };
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { valid: false, reason: `Unsupported protocol "${parsed.protocol}". Only http/https allowed.` };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return { valid: false, reason: `Private or metadata host "${host}" is blocked.` };
    }
    return { valid: true, normalizedUrl: parsed.href, hostname: host };
  }

  static detectPortal(url) {
    const target = String(url || '');
    for (const adapter of PORTAL_ADAPTERS) {
      if (adapter.hostPatterns.some((re) => re.test(target))) {
        return { ...adapter, matched: true };
      }
    }
    return {
      id: PORTAL_IDS.CUSTOM,
      name: 'Custom Career Portal',
      hostPatterns: [],
      applyButtonSelectors: ['button[type="submit"]', 'input[type="submit"]'],
      supportsAutoFill: true,
      matched: false,
      notes: 'Generic semantic label-based adapter',
    };
  }

  static detectGateConditions(pageSignals = {}) {
    const text = `${pageSignals.title || ''} ${pageSignals.bodyText || ''} ${pageSignals.url || ''}`.toLowerCase();
    const gates = [];
    if (/recaptcha|hcaptcha|turnstile|verify you are human|are you a robot|captcha/i.test(text) || pageSignals.hasCaptchaFrame) {
      gates.push({ type: 'CAPTCHA', blocking: true, message: 'CAPTCHA verification detected. Human completion required.' });
    }
    if (/two-factor|2fa|verification code|one-time password|enter otp|authenticator/i.test(text)) {
      gates.push({ type: 'MFA', blocking: true, message: 'Multi-factor authentication required. Please complete MFA in the browser.' });
    }
    if (pageSignals.hasPasswordField && !pageSignals.hasApplicationFields) {
      gates.push({ type: 'LOGIN', blocking: true, message: 'Portal sign-in required before accessing application form.' });
    }
    return gates;
  }

  static listAdapters() {
    return PORTAL_ADAPTERS.map(({ id, name, supportsAutoFill, requiresAccountOften, notes }) => ({
      id,
      name,
      supportsAutoFill,
      requiresAccountOften: Boolean(requiresAccountOften),
      notes,
    }));
  }
}
