import { existsSync, readFileSync, rmSync } from "node:fs";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import CatalogPage from "@/app/(app)/catalog/page";
import { createCatalogItem, deleteCatalogItem, updateCatalogItem } from "@/app/(app)/catalog/actions";
import FactoryVisitsPage from "@/app/(app)/factory-visits/page";
import { createFactoryVisit, deleteFactoryVisit, updateFactoryVisit } from "@/app/(app)/factory-visits/actions";
import { GET as exportVisitsRoute } from "@/app/(app)/export/kunjungan-pabrik/route";
import { GET as photoRoute } from "@/app/storage/[folder]/[file]/route";
import { kategoriCounts, listCatalog, parseCatalogFilters } from "@/lib/catalog";
import { prisma } from "@/lib/db";
import { listVisits, parseVisitFilters, statusCounts } from "@/lib/factory-visits";
import { FLASH_COOKIE } from "@/lib/flash";
import { photoFile, photoUrl, uploadRoot } from "@/lib/photo";
import { todayWib } from "@/lib/validation/rules";
import { createUser } from "../helpers/factories";
import { request } from "../helpers/request-state";
import { actingAs, asGuest, navigationOf } from "../helpers/session";

let tim: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  rmSync(uploadRoot(), { recursive: true, force: true });
  await prisma.cacheEntry.create({ data: { key: "kurs:attempt-lock", value: "1", expiration: 2_000_000_000 } });
  tim = await createUser({ role: "tim", name: "Rina" });
  await actingAs(tim);
});

// ---------- bantuan ----------

const canvas = (width = 800, height = 600) =>
  sharp({ create: { width, height, channels: 3, background: "#d5306d" } });

/** JPEG seperti foto HP: EXIF berisi merek kamera dan lokasi GPS (koordinat fiktif). */
const jpegWithGps = () =>
  canvas()
    .jpeg()
    .withExif({
      IFD0: { Make: "KameraUji", Model: "HP Uji 1", Copyright: "Rahasia Lokasi" },
      IFD3: {
        GPSLatitudeRef: "S",
        GPSLatitude: "3/1 35/1 1234/100",
        GPSLongitudeRef: "E",
        GPSLongitude: "98/1 40/1 5678/100",
      },
    })
    .toBuffer();

const jpeg = () => canvas().jpeg().toBuffer();
const asFile = (bytes: Buffer | string, name: string, type: string) =>
  new File([typeof bytes === "string" ? bytes : new Uint8Array(bytes)], name, { type });

function form(fields: Record<string, string | File | undefined>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) data.append(key, value);
  return data;
}

/** Jalankan server action: kembalikan hasilnya (error validasi) atau navigasinya (redirect setelah simpan). */
async function run<T>(action: () => Promise<T>) {
  let result: T | undefined;
  const nav = await navigationOf(async () => {
    result = await action();
  });
  return { nav, result };
}

const onDisk = (relative: string | null | undefined) => {
  const full = photoFile(relative);
  return Boolean(full && existsSync(full));
};
const flash = () => request.cookies.get(FLASH_COOKIE);

const catalogFields = (override: Record<string, string | File | undefined> = {}) => ({
  kategori: "Tas",
  judul: "Tas Kulit Mini",
  supplier: "Toko Guangzhou",
  wechat: "gz_bags",
  harga_modal_yuan: "120",
  harga_jual_idr: "450000",
  link_china: "https://item.taobao.com/item.htm?id=123",
  hapus_foto: "0",
  ...override,
});

const visitFields = (override: Record<string, string | File | undefined> = {}) => ({
  kategori_industri: "Tekstil",
  status_negosiasi: "NEGOSIASI",
  nama_pabrik: "Guangzhou Silk Factory",
  wechat: "gz_silk_01",
  tanggal_visit: "2026-11-01",
  pic_user_id: String(tim.id),
  alamat: "Baiyun District, Guangzhou",
  moq: "500 pcs",
  catatan: "Kualitas bagus, bisa custom label.",
  hapus_foto: "0",
  ...override,
});

const catalogItem = (data: Partial<{ kategori: string; judul: string; supplier: string; wechat: string }> = {}) =>
  prisma.catalogItem.create({
    data: { kategori: "Tas", judul: "Tas Kulit Mini", hargaModalYuan: 120, hargaJualIdr: 450000, ...data },
  });

