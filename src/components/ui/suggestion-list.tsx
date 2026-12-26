/**
 * What a text field suggests as you type: the browser's own list
 * (`<datalist>`), which offers what exists without refusing what doesn't.
 * Give the field `list={id}`. Draws nothing when there is nothing to
 * suggest. One list can serve several fields on a page.
 */
export function SuggestionList({ id, options }: { id: string; options: readonly string[] }) {
  if (!options.length) return null;
  return (
    <datalist id={id}>
      {options.map((option) => (
        <option key={option} value={option} />
      ))}
    </datalist>
  );
}
