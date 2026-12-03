export interface ParsedGithubRepo {
  owner: string;
  repo: string;
  urlBranch?: string;
  initialPath?: string;
}

export interface GithubTreeEntry {
  path: string;
  type: 'blob' | 'tree';
  size?: number;
  sha: string;
}

export interface GithubTreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  size?: number;
  children: GithubTreeNode[];
}

export interface GithubRepoTreeResult {
  owner: string;
  repo: string;
  branch: string;
  commitSha?: string;
  truncated: boolean;
  entries: GithubTreeEntry[];
  rootNodes: GithubTreeNode[];
}

export type GithubFileContentResult =
  | { kind: 'text'; content: string; truncated: boolean; rawUrl: string }
  | { kind: 'image'; rawUrl: string }
  | { kind: 'binary'; rawUrl: string };

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|ico|bmp|avif)$/i;
const BINARY_EXT_RE =
  /\.(pdf|zip|tar|gz|tgz|7z|rar|mp4|webm|mov|avi|mp3|wav|ogg|woff2?|ttf|otf|eot|exe|dll|so|dylib|dmg|apk|jar|class|pyc|wasm|sqlite|db|bin|psd|ai|fig)$/i;

const MAX_TEXT_BYTES = 300_000;

const treeCache = new Map<string, GithubRepoTreeResult>();
const fileCache = new Map<string, GithubFileContentResult>();

export function parseGithubUrl(rawUrl?: string): ParsedGithubRepo | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const parsed = new URL(normalized);
    if (!/(^|\.)github\.com$/i.test(parsed.hostname)) return null;
    const parts = parsed.pathname
      .split('/')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length < 2) return null;

    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!owner || !repo) return null;

    let urlBranch: string | undefined;
    let initialPath: string | undefined;
    if ((parts[2] === 'tree' || parts[2] === 'blob') && parts[3]) {
      urlBranch = decodeURIComponent(parts[3]);
      if (parts.length > 4) {
        initialPath = parts.slice(4).map(decodeURIComponent).join('/');
      }
    }

    return { owner, repo, urlBranch, initialPath };
  } catch {
    return null;
  }
}

export function buildFileTree(entries: GithubTreeEntry[]): GithubTreeNode[] {
  const dirMap = new Map<string, GithubTreeNode>();
  const roots: GithubTreeNode[] = [];

  const ensureDir = (dirPath: string): GithubTreeNode => {
    const existing = dirMap.get(dirPath);
    if (existing) return existing;

    const segments = dirPath.split('/');
    const name = segments[segments.length - 1];
    const node: GithubTreeNode = {
      name,
      path: dirPath,
      type: 'dir',
      children: [],
    };
    dirMap.set(dirPath, node);

    if (segments.length === 1) {
      roots.push(node);
    } else {
      const parentPath = segments.slice(0, -1).join('/');
      const parent = ensureDir(parentPath);
      parent.children.push(node);
    }
    return node;
  };

  for (const entry of entries) {
    if (!entry.path) continue;
    if (entry.type === 'tree') {
      ensureDir(entry.path);
    } else if (entry.type === 'blob') {
      const segments = entry.path.split('/');
      const name = segments[segments.length - 1];
      const fileNode: GithubTreeNode = {
        name,
        path: entry.path,
        type: 'file',
        size: entry.size,
        children: [],
      };
      if (segments.length === 1) {
        roots.push(fileNode);
      } else {
        const parentPath = segments.slice(0, -1).join('/');
        const parent = ensureDir(parentPath);
        parent.children.push(fileNode);
      }
    }
  }

  const sortNodes = (nodes: GithubTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    for (const node of nodes) {
      if (node.children.length > 0) sortNodes(node.children);
    }
  };

  sortNodes(roots);
  return roots;
}

function encodeGithubPath(path: string): string {
  return path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function fetchTreeForBranch(
  owner: string,
  repo: string,
  branch: string,
  signal?: AbortSignal
): Promise<{ status: number; rateLimited: boolean; data?: { sha?: string; truncated?: boolean; tree?: Array<{ path?: string; type?: string; size?: number; sha?: string }> } }> {
  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    }
  );
  const rateLimited =
    res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0';
  if (!res.ok) {
    return { status: res.status, rateLimited };
  }
  const data = (await res.json()) as {
    sha?: string;
    truncated?: boolean;
    tree?: Array<{ path?: string; type?: string; size?: number; sha?: string }>;
  };
  return { status: res.status, rateLimited: false, data };
}

