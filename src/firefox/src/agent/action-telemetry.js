/**
 * Pure, browser-neutral error classification and content-free telemetry helpers
 * for browser automation actions. Keep byte-identical across Chrome and Firefox.
 */

export const ACTION_ERROR_CODES = Object.freeze({
  CANCELLED: 'cancelled',
  PERMISSION_DENIED: 'permission_denied',
  UNSAVED_CHANGES: 'unsaved_changes',
  BLOCKED_URL: 'blocked_url',
  TIMEOUT: 'timeout',
  NAVIGATION_FAILED: 'navigation_failed',
  RATE_LIMIT: 'rate_limit',
  NETWORK_ERROR: 'network_error',
  STALE_TARGET: 'stale_target',
  NOT_FOUND: 'not_found',
  VALIDATION_ERROR: 'validation_error',
  UNVERIFIED: 'unverified',
  UNKNOWN: 'unknown',
});

/**
 * Classify a tool failure/block result into a deterministic error code,
 * retryability flag, and concise recovery hint without echoing page text.
 */
export function classifyToolError(toolName, result) {
  if (!result || typeof result !== 'object') {
    return {
      code: ACTION_ERROR_CODES.UNKNOWN,
      retryable: false,
      recoveryHint: 'Inspect the current page state before taking another action.',
    };
  }
  if (result.cancelled) {
    return {
      code: ACTION_ERROR_CODES.CANCELLED,
      retryable: false,
      recoveryHint: 'Action stopped by user or run cancellation.',
    };
  }
  if (result.denied || result.errorCode === 'permission_denied') {
    return {
      code: ACTION_ERROR_CODES.PERMISSION_DENIED,
      retryable: false,
      recoveryHint: 'User denied permission for this capability on the current site.',
    };
  }
  if (result.blockedUnsavedChanges) {
    return {
      code: ACTION_ERROR_CODES.UNSAVED_CHANGES,
      retryable: false,
      recoveryHint: 'Save or finish pending form/upload work before leaving or reloading, or pass force:true.',
    };
  }
  if (result.invalidToolArguments || result.invalidArguments || result.errorCode === 'invalid_browser_batch') {
    return {
      code: ACTION_ERROR_CODES.VALIDATION_ERROR,
      retryable: true,
      recoveryHint: 'Fix the tool arguments against the schema and retry.',
    };
  }
  if (result.navigationPending) {
    return {
      code: result.confirmationPossible === false ? ACTION_ERROR_CODES.TIMEOUT : ACTION_ERROR_CODES.NAVIGATION_FAILED,
      retryable: true,
      recoveryHint: result.confirmationPossible === false
        ? 'Wait for the page to stabilize with wait_for_stable, then re-read the page.'
        : 'Ask the user to answer any browser leave-page dialog before continuing.',
    };
  }
  if (result.navigationFailed) {
    return {
      code: ACTION_ERROR_CODES.NAVIGATION_FAILED,
      retryable: true,
      recoveryHint: 'Verify the URL and network connectivity before retrying or trying an alternate source.',
    };
  }
  if (result.stale) {
    return {
      code: ACTION_ERROR_CODES.STALE_TARGET,
      retryable: true,
      recoveryHint: 'Target ref_id or element went stale; re-read the accessibility tree before retrying.',
    };
  }
  if (result.outcomeUnknown || result.inconclusive || result.verified === false || result.verificationFailed) {
    return {
      code: ACTION_ERROR_CODES.UNVERIFIED,
      retryable: false,
      recoveryHint: 'Outcome could not be verified automatically; re-read the page before repeating the action.',
    };
  }

  const msg = String(result.error || '').toLowerCase();
  if (/rate limit|429|too many requests|quota/.test(msg)) {
    return {
      code: ACTION_ERROR_CODES.RATE_LIMIT,
      retryable: true,
      recoveryHint: 'Wait briefly and retry, or switch to another source or provider.',
    };
  }
  if (/blocked|private network|loopback|unsupported url scheme|metadata/.test(msg)) {
    return {
      code: ACTION_ERROR_CODES.BLOCKED_URL,
      retryable: false,
      recoveryHint: 'The target URL is blocked by browser or local-network security rules.',
    };
  }
  if (/timeout|timed out|deadline/.test(msg)) {
    return {
      code: ACTION_ERROR_CODES.TIMEOUT,
      retryable: true,
      recoveryHint: 'Operation timed out; wait for stability or re-read the page before retrying.',
    };
  }
  if (/not found|no matching|could not find|no element|missing/.test(msg)) {
    return {
      code: ACTION_ERROR_CODES.NOT_FOUND,
      retryable: true,
      recoveryHint: 'Element or resource was not found; scroll, wait, or re-read the tree for updated targets.',
    };
  }
  if (/network|fetch failed|err_|dns|connection/.test(msg)) {
    return {
      code: ACTION_ERROR_CODES.NETWORK_ERROR,
      retryable: true,
      recoveryHint: 'Network request failed; verify the URL or try an alternative source.',
    };
  }
  return {
    code: ACTION_ERROR_CODES.UNKNOWN,
    retryable: result.retryable === true,
    recoveryHint: `Inspect current state after ${toolName} failure before retrying.`,
  };
}

/**
 * Produce a strictly content-free structured telemetry record for UI live
 * activity panels and recovery logs. Never copies raw page text or URLs with
 * arbitrary query strings from untrusted tool output.
 */
export function summarizeToolOutcome(toolName, args, result, opts = {}) {
  const timestamp = Number.isFinite(opts.timestamp) ? opts.timestamp : Date.now();
  const durationMs = Number.isFinite(opts.durationMs) ? Math.max(0, Math.round(opts.durationMs)) : null;
  const tabId = opts.tabId ?? null;
  const step = Number.isFinite(opts.step) ? opts.step : null;

  let status = 'ok';
  let errorInfo = null;

  if (!result || typeof result !== 'object') {
    status = 'failed';
    errorInfo = classifyToolError(toolName, null);
  } else if (result.cancelled) {
    status = 'cancelled';
    errorInfo = classifyToolError(toolName, result);
  } else if (result.denied || result.blockedUnsavedChanges || result.skipped) {
    status = 'blocked';
    errorInfo = classifyToolError(toolName, result);
  } else if (result.success === false || result.error) {
    status = 'failed';
    errorInfo = classifyToolError(toolName, result);
  } else if (result.outcomeUnknown === true || result.inconclusive === true || result.verified === false) {
    status = 'unverified';
    errorInfo = classifyToolError(toolName, result);
  }

  return {
    tool: String(toolName || ''),
    status,
    errorCode: errorInfo ? errorInfo.code : null,
    retryable: errorInfo ? errorInfo.retryable : false,
    recoveryHint: errorInfo ? errorInfo.recoveryHint : null,
    verified: result?.verified === true,
    urlChanged: result?.pageUrlChanged === true,
    tabId,
    step,
    durationMs,
    timestamp,
  };
}
