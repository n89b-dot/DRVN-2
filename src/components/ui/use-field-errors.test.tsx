// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Checkbox, TextField } from "./form";
import { useFieldErrors, type FieldErrors, type FieldWords } from "./use-field-errors";

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // The move to the first problem waits a frame; run it at once.
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
    run(0);
    return 0;
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function Join({
  onSent,
  words,
  check,
}: {
  onSent: () => void;
  words?: Partial<Record<string, FieldWords>>;
  check?: (data: FormData) => FieldErrors;
}) {
  const { errors, form } = useFieldErrors({ words, check });
  return (
    <form
      {...form}
      onSubmit={(event) => {
        form.onSubmit(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        onSent();
      }}
    >
      <TextField id="name" label="Name" name="name" required maxLength={20} error={errors.name} />
      <TextField id="email" label="Email" name="email" type="email" required error={errors.email} />
      <TextField id="password" label="Password" name="password" type="password" required minLength={8} error={errors.password} />
      <TextField id="days" label="Days" name="days" type="number" min={1} max={10} error={errors.days} />
      <Checkbox id="age" name="age" value="yes" required label="I'm 18 or over" error={errors.age} />
      <button type="submit">Send</button>
    </form>
  );
}

const form = () => host.querySelector("form")!;
const field = (name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const line = (id: string) => host.querySelector(`#${id}-err`)?.textContent ?? "";
const type = (name: string, value: string) =>
  act(() => {
    const input = field(name);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const send = () => act(() => form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

describe("a missing or wrong field shows DRVN's own line", () => {
  it("switches the browser's bubble off and keeps `required` for a screen reader", () => {
    act(() => root.render(<Join onSent={() => {}} />));
    expect(form().noValidate).toBe(true);
    expect(field("email").required).toBe(true);
    expect(field("email").type).toBe("email");
  });

  it("stops the send, says every problem under its field and moves to the first", () => {
    const sent = vi.fn();
    act(() => root.render(<Join onSent={sent} words={{ name: "Add your name.", age: "Confirm you're 18 or over to continue." }} />));
    send();
    expect(sent).not.toHaveBeenCalled();
    expect(line("name")).toBe("Add your name.");
    expect(line("email")).toBe("Enter your email address.");
    expect(line("password")).toBe("Enter your password.");
    expect(line("age")).toBe("Confirm you're 18 or over to continue.");
    // Each line is an alert tied to its control.
    expect(host.querySelector("#name-err")?.getAttribute("role")).toBe("alert");
    expect(field("name").getAttribute("aria-invalid")).toBe("true");
    expect(field("name").getAttribute("aria-describedby")).toContain("name-err");
    expect(document.activeElement).toBe(field("name"));
  });

  it("reads an email, a length and a range the same way in every browser", () => {
    act(() => root.render(<Join onSent={() => {}} />));
    type("name", "   ");
    type("email", "a@b");
    type("password", "short");
    type("days", "11");
    send();
    expect(line("name")).toBe("Fill this in.");
    expect(line("email")).toBe("That doesn't look like an email address.");
    expect(line("password")).toBe("Use at least 8 characters.");
    expect(line("days")).toBe("Enter 10 or less.");
  });

  it("takes a password exactly as typed: spaces are characters in it ", () => {
    const sent = vi.fn();
    act(() => root.render(<Join onSent={sent} />));
    type("name", "Ada");
    type("email", "ada@example.com");
    type("password", "        ");
    act(() => field("age").click());
    send();
    expect(line("password")).toBe("");
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("refuses an email whose domain has an empty part, as the server does", () => {
    act(() => root.render(<Join onSent={() => {}} />));
    for (const wrong of ["a@.example.com", "a@example.", "a@example..com"]) {
      type("email", wrong);
      send();
      expect(line("email"), wrong).toBe("That doesn't look like an email address.");
    }
    type("email", "a@mail.example.com");
    send();
    expect(line("email")).toBe("");
  });

  it("takes a field's line away when that field is changed, and no other", () => {
    act(() => root.render(<Join onSent={() => {}} />));
    send();
    type("email", "dana@example.com");
    expect(line("email")).toBe("");
    expect(line("name")).toBe("Fill this in.");
  });

  it("lets a form's own check say what the fields cannot, and sends when nothing is wrong", () => {
    const sent = vi.fn();
    const check = (data: FormData) => (data.get("name") === "taken" ? { name: "That name is taken." } : {});
    act(() => root.render(<Join onSent={sent} check={check} />));
    type("name", "taken");
    type("email", "dana@example.com");
    type("password", "long enough");
    act(() => field("age").click());
    send();
    expect(line("name")).toBe("That name is taken.");
    expect(sent).not.toHaveBeenCalled();
    type("name", "dana");
    send();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(line("name")).toBe("");
  });

  it("leaves a value put in past the field's length to the server, which has its own sentence", () => {
    const sent = vi.fn();
    act(() => root.render(<Join onSent={sent} />));
    // A browser stops typing at maxLength; only a script gets past it.
    type("name", "N".repeat(21));
    type("email", "dana@example.com");
    type("password", "long enough");
    act(() => field("age").click());
    send();
    expect(line("name")).toBe("");
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it("asks a control that checks itself, which then draws its own line", () => {
    const heard = vi.fn();
    act(() => root.render(<Join onSent={() => {}} />));
    field("days").setCustomValidity("Enter a year from 1900 to 2027.");
    field("days").addEventListener("invalid", heard);
    send();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(line("days")).toBe("Enter a year from 1900 to 2027.");
  });
});
