// Edges are fractions of the upright video frame, independent of the UI size.
const whole = {left:0, top:0, right:1, bottom:1};
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function normalizeCrop(box) {
  if (!box) return;
  const {left, top, right, bottom} = box;
  if (![left, top, right, bottom].every(Number.isFinite) ||
      left < 0 || top < 0 || right > 1 || bottom > 1 || left >= right || top >= bottom ||
      (left === 0 && top === 0 && right === 1 && bottom === 1)) return;
  return {left, top, right, bottom};
}

// Round shared boundaries once. Tiny selections always include at least one pixel.
export function cropPixels(crop, width, height) {
  const box = crop || whole;
  const x = Math.min(width - 1, Math.round(box.left * width));
  const y = Math.min(height - 1, Math.round(box.top * height));
  return {x, y, width:Math.max(1, Math.round(box.right * width) - x),
    height:Math.max(1, Math.round(box.bottom * height) - y)};
}

export function adjustCrop(box, handle, dx, dy) {
  let {left, top, right, bottom} = box;
  if (handle === 'move') {
    dx = clamp(dx, -left, 1-right);
    dy = clamp(dy, -top, 1-bottom);
    return {left:left+dx, top:top+dy, right:right+dx, bottom:bottom+dy};
  }
  const minW = Math.min(.04, right-left), minH = Math.min(.04, bottom-top);
  if (handle.includes('w')) left = clamp(left+dx, 0, right-minW);
  if (handle.includes('e')) right = clamp(right+dx, left+minW, 1);
  if (handle.includes('n')) top = clamp(top+dy, 0, bottom-minH);
  if (handle.includes('s')) bottom = clamp(bottom+dy, top+minH, 1);
  return {left, top, right, bottom};
}

export function createCropEditor(dialog) {
  const $ = id => dialog.querySelector('#'+id);
  const surface = $('crop-frame'), selection = $('crop-selection'), image = $('still-preview');
  const output = $('crop-result'), toggle = $('crop-toggle');
  let box = whole, drag;
  const value = () => normalizeCrop(box);
  function paint() {
    for (const [edge, fraction] of Object.entries(box)) {
      surface.style.setProperty('--'+edge, fraction*100+'%');
    }
    const cropped = !!value();
    selection.classList.toggle('whole', !cropped);
    $('crop-label').hidden = !cropped;
    if (selection.hidden || !image.complete || !image.naturalWidth) return;
    const rect = cropPixels(box, image.naturalWidth, image.naturalHeight);
    const scale = Math.min(1, 600/Math.max(rect.width, rect.height));
    output.width = Math.max(1, Math.round(rect.width*scale));
    output.height = Math.max(1, Math.round(rect.height*scale));
    output.getContext('2d').drawImage(image, rect.x, rect.y, rect.width, rect.height,
      0, 0, output.width, output.height);
  }
  function show(crop, active = !!crop) {
    drag = null;
    box = crop || whole;
    dialog.classList.toggle('cropping', active);
    selection.hidden = $('crop-transcript').hidden = $('crop-hint').hidden = !active;
    $('still-title').textContent = active ? 'Standbild zuschneiden' : 'Standbild';
    toggle.textContent = active ? 'Ganzes Bild' : 'Zuschneiden';
    paint();
  }
  toggle.onclick = () => {
    show(null, selection.hidden);
    if (!selection.hidden) $('crop-move').focus({preventScroll:true});
  };
  image.addEventListener('load', paint);
  // Drag outside the selection to draw a new rectangle, or inside to move it.
  surface.onpointerdown = event => {
    if (selection.hidden || !event.isPrimary || event.button !== 0 || !image.naturalWidth) return;
    const bounds = surface.getBoundingClientRect();
    const handle = event.target.dataset.handle ||
      (selection.contains(event.target) && value() ? 'move' : 'draw');
    drag = {bounds, handle, box, id:event.pointerId, x:event.clientX, y:event.clientY};
    surface.setPointerCapture(event.pointerId);
  };
  surface.onpointermove = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const {bounds, handle, x, y} = drag;
    const dx = (event.clientX-x)/bounds.width, dy = (event.clientY-y)/bounds.height;
    if (handle === 'draw') {
      const x0 = clamp((x-bounds.left)/bounds.width, 0, 1);
      const y0 = clamp((y-bounds.top)/bounds.height, 0, 1);
      const x1 = clamp(x0+dx, 0, 1), y1 = clamp(y0+dy, 0, 1);
      if (Math.abs(x1-x0)<.04 || Math.abs(y1-y0)<.04) return;
      box = {left:Math.min(x0,x1), top:Math.min(y0,y1), right:Math.max(x0,x1), bottom:Math.max(y0,y1)};
    } else box = adjustCrop(drag.box, handle, dx, dy);
    paint();
  };
  surface.onpointercancel = () => { if (drag) { box = drag.box; paint(); } };
  surface.onlostpointercapture = () => { drag = null; };
  selection.onkeydown = event => {
    const step = event.shiftKey ? .05 : .005;
    const dx = (event.key === 'ArrowRight') - (event.key === 'ArrowLeft');
    const dy = (event.key === 'ArrowDown') - (event.key === 'ArrowUp');
    if (!dx && !dy) return;
    event.preventDefault();
    box = adjustCrop(box, event.target.dataset.handle || 'move', step*dx, step*dy);
    paint();
  };
  return {show, value};
}