const visit = (data: Partial<{ namaPabrik: string; wechat: string; statusNegosiasi: string; catatan: string }> = {}) =>
  prisma.factoryVisit.create({
    data: {
      kategoriIndustri: "Tekstil",
      statusNegosiasi: "NEGOSIASI",
      namaPabrik: "Guangzhou Silk Factory",
      wechat: "gz_silk_01",
      tanggalVisit: new Date("2026-11-01T00:00:00Z"),
      catatan: "Kualitas bagus",
      ...data,
    },
  });

const catalogFilters = (params: Record<string, string> = {}) => parseCatalogFilters(params)!;
const visitFilters = (params: Record<string, string> = {}) => parseVisitFilters(params)!;

// ---------- Katalog ----------

describe("Katalog (SPEC § 6.13)", () => {
  it("1. tim bisa menambah barang dengan foto", async () => {
    const { nav } = await run(() =>
      createCatalogItem(form(catalogFields({ foto: asFile(readJpeg(), "tas.jpg", "image/jpeg") }))),
    );
    expect(nav).toMatchObject({ kind: "redirect", url: "/catalog" });
    expect(flash()).toBe('Barang "Tas Kulit Mini" ditambahkan ke katalog.');

    const item = await prisma.catalogItem.findFirstOrThrow();
    expect(item).toMatchObject({ judul: "Tas Kulit Mini", kategori: "Tas", supplier: "Toko Guangzhou", wechat: "gz_bags" });
    expect(item.hargaModalYuan.toFixed(2)).toBe("120.00");
    expect(item.hargaJualIdr?.toFixed(0)).toBe("450000");
    expect(item.foto).toMatch(/^katalog\/[A-Za-z0-9]{40}\.jpg$/);
    expect(onDisk(item.foto)).toBe(true);
  });

  it("2. data kartu katalog lengkap (kartu HTML diuji di e2e)", async () => {
    await catalogItem({ supplier: "Toko Guangzhou", wechat: "gz_bags" });
    const { rows, total } = await listCatalog(catalogFilters(), 1);
    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({ judul: "Tas Kulit Mini", supplier: "Toko Guangzhou", wechat: "gz_bags" });
    expect(Object.keys(rows[0]).sort()).toEqual(
      ["foto", "hargaJualIdr", "hargaModalYuan", "id", "judul", "kategori", "linkChina", "supplier", "wechat"].sort(),
    );
  });

  it("4. cari (judul, supplier, WeChat) dan filter kategori; 12 per halaman, terbaru dulu", async () => {
    await catalogItem();
    await catalogItem({ judul: "Sneakers Putih", kategori: "Sepatu", supplier: "Putian Shoes" });

    const judul = async (params: Record<string, string>) =>
      (await listCatalog(catalogFilters(params), 1)).rows.map((row) => row.judul);
    expect(await judul({ q: "putian" })).toEqual(["Sneakers Putih"]);
    expect(await judul({ q: "gz_" })).toEqual([]);
    expect(await judul({ kategori: "Tas" })).toEqual(["Tas Kulit Mini"]);

    for (let i = 0; i < 12; i++) await catalogItem({ judul: `Barang ${i}` });
    const page1 = await listCatalog(catalogFilters(), 1);
    expect(page1.total).toBe(14);
    expect(page1.rows).toHaveLength(12);
    expect(page1.rows[0].judul).toBe("Barang 11");
    expect((await listCatalog(catalogFilters(), 2)).rows).toHaveLength(2);
  });

  it("§ 9.7: _ dan % dicari sebagai karakter biasa", async () => {
    await catalogItem({ judul: "Kaos 100% katun" });
    await catalogItem({ judul: "Kaos biasa", wechat: "toko_kaos" });
    const judul = async (q: string) => (await listCatalog(catalogFilters({ q }), 1)).rows.map((row) => row.judul);
    expect(await judul("%")).toEqual(["Kaos 100% katun"]);
    expect(await judul("_")).toEqual(["Kaos biasa"]);
  });

  it("5. kolom wajib divalidasi dan tautan harus http atau https", async () => {
    const { nav, result } = await run(() =>
      createCatalogItem(form(catalogFields({ judul: "", harga_modal_yuan: "0", link_china: "javascript:alert(1)" }))),
    );
    expect(nav).toBeNull();
    expect(result?.errors).toEqual({
      judul: "Judul barang wajib diisi.",
      harga_modal_yuan: "Harga modal Yuan harus lebih dari 0.",
      link_china: "Tautan China harus berupa alamat web lengkap (diawali http:// atau https://).",
    });

    const more = await run(() =>
      createCatalogItem(
        form(
          catalogFields({
            kategori: "  ",
            harga_modal_yuan: "abc",
            harga_jual_idr: "-1",
            link_china: "ftp://contoh.test/a",
            wechat: "w".repeat(101),
          }),
        ),
      ),
    );
    expect(more.result?.errors).toEqual({
      kategori: "Kategori wajib diisi.",
      harga_modal_yuan: "Harga modal Yuan harus berupa angka.",
      harga_jual_idr: "Harga jual minimal 0.",
      link_china: "Tautan China harus berupa alamat web lengkap (diawali http:// atau https://).",
      wechat: "WeChat tidak boleh lebih dari 100 karakter.",
    });
    const big = await run(() =>
      createCatalogItem(form(catalogFields({ harga_modal_yuan: "1000000.01", harga_jual_idr: "10000000001" }))),
    );
    expect(big.result?.errors).toEqual({
      harga_modal_yuan: "Harga modal Yuan tidak boleh lebih dari 1000000.",
      harga_jual_idr: "Harga jual tidak boleh lebih dari 10000000000.",
    });
    expect(await prisma.catalogItem.count()).toBe(0);
  });

  it("6. file bukan gambar ditolak; isi file yang diperiksa, bukan nama atau tipe", async () => {
    const reject = async (file: File) =>
      (await run(() => createCatalogItem(form(catalogFields({ foto: file }))))).result?.errors.foto;

    expect(await reject(asFile("%PDF-1.4 bukan gambar", "virus.pdf", "application/pdf"))).toBe("File harus berupa gambar.");
    // Nama dan tipe mengaku JPG, isinya teks.
    expect(await reject(asFile("<?php echo 1; ?>", "foto.jpg", "image/jpeg"))).toBe("File harus berupa gambar.");
    // Gambar sungguhan tetapi bukan JPG/PNG/WEBP.
    expect(await reject(asFile(await canvas(20, 20).gif().toBuffer(), "a.gif", "image/gif"))).toBe(
      "Foto harus berformat JPG, PNG, atau WEBP.",
    );
    // Tanda tangan JPG tetapi isinya rusak.
    expect(await reject(asFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), "rusak.jpg", "image/jpeg"))).toBe(
      "File harus berupa gambar.",
    );
    // Lebih dari 2 MB (2048 KB).
    const bigJpeg = Buffer.concat([await jpeg(), Buffer.alloc(2048 * 1024)]);
    expect(await reject(asFile(bigJpeg, "besar.jpg", "image/jpeg"))).toBe("Ukuran foto maksimal 2 MB.");

    expect(await prisma.catalogItem.count()).toBe(0);
    expect(existsSync(uploadRoot())).toBe(false);
  });

  it("PNG dan WEBP diterima; nama file acak dengan ekstensi dari isi file", async () => {
    await run(() =>
      createCatalogItem(form(catalogFields({ foto: asFile(readPng(), "gambar.jpg", "image/jpeg") }))),
    );
    await run(() =>
      createCatalogItem(
        form(catalogFields({ judul: "B", foto: asFile(readWebp(), "gambar.png", "image/png") })),
      ),
    );
    const fotos = (await prisma.catalogItem.findMany({ orderBy: { id: "asc" } })).map((item) => item.foto);
    expect(fotos[0]).toMatch(/^katalog\/[A-Za-z0-9]{40}\.png$/);
    expect(fotos[1]).toMatch(/^katalog\/[A-Za-z0-9]{40}\.webp$/);
  });

  it("7. mengubah barang dan mengganti foto menghapus foto lama", async () => {
    await run(() => createCatalogItem(form(catalogFields({ foto: asFile(readJpeg(), "a.jpg", "image/jpeg") }))));
    const item = await prisma.catalogItem.findFirstOrThrow();
    const lama = item.foto;

    const { nav } = await run(() =>
      updateCatalogItem(
        String(item.id),
        form(catalogFields({ harga_modal_yuan: "130", foto: asFile(readJpeg(), "b.jpg", "image/jpeg") })),
      ),
    );
    expect(nav).toMatchObject({ kind: "redirect", url: "/catalog" });
    expect(flash()).toBe('Barang "Tas Kulit Mini" diperbarui.');

    const baru = await prisma.catalogItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(baru.hargaModalYuan.toFixed(2)).toBe("130.00");
    expect(baru.foto).not.toBe(lama);
    expect(onDisk(lama)).toBe(false);
    expect(onDisk(baru.foto)).toBe(true);
  });

  it("8. foto saja bisa dihapus (hapus_foto=1), dan tetap ada bila tidak dihapus", async () => {
    await run(() => createCatalogItem(form(catalogFields({ foto: asFile(readJpeg(), "a.jpg", "image/jpeg") }))));
    const item = await prisma.catalogItem.findFirstOrThrow();
    const foto = item.foto;

    await run(() => updateCatalogItem(String(item.id), form(catalogFields({ hapus_foto: "0" }))));
    expect((await prisma.catalogItem.findUniqueOrThrow({ where: { id: item.id } })).foto).toBe(foto);
    expect(onDisk(foto)).toBe(true);

    // Input file yang tidak dipilih tetap terkirim sebagai File 0 byte: bukan upload, foto tetap.
    for (const empty of [new File([], ""), new File([], "blob", { type: "application/octet-stream" })]) {
      const { nav } = await run(() => updateCatalogItem(String(item.id), form(catalogFields({ foto: empty }))));
      expect(nav).toMatchObject({ kind: "redirect", url: "/catalog" });
      expect((await prisma.catalogItem.findUniqueOrThrow({ where: { id: item.id } })).foto).toBe(foto);
    }

    await run(() => updateCatalogItem(String(item.id), form(catalogFields({ hapus_foto: "1" }))));
    expect((await prisma.catalogItem.findUniqueOrThrow({ where: { id: item.id } })).foto).toBeNull();
    expect(onDisk(foto)).toBe(false);
  });

  it("hapus_foto=1 bersama file baru: file baru disimpan, foto lama terhapus", async () => {
    await run(() => createCatalogItem(form(catalogFields({ foto: asFile(readJpeg(), "a.jpg", "image/jpeg") }))));
    const item = await prisma.catalogItem.findFirstOrThrow();
    await run(() =>
      updateCatalogItem(
        String(item.id),
        form(catalogFields({ hapus_foto: "1", foto: asFile(readJpeg(), "b.jpg", "image/jpeg") })),
      ),
    );
    const baru = await prisma.catalogItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(baru.foto).not.toBeNull();
    expect(onDisk(baru.foto)).toBe(true);
    expect(onDisk(item.foto)).toBe(false);
  });

  it("9. menghapus barang ikut menghapus fotonya", async () => {
    await run(() => createCatalogItem(form(catalogFields({ foto: asFile(readJpeg(), "a.jpg", "image/jpeg") }))));
    const item = await prisma.catalogItem.findFirstOrThrow();

    const { nav } = await run(() => deleteCatalogItem(String(item.id)));
    expect(nav).toMatchObject({ kind: "redirect", url: "/catalog" });
    expect(flash()).toBe('Barang "Tas Kulit Mini" dihapus dari katalog.');
    expect(await prisma.catalogItem.count()).toBe(0);
    expect(onDisk(item.foto)).toBe(false);
  });

  it("id yang tidak ada atau bukan angka dijawab 404", async () => {
    for (const id of ["999", "abc", "1;DROP"]) {
      expect(await navigationOf(() => updateCatalogItem(id, form(catalogFields())))).toMatchObject({ kind: "notFound" });
      expect(await navigationOf(() => deleteCatalogItem(id))).toMatchObject({ kind: "notFound" });
    }
  });

  it("10. tamu tidak bisa akses halaman maupun action", async () => {
    const item = await catalogItem();
    asGuest();
    const toLogin = { kind: "redirect", url: "/login" };
    expect(await navigationOf(() => CatalogPage({ searchParams: Promise.resolve({}) } as never))).toMatchObject(toLogin);
    expect(await navigationOf(() => createCatalogItem(form(catalogFields())))).toMatchObject(toLogin);
    expect(await navigationOf(() => updateCatalogItem(String(item.id), form(catalogFields())))).toMatchObject(toLogin);
    expect(await navigationOf(() => deleteCatalogItem(String(item.id)))).toMatchObject(toLogin);
    expect(await prisma.catalogItem.count()).toBe(1);
  });

  it("filter tidak sah dialihkan ke halaman tanpa filter", async () => {
    expect(
      await navigationOf(() => CatalogPage({ searchParams: Promise.resolve({ q: "x".repeat(101) }) } as never)),
    ).toMatchObject({ kind: "redirect", url: "/catalog" });
  });
});

