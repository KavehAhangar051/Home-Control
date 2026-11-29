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
      transition: border-color 0.15s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.15s cubic-bezier(0.22, 1, 0.36, 1);
    }
    select:focus-visible:not([aria-invalid="true"]),
    input:focus-visible:not([aria-invalid="true"]),
    textarea:focus-visible:not([aria-invalid="true"]) {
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

    /* Eliminate lifeless browser-default chrome (number spinners, search clear icons, autofill flash) */
    :root {
      accent-color: var(--accent3);
    }
    ::selection {
      background-color: color-mix(in oklab, var(--accent3) 26%, transparent);
      color: var(--text-primary);
    }
    input[type="number"] {
      appearance: textfield;
      -moz-appearance: textfield;
    }
    input[type="number"]::-webkit-inner-spin-button,
    input[type="number"]::-webkit-outer-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
    input[type="search"]::-webkit-search-decoration,
    input[type="search"]::-webkit-search-cancel-button,
    input[type="search"]::-webkit-search-results-button,
    input[type="search"]::-webkit-search-results-decoration {
      -webkit-appearance: none;
      appearance: none;
    }
    input:-webkit-autofill,
    input:-webkit-autofill:hover,
    input:-webkit-autofill:focus,
    textarea:-webkit-autofill,
    select:-webkit-autofill {
      -webkit-text-fill-color: var(--text-primary);
      box-shadow: 0 0 0 1000px var(--bg-main) inset;
      transition: background-color 9999s ease-in-out 0s;
    }

    /* Standard & WebKit scrollbar styling synced to theme tokens */
    * {
      scrollbar-width: thin;
      scrollbar-color: var(--accent3-medium) transparent;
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
    }
    @media (hover: hover) and (pointer: fine) {
      ::-webkit-scrollbar-thumb:hover {
        background: var(--accent3);
      }
    }
  `;
}
