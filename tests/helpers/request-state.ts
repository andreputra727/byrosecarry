// Keadaan request palsu yang dibagi antara setup tes server dan helper.
export class NavigationError extends Error {
  constructor(
    readonly kind: "redirect" | "notFound" | "forbidden",
    readonly url?: string,
  ) {
    super(url ? `${kind}:${url}` : kind);
  }
}

export const request = {
  headers: new Headers(),
  cookies: new Map<string, string>(),
  /** Pengguna yang dianggap sedang login (null = tamu). */
  userId: null as number | null,
};
