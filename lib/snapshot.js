// What a screen needs from the view, read either whole or as the change since
// a version the screen already has. The change comes from Hyperbee's diff
// stream, so an update that touched one post costs one post's reads instead
// of re-reading the whole feed, every vote list and every politician.
//
// Autobase can truncate the view when it reorders the log (an optimistic
// block undone, a late fork merged). Then the old version is gone and the
// diff throws, and the caller gets a full read instead.

export async function readPost(blog, id) {
  const post = await blog.post(id)
  return post && { ...post, voteList: await blog.votes(id) }
}

export async function fullState(blog, { limit = 100 } = {}) {
  const version = blog.view.version
  const feed = (await blog.feed({ limit })).filter(Boolean)
  const posts = []
  for (const post of feed) posts.push({ ...post, voteList: await blog.votes(post.id) })
  const politicians = []
  for (const slug of new Set(feed.map((p) => p.body.politician.slug))) politicians.push(await blog.politician(slug))
  return { full: true, version, posts, politicians }
}

// Posts and politicians whose keys changed after `since`. Votes count as a
// change to their post.
export async function changesSince(blog, since) {
  const version = blog.view.version
  if (since === version) return { full: false, version, posts: [], politicians: [] }
  const ids = new Set()
  const slugs = new Set()
  try {
    for await (const { left, right } of blog.view.createDiffStream(since)) {
      const key = (left || right).key
      if (key.startsWith('post/')) ids.add(key.slice(5))
      else if (key.startsWith('vote/')) ids.add(key.slice(5, key.indexOf('/', 5)))
      else if (key.startsWith('pol/')) slugs.add(key.slice(4))
    }
  } catch {
    return fullState(blog)
  }
  const posts = []
  for (const id of ids) {
    const post = await readPost(blog, id)
    if (post) posts.push(post)
  }
  const politicians = []
  for (const slug of slugs) politicians.push(await blog.politician(slug))
  return { full: false, version, posts, politicians }
}
