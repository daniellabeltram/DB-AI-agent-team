// Zod 4 probes `new Function("")` to choose its JIT parser. Under our CSP (`script-src 'self'`, no eval)
// that probe is blocked and logs a securitypolicyviolation on every page load. Turn the JIT off once.
// This must be the FIRST import in src/main.ts so it runs before any schema is created or parsed.
import { z } from "zod";

z.config({ jitless: true });
