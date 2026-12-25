import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import Home from "@/app/page";

afterEach(() => vi.unstubAllEnvs());

test("the page shows which version is live", () => {
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abcdef1234567890");
  const html = renderToStaticMarkup(<Home />);
  expect(html).toContain("Wiscrillion");
  expect(html).toContain("abcdef1");
});
