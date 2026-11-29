# Spaceee

## Demo links

- **iPad controller:** [Open Spaceee on iPad](https://spaceee-remote-preview-20261120-bdmhrchnl-vincentlows-projects.vercel.app/control)
- **Windows display and Camo:** [Open Spaceee on Windows](https://spaceee-remote-preview-20261120-bdmhrchnl-vincentlows-projects.vercel.app/display?scanner=camo&staff=1)
- **Admin Dashboard:** [Open the dashboard](https://spaceee-remote-preview-20261120-izoes7adh-vincentlows-projects.vercel.app/admin-dashboard)

On the iPad, sign in with the exhibition Owner account and open the connection settings. On Windows, open the display link, allow camera access, and pair it with the iPad using the displayed code or QR. Both devices must use the controller and display links above from the same Demo deployment.

The Demo controller has its own administrator password, stored on the exhibition PC at `C:\Users\user\Spaceee-private-backups\demo-admin-password.txt`. Keep it private. The separate cloud Dashboard uses its previously configured administrator password.

The links open the candidate preview. Real AI image generation is enabled for the configured exhibition Owner account, subject to Guardian authorization and budget limits. Physical ArUco/Camo testing and remote emergency control still require verification. This is not a production release.

## Development

For the ArUco V1 experiment, follow the [Camo startup and print guide](docs/ARUCO_RECOGNITION_V1.md).
The standalone camera test runs without Supabase or a Qwen API key.

## Getting Started

Create `.env.local` and add a Singapore-region Alibaba Cloud Model Studio
pay-as-you-go API key:

```dotenv
QWEN_API_KEY=replace-with-your-key
```

The Qwen endpoint and image-edit model are configured by the server. Do not use
a Coding Plan key or a key created in another region.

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

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