// ---------- Kunjungan pabrik ----------

describe("Kunjungan pabrik (SPEC § 6.14)", () => {
  it("1. tim bisa mencatat kunjungan dengan foto", async () => {
    const { nav } = await run(() =>
      createFactoryVisit(form(visitFields({ foto: asFile(readJpeg(), "pabrik.jpg", "image/jpeg") }))),
    );
    expect(nav).toMatchObject({ kind: "redirect", url: "/factory-visits" });
    expect(flash()).toBe('Kunjungan ke "Guangzhou Silk Factory" dicatat.');

    const saved = await prisma.factoryVisit.findFirstOrThrow();
    expect(saved).toMatchObject({ namaPabrik: "Guangzhou Silk Factory", moq: "500 pcs", picUserId: tim.id });
    expect(saved.tanggalVisit.toISOString().slice(0, 10)).toBe("2026-11-01");
    expect(saved.foto).toMatch(/^pabrik\/[A-Za-z0-9]{40}\.jpg$/);
    expect(onDisk(saved.foto)).toBe(true);
  });

  it("2. daftar kunjungan memuat semua informasi, termasuk nama PIC", async () => {
    await run(() => createFactoryVisit(form(visitFields())));
    const { rows } = await listVisits(visitFilters(), 1);
    expect(rows[0]).toMatchObject({
      namaPabrik: "Guangzhou Silk Factory",
      kategoriIndustri: "Tekstil",
      statusNegosiasi: "NEGOSIASI",
      wechat: "gz_silk_01",
      moq: "500 pcs",
      alamat: "Baiyun District, Guangzhou",
      catatan: "Kualitas bagus, bisa custom label.",
      pic: { name: "Rina" },
    });
  });

  it("3. cari nama, WeChat, catatan, dan filter status", async () => {
    await visit();
    await visit({ namaPabrik: "Yiwu Toys", wechat: "yiwu_toy", statusNegosiasi: "DEAL", catatan: "Mainan anak" });
    const nama = async (params: Record<string, string>) =>
      (await listVisits(visitFilters(params), 1)).rows.map((row) => row.namaPabrik);

    for (const q of ["yiwu", "yiwu_toy", "mainan"]) expect(await nama({ q }), q).toEqual(["Yiwu Toys"]);
    expect(await nama({ status_negosiasi: "NEGOSIASI" })).toEqual(["Guangzhou Silk Factory"]);
    // § 9.7: "_" bukan wildcard
    await visit({ namaPabrik: "Pabrik Tanpa Garis", wechat: "abc" });
    expect(await nama({ q: "_" })).toEqual(["Yiwu Toys", "Guangzhou Silk Factory"]);
  });

  it("urut tanggal visit lalu id terbaru, 12 per halaman", async () => {
    for (let i = 1; i <= 13; i++) {
      await prisma.factoryVisit.create({
        data: {
          kategoriIndustri: "X",
          statusNegosiasi: "SURVEI",
          namaPabrik: `P${i}`,
          tanggalVisit: new Date(`2026-10-${String((i % 3) + 1).padStart(2, "0")}T00:00:00Z`),
        },
      });
    }
    const page1 = await listVisits(visitFilters(), 1);
    expect(page1.total).toBe(13);
    expect(page1.rows.slice(0, 4).map((row) => row.namaPabrik)).toEqual(["P11", "P8", "P5", "P2"]);
    expect((await listVisits(visitFilters(), 2)).rows).toHaveLength(1);
  });

  it("4. validasi berjalan", async () => {
    const besok = todayWib(new Date(Date.now() + 2 * 86_400_000));
    const { nav, result } = await run(() =>
      createFactoryVisit(
        form(visitFields({ nama_pabrik: "", status_negosiasi: "NGAWUR", tanggal_visit: besok, pic_user_id: "9999" })),
      ),
    );
    expect(nav).toBeNull();
    expect(result?.errors).toEqual({
      nama_pabrik: "Nama pabrik wajib diisi.",
      status_negosiasi: "Status negosiasi yang dipilih tidak valid.",
      tanggal_visit: "Tanggal visit tidak boleh di masa depan.",
      pic_user_id: "PIC yang dipilih tidak valid.",
    });

    const more = await run(() =>
      createFactoryVisit(
        form(
          visitFields({
            kategori_industri: "",
            status_negosiasi: "",
            tanggal_visit: "2026-02-30",
            pic_user_id: "satu",
            moq: "m".repeat(101),
            catatan: "c".repeat(5001),
          }),
        ),
      ),
    );
    expect(more.result?.errors).toEqual({
      kategori_industri: "Kategori industri wajib diisi.",
      status_negosiasi: "Status negosiasi wajib diisi.",
      tanggal_visit: "Tanggal visit bukan tanggal yang valid.",
      pic_user_id: "PIC harus bilangan bulat.",
      moq: "MOQ tidak boleh lebih dari 100 karakter.",
      catatan: "Catatan tidak boleh lebih dari 5000 karakter.",
    });
    const kosong = await run(() => createFactoryVisit(form(visitFields({ tanggal_visit: "" }))));
    expect(kosong.result?.errors).toEqual({ tanggal_visit: "Tanggal visit wajib diisi." });

    // Hari ini (WIB) boleh, PIC boleh kosong.
    const ok = await run(() => createFactoryVisit(form(visitFields({ tanggal_visit: todayWib(), pic_user_id: "" }))));
    expect(ok.nav).toMatchObject({ kind: "redirect", url: "/factory-visits" });
    expect((await prisma.factoryVisit.findFirstOrThrow()).picUserId).toBeNull();
  });

  it("5. kunjungan bisa diubah dan dihapus (foto ikut terhapus)", async () => {
    await run(() => createFactoryVisit(form(visitFields({ foto: asFile(readJpeg(), "a.jpg", "image/jpeg") }))));
    const saved = await prisma.factoryVisit.findFirstOrThrow();

    const update = await run(() => updateFactoryVisit(String(saved.id), form(visitFields({ status_negosiasi: "DEAL" }))));
    expect(update.nav).toMatchObject({ kind: "redirect", url: "/factory-visits" });
    expect(flash()).toBe('Kunjungan "Guangzhou Silk Factory" diperbarui.');
    expect((await prisma.factoryVisit.findUniqueOrThrow({ where: { id: saved.id } })).statusNegosiasi).toBe("DEAL");
    expect(onDisk(saved.foto)).toBe(true);

    const del = await run(() => deleteFactoryVisit(String(saved.id)));
    expect(del.nav).toMatchObject({ kind: "redirect", url: "/factory-visits" });
    expect(flash()).toBe('Kunjungan "Guangzhou Silk Factory" dihapus.');
    expect(await prisma.factoryVisit.count()).toBe(0);
    expect(onDisk(saved.foto)).toBe(false);
  });

  it("tamu tidak bisa akses halaman maupun action; filter tidak sah dialihkan", async () => {
    const saved = await visit();
    expect(
      await navigationOf(() =>
        FactoryVisitsPage({ searchParams: Promise.resolve({ status_negosiasi: "NGAWUR" }) } as never),
      ),
    ).toMatchObject({ kind: "redirect", url: "/factory-visits" });

    asGuest();
    const toLogin = { kind: "redirect", url: "/login" };
    expect(await navigationOf(() => FactoryVisitsPage({ searchParams: Promise.resolve({}) } as never))).toMatchObject(
      toLogin,
    );
    expect(await navigationOf(() => createFactoryVisit(form(visitFields())))).toMatchObject(toLogin);
    expect(await navigationOf(() => updateFactoryVisit(String(saved.id), form(visitFields())))).toMatchObject(toLogin);
    expect(await navigationOf(() => deleteFactoryVisit(String(saved.id)))).toMatchObject(toLogin);
    expect(await prisma.factoryVisit.count()).toBe(1);
  });
});

