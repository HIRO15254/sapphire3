import { EditorView } from "@codemirror/view";

export function editorTheme(minHeight: string) {
  return EditorView.theme({
    "&": {
      color: "var(--mantine-color-text)",
      backgroundColor: "var(--mantine-color-body)",
      fontSize: "16px",
      minHeight,
      boxSizing: "border-box",
      border: "1px solid var(--mantine-color-default-border)",
      borderRadius: "var(--mantine-radius-sm)",
    },
    ".cm-scroller": {
      fontFamily: "var(--mantine-font-family)",
      lineHeight: "1.6",
      overflow: "auto",
    },
    ".cm-content": {
      minHeight: `calc(${minHeight} - 2px)`,
      boxSizing: "border-box",
      padding: "10px 12px",
      overflowWrap: "anywhere",
      caretColor: "var(--mantine-color-text)",
    },
    ".cm-line": { padding: "0" },
    "&.cm-focused": { outline: "2px solid var(--mantine-primary-color-filled)" },
    ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
      backgroundColor: "var(--mantine-primary-color-light)",
    },
    ".cm-cursor": { borderLeftColor: "var(--mantine-color-text)" },
    ".cm-placeholder": { color: "var(--mantine-color-dimmed)" },
    ".md-heading": {
      fontWeight: "700",
      lineHeight: "1.4",
      paddingTop: "0.5em",
      paddingBottom: "0.25em",
    },
    ".md-h1": { fontSize: "1.7em" },
    ".md-h2": { fontSize: "1.4em" },
    ".md-h3": { fontSize: "1.2em" },
    ".md-strong": { fontWeight: "700" },
    ".md-emphasis": { fontStyle: "italic" },
    ".md-strike": { textDecoration: "line-through" },
    ".md-syntax": { opacity: "0.25" },
    ".md-code, .md-code-block": {
      fontFamily: "var(--mantine-font-family-monospace)",
      backgroundColor: "var(--mantine-color-default-hover)",
    },
    ".md-blockquote": {
      borderLeft: "3px solid var(--mantine-color-default-border)",
      paddingLeft: "12px",
      color: "var(--mantine-color-dimmed)",
    },
    ".md-link": { color: "var(--mantine-color-anchor)", textDecoration: "underline" },
    ".md-list-mark": { color: "var(--mantine-color-dimmed)" },
    ".md-rule": {
      color: "transparent",
      display: "inline-block",
      width: "100%",
      borderBottom: "1px solid var(--mantine-color-default-border)",
      height: "0.8em",
    },
    ".md-table": { borderCollapse: "collapse", margin: "8px 12px", maxWidth: "100%" },
    ".md-table td, .md-table th": {
      border: "1px solid var(--mantine-color-default-border)",
      padding: "4px 8px",
      overflowWrap: "anywhere",
    },
    ".md-image": { maxWidth: "100%", height: "auto" },
  });
}
