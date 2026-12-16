import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Alert } from "./alert";
import { Badge } from "./badge";

describe("Alert and Badge tones beyond live and ok", () => {
  it("Alert warn paints the warn plate, not the live one", () => {
    const html = renderToStaticMarkup(
      <Alert tone="warn" title="Payouts verifying" role="status">
        Held balance
      </Alert>,
    );
    expect(html).toContain("alert--warn");
    expect(html).not.toContain("alert--live");
    expect(html).toContain('role="status"');
  });

  it("Badge warn, info and danger map to the chip classes the stylesheet defines", () => {
    expect(renderToStaticMarkup(<Badge tone="warn">Verifying</Badge>)).toContain("chip--warn");
    expect(renderToStaticMarkup(<Badge tone="info">Note</Badge>)).toContain("chip--info");
    expect(renderToStaticMarkup(<Badge tone="danger">Restricted</Badge>)).toContain("chip--danger");
  });
});
