import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { buttonClass } from "./button";
import { FieldError, FieldHint, FieldSuccess, FormStatus } from "./field-message";
import { FilterButton, FilterCount, FilterGroup, FilterLink } from "./filters";
import { Checkbox, FieldGroup, FieldRow, TextField } from "./form";
import { PhotoAction, photoActionClass } from "./photo-actions";
import { PhotoGrid, PhotoTag, PhotoTile, photoGridClass, photoTileClass } from "./photo-grid";
import { PhotoSet } from "./photo-set";
import { PlainInput, PlainSelect, PlainTextArea, controlLook } from "./plain-controls";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("plain controls draw the field look themselves", () => {
  it("picks the look from the input's type", () => {
    expect(controlLook(undefined)).toBe("ctl");
    expect(controlLook("email")).toBe("ctl");
    expect(controlLook("checkbox")).toBe("sq");
    expect(controlLook("radio")).toBe("sq");
    for (const type of ["file", "hidden", "range", "color", "submit"]) expect(controlLook(type)).toBeUndefined();
    expect(controlLook("text", true)).toBeUndefined();
  });

  it("keeps the page's layout classes beside the look, and drops it when unstyled", () => {
    expect(html(<PlainInput className="w-24" />)).toContain('class="ctl w-24"');
    expect(html(<PlainInput type="checkbox" />)).toContain('class="sq"');
    expect(html(<PlainInput type="checkbox" unstyled />)).not.toContain("class=");
    expect(html(<PlainSelect>{null}</PlainSelect>)).toContain('class="ctl"');
    expect(html(<PlainSelect unstyled className="x">{null}</PlainSelect>)).toContain('class="x"');
    expect(html(<PlainTextArea />)).toContain('class="ctl"');
  });
});

describe("a money field holds text, so an amount is typed as it is written", () => {
  it("the large field and the small one are text with the decimal keypad", () => {
    const large = html(<TextField id="a" label="Your offer" money />);
    expect(large).toContain('class="ctl__prefix ctl__prefix--money"');
    expect(large).toContain('type="text"');
    expect(large).toContain('inputMode="decimal"');
    const small = html(<TextField id="b" label="Shipping" prefix="$" />);
    expect(small).toContain('class="ctl__prefix"');
    expect(small).toContain('type="text"');
    expect(small).toContain('inputMode="decimal"');
  });

  it("is never a number input, which cannot hold a comma, whatever the page passes", () => {
    expect(html(<TextField id="a" label="Price" money type="number" />)).not.toContain('type="number"');
    expect(html(<TextField id="b" label="Price" prefix="$" type="number" />)).not.toContain('type="number"');
  });

  it("leaves every other field as the page asked", () => {
    const days = html(<TextField id="c" label="Days" type="number" />);
    expect(days).toContain('type="number"');
    expect(days).not.toContain("inputMode");
    expect(html(<TextField id="d" label="Part number" prefix="PN" />)).not.toContain("inputMode");
  });
});

describe("hint and error pieces", () => {
  it("an error announces itself unless told otherwise", () => {
    expect(html(<FieldError id="e">Wrong</FieldError>)).toBe('<p role="alert" id="e" class="field__err">Wrong</p>');
    expect(html(<FieldError role="status">Wrong</FieldError>)).toContain('role="status"');
    expect(html(<FieldHint as="span">Hint</FieldHint>)).toBe('<span class="field__hint">Hint</span>');
    expect(html(<FieldSuccess>Saved</FieldSuccess>)).toBe('<p class="field__ok">Saved</p>');
  });

  it("a form status stays on the page while empty, hidden", () => {
    expect(html(<FormStatus />)).toBe('<p role="status" aria-live="polite" class="sr-only"></p>');
    expect(html(<FormStatus>Declined</FormStatus>)).toContain('class="field__err"');
    expect(html(<FormStatus tone="note">Sent</FormStatus>)).toContain('class="spec-note"');
  });
});

