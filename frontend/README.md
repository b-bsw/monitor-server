This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Dashboard demo

Run from `frontend/` after installing dependencies with `bun install`.

```bash
bun run demo
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001). The dashboard runs with simulated Linux and Proxmox readings, including a VM under load and a local service outage. Ping and power readings are simulated too. Layout and TV playlist changes reset on reload.

Try [Containers](http://127.0.0.1:3001/dashboard?view=all&tab=Containers) and [Storage](http://127.0.0.1:3001/dashboard?view=all&tab=Storage). Filter by **Issues only** for simulated Docker and Podman exits, a nearly full mount and a failed SMART check. The archive VM has no agent and the staging LXC is stopped.

The demo runs a separate Next.js project in `demo/`. Its TypeScript paths replace authentication, polling and streaming with in-browser fixtures. It needs no backend, credentials or environment file. Sign-in and server settings are unavailable. The regular app has no demo route.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
