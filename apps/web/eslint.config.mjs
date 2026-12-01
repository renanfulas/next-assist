import boundaries from "eslint-plugin-boundaries";
import parser from "@typescript-eslint/parser";

export default [
  {
    ignores: [".next/**", "node_modules/**", "*.tsbuildinfo"],
  },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        { type: "domain", pattern: "server/domain/**" },
        { type: "kernel", pattern: "server/kernel/**" },
        { type: "agent", pattern: "server/agent/**" },
        { type: "turno", pattern: "server/turno/**" },
        { type: "infra", pattern: "server/infra/**" },
        { type: "app", pattern: "app/**" },
        { type: "components", pattern: "components/**" },
      ],
    },
    rules: {
      "boundaries/element-types": [
        "error",
        {
          default: "allow",
          rules: [
            {
              from: "domain",
              disallow: ["kernel", "agent", "turno", "infra", "app", "components"],
            },
            { from: "kernel", disallow: ["agent", "turno", "infra", "app", "components"] },
          ],
        },
      ],
    },
  },
  {
    files: ["server/{domain,kernel}/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "next",
            "next/**",
            "@mastra/**",
            "drizzle-orm",
            "drizzle-orm/**",
            "pg",
            "react",
            "react/**",
            "@/server/infra/**",
            "@/server/turno/**",
            "@/server/agent/**",
            "../infra/**",
            "../../infra/**",
            "../turno/**",
            "../../turno/**",
            "../agent/**",
            "../../agent/**",
          ],
        },
      ],
    },
  },
];
