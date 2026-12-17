/**
 * DRVN mechanical governance ESLint plugin.
 *
 * Checks rules that CLAUDE.md and DESIGN.md state in prose, so a breach
 * fails lint instead of waiting for a reader to notice:
 * - drvn/no-removed-product-routes: bans links/navigations to removed /explore, /posts, /api/explore routes
 * - drvn/no-hardcoded-hex: bans hardcoded hex colors in Tailwind arbitrary classes and inline style props
 * - drvn/no-banned-visual-utilities: bans Tailwind gradients and box-shadow utilities (DESIGN.md: blocks are told apart by colour, not shadows)
 * - drvn/no-server-imports-in-components: keeps server actions, Supabase server/admin clients, and Stripe out of src/components/{ui,commerce}
 * - drvn/no-bare-controls: page code draws no bare <button>, <input>, <select> or <textarea> (nor motion.button and kin); it uses the shared components
 */

const REMOVED_ROUTE_RE = /^\/(?:explore|posts|api\/explore)(?:\/|\?|#|$)/;
const ARBITRARY_HEX_RE =
  /(?:^|\s)(?:[a-z0-9:-]+:)?(?:bg|text|border|outline|ring|fill|stroke|from|via|to|decoration|accent|caret)-\[#[0-9a-fA-F]{3,8}\]/;
const HEX_LITERAL_RE = /#[0-9a-fA-F]{3,8}\b/;
const BANNED_VISUAL_UTILITY_RE =
  /(?:^|\s)(?:[a-z0-9:-]+:)?(?:bg-gradient-to-(?:t|tr|r|br|b|bl|l|tl)|bg-linear-to-(?:t|tr|r|br|b|bl|l|tl)|shadow-(?:2xs|xs|sm|md|lg|xl|2xl))(?=\s|$)/;

const FORBIDDEN_COMPONENT_IMPORTS = new Set([
  "@/lib/supabase/server",
  "@/lib/supabase/admin",
  "stripe",
  "server-only",
]);

function normalizePath(filename) {
  const p = String(filename || "").replaceAll("\\", "/");
  return p.startsWith("/") ? p : `/${p}`;
}

function isTestOrStory(filename) {
  return /\.(?:test|spec|stories)\.[cm]?[jt]sx?$/.test(filename);
}

function isDocsRoute(filename) {
  return filename.includes("/src/app/(docs)/");
}

function isHexExemptFile(filename) {
  return (
    isDocsRoute(filename) ||
    isTestOrStory(filename) ||
    filename.endsWith("/src/app/global-error.tsx") ||
    /\/(?:opengraph-image|twitter-image|icon|apple-icon)\.[cm]?[jt]sx?$/.test(filename) ||
    filename.includes("/src/lib/email/")
  );
}

function extractStaticStrings(node) {
  if (!node) return [];
  if (node.type === "Literal" && typeof node.value === "string") {
    return [node.value];
  }
  if (node.type === "TemplateLiteral") {
    return node.quasis.map((q) => q.value.cooked ?? q.value.raw ?? "");
  }
  if (node.type === "JSXExpressionContainer") {
    return extractStaticStrings(node.expression);
  }
  if (node.type === "ConditionalExpression") {
    return [
      ...extractStaticStrings(node.consequent),
      ...extractStaticStrings(node.alternate),
    ];
  }
  if (node.type === "LogicalExpression") {
    return [
      ...extractStaticStrings(node.left),
      ...extractStaticStrings(node.right),
    ];
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    return [
      ...extractStaticStrings(node.left),
      ...extractStaticStrings(node.right),
    ];
  }
  if (node.type === "CallExpression") {
    return node.arguments.flatMap(extractStaticStrings);
  }
  return [];
}

function firstStaticSegment(node) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "TemplateLiteral" && node.quasis.length > 0) {
    return node.quasis[0].value.cooked ?? node.quasis[0].value.raw ?? null;
  }
  if (node.type === "JSXExpressionContainer") {
    return firstStaticSegment(node.expression);
  }
  return null;
}

const noRemovedProductRoutes = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow links, router navigations, or redirects to removed /explore or /posts routes (Marketplace-First ruling).",
    },
    schema: [],
    messages: {
      removedRoute:
        "Route '{{route}}' was removed by the Marketplace-First ruling (docs/decisions/marketplace-first.md). Link to /marketplace, /home, /garage, or /sell instead.",
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    if (!filename.includes("/src/") || isDocsRoute(filename) || isTestOrStory(filename)) {
      return {};
    }

    function checkRouteNode(node) {
      const value = firstStaticSegment(node);
      if (value && REMOVED_ROUTE_RE.test(value.trim())) {
        context.report({
          node,
          messageId: "removedRoute",
          data: { route: value.trim() },
        });
      }
    }

    return {
      JSXAttribute(node) {
        if (node.name?.type === "JSXIdentifier" && node.name.name === "href" && node.value) {
          checkRouteNode(node.value);
        }
      },
      CallExpression(node) {
        if (
          node.callee.type === "Identifier" &&
          (node.callee.name === "redirect" || node.callee.name === "permanentRedirect") &&
          node.arguments[0]
        ) {
          checkRouteNode(node.arguments[0]);
        }
        if (
          node.callee.type === "MemberExpression" &&
          !node.callee.computed &&
          node.callee.property.type === "Identifier" &&
          (node.callee.property.name === "push" || node.callee.property.name === "replace") &&
          node.arguments[0]
        ) {
          const objName =
            node.callee.object.type === "Identifier" ? node.callee.object.name : "";
          if (/router/i.test(objName)) {
            checkRouteNode(node.arguments[0]);
          }
        }
      },
    };
  },
};

