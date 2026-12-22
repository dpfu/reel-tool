import { bind, fileSize, t } from './i18n.js';
import { recentReels, removeReel, reopenReel } from './recent-reels.js';

export function initLibrary(load, browse) {
  const $ = id => document.getElementById(id);
  const list = $('recent-list'), dialog = $('remove-dialog');
  let version = 0, rendered, pending, removing = false, opening = false;
  const notice = text => { bind($('landing-message'), text); };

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
        bind(detail, entry.deleting ? 'pending' : entry.missing ? 'selectOriginal' :
          () => t('openSize', { size: fileSize(entry.size) }));
        open.append(name, detail);
        open.onclick = async () => {
          if (opening) return;
          notice('');
          if (entry.missing) { browse(entry); return; }
          opening = true; open.disabled = true;
          try {
            const saved = await reopenReel(entry.key);
            if (saved) await load(saved.file, {cached:saved});
            else notice('gone');
          } catch { notice('openFailed'); }
          finally { opening = false; open.disabled = false; if (!$('landing').hidden) refresh(); }
        };
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'recent-remove'; bind(remove, 'delete'); remove.dataset.key = entry.key;
        bind(remove, () => t('deleteFile', { name: entry.name }), 'aria-label');
        remove.onclick = () => {
          pending = entry;
          $('remove-name').textContent = entry.name;
          bind($('remove-error'), '');
          dialog.showModal();
        };
        item.append(open, remove);
        return item;
      });
      list.replaceChildren(...items);
      $('recent-empty').hidden = !!items.length;
      bind($('recent-empty'), 'empty');
      if (focus?.dataset.key) {
        const next = Array.from(list.querySelectorAll('button')).find(b => b.className === focus.className && b.dataset.key === focus.dataset.key);
        (next || list.querySelector('button') || $('browse')).focus({preventScroll:true});
      }
    } catch { rendered = undefined; $('recent-empty').hidden = false; bind($('recent-empty'), 'noStorage'); }
  }

  $('remove-cancel').onclick = () => dialog.close();
  dialog.addEventListener('cancel', e => { if (removing) e.preventDefault(); });
  $('remove-confirm').onclick = async () => {
    if (!pending || removing) return;
    removing = true;
    $('remove-cancel').disabled = $('remove-confirm').disabled = true;
    try {
      await removeReel(pending.key);
      notice('deleted');
      dialog.close();
      await refresh();
    } catch { bind($('remove-error'), 'deleteFailed'); }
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
