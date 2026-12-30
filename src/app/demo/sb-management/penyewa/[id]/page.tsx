import { notFound } from "next/navigation";
import { DemoRenter } from "@/app/demo/_parts/Rent";
import { DEMO_RENTER_IDS } from "@/lib/demo/rent";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Status sewa Anda", "Your rent status");

export function generateStaticParams() {
  return DEMO_RENTER_IDS.map((id) => ({ id }));
}

export default async function Page({ params }: PageProps<"/demo/sb-management/penyewa/[id]">) {
  const { id } = await params;
  if (!(DEMO_RENTER_IDS as readonly string[]).includes(id)) notFound();
  return <DemoRenter id={id} />;
}
