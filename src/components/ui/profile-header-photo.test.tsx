import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProfileHeader } from "./patterns";

/** The profile's lead slot (round 9, 20): a member's car leads, photo or not;
 *  a member with no car has no box. */
describe("the profile's car slot", () => {
  const slot = (html: string) => html.match(/data-testid="profile-photo"[\s\S]*?<\/div>/)?.[0] ?? null;

  it("a member with a car and no photo gets the grey block with the garage mark", () => {
    const html = renderToStaticMarkup(<ProfileHeader name="Kaito" hasCar />);
    expect(slot(html)).toContain('data-testid="no-photo"');
    expect(slot(html)).not.toContain("<img");
  });

  it("a member with no car gets no box", () => {
    expect(slot(renderToStaticMarkup(<ProfileHeader name="Kaito" />))).toBeNull();
  });

  it("a car photo leads when there is one", () => {
    expect(slot(renderToStaticMarkup(<ProfileHeader name="Kaito" hasCar carPhotoUrl="https://img.test/golf.jpg" />))).toContain("<img");
  });
});
