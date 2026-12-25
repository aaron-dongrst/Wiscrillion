import { settingsPresent } from "@/lib/settings";

// Read the settings on each request, not once at build time.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
    settings: settingsPresent(),
  });
}
