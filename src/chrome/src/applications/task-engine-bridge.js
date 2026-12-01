/**
 * ATRIA APPLICATION ENGINE: TASK ENGINE INTEGRATION BRIDGE
 * Bridges Application Engine intelligence to ATRIA's existing General Task Engine.
 * 
 * STRICT CONSTRAINT:
 * Reuses the existing ATRIA Agent (src/agent/agent.js) as the sole browser execution layer.
 * Zero duplicate DOM inspection, clicking, typing, navigation, tab control, or screenshots.
 */

export class TaskEngineBridge {
  constructor(options = {}) {
    this.runtime = options.runtime || globalThis.chrome?.runtime;
    this.activeRuns = new Map(); // workflowId -> executionState
  }

  /**
   * Execute an application automation stage using ATRIA's existing browser task engine.
   * @param {object} taskSpec Structured Application Task specification
   * @param {function} onUpdate Progress listener for real-time dashboard updates
   * @returns {Promise<object>} Execution outcome
   */
  async executeApplicationTask(taskSpec, onUpdate = () => {}) {
    const {
      workflowId,
      stage,
      targetUrl,
      tabId,
      candidateProfile,
      fieldMappings = [],
      approvedDocuments = [],
      submissionAllowed = false
    } = taskSpec;

    // Compile natural-language instruction and execution constraints for ATRIA's general agent
    const prompt = this._compileAgentPrompt(stage, targetUrl, candidateProfile, fieldMappings, submissionAllowed);

    onUpdate('stage_started', {
      workflowId,
      stage,
      targetUrl,
      timestamp: new Date().toISOString()
    });

    try {
      // Dispatch task directly via ATRIA's existing background execution interface
      const runResponse = await this._sendToAgent(tabId, prompt, (type, data) => {
        // Forward real-time task events to application workflow manager
        onUpdate('agent_event', { type, data, workflowId, stage });
      }, {
        mode: 'act', // Use existing 'act' mode for browser interaction
        independentRun: true,
        sourceGrounding: targetUrl
      });

      onUpdate('stage_completed', {
        workflowId,
        stage,
        result: runResponse,
        timestamp: new Date().toISOString()
      });

      return {
        ok: true,
        workflowId,
        stage,
        result: runResponse
      };
    } catch (error) {
      onUpdate('stage_failed', {
        workflowId,
        stage,
        error: error.message,
        timestamp: new Date().toISOString()
      });

      return {
        ok: false,
        workflowId,
        stage,
        error: error.message
      };
    }
  }

  /**
   * Send a task instruction to ATRIA's background agent.
   */
  async _sendToAgent(tabId, text, onUpdate, runOptions = {}) {
    return new Promise((resolve, reject) => {
      if (!this.runtime?.sendMessage) {
        // Offline / testing fallback
        resolve({ summary: 'Executed task via mock runtime.', status: 'success' });
        return;
      }

      const requestId = `app_task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      this.runtime.sendMessage({
        target: 'background',
        action: 'chat',
        tabId,
        text,
        requestId,
        mode: runOptions.mode || 'act',
        ...runOptions
      }, (response) => {
        if (chrome.runtime?.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response && response.error) {
          reject(new Error(response.error));
        } else {
          resolve(response || { ok: true });
        }
      });
    });
  }

  /**
   * Compiles domain-specific application instructions for ATRIA's general agent.
   */
  _compileAgentPrompt(stage, targetUrl, candidate, fieldMappings, submissionAllowed) {
    if (stage === 'NAVIGATING_AND_INSPECTING') {
      return `Navigate to ${targetUrl} if not already there. Inspect the application form, examine input elements, radio groups, dropdowns, and file upload fields, and list all visible fields. Do not click submit.`;
    }

    if (stage === 'FILLING_FORM') {
      const fieldDirectives = fieldMappings
        .filter(m => m.proposedValue && !m.requiresReview)
        .map(m => `- Fill field "${m.label}" (element id/name "${m.elementId}") with "${m.proposedValue}"`)
        .join('\n');

      return `Fill the online application form on this page with the following verified candidate information:\n${fieldDirectives}\n\nDo not click any final submit button or accept legal terms without explicit user confirmation. Once the fields are filled, report the status so the user can review.`;
    }

    if (stage === 'SUBMITTING') {
      if (!submissionAllowed) {
        throw new Error('SECURITY HALT: Submission action triggered without explicit user approval.');
      }
      return `The user has explicitly approved this application. Locate and click the final application Submit button. Once submitted, observe the resulting page, capture any confirmation message or reference number, and report the outcome.`;
    }

    return `Inspect the page at ${targetUrl} and prepare the application state.`;
  }
}
