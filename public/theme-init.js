try {
  var saved = localStorage.getItem('wordflow-open.color-scheme');
  if (saved === 'light' || saved === 'dark') {
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', saved);
  }
} catch (_) {
  // Ignore storage access errors in restricted privacy modes.
}
