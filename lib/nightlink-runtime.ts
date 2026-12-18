export function isProductionDeploy() {
  const runtime = globalThis as typeof globalThis & { Netlify?: { context?: { deploy?: { context?: string } } } };
  return (runtime.Netlify?.context?.deploy?.context ?? process.env.CONTEXT) === "production";
}
