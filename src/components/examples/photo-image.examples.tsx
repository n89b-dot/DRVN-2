import { PhotoImage } from "@/components/ui";

import { PHOTO } from "./fixtures";
import type { Example, ExampleMeta } from "./types";

export default { title: "Photos/PhotoImage", component: PhotoImage } satisfies ExampleMeta;

export const Default: Example = {
  name: "A photo at its natural shape",
  render: () => (
    <div className="max-w-[360px]">
      <PhotoImage plain src={PHOTO.wheels} alt="Volk Racing TE37 18x9.5 +38, set of four" className="w-full rounded-field" />
    </div>
  ),
};

export const CannotBeShown: Example = {
  name: "No photo, and a member photo that can't be shown",
  render: () => (
    <div className="flex flex-wrap gap-4">
      <span className="relative block h-24 w-36 overflow-hidden rounded-field">
        <PhotoImage src={null} alt="No photo" fill sizes="144px" className="object-cover" />
      </span>
      <span className="relative block h-24 w-36 overflow-hidden rounded-field">
        {/* An unsigned member-photo link: the storage layer would refuse it,
            so the plate draws instead. The docs pages never report it. */}
        <PhotoImage
          src="https://example.supabase.co/storage/v1/object/public/car-images/00000000-0000-4000-8000-000000000000/unsigned.webp"
          alt="An unsigned member photo"
          fill
          sizes="144px"
          className="object-cover"
        />
      </span>
    </div>
  ),
};
