# Modern HTML, CSS, and ARIA Accessibility Patterns

Platform-native patterns that prevent common accessibility regressions in forms, generated content, scaling, live announcements, and disclosure widgets. Standards and browser support notes were resolved against W3C WAI-ARIA, CSSWG, WHATWG HTML, and MDN (`resolved 2026-12-15`).

---

## 1. `:user-invalid` with `aria-invalid` and `aria-describedby` Sync

The CSS `:user-invalid` pseudo-class (CSS Selectors Level 4, Baseline newly available) matches a form control only *after* the user has interacted with it (blur or submit), eliminating premature error styling on untouched forms.

**Critical accessibility gap**: CSS pseudo-classes do **not** update the accessibility tree. Always synchronize visual validation with explicit ARIA attributes and a visible error message:

```html
<label for="email">Work email</label>
<input
  id="email"
  type="email"
  required
  aria-invalid="true"
  aria-describedby="email-error"
/>
<p id="email-error" role="alert">Enter a valid work email address.</p>
```

- Set `aria-invalid="true"` only after the same interaction threshold (blur/submit) that triggers `:user-invalid`.
- Clear `aria-invalid` (or set `"false"`) and remove the error text as soon as the field becomes valid.

---

## 2. CSS Generated Content Alternative Text: `content: url(...) / "alt"`

CSS Generated Content Level 3 defines a slash (`/`) alternative-text syntax for `content` on `::before` and `::after` pseudo-elements:

```css
/* Informative icon: expose concise accessible name */
.warning-badge::before {
  content: url("/icons/warning.svg") / "Warning: ";
}

/* Decorative marker: silence from screen readers */
.breadcrumb li + li::before {
  content: "/" / "";
}
```

- Always provide an empty alt (`""`) for decorative symbols, arrows, or bullets so screen readers do not announce "slash", "black right-pointing triangle", or raw URLs.
- **Support note (`resolved 2026-12-15`)**: supported in Chromium, Safari, and Firefox; verify fallback behavior if supporting older browser baselines, and prefer inline `<svg aria-hidden="true">` when icons are purely decorative.

---

## 3. Respecting OS Text Scaling: `<meta name="text-scale" content="scale">`

Mobile operating systems allow users to increase system font size independently of page zoom. Opting into `<meta name="text-scale" content="scale">` lets the browser scale the root `font-size` to honor the user's OS preference without requiring manual pinch-zoom.

- Use relative typography units (`rem`, `em`) and fluid containers so scaled text reflows cleanly without clipping or horizontal scrolling (WCAG 2.2 SC 1.4.4 Resize Text and SC 1.4.10 Reflow).
- **Support note (`resolved 2026-12-15`)**: experimental / limited browser support (Chromium/Android); safe to include as a progressive enhancement because unsupported browsers ignore unknown `<meta>` names.

---

## 4. Imperative Announcements: `ariaNotify()`

`element.ariaNotify(message, options)` (W3C ARIA Notify proposal) lets scripts trigger screen-reader announcements directly without mutating hidden `aria-live` DOM nodes, avoiding timing races, duplicate-text suppression, and off-screen container hacks.

- **Progressive enhancement pattern**: feature-detect `"ariaNotify" in document` and fall back to a persistent, mounted `aria-live="polite"` (or `role="status"`) region when unavailable.
- **Support note (`resolved 2026-12-15`)**: experimental / limited support (early Chromium/Edge experimentation; not Baseline). Never rely on `ariaNotify()` without an `aria-live` fallback.

---

## 5. `disabled` vs `aria-disabled="true"`

Choose deliberately between native `disabled` and `aria-disabled="true"`:

| Attribute | Keyboard focusable? | Blocks click/submit automatically? | When to use |
| :--- | :--- | :--- | :--- |
| `disabled` | No (removed from tab order) | Yes | Control is genuinely inapplicable and requires no explanation to discover. |
| `aria-disabled="true"` | Yes (remains in tab order) | No (script must guard handlers) | Control is temporarily unavailable and users need to reach it to read why (e.g., via `aria-describedby` tooltip or helper text). |

When using `aria-disabled="true"`:
- Do not add the native `disabled` attribute at the same time.
- Guard click and keyboard (`Enter`/`Space`) handlers to no-op while `aria-disabled === "true"`.
- Maintain readable contrast on the disabled control if its label or explanation conveys required state.

---

## 6. Safari / VoiceOver `list-style: none` Caveat

WebKit intentionally removes the implicit `list` role from `<ul>` and `<ol>` elements styled with `list-style: none` to reduce verbosity on navigation menus.

- When list semantics and item counts matter to screen-reader users (search results, step lists, data lists), restore the role explicitly: `<ul role="list" class="clean-list">`.
- Alternatively, preserve semantics via CSS without `role="list"` by setting `list-style-type: ""` or using zero-width space `::before` markers only if validated in VoiceOver; explicit `role="list"` is clearer and easier to audit.

---

## 7. `<summary>` Heading-Role Stripping

In HTML, `<summary>` maps to an interactive `button` (or disclosure) role. Screen readers and accessibility trees generally flatten child semantics inside interactive roles, which strips heading roles (`<h2>`, `<h3>`) nested inside `<summary>`.

- **Do not** place headings inside `<summary>` if users rely on heading navigation (`H` key / rotor) to scan sections.
- **Preferred pattern**: keep `<summary>` concise plain text (acting as the disclosure button), or when a section requires a navigable heading, place the `<button aria-expanded>` *inside* the heading (`<h2><button aria-expanded="false">...</button></h2>`) rather than putting a heading inside `<summary>`.

---

## Version Sources

- **W3C WCAG 2.2 & WAI-ARIA 1.2** (`resolved 2026-12-15`) — https://www.w3.org/TR/WCAG22/ and https://www.w3.org/TR/wai-aria-1.2/
- **CSS Selectors Level 4 (`:user-invalid`) & CSS Generated Content Level 3** (`resolved 2026-12-15`) — https://drafts.csswg.org/selectors-4/ and https://drafts.csswg.org/css-content-3/
- **ARIA Notify Explainer & MDN Web Docs** (`resolved 2026-12-15`) — https://github.com/WICG/aria-notify and https://developer.mozilla.org/
