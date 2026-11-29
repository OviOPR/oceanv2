import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(72, "Password must be at most 72 characters."),
});
export type Credentials = z.infer<typeof credentialsSchema>;

export type AuthFormState = { error?: string; message?: string; email?: string } | undefined;

export function parseCredentials(
  formData: FormData,
): { ok: true; data: Credentials } | { ok: false; error: string } {
  const result = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, error: result.error.issues[0]?.message ?? "Invalid input." };
}
