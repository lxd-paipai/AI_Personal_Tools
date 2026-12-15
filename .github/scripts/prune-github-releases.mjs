#!/usr/bin/env node
/**
 * Shared GitHub Releases retention helper for AI_Personal_Tools.
 *
 * Keeps only the latest KEEP_COUNT (default: 2) published releases for a single
 * tool identified by TOOL_TAG_PREFIX (e.g. "paijie-note-v"), deleting older
 * Release objects and their binary installer assets to avoid wasting storage.
 * Lightweight git tags and commit history are preserved for traceability.
 *
 * Required env vars:
 *   GITHUB_TOKEN      - Token with contents: write
 *   GITHUB_REPOSITORY - "owner/repo"
 *   TOOL_TAG_PREFIX   - Tag prefix for the tool (e.g. "paijie-note-v")
 *
 * Optional env vars:
 *   KEEP_COUNT        - Number of newest releases to keep (default: 2)
 *   DRY_RUN           - Set to "true" to log actions without deleting
 */

export function parseSemverFromTag(tagName, prefix) {
  if (!tagName || !tagName.startsWith(prefix)) return null
  const rest = tagName.slice(prefix.length)
  const match = rest.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/)
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null
  }
}

export function compareReleasesDesc(a, b, prefix) {
  const va = parseSemverFromTag(a.tag_name, prefix)
  const vb = parseSemverFromTag(b.tag_name, prefix)

  if (va && vb) {
    if (va.major !== vb.major) return vb.major - va.major
    if (va.minor !== vb.minor) return vb.minor - va.minor
    if (va.patch !== vb.patch) return vb.patch - va.patch
    // Stable release ranks newer than prerelease of the same version
    if (va.prerelease !== vb.prerelease) {
      if (va.prerelease === null) return -1
      if (vb.prerelease === null) return 1
      return vb.prerelease.localeCompare(va.prerelease)
    }
  } else if (va && !vb) {
    return -1
  } else if (!va && vb) {
    return 1
  }

  const timeA = Date.parse(a.published_at || a.created_at || 0) || 0
  const timeB = Date.parse(b.published_at || b.created_at || 0) || 0
  return timeB - timeA
}

export function selectReleasesToPrune(releases, prefix, keepCount = 2) {
  const matching = releases
    .filter((rel) => !rel.draft && typeof rel.tag_name === 'string' && rel.tag_name.startsWith(prefix))
    .sort((a, b) => compareReleasesDesc(a, b, prefix))

  return {
    kept: matching.slice(0, keepCount),
    toDelete: matching.slice(keepCount)
  }
}

async function listAllReleases(repo, token) {
  const all = []
  let page = 1
  while (true) {
    const url = `https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'AI_Personal_Tools-Release-Pruner'
      }
    })
    if (!res.ok) {
      const body = await res.text()
      throw new Error(`Failed to list releases (HTTP ${res.status}): ${body}`)
    }
    const batch = await res.json()
    if (!Array.isArray(batch) || batch.length === 0) break
    all.push(...batch)
    if (batch.length < 100) break
    page += 1
  }
  return all
}

async function deleteRelease(repo, releaseId, token) {
  const url = `https://api.github.com/repos/${repo}/releases/${releaseId}`
  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'AI_Personal_Tools-Release-Pruner'
    }
  })
  if (!res.ok && res.status !== 404) {
    const body = await res.text()
    throw new Error(`Failed to delete release #${releaseId} (HTTP ${res.status}): ${body}`)
  }
}

function runSelfTest() {
  const sample = [
    { id: 1, tag_name: 'paijie-note-v0.1.0', draft: false, created_at: '2026-12-15T01:00:00Z' },
    { id: 2, tag_name: 'paijie-note-v0.2.1', draft: false, created_at: '2026-12-15T02:00:00Z' },
    { id: 3, tag_name: 'paijie-note-v0.10.0', draft: false, created_at: '2026-12-15T03:00:00Z' },
    { id: 4, tag_name: 'paijie-note-v0.2.0', draft: false, created_at: '2026-12-15T01:30:00Z' },
    { id: 5, tag_name: 'other-tool-v0.1.0', draft: false, created_at: '2026-12-15T00:00:00Z' },
    { id: 6, tag_name: 'paijie-note-v0.99.0', draft: true, created_at: '2026-12-15T04:00:00Z' }
  ]
  const { kept, toDelete } = selectReleasesToPrune(sample, 'paijie-note-v', 2)
  const keptTags = kept.map((r) => r.tag_name)
  const deleteTags = toDelete.map((r) => r.tag_name)

  if (
    keptTags.join(',') !== 'paijie-note-v0.10.0,paijie-note-v0.2.1' ||
    deleteTags.join(',') !== 'paijie-note-v0.2.0,paijie-note-v0.1.0'
  ) {
    throw new Error(`Self-test failed: kept=${keptTags.join(',')} delete=${deleteTags.join(',')}`)
  }
  console.log('Self-test passed:', { keptTags, deleteTags })
}

async function main() {
  if (process.argv.includes('--self-test')) {
    runSelfTest()
    return
  }

  const token = process.env.GITHUB_TOKEN
  const repo = process.env.GITHUB_REPOSITORY
  const prefix = process.env.TOOL_TAG_PREFIX
  const keepCount = Math.max(1, Number.parseInt(process.env.KEEP_COUNT || '2', 10) || 2)
  const dryRun = process.env.DRY_RUN === 'true'

  if (!token || !repo || !prefix) {
    console.error('Missing required env vars: GITHUB_TOKEN, GITHUB_REPOSITORY, TOOL_TAG_PREFIX')
    process.exit(1)
  }

  const allReleases = await listAllReleases(repo, token)
  const { kept, toDelete } = selectReleasesToPrune(allReleases, prefix, keepCount)

  console.log(
    `[prune-releases] Prefix="${prefix}" Keep=${keepCount} | Keeping: [${kept
      .map((r) => r.tag_name)
      .join(', ')}]`
  )

  if (toDelete.length === 0) {
    console.log('[prune-releases] Nothing to prune.')
    return
  }

  for (const rel of toDelete) {
    if (dryRun) {
      console.log(`[prune-releases][dry-run] Would delete release ${rel.tag_name} (id=${rel.id})`)
    } else {
      console.log(`[prune-releases] Deleting old release ${rel.tag_name} (id=${rel.id})...`)
      await deleteRelease(repo, rel.id, token)
    }
  }

  console.log(`[prune-releases] Done. Pruned ${toDelete.length} old release(s).`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
