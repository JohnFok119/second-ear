// The café clip the site plays, named in one place (tasks/story-sound/ARCHITECTURE.md, section 4).
// CLIP -> clips/<CLIP>.json (both models' frames, words, clarity) and clips/<CLIP>.mp3 (the sound);
// SCENE -> scenes/<SCENE>.json (where every sound sits, what it is, its credits).
// Two voice styles are built from the same lines (src/secondear/scene/coffee_shop_v6.py): 'babble' and 'words'.
// Swapping the style is this one line; the node checks and the Python tests read it from here too.
export const STYLE = 'babble';
export const CLIP = `cafe_v6_${STYLE}`;
export const SCENE = `coffee_shop_v6_${STYLE}`;