export async function fetchGithubRepoTree(
  owner: string,
  repo: string,
  preferredBranch?: string,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<GithubRepoTreeResult> {
  const initialBranch = preferredBranch?.trim() || 'main';
  const initialCacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}@${initialBranch}`;
  if (!forceRefresh && treeCache.has(initialCacheKey)) {
    return treeCache.get(initialCacheKey)!;
  }

  let resolvedBranch = initialBranch;
  let treeAttempt = await fetchTreeForBranch(owner, repo, resolvedBranch, signal);

  if (treeAttempt.rateLimited) {
    throw new Error(
      'GitHub unauthenticated API rate limit reached (60 requests/hour). Wait a few minutes or open the repository directly on GitHub.'
    );
  }

  // If preferred branch wasn't found (e.g. repo uses master or custom default branch), inspect repo metadata
  if (treeAttempt.status === 404 || treeAttempt.status === 409) {
    const metaRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        signal,
      }
    );
    if (metaRes.status === 403 && metaRes.headers.get('x-ratelimit-remaining') === '0') {
      throw new Error(
        'GitHub unauthenticated API rate limit reached (60 requests/hour). Wait a few minutes or open the repository directly on GitHub.'
      );
    }
    if (metaRes.status === 404) {
      throw new Error(
        'Repository not found or private. Only public GitHub repositories can be browsed inline.'
      );
    }
    if (!metaRes.ok) {
      throw new Error(`Unable to load repository metadata (HTTP ${metaRes.status}).`);
    }
    const meta = (await metaRes.json()) as { default_branch?: string };
    const defaultBranch = meta.default_branch?.trim();
    if (!defaultBranch) {
      throw new Error('This repository appears to be empty.');
    }
    resolvedBranch = defaultBranch;
    const defaultCacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}@${resolvedBranch}`;
    if (!forceRefresh && treeCache.has(defaultCacheKey)) {
      return treeCache.get(defaultCacheKey)!;
    }
    treeAttempt = await fetchTreeForBranch(owner, repo, resolvedBranch, signal);
    if (treeAttempt.rateLimited) {
      throw new Error(
        'GitHub unauthenticated API rate limit reached (60 requests/hour). Wait a few minutes or open the repository directly on GitHub.'
      );
    }
  }

  if (treeAttempt.status === 409) {
    throw new Error('This repository has no commits or files yet.');
  }

  if (!treeAttempt.data || !Array.isArray(treeAttempt.data.tree)) {
    throw new Error(
      treeAttempt.status === 404
        ? 'Repository or branch not found (or repository is private).'
        : `Could not load repository files (HTTP ${treeAttempt.status}).`
    );
  }

  const entries: GithubTreeEntry[] = treeAttempt.data.tree
    .filter(
      (item): item is { path: string; type: 'blob' | 'tree'; size?: number; sha: string } =>
        Boolean(item.path) && (item.type === 'blob' || item.type === 'tree') && Boolean(item.sha)
    )
    .map((item) => ({
      path: item.path,
      type: item.type,
      size: item.size,
      sha: item.sha,
    }));

  const result: GithubRepoTreeResult = {
    owner,
    repo,
    branch: resolvedBranch,
    commitSha: treeAttempt.data.sha?.slice(0, 7),
    truncated: Boolean(treeAttempt.data.truncated),
    entries,
    rootNodes: buildFileTree(entries),
  };

  treeCache.set(initialCacheKey, result);
  treeCache.set(`${owner.toLowerCase()}/${repo.toLowerCase()}@${resolvedBranch}`, result);
  return result;
}

export function getGithubRawFileUrl(
  owner: string,
  repo: string,
  branch: string,
  path: string
): string {
  return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/${encodeURIComponent(branch)}/${encodeGithubPath(path)}`;
}

export function getGithubBlobUrl(
  owner: string,
  repo: string,
  branch: string,
  path: string
): string {
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/blob/${encodeURIComponent(branch)}/${encodeGithubPath(path)}`;
}

export async function fetchGithubFileContent(
  owner: string,
  repo: string,
  branch: string,
  path: string,
  signal?: AbortSignal
): Promise<GithubFileContentResult> {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}@${branch}:${path}`;
  if (fileCache.has(cacheKey)) {
    return fileCache.get(cacheKey)!;
  }

  const rawUrl = getGithubRawFileUrl(owner, repo, branch, path);

  if (IMAGE_EXT_RE.test(path)) {
    const res: GithubFileContentResult = { kind: 'image', rawUrl };
    fileCache.set(cacheKey, res);
    return res;
  }

  if (BINARY_EXT_RE.test(path)) {
    const res: GithubFileContentResult = { kind: 'binary', rawUrl };
    fileCache.set(cacheKey, res);
    return res;
  }

  let text: string | null = null;
  try {
    const rawRes = await fetch(rawUrl, { signal });
    if (rawRes.ok) {
      text = await rawRes.text();
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  // Fallback to GitHub Contents API if raw endpoint failed
  if (text === null) {
    const apiRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
        repo
      )}/contents/${encodeGithubPath(path)}?ref=${encodeURIComponent(branch)}`,
      {
        headers: { Accept: 'application/vnd.github.raw+json' },
        signal,
      }
    );
    if (!apiRes.ok) {
      throw new Error(`Could not load file contents (HTTP ${apiRes.status}).`);
    }
    text = await apiRes.text();
  }

  // Heuristic check for binary NUL bytes
  if (text.slice(0, 1024).includes('\u0000')) {
    const binRes: GithubFileContentResult = { kind: 'binary', rawUrl };
    fileCache.set(cacheKey, binRes);
    return binRes;
  }

  const truncated = text.length > MAX_TEXT_BYTES;
  const content = truncated ? text.slice(0, MAX_TEXT_BYTES) : text;
  const result: GithubFileContentResult = {
    kind: 'text',
    content,
    truncated,
    rawUrl,
  };
  fileCache.set(cacheKey, result);
  return result;
}
