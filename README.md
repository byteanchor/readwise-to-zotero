# Readwise Reader → Zotero Citation Automation

Automatically create rich Zotero citations from any article, PDF, or video saved in Readwise Reader — triggered from your iPhone with a single tap.

## What It Does

When you share an article to Readwise Reader on your iPhone, this automation:

1. Captures the Readwise shared URL via an iPhone Shortcut
2. Fetches the Readwise shared page HTML
3. Parses structured metadata from a JSON blob embedded in the page (with fallbacks to Open Graph and meta tags)
4. Creates a fully populated Zotero citation with the correct item type

### Metadata Extracted

| Field | Source | Example |
|-------|--------|---------|
| Title | JSON blob / `<h1>` | "Even a Little Alcohol Can Harm Your Health" |
| Author | JSON blob / meta tag / byline | Smith, Dana G. (split into first/last) |
| Publication | JSON blob `site_name` | New York Times |
| Original URL | JSON blob `url` / `source_url` | `https://www.nytimes.com/2023/01/13/...` |
| Published Date | JSON blob (Unix timestamp → ISO) | 2023-01-13 |
| Access Date | Generated at runtime | 2026-02-14 |
| Abstract | JSON blob `summary` / `generated_summary` | Editorial or AI-generated summary |
| Item Type | Auto-detected from category + publisher | newspaperArticle, videoRecording, etc. |
| Readwise URL | Preserved in Zotero's Extra field | `https://readwise.io/reader/shared/...` |

### Item Type Mapping

| Readwise Category | Publisher Match | Zotero Item Type |
|-------------------|----------------|------------------|
| video | — | videoRecording |
| pdf | — | document |
| podcast | — | podcast |
| article | Known newspaper (NYT, WSJ, etc.) | newspaperArticle |
| article | Known magazine (Atlantic, Wired, etc.) | magazineArticle |
| *(any other)* | — | webpage |

## Architecture

```
┌──────────────┐     ┌─────────────────────────────────┐     ┌────────┐
│   iPhone     │     │           n8n Cloud              │     │ Zotero │
│   Shortcut   │────▶│                                  │────▶│  API   │
│              │ POST│ ┌─────────┐  ┌──────┐  ┌──────┐ │ POST│        │
│  "Share to   │     │ │Webhook  │─▶│Extract│─▶│Fetch │ │     │        │
│   Zotero"    │     │ │Receiver │  │Doc ID │  │HTML  │ │     │        │
│              │     │ └─────────┘  └──────┘  └──────┘ │     │        │
│              │     │                           │      │     │        │
│              │     │                    ┌──────▼────┐ │     │        │
│              │     │                    │  Parse    │ │     │        │
│              │     │                    │ Metadata  │ │     │        │
│              │     │                    └──────┬────┘ │     │        │
│              │     │                    ┌──────▼────┐ │     │        │
│              │     │                    │  Create   │─┼────▶│        │
│              │     │                    │  Zotero   │ │     │        │
│              │     │                    │   Item    │ │     │        │
│              │     │                    └───────────┘ │     │        │
│              │     └─────────────────────────────────┘     └────────┘
└──────────────┘
```

## Prerequisites

- **n8n Cloud** account (or self-hosted n8n instance)
- **Zotero** account with API access
- **Readwise Reader** account
- **iPhone** (for the shortcut trigger; can be adapted for other triggers)

### Zotero API Setup

