export default function Home() {
  const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local";

  return (
    <main>
      <h1>Wiscrillion</h1>
      <p>Version: {commit}</p>
    </main>
  );
}
