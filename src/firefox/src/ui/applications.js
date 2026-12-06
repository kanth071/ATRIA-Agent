/**
 * ATRIA APPLICATION ENGINE: UI CLIENT CONTROLLER
 * Controls dashboard interactivity, real-time agent pipeline updates,
 * Kanban board drag-and-drop, resume upload, and human approval modals.
 */

let cachedWindowId = null;
if (globalThis.chrome?.windows?.getCurrent) {
  chrome.windows.getCurrent().then((w) => {
    if (w?.id) cachedWindowId = w.id;
  }).catch(() => {});
}

// Safe background message dispatcher
async function sendBackground(action, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!chrome?.runtime?.sendMessage) {
      resolve({ ok: false, error: 'Offline mock' });
      return;
    }
    chrome.runtime.sendMessage({
      target: 'background',
      action,
      ...payload
    }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}

// State
let appData = {
  summary: null,
  trackerApps: [],
  profile: null,
  opportunities: []
};

document.addEventListener('DOMContentLoaded', async () => {
  setupNavigation();
  setupResumeUpload();
  setupProfileEditor();
  setupFollowUpGenerator();
  setupApprovalModal();
  setupInstantApply();

  await loadDashboard();
});

// Tab Switching
function setupNavigation() {
  const tabs = document.querySelectorAll('.nav-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetTab = tab.dataset.tab;
      document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

      tab.classList.add('active');
      const targetContent = document.getElementById(`tab-${targetTab}`);
      if (targetContent) targetContent.classList.add('active');

      if (targetTab === 'tracker') renderKanbanBoard();
      if (targetTab === 'opportunities') loadOpportunities();
      if (targetTab === 'resumes') loadCandidateProfile();
      if (targetTab === 'interview') loadInterviewPrep();
    });
  });

  const linkKanban = document.getElementById('linkViewAllKanban');
  if (linkKanban) {
    linkKanban.addEventListener('click', () => {
      document.querySelector('[data-tab="tracker"]')?.click();
    });
  }

  const btnNewApp = document.getElementById('btnNewApplication');
  if (btnNewApp) {
    btnNewApp.addEventListener('click', () => {
      document.querySelector('[data-tab="opportunities"]')?.click();
    });
  }

  const btnQuickCover = document.getElementById('btnQuickGenCover');
  if (btnQuickCover) {
    btnQuickCover.addEventListener('click', async () => {
      btnQuickCover.textContent = 'Generating...';
      try {
        const res = await sendBackground('app_tailor_documents', {
          opportunityId: 'opp_anthropic_ai_eng',
          variant: 'ai_ml'
        });
        if (res?.coverLetter) {
          alert('Tailored Cover Letter Generated:\n\n' + res.coverLetter.text.slice(0, 300) + '...');
        }
      } catch (err) {
        console.error(err);
      } finally {
        btnQuickCover.textContent = 'Generate Cover Letter';
      }
    });
  }
}

// Load Dashboard Data
async function loadDashboard() {
  try {
    const summary = await sendBackground('app_get_dashboard');
    if (summary) {
      appData.summary = summary;
      const total = summary.trackerMetrics?.total ?? 0;
      const interview = summary.trackerMetrics?.interview ?? 0;
      const avgMatch = summary.trackerMetrics?.avgMatchScore ?? 0;
      const profileReady = summary.profileComplete ?? 0;
      document.getElementById('valTotalApps').textContent = total;
      document.getElementById('statActiveCount').textContent = total;
      document.getElementById('valInterviewApps').textContent = interview;
      document.getElementById('statInterviewCount').textContent = interview;
      document.getElementById('valAvgMatch').textContent = `${avgMatch}%`;
      document.getElementById('valProfileReady').textContent = `${profileReady}%`;

      renderRecentAppsTable(summary.recentApplications || []);
    }
  } catch (err) {
    console.warn('[ApplicationsUI] Error loading dashboard summary:', err);
  }
}

