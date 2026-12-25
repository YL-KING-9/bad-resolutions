import { DEFAULT_TIMEZONE, DISPLAY_NAME_MAX, SLUG_REGEX } from './constants.js';
import { api } from './api.js';
import { createSlugField, timezoneOptionsHTML, unlockPreviewText } from './forms.js';
import { icon, openModal, setButtonLoading, setFormError } from './ui.js';
import { escapeHtml } from './utils.js';

function settingsMainHTML(profile, email) {
  return `
    <div class="dialog-head">
      <div>
        <p class="eyebrow">OWNER CONTROLS</p>
        <h2 id="settings-title">Fridge settings</h2>
      </div>
      <button type="button" class="icon-btn dialog-close" data-modal-close aria-label="Close settings">${icon('close')}</button>
    </div>
    <p class="dialog-lede">Tweak your address, name or timezone. Decorations like backdrops, fridge colour and magnets live behind the <strong>Decorate</strong> button on your fridge.</p>
    <form class="dialog-form" id="settings-form" novalidate>
      <section class="settings-section">
        <h3>Your fridge</h3>
        <div class="field">
          <label for="settings-name">Display name</label>
          <input id="settings-name" name="display_name" type="text" maxlength="${DISPLAY_NAME_MAX}" autocomplete="name" value="${escapeHtml(profile.display_name)}" autofocus required />
        </div>
        <div class="field">
          <label for="settings-slug">Fridge code</label>
          <div class="slug-input">
            <span class="slug-prefix">/u/</span>
            <input id="settings-slug" name="slug" type="text" maxlength="24" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" value="${escapeHtml(profile.slug)}" aria-describedby="settings-slug-status" required />
          </div>
          <p class="slug-status" id="settings-slug-status" role="status" aria-live="polite"></p>
          <p class="field-hint">Changing this changes your shareable link. Old links will stop working.</p>
        </div>
        <div class="field">
          <label for="settings-timezone">Your timezone</label>
          <select id="settings-timezone" name="timezone">${timezoneOptionsHTML(profile.timezone || DEFAULT_TIMEZONE)}</select>
          <p class="field-hint unlock-preview" data-unlock-preview>${icon('clock')}<span>${escapeHtml(unlockPreviewText(profile.timezone || DEFAULT_TIMEZONE))}</span></p>
          <p class="field-hint">Changing your timezone moves the unlock moment to midnight on Jan 1, 2027 in that zone. Notes stay sealed (or open) accordingly.</p>
        </div>
      </section>
      <p class="form-error" id="settings-error" role="alert" hidden></p>
      <div class="settings-save-row">
        <button type="submit" class="btn btn-primary" id="settings-save">Save changes</button>
      </div>
    </form>
    <section class="settings-section settings-account">
      <h3>Account</h3>
      <div class="account-row">
        <div>
          <small>SIGNED IN AS</small>
          <strong>${escapeHtml(email || 'your email')}</strong>
        </div>
        <button type="button" class="btn btn-ghost btn-small" data-settings-signout>${icon('logout')} Sign out</button>
      </div>
      <div class="danger-row">
        <div>
          <strong>Delete my account</strong>
          <p>Permanently melt your fridge, magnets and every note on it.</p>
        </div>
        <button type="button" class="btn btn-danger-ghost btn-small" data-settings-delete>${icon('trash')} Delete…</button>
      </div>
    </section>`;
}

function deleteConfirmHTML(profile, email) {
  return `
    <div class="dialog-head">
      <div>
        <p class="eyebrow eyebrow--danger">DANGER ZONE</p>
        <h2 id="settings-title">Melt this fridge forever?</h2>
      </div>
      <button type="button" class="icon-btn dialog-close" data-modal-close aria-label="Close settings">${icon('close')}</button>
    </div>
    <div class="delete-visual" aria-hidden="true">
      <span class="delete-emoji">${icon('fridge')}</span>
      <span class="delete-puddle">~ ~ ~</span>
    </div>
    <p class="dialog-lede">This permanently deletes your account and <strong>/u/${escapeHtml(profile.slug)}</strong>. There is no undo, no rescue mission, no tupperware.</p>
    <ul class="delete-list">
      <li>${icon('check')} Your fridge, backdrop and magnets</li>
      <li>${icon('check')} Your public resolutions</li>
      <li>${icon('check')} Every sealed note friends pinned for you — even the ones they haven’t told you about</li>
    </ul>
    <div class="field delete-confirm-field">
      <label for="delete-confirm-input">Type <code>${escapeHtml(profile.slug)}</code> to confirm</label>
      <input id="delete-confirm-input" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${escapeHtml(profile.slug)}" />
    </div>
    <p class="form-error" data-delete-error role="alert" hidden></p>
    <div class="dialog-actions">
      <button type="button" class="btn btn-ghost" data-settings-back>Keep my fridge</button>
      <button type="button" class="btn btn-danger" data-delete-confirm disabled>${icon('trash')} Delete forever</button>
    </div>
    <p class="form-fineprint">Signed in as ${escapeHtml(email || 'your account')}.</p>`;
}

