import { type ESLint, Linter } from "eslint";
import { describe, expect, it } from "vitest";

import drvnGovernance from "../../eslint-rules/drvn-governance.mjs";

function lintCode(code: string, filename: string, ruleName: string) {
  const linter = new Linter({ configType: "flat" });
  return linter.verify(
    code,
    [
      {
        files: ["**/*.{js,jsx,ts,tsx}"],
        languageOptions: {
          ecmaVersion: 2022,
          sourceType: "module",
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { drvn: drvnGovernance as unknown as ESLint.Plugin },
        rules: { [`drvn/${ruleName}`]: "error" },
      },
    ],
    filename,
  );
}

describe("drvn custom ESLint governance rules", () => {
  it("drvn/no-removed-product-routes blocks /explore, /posts, and /api/explore links and redirects", () => {
    const file = "src/app/(discover)/home/page.tsx";
    expect(lintCode('const a = <Link href="/explore">Explore</Link>;', file, "no-removed-product-routes")).toHaveLength(1);
    expect(lintCode('const a = <a href="/posts/123">Post</a>;', file, "no-removed-product-routes")).toHaveLength(1);
    expect(lintCode('redirect("/explore?q=turbo");', file, "no-removed-product-routes")).toHaveLength(1);
    expect(lintCode('router.push("/api/explore/suggest");', file, "no-removed-product-routes")).toHaveLength(1);
    expect(lintCode('const a = <Link href="/marketplace">Parts</Link>;', file, "no-removed-product-routes")).toHaveLength(0);
    expect(lintCode('const a = <Link href="/explore">Docs ref</Link>;', "src/app/(docs)/docs/page.tsx", "no-removed-product-routes")).toHaveLength(0);
  });

  it("drvn/no-hardcoded-hex blocks arbitrary hex utilities and inline style hex colors", () => {
    const file = "src/app/(product)/garage/page.tsx";
    expect(lintCode('const a = <div className="bg-[#ff0000] p-4" />;', file, "no-hardcoded-hex")).toHaveLength(1);
    expect(lintCode('const a = <div style={{ color: "#20232a" }} />;', file, "no-hardcoded-hex")).toHaveLength(1);
    expect(lintCode('const a = <div className="bg-tile text-ink" style={{ color: "var(--ink)" }} />;', file, "no-hardcoded-hex")).toHaveLength(0);
    expect(lintCode('const a = <div style={{ color: "#6b6e78" }} />;', "src/app/global-error.tsx", "no-hardcoded-hex")).toHaveLength(0);
  });

  it("drvn/no-banned-visual-utilities blocks Tailwind gradients and drop shadows", () => {
    const file = "src/components/ui/card.tsx";
    expect(lintCode('const a = <div className="shadow-md p-4" />;', file, "no-banned-visual-utilities")).toHaveLength(1);
    expect(lintCode('const a = <div className="bg-gradient-to-r from-ink to-dim" />;', file, "no-banned-visual-utilities")).toHaveLength(1);
    expect(lintCode('const a = <div className="tile p-4" />;', file, "no-banned-visual-utilities")).toHaveLength(0);
  });

  it("drvn/no-bare-controls refuses bare form controls in page code and allows them in the shared components", () => {
    const page = "src/app/(product)/garage/page.tsx";
    expect(lintCode('const a = <button type="button">Go</button>;', page, "no-bare-controls")).toHaveLength(1);
    expect(lintCode('const a = <input name="q" />;', page, "no-bare-controls")).toHaveLength(1);
    expect(lintCode('const a = <input type="hidden" name="id" value="1" />;', page, "no-bare-controls")).toHaveLength(1);
    expect(lintCode("const a = <select><option /></select>;", "src/features/marketplace/x.tsx", "no-bare-controls")).toHaveLength(1);
    expect(lintCode("const a = <textarea />;", page, "no-bare-controls")).toHaveLength(1);
    expect(lintCode("const a = <motion.button />;", page, "no-bare-controls")).toHaveLength(1);
    expect(lintCode('const a = <Button type="submit">Go</Button>;', page, "no-bare-controls")).toHaveLength(0);
    expect(lintCode('const a = <PlainInput name="q" />;', page, "no-bare-controls")).toHaveLength(0);
    expect(lintCode('const a = <button type="button">Go</button>;', "src/components/ui/button.tsx", "no-bare-controls")).toHaveLength(0);
    expect(lintCode('const a = <input name="q" />;', "src/components/commerce/deal.tsx", "no-bare-controls")).toHaveLength(0);
    expect(lintCode('const a = <button type="button">Go</button>;', "src/app/(docs)/docs/page.tsx", "no-bare-controls")).toHaveLength(0);
  });

  it("drvn/no-server-imports-in-components blocks server actions and DB/Stripe imports in ui/commerce", () => {
    const uiFile = "src/components/ui/widget.tsx";
    const commerceFile = "src/components/commerce/deal.tsx";
    const routeFile = "src/app/(product)/garage/actions.ts";
    expect(lintCode('"use server"; export async function save() {}', uiFile, "no-server-imports-in-components")).toHaveLength(1);
    expect(lintCode('import { createClient } from "@/lib/supabase/server";', commerceFile, "no-server-imports-in-components")).toHaveLength(1);
    expect(lintCode('import Stripe from "stripe";', commerceFile, "no-server-imports-in-components")).toHaveLength(1);
    expect(lintCode('"use server"; import { createClient } from "@/lib/supabase/server";', routeFile, "no-server-imports-in-components")).toHaveLength(0);
  });
});
