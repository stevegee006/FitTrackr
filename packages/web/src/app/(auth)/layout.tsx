export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 pt-safe">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