// ---------- Pil, hapus foto, ekspor ----------

describe("Pil filter dan foto (SPEC § 6.15 no. 3, 4, 7)", () => {
  it("3. pil kategori katalog berisi jumlah yang benar, urut nama", async () => {
    await catalogItem({ kategori: "Tas", judul: "A" });
    await catalogItem({ kategori: "Tas", judul: "B" });
    await catalogItem({ kategori: "Sepatu", judul: "C" });
    expect(await kategoriCounts()).toEqual([
      { kategori: "Sepatu", count: 1 },
      { kategori: "Tas", count: 2 },
    ]);
  });

  it("4. pil status negosiasi berisi jumlah yang benar, termasuk status kosong, dan mengikuti pencarian", async () => {
    for (const [i, status] of ["DEAL", "DEAL", "SURVEI"].entries()) {
      await visit({ namaPabrik: `P${i}`, statusNegosiasi: status });
    }
    expect(await statusCounts(null)).toEqual({
      total: 3,
      perStatus: [
        { status: "SURVEI", count: 1 },
        { status: "NEGOSIASI", count: 0 },
        { status: "DEAL", count: 2 },
        { status: "TIDAK_LANJUT", count: 0 },
      ],
    });
    expect((await statusCounts("P2")).total).toBe(1);
  });

  it("7. foto kunjungan hilang dari database dan disk saat disimpan dengan hapus foto, dan tetap ada bila tidak", async () => {
    const fields = { kategori_industri: "Tekstil", status_negosiasi: "SURVEI", nama_pabrik: "Pabrik A", tanggal_visit: "2026-11-01" };
    await run(() => createFactoryVisit(form({ ...fields, foto: asFile(readJpeg(), "p.jpg", "image/jpeg") })));
    const saved = await prisma.factoryVisit.findFirstOrThrow();
    expect(onDisk(saved.foto)).toBe(true);

    await run(() => updateFactoryVisit(String(saved.id), form({ ...fields, hapus_foto: "0" })));
    expect((await prisma.factoryVisit.findUniqueOrThrow({ where: { id: saved.id } })).foto).toBe(saved.foto);

    await run(() => updateFactoryVisit(String(saved.id), form({ ...fields, hapus_foto: "1" })));
    expect((await prisma.factoryVisit.findUniqueOrThrow({ where: { id: saved.id } })).foto).toBeNull();
    expect(onDisk(saved.foto)).toBe(false);
  });
});

