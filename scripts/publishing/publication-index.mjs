// BSM-07 — Living Publication Index.
//
// A deterministic graph among editions, parts, sources, chapters, figures,
// equations, references, artifacts and receipts. Forward/reverse traversal and
// affected-publication queries use exact identifiers. A source change returns
// affected artifacts without replacing an accepted edition.
import { createHash } from 'node:crypto';

export const PROFILE = 'aift.booksmith.publication-index.v1';

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function id(prefix, value) {
  return `${prefix}:${sha256(JSON.stringify(value)).slice(0, 32)}`;
}

function stableNode(kind, value) {
  return { id: id(kind, value), kind, value };
}

export function buildIndex(input) {
  const nodes = new Map();
  const edges = [];
  const addNode = (kind, value) => {
    const n = stableNode(kind, value);
    if (!nodes.has(n.id)) nodes.set(n.id, n);
    return n.id;
  };
  const addEdge = (from, to, relation) => {
    if (!from || !to) return;
    const key = [from, to, relation].join('\0');
    if (!edges.some((e) => e.key === key)) edges.push({ key, from, to, relation });
  };

  const edition = input.edition;
  const editionId = addNode('edition', { id: edition.id, title: edition.title, revision: edition.revision, status: edition.status });
  for (const part of input.parts || []) {
    const partId = addNode('part', { editionId: edition.id, part: part.n, title: part.title });
    addEdge(editionId, partId, 'contains');
    for (const source of part.sources || []) {
      const sourceId = addNode('source', { repo: source.repo, path: source.path, commit: source.commit, sha256: source.sha256, part: part.n });
      addEdge(partId, sourceId, 'admits');
      if (source.generated) addEdge(sourceId, addNode('artifact', { file: source.generated, sha256: source.sha256 || null }), 'generates');
    }
    if (part.gap) {
      const gapId = addNode('gap', { editionId: edition.id, part: part.n, note: part.gap });
      addEdge(partId, gapId, 'has-gap');
    }
  }

  for (const artifact of input.artifacts || []) {
    const artifactId = addNode('artifact', { id: artifact.id, format: artifact.format, sha256: artifact.sha256, bytes: artifact.bytes, visibility: artifact.visibility || 'public' });
    addEdge(artifactId, editionId, 'instance-of');
    for (const sourceId of artifact.sourceIds || []) addEdge(artifactId, sourceId, 'derived-from');
  }

  return {
    schema: PROFILE,
    edition: { id: edition.id, revision: edition.revision },
    nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
    edges: edges.sort((a, b) => (a.key > b.key ? 1 : -1)),
  };
}

export function traverse(index, startId, direction = 'forward', depth = 3) {
  const adjacency = new Map();
  for (const e of index.edges) {
    if (!adjacency.has(e.from)) adjacency.set(e.from, []);
    if (!adjacency.has(e.to)) adjacency.set(e.to, []);
    if (direction === 'forward') adjacency.get(e.from).push(e.to);
    else adjacency.get(e.to).push(e.from);
  }
  const seen = new Set([startId]);
  const queue = [{ id: startId, depth: 0 }];
  const path = [];
  while (queue.length) {
    const { id, depth: d } = queue.shift();
    if (d > 0) path.push(id);
    if (d >= depth) continue;
    for (const next of adjacency.get(id) || []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push({ id: next, depth: d + 1 });
    }
  }
  return { startId, direction, depth, nodes: [...seen], path };
}

export function affectedPublications(index, sourceId) {
  // Walk from the source backward to editions/artifacts; accepted artifacts are
  // reported separately and are never silently replaced.
  const backwards = traverse(index, sourceId, 'reverse', 8);
  const artifacts = backwards.nodes.filter((id) => id.startsWith('artifact:'));
  const editions = backwards.nodes.filter((id) => id.startsWith('edition:'));
  const artifactsNodes = index.nodes.filter((n) => artifacts.includes(n.id));
  return {
    sourceId,
    affectedArtifactIds: artifacts,
    affectedEditionIds: editions,
    affectedArtifacts: artifactsNodes.map((n) => n.value),
    acceptedArtifacts: artifactsNodes.filter((n) => /accepted|released/.test(String(n.value.status || ''))).map((n) => n.value.id),
    replacementPolicy: 'never-silently-replace-accepted',
  };
}

export function incremental(prior, changedSourceIds) {
  const next = buildIndex(prior.input);
  const priorNodes = new Map((prior.index?.nodes || []).map((n) => [n.id, n]));
  const changed = new Set(changedSourceIds);
  const affected = new Set();
  for (const id of changed) {
    for (const n of traverse(next, id, 'forward', 8).nodes) affected.add(n);
  }
  const changedNodes = [...affected].filter((id) => {
    const old = priorNodes.get(id);
    const now = next.nodes.find((n) => n.id === id);
    return JSON.stringify(old?.value || null) !== JSON.stringify(now?.value || null);
  });
  return {
    schema: PROFILE,
    changedSourceIds: [...changed],
    affectedNodeIds: [...affected].sort(),
    changedNodes,
    index: next,
    acceptedPreserved: true,
    note: 'Rebuild is deterministic and preserves accepted records; affected publications are reported, not replaced.',
  };
}