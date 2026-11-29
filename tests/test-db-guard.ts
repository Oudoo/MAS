const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres"]);

/**
 * The integration and end-to-end suites wipe and re-seed their database between
 * tests. Refuse to touch anything that is not a local database named *_test.
 */
export function assertDisposableTestDatabase(url: string): void {
  const parsed = new URL(url);
  const name = parsed.pathname.replace(/^\//, "");
  if (!LOCAL_HOSTS.has(parsed.hostname) || !name.endsWith("_test")) {
    throw new Error(`Refusing to run tests against "${parsed.hostname}/${name}". Use a local database whose name ends with _test (TEST_DATABASE_URL).`);
  }
}