describe("field groups, rows and a checkbox that must be ticked", () => {
  it("a group ties its hint and error to the fieldset", () => {
    const out = html(<FieldGroup legend="Unit" hint="How it is counted" error="Choose one">x</FieldGroup>);
    const describedBy = /aria-describedby="([^"]+)"/.exec(out)?.[1].split(" ") ?? [];
    expect(describedBy).toHaveLength(2);
    for (const id of describedBy) expect(out).toContain(`id="${id}"`);
    expect(out).toContain("<legend");
    expect(out).toContain("is-invalid");
  });

  it("a row lays fields side by side", () => {
    expect(html(<FieldRow className="mt-3">x</FieldRow>)).toBe('<div class="field--row mt-3">x</div>');
  });

  it("a checkbox with an error ties it to the box", () => {
    const out = html(<Checkbox id="attest" label="I confirm" error="Confirm to publish" />);
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('aria-describedby="attest-err"');
    expect(out).toContain('id="attest-err"');
    expect(html(<Checkbox id="attest" label="I confirm" />)).not.toContain('class="field');
  });
});

describe("filter, photo and quiet danger buttons", () => {
  it("a filter chip that opens something is selected, not pressed", () => {
    const out = html(<FilterButton selected>Categories</FilterButton>);
    expect(out).toContain("fbtn is-on");
    expect(out).not.toContain("aria-pressed");
    expect(html(<FilterButton pressed>Fits</FilterButton>)).toContain('aria-pressed="true"');
  });

  it("a photo action is a named button in the corner or in a bar", () => {
    expect(html(<PhotoAction aria-label="Remove photo">x</PhotoAction>)).toContain('type="button"');
    expect(photoActionClass(true)).toBe("thumb__x !relative !top-0 !right-0");
    expect(photoActionClass()).toBe("thumb__x");
  });

  it("the quiet destructive button is the red text action", () => {
    expect(buttonClass("quiet-destructive")).toContain("relbtn--danger");
  });
});

describe("filter rows and counts", () => {
  it("a filter row is a named group, or a nav without the group role", () => {
    const group = html(<FilterGroup label="Status" ariaLabel="Filter by status" stack scroll>x</FilterGroup>);
    expect(group).toContain('class="filters filters--stack filters--scroll"');
    expect(group).toContain('role="group"');
    expect(group).toContain('aria-label="Filter by status"');
    expect(group).toContain("filters__label");
    const nav = html(<FilterGroup as="nav" ariaLabel="Console sections">x</FilterGroup>);
    expect(nav.startsWith("<nav")).toBe(true);
    expect(nav).not.toContain("role=");
  });

  it("a count passes its own label through", () => {
    expect(html(<FilterCount live role="img" aria-label="3 waiting">3</FilterCount>)).toBe('<span role="img" aria-label="3 waiting" class="n n--live">3</span>');
  });
});

describe("photo grid", () => {
  it("draws the grid, its options and its tiles", () => {
    expect(photoGridClass({ editing: true, coverFirst: true }, "m-0")).toBe("thumbs thumbs--edit thumbs--cover m-0");
    expect(photoTileClass(true)).toBe("thumb group");
    expect(html(<PhotoGrid>x</PhotoGrid>)).toBe('<div class="thumbs">x</div>');
    // A photo that opens is the same tile with a clear button over it: the viewer, never a new tab.
    expect(html(<PhotoSet images={[{ url: "/p.jpg", alt: "Scuff on the lip" }]}><PhotoTile view={0}>x</PhotoTile></PhotoSet>)).toBe(
      '<div class="thumb">x<button type="button" class="photo-open" aria-label="View full-screen — image 1 of 1, Scuff on the lip"></button></div>',
    );
    expect(html(<PhotoTile as="span">x</PhotoTile>)).toBe('<span class="thumb">x</span>');
    expect(html(<PhotoTag aria-hidden="true">Cover</PhotoTag>)).toBe('<span aria-hidden="true" class="thumb__tag">Cover</span>');
  });
});

describe("a filter link with nothing behind it", () => {
  it("is dimmed and says so, and is still a link that can be reached", () => {
    const off = html(<FilterLink href="/home?cat=engine" unavailable>Engine</FilterLink>);
    expect(off).toMatch(/^<a[^>]*aria-disabled="true"/);
    expect(off).toContain('href="/home?cat=engine"');
    expect(off).not.toContain("tabindex");
    expect(html(<FilterLink href="/home?cat=engine">Engine</FilterLink>)).not.toContain("aria-disabled");
  });
});
