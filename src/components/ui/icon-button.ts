// Kelas tombol ikon saja (STYLE.md § 5, x-icon-button Laravel). Label wajib lewat aria-label dan title.
// Di HP area sentuhnya 44px (SPEC § 7.9).
const BASE = "btn shrink-0 p-0";

export const ICON_BUTTON = {
  ghost: `${BASE} btn-sm h-8 w-8 text-gray-500 hover:bg-blush hover:text-berry-700`,
  danger: `${BASE} btn-sm h-8 w-8 text-gray-500 hover:bg-red-50 hover:text-red-700`,
  outlineMd: `${BASE} h-10 w-10 border border-pinkmist/70 bg-white text-berry hover:bg-blush hover:text-berry-700`,
} as const;
