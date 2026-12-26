import { z } from "zod";

// Pesan mengikuti lang/id/validation.php versi Laravel. Dipakai di form (browser) dan di server action.

export type FieldErrors = Record<string, string>;

const isEmail = (value: string) => z.email().safeParse(value).success;

const name = z
  .string()
  .trim()
  .min(1, "Nama wajib diisi.")
  .max(255, "Nama tidak boleh lebih dari 255 karakter.");

const email = z
  .string()
  .trim()
  .min(1, "Email wajib diisi.")
  .refine((value) => value === value.toLowerCase(), "Email harus huruf kecil.")
  .refine(isEmail, "Email harus berupa alamat email yang valid.")
  .refine((value) => value.length <= 255, "Email tidak boleh lebih dari 255 karakter.");

const role = z.enum(["admin", "tim"], { error: "Role yang dipilih tidak valid." });

// Password tidak di-trim (sama dengan TrimStrings di Laravel).
const password = z.string();
const confirmation = z.string();

type PasswordRule = "required" | "confirmed" | "min";

function checkPassword(
  value: string,
  confirm: string,
  order: PasswordRule[],
  context: z.RefinementCtx,
  path = "password",
) {
  for (const rule of order) {
    const message =
      rule === "required" && value === ""
        ? "Password wajib diisi."
        : rule === "confirmed" && value !== confirm
          ? "Konfirmasi password tidak cocok."
          : rule === "min" && value.length < 8
            ? "Password minimal 8 karakter."
            : null;
    if (message) {
      context.addIssue({ code: "custom", message, path: [path] });
      return;
    }
  }
}

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email wajib diisi.")
    .refine(isEmail, "Email harus berupa alamat email yang valid."),
  password: z.string().min(1, "Password wajib diisi."),
  remember: z.boolean().default(false),
  next: z.string().optional(),
});
export type LoginInput = z.input<typeof loginSchema>;

export const userCreateSchema = z
  .object({ name, email, role, password, passwordConfirmation: confirmation })
  .superRefine((data, context) =>
    checkPassword(data.password, data.passwordConfirmation, ["required", "confirmed", "min"], context),
  );
export type UserCreateInput = z.input<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({
    name,
    email,
    role,
    isActive: z.boolean({ error: "Status akun harus benar atau salah." }),
    password,
    passwordConfirmation: confirmation,
  })
  .superRefine((data, context) => {
    // Password kosong berarti tidak diganti.
    if (data.password === "") return;
    checkPassword(data.password, data.passwordConfirmation, ["confirmed", "min"], context);
  });
export type UserUpdateInput = z.input<typeof userUpdateSchema>;

export const profileSchema = z.object({ name, email });
export type ProfileInput = z.input<typeof profileSchema>;

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Password saat ini wajib diisi."),
    password,
    passwordConfirmation: confirmation,
  })
  .superRefine((data, context) =>
    checkPassword(data.password, data.passwordConfirmation, ["required", "min", "confirmed"], context),
  );
export type PasswordChangeInput = z.input<typeof passwordChangeSchema>;

// Satu pesan per kolom: pelanggaran pertama, seperti Laravel.
export function firstErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  return errors;
}