export function openSettingsDialog({ profile, session, onUpdated, onDeleted, onSignOut }) {
  const email = session?.user?.email || '';
  let slugField = null;

  function cleanupSlug() {
    slugField?.destroy();
    slugField = null;
  }

  const modal = openModal({
    className: 'modal-settings',
    cardClass: 'dialog-card dialog-card--settings',
    labelledBy: 'settings-title',
    dismissible: true,
    html: settingsMainHTML(profile, email),
    onMount({ card, close }) {
      function showMain() {
        cleanupSlug();
        card.innerHTML = settingsMainHTML(profile, email);
        card.scrollTop = 0;

        const form = card.querySelector('#settings-form');
        const nameInput = card.querySelector('#settings-name');
        const slugInput = card.querySelector('#settings-slug');
        const statusEl = card.querySelector('#settings-slug-status');
        const tzSelect = card.querySelector('#settings-timezone');
        const tzPreview = card.querySelector('[data-unlock-preview] span');
        const errorEl = card.querySelector('#settings-error');
        const saveBtn = card.querySelector('#settings-save');
        const signOutBtn = card.querySelector('[data-settings-signout]');
        const deleteBtn = card.querySelector('[data-settings-delete]');

        slugField = createSlugField({
          input: slugInput,
          statusEl,
          api,
          exceptId: profile.id,
          initialValue: profile.slug,
          currentSlug: profile.slug,
        });

        tzSelect.addEventListener('change', () => {
          tzPreview.textContent = unlockPreviewText(tzSelect.value);
        });

        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          setFormError(errorEl, '');
          const displayName = nameInput.value.trim().replace(/\s+/g, ' ');
          if (displayName.length < 1 || displayName.length > DISPLAY_NAME_MAX) {
            setFormError(errorEl, 'Display name needs to be 1–40 characters.');
            nameInput.focus();
            return;
          }
          const slug = slugField.getValue();
          if (!SLUG_REGEX.test(slug)) {
            setFormError(errorEl, 'Slug needs 3–24 lowercase letters, numbers, - or _.');
            slugInput.focus();
            return;
          }
          setButtonLoading(saveBtn, true, 'Saving…');
          try {
            const ok = await slugField.validate({ immediate: true });
            if (!ok) {
              setButtonLoading(saveBtn, false);
              setFormError(errorEl, 'That address is taken. Pick another one.');
              slugInput.focus();
              return;
            }
            const updated = await api.updateProfile(profile.id, {
              display_name: displayName,
              slug,
              timezone: tzSelect.value || DEFAULT_TIMEZONE,
            });
            close('saved');
            onUpdated?.(updated, {
              slugChanged: updated.slug !== profile.slug,
              timezoneChanged: updated.timezone !== profile.timezone,
            });
          } catch (error) {
            setButtonLoading(saveBtn, false);
            setFormError(errorEl, error?.message || 'We couldn’t save those changes. Please try again.');
            if (error?.code === 'slug_taken') slugField.validate({ immediate: true });
          }
        });

        signOutBtn.addEventListener('click', () => {
          close('signout');
          onSignOut?.();
        });

        deleteBtn.addEventListener('click', () => showDelete());
      }

      function showDelete() {
        cleanupSlug();
        card.innerHTML = deleteConfirmHTML(profile, email);
        card.scrollTop = 0;
        const input = card.querySelector('#delete-confirm-input');
        const confirmBtn = card.querySelector('[data-delete-confirm]');
        const backBtn = card.querySelector('[data-settings-back]');
        const errorEl = card.querySelector('[data-delete-error]');
        input.addEventListener('input', () => {
          confirmBtn.disabled = input.value.trim() !== profile.slug;
        });
        backBtn.addEventListener('click', () => showMain());
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' && !confirmBtn.disabled) {
            event.preventDefault();
            confirmBtn.click();
          }
        });
        confirmBtn.addEventListener('click', async () => {
          if (input.value.trim() !== profile.slug) return;
          setFormError(errorEl, '');
          setButtonLoading(confirmBtn, true, 'Melting…');
          input.disabled = true;
          try {
            await api.deleteAccount();
            close('deleted');
            onDeleted?.();
          } catch (error) {
            input.disabled = false;
            setButtonLoading(confirmBtn, false);
            setFormError(errorEl, error?.message || 'We couldn’t delete your account. Nothing was lost — try again.');
          }
        });
        requestAnimationFrame(() => input.focus());
      }

      showMain();
    },
    onClose() {
      cleanupSlug();
    },
  });

  return modal;
}
