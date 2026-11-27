export type CaseRouteFilter = "attention" | "open" | "overdue" | "review" | "at-cdl" | "due-today" | "received-today" | "all";

export type AppRoute =
  | { name: "dashboard" }
  | { name: "cases"; filter?: CaseRouteFilter }
  | { name: "lab" }
  | { name: "doctors" }
  | { name: "executive-report" }
  | { name: "reports" }
  | { name: "caseproof"; view?: "home" | "internal-test" | "trial" | "reference" }
  | { name: "detail"; id: string }
  | { name: "new" }
  | { name: "edit"; id: string }
  | { name: "archived" }
  | { name: "archived-detail"; id: string }
  | { name: "import" }
  | { name: "sync-review" }
  | { name: "device-records" }
  | { name: "patients"; selectedPatientId?: string }
  | { name: "tasks" }
  | { name: "settings" }
  | { name: "privacy" }
  | { name: "terms" }
  | { name: "security" };

const caseFilters = new Set<CaseRouteFilter>([
  "attention",
  "open",
  "overdue",
  "review",
  "at-cdl",
  "due-today",
  "received-today",
  "all"
]);

export function routeFromLocation(pathname: string, search = ""): AppRoute {
  const normalizedPath = pathname.replace(/\/+$/u, "") || "/";
  const caseDetailMatch = normalizedPath.match(/^\/cases\/([^/]+)$/u);
  const caseEditMatch = normalizedPath.match(/^\/cases\/([^/]+)\/edit$/u);
  const archivedDetailMatch = normalizedPath.match(/^\/cases\/archived\/([^/]+)$/u);

  if (normalizedPath === "/cases/new") return { name: "new" };
  if (normalizedPath === "/cases/archived") return { name: "archived" };
  if (archivedDetailMatch) return { name: "archived-detail", id: decodeURIComponent(archivedDetailMatch[1]) };
  if (caseEditMatch) return { name: "edit", id: decodeURIComponent(caseEditMatch[1]) };
  if (caseDetailMatch) return { name: "detail", id: decodeURIComponent(caseDetailMatch[1]) };

  switch (normalizedPath) {
    case "/":
      return { name: "dashboard" };
    case "/cases": {
      const requestedFilter = new URLSearchParams(search).get("filter") as CaseRouteFilter | null;
      return requestedFilter && caseFilters.has(requestedFilter)
        ? { name: "cases", filter: requestedFilter }
        : { name: "cases" };
    }
    case "/lab":
      return { name: "lab" };
    case "/doctors":
      return { name: "doctors" };
    case "/reports":
      return { name: "reports" };
    case "/reports/executive":
      return { name: "executive-report" };
    case "/caseproof":
      return { name: "caseproof", view: "home" };
    case "/caseproof/trial":
      return { name: "caseproof", view: "trial" };
    case "/caseproof/internal-test":
      return { name: "caseproof", view: "internal-test" };
    case "/caseproof/reference":
      return { name: "caseproof", view: "reference" };
    case "/import":
      return { name: "import" };
    case "/sync-review":
      return { name: "sync-review" };
    case "/device-records":
      return { name: "device-records" };
    case "/patients": {
      const selectedPatientId = new URLSearchParams(search).get("patient");
      return selectedPatientId
        ? { name: "patients", selectedPatientId }
        : { name: "patients" };
    }
    case "/tasks":
      return { name: "tasks" };
    case "/settings":
      return { name: "settings" };
    case "/privacy":
      return { name: "privacy" };
    case "/terms":
      return { name: "terms" };
    case "/security":
      return { name: "security" };
    default:
      return { name: "dashboard" };
  }
}

export function pathForRoute(route: AppRoute): string {
  switch (route.name) {
    case "dashboard":
      return "/";
    case "cases":
      return route.filter ? `/cases?filter=${encodeURIComponent(route.filter)}` : "/cases";
    case "detail":
      return `/cases/${encodeURIComponent(route.id)}`;
    case "new":
      return "/cases/new";
    case "edit":
      return `/cases/${encodeURIComponent(route.id)}/edit`;
    case "archived":
      return "/cases/archived";
    case "archived-detail":
      return `/cases/archived/${encodeURIComponent(route.id)}`;
    case "lab":
      return "/lab";
    case "doctors":
      return "/doctors";
    case "executive-report":
      return "/reports/executive";
    case "reports":
      return "/reports";
    case "caseproof":
      return route.view === "internal-test"
        ? "/caseproof/internal-test"
        : route.view === "trial"
        ? "/caseproof/trial"
        : route.view === "reference"
          ? "/caseproof/reference"
          : "/caseproof";
    case "import":
      return "/import";
    case "sync-review":
      return "/sync-review";
    case "device-records":
      return "/device-records";
    case "patients":
      return route.selectedPatientId
        ? `/patients?patient=${encodeURIComponent(route.selectedPatientId)}`
        : "/patients";
    case "tasks":
      return "/tasks";
    case "settings":
      return "/settings";
    case "privacy":
      return "/privacy";
    case "terms":
      return "/terms";
    case "security":
      return "/security";
  }
}