1. Go to [Zotero API Settings](https://www.zotero.org/settings/keys)
2. Create a new API key with write access to your library
3. Note your **User ID** (shown on the same page)
4. API endpoint: `https://api.zotero.org/users/{YOUR_USER_ID}/items`

## n8n Workflow Setup

The workflow consists of 5 nodes. Import them in order or use the code files in this repo.

### Node 1: Webhook Receiver

- **Type:** Webhook
- **Method:** POST
- **Authentication:** None (or add your own)
- **Path:** `/readwise-to-zotero` (customize as needed)
- **Response Mode:** Last Node

The webhook receives form data with a `url` field containing the Readwise shared URL.

### Node 2: Extract Document ID

- **Type:** Code (JavaScript)
- **File:** [`node2-extract-document-id.js`](node2-extract-document-id.js)

Extracts the Readwise document ID from the shared URL and passes both the ID and URL forward.

### Node 3: Fetch Article HTML

- **Type:** HTTP Request
- **Method:** GET
- **URL:** `https://readwise.io/reader/shared/{{ $json.documentId }}`
- **Response Format:** String (full HTML)

Fetches the Readwise shared page, which contains the article content plus embedded metadata.

### Node 4: Parse Document Metadata

- **Type:** Code (JavaScript)
- **File:** [`node4-parse-metadata.js`](node4-parse-metadata.js)

The core of the automation. Parses metadata from three sources in priority order:

1. **JSON blob** (`<script id="data_for_js">`) — structured data with all fields
2. **Open Graph / meta tags** — `og:site_name`, `meta[name="author"]`, `article:published_time`
3. **HTML structure** — `<h1>` title, `.byline` author, `.originalDocumentLink` URL

Also handles:
- Author name splitting (first/last for personal names, single name for institutional)
- Item type detection based on Readwise category and publisher name
- Zotero field validation (different item types accept different fields)
- Complete Zotero API payload construction

### Node 5: Create Zotero Item

- **Type:** HTTP Request
- **Method:** POST
- **URL:** `https://api.zotero.org/users/{YOUR_USER_ID}/items`
- **Body:** Raw/Custom — `{{ $json.zoteroPayload }}`
- **Headers:**
  - `Zotero-API-Key`: your API key
  - `Content-Type`: `application/json`

## iPhone Shortcut Setup

Create a new Shortcut with these actions:

1. **Receive** input from Share Sheet (URLs)
2. **Get URLs from Input**
3. **Get Contents of URL**
   - Method: POST
   - URL: `https://your-n8n-instance.app.n8n.cloud/webhook/readwise-to-zotero`
   - Request Body: Form
   - Key: `url` | Value: (Shortcut Input)

### Usage

1. Open an article in Readwise Reader on your iPhone
2. Tap Share → "Share as Readwise link"
3. Select your "Save to Zotero" shortcut
4. The citation appears in your Zotero library within seconds

## Customization

### Adding Publishers

Edit the `knownNewspapers` and `knownMagazines` arrays in `node4-parse-metadata.js` to map additional publishers to the correct Zotero item types:

```javascript
const knownNewspapers = ['new york times', 'washington post', ...];
const knownMagazines = ['the atlantic', 'the new yorker', ...];
```

### Adding Item Types

The category-to-type mapping can be extended for additional Readwise categories:

```javascript
if (meta.category === 'video') {
  itemType = 'videoRecording';
} else if (meta.category === 'pdf') {
  itemType = 'document';
} else if (meta.category === 'podcast') {
  itemType = 'podcast';
}
// Add more mappings here
```

### Zotero Field Reference

Different item types accept different fields. If Zotero returns a 400 error like `'websiteTitle' is not a valid field for type 'newspaperArticle'`, you need to adjust which fields are included for that item type. See the [Zotero API documentation](https://www.zotero.org/support/dev/web_api/v3/write_requests) for valid fields per type.

## Known Limitations

- **Institutional authors** (e.g., "Spaulding Ridge", "Reuters") with multi-word names will be incorrectly split into first/last name. Single-word institutional names are handled correctly.
- **Duplicate detection** is not implemented — sending the same article twice creates two Zotero items.
- **PDFs uploaded directly to Readwise** won't have an original source URL; the Readwise URL is used as fallback.
- **Podcast support** is mapped but untested — the `podcast` Zotero type may have field restrictions similar to `videoRecording`.

## File Structure

```
readwise-to-zotero/
├── README.md                        # This file
├── node2-extract-document-id.js     # Node 2: URL parsing
├── node4-parse-metadata.js          # Node 4: Metadata extraction + Zotero payload
└── examples/
    └── sample-readwise-html.md      # Annotated example of Readwise page structure
```

## License

MIT — use and adapt freely. If you improve the metadata extraction or add new item type mappings, consider opening a PR.

## Credits

Built iteratively with Claude (Anthropic) using a collaborative, test-driven approach. Each regex pattern and field mapping was tested against real Readwise shared pages before being added to the workflow.
