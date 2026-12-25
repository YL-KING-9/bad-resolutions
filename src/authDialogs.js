import { DEFAULT_TIMEZONE, SLUG_REGEX } from './constants.js';
import { api } from './api.js';
import { IS_DEMO } from './firebase.js';
import { createSlugField, normalizeSlugInput, timezoneOptionsHTML, unlockPreviewText } from './forms.js';
import { openModal, setButtonLoading, setFormError, icon, showToast } from './ui.js';
import { escapeHtml, suggestNameFromEmail, suggestSlug } from './utils.js';

/* ------------------------------ Auth dialog ----------------------------- */

export function openAuthDialog({ onSignedIn, reason = '' } = {}) {
  return openModal({
    className: 'modal-auth',
    cardClass: 'dialog-card dialog-card--auth',
    labelledBy: 'auth-title',
    dismissible: true,
    html: `
      <div class="dialog-head">
        <div class="auth-mark" aria-hidden="true">${icon('fridge')}</div>
        <button type="button" class="icon-btn dialog-close" data-modal-close aria-label="Close sign in">${icon('close')}</button>
      </div>
      <div class="auth-intro">
        <h2 id="auth-title">${reason === 'claim' ? 'Claim your fridge' : 'Sign in'}</h2>
      </div>
      <p class="form-error" role="alert" hidden></p>
      <button type="button" class="btn btn-primary btn-wide" data-sign-in>${IS_DEMO ? 'Continue in local demo' : 'Continue with Google'}</button>`,
    onMount({ card, close }) {
      const button = card.querySelector('[data-sign-in]');
      button.addEventListener('click', async () => {
        setButtonLoading(button, true, IS_DEMO ? 'Opening demo...' : 'Opening Google...');
        try {
          if (IS_DEMO) {
            const email = 'friend@example.com';
            await api.signInWithEmail(email);
            close('signed-in');
            onSignedIn?.(email);
          } else {
            await api.signInWithGoogle();
            close('signed-in');
          }
        } catch (error) {
          setButtonLoading(button, false);
          setFormError(card.querySelector('.form-error'), error.message || 'Please try signing in again.');
        }
      });
    },
  });
}

/* ------------------------------ Claim dialog ---------------------------- */

