import { DemoRecord } from "@/app/demo/_parts/Rent";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Catat pembayaran", "Record a payment");

export default function Page() {
  return <DemoRecord />;
}
