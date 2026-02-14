// Node 2: Extract Document ID
// n8n Code Node (JavaScript)
//
// Extracts the Readwise document ID and URL from the webhook input.
// The document ID is the last segment of the Readwise shared URL path.
//
// Input:  $input.item.json.body.url (from webhook POST form data)
// Output: { documentId, readwiseUrl }

// Get the Readwise URL from form data
const readwiseUrl = $input.item.json.body.url;

console.log('Extracted URL:', readwiseUrl);

// Extract document ID (last path segment of the URL)
const documentId = readwiseUrl.split('/').pop();

return {
  documentId,
  readwiseUrl
};