export function openClaimDialog({ session, presetSlug = '', welcome = false, onCreated, onDismiss } = {}) {
  if (!session?.user?.id) return null;
  const email = session.user.email || '';
  const firstName = suggestNameFromEmail(email).split(' ')[0] || 'friend';
  const initialName = suggestNameFromEmail(email);
  const presetValid = presetSlug && SLUG_REGEX.test(normalizeSlugInput(presetSlug));
  const initialSlug = presetValid ? normalizeSlugInput(presetSlug) : suggestSlug(initialName).slice(0, 24) || 'my-fridge';

  let slugField = null;

  const modal = openModal({
    className: 'modal-claim',
    cardClass: 'dialog-card dialog-card--claim',
    labelledBy: 'claim-title',
    dismissible: true,
    html: `
      <div class="dialog-head">
        <div>
          <p class="eyebrow">${welcome ? 'YOU’RE IN — ONE LAST STEP' : 'CLAIM YOUR FRIDGE'}</p>
          <h2 id="claim-title">Pick your fridge code</h2>
        </div>
        <button type="button" class="icon-btn dialog-close" data-modal-close aria-label="Close">${icon('close')}</button>
      </div>
      <p class="dialog-lede">This is the little corner of the internet where your people will pin their promises and secrets. Signed in as <strong>${escapeHtml(email)}</strong>.</p>
      <form class="dialog-form" id="claim-form" novalidate>
        <div class="field">
          <label for="claim-name">Display name</label>
          <input id="claim-name" name="display_name" type="text" maxlength="40" autocomplete="given-name" placeholder="What should friends call you?" value="${escapeHtml(initialName)}" autofocus required />
          <p class="field-hint">Shown on your fridge, e.g. “${escapeHtml(firstName)}’s fridge”.</p>
        </div>
        <div class="field">
          <label for="claim-slug">Fridge code</label>
          <div class="slug-input">
            <span class="slug-prefix">/u/</span>
            <input id="claim-slug" name="slug" type="text" maxlength="24" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="your-name" value="${escapeHtml(initialSlug)}" aria-describedby="claim-slug-status" required />
          </div>
          <p class="slug-status" id="claim-slug-status" role="status" aria-live="polite"></p>
          <p class="field-hint">Friends can enter this code or use your link <span class="link-preview" data-link-preview></span></p>
        </div>
        <div class="field">
          <label for="claim-timezone">Your timezone</label>
          <select id="claim-timezone" name="timezone">${timezoneOptionsHTML(DEFAULT_TIMEZONE)}</select>
          <p class="field-hint unlock-preview" data-unlock-preview>${icon('clock')}<span>${escapeHtml(unlockPreviewText(DEFAULT_TIMEZONE))}</span></p>
          <p class="field-hint">New Year’s midnight in your timezone is when friends’ sealed notes pop open. IST is the default — change it if you’ll be ringing in 2027 elsewhere.</p>
        </div>
        <p class="form-error" id="claim-error" role="alert" hidden></p>
        <button type="submit" class="btn btn-primary btn-wide" id="claim-submit">Claim my fridge ${icon('arrow')}</button>
        <p class="form-fineprint">Free forever. You can change your name, address and timezone later in Fridge settings.</p>
      </form>`,
    onMount({ card, close }) {
      const form = card.querySelector('#claim-form');
      const nameInput = card.querySelector('#claim-name');
      const slugInput = card.querySelector('#claim-slug');
      const statusEl = card.querySelector('#claim-slug-status');
      const previewEl = card.querySelector('[data-link-preview]');
      const tzSelect = card.querySelector('#claim-timezone');
      const previewTz = card.querySelector('[data-unlock-preview] span');
      const errorEl = card.querySelector('#claim-error');
      const submit = card.querySelector('#claim-submit');
      let slugTouched = Boolean(presetValid);

      const updatePreview = () => {
        previewEl.textContent = `${window.location.host}/u/${slugInput.value || 'your-name'}`;
      };
      const refreshTz = () => {
        previewTz.textContent = unlockPreviewText(tzSelect.value);
      };

      slugField = createSlugField({
        input: slugInput,
        statusEl,
        api,
        initialValue: initialSlug,
      });

      slugInput.addEventListener('input', () => {
        slugTouched = true;
        slugField.markTouched();
        updatePreview();
      });
      nameInput.addEventListener('input', () => {
        if (slugTouched) return;
        const suggested = suggestSlug(nameInput.value).slice(0, 24) || 'my-fridge';
        slugField.setValue(suggested);
        updatePreview();
      });
      tzSelect.addEventListener('change', refreshTz);
      updatePreview();
      refreshTz();

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFormError(errorEl, '');
        const displayName = nameInput.value.trim().replace(/\s+/g, ' ');
        if (displayName.length < 1 || displayName.length > 40) {
          setFormError(errorEl, 'Add a display name between 1 and 40 characters.');
          nameInput.focus();
          return;
        }
        const slug = slugField.getValue();
        if (!SLUG_REGEX.test(slug)) {
          setFormError(errorEl, 'Use a code with 3–24 letters, numbers, hyphens, or underscores.');
          slugInput.focus();
          return;
        }
        setButtonLoading(submit, true, 'Claiming…');
        try {
          const ok = await slugField.validate({ immediate: true });
          if (!ok) {
            setButtonLoading(submit, false);
            setFormError(errorEl, 'That code isn’t available. Try another one.');
            slugInput.focus();
            return;
          }
          const profile = await api.createProfile({
            slug,
            displayName,
            timezone: tzSelect.value || DEFAULT_TIMEZONE,
          });
          close('created');
          onCreated?.(profile);
        } catch (error) {
          setButtonLoading(submit, false);
          setFormError(errorEl, error?.message || 'We couldn’t claim that fridge. Please try again.');
          if (error?.code === 'slug_taken') slugField.validate({ immediate: true });
        }
      });

      nameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          slugInput.focus();
          slugInput.select();
        }
      });
    },
    onClose() {
      slugField?.destroy();
      slugField = null;
      onDismiss?.();
    },
  });

  return modal;
}

export function demoWelcomeToast() {
  showToast(IS_DEMO ? 'Demo mode: you’re in!' : 'Signed in!', 'success');
}