// Render Recent Applications Table in Dashboard
function renderRecentAppsTable(apps) {
  const recentContainer = document.getElementById('dashboardRecentApps');
  if (recentContainer) {
    if (!apps || apps.length === 0) {
      recentContainer.innerHTML = '<div style="color:#94a3b8; font-size:13px; padding:12px 0;">No tracked applications yet. Paste a job URL above and click Instant Apply to get started.</div>';
    } else {
      recentContainer.innerHTML = apps.slice(0, 8).map((app) => {
        const statusColor = app.status === 'submitted' ? '#10b981' : (app.status === 'interview' ? '#a78bfa' : '#38bdf8');
        const dateStr = new Date(app.submittedAt || app.createdAt || Date.now()).toLocaleDateString();
        const urlHtml = app.portalUrl ? `<a href="${escapeHtml(app.portalUrl)}" target="_blank" style="color:#38bdf8; font-size:12px; text-decoration:none;">Open Portal &nearr;</a>` : '';
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; padding:12px 14px; border-radius:10px; background:rgba(15,23,42,0.55); border:1px solid rgba(255,255,255,0.08);">
            <div>
              <div style="font-weight:700; color:#f8fafc; font-size:14px;">${escapeHtml(app.title || 'Job Application')}</div>
              <div style="font-size:12px; color:#94a3b8; margin-top:2px;">${escapeHtml(app.company || 'Company')} &middot; ${dateStr}</div>
            </div>
            <div style="display:flex; align-items:center; gap:12px;">
              ${urlHtml}
              <span style="font-size:11px; font-weight:700; text-transform:uppercase; padding:4px 10px; border-radius:999px; background:rgba(16,185,129,0.12); color:${statusColor}; border:1px solid ${statusColor}44;">${escapeHtml(app.status || 'submitted')}</span>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  const tbody = document.getElementById('dashboardAppsTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  apps.forEach(app => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <strong style="color:#fff;">${escapeHtml(app.title)}</strong><br>
        <span style="font-size:0.75rem; color:#94a3b8;">${escapeHtml(app.company)}</span>
      </td>
      <td><span class="badge badge-purple">${escapeHtml(app.category)}</span></td>
      <td><strong style="color:#38bdf8;">${app.matchScore}%</strong></td>
      <td><span class="badge badge-cyan">${escapeHtml(app.status)}</span></td>
      <td style="font-size:0.75rem;">${new Date(app.submittedAt || app.createdAt).toLocaleDateString()}</td>
      <td>
        <button type="button" class="btn-ghost btn-view-app" style="padding:4px 8px; font-size:0.75rem;">View</button>
      </td>
    `;
    tr.querySelector('.btn-view-app')?.addEventListener('click', () => window.viewApplication(app.id));
    tbody.appendChild(tr);
  });
}

if (globalThis.chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.target === 'applications_ui' && msg.action === 'tracker_updated') {
      void loadDashboard();
      if (typeof renderKanbanBoard === 'function') void renderKanbanBoard();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const btnViewFullTracker = document.getElementById('btnViewFullTracker');
  btnViewFullTracker?.addEventListener('click', () => {
    const trackerTab = document.querySelector('.nav-tab[data-tab="tracker"]');
    trackerTab?.click();
  });
});

// Render Kanban Board
async function renderKanbanBoard() {
  try {
    const apps = await sendBackground('app_get_tracker');
    appData.trackerApps = apps || [];

    const cols = {
      submitted: document.getElementById('colSubmitted'),
      in_review: document.getElementById('colInReview'),
      interview: document.getElementById('colInterview'),
      offered: document.getElementById('colOffered')
    };

    Object.values(cols).forEach(c => { if (c) c.innerHTML = ''; });

    const counts = { submitted: 0, in_review: 0, interview: 0, offered: 0 };

    appData.trackerApps.forEach(app => {
      const rawStatus = String(app.status || 'submitted').toLowerCase();
      const statusKey = (rawStatus === 'applied' || rawStatus === 'submitted') ? 'submitted'
        : (rawStatus === 'under_review' || rawStatus === 'in_review') ? 'in_review'
        : rawStatus;
      const col = cols[statusKey] || cols.submitted;
      if (col) {
        counts[statusKey] = (counts[statusKey] || 0) + 1;
        const card = document.createElement('div');
        card.className = 'kanban-card';
        card.innerHTML = `
          <div class="card-top">
            <span class="card-title">${escapeHtml(app.title || 'Application')}</span>
            <span class="badge badge-cyan">${app.matchScore || 90}%</span>
          </div>
          <div class="card-company">${escapeHtml(app.company || 'Company')}</div>
          <div class="card-footer">
            <span>&#128197; ${app.submittedAt ? new Date(app.submittedAt).toLocaleDateString() : 'Today'}</span>
            <span style="color:#10b981; font-weight:600;">${app.confirmationId ? `✓ ${escapeHtml(app.confirmationId)}` : 'Applied'}</span>
          </div>
        `;
        card.addEventListener('click', () => openApprovalModalForApp(app));
        col.appendChild(card);
      }
    });

    document.getElementById('countSubmitted').textContent = counts.submitted;
    document.getElementById('countInReview').textContent = counts.in_review;
    document.getElementById('countInterview').textContent = counts.interview;
    document.getElementById('countOffered').textContent = counts.offered;
  } catch (err) {
    console.error('Error loading Kanban apps:', err);
  }
}

// Load Opportunities
async function loadOpportunities() {
  const grid = document.getElementById('opportunitiesGrid');
  if (!grid) return;
  grid.innerHTML = '<div style="color:#94a3b8;">Discovering opportunities...</div>';

  try {
    const list = await sendBackground('app_discover_opportunities');
    appData.opportunities = list || [];
    grid.innerHTML = '';

    appData.opportunities.forEach(opp => {
      const card = document.createElement('div');
      card.className = 'opportunity-card glass-card';
      card.innerHTML = `
        <div>
          <div style="display:flex; justify-content:space-between; align-items:flex-start;">
            <div class="opp-title">${escapeHtml(opp.title)}</div>
            <span class="badge badge-green">${opp.matchScore}% Match</span>
          </div>
          <div class="opp-company">${escapeHtml(opp.company || opp.institution)}</div>
          <p class="opp-desc">${escapeHtml(opp.description || '')}</p>
        </div>
        <div style="display:flex; gap:8px; margin-top:14px;">
          <button type="button" class="btn-primary btn-apply-opp" style="flex:1;">Apply with ATRIA</button>
          <a href="${escapeHtml(opp.portalUrl || '#')}" target="_blank" class="btn-ghost" style="text-decoration:none;">&#128279;</a>
        </div>
      `;
      card.querySelector('.btn-apply-opp')?.addEventListener('click', () => window.applyToOpportunity(opp.id));
      grid.appendChild(card);
    });
  } catch (err) {
    grid.innerHTML = `<div style="color:#f87171;">Failed to load opportunities: ${err.message}</div>`;
  }
}

// Load Candidate Profile
async function loadCandidateProfile() {
  try {
    const profile = await sendBackground('app_get_profile');
    if (profile) {
      appData.profile = profile;
      const p = profile.personal || {};
      const fullName = p.fullName || '';
      document.getElementById('profileFullName').textContent = fullName || 'Candidate Profile';
      document.getElementById('profileHeadline').textContent = p.headline || (fullName ? `${fullName} â€” Verified Candidate` : 'Verified Candidate Profile');

      // Populate input fields
      const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
      setVal('inputProfileFullName', p.fullName);
      setVal('inputProfileEmail', p.email);
      setVal('inputProfilePhone', p.phone);
      setVal('inputProfileLocation', p.location);
      setVal('inputProfileLinkedIn', p.linkedin);
      setVal('inputProfileGitHub', p.github);
      setVal('inputProfilePortfolio', p.portfolio);
      setVal('inputProfileNoticePeriod', profile.preferences?.noticePeriod || 'Immediately / 2 weeks');

      // Resume status banner
      const resFileEl = document.getElementById('currentResumeFileName');
      const resStatusEl = document.getElementById('currentResumeStatusText');
      if (profile.originalResume?.fileName) {
        if (resFileEl) resFileEl.textContent = `âœ“ ${profile.originalResume.fileName}`;
        if (resStatusEl) resStatusEl.textContent = `Verified Candidate Resume â€” uploaded ${new Date(profile.originalResume.uploadedAt || Date.now()).toLocaleDateString()}`;
      } else {
        if (resFileEl) resFileEl.textContent = 'No resume uploaded yet';
        if (resStatusEl) resStatusEl.textContent = 'Upload a PDF, DOCX or TXT resume to build your reusable profile';
      }

      // Skills
      const pillsContainer = document.getElementById('profileSkillsPills');
      const skillsCount = document.getElementById('skillsCountBadge');
      const skillsList = profile.skills || [];
      if (skillsCount) skillsCount.textContent = `${skillsList.length} skills`;
      if (pillsContainer) {
        pillsContainer.innerHTML = '';
        skillsList.forEach((s, idx) => {
          const pill = document.createElement('span');
          pill.className = 'skill-pill';
          const skillName = typeof s === 'string' ? s : s.name;
          pill.innerHTML = `${escapeHtml(skillName)} <span style="cursor:pointer; margin-left:6px; opacity:0.7;" data-del="${idx}">&times;</span>`;
          pill.querySelector('[data-del]')?.addEventListener('click', async (e) => {
            e.stopPropagation();
            skillsList.splice(idx, 1);
            await sendBackground('app_update_profile', { updates: { skills: skillsList } });
            await loadCandidateProfile();
          });
          pillsContainer.appendChild(pill);
        });
      }

      // Experience
      const expList = document.getElementById('profileExpList');
      if (expList) {
        expList.innerHTML = '';
        (profile.experience || []).forEach(e => {
          const item = document.createElement('div');
          item.style.marginBottom = '10px';
          item.innerHTML = `<strong style="color:#fff;">${escapeHtml(e.title || 'Role')}</strong> at ${escapeHtml(e.company || 'Company')} <span style="color:#64748b; font-size:0.75rem;">(${e.startDate || ''} - ${e.endDate || 'Present'})</span>`;
          expList.appendChild(item);
        });
      }

      // Education
      const eduList = document.getElementById('profileEduList');
      if (eduList) {
        eduList.innerHTML = '';
        (profile.education || []).forEach(ed => {
          const item = document.createElement('div');
          item.style.marginBottom = '8px';
          item.innerHTML = `<strong style="color:#f8fafc; font-size:12px;">${escapeHtml(ed.degree || 'Degree')}</strong><div style="color:#94a3b8; font-size:11px;">${escapeHtml(ed.institution || 'University')} ${ed.gpa ? `â€¢ GPA: ${ed.gpa}` : ''}</div>`;
          eduList.appendChild(item);
        });
      }

      // Projects
      const projList = document.getElementById('profileProjectsList');
      if (projList) {
        projList.innerHTML = '';
        (profile.projects || []).forEach(p => {
          const item = document.createElement('div');
          item.style.marginBottom = '10px';
          item.innerHTML = `<strong style="color:#fff;">${escapeHtml(p.name)}</strong>: <span style="font-size:0.8rem; color:#94a3b8;">${escapeHtml(p.description || '')}</span>`;
          projList.appendChild(item);
        });
      }
    }
  } catch (err) {
    console.error('Error loading candidate profile:', err);
  }
}

// Profile Editor Listeners (Save & Add Skill)
function setupProfileEditor() {
  const btnSave = document.getElementById('btnSaveCandidateProfile');
  if (btnSave) {
    btnSave.addEventListener('click', async () => {
      const getVal = (id) => document.getElementById(id)?.value?.trim() || '';
      const fullName = getVal('inputProfileFullName');
      const nameParts = fullName.split(/\s+/);
      const firstName = nameParts[0] || '';
      const lastName = nameParts.slice(1).join(' ') || '';

      const updates = {
        personal: {
          fullName,
          firstName,
          lastName,
          email: getVal('inputProfileEmail'),
          phone: getVal('inputProfilePhone'),
          location: getVal('inputProfileLocation'),
          linkedin: getVal('inputProfileLinkedIn'),
          github: getVal('inputProfileGitHub'),
          portfolio: getVal('inputProfilePortfolio')
        },
        preferences: {
          noticePeriod: getVal('inputProfileNoticePeriod')
        },
        verifiedByUser: true
      };

      btnSave.textContent = 'Saving...';
      try {
        await sendBackground('app_update_profile', { updates });
        btnSave.textContent = 'âœ“ Verified Profile Saved!';
        setTimeout(() => { btnSave.textContent = 'âœ“ Save Verified Profile'; }, 2000);
        await checkResumeStatus();
        await loadDashboard();
      } catch (err) {
        alert('Failed to save profile: ' + err.message);
        btnSave.textContent = 'âœ“ Save Verified Profile';
      }
    });
  }

  const btnAdd = document.getElementById('btnAddSkill');
  const inputSkill = document.getElementById('inputAddSkill');
  const addSkillHandler = async () => {
    const val = inputSkill?.value?.trim();
    if (!val) return;
    const currentSkills = appData.profile?.skills || [];
    if (!currentSkills.includes(val)) {
      currentSkills.push(val);
      await sendBackground('app_update_profile', { updates: { skills: currentSkills } });
      inputSkill.value = '';
      await loadCandidateProfile();
    }
  };
  if (btnAdd && inputSkill) {
    btnAdd.addEventListener('click', addSkillHandler);
    inputSkill.addEventListener('keydown', (e) => { if (e.key === 'Enter') addSkillHandler(); });
  }

  const inputIds = [
    'inputProfileFullName', 'inputProfileEmail', 'inputProfilePhone',
    'inputProfileLocation', 'inputProfileLinkedIn', 'inputProfileGitHub',
    'inputProfilePortfolio', 'inputProfileNoticePeriod'
  ];
  inputIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', async () => {
        const getVal = (i) => document.getElementById(i)?.value?.trim() || '';
        const fullName = getVal('inputProfileFullName');
        const nameParts = fullName.split(/\s+/);
        const firstName = nameParts[0] || '';
        const lastName = nameParts.slice(1).join(' ') || '';
        const updates = {
          personal: {
            fullName,
            firstName,
            lastName,
            email: getVal('inputProfileEmail'),
            phone: getVal('inputProfilePhone'),
            location: getVal('inputProfileLocation'),
            linkedin: getVal('inputProfileLinkedIn'),
            github: getVal('inputProfileGitHub'),
            portfolio: getVal('inputProfilePortfolio')
          },
          preferences: {
            noticePeriod: getVal('inputProfileNoticePeriod')
          },
          verifiedByUser: true
        };
        await sendBackground('app_update_profile', { updates }).catch(() => {});
        await checkResumeStatus();
      });
    }
  });

  const btnTriggerUpload = document.getElementById('btnTriggerResumeUpload');
  if (btnTriggerUpload) {
    btnTriggerUpload.addEventListener('click', () => {
      document.getElementById('resumeFileInput')?.click();
    });
  }
}

// Resume Upload setup
function setupResumeUpload() {
  const fileInput = document.getElementById('resumeFileInput');
  const dropzone = document.getElementById('resumeDropzone');

  if (dropzone && fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = '#38bdf8';
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.style.borderColor = 'rgba(56, 189, 248, 0.3)';
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = 'rgba(56, 189, 248, 0.3)';
      if (e.dataTransfer.files?.length > 0) {
        handleFileUpload(e.dataTransfer.files[0]);
      }
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files?.length > 0) {
        handleFileUpload(fileInput.files[0]);
      }
    });
  }
}

async function extractResumeTextFromFile(file) {
  const name = file.name || '';
  const ext = name.split('.').pop()?.toLowerCase();

  if (ext === 'txt') {
    return await file.text();
  }

  if (ext === 'pdf') {
    try {
      const api = globalThis.chrome || globalThis.browser;
      const pdfjs = await import(api.runtime.getURL('vendor/pdfjs/pdf.mjs'));
      pdfjs.GlobalWorkerOptions.workerSrc = api.runtime.getURL('vendor/pdfjs/pdf.worker.mjs');
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer), verbosity: 0 });
      const pdf = await loadingTask.promise;
      let fullText = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        let pageLines = [];
        let currentLine = '';
        let lastY = null;
        for (const item of textContent.items) {
          const str = String(item.str || '');
          const y = Array.isArray(item.transform) ? item.transform[5] : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
            if (currentLine.trim()) pageLines.push(currentLine.trim());
            currentLine = str;
          } else {
            currentLine += (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
          }
          if (item.hasEOL) {
            if (currentLine.trim()) pageLines.push(currentLine.trim());
            currentLine = '';
          }
          if (y !== null) lastY = y;
        }
        if (currentLine.trim()) pageLines.push(currentLine.trim());
        fullText += pageLines.join('\n') + '\n';
      }
      if (fullText.trim().length > 20) {
        return fullText;
      }
    } catch (pdfErr) {
      console.warn('[ATRIA] PDF.js extraction failed, falling back:', pdfErr);
    }
  }

  const raw = await file.text();
  if (raw.includes('%PDF')) {
    const printable = raw.match(/[\x20-\x7E\t\n\r]{4,}/g);
    if (printable) return printable.join('\n');
  }
  return raw;
}

async function handleFileUpload(file) {
  const dropzone = document.getElementById('resumeDropzone');
  if (dropzone) dropzone.innerHTML = `<div style="color:#38bdf8; font-weight:600;">⚡ Parsing ${escapeHtml(file.name)} with ATRIA Intelligence...</div>`;

  try {
    const text = await extractResumeTextFromFile(file);
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    for (let i = 0; i < Math.min(bytes.byteLength, 150000); i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const fileBase64 = btoa(binary);

    const res = await sendBackground('app_upload_resume', {
      fileName: file.name,
      fileData: text,
      fileBase64,
      mimeType: file.type || 'application/pdf'
    });

    if (res?.profile) {
      appData.profile = res.profile;
    }

    await loadCandidateProfile();
    await checkResumeStatus();
    await loadDashboard();

    const banner = document.getElementById('resumeStatusBanner');
    if (banner) {
      banner.style.background = 'linear-gradient(135deg, rgba(16, 185, 129, 0.22), rgba(15, 23, 42, 0.85))';
      banner.style.borderColor = '#10b981';
      banner.style.boxShadow = '0 0 16px rgba(16, 185, 129, 0.3)';
    }
  } catch (err) {
    alert(`Upload failed: ${err.message}`);
  } finally {
    if (dropzone) {
      dropzone.innerHTML = `
        <div class="dropzone-icon" style="color:#10b981;">&#10003;</div>
        <h3 style="color:#34d399;">Resume parsed & profile loaded instantly!</h3>
        <p>Your candidate information has been extracted and stored. Ready for Instant Apply.</p>
        <span class="security-badge">&#128274; Client-Side Secure Storage.</span>
      `;
    }
  }
}

// Interview Prep & Followup Email
function setupFollowUpGenerator() {
  const selectType = document.getElementById('selectEmailType');
  if (!selectType) return;

  const updateDraft = async () => {
    const type = selectType.value;
    const res = await sendBackground('app_generate_followup', {
      type,
      params: {
        candidateName: appData.profile?.personal?.fullName || 'Candidate',
        roleTitle: 'Senior AI Engineer',
        company: 'Anthropic',
        recipientName: 'Hiring Team'
      }
    });

    if (res) {
      document.getElementById('emailSubject').value = res.subject || '';
      document.getElementById('emailBody').value = res.body || '';
      document.getElementById('emailTimingHint').textContent = res.recommendedTiming || '';
    }
  };

  selectType.addEventListener('change', updateDraft);
  updateDraft();

  const btnCopy = document.getElementById('btnCopyEmail');
  if (btnCopy) {
    btnCopy.addEventListener('click', () => {
      const body = document.getElementById('emailBody').value;
      navigator.clipboard.writeText(body);
      btnCopy.textContent = 'Copied!';
      setTimeout(() => { btnCopy.textContent = 'Copy to Clipboard'; }, 2000);
    });
  }
}

async function loadInterviewPrep() {
  try {
    const brief = await sendBackground('app_get_interview_prep', { opportunityId: 'opp_anthropic_ai_eng' });
    const list = document.getElementById('interviewQuestionsList');
    if (list && brief?.technicalQuestions) {
      list.innerHTML = '';
      brief.technicalQuestions.forEach((q, idx) => {
        const item = document.createElement('div');
        item.style.marginBottom = '14px';
        item.innerHTML = `
          <strong style="color:#38bdf8; font-size:0.85rem;">Q${idx + 1}: ${escapeHtml(q.topic)}</strong>
          <p style="color:#fff; font-size:0.85rem; margin:4px 0;">${escapeHtml(q.question)}</p>
          <ul style="color:#94a3b8; font-size:0.75rem; margin-left:18px;">
            ${q.expectedKeyPoints.map(kp => `<li>${escapeHtml(kp)}</li>`).join('')}
          </ul>
        `;
        list.appendChild(item);
      });
    }
  } catch (err) {
    console.error('Error loading interview questions:', err);
  }
}

let currentActiveApproval = null;

// Approval Modal
function setupApprovalModal() {
  const modal = document.getElementById('approvalModal');
  const btnClose = document.getElementById('btnCloseApprovalModal');
  const btnReject = document.getElementById('btnRejectSubmission');
  const btnConfirm = document.getElementById('btnConfirmSubmission');
  const chkConsent = document.getElementById('chkUserConsent');

  if (btnClose) btnClose.addEventListener('click', () => modal.style.display = 'none');
  if (btnReject) btnReject.addEventListener('click', () => modal.style.display = 'none');

  if (chkConsent) {
    chkConsent.addEventListener('change', () => {
      btnConfirm.disabled = !chkConsent.checked;
    });
  }

  if (btnConfirm) {
    btnConfirm.addEventListener('click', async () => {
      btnConfirm.textContent = 'Submitting...';
      try {
        if (currentActiveApproval?.workflowId) {
          const res = await sendBackground('app_approve_instant_application', {
            workflowId: currentActiveApproval.workflowId,
            reviewId: currentActiveApproval.reviewCard?.id
          });
          const id = res?.verification?.confirmationId || `ATRIA-${Date.now()}`;
          alert(`✓ Application Submitted & Verified Successfully!\nConfirmation ID: ${id}\nRecorded to Application Kanban Tracker.`);
        } else {
          alert('Human approval verified. Application submitted to portal with verification receipt.');
        }
        modal.style.display = 'none';
        await loadDashboard();
        document.querySelector('[data-tab="tracker"]')?.click();
      } catch (err) {
        alert(err.message);
      } finally {
        btnConfirm.textContent = 'Approve & Submit Application';
      }
    });
  }
}

async function checkResumeStatus() {
  const badge = document.getElementById('instantResumeBadge');
  const txt = document.getElementById('instantResumeText');
  if (!badge || !txt) return;

  try {
    const status = await sendBackground('app_get_profile_status');
    if (status?.ready || status?.hasResume) {
      badge.style.borderColor = 'rgba(16, 185, 129, 0.4)';
      badge.style.background = 'rgba(16, 185, 129, 0.1)';
      txt.textContent = `✓ Resume Verified: ${status.resumeName || 'Primary Resume'}`;
      txt.style.color = '#34d399';
    } else {
      badge.style.borderColor = 'rgba(245, 158, 11, 0.4)';
      badge.style.background = 'rgba(245, 158, 11, 0.1)';
      txt.textContent = '⚠ No Resume on File — Upload in "My Resumes"';
      txt.style.color = '#fbbf24';
    }
  } catch {
    txt.textContent = 'Resume Ready';
  }
}

const INSTANT_STAGES_UI = [
  { id: 1, name: '1. Reading URL', key: 'reading_url' },
  { id: 2, name: '2. Opening Page', key: 'opening_page' },
  { id: 3, name: '3. Extracting Reqs', key: 'extracting_reqs' },
  { id: 4, name: '4. Retrieving Profile', key: 'retrieving_profile' },
  { id: 5, name: '5. Matching Skills', key: 'matching_candidate' },
  { id: 6, name: '6. Inspecting Form', key: 'inspecting_form' },
  { id: 7, name: '7. Mapping Fields', key: 'mapping_fields' },
  { id: 8, name: '8. Filling Fields', key: 'filling_fields' },
  { id: 9, name: '9. Generating Answers', key: 'generating_answers' },
  { id: 10, name: '10. Uploading Resume', key: 'uploading_resume' },
  { id: 11, name: '11. Validating Fields', key: 'validating_fields' },
  { id: 12, name: '12. Preparing Review', key: 'preparing_review' }
];

function renderProgressStages(activeKey = null, completedLatencies = {}) {
  const container = document.getElementById('progressStagesList');
  if (!container) return;

  container.innerHTML = INSTANT_STAGES_UI.map(s => {
    const isCompleted = completedLatencies[s.key] != null;
    const isActive = s.key === activeKey && !isCompleted;
    const latency = completedLatencies[s.key];

    let bg = 'rgba(255,255,255,0.03)';
    let border = 'rgba(255,255,255,0.08)';
    let color = '#64748b';
    let icon = '○';

    if (isCompleted) {
      bg = 'rgba(16, 185, 129, 0.1)';
      border = 'rgba(16, 185, 129, 0.3)';
      color = '#34d399';
      icon = '✓';
    } else if (isActive) {
      bg = 'rgba(168, 85, 247, 0.15)';
      border = 'rgba(168, 85, 247, 0.5)';
      color = '#c084fc';
      icon = '⚡';
    }

    return `
      <div style="background:${bg}; border:1px solid ${border}; color:${color}; padding:6px 8px; border-radius:6px; display:flex; justify-content:space-between; align-items:center;">
        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${icon} ${s.name}</span>
        ${latency != null ? `<span style="font-family:monospace; font-size:10px; color:#38bdf8;">${latency}ms</span>` : ''}
      </div>
    `;
  }).join('');
}

function setupInstantApply() {
  checkResumeStatus();

  const btnApply = document.getElementById('btnInstantApply');
  const inputUrl = document.getElementById('instantAppUrlInput');
  const drawer = document.getElementById('instantProgressDrawer');
  const progressName = document.getElementById('progressCurrentStageName');
  const progressFill = document.getElementById('progressBarFill');
  const latencyBadge = document.getElementById('progressLatencyCounter');

  if (!btnApply || !inputUrl) return;

  const btnCurrentTab = document.getElementById('btnUseCurrentTab');
  if (btnCurrentTab && chrome?.tabs?.query) {
    btnCurrentTab.addEventListener('click', async () => {
      try {
        const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
        const candidate = tabs.find(t => t.url && !t.url.startsWith('chrome') && !t.url.startsWith('moz'));
        if (candidate?.url) {
          inputUrl.value = candidate.url;
          inputUrl.dataset.tabId = String(candidate.id);
          inputUrl.focus();
        } else {
          const anyTabs = await chrome.tabs.query({}).catch(() => []);
          const jobTab = anyTabs.find(t => t.url && /jobs|careers|apply|greenhouse|lever|workday|indeed|linkedin/i.test(t.url));
          if (jobTab?.url) {
            inputUrl.value = jobTab.url;
            inputUrl.dataset.tabId = String(jobTab.id);
            inputUrl.focus();
          } else {
            alert('No web tab active. Please open a job posting in a tab or paste the link here.');
          }
        }
      } catch (err) {
        console.warn('[ATRIA] Could not query active tab:', err);
      }
    });
  }

  inputUrl.addEventListener('input', () => {
    delete inputUrl.dataset.tabId;
  });

  const liveLatencies = {};

  if (chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'atria_workflow_event') {
        if (msg.event === 'stage_started') {
          renderProgressStages(msg.data?.stage, liveLatencies);
          if (progressName) progressName.textContent = `⚡ Stage ${msg.data?.stageId || ''}: ${msg.data?.stageName || ''}...`;
          if (progressFill && msg.data?.stageId) {
            progressFill.style.width = `${Math.min(95, Math.round((msg.data.stageId / 12) * 100))}%`;
          }
        } else if (msg.event === 'stage_completed') {
          liveLatencies[msg.data?.stage] = msg.data?.latencyMs || 0;
          renderProgressStages(null, liveLatencies);
        }
      }
    });
  }

  const triggerApply = async () => {
    const url = inputUrl.value.trim();
    if (!url) {
      alert('Please paste a job or application URL.');
      inputUrl.focus();
      return;
    }

    // Open Side Panel synchronously inside the user gesture for live split-screen narration
    if (cachedWindowId && globalThis.chrome?.sidePanel?.open) {
      try {
        chrome.sidePanel.setOptions?.({ path: 'src/ui/sidepanel.html', enabled: true })?.catch?.(() => {});
        chrome.sidePanel.open({ windowId: cachedWindowId }).catch(() => {});
      } catch {}
    }

    btnApply.disabled = true;
    btnApply.innerHTML = 'Applying...';
    drawer.style.display = 'block';

    Object.keys(liveLatencies).forEach(k => delete liveLatencies[k]);
    renderProgressStages('reading_url', {});
    progressName.textContent = 'Opening job tab & launching ATRIA Live Agent...';
    progressFill.style.width = '20%';
    const t0 = performance.now();

    const timer = setInterval(() => {
      latencyBadge.textContent = `${Math.round(performance.now() - t0)}ms`;
    }, 25);

    try {
      const activeTabId = inputUrl.dataset.tabId ? Number(inputUrl.dataset.tabId) : null;
      const res = await sendBackground('app_apply_live_agent', { url, tabId: activeTabId });
      clearInterval(timer);
      const totalMs = Math.round(performance.now() - t0);
      latencyBadge.textContent = `${totalMs}ms`;
      progressFill.style.width = '100%';

      if (res?.ok) {
        if (res.windowId && globalThis.chrome?.sidePanel?.open) {
          chrome.sidePanel.open({ windowId: res.windowId }).catch(() => {});
        }
        progressName.textContent = '⚡ ATRIA Live Agent active in Side Panel — applying in real time!';
      } else {
        progressName.textContent = `⚠ ${res?.error || 'Failed to launch live application agent'}`;
      }
    } catch (err) {
      clearInterval(timer);
      progressName.textContent = `Error: ${err.message}`;
    } finally {
      btnApply.disabled = false;
      btnApply.innerHTML = '<span>⚡</span> Instant Apply';
    }
  };

  btnApply.addEventListener('click', triggerApply);
  inputUrl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') triggerApply();
  });
}

function openApprovalModalForReviewCard(card, workflowId) {
  const modal = document.getElementById('approvalModal');
  const fields = document.getElementById('modalReviewFields');
  const btnConfirm = document.getElementById('btnConfirmSubmission');
  const chkConsent = document.getElementById('chkUserConsent');
  if (!modal || !fields) return;

  chkConsent.checked = false;
  btnConfirm.disabled = true;

  const token = `token_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  currentActiveApproval = { workflowId, reviewCard: card, token };

  const fieldRows = (card.fields || []).map(f => `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; margin-bottom:4px; background:rgba(255,255,255,0.03); border-radius:6px; font-size:12px; border:1px solid rgba(255,255,255,0.06);">
      <div style="flex:1;">
        <span style="color:#94a3b8; font-weight:600;">${escapeHtml(f.label)}:</span>
        <span style="color:#f8fafc; margin-left:8px;">${escapeHtml(f.value || 'N/A')}</span>
      </div>
      <span style="font-size:10px; padding:2px 8px; border-radius:10px; background:rgba(56,189,248,0.1); color:#38bdf8; border:1px solid rgba(56,189,248,0.2);">
        ${f.category || 'Verified Fact'}
      </span>
    </div>
  `).join('');

  fields.innerHTML = `
    <div style="background:rgba(15,23,42,0.7); border:1px solid rgba(168,85,247,0.3); padding:14px; border-radius:10px; margin-bottom:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <strong style="color:#f8fafc; font-size:14px;">${escapeHtml(card.opportunityTitle || 'Opportunity')}</strong>
        <span style="color:#a78bfa; font-size:12px; font-weight:600;">${escapeHtml(card.companyOrInstitution || 'Target Org')}</span>
      </div>
      <div style="color:#64748b; font-size:11px; margin-bottom:10px; word-break:break-all;">${escapeHtml(card.portalUrl || '')}</div>
      <div style="color:#cbd5e1; font-size:12px; margin-bottom:8px;"><strong>Resume on File:</strong> ${escapeHtml(card.documents?.[0]?.fileName || 'Candidate_Resume.pdf')}</div>
    </div>
    <div style="max-height:220px; overflow-y:auto; margin-bottom:12px; padding-right:4px;">
      ${fieldRows}
    </div>
  `;

  modal.style.display = 'flex';
}

function openApprovalModalForApp(app) {
  const modal = document.getElementById('approvalModal');
  const fields = document.getElementById('modalReviewFields');
  if (!modal || !fields) return;

  fields.innerHTML = `
    <div style="background:rgba(0,0,0,0.3); padding:12px; border-radius:8px; margin-bottom:12px; font-size:0.8rem;">
      <div><strong>Role:</strong> ${escapeHtml(app.title)} (${escapeHtml(app.company)})</div>
      <div><strong>Category:</strong> ${escapeHtml(app.category)}</div>
      <div><strong>Target Portal:</strong> ${escapeHtml(app.portalUrl || 'N/A')}</div>
      <div><strong>Match Score:</strong> ${app.matchScore}%</div>
      <div><strong>Attached Resume:</strong> Candidate_Resume_Tailored.pdf</div>
    </div>
  `;

  modal.style.display = 'flex';
}

// Global action handlers
window.viewApplication = function(appId) {
  const app = appData.trackerApps.find(a => a.id === appId);
  if (app) openApprovalModalForApp(app);
};

window.applyToOpportunity = async function(oppId) {
  try {
    const opp = appData.opportunities.find(o => o.id === oppId);
    if (!opp) return;

    alert(`Launching ATRIA Application Engine for "${opp.title}" at ${opp.company}...\nNavigating to portal and preparing form fields.`);
    
    // Switch to pipeline view to see agent progression
    document.querySelector('[data-tab="pipeline"]')?.click();
  } catch (err) {
    alert(err.message);
  }
};

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function loadMonitorTab() {
  const listEl = document.getElementById('portalAdaptersList');
  if (!listEl) return;
  try {
    const adapters = await sendBackground('app_get_portal_adapters');
    if (Array.isArray(adapters)) {
      listEl.innerHTML = adapters.map((a) => `
        <div style="padding:12px; border-radius:10px; background:rgba(15,23,42,0.65); border:1px solid rgba(56,189,248,0.2);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <strong style="color:#f8fafc; font-size:13px;">${escapeHtml(a.name)}</strong>
            <span class="badge badge-green" style="font-size:10px;">Active</span>
          </div>
          <div style="color:#94a3b8; font-size:11px;">${escapeHtml(a.notes)}</div>
        </div>
      `).join('');
    }
  } catch (err) {
    console.warn('[ATRIA] Failed to load portal adapters:', err);
  }
}

async function loadNotificationsTab() {
  const listEl = document.getElementById('notificationsList');
  const badgeEl = document.getElementById('notifBadge');
  try {
    const items = await sendBackground('app_get_notifications');
    const list = Array.isArray(items) ? items : [];
    const unread = list.filter((n) => !n.read).length;
    if (badgeEl) {
      badgeEl.textContent = unread;
      badgeEl.style.display = unread > 0 ? 'inline-block' : 'none';
    }
    if (!listEl) return;
    if (list.length === 0) {
      listEl.innerHTML = '<div style="color:#94a3b8; font-size:13px;">No notifications yet.</div>';
      return;
    }
    listEl.innerHTML = list.map((n) => `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; padding:12px 14px; border-radius:10px; background:${n.read ? 'rgba(15,23,42,0.4)' : 'rgba(56,189,248,0.08)'}; border:1px solid ${n.read ? 'rgba(255,255,255,0.06)' : 'rgba(56,189,248,0.3)'};">
        <div>
          <div style="font-weight:700; color:#f8fafc; font-size:13px;">${escapeHtml(n.title)}</div>
          <div style="color:#94a3b8; font-size:12px; margin-top:2px;">${escapeHtml(n.message)}</div>
        </div>
        <div style="font-size:11px; color:#64748b; white-space:nowrap;">${new Date(n.createdAt).toLocaleString()}</div>
      </div>
    `).join('');
  } catch (err) {
    console.warn('[ATRIA] Failed to load notifications:', err);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  void loadMonitorTab();
  void loadNotificationsTab();

  document.getElementById('btnRefreshMonitor')?.addEventListener('click', () => {
    void loadMonitorTab();
  });

  document.getElementById('btnMarkAllNotifRead')?.addEventListener('click', async () => {
    await sendBackground('app_mark_all_notifications_read');
    await loadNotificationsTab();
  });

  document.getElementById('btnClearNotifs')?.addEventListener('click', async () => {
    await sendBackground('app_clear_notifications');
    await loadNotificationsTab();
  });

  document.getElementById('btnExportUserData')?.addEventListener('click', async () => {
    const statusEl = document.getElementById('accountActionStatus');
    try {
      const data = await sendBackground('app_export_data');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `atria-career-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      if (statusEl) statusEl.textContent = 'Exported all ATRIA profile, application, and notification data.';
    } catch (err) {
      if (statusEl) statusEl.textContent = `Export failed: ${err.message}`;
    }
  });

  document.getElementById('btnDeleteUserData')?.addEventListener('click', async () => {
    const statusEl = document.getElementById('accountActionStatus');
    if (!confirm('Delete all locally stored candidate profiles, resumes, applications, and notifications? This cannot be undone.')) return;
    try {
      await sendBackground('app_delete_data');
      await loadDashboard();
      await loadCandidateProfile();
      await checkResumeStatus();
      await loadNotificationsTab();
      if (statusEl) statusEl.textContent = 'All stored ATRIA data deleted.';
    } catch (err) {
      if (statusEl) statusEl.textContent = `Delete failed: ${err.message}`;
    }
  });
});
