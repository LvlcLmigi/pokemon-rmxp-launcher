'use strict'
// extract() runs inside a loaded web page, so it must not use anything outside itself.
function extract() {
  const clean = s => (s || '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const meta = p => document.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.content || ''
  // The first of these that the page has, from the surest to the vaguest.
  const post = ['.message--article .bbWrapper', 'article.message .bbWrapper', '.message-body .bbWrapper', '.bbWrapper', '.mw-parser-output', '#main-article', '.formatted_description', '[itemprop="articleBody"]', 'article', 'main']
    .map(q => (q === '.mw-parser-output' ? [...document.querySelectorAll(q)].sort((a, b) => b.innerText.length - a.innerText.length)[0] : document.querySelector(q))).find(Boolean) || document.body

  const lines = clean(post.innerText.replace(/\[(\d+|edit|[a-z])\]/g, '')).split('\n').map(l => l.trim())
  const label = l => l.replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim()
  const WANT = /^(the |our |game |main )?(story|synopsis|plot|premise|storyline|introduction|overview|summary|about( the game)?|description)( line| so far| synopsis)?$/i
  const OTHER = /^(the |our |game |main |key |new )*(features?|screenshots?|downloads?|credits?|trailer|changelog|known bugs|bugs|team|staff|media|characters?|gallery|links?|updates?|faq|region|dex|pokedex|wiki|progress|discord|other|installation|version history)( list)?$/i
  const heading = l => { const t = label(l); return t.length < 40 && (WANT.test(t) || OTHER.test(t)) }
  const sections = []
  lines.forEach((l, i) => {
    const inline = l.match(/^\W*(story|synopsis|plot|premise|overview|summary|description)\W*:\s*(.{40,})$/i)
    if (inline) sections.push([inline[1], inline[2]])
    if (!WANT.test(label(l))) return
    const body = []
    for (let j = i + 1; j < lines.length && !heading(lines[j]); j++) body.push(lines[j])
    const t = clean(body.join('\n'))
    if (t.length > 40) sections.push([label(l), t])
  })
  const rank = n => (/synopsis|premise/i.test(n) ? 4 : /story|plot/i.test(n) ? 3 : /overview|summary|description|about/i.test(n) ? 2 : 1)
  sections.sort((a, b) => rank(b[0]) - rank(a[0]))
  const paragraphs = lines.filter(l => l.length > 120 && !/https?:\/\//.test(l)).slice(0, 2).join('\n\n')
  let synopsis = sections[0]?.[1] || paragraphs || clean(meta('og:description') || meta('description'))
  if (synopsis.length > 1500) synopsis = synopsis.slice(0, 1500).replace(/\s+\S*$/, '') + '…'

  // Encyclopedias: the opening paragraphs say what the game is, without captions and notices.
  if (post.matches('.mw-parser-output')) {
    const first = [...post.querySelectorAll('p')].filter(p => !p.closest('table, figure, aside, .hatnote, .thumb')).map(p => clean(p.innerText.replace(/\[(\d+|[a-z])\]/g, ''))).filter(t => t.length > 60).slice(0, 2).join('\n\n')
    if (first) synopsis = first.slice(0, 1500)
  }
  const seen = new Set()
  const images = []
  const add = (raw, w, h) => {
    if (!raw) return
    let u
    try { u = new URL(raw, location.href) } catch { return }
    if (!/^https?:$/.test(u.protocol) || seen.has(u.href)) return
    if (/favicon|\/smilies\/|emoji|avatar|badge|shields\.io|\.ico($|\?)|\.svg($|\?)/i.test(u.href)) return
    if ((w && w < 160) || (h && h < 90)) return
    seen.add(u.href)
    images.push({ url: u.href, w: w || 0, h: h || 0 })
  }
  const pictures = post.id === 'main-article' ? '.quoteright img' : 'img'
  post.querySelectorAll(pictures).forEach(i => {
    if (i.closest('.bbCodeBlock--unfurl, .message-signature')) return
    add(i.dataset.url || i.dataset.src || i.currentSrc || i.src, i.naturalWidth, i.naturalHeight)
  })
  if (post.id !== 'main-article') add(meta('og:image'))

  const title = clean(document.querySelector('.p-title-value, h1.game_title, h1')?.innerText || meta('og:title') || document.title)
  const author = clean(document.querySelector('.p-description .username, .message-name .username, .message-name')?.innerText)
  return { url: location.href, title, author, synopsis, images: images.slice(0, 24) }
}

function extractListing() {
  const out = []
  document.querySelectorAll('.structItem-title a, .porta-article-item a, .articlePreview-title a, h1 a, h2 a, h3 a, .contentRow-title a, .message-title a').forEach(a => {
    const t = (a.innerText || '').trim()
    if (t.length > 2 && a.href.startsWith(location.origin) && !/prefix_id|\/members\//.test(a.href)) out.push({ title: t, url: a.href })
  })
  const nums = [...document.querySelectorAll('.pageNav a')].map(a => parseInt(a.innerText, 10)).filter(Number.isFinite)
  return { items: out, pages: Math.max(1, ...nums) }
}

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
  .replace(/\bv(er(sion)?)?\.? ?\d[\w.]*|\b\d+(\.\d+)+\w*/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\b(pokemon|pkmn|the|version|demo|released?|completed?|beta|alpha|game|fangame|essentials)\b/g, ' ')
  .replace(/\s+/g, ' ').trim()

// Only an unmistakable title counts. A near miss is left for the person to look up.
function match(title, items) {
  const want = norm(title)
  if (!want) return null
  const scored = items.map(i => {
    const got = norm(i.title)
    return [got === want ? 3 : want.length >= 5 && got.startsWith(want + ' ') ? 2 : 0, i]
  }).filter(s => s[0]).sort((a, b) => b[0] - a[0])
  if (!scored.length) return null
  const top = scored.filter(s => s[0] === scored[0][0])
  if (top[0][0] < 3 && new Set(top.map(s => s[1].url)).size > 1) return null
  return top[0][1]
}

module.exports = { extract, extractListing, match, norm }
