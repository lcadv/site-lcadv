export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch?: string;
}

export function getGitHubConfig(): GitHubConfig | null {
  const token = (process.env.GITHUB_TOKEN || '').trim();
  const repoFull = (process.env.GITHUB_REPO || '').trim();
  if (!token || !repoFull) return null;

  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoFull)) {
    throw new Error('GITHUB_REPO inválido. Use o formato usuario/repositorio.');
  }
  const [owner, repo] = repoFull.split('/');
  const branch = (process.env.GITHUB_BRANCH || '').trim() || undefined;
  return { token, owner, repo, branch };
}

async function githubRequest<T>(
  cfg: GitHubConfig,
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`https://api.github.com${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'LucasCavalcanteEditorialBot',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub API (${res.status}): ${errText.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export async function getGitHubDefaultBranch(cfg: GitHubConfig): Promise<string> {
  if (cfg.branch) return cfg.branch;
  const repoInfo = await githubRequest<{ default_branch?: string }>(
    cfg,
    `/repos/${cfg.owner}/${cfg.repo}`
  );
  return repoInfo.default_branch || 'main';
}

export async function getGitHubFileText(
  cfg: GitHubConfig,
  branch: string,
  filePath: string
): Promise<string | null> {
  const res = await fetch(
    `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`,
    {
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'LucasCavalcanteEditorialBot',
      },
    }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erro ao ler ${filePath} no GitHub (${res.status}): ${errText.slice(0, 160)}`);
  }
  const data = (await res.json()) as { content?: string; encoding?: string };
  if (!data.content) return null;
  return Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8');
}

export async function githubFileExists(
  cfg: GitHubConfig,
  branch: string,
  filePath: string
): Promise<boolean> {
  const res = await fetch(
    `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'LucasCavalcanteEditorialBot',
      },
    }
  );
  return res.ok;
}

export async function commitFilesToGitHub(params: {
  cfg: GitHubConfig;
  branch: string;
  message: string;
  files: Array<{ path: string; content: string }>;
}): Promise<{ commitSha: string; commitUrl: string }> {
  const { cfg, branch, message, files } = params;
  const refData = await githubRequest<{ object: { sha: string } }>(
    cfg,
    `/repos/${cfg.owner}/${cfg.repo}/git/ref/heads/${encodeURIComponent(branch)}`
  );
  const parentCommitSha = refData.object.sha;

  const commitData = await githubRequest<{ tree: { sha: string } }>(
    cfg,
    `/repos/${cfg.owner}/${cfg.repo}/git/commits/${parentCommitSha}`
  );
  const baseTreeSha = commitData.tree.sha;

  const treeRes = await githubRequest<{ sha: string }>(
    cfg,
    `/repos/${cfg.owner}/${cfg.repo}/git/trees`,
    {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: files.map((f) => ({
          path: f.path,
          mode: '100644',
          type: 'blob',
          content: f.content,
        })),
      }),
    }
  );

  const newCommit = await githubRequest<{ sha: string; html_url: string }>(
    cfg,
    `/repos/${cfg.owner}/${cfg.repo}/git/commits`,
    {
      method: 'POST',
      body: JSON.stringify({
        message,
        tree: treeRes.sha,
        parents: [parentCommitSha],
      }),
    }
  );

  await githubRequest(
    cfg,
    `/repos/${cfg.owner}/${cfg.repo}/git/refs/heads/${encodeURIComponent(branch)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        sha: newCommit.sha,
        force: false,
      }),
    }
  );

  return {
    commitSha: newCommit.sha,
    commitUrl: newCommit.html_url,
  };
}
