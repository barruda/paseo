const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
const KNOWN_MAX = 1_500;

export const sameName = (a: string, b: string) => plain(a) === plain(b);

export const startsLike = (text: string, start: string) => plain(text).startsWith(plain(start));

/** The one thing called `wanted`: the same name first, then a single one that contains it. */
export function findNamed<T>(
  items: readonly T[],
  wanted: string,
  names: (item: T) => string[],
  where = "no celular",
): T {
  const key = plain(wanted);
  const named = items.map((item) => ({ item, names: names(item).map(plain) }));
  const exact = named.filter((entry) => entry.names.includes(key));
  const close = named.filter((entry) => entry.names.some((name) => key && name.includes(key)));
  const found = exact.length > 0 ? exact : close;
  if (found.length === 0) {
    const known = items.map((item) => names(item)[0]).join(", ");
    throw new Error(`Não achei "${wanted}" ${where}. Há: ${known.slice(0, KNOWN_MAX)}`);
  }
  if (found.length > 1)
    throw new Error(`Há ${found.length} opções para "${wanted}"; use o nome inteiro.`);
  return found[0].item;
}
