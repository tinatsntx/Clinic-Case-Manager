export type AppRoute =
  | { name: "dashboard" }
  | { name: "cases" }
  | { name: "doctors" }
  | { name: "detail"; id: string }
  | { name: "new" }
  | { name: "edit"; id: string }
  | { name: "import" };
