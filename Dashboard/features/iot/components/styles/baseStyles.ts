export function getBaseStyles(_isDark: boolean): string {
  return `
    /* Cursor semantics: interactive buttons/controls get pointer, text fields stay text */
    html, body {
      cursor: auto;
    }
    a, button, select, input[type="checkbox"], input[type="radio"], input[type="button"], input[type="submit"], input[type="reset"], input[type="range"], input[type="color"], [role="button"], .cursor-pointer, [draggable="true"] {
      cursor: pointer;
    }
    input[type="text"], input[type="search"], input[type="url"], input[type="password"], input[type="email"], input[type="number"], textarea {
      cursor: text;
    }

    /* Dropdown, Input, & Form Controls — preserve visible WCAG focus rings and invalid states */
    select, input, textarea {
      transition: border-color var(--motion-hover-in) var(--motion-ease), background-color var(--motion-hover-in) var(--motion-ease);
    }
    select:focus-visible:not([aria-invalid="true"]):not(:user-invalid),
    input:focus-visible:not([aria-invalid="true"]):not(:user-invalid),
    textarea:focus-visible:not([aria-invalid="true"]):not(:user-invalid) {
      border-color: var(--accent3);
      outline: 2px solid color-mix(in oklab, var(--accent3) 30%, transparent);
      outline-offset: 0px;
    }
    @media (hover: hover) and (pointer: fine) {
      select:hover:not(:disabled), input:hover:not(:disabled), textarea:hover:not(:disabled) {
        border-color: var(--accent3-medium);
      }
    }
    select option {
      background-color: var(--card-bg-solid);
      color: var(--text-primary);
      padding: 12px;
      font-size: 13px;
    }

    /* Standard scrollbar styling synced to theme tokens, with scoped WebKit fallback */
    * {
      scrollbar-width: thin;
      scrollbar-color: var(--accent3-medium) transparent;
    }
    @supports not (scrollbar-color: auto) {
      * {
        scrollbar-width: auto;
      }
      ::-webkit-scrollbar {
        width: 8px;
        height: 8px;
      }
      ::-webkit-scrollbar-track {
        background: var(--bg-main);
      }
      ::-webkit-scrollbar-thumb {
        background: var(--accent3-medium);
        border-radius: 4px;
        border: 2px solid var(--bg-main);
        transition: background-color var(--motion-hover-out) var(--motion-ease);
      }
      @media (hover: hover) and (pointer: fine) {
        ::-webkit-scrollbar-thumb:hover {
          background: var(--accent3);
        }
      }
    }
  `;
}
