// Router stub (Wave 0). Wave 2 replaces this with the real router and SW registration.
const app = document.getElementById("app");

async function route(): Promise<void> {
  if (!app) return;
  if (location.pathname.startsWith("/console")) {
    const { mountConsole } = await import("./console/main");
    mountConsole(app);
    return;
  }
  const h1 = document.createElement("h1");
  h1.textContent = "Daniella Beltram Photography";
  app.replaceChildren(h1);
}

void route();
