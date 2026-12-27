module.exports = [
  {
    files: ["**/*.{js,jsx}"],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      "no-unreachable": "error",
      "no-dupe-keys": "error",
      "no-const-assign": "error",
      "no-undef": "error",
    },
  },
  {
    languageOptions: {
      globals: Object.fromEntries(
        "module require process __dirname fetch AbortController AbortSignal structuredClone console setInterval clearInterval document confirm"
          .split(" ")
          .map((key) => [key, "readonly"]),
      ),
    },
  },
];