describe("Ekspor kunjungan pabrik (SPEC § 6.12 no. 4, 7)", () => {
  async function sheet(url: string) {
    const response = await exportVisitsRoute(new Request(url));
    expect(response.headers.get("content-disposition")).toMatch(/kunjungan-pabrik_\d{4}-\d{2}-\d{2}_\d{6}\.xlsx/);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(await response.arrayBuffer()) as never);
    const ws = book.getWorksheet("Kunjungan Pabrik")!;
    const rows: unknown[][] = [];
    ws.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    return rows;
  }

  it("4. ekspor mengikuti pencarian, urut tanggal visit terbaru, kolom sesuai SPEC § 7.3", async () => {
    await prisma.factoryVisit.create({
      data: {
        kategoriIndustri: "Tekstil",
        statusNegosiasi: "DEAL",
        namaPabrik: "Guangzhou Silk",
        wechat: "gz_silk",
        tanggalVisit: new Date("2026-11-01T00:00:00Z"),
        picUserId: tim.id,
        moq: "500 pcs",
      },
    });
    await prisma.factoryVisit.create({
      data: {
        kategoriIndustri: "Mainan",
        statusNegosiasi: "SURVEI",
        namaPabrik: "Yiwu Toys",
        tanggalVisit: new Date("2026-10-01T00:00:00Z"),
      },
    });

    const all = await sheet("http://localhost:3000/export/kunjungan-pabrik");
    expect(all[0]).toEqual([
      "Tanggal Visit",
      "Nama Pabrik",
      "Kategori Industri",
      "Status Negosiasi",
      "WeChat",
      "PIC",
      "MOQ",
      "Alamat",
      "Catatan Survei",
    ]);
    expect(all).toHaveLength(3);
    expect(all[1].slice(0, 7)).toEqual(["2026-11-01", "Guangzhou Silk", "Tekstil", "Deal", "gz_silk", "Rina", "500 pcs"]);

    const filtered = await sheet("http://localhost:3000/export/kunjungan-pabrik?q=yiwu");
    expect(filtered).toHaveLength(2);
    expect(filtered[1][1]).toBe("Yiwu Toys");

    const byStatus = await sheet("http://localhost:3000/export/kunjungan-pabrik?status_negosiasi=DEAL");
    expect(byStatus.map((row) => row[1])).toEqual(["Nama Pabrik", "Guangzhou Silk"]);
  });

  it("filter tidak sah dialihkan; 7. tamu tidak bisa mengekspor", async () => {
    expect(
      await navigationOf(() => exportVisitsRoute(new Request("http://localhost:3000/export/kunjungan-pabrik?status_negosiasi=X"))),
    ).toMatchObject({ kind: "redirect", url: "/factory-visits" });
    asGuest();
    expect(
      await navigationOf(() => exportVisitsRoute(new Request("http://localhost:3000/export/kunjungan-pabrik"))),
    ).toMatchObject({ kind: "redirect", url: "/login" });
  });
});

