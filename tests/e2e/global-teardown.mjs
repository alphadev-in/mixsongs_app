export default async function globalTeardown() {
  const mock = globalThis.__mixsongsMockSpotify;
  if (mock?.close) await mock.close();
}
