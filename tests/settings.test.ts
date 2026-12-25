import { afterEach, expect, test, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { SETTING_NAMES, settingsPresent } from "@/lib/settings";

afterEach(() => vi.unstubAllEnvs());

test("missing and blank settings count as not set", () => {
  expect(settingsPresent({ SUPABASE_URL: "https://x.test", ANTHROPIC_API_KEY: " " })).toEqual({
    SUPABASE_URL: true,
    SUPABASE_SECRET_KEY: false,
    ANTHROPIC_API_KEY: false,
  });
});

test("the health check says settings are present without revealing them", async () => {
  for (const name of SETTING_NAMES) vi.stubEnv(name, `do-not-leak-${name}`);
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abcdef1234567890");

  const body = await GET().text();

  expect(body).not.toContain("do-not-leak");
  expect(JSON.parse(body)).toEqual({
    commit: "abcdef1",
    settings: { SUPABASE_URL: true, SUPABASE_SECRET_KEY: true, ANTHROPIC_API_KEY: true },
  });
});
