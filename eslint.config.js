const js = require("@eslint/js");
const globals = require("globals");
const prettier = require("eslint-config-prettier");

module.exports = [
  {
    ignores: [
      "dist/**",
      "node_modules/**",
      "data/**",
      "backend/data/**",
      "*.min.js",
      "main.js",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.serviceworker,
      },
    },
    rules: {
      "no-constant-condition": "off",
      "no-empty": "warn",
      "no-prototype-builtins": "warn",
      "no-redeclare": "warn",
      "no-useless-escape": "off",
      "no-undef": "off",
      "no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["src/**/*.js"],
    ignores: ["src/public/**/*.js"],
    languageOptions: {
      sourceType: "module",
    },
  },
  {
    files: [
      "src/public/js/album-card-browser.js",
      "src/public/js/install-shared.js",
      "src/public/js/camino-art.js",
      "src/public/js/site-experience.js",
      "src/public/js/experience-numbers.js",
      "src/public/js/experience-motion.js",
      "src/public/js/site-menu.js",
      "src/public/js/canvas-avatar.js",
      "src/public/js/interface-icons.js",
      "src/public/js/reminder-control.js",
      "admin/users.js", "admin/studio.js", "admin/operations.js", "admin/sensitive-actions.js", "admin/visit-stats.js",
      "src/public/js/collect*.js",
      "src/public/js/personal-albums-view.js",
    ],
    languageOptions: { sourceType: "module" },
  },
  prettier,
];
