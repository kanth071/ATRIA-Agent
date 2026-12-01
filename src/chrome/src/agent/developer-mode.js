/**
 * Pure, browser-neutral Developer Mode helpers: GitHub repository parsing,
 * stack/dependency/setup analysis from manifest files, and error/architecture
 * guidance. Keep byte-identical across Chrome and Firefox.
 */

export function parseGithubRepoUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'github.com') return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  const reservedOwners = new Set(['settings', 'marketplace', 'explore', 'topics', 'trending', 'collections', 'events', 'sponsors', 'login', 'signup', 'features', 'pricing', 'enterprise', 'orgs', 'search']);
  if (!owner || !repo || reservedOwners.has(owner.toLowerCase())) return null;

  let kind = 'root';
  let ref = '';
  let subpath = '';
  if (parts[2] === 'tree' || parts[2] === 'blob') {
    kind = parts[2];
    ref = parts[3] || '';
    subpath = parts.slice(4).join('/');
  } else if (parts[2]) {
    kind = parts[2];
    subpath = parts.slice(3).join('/');
  }

  return {
    owner,
    repo,
    kind,
    ref,
    subpath,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
    apiBaseUrl: `https://api.github.com/repos/${owner}/${repo}`,
  };
}

/**
 * Inspect common manifest contents (package.json, pyproject.toml, requirements.txt,
 * Cargo.toml, go.mod, manifest.json) to summarize languages, frameworks,
 * dependencies, setup scripts, and potential risks.
 */
export function detectStackFromManifests(files = {}) {
  const languages = new Set();
  const frameworks = new Set();
  const dependencies = [];
  const devDependencies = [];
  const scripts = [];
  const setupCommands = [];
  const potentialIssues = [];

  if (typeof files['package.json'] === 'string') {
    languages.add('JavaScript / Node.js');
    try {
      const pkg = JSON.parse(files['package.json']);
      const deps = Object.entries(pkg.dependencies || {});
      const devDeps = Object.entries(pkg.devDependencies || {});
      for (const [k, v] of deps.slice(0, 40)) dependencies.push(`${k}@${v}`);
      for (const [k, v] of devDeps.slice(0, 30)) devDependencies.push(`${k}@${v}`);

      const allNames = new Set([...deps.map(([k]) => k), ...devDeps.map(([k]) => k)]);
      if (allNames.has('typescript')) languages.add('TypeScript');
      if (allNames.has('react')) frameworks.add('React');
      if (allNames.has('next')) frameworks.add('Next.js');
      if (allNames.has('vue')) frameworks.add('Vue');
      if (allNames.has('svelte')) frameworks.add('Svelte');
      if (allNames.has('express')) frameworks.add('Express');
      if (allNames.has('fastify')) frameworks.add('Fastify');
      if (allNames.has('vite')) frameworks.add('Vite');
      if (allNames.has('esbuild')) frameworks.add('esbuild');
      if (allNames.has('playwright')) frameworks.add('Playwright');

      const pkgScripts = pkg.scripts && typeof pkg.scripts === 'object' ? Object.entries(pkg.scripts) : [];
      for (const [name, cmd] of pkgScripts.slice(0, 25)) {
        scripts.push({ name, command: String(cmd).slice(0, 200) });
      }
      setupCommands.push('npm install');
      if (pkg.scripts?.build) setupCommands.push('npm run build');
      if (pkg.scripts?.test) setupCommands.push('npm test');
      if (pkg.scripts?.dev) setupCommands.push('npm run dev');
      if (!pkg.license) potentialIssues.push('No license field specified in package.json.');
    } catch {
      potentialIssues.push('package.json could not be parsed as valid JSON.');
    }
  }

  if (typeof files['pyproject.toml'] === 'string' || typeof files['requirements.txt'] === 'string') {
    languages.add('Python');
    const pyText = `${files['pyproject.toml'] || ''}\n${files['requirements.txt'] || ''}`;
    if (/fastapi/i.test(pyText)) frameworks.add('FastAPI');
    if (/django/i.test(pyText)) frameworks.add('Django');
    if (/flask/i.test(pyText)) frameworks.add('Flask');
    if (/torch|pytorch/i.test(pyText)) frameworks.add('PyTorch');
    if (/transformers/i.test(pyText)) frameworks.add('Hugging Face Transformers');
    if (files['requirements.txt']) setupCommands.push('pip install -r requirements.txt');
    if (files['pyproject.toml']) setupCommands.push('pip install -e .');
  }

  if (typeof files['Cargo.toml'] === 'string') {
    languages.add('Rust');
    setupCommands.push('cargo build', 'cargo test');
  }

  if (typeof files['go.mod'] === 'string') {
    languages.add('Go');
    setupCommands.push('go build ./...', 'go test ./...');
  }

  if (typeof files['manifest.json'] === 'string') {
    try {
      const mf = JSON.parse(files['manifest.json']);
      if (mf.manifest_version === 3) frameworks.add('Chrome Extension MV3');
      else if (mf.manifest_version === 2) frameworks.add('WebExtension MV2');
    } catch {}
  }

  return {
    languages: [...languages],
    frameworks: [...frameworks],
    dependencies,
    devDependencies,
    scripts,
    setupCommands: [...new Set(setupCommands)],
    potentialIssues,
  };
}

export const DEVELOPER_WORKFLOW_APPENDIX = `
DEVELOPER MODE WORKFLOWS:
- Clearly distinguish READING code/docs from EXECUTING code or mutating repositories. Never run destructive commands, push/commit changes, modify repository settings, or publish releases without explicit user authorization.
- For GitHub repositories: use \`inspect_github_repo\` (or read the active repo tab via \`get_accessibility_tree\` / \`read_document_outline\`) to inspect README, directory layout, languages/frameworks, dependencies, setup commands, and architecture before explaining or diagnosing issues.
- For debugging & errors: inspect console/network diagnostics (\`read_console\`, \`inspect_network_requests\` in Dev mode), compare official documentation across candidate fixes, and cite exact files, symbols, and error messages observed.`;