// ---------- Keamanan foto ----------

describe("Foto: EXIF dibuang, hanya setelah login (SPEC § 7.4, § 9.9)", () => {
  it("EXIF (termasuk lokasi GPS) dari foto upload dibuang", async () => {
    const original = await jpegWithGps();
    const meta = await sharp(original).metadata();
    expect(meta.exif).toBeDefined();
    expect(original.includes(Buffer.from("Rahasia Lokasi"))).toBe(true);

    await run(() => createCatalogItem(form(catalogFields({ foto: asFile(original, "hp.jpg", "image/jpeg") }))));
    await run(() => createFactoryVisit(form(visitFields({ foto: asFile(original, "hp.jpg", "image/jpeg") }))));

    for (const foto of [(await prisma.catalogItem.findFirstOrThrow()).foto, (await prisma.factoryVisit.findFirstOrThrow()).foto]) {
      const stored = readFileSync(photoFile(foto)!);
      const storedMeta = await sharp(stored).metadata();
      expect(storedMeta.exif, foto!).toBeUndefined();
      expect(storedMeta.xmp).toBeUndefined();
      expect(storedMeta.iptc).toBeUndefined();
      expect(stored.includes(Buffer.from("Exif\0\0"))).toBe(false);
      expect(stored.includes(Buffer.from("KameraUji"))).toBe(false);
      expect(stored.includes(Buffer.from("Rahasia Lokasi"))).toBe(false);
      // Tetap gambar yang sama ukurannya.
      expect([storedMeta.format, storedMeta.width, storedMeta.height]).toEqual(["jpeg", 800, 600]);
    }
  });

  it("GPS benar-benar ada di file asli dan hilang di file tersimpan (dibaca dari blok EXIF)", async () => {
    const original = await jpegWithGps();
    // Tag 0x8825 = GPSInfo, ditulis big-endian (MM) atau little-endian (II) tergantung kamera.
    const gpsIn = (exif: Buffer | undefined) =>
      Boolean(exif && (exif.includes(Buffer.from([0x88, 0x25])) || exif.includes(Buffer.from([0x25, 0x88]))));
    expect(gpsIn((await sharp(original).metadata()).exif)).toBe(true);

    await run(() => createCatalogItem(form(catalogFields({ foto: asFile(original, "hp.jpg", "image/jpeg") }))));
    const stored = readFileSync(photoFile((await prisma.catalogItem.findFirstOrThrow()).foto)!);
    expect(gpsIn((await sharp(stored).metadata()).exif)).toBe(false);
  });

  it("arah foto dari EXIF diterapkan sebelum metadata dibuang (foto HP tidak terbalik)", async () => {
    const rotated = await canvas(800, 600).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect((await sharp(rotated).metadata()).orientation).toBe(6);

    await run(() => createCatalogItem(form(catalogFields({ foto: asFile(rotated, "hp.jpg", "image/jpeg") }))));
    const storedMeta = await sharp(readFileSync(photoFile((await prisma.catalogItem.findFirstOrThrow()).foto)!)).metadata();
    expect(storedMeta.orientation).toBeUndefined();
    expect([storedMeta.width, storedMeta.height]).toEqual([600, 800]);
  });

  it("foto tidak bisa dibuka tanpa login; setelah login tersaji sebagai gambar", async () => {
    await run(() => createCatalogItem(form(catalogFields({ foto: asFile(readJpeg(), "a.jpg", "image/jpeg") }))));
    const foto = (await prisma.catalogItem.findFirstOrThrow()).foto!;
    const [folder, file] = foto.split("/");
    const get = () =>
      photoRoute(new Request(`http://localhost:3000/storage/${foto}`), { params: Promise.resolve({ folder, file }) });

    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(Buffer.from(await response.arrayBuffer()).equals(readFileSync(photoFile(foto)!))).toBe(true);

    asGuest();
    expect(await navigationOf(get)).toMatchObject({ kind: "redirect", url: "/login" });
  });

  it("path tidak sah atau file tidak ada dijawab 404, tanpa keluar dari folder foto", async () => {
    for (const [folder, file] of [
      ["katalog", "tidak-ada.jpg"],
      ["katalog", "..%2F..%2F.env"],
      ["..", "package.json"],
      ["katalog", "a.txt"],
      ["lain", "a.jpg"],
    ]) {
      const response = await photoRoute(new Request(`http://localhost:3000/storage/${folder}/${file}`), {
        params: Promise.resolve({ folder, file }),
      });
      expect(response.status, `${folder}/${file}`).toBe(404);
    }
    expect(photoFile("katalog/../../.env")).toBeNull();
    expect(photoFile("../katalog/a.jpg")).toBeNull();
  });

  it("6.17 no. 5: URL foto relatif terhadap alamat yang sedang dibuka (bukan alamat tetap)", () => {
    expect(photoUrl("katalog/tas.jpg")).toBe("/storage/katalog/tas.jpg");
    expect(photoUrl(null)).toBeNull();
    expect(photoUrl("katalog/../x.jpg")).toBeNull();
  });
});

// Gambar contoh dibuat sekali, sinkron dipakai di banyak tes.
let samples: { jpeg: Buffer; png: Buffer; webp: Buffer };
beforeEach(async () => {
  samples ??= {
    jpeg: await jpeg(),
    png: await canvas(40, 30).png().toBuffer(),
    webp: await canvas(40, 30).webp().toBuffer(),
  };
});
const readJpeg = () => samples.jpeg;
const readPng = () => samples.png;
const readWebp = () => samples.webp;
