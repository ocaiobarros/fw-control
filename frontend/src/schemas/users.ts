import { z } from 'zod';

// NIST SP 800-63B-aligned client hints (backend enforces the authoritative policy).
export const passwordSchema = z
  .string()
  .min(12, 'Mínimo de 12 caracteres')
  .max(128, 'Máximo de 128 caracteres')
  .refine((v) => new Set(v).size >= 4, 'Senha previsível');

export const newUserSchema = z.object({
  username: z.string().regex(/^[A-Za-z0-9._-]{3,64}$/, '3–64 caracteres: letras, números, . _ -'),
  display_name: z.string().max(128),
  password: passwordSchema,
  roles: z.array(z.string()).min(1, 'Escolha ao menos um papel'),
  expires_at: z.string().nullable(),
});
export type NewUserForm = z.infer<typeof newUserSchema>;
