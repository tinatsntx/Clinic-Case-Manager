export type AppRoute =
  | { name: "dashboard" }
  | { name: "cases" }
  | { name: "doctors" }
  | { name: "reports" }
  | { name: "detail"; id: string }
  | { name: "new" }
  | { name: "edit"; id: string }
  | { name: "import" };
