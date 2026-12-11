// Mounts the story walk into the full-screen stage of index.html. cafe.js never throws out of here:
// a failure inside it (data, WebGL, three.js CDN) already falls back to the still image with the story lines as steps.
// The loading card is in index.html's own markup (up from the first paint); cafe.js takes it away when the first frame is drawn.
const root = document.getElementById('cafe-root');
const loadCard = document.getElementById('story-load');
if (root) {
  import('./cafe.js')
    .then(({ mountCafe }) => mountCafe(root, { story: true, loadCard }))
    .catch((e) => {
      console.warn('café could not start:', e && e.message ? e.message : e);
      if (loadCard) loadCard.remove();
      root.textContent = 'The café could not load. Reload the page to try again.';
    });
}
