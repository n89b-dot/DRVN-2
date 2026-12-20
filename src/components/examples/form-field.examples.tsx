import { Avatar, Button, FormField } from "@/components/ui";

import type { Example, ExampleMeta } from "./types";

export default { title: "Forms/FormField", component: FormField } satisfies ExampleMeta;

/** FormField is for controls the family doesn't cover: here, a photo picker. */
function PhotoPicker({ id, disabled = false }: { id: string; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-4">
      <Avatar size="lg" name="Kai Nakamura" />
      <Button id={id} variant="ghost" disabled={disabled}>
        Change photo
      </Button>
    </div>
  );
}

export const Default: Example = {
  name: "With a hint",
  render: () => (
    <FormField id="ex-formfield-hint" label="Profile photo" hint="Square works best. JPG or PNG up to 10 MB.">
      <PhotoPicker id="ex-formfield-hint" />
    </FormField>
  ),
};

export const Optional: Example = {
  name: "Optional, with a note at the end of the label",
  render: () => (
    <FormField
      id="ex-formfield-optional"
      label="Shop banner"
      optional
      labelEnd={<span>Shown on your shop page</span>}
    >
      <PhotoPicker id="ex-formfield-optional" />
    </FormField>
  ),
};

export const Checks: Example = {
  name: "A live check, then done",
  render: () => (
    <div className="grid gap-4">
      <FormField id="ex-formfield-status" label="Profile photo" status="Uploading…">
        <PhotoPicker id="ex-formfield-status" />
      </FormField>
      <FormField id="ex-formfield-ok" label="Profile photo" ok="Photo saved">
        <PhotoPicker id="ex-formfield-ok" />
      </FormField>
    </div>
  ),
};

export const ErrorAndDisabled: Example = {
  name: "With an error, and disabled",
  render: () => (
    <div className="grid gap-4">
      <FormField id="ex-formfield-error" label="Profile photo" error="That photo is over 10 MB. Choose a smaller one.">
        <PhotoPicker id="ex-formfield-error" />
      </FormField>
      <FormField id="ex-formfield-disabled" label="Profile photo" hint="Photos can be changed once your account is checked.">
        <PhotoPicker id="ex-formfield-disabled" disabled />
      </FormField>
    </div>
  ),
};
