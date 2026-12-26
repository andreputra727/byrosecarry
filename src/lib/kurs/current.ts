import "server-only";
import { cache } from "react";
import { currentKurs, toKursView } from "./engine";

/** Kurs untuk kerangka halaman, dibaca sekali per request (SPEC § 7.1: setiap halaman login dimuat). */
export const getKursView = cache(async () => toKursView(await currentKurs()));
