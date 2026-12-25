import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button, Field, InlineError, Input } from '@/components/ui/primitives';
import { authErrorMessage, useAuth } from '@/hooks/useAuth';

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
});
type FormValues = z.infer<typeof schema>;

export function ForgotPasswordPage() {
  const { sendReset } = useAuth();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  const onSubmit = async (values: FormValues) => {
    setFormError(null);
    try {
      await sendReset(values.email);
      setSentTo(values.email.trim());
    } catch (error) {
      setFormError(authErrorMessage(error));
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter the email linked to your MixSongs account and we'll send you a secure reset link."
      footer={
        <>
          Remembered it?{' '}
          <Link to="/login" className="font-semibold text-primary underline-offset-2 hover:underline">
            Back to sign in
          </Link>
        </>
      }
    >
      {sentTo ? (
        <div className="rounded-2xl border border-primary/25 bg-primary/5 p-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <MailCheck className="h-6 w-6" aria-hidden />
          </div>
          <h2 className="mt-4 font-display text-lg font-semibold text-foreground">Check your inbox</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            If an account exists for <span className="font-semibold text-foreground">{sentTo}</span>, a password reset link is on its way.
            The link expires after a short time. Check your spam folder if you don't see it.
          </p>
          <Button variant="outline" className="mt-5" onClick={() => setSentTo(null)}>
            Use a different email
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {formError ? <InlineError error={new Error(formError)} /> : null}
          <Field label="Email" htmlFor="email" error={errors.email?.message} required>
            <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" {...register('email')} />
          </Field>
          <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
