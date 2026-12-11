import { recentReels, removeReel, reopenReel } from './recent-reels.js';

export function initLibrary(load, browse) {
  const $ = id => document.getElementById(id);
  const list = $('recent-list'), dialog = $('remove-dialog');
  let version = 0, rendered, pending, removing = false, opening = false;
  const notice = text => { $('landing-message').textContent = text; };

  async function refresh() {
    if ($('landing').hidden || dialog.open || opening) return;
    const run = ++version;
    try {
      const entries = await recentReels();
      if (run !== version || dialog.open || opening) return;
      const signature = JSON.stringify(entries);
      if (rendered === signature) return;
      rendered = signature;
      const focus = document.activeElement;
      const items = entries.map(entry => {
        const item = document.createElement('li');
        const open = document.createElement('button');
        open.type = 'button'; open.className = 'recent-open'; open.dataset.key = entry.key;
        const name = document.createElement('strong'); name.textContent = entry.name;
        const detail = document.createElement('span');
        open.disabled = !!entry.deleting;
        detail.textContent = entry.deleting ? 'Löschung ausstehend' : entry.missing ? 'Originaldatei auswählen' :
          (entry.size / 1e6).toLocaleString('de-DE', {maximumFractionDigits:1}) + ' MB · Öffnen';
        open.append(name, detail);
        open.onclick = async () => {
          if (opening) return;
          notice('');
          if (entry.missing) { browse(entry); return; }
          opening = true; open.disabled = true;
          try {
            const saved = await reopenReel(entry.key);
            if (saved) await load(saved.file, {cached:saved});
            else notice('Dieses Reel ist nicht mehr im Browser gespeichert.');
          } catch { notice('Das Reel konnte nicht geöffnet werden. Bitte die Originaldatei wählen.'); }
          finally { opening = false; open.disabled = false; if (!$('landing').hidden) refresh(); }
        };
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'recent-remove'; remove.textContent = 'Löschen'; remove.dataset.key = entry.key;
        remove.setAttribute('aria-label', entry.name + ' löschen');
        remove.onclick = () => {
          pending = entry;
          $('remove-name').textContent = entry.name;
          $('remove-error').textContent = '';
          dialog.showModal();
        };
        item.append(open, remove);
        return item;
      });
      list.replaceChildren(...items);
      $('recent-empty').hidden = !!items.length;
      $('recent-empty').textContent = 'Noch keine Reels.';
      if (focus?.dataset.key) {
        const next = Array.from(list.querySelectorAll('button')).find(b => b.className === focus.className && b.dataset.key === focus.dataset.key);
        (next || list.querySelector('button') || $('browse')).focus({preventScroll:true});
      }
    } catch { rendered = undefined; $('recent-empty').hidden = false; $('recent-empty').textContent = 'Der lokale Speicher ist nicht verfügbar.'; }
  }

  $('remove-cancel').onclick = () => dialog.close();
  dialog.addEventListener('cancel', e => { if (removing) e.preventDefault(); });
  $('remove-confirm').onclick = async () => {
    if (!pending || removing) return;
    removing = true;
    $('remove-cancel').disabled = $('remove-confirm').disabled = true;
    try {
      await removeReel(pending.key);
      notice('Reel gelöscht.');
      dialog.close();
      await refresh();
    } catch { $('remove-error').textContent = 'Löschen fehlgeschlagen. Bitte erneut versuchen.'; }
    finally {
      removing = false;
      $('remove-cancel').disabled = $('remove-confirm').disabled = false;
    }
  };
  window.addEventListener('pageshow', refresh);
  window.addEventListener('focus', refresh);
  window.addEventListener('storage', refresh);
  refresh();
}
