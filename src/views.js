import { DEFAULT_TIMEZONE } from './constants.js';
import { buildFridgeHTML, isNoteLocked } from './fridge.js';
import { sortNotes } from './layout.js';
import { escapeHtml, computeUnlockISO } from './utils.js';
import { icon } from './ui.js';

export function unclaimedFridgeHTML() {
  const profile = {
    unlock_at: computeUnlockISO(DEFAULT_TIMEZONE),
    timezone: DEFAULT_TIMEZONE,
    magnets: [
      { type: 'snowflake', x: 5, y: 5 },
      { type: 'star', x: 85, y: 19 },
      { type: 'candy-cane', x: 79, y: 77 },
    ],
  };
  return `
    <div class="fridge-page fridge-page--unclaimed">
      <h1 class="sr-only">Your fridge</h1>
      <section class="fridge-stage" aria-label="Your fridge">
        ${buildFridgeHTML(profile, [], { emptyAction: true })}
      </section>
    </div>`;
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function fridgePageHTML({ profile, notes, isOwner, decorating = false }) {
  const sorted = sortNotes(notes ?? []);
  const selfCount = sorted.filter((n) => n.is_self === true).length;
  const lockedCount = sorted.filter((n) => n.is_self !== true && isNoteLocked(n)).length;
  const openSecretCount = sorted.filter((n) => n.is_self !== true && !isNoteLocked(n)).length;
  const firstName = String(profile.display_name).trim().split(/\s+/)[0] || 'friend';
  const emptyMessage = isOwner
    ? 'No promises yet. Add your first one and break the ice.'
    : `No notes yet. Be the first to leave ${firstName} something to remember.`;

  const actions = isOwner
    ? `<button type="button" class="btn btn-primary" data-action="add-self">${icon('plus')} Add a resolution</button>
       <button type="button" class="btn btn-ghost" data-action="share">${icon('share')} Share</button>
       <button type="button" class="btn btn-ghost" data-action="decorate">${icon('palette')} Decorate</button>`
    : `<button type="button" class="btn btn-primary" data-action="pin-secret">${icon('lock')} Pin a secret note</button>
       <button type="button" class="btn btn-ghost" data-action="share">${icon('share')} Share</button>`;

  const fridge = buildFridgeHTML(profile, sorted, {
    preview: false,
    interactive: true,
    decorating,
    emptyMessage,
  });

  return `
    <div class="fridge-page">
      <header class="fridge-head">
        <div class="fridge-head-copy">
          <h1><span class="fridge-owner-script">${escapeHtml(profile.display_name)}</span>’s fridge</h1>
          <button type="button" class="fridge-code" data-action="copy-code" aria-label="Copy fridge code ${escapeHtml(profile.slug)}">
            <span>Code</span><code>${escapeHtml(profile.slug)}</code>${icon('copy')}
          </button>
        </div>
        <div class="fridge-actions" aria-label="Fridge actions">${actions}</div>
      </header>

      <section class="fridge-stage" aria-label="${escapeHtml(profile.display_name)}’s fridge">
        ${fridge}
      </section>

      <div class="fridge-legend">
        <span class="legend-item"><i class="legend-dot legend-dot--self" aria-hidden="true"></i>${plural(selfCount, 'public promise')}</span>
        ${
          lockedCount > 0
            ? `<span class="legend-item"><i class="legend-dot legend-dot--sealed" aria-hidden="true"></i>${plural(lockedCount, 'sealed secret')}</span>`
            : ''
        }
        ${
          openSecretCount > 0
            ? `<span class="legend-item"><i class="legend-dot legend-dot--open" aria-hidden="true"></i>${plural(openSecretCount, 'unsealed secret')}</span>`
            : ''
        }
        <span class="legend-hint">${icon('eye')}<span class="hint-desktop">Hover or focus to preview and click to read</span><span class="hint-touch">Tap a note to read it in full</span></span>
      </div>

    </div>`;
}

export function loadingViewHTML() {
  return `
    <div class="page-center">
      <div class="fridge-loader" aria-hidden="true">
        <div class="fridge-loader-door"></div>
        <div class="fridge-loader-seam"></div>
        <div class="fridge-loader-handle"></div>
        <div class="fridge-loader-snow">${icon('snow')}</div>
      </div>
      <p class="loading-text" role="status">Chilling the fridge…</p>
    </div>`;
}

export function notFoundViewHTML({ slug = null, state = {}, isUnknownRoute = false } = {}) {
  const hasProfile = Boolean(state.myProfile);
  const signedIn = Boolean(state.session);
  const title = isUnknownRoute ? 'This page melted away.' : 'This fridge isn’t plugged in.';
  const copy = isUnknownRoute
    ? 'We looked behind the couch and under the sofa cushions, but that page doesn’t exist. The homepage is much warmer.'
    : `We couldn’t find a fridge with the code <code>${escapeHtml(slug || '')}</code>. Check the code with your friend and try again.`;
  const cta = hasProfile
    ? `<a class="btn btn-primary btn-hero" href="/u/${encodeURIComponent(state.myProfile.slug)}" data-link>Open my fridge ${icon('arrow')}</a>
       <a class="btn btn-ghost btn-hero" href="/" data-link>Back to the game</a>`
    : signedIn
      ? `<button type="button" class="btn btn-primary btn-hero" data-action="claim-fridge">Claim your own fridge ${icon('arrow')}</button>
         <a class="btn btn-ghost btn-hero" href="/" data-link>Back to the game</a>`
      : `<button type="button" class="btn btn-primary btn-hero" data-action="open-auth">Claim your own fridge ${icon('arrow')}</button>
         <a class="btn btn-ghost btn-hero" href="/" data-link>Back to the game</a>`;
  return `
    <div class="info-page">
      <div class="info-card glass-card">
        <div class="info-art" aria-hidden="true">
          <span class="info-art-fridge">${icon('fridge')}</span>
          <span class="info-art-plug">${icon('snow')}</span>
        </div>
        <h1>${title}</h1>
        <p class="info-copy">${copy}</p>
        <div class="info-actions">${cta}</div>
      </div>
    </div>`;
}

export function errorViewHTML(message = 'The fridge door stuck shut.') {
  return `
    <div class="page-center">
      <div class="info-card glass-card info-card--error">
        <div class="info-art" aria-hidden="true"><span class="info-art-fridge">${icon('fridge')}</span></div>
        <h1>Something frosted over.</h1>
        <p class="info-copy">${escapeHtml(message || 'We couldn’t load that just now.')} Check your connection and give the door another tug.</p>
        <div class="info-actions">
          <button type="button" class="btn btn-primary btn-hero" data-action="retry-route">Try again ${icon('arrow')}</button>
          <a class="btn btn-ghost btn-hero" href="/" data-link>Back to the game</a>
        </div>
      </div>
    </div>`;
}


