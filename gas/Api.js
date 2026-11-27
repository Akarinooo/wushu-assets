function doPost(e) {
  return ContentService.createTextOutput(JSON.stringify({ ok: false, reason: 'not implemented' })).setMimeType(ContentService.MimeType.JSON);
}
