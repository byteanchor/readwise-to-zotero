// Node 4: Parse Document Metadata
// n8n Code Node (JavaScript)
//
// Extracts metadata from the Readwise shared page HTML and builds
// a complete Zotero API payload. Uses three extraction strategies
// in priority order:
//
//   1. JSON blob (<script id="data_for_js">) — most reliable
//   2. Open Graph / meta tags — good fallback
//   3. HTML structure (h1, byline, links) — last resort
//
// Input:  $input.item.json.data (HTML string from HTTP Request node)
// Output: { ...metadata fields, zoteroPayload (JSON string) }

// Get the HTML from the HTTP Request
const html = $input.item.json.data;

// --- PRIMARY: Extract from JSON blob ---
let meta = {};

const jsonBlobMatch = html.match(/<script\s+id=["']data_for_js["'][^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/i);

if (jsonBlobMatch) {
  try {
    const blob = JSON.parse(jsonBlobMatch[1]);
    const docId = blob.document_id;
    const doc = blob.documents?.[docId] || {};

    meta = {
      title: doc.title || '',
      author: doc.author || '',
      sourceUrl: doc.url || doc.source_url || '',
      siteName: doc.site_name || '',
      summary: doc.summary || '',
      generatedSummary: doc.generated_summary || '',
      category: doc.category || '',
      publishedDate: doc.published_date ? new Date(doc.published_date).toISOString().split('T')[0] : '',
      wordCount: doc.word_count || null,
      imageUrl: doc.image_url || '',
    };
  } catch (e) {
    // JSON parse failed — fall through to regex
  }
}

// --- FALLBACK: Title from <h1> ---
if (!meta.title) {
  const titleMatch = html.match(/<h1[^>]*>(.*?)<\/h1>/i);
  meta.title = titleMatch ? titleMatch[1].replace(/<[^>]*>/g, '').trim() : '';
}

// --- FALLBACK: Author from meta/byline ---
if (!meta.author) {
  const authorMeta = html.match(/<meta[^>]*name=["']author["'][^>]*content=["']([^"']+)["']/i);
  if (authorMeta) meta.author = authorMeta[1].trim();
}
if (!meta.author) {
  const authorByline = html.match(/class=["'][^"']*byline[^"']*["'][^>]*>([^<]+)</i);
  if (authorByline) meta.author = authorByline[1].trim();
}

// --- FALLBACK: Source URL from originalDocumentLink ---
if (!meta.sourceUrl) {
  const linkMatch = html.match(/<a[^>]*class=["']originalDocumentLink["'][^>]*href=["']([^"']+)["']/i);
  meta.sourceUrl = linkMatch ? linkMatch[1] : '';
}

// --- FALLBACK: Site name from og:site_name (strip Readwise suffix) ---
if (!meta.siteName) {
  const ogSite = html.match(/<meta[^>]*property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i);
  if (ogSite) {
    meta.siteName = ogSite[1].replace(/\s*\|.*readwise.*/i, '').trim();
  }
}

// --- FALLBACK: Published date from article:published_time ---
if (!meta.publishedDate) {
  const ogDate = html.match(/<meta[^>]*property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i);
  meta.publishedDate = ogDate ? ogDate[1] : '';
}

// --- FALLBACK: Summary from meta description ---
if (!meta.summary) {
  const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);
  meta.summary = descMatch ? descMatch[1] : '';
}

// --- Access date (today) ---
meta.accessDate = new Date().toISOString().split('T')[0];

// --- Readwise URL (pass through from earlier node) ---
// NOTE: Update the node name string if your Node 2 has a different name
meta.readwiseUrl = $('Extract Document ID').item.json.readwiseUrl || '';

// --- Build Zotero creators array ---
// Zotero distinguishes between personal authors (firstName/lastName)
// and institutional/single-name authors (name).
const creators = [];
const authorRaw = meta.author || '';

if (authorRaw) {
  if (authorRaw.includes(' ')) {
    const parts = authorRaw.trim().split(/\s+/);
    const lastName = parts.pop();
    const firstName = parts.join(' ');
    creators.push({ creatorType: 'author', firstName, lastName });
  } else {
    creators.push({ creatorType: 'author', name: authorRaw });
  }
}

// --- Item type mapping ---
// Maps Readwise categories and known publishers to Zotero item types.
// Add to these arrays to support additional publishers.
const knownNewspapers = [
  'new york times', 'washington post', 'wall street journal',
  'the guardian', 'los angeles times', 'chicago tribune',
  'bbc news', 'reuters', 'associated press', 'ap news', 'bloomberg'
];
const knownMagazines = [
  'the atlantic', 'the new yorker', 'wired', 'time', 'vox',
  'slate', 'the verge', 'ars technica', 'fortune', 'forbes', 'economist'
];

const siteNameLower = (meta.siteName || '').toLowerCase();

let itemType = 'webpage';

if (meta.category === 'video') {
  itemType = 'videoRecording';
} else if (meta.category === 'pdf') {
  itemType = 'document';
} else if (meta.category === 'podcast') {
  itemType = 'podcast';
} else if (knownNewspapers.some(n => siteNameLower.includes(n))) {
  itemType = 'newspaperArticle';
} else if (knownMagazines.some(n => siteNameLower.includes(n))) {
  itemType = 'magazineArticle';
}

// --- Build complete Zotero payload ---
const zoteroItem = {
  itemType,
  title: meta.title,
  creators,
  url: meta.sourceUrl || meta.readwiseUrl,
  date: meta.publishedDate,
  accessDate: meta.accessDate,
  abstractNote: meta.summary || meta.generatedSummary || '',
  extra: meta.readwiseUrl ? 'Readwise URL: ' + meta.readwiseUrl : ''
};

// Publication name goes in different fields depending on item type.
// Zotero validates fields per type — using the wrong field causes a 400 error.
if (itemType === 'newspaperArticle' || itemType === 'magazineArticle') {
  zoteroItem.publicationTitle = meta.siteName;
} else if (itemType === 'videoRecording' || itemType === 'document' || itemType === 'podcast') {
  // These types don't support websiteTitle or publicationTitle
  // Stash siteName in the extra field if present
  if (meta.siteName) {
    zoteroItem.extra = (zoteroItem.extra ? zoteroItem.extra + '\n' : '') + 'Source: ' + meta.siteName;
  }
} else {
  zoteroItem.websiteTitle = meta.siteName;
}

return { ...meta, zoteroPayload: JSON.stringify([zoteroItem]) };