const noHardcodedHex = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow hardcoded hex colors in Tailwind arbitrary classes or inline style objects; use Livesheet CSS tokens.",
    },
    schema: [],
    messages: {
      arbitraryHex:
        "Hardcoded hex in className ('{{sample}}'). Use Livesheet tokens from src/app/styles/00-tokens-base.css.",
      inlineStyleHex:
        "Hardcoded hex in inline style ('{{sample}}'). Use var(--token) from src/app/styles/00-tokens-base.css.",
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    if (
      (!filename.includes("/src/app/") &&
        !filename.includes("/src/features/") &&
        !filename.includes("/src/components/")) ||
      isHexExemptFile(filename)
    ) {
      return {};
    }

    return {
      JSXAttribute(node) {
        if (node.name?.type !== "JSXIdentifier" || !node.value) return;

        if (node.name.name === "className") {
          for (const str of extractStaticStrings(node.value)) {
            const match = str.match(ARBITRARY_HEX_RE);
            if (match) {
              context.report({
                node: node.value,
                messageId: "arbitraryHex",
                data: { sample: match[0].trim() },
              });
            }
          }
        }

        if (
          node.name.name === "style" &&
          node.value.type === "JSXExpressionContainer" &&
          node.value.expression.type === "ObjectExpression"
        ) {
          for (const prop of node.value.expression.properties) {
            if (prop.type !== "Property") continue;
            for (const str of extractStaticStrings(prop.value)) {
              const match = str.match(HEX_LITERAL_RE);
              if (match) {
                context.report({
                  node: prop.value,
                  messageId: "inlineStyleHex",
                  data: { sample: match[0] },
                });
              }
            }
          }
        }
      },
    };
  },
};

const noBannedVisualUtilities = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow Tailwind gradient and box-shadow utilities; Livesheet separates surfaces by tone and uses --scrim for floating popovers.",
    },
    schema: [],
    messages: {
      bannedUtility:
        "Banned visual utility '{{utility}}' in className. Livesheet forbids gradients and generic drop shadows — separate surfaces by tone (paper/tile/tile-2) or use a CSS recipe with --scrim for popovers.",
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    if (
      (!filename.includes("/src/app/") &&
        !filename.includes("/src/features/") &&
        !filename.includes("/src/components/")) ||
      isDocsRoute(filename) ||
      isTestOrStory(filename)
    ) {
      return {};
    }

    return {
      JSXAttribute(node) {
        if (node.name?.type !== "JSXIdentifier" || node.name.name !== "className" || !node.value) {
          return;
        }
        for (const str of extractStaticStrings(node.value)) {
          const match = str.match(BANNED_VISUAL_UTILITY_RE);
          if (match) {
            context.report({
              node: node.value,
              messageId: "bannedUtility",
              data: { utility: match[0].trim() },
            });
          }
        }
      },
    };
  },
};

const noServerImportsInComponents = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Keep server actions, Supabase server/admin clients, and Stripe out of reusable UI/commerce components.",
    },
    schema: [],
    messages: {
      useServer:
        'Reusable components in src/components/{ui,commerce} must not declare "use server"; keep feature orchestration in src/app or src/features.',
      forbiddenImport:
        "Reusable components in src/components/{ui,commerce} must not import '{{source}}'; pass data/callbacks in as props from the route or feature.",
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    const inComponentLib =
      filename.includes("/src/components/ui/") ||
      filename.includes("/src/components/commerce/");
    if (!inComponentLib || isTestOrStory(filename)) {
      return {};
    }

    return {
      ExpressionStatement(node) {
        if (node.directive === "use server") {
          context.report({ node, messageId: "useServer" });
        }
      },
      ImportDeclaration(node) {
        const source = node.source?.value;
        if (typeof source === "string" && FORBIDDEN_COMPONENT_IMPORTS.has(source)) {
          context.report({
            node,
            messageId: "forbiddenImport",
            data: { source },
          });
        }
      },
    };
  },
};

const BARE_CONTROLS = new Set(["button", "input", "select", "textarea"]);

const noBareControls = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Page code uses the shared controls (Button, Pressable, TextField, Select, TextArea, Checkbox, Radio, PlainInput, PlainSelect, PlainTextArea, HiddenField) instead of bare form elements.",
    },
    schema: [],
    messages: {
      bareControl:
        "Bare <{{name}}> in page code: use the shared control from @/components/ui (Button / Pressable for a button; TextField, Select, TextArea, Checkbox, Radio for a labelled field; PlainInput / PlainSelect / PlainTextArea where no labelled field fits; HiddenField for a hidden value).",
    },
  },
  create(context) {
    const filename = normalizePath(context.filename);
    const inPageCode =
      filename.includes("/src/app/") ||
      filename.includes("/src/features/") ||
      filename.includes("/src/components/");
    if (
      !inPageCode ||
      filename.includes("/src/components/ui/") ||
      filename.includes("/src/components/commerce/") ||
      filename.includes("/src/components/examples/") ||
      isDocsRoute(filename) ||
      isTestOrStory(filename)
    ) {
      return {};
    }
    return {
      JSXOpeningElement(node) {
        const n = node.name;
        let name = null;
        if (n.type === "JSXIdentifier") name = n.name;
        else if (n.type === "JSXMemberExpression" && n.property.type === "JSXIdentifier") name = n.property.name;
        if (name && BARE_CONTROLS.has(name)) {
          context.report({ node, messageId: "bareControl", data: { name } });
        }
      },
    };
  },
};

const drvnGovernancePlugin = {
  rules: {
    "no-bare-controls": noBareControls,
    "no-removed-product-routes": noRemovedProductRoutes,
    "no-hardcoded-hex": noHardcodedHex,
    "no-banned-visual-utilities": noBannedVisualUtilities,
    "no-server-imports-in-components": noServerImportsInComponents,
  },
};

export default drvnGovernancePlugin;
