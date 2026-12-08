import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");

function tryResolveTs(candidate) {
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const full = candidate + ext;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return pathToFileURL(full).href;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const rel = specifier.slice(2);
    const resolved = tryResolveTs(path.join(ROOT, "src", rel));
    if (resolved) {
      return { url: resolved, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".") && context.parentURL?.startsWith("file://")) {
    const parentDir = path.dirname(new URL(context.parentURL).pathname);
    const resolved = tryResolveTs(path.resolve(parentDir, specifier));
    if (resolved) {
      return { url: resolved, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}
