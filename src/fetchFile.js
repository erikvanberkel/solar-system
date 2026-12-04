// Files from the app's own folder, failing on an HTTP error rather than handing back the error page.

export async function fetchOk(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

export const fetchJson = async (url) => (await fetchOk(url)).json();
