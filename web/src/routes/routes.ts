export type CaseRouteFilter = "attention" | "open" | "overdue" | "review" | "at-cdl" | "due-today" | "received-today" | "all";

export type AppRoute =
  | { name: "dashboard" }
  | { name: "cases"; filter?: CaseRouteFilter }
  | { name: "lab" }
  | { name: "doctors" }
  | { name: "executive-report" }
  | { name: "reports" }
  | { name: "caseproof" }
  | { name: "detail"; id: string }
  | { name: "new" }
  | { name: "edit"; id: string }
  | { name: "import" }
  | { name: "sync-review" }
  | { name: "device-records" }
  | { name: "patients"; selectedPatientId?: string }
  | { name: "tasks" }
  | { name: "settings" };
