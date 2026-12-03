import React from 'react';

const KEYWORDS = new Set([
  'import',
  'export',
  'from',
  'default',
  'const',
  'let',
  'var',
  'function',
  'return',
  'if',
  'else',
  'for',
  'while',
  'switch',
  'case',
  'break',
  'continue',
  'async',
  'await',
  'try',
  'catch',
  'finally',
  'throw',
  'new',
  'class',
  'extends',
  'interface',
  'type',
  'enum',
  'public',
  'private',
  'protected',
  'readonly',
  'true',
  'false',
  'null',
  'undefined',
  'def',
  'elif',
  'in',
  'not',
  'and',
  'or',
  'SELECT',
  'FROM',
  'WHERE',
  'JOIN',
  'INSERT',
  'UPDATE',
  'DELETE',
  'CREATE',
  'TABLE',
]);

// Lightweight syntax highlighter using --ps-code-* CSS tokens
export function HighlightedCodeLine({ line }: { line: string }) {
  if (!line) return <span> </span>;
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('--')) {
    return <span style={{ color: 'var(--ps-code-gray)' }}>{line}</span>;
  }

  const tokenRegex =
    /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={keyIdx++}>{line.slice(lastIndex, match.index)}</React.Fragment>
      );
    }
    const token = match[0];
    let color: string | undefined;
    if (token.startsWith('//')) {
      color = 'var(--ps-code-gray)';
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) {
      color = 'var(--ps-code-green)';
    } else if (/^\d/.test(token)) {
      color = 'var(--ps-code-orange)';
    } else if (KEYWORDS.has(token)) {
      color = 'var(--ps-code-purple)';
    } else if (/^[A-Z]/.test(token)) {
      color = 'var(--ps-code-blue)';
    }

    nodes.push(
      color ? (
        <span key={keyIdx++} style={{ color }}>
          {token}
        </span>
      ) : (
        <React.Fragment key={keyIdx++}>{token}</React.Fragment>
      )
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(<React.Fragment key={keyIdx++}>{line.slice(lastIndex)}</React.Fragment>);
  }
  return <>{nodes}</>;
}
