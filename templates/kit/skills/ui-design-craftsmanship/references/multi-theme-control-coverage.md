# Multi-Theme Control Coverage

When one markup set is rendered under many themes or visual styles, inconsistencies come from selectors and shared defaults, not from any single theme. Audit the matrix of themes and controls, not each theme in isolation.

## Selector coverage

- **Style every control of the same role.** A theme that styles `input[type=text]` and `input[type=email]` leaves password and search fields with the user-agent font and border. Group by role, for example `input:is([type=text],[type=search])` and `input:is([type=email],[type=password])`, or use a shared field class.
- **Keep shared rules structural.** A shared rule for sizing must not also force a background or color. Otherwise it overrides every theme's own field surface.
- **Exclude look-alike controls.** A generic `input[type=checkbox]` rule also matches a checkbox styled as a switch, and squeezes it into a box. Use `input[type=checkbox]:not(.switch)`, or give each control its own class.
- **Keep color out of markup.** An inline `style="background:#…"` on a status dot or a chart key cannot follow the theme. Map such elements to semantic tokens by position or state.

## Shape language of shared primitives

Badges, switches, progress bars, avatars and status dots are often written once with pill or circle radii. In a square-cornered style such as brutalist, pixel, terminal, Metro or poster, these leftovers break the language.

- Derive radii from the theme tokens (`--radius`, `--radius-sm`), and let children inherit them, instead of using a fixed `999px` or `50%`.
- Audit by listing each primitive's computed `border-radius` against the theme's card or button radius, then flag mismatches.
- Some mismatches are intentional, such as Memphis shape mixing or organic forms. Record the reason instead of flattening them.
- Where the reference medium has its own idiom, use it, for example chunked cells for terminal, pixel and Windows XP progress. See [progress indicators](../../../../domains/design/ui-state-layout-transitions/references/progress-indicators.md).

## Painted contrast inside nested surfaces

A component placed inside a card can inherit a foreground meant for the page and a background from the card, such as white-on-white text, a secondary button or an avatar. For each theme, compute the effective background (the first non-transparent ancestor) and the foreground of every visible text and control, and flag pairs under the contrast threshold. See [painted contrast](../../../../domains/design/color-contrast-accessibility/references/painted-contrast-audits.md).

## Audit method

1. Build a computed-style matrix with themes as rows and controls as columns, holding font family, radius, background, border and color. Outliers in a column are candidates.
2. Render a contact sheet of the same crop (form, kanban, team card) for every theme, and review the candidates visually.
3. Check each candidate against references for that style (design guidelines, period software, established component sets) before changing it, and cite them in the change.
4. Re-run the matrix after the fix, and keep a check for the selector classes that failed.
