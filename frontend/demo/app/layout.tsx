import "./globals.css";

export const metadata = { title: "Server Monitor · Demo" };

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="h-full">{children}</body>
    </html>
  );
}
